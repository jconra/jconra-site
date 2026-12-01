// THE RANGE STYLES: the looks mountain country can have, in the order the panel shows them (keys 1 to 9 pick them
// in this order too). The page holds them all and switches between them live. A style is a module in this folder:
//
//   export const info = { id, name, blurb }
//   export function shape(ctx) -> Float32Array on G: the land's map heights BEFORE the page cuts water, roads and
//     shores into them. It starts from ctx.base.slice() and changes that where ctx.mtn > 0 (land.js says what ctx
//     holds). A style never needs to know about water or roads: whatever it raises across a river or a highway,
//     the page cuts through
//   export function dress(ctx, land) -> THREE.Object3D or null   (optional) things standing on the finished land;
//     land.heightAt(x, z) is the finished height
//   export const paint = { glsl, uniforms, map }                 (optional) its own colouring of mountain country
//     (ground.js says what it means)
//
// To add a style: import it here, and put it in the list.
import * as plain from './plain.js';
import * as storybook from './storybook.js';
import * as relief from './relief.js';
import * as facets from './facets.js';
import * as kit from './kit.js';

export const STYLES = [plain, storybook, relief, facets, kit];
