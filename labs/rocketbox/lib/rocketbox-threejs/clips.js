import { AnimationClip, Matrix4, PropertyBinding, Quaternion, Vector3, } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Avatar } from './avatar.js';
import { boneKey } from './names.js';
import { joinAssetUrl } from './asset-url.js';
const PELVIS = boneKey('Bip01 Pelvis');
const FOOT = boneKey('Bip01 L Foot');
const TOE = boneKey('Bip01 L Toe0');
/** The clip set URL, with the file name before any query string or fragment. */
export function clipSetUrl(skeleton, baseUrl = './animations/') {
    return joinAssetUrl(baseUrl, `rocketbox-anims-${skeleton}.glb`);
}
/** A clip's `userData`; three before r180 has none on `AnimationClip`. */
function userDataOf(clip) {
    return clip.userData ?? {};
}
/** The info the build stored on a clip, or null for a clip from elsewhere. */
export function clipInfo(clip) {
    const data = userDataOf(clip);
    if (typeof data.category !== 'string')
        return null;
    return {
        category: data.category,
        loop: data.loop !== false,
        rootMotion: data.rootMotion === 'xy' || data.rootMotion === 'xyz' ? data.rootMotion : 'none',
        speed: typeof data.speed === 'number' ? data.speed : null,
        source: typeof data.source === 'string' ? data.source : '',
    };
}
const UP = new Vector3(0, 1, 0);
/** Measures from the pelvis's rest orientation and the foot and toe in the pelvis's frame. */
function measure(pelvisRotation, footInPelvis, toeInPelvis) {
    const up = UP.clone().applyQuaternion(pelvisRotation.clone().invert());
    return { legLength: footInPelvis.length(), hipHeight: -toeInPelvis.dot(up) };
}
/**
 * The avatar's rest measures, read from the skin, so they do not change while
 * it is animated. Each is taken from two bones' inverse bind matrices
 * combined, which cancels whatever mesh-space transform they share (the
 * build's quantization folds a scale and offset into them). Null without
 * `Bip01 Pelvis`, `Bip01 L Foot` and `Bip01 L Toe0`.
 */
export function restMeasures(target) {
    const root = target instanceof Avatar ? target.scene : target;
    let found = null;
    root.traverse((object) => {
        if (found)
            return;
        const skeleton = object.isSkinnedMesh ? object.skeleton : null;
        if (!skeleton)
            return;
        const inverse = (key) => skeleton.boneInverses[skeleton.bones.findIndex((b) => boneKey(b.name) === key)];
        const pelvis = inverse(PELVIS);
        const foot = inverse(FOOT);
        const toe = inverse(TOE);
        if (!pelvis || !foot || !toe)
            return;
        // pelvis · bone⁻¹: the bone in the pelvis's frame, free of the shared mesh-space part
        const inPelvis = (bone) => new Vector3().setFromMatrixPosition(new Matrix4().copy(pelvis).multiply(new Matrix4().copy(bone).invert()));
        // the rotation of the pelvis's bind matrix survives a uniform scale and an offset
        const rotation = new Quaternion();
        new Matrix4().copy(pelvis).invert().decompose(new Vector3(), rotation, new Vector3());
        found = measure(rotation, inPelvis(foot), inPelvis(toe));
    });
    return found;
}
/** The rest measures of a rig's nodes as loaded (the clip file's own rig). */
function nodeMeasures(root) {
    const nodes = new Map();
    root.traverse((o) => {
        const key = boneKey(o.name);
        if (!nodes.has(key))
            nodes.set(key, o);
    });
    const pelvis = nodes.get(PELVIS);
    const foot = nodes.get(FOOT);
    const toe = nodes.get(TOE);
    if (!pelvis || !foot || !toe)
        return null;
    root.updateWorldMatrix(true, true);
    const inPelvis = (o) => pelvis.worldToLocal(o.getWorldPosition(new Vector3()));
    return measure(pelvis.getWorldQuaternion(new Quaternion()), inPelvis(foot), inPelvis(toe));
}
/**
 * Leg lengths of the two rigs the clips were made on (Female_Adult_01 and
 * Male_Adult_01 in the build), in metres; see `restMeasures`.
 */
export const CLIP_RIG_LEG_LENGTHS = { female: 0.8344, male: 0.8023 };
/**
 * The clip set made on this avatar's own skeleton, or null when it matches
 * neither (children, for example: then choose by gender and let `clipFor`
 * scale the pelvis). A few women use the male skeleton (Police_Female_01,
 * for one); the male set fits them exactly.
 */
export function clipSkeletonFor(avatar) {
    const legs = restMeasures(avatar)?.legLength;
    if (!legs)
        return null;
    for (const skeleton of ['female', 'male']) {
        if (Math.abs(legs / CLIP_RIG_LEG_LENGTHS[skeleton] - 1) < 0.005)
            return skeleton;
    }
    return null;
}
/**
 * A clip with the pelvis translation scaled by `scale`, so the hips ride at
 * the right height and the steps cover the right ground on a body of another
 * size. Only the pelvis position track is new (its key times still shared);
 * every other track is the source's own object, so fitting a clip to a body
 * copies no rotation keys. Returns the clip itself when `scale` is 1.
 */
