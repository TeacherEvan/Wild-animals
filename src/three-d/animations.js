/**
 * Four transform-driven procedural animations for static animal sculpts.
 *
 * No skeleton, no skinning, no per-frame geometry rebuild. All motion is
 * applied to cached part transforms and is frame-rate independent via clamped
 * dt + exponential decay. Honours prefers-reduced-motion with static frames.
 */

export const ANIMATION_NAMES = ['Idle_Breathe', 'Locomotion_Trot', 'Jump_Arc', 'Action_Interact'];

const DURATION = { Jump_Arc: 0.9, Action_Interact: 0.6 };

const clampDt = (dt) => Math.min(Math.max(Number(dt) || 0, 0), 0.1);

/** Frame-rate independent approach factor. */
const decay = (lambda, dt) => 1 - Math.exp(-lambda * dt);

function snapshotPart(part) {
  return {
    part,
    position: part.position.clone(),
    rotation: part.rotation.clone(),
    scale: part.scale.clone(),
  };
}

/**
 * Create an animator bound to a normalized sculpt group.
 * Multiple meshes can share a part tag (e.g. two tail flukes, eight tentacles);
 * every one of them is animated, not just the first.
 *
 * @param {import('three').Group} mesh group returned by buildAnimalMesh()
 * @returns {{update:Function, play:Function, setReducedMotion:Function, dispose:Function, current:Function, stats:Function}}
 */
export function createAnimator(mesh) {
  if (!mesh || typeof mesh.traverse !== 'function') {
    throw new Error('createAnimator requires a THREE.Object3D');
  }

  const parts = new Map();
  mesh.traverse((child) => {
    if (child.userData && child.userData.part) {
      const name = child.userData.part;
      if (!parts.has(name)) parts.set(name, []);
      parts.get(name).push(snapshotPart(child));
    }
  });
  const root = snapshotPart(mesh);
  const partCount = [...parts.values()].reduce((total, snapshots) => total + snapshots.length, 0);

  let currentName = ANIMATION_NAMES[0];
  let elapsed = 0;
  let playing = false;
  let reducedMotion = false;
  let disposed = false;
  let phase = 0;

  const part = (name) => parts.get(name) || [];

  function restore(snap, weight = 1) {
    const target = snap.part;
    target.position.lerp(snap.position, weight);
    target.rotation.x += (snap.rotation.x - target.rotation.x) * weight;
    target.rotation.y += (snap.rotation.y - target.rotation.y) * weight;
    target.rotation.z += (snap.rotation.z - target.rotation.z) * weight;
    target.scale.lerp(snap.scale, weight);
  }

  function restoreAll(weight) {
    for (const snapshots of parts.values()) {
      for (const snap of snapshots) restore(snap, weight);
    }
    restore(root, weight);
  }

  function neutral() {
    restoreAll(1);
  }

  function idle(_dt) {
    phase += _dt * 1.8;
    const breath = Math.sin(phase) * 0.02;
    const bob = Math.sin(phase * 0.85) * 0.012;
    mesh.scale.y = root.scale.y * (1 + breath * 0.5);
    for (const head of part('head')) head.part.position.y = head.position.y + bob;
    for (const tail of part('tail')) tail.part.rotation.z = tail.rotation.z + Math.sin(phase * 1.3) * 0.10;
    ['wingL', 'wingR'].forEach((name, index) => {
      for (const wing of part(name)) {
        wing.part.rotation.z = wing.rotation.z + Math.sin(phase * 2.2 + index) * 0.06;
      }
    });
  }

  function trot(_dt) {
    phase += _dt * 6.5;
    const swing = Math.sin(phase);
    for (const [name, sign] of [['legFL', 1], ['legBR', 1], ['legFR', -1], ['legBL', -1]]) {
      for (const leg of part(name)) leg.part.rotation.x = leg.rotation.x + swing * sign * 0.32;
    }
    mesh.position.y = root.position.y + Math.abs(Math.sin(phase)) * 0.035;
    for (const head of part('head')) head.part.position.y = head.position.y + Math.sin(phase * 2) * 0.02;
  }

  function jump(_dt) {
    const t = Math.min(elapsed / DURATION.Jump_Arc, 1);
    const arc = Math.sin(Math.PI * t);
    mesh.position.y = root.position.y + arc * 0.34;
    const stretch = 1 + Math.sin(Math.PI * t) * 0.07 - (t < 0.18 ? 0.06 * (1 - t / 0.18) : 0);
    mesh.scale.y = root.scale.y * stretch;
    mesh.rotation.z = root.rotation.z + Math.sin(Math.PI * t) * 0.06;
    // Completion is handled by the ease-back block in update() so current()
    // never reports a stale one-shot animation.
  }

  function interact(_dt) {
    const t = Math.min(elapsed / DURATION.Action_Interact, 1);
    const nod = Math.sin(t * Math.PI * 2) * (1 - t);
    for (const head of part('head')) head.part.rotation.x = head.rotation.x + nod * 0.28;
    const pulse = 1 + Math.sin(Math.PI * t) * 0.06;
    mesh.scale.set(root.scale.x * pulse, root.scale.y * pulse, root.scale.z * pulse);
  }

  const RUNNERS = {
    Idle_Breathe: idle,
    Locomotion_Trot: trot,
    Jump_Arc: jump,
    Action_Interact: interact,
  };

  return {
    update(dt) {
      if (disposed) return;
      const step = clampDt(dt);
      if (reducedMotion) {
        neutral();
        return;
      }
      if (playing && DURATION[currentName] && elapsed >= DURATION[currentName]) {
        // One-shot finished: ease back to the ambient idle beat.
        const weight = decay(12, step);
        restoreAll(weight);
        currentName = ANIMATION_NAMES[0];
        playing = false;
      }
      elapsed += step;
      const runner = playing ? RUNNERS[currentName] : idle;
      if (runner) runner(step);
    },
    play(name) {
      if (disposed) return false;
      if (!ANIMATION_NAMES.includes(name)) return false;
      currentName = name;
      elapsed = 0;
      playing = true;
      return true;
    },
    setReducedMotion(value) {
      if (disposed) return;
      reducedMotion = Boolean(value);
      if (reducedMotion) {
        playing = false;
        neutral();
      }
    },
    current() {
      return currentName;
    },
    stats() {
      return { animation: currentName, playing, reducedMotion, parts: partCount };
    },
    dispose() {
      if (disposed) return;
      neutral();
      parts.clear();
      disposed = true;
    },
  };
}

/** Shared reduced-motion resolver used by the viewer when no option is passed. */
export function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}
