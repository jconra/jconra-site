# The Golden Line (borrowed, with a lab panel)

Not my work. The ride is StarKnightt's https://github.com/StarKnightt/golden-line, at upstream commit
`279ad16` (30 November 2026), MIT licensed: the original copyright notice is in `LICENSE` next to this file.
It needs WebGPU, so a current Chrome or Edge on a desktop GPU.

What I added (all marked `LAB` in the code):

- **A lab panel over the ride** (`index.html`; `?lab=0` hides it): show or hide each part of the world (train,
  steam, grass, trees, reeds, water, track, towns, bridges and tunnels, the ground, birds, dust motes, the far
  ridges painted into the sky), set the time of day and how fast it passes, loop the day, set the train's
  speed, pick a camera, and turn the haze and bloom up or down.
- **A texture lab** (`textures/`): every texture the ride paints at load, made by the ride's own code, with
  each data channel pulled apart, the surface textures coloured and lit as the game's shader does it, and the
  foliage atlas's hand-made mipmaps beside plain ones. It needs no WebGPU.

To change them, edit what is in `build/` and run `bash labs/golden-line/build/build.sh` (needs git, node and
npm). It clones upstream at the pinned commit, applies `build/upstream.patch` (each part of the world gets a
scene group of its own, plus hooks for the ridges, haze and bloom), copies in `build/src/lab/`, and builds
both pages as single self-contained files into this folder.
