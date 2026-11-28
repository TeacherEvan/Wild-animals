# 3D subsystem architecture

This document is the contract for the `src/three-d/` module family and its
integration into Wild Animals Adventure. It is written to be implementation-
agnostic where possible: the numbers below are acceptance criteria, not
suggestions. Unit tests live in [`test/three-d.test.js`](../test/three-d.test.js)
and execute under jsdom with **no WebGL context**.

## 1. Coordinate and unit standard

| Rule | Value |
| --- | --- |
| Scale | `1` Three.js unit = `1` metre |
| Up axis | `+Y` (Three.js default) |
| Forward | `-Z` is "towards the viewer", `+X` is screen-right at yaw 0 |
| Animal origin | **Bottom-centre**: `min.y ≈ 0`, centred on X/Z, standing on the ground plane |
| Ground plane | `y = 0`; no object may be placed below it unless intentionally buried |

Every builder returns geometry already in world-scale metres. Callers must
**not** rescale the returned group with arbitrary scalars — if a larger on-screen
presence is needed, move the camera or use a uniform `group.scale` and record it
in `userData` so QA bounds checks can reverse it.

Consequences for the implementation:

- `buildAnimalMesh(name)` must produce a `THREE.Group` with `userData.species`
  set, `Box3.setFromObject(group).min.y` within `0.01` m of zero, height about
  `1.0` m, and fewer than `2000` triangles.
- Floor contact is measured with an AABB, not a visual guess. A mesh whose feet
  float `0.02` m above the floor fails the test suite.

## 2. Habitat shell specification

`buildHabitatShell(habitat)` returns a `THREE.Group` whose world-space AABB is
exactly:

```
X: -3.0 .. +3.0   (6.0 m wide)
Z: -3.0 .. +3.0   (6.0 m deep)
Y:  0.0 .. +3.0   (3.0 m tall, floor at y = 0)
```

The four habitat ids are `savanna`, `forest`, `ocean`, `jungle`. All four must
share the same envelope so the camera, spawn logic, and collision boundaries can
be hard-coded once. Visual identity (ground colour, wall material, horizon,
fog, props) varies per habitat; the envelope does not.

`buildHabitatProps(habitat)` returns a separate `THREE.Group` containing **at
least one `THREE.InstancedMesh`** (grass tufts, trees, corals, pebbles, reeds,
etc.). Props are kept out of the shell group so shells can be cached and prop
density can be tuned independently.

## 3. Animals: static sculpts plus procedural animation

Animals are **static low-poly sculpts**. There is no skeleton, no skinning, and
no per-frame geometry rebuild. A mesh is built once and afterwards only its
transform hierarchy (position / rotation / scale of groups and sub-groups) is
driven by the animator. This keeps per-frame work to a handful of matrix
updates, which matters on the kindergarten tablets this app targets.

### The four animations

`ANIMATION_NAMES` is exactly:

| Name | Intent | Typical driven transform |
| --- | --- | --- |
| `Idle_Breathe` | Gentle, always-safe default; subtle vertical scale / chest rise | `scale.y` sine, small `position.y` bob |
| `Locomotion_Trot` | Repeated forward-in-place gait | `position.x` sway, `position.y` bob, slight yaw |
| `Jump_Arc` | One ballistic arc returning to the floor | `position.y` parabola, squash on landing |
| `Action_Interact` | Friendly nod / turn / paw wave | `rotation.y` or `rotation.z` ease |

`createAnimator(mesh)` returns an object with exactly this surface:

```js
const animator = createAnimator(mesh);
animator.update(dt);                  // dt in seconds, clamped internally
animator.play('Idle_Breathe');        // named clip, unknown names are a no-op
animator.setReducedMotion(true);      // prefers-reduced-motion support
animator.dispose();                   // idempotent: safe to call twice
```

Rules:

- `update(dt)` integrates **elapsed time**, never frame count. Running 60 frames
  at `1/60 s` must produce the same pose as 30 frames at `1/30 s`.
- `dt` is clamped to a small maximum (e.g. `0.1 s`) so a backgrounded tab cannot
  teleport an animal on resume. Zero and negative `dt` must not corrupt
  transforms; all position/scale/quaternion components stay finite.
- `setReducedMotion(true)` suppresses motion without throwing; `play()` and
  `update()` remain callable and must remain no-throw. Returning to `false`
  resumes from a valid pose.
- Animations must return the animal to `min.y ≈ 0` when they finish, preserving
  the coordinate standard.
- `dispose()` removes listeners/resources and is **safe to call twice**.

## 4. Rendering, resource, and lifecycle rules

### InstancedMesh

- Repeated props (grass, trees, coral) use `THREE.InstancedMesh` with one shared
  `BufferGeometry` and one shared material. Never clone a mesh per blade.
- Set `instanceMatrix.setUsage(THREE.StaticDrawUsage)` when matrices do not
  change, and call `computeBoundingSphere()` after filling matrices so frustum
  culling is correct.
- An `InstancedMesh` counts as `count` triangles for QA, so low per-instance
  geometry is mandatory.

### Device pixel ratio

- Clamp `renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))`.
  Uncapped DPR on 3x phones quadruples fragment work and is the most common
  cause of dropped frames in this app.
- Re-apply the clamp on resize; never let DPR creep above 2 after a monitor
  change.

### ResizeObserver

- Observe the **canvas container**, not `window`, so layout-driven resizes are
  caught. On resize, update camera aspect and `renderer.setSize(w, h, false)`
  using the observer's `contentRect`.
- Disconnect the observer during teardown.

### IntersectionObserver

- Pause the render loop when the 3D viewport leaves the visible area; resume
  when it re-enters. Animals and habitats are decorative, so invisible frames
  are pure waste.
