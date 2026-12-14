import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { SharedResources } from './dispose.js';
import { boneKey } from './names.js';
import { joinAssetUrl } from './asset-url.js';
const HAIR_DEFAULTS = { alphaTest: 0.02, renderOrder: 1 };
/** Applies the hair settings to every mesh whose material is alpha-blended. */
function applyHair(scene, hair) {
    const { alphaTest, renderOrder } = { ...HAIR_DEFAULTS, ...hair };
    scene.traverse((object) => {
        const mesh = object;
        if (!mesh.isMesh)
            return;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const blended = materials.filter((m) => m.transparent);
        if (!blended.length)
            return;
        mesh.renderOrder = renderOrder;
        for (const material of blended) {
            if (material.alphaTest === alphaTest)
                continue;
            material.alphaTest = alphaTest;
            material.needsUpdate = true; // alphaTest > 0 changes the shader
        }
    });
}
const LEVELS = ['high', 'mid', 'low', 'full'];
/** The URL of an avatar file. Throws on an empty id or a level the pipeline does not write. */
export function avatarUrl(ref) {
    if (!ref.id)
        throw new Error('rocketbox-threejs: avatar id must not be empty');
    const lod = ref.lod ?? 'mid';
    if (!LEVELS.includes(lod)) {
        throw new Error(`rocketbox-threejs: unknown level ${JSON.stringify(lod)}; expected ${LEVELS.join(', ')}`);
    }
    const file = `${encodeURIComponent(ref.id)}.${lod}.glb`;
    return joinAssetUrl(ref.baseUrl ?? '', file);
}
let sharedLoader;
/** The loader `loadAvatar` uses when none is given: GLTFLoader with the meshopt decoder. */
export function defaultAvatarLoader() {
    sharedLoader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    return sharedLoader;
}
/** Loads an avatar by URL or by name and detail level. */
export async function loadAvatar(source, options = {}) {
    const url = typeof source === 'string' ? source : avatarUrl(source);
    const loader = options.loader ?? defaultAvatarLoader();
    let gltf;
    try {
        gltf = await loader.loadAsync(url, options.onProgress);
    }
    catch (cause) {
        throw new Error(`rocketbox-threejs: could not load ${url}. Check the path: the response may be HTML, not a glTF file.`, { cause });
    }
    return avatarFromGltf(gltf, options);
}
/**
 * SkeletonUtils.clone, then one skeleton per source skeleton: SkeletonUtils
 * gives every skinned mesh a skeleton of its own, which multiplies the bone
 * matrix updates (Police_Female_01's 2 skeletons became 8 per clone).
 */
function cloneScene(source) {
    const clone = cloneSkinned(source);
    const sourceMeshes = [];
    const clonedMeshes = [];
    source.traverse((o) => {
        if (o.isSkinnedMesh)
            sourceMeshes.push(o);
    });
    clone.traverse((o) => {
        if (o.isSkinnedMesh)
            clonedMeshes.push(o);
    });
    if (sourceMeshes.length !== clonedMeshes.length)
        return clone;
    const shared = new Map();
    sourceMeshes.forEach((sourceMesh, i) => {
        const mesh = clonedMeshes[i];
        if (!mesh)
            return;
        const skeleton = shared.get(sourceMesh.skeleton);
        if (skeleton)
            mesh.bind(skeleton, mesh.bindMatrix);
        else
            shared.set(sourceMesh.skeleton, mesh.skeleton);
    });
    return clone;
}
/** The resources of every scene a handle was made for, so two handles on one scene share one count. */
const owners = new WeakMap();
/**
 * Wraps a glTF you loaded yourself. The handle owns its GPU resources from
 * here on. A second handle on the same scene shares them: they are freed when
 * the last handle (or clone) is disposed.
 */
export function avatarFromGltf(gltf, options = {}) {
    const { scene } = gltf;
    if (options.castShadow !== undefined || options.receiveShadow !== undefined) {
        scene.traverse((object) => {
            if (!object.isMesh)
                return;
            if (options.castShadow !== undefined)
                object.castShadow = options.castShadow;
            if (options.receiveShadow !== undefined)
                object.receiveShadow = options.receiveShadow;
        });
    }
    if (options.hair !== false)
        applyHair(scene, options.hair ?? {});
    let resources = owners.get(scene);
    if (!resources || resources.disposed) {
        resources = SharedResources.collect(scene);
        owners.set(scene, resources);
    }
    return createAvatar(scene, gltf.animations ?? [], resources.retain());
}
/**
 * One avatar in the scene. Add `avatar.scene` to your scene; drive the face
 * with `setMorph`, the body with an `AvatarAnimator`.
 */