export function scaleRootMotion(clip, scale) {
    if (Math.abs(scale - 1) < 1e-6)
        return clip;
    const tracks = clip.tracks.map((track) => {
        const parsed = PropertyBinding.parseTrackName(track.name);
        if (parsed.propertyName !== 'position' || boneKey(parsed.nodeName) !== PELVIS)
            return track;
        const Track = track.constructor;
        return new Track(track.name, track.times, track.values.map((v) => v * scale), track.getInterpolation());
    });
    const copy = new AnimationClip(clip.name, clip.duration, tracks, clip.blendMode);
    const data = { ...userDataOf(clip) };
    if (typeof data['speed'] === 'number')
        data['speed'] *= scale;
    copy.userData = data;
    return copy;
}
/** The clips of one skeleton, loaded from a `rocketbox-anims-*.glb`. */
export class ClipSet {
    /** `female` or `male`, as the build wrote it (null for a file from elsewhere). */
    skeleton;
    /** Rest pelvis height of the rig the clips were transferred onto, in metres. */
    restPelvisHeight;
    /** That rig's rest measures (see `restMeasures`); null when the file has no such bones. */
    rest;
    /** The clips by name (`idle`, `walk`, `sit_down_chair`, …). */
    clips;
    fitted = new Map();
    constructor(clips, restPelvisHeight, rest, skeleton = null) {
        this.clips = new Map(clips.map((c) => [c.name, c]));
        this.restPelvisHeight = restPelvisHeight;
        this.rest = rest;
        this.skeleton = skeleton;
    }
    /** Clip names in file order. */
    get names() {
        return [...this.clips.keys()];
    }
    /** A clip as stored, or undefined. */
    get(name) {
        return this.clips.get(name);
    }
    /** The info stored with a clip, or null. */
    info(name) {
        const clip = this.clips.get(name);
        return clip ? clipInfo(clip) : null;
    }
    /**
     * How much the pelvis track must be scaled for this avatar: its hip height
     * (pelvis above the toes) over the clips' rig's, so the feet meet the
     * ground as they did on the rig. 1 when either is unknown.
     */
    scaleFor(avatar) {
        const hips = restMeasures(avatar)?.hipHeight;
        const own = this.rest?.hipHeight;
        if (!hips || !own)
            return 1;
        const scale = hips / own;
        // the same skeleton within half a percent plays as stored
        return Math.abs(scale - 1) < 0.005 ? 1 : scale;
    }
    /**
     * The clip fitted to an avatar: the pelvis translation scaled to its body
     * (see `scaleFor`), so a child's hips are not lifted to an adult's height.
     * Cached per clip and scale, so `AvatarAnimator`'s own cache keeps working.
     */
    clipFor(name, avatar) {
        const clip = this.clips.get(name);
        if (!clip)
            return undefined;
        const scale = this.scaleFor(avatar);
        if (scale === 1)
            return clip;
        const key = `${name}@${scale.toFixed(4)}`;
        let fitted = this.fitted.get(key);
        if (!fitted)
            this.fitted.set(key, (fitted = scaleRootMotion(clip, scale)));
        return fitted;
    }
}
/**
 * Three before r180 does not copy an animation's glTF extras to the clip:
 * they are taken from the file's JSON for every clip that has no info yet.
 * A clip is matched by the name GLTFLoader gave it (the animation's own, or
 * `animation_<index>`): the one at the clip's own place when its name
 * agrees, else the first of that name, so a list the caller filtered or
 * reordered never gets another clip's info.
 */
function restoreClipExtras(gltf) {
    const stored = gltf.parser?.json?.animations;
    if (!stored)
        return;
    const nameAt = (index) => stored[index]?.name ?? `animation_${index}`;
    gltf.animations.forEach((clip, place) => {
        const index = nameAt(place) === clip.name ? place : stored.findIndex((_, i) => nameAt(i) === clip.name);
        const extras = stored[index]?.extras;
        if (!extras || typeof extras !== 'object' || clipInfo(clip))
            return;
        clip.userData = { ...extras, ...userDataOf(clip) };
    });
}
/**
 * A ClipSet from a loaded GLTF (`rocketbox-anims-*.glb`). Pass the whole
 * object GLTFLoader gives: on three before r180 the clips' info is read from
 * its `parser.json`.
 */
export function clipSetFromGltf(gltf) {
    restoreClipExtras(gltf);
    const extras = gltf.scene.userData.rocketbox;
    let height = typeof extras?.restPelvisHeight === 'number' ? extras.restPelvisHeight : null;
    if (height === null) {
        // no extras: the file's own rig tells
        let pelvis;
        gltf.scene.traverse((o) => {
            if (!pelvis && boneKey(o.name) === PELVIS)
                pelvis = o;
        });
        height = pelvis ? pelvis.position.y : 0;
    }
    const skeleton = extras?.skeleton === 'female' || extras?.skeleton === 'male' ? extras.skeleton : null;
    return new ClipSet(gltf.animations, height, nodeMeasures(gltf.scene), skeleton);
}
let sharedLoader;
/** Loads a clip set: `loadClipSet(clipSetUrl('female', './animations/'))`. */
export async function loadClipSet(url, options = {}) {
    const loader = options.loader ?? (sharedLoader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
    return clipSetFromGltf(await loader.loadAsync(url));
}
//# sourceMappingURL=clips.js.map