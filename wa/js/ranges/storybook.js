// STORYBOOK PEAKS: a range style, still to be written. Until it is, it leaves the land as the guide has it (what the plain
// style does), so the page can list it and switch to it.
//
//   info: { id, name, blurb }
//   shape(ctx) -> Float32Array on G: the land's heights before the page cuts roads, water and shores into them. Start
//     from ctx.base.slice() and change it where ctx.mtn is over 0 (ctx: land.js's; ctx.road and ctx.shore say where the
//     highways and the water are, to keep clear of them)
//   and, when the style wants them: dress(ctx, land) -> Object3D, things standing on the finished land; and
//     paint = { glsl, uniforms, map }, its own colouring of mountain country (the hook is set out at the top of ground.js)
export const info = { id: 'storybook', name: 'Storybook peaks', blurb: 'to be written' };
export const shape = (ctx) => ctx.base.slice();