- Combine with `document.visibilitychange` so a hidden tab also stops rendering.
- Disconnect the observer during teardown.

### Dispose lifecycle

Every created GPU/resource object must be released on teardown:

1. Cancel the `requestAnimationFrame` handle.
2. Disconnect `ResizeObserver` and `IntersectionObserver`; remove visibility and
   reduced-motion listeners.
3. Call `animator.dispose()` (idempotent).
4. Traverse the scene and call `geometry.dispose()` and `material.dispose()` on
   meshes, including the `InstancedMesh` instanceMatrix buffer. Shared
   geometries/materials must be disposed once — use a `Set` to dedupe.
5. Call `renderer.dispose()` and, when the canvas is owned by this subsystem,
   `renderer.forceContextLoss()`.
6. Drop references to the scene/camera/renderer so GC can reclaim them.

A second `dispose()` of any of the above must be a no-op. This mirrors the
`createAnimator` contract and makes React-style double-invocation and route
changes safe.

## 5. Content Security Policy and vendored Three.js

The app ships with `script-src 'self'`, `worker-src 'self'`, and no
`'unsafe-inline'` / remote script hosts (enforced by `test/csp.test.js` and the
`_headers` / `vercel.json` CSP headers). Loading Three.js from a CDN would
require adding a third-party origin to `script-src` and would give an external
party control over code running in a children's educational app.

Therefore Three.js is **vendored** as an ES module at
`vendor/three/three.module.js` and imported by relative path:

```js
import * as THREE from '../vendor/three/three.module.js';
```

Benefits: identical bytes in dev, test, and production; offline/PWA caching
works without extra allow-list entries; no supply-chain drift from a floating
CDN version; CSP stays strict. The same rule applies to the tests — they import
the vendored module, so the unit suite exercises the production artifact.

## 6. Zero-regression integration guidance

The 3D layer must sit **beside** the existing 2D game, not replace it.

- Integrate behind an opt-in feature flag / progressive enhancement check.
  If WebGL2 is unavailable or context creation fails, the existing emoji/2D
  experience remains fully functional — no blank screen, no thrown errors.
- Do not change existing DOM ids, game state shape, audio sequencing, or CSP
  headers as part of adding 3D. `test/csp.test.js`, `test/game-core.test.js`,
  and `test/attention-sensory.test.js` must stay green unchanged.
- Keep the 3D bundle lazy-loaded (dynamic `import()` of `src/three-d/*`) so the
  initial page payload and time-to-interactive do not regress.
- Respect `prefers-reduced-motion` at start-up by calling
  `animator.setReducedMotion(true)`. The viewer also subscribes to `matchMedia`
  changes for the lifetime of the mount and renders a single static frame
  instead of looping while reduced motion is active.
- Never mutate shared animal/habitat definitions; builders return fresh groups.
- Run the full unit suite before and after integration:
  `npx vitest run`.

## 7. QA gates

| Gate | Threshold | How it is measured |
| --- | --- | --- |
| Vertices per mesh | `<= 65535` | `geometry.getAttribute('position').count` (16-bit index safety) |
| Triangles per scene | `< 10000` | `index ? index.count / 3 : position.count / 3`, multiplied by `InstancedMesh.count`, summed over the scene |
| Animal triangles | `< 2000` per animal | Same count, asserted per species in `test/three-d.test.js` |
| Bounds error | `<= 2.5%` of nominal dimension | `|measured - expected| / expected` against `6 x 6 x 3` shell and `min.y ≈ 0` origins |
| Reduced motion | No throw, finite transforms | Unit test toggles reduced motion and drives all four clips |
| Dispose | Idempotent | Unit test calls `dispose()` twice |
| Frame-rate independence | 60 x `1/60` == 30 x `1/30` | Transform snapshot comparison in unit test |

### Image-similarity gate

**IoU (intersection-over-union) against a reference mask is explicitly skipped.**
There is no canonical reference mask for these procedurally rendered scenes, so
an IoU threshold would be unmeasurable and meaningless. Geometry is validated
with numeric AABB / triangle-count gates instead. Do not add an IoU assertion
without first supplying an authoritative reference image and documenting its
provenance.

### Four-angle diagnostic renders

When a visual QA pass is required, produce four deterministic diagnostic renders
of the same scene at fixed camera angles and fixed time (animation paused at a
known pose):

| Id | Camera |
| --- | --- |
| `front_0` | Front orthographic view, yaw 0 degrees |
| `right_90` | Right-side orthographic view, yaw 90 degrees |
| `top_ortho` | Top-down orthographic view (checks 6 x 6 footprint and centring) |
| `iso_45` | Isometric view at yaw 45 degrees, elevated (checks 3 m height and depth) |

Use the same light rig and pixel ratio for all four so differences are solely
geometric. Store outputs with the animal/habitat id in the filename, e.g.
`lion_savanna_front_0.png`. These renders are diagnostic artifacts only — they
are not part of the unit test suite and do not require a WebGL context in jsdom.

## 8. Module/API summary

```text
src/three-d/animals.js
  ANIMAL_SPECIES : Array<{ name, emoji, habitat, palette, features }>
  buildAnimalMesh(name) -> THREE.Group

src/three-d/habitats.js
  HABITATS : Array<'savanna' | 'forest' | 'ocean' | 'jungle'>
  buildHabitatShell(habitat) -> THREE.Group   // AABB 6 x 6 x 3, floor y=0
  buildHabitatProps(habitat) -> THREE.Group   // contains >= 1 InstancedMesh

src/three-d/animations.js
  ANIMATION_NAMES : ['Idle_Breathe','Locomotion_Trot','Jump_Arc','Action_Interact']
  createAnimator(mesh) -> { update(dt), play(name), setReducedMotion(bool), dispose() }
```
