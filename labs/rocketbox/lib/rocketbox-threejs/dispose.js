/**
 * The GPU resources one loaded glTF owns. SkeletonUtils.clone shares
 * geometries, materials and textures between an avatar and its clones, so the
 * set is reference counted: it is freed when the last handle lets go.
 */
export class SharedResources {
    geometries = new Set();
    materials = new Set();
    textures = new Set();
    users = 0;
    freed = false;
    static collect(root) {
        const res = new SharedResources();
        root.traverse((object) => {
            const { geometry, material } = object;
            if (geometry?.isBufferGeometry)
                res.geometries.add(geometry);
            if (!material)
                return;
            for (const m of Array.isArray(material) ? material : [material]) {
                res.materials.add(m);
                for (const texture of texturesOf(m))
                    res.textures.add(texture);
            }
        });
        return res;
    }
    /** Counts one more handle that uses these resources. */
    retain() {
        if (this.freed)
            throw new Error('rocketbox-threejs: these avatar resources were already disposed');
        this.users += 1;
        return this;
    }
    /** Lets go of one handle; frees everything when it was the last. */
    release() {
        if (this.freed || this.users === 0)
            return;
        this.users -= 1;
        if (this.users > 0)
            return;
        this.freed = true;
        for (const g of this.geometries)
            g.dispose();
        for (const m of this.materials)
            m.dispose();
        for (const t of this.textures) {
            t.dispose();
            closeBitmap(t);
        }
    }
    get disposed() {
        return this.freed;
    }
}
/**
 * Frees the decoded image behind a texture: GLTFLoader decodes into
 * ImageBitmaps in browsers that have them, and those hold memory until
 * closed, beyond the GPU copy that `dispose()` frees. Called only on the
 * final release, when nothing renders the texture any more.
 */
function closeBitmap(texture) {
    const data = (texture.source?.data ?? texture.image);
    if (data && typeof data.close === 'function')
        data.close();
}
/** Every texture a material holds, in any slot (map, normalMap, uniforms, …). */
export function texturesOf(material) {
    const found = [];
    const visit = (value) => {
        if (value && typeof value === 'object' && value.isTexture)
            found.push(value);
    };
    for (const value of Object.values(material))
        visit(value);
    const uniforms = material.uniforms;
    if (uniforms)
        for (const u of Object.values(uniforms))
            visit(u?.value);
    return found;
}
//# sourceMappingURL=dispose.js.map