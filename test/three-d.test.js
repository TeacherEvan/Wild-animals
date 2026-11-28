/**
 * Unit tests for the src/three-d module family.
 *
 * These are pure-math / scene-graph tests: they run under jsdom with no
 * WebGLRenderer, canvas context, or browser-only API. Three is imported from
 * the vendored ESM build so the suite exercises the exact module the app will
 * load in production (and so it stays compatible with `script-src 'self'`).
 *
 * The modules under test are being built in parallel; this file encodes the
 * agreed contract so the implementation has an executable specification.
 */

import { describe, it, expect } from 'vitest';
import * as THREE from '../vendor/three/three.module.js';
import { ANIMAL_SPECIES, buildAnimalMesh } from '../src/three-d/animals.js';
import { HABITATS, buildHabitatShell, buildHabitatProps } from '../src/three-d/habitats.js';
import { ANIMATION_NAMES, createAnimator } from '../src/three-d/animations.js';

const REQUIRED_SPECIES = ['Lion', 'Tiger', 'Elephant', 'Dolphin'];
const REQUIRED_HABITATS = ['savanna', 'forest', 'ocean', 'jungle'];
const REQUIRED_ANIMATIONS = ['Idle_Breathe', 'Locomotion_Trot', 'Jump_Arc', 'Action_Interact'];

/** World-space AABB. updateMatrixWorld keeps results deterministic under jsdom. */
function boundsOf(group) {
  group.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(group);
}

/** Triangle count including InstancedMesh multiplicity. */
function triangleCount(root) {
  let total = 0;
  root.traverse((object) => {
    const geometry = object.geometry;
    if (!geometry) return;
    const position = geometry.getAttribute('position');
    if (!position) return;
    const index = geometry.getIndex();
    const trianglesPerInstance = (index ? index.count : position.count) / 3;
    const instances = object.isInstancedMesh ? object.count : 1;
    total += trianglesPerInstance * instances;
  });
  return total;
}

function containsInstancedMesh(root) {
  let found = false;
  root.traverse((object) => {
    if (object.isInstancedMesh) found = true;
  });
  return found;
}

/** Flat numeric transform snapshot, used to compare frame-rate independence. */
function transformSnapshot(root) {
  const snapshot = [];
  root.traverse((object) => {
    snapshot.push([
      ...object.position.toArray(),
      ...object.scale.toArray(),
      ...object.quaternion.toArray(),
    ]);
  });
  return snapshot;
}

function transformsFinite(root) {
  let finite = true;
  root.traverse((object) => {
    const values = [
      ...object.position.toArray(),
      ...object.scale.toArray(),
      ...object.quaternion.toArray(),
    ];
    if (!values.every(Number.isFinite)) finite = false;
  });
  return finite;
}

function expectSnapshotsClose(actual, expected, tolerance = 0.05) {
  expect(actual.length, 'transform snapshot length').toBe(expected.length);
  actual.forEach((values, index) => {
    values.forEach((value, component) => {
      expect(
        Math.abs(value - expected[index][component]),
        `transform[${index}][${component}]`,
      ).toBeLessThanOrEqual(tolerance);
    });
  });
}

describe('animal species catalogue', () => {
  it('is non-empty and contains the four headline species', () => {
    expect(Array.isArray(ANIMAL_SPECIES)).toBe(true);
    expect(ANIMAL_SPECIES.length).toBeGreaterThan(0);

    for (const name of REQUIRED_SPECIES) {
      expect(
        ANIMAL_SPECIES.some((species) => species.name === name),
        `missing species: ${name}`,
      ).toBe(true);
    }
  });

  it('every record carries name, emoji, habitat, palette and features', () => {
    for (const species of ANIMAL_SPECIES) {
      expect(species, 'species record').toBeTypeOf('object');
      expect(species.name, 'name').toBeTypeOf('string');
      expect(species.name.length, 'name').toBeGreaterThan(0);
      expect(species).toHaveProperty('emoji');
      expect(species).toHaveProperty('habitat');
      expect(species).toHaveProperty('palette');
      expect(species).toHaveProperty('features');
    }
  });
});

describe('static-sculpt animal meshes', () => {
  it('builds a low-poly Group rooted at the bottom-centre for every species', () => {
    for (const species of ANIMAL_SPECIES) {
      const label = species.name;
      const group = buildAnimalMesh(label);

      expect(group, label).toBeInstanceOf(THREE.Group);
      expect(group.userData.species, `${label} userData.species`).toBeDefined();

      const box = boundsOf(group);
      expect(box.isEmpty(), `${label} bounds`).toBe(false);
      expect(Math.abs(box.min.y), `${label} floor offset`).toBeLessThanOrEqual(0.01);

      // Sanity: roughly 1 m tall, never a scale explosion.
      const height = box.max.y - box.min.y;
      expect(height, `${label} height`).toBeGreaterThan(0.2);
      expect(height, `${label} height`).toBeLessThan(3);

      const triangles = triangleCount(group);
      expect(triangles, `${label} triangles`).toBeGreaterThan(0);
      expect(triangles, `${label} triangles`).toBeLessThanOrEqual(2000);
    }
  });
});