export class Avatar {
    /** The avatar's root object. */
    scene;
    /** The body's skeleton (the first skinned mesh's); null when the file has no skin. */
    skeleton;
    /**
     * Every skinned mesh, all on one set of bones: one per material, usually
     * the body (no face shapes), the head and the hair/eyelashes. Profession
     * avatars add their equipment; Female_Adult_16 has a single material.
     */
    skinnedMeshes;
    /** Face shapes by name. One shape can live on several meshes (head, hair/eyelashes); `setMorph` sets them all. */
    morphs;
    /** Clips stored in the file itself, if any. */
    animations;
    bones = new Map();
    resources;
    released = false;
    /** Not for use: create avatars with `loadAvatar`, `avatarFromGltf` or `clone`. */
    constructor(scene, animations) {
        const resources = handoff;
        if (!resources)
            throw new Error('rocketbox-threejs: create avatars with loadAvatar, avatarFromGltf or clone');
        handoff = null;
        this.scene = scene;
        this.animations = animations;
        this.resources = resources;
        const skinned = [];
        const morphs = new Map();
        scene.traverse((object) => {
            if (object.isBone) {
                const key = boneKey(object.name);
                if (!this.bones.has(key))
                    this.bones.set(key, object);
            }
            if (object.isSkinnedMesh)
                skinned.push(object);
            const mesh = object;
            if (mesh.isMesh && mesh.morphTargetDictionary) {
                for (const [name, index] of Object.entries(mesh.morphTargetDictionary)) {
                    let list = morphs.get(name);
                    if (!list)
                        morphs.set(name, (list = []));
                    list.push({ mesh, index });
                }
            }
        });
        this.skinnedMeshes = skinned;
        this.skeleton = skinned[0]?.skeleton ?? null;
        this.morphs = morphs;
    }
    /**
     * The bone of that name; spaces and underscores count alike ("Bip01 Head" =
     * "Bip01_Head"). Undefined when the rig has no such bone: some rigs lack the
     * face bones (Female_Adult_16 has 53 bones, Police_Female_01 and
     * Police_Male_02 64, without `Bip01 MNose`).
     *
     * `getBone('Bip01')` is undefined too: in the converted files `Bip01` is the
     * root node, a plain `Object3D`, not a bone. Get it with
     * `avatar.scene.getObjectByName('Bip01')`.
     */
    getBone(name) {
        return this.bones.get(boneKey(name));
    }
    /** Sets a face shape on every mesh that has it. Returns false when no mesh has it. */
    setMorph(name, weight) {
        const bindings = this.morphs.get(name);
        if (!bindings || this.released)
            return false;
        for (const { mesh, index } of bindings) {
            const influences = mesh.morphTargetInfluences;
            if (influences)
                influences[index] = weight;
        }
        return true;
    }
    /** A face shape's weight (from the first mesh that has it), or undefined. */
    getMorph(name) {
        const first = this.morphs.get(name)?.[0];
        return first ? first.mesh.morphTargetInfluences?.[first.index] : undefined;
    }
    /** Sets every face shape back to 0. */
    resetMorphs() {
        for (const name of this.morphs.keys())
            this.setMorph(name, 0);
    }
    /**
     * A second copy of this avatar with its own bones and face weights
     * (SkeletonUtils.clone). Geometry, materials and textures are shared; they
     * are freed when the last copy is disposed.
     */
    clone() {
        if (this.released)
            throw new Error('rocketbox-threejs: cannot clone a disposed avatar');
        return createAvatar(cloneScene(this.scene), this.animations, this.resources.retain());
    }
    /**
     * Removes the avatar from its parent and frees its skeleton textures. Its
     * geometries, materials and textures are freed too, unless a clone still
     * uses them. Safe to call twice.
     */
    dispose() {
        if (this.released)
            return;
        this.released = true;
        this.scene.removeFromParent();
        const skeletons = new Set();
        for (const mesh of this.skinnedMeshes)
            skeletons.add(mesh.skeleton);
        for (const skeleton of skeletons)
            skeleton.dispose();
        this.resources.release();
    }
    get disposed() {
        return this.released;
    }
}
/**
 * The resources the next Avatar takes. Passed beside the constructor, so
 * the public type declarations never name the internal SharedResources.
 */
let handoff = null;
class AvatarHandle extends Avatar {
    constructor(scene, animations) {
        super(scene, animations);
    }
}
function createAvatar(scene, animations, resources) {
    handoff = resources;
    try {
        return new AvatarHandle(scene, animations);
    }
    finally {
        handoff = null;
    }
}
//# sourceMappingURL=avatar.js.map