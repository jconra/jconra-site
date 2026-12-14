// PLAIN RELIEF: the range style that adds nothing. The land stands as the guide has it (the true heights, smoothed
// a little and made toy-tall by the map's one curve), so this is the look every other style is set against, and the
// one the page's own checks of real places are made on (check.js).
//
//   info: { id, name, blurb }
//   shape(ctx) -> Float32Array on G: the land's map heights before the page cuts water, roads and shores into them
export const info = { id: 'plain', name: 'Plain relief', blurb: 'The mountains as they are: the true heights made toy-tall, nothing added.' };

export function shape(ctx) { return ctx.base.slice(); }