describe('habitat catalogue', () => {
  it('exposes the four habitat ids', () => {
    expect(Array.isArray(HABITATS)).toBe(true);
    const ids = HABITATS.map((entry) => (typeof entry === 'string' ? entry : entry.id));
    for (const id of REQUIRED_HABITATS) {
      expect(ids, `missing habitat: ${id}`).toContain(id);
    }
  });

  it.each(REQUIRED_HABITATS)('builds a 6.0 x 6.0 x 3.0 m shell for %s', (id) => {
    const shell = buildHabitatShell(id);
    expect(shell, id).toBeInstanceOf(THREE.Group);

    const box = boundsOf(shell);
    expect(box.isEmpty(), `${id} shell bounds`).toBe(false);

    const size = box.getSize(new THREE.Vector3());
    // 0.1 m tolerance stays inside the documented <= 2.5% bounds-error gate.
    expect(Math.abs(size.x - 6), `${id} shell width`).toBeLessThanOrEqual(0.1);
    expect(Math.abs(size.z - 6), `${id} shell depth`).toBeLessThanOrEqual(0.1);
    expect(Math.abs(size.y - 3), `${id} shell height`).toBeLessThanOrEqual(0.1);
    expect(Math.abs(box.min.y), `${id} shell floor`).toBeLessThanOrEqual(0.05);
    expect(Math.abs(box.max.y - 3), `${id} shell ceiling`).toBeLessThanOrEqual(0.1);
    expect(triangleCount(shell), `${id} shell triangles`).toBeGreaterThan(0);
  });

  it.each(REQUIRED_HABITATS)('builds instanced props for %s', (id) => {
    const props = buildHabitatProps(id);
    expect(props, id).toBeInstanceOf(THREE.Group);
    expect(containsInstancedMesh(props), `${id} has InstancedMesh`).toBe(true);
  });
});

describe('procedural animation controller', () => {
  it('exposes exactly the four agreed animation names', () => {
    expect(ANIMATION_NAMES).toEqual(REQUIRED_ANIMATIONS);
  });

  it('returns a controller with the full lifecycle API', () => {
    const mesh = buildAnimalMesh('Lion');
    const animator = createAnimator(mesh);

    expect(animator).toBeTypeOf('object');
    for (const method of ['update', 'play', 'setReducedMotion', 'dispose']) {
      expect(typeof animator[method], method).toBe('function');
    }
    animator.dispose();
  });

  it('plays every named animation and tolerates unknown names', () => {
    const mesh = buildAnimalMesh('Tiger');
    const animator = createAnimator(mesh);

    for (const name of ANIMATION_NAMES) {
      expect(() => animator.play(name), `play(${name})`).not.toThrow();
      expect(() => animator.update(1 / 60), `update after ${name}`).not.toThrow();
    }
    expect(() => animator.play('Not_An_Animation')).not.toThrow();
    expect(transformsFinite(mesh)).toBe(true);
    animator.dispose();
  });

  it('is frame-rate independent: 60 x 1/60 matches 30 x 1/30', () => {
    const meshA = buildAnimalMesh('Lion');
    const meshB = buildAnimalMesh('Lion');
    const animatorA = createAnimator(meshA);
    const animatorB = createAnimator(meshB);

    animatorA.play('Locomotion_Trot');
    animatorB.play('Locomotion_Trot');
    for (let frame = 0; frame < 60; frame += 1) animatorA.update(1 / 60);
    for (let frame = 0; frame < 30; frame += 1) animatorB.update(1 / 30);

    expectSnapshotsClose(transformSnapshot(meshA), transformSnapshot(meshB));
    animatorA.dispose();
    animatorB.dispose();
  });

  it('clamps degenerate dt values without corrupting transforms', () => {
    const mesh = buildAnimalMesh('Lion');
    const animator = createAnimator(mesh);
    animator.play('Idle_Breathe');

    for (const dt of [0, -1, 100]) {
      expect(() => animator.update(dt), `update(${dt})`).not.toThrow();
      expect(transformsFinite(mesh), `finite transforms after dt=${dt}`).toBe(true);
    }
    animator.dispose();
  });

  it('is safe under reduced motion', () => {
    const mesh = buildAnimalMesh('Dolphin');
    const animator = createAnimator(mesh);

    expect(() => animator.setReducedMotion(true)).not.toThrow();
    for (const name of ANIMATION_NAMES) {
      expect(() => animator.play(name), `play(${name}) in reduced motion`).not.toThrow();
      expect(() => animator.update(1 / 60), 'update in reduced motion').not.toThrow();
    }
    expect(() => animator.update(100), 'large dt in reduced motion').not.toThrow();
    expect(transformsFinite(mesh)).toBe(true);

    expect(() => animator.setReducedMotion(false)).not.toThrow();
    expect(() => animator.update(1 / 60)).not.toThrow();
    animator.dispose();
  });

  it('dispose is idempotent', () => {
    const mesh = buildAnimalMesh('Elephant');
    const animator = createAnimator(mesh);
    animator.play('Action_Interact');
    animator.update(1 / 60);

    expect(() => animator.dispose(), 'first dispose').not.toThrow();
    expect(() => animator.dispose(), 'second dispose').not.toThrow();
  });
});
