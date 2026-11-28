/**
 * Low-poly animal sculpts for Wild Animals Adventure 3D.
 *
 * Surgical-building Phase 3 / creative brief:
 *   - static sculpts (no bone rigs), 1 unit = 1 m, +Y up
 *   - origin at AABB bottom-center, normalized height 1.0 m
 *   - < 2000 triangles per sculpt, flat-shaded toy-like palette
 *
 * Every mesh is tagged with userData.part so the transform-driven animator can
 * address head / legs / tail / wings without a skeleton.
 */

import * as THREE from '../../vendor/three/three.module.js';

const geometryCache = new Map();
const materialCache = new Map();

function sphereGeometry(radius = 1, width = 8, height = 6) {
  const key = `s:${radius}:${width}:${height}`;
  if (!geometryCache.has(key)) {
    geometryCache.set(key, new THREE.SphereGeometry(radius, width, height));
  }
  return geometryCache.get(key);
}

function boxGeometry() {
  if (!geometryCache.has('box')) geometryCache.set('box', new THREE.BoxGeometry(1, 1, 1));
  return geometryCache.get('box');
}

function coneGeometry(radius = 1, height = 1, segments = 6) {
  const key = `c:${radius}:${height}:${segments}`;
  if (!geometryCache.has(key)) {
    geometryCache.set(key, new THREE.ConeGeometry(radius, height, segments));
  }
  return geometryCache.get(key);
}

function cylinderGeometry(radius = 1, height = 1, segments = 6) {
  const key = `y:${radius}:${height}:${segments}`;
  if (!geometryCache.has(key)) {
    geometryCache.set(key, new THREE.CylinderGeometry(radius, radius, height, segments));
  }
  return geometryCache.get(key);
}

function material(color, options = {}) {
  const key = `${color}:${options.transparent ? 1 : 0}:${options.opacity ?? 1}`;
  if (!materialCache.has(key)) {
    materialCache.set(
      key,
      new THREE.MeshStandardMaterial({
        color,
        flatShading: true,
        roughness: 0.82,
        metalness: 0.02,
        ...options,
      })
    );
  }
  return materialCache.get(key);
}

function place(group, geometry, color, position, scale, rotation, part, options) {
  const mesh = new THREE.Mesh(geometry, material(color, options));
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  if (rotation) mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  if (part) mesh.userData.part = part;
  group.add(mesh);
  return mesh;
}

function eyes(group, x, y, z, radius = 0.028) {
  for (const side of [-1, 1]) {
    place(group, sphereGeometry(), '#1c1c22', [side * x, y, z], [radius, radius, radius]);
  }
}

/** Complete species roster mirrored from game-core.js (emoji + habitat labels preserved). */
export const ANIMAL_SPECIES = [
  { name: 'Lion', emoji: '🦁', habitat: 'Savanna', palette: { base: '#D9A441', accent: '#8B5A1F' }, features: ['mane', 'tail'] },
  { name: 'Tiger', emoji: '🐯', habitat: 'Jungle', palette: { base: '#E8852E', accent: '#2B2B2B' }, features: ['stripes', 'tail'] },
  { name: 'Elephant', emoji: '🐘', habitat: 'Savanna', palette: { base: '#9AA0A6', accent: '#6C757D' }, features: ['trunk', 'bigEars', 'tail'] },
  { name: 'Giraffe', emoji: '🦒', habitat: 'Savanna', palette: { base: '#E3B76F', accent: '#9B6B32' }, features: ['longNeck', 'spots', 'horns', 'tail'] },
  { name: 'Bear', emoji: '🐻', habitat: 'Forest', palette: { base: '#8B5A3C', accent: '#5C3A21' }, features: ['roundEars', 'tail'] },
  { name: 'Zebra', emoji: '🦓', habitat: 'Savanna', palette: { base: '#F2F0E6', accent: '#24252A' }, features: ['stripes', 'mane', 'tail'] },
  { name: 'Rhino', emoji: '🦏', habitat: 'Savanna', palette: { base: '#7A7F85', accent: '#55595E' }, features: ['horn', 'tail'] },
  { name: 'Wolf', emoji: '🐺', habitat: 'Forest', palette: { base: '#8C9299', accent: '#5A6068' }, features: ['pointedEars', 'tail'] },
  { name: 'Fox', emoji: '🦊', habitat: 'Forest', palette: { base: '#E2702E', accent: '#FFF6E8' }, features: ['pointedEars', 'bigTail'] },
  { name: 'Leopard', emoji: '🐆', habitat: 'Forest', palette: { base: '#D9A441', accent: '#2B2B2B' }, features: ['spots', 'tail'] },
  { name: 'Kangaroo', emoji: '🦘', habitat: 'Grassland', palette: { base: '#C18450', accent: '#8A5A32' }, features: ['pouch', 'bigTail', 'longEars'] },
  { name: 'Koala', emoji: '🐨', habitat: 'Forest', palette: { base: '#9AA0A6', accent: '#5A6068' }, features: ['roundEars'] },
  { name: 'Monkey', emoji: '🐵', habitat: 'Jungle', palette: { base: '#A9744F', accent: '#6B4429' }, features: ['roundEars', 'tail'] },
  { name: 'Gorilla', emoji: '🦍', habitat: 'Jungle', palette: { base: '#4A4F55', accent: '#2E3236' }, features: ['roundEars'] },
  { name: 'Penguin', emoji: '🐧', habitat: 'Ocean', palette: { base: '#2B2F36', accent: '#FFFFFF' }, features: ['flippers', 'beak'] },
  { name: 'Eagle', emoji: '🦅', habitat: 'Mountains', palette: { base: '#8B5A3C', accent: '#F2F0E6' }, features: ['wings', 'beak', 'tail'] },
  { name: 'Octopus', emoji: '🐙', habitat: 'Ocean', palette: { base: '#8E5AA8', accent: '#C58FD6' }, features: ['tentacles'] },
  { name: 'Dolphin', emoji: '🐬', habitat: 'Ocean', palette: { base: '#5B9BD5', accent: '#DCEAF7' }, features: ['fins', 'beak'] },
  { name: 'Shark', emoji: '🦈', habitat: 'Ocean', palette: { base: '#6C757D', accent: '#DCEAF7' }, features: ['fins', 'beak'] },
  { name: 'Frog', emoji: '🐸', habitat: 'Pond', palette: { base: '#7CB342', accent: '#4B7F28' }, features: ['eyesBulge'] },
  { name: 'Camel', emoji: '🐪', habitat: 'Desert', palette: { base: '#C19A6B', accent: '#8A6644' }, features: ['hump', 'longNeck', 'tail'] },
  { name: 'Crocodile', emoji: '🐊', habitat: 'River', palette: { base: '#6B7A3A', accent: '#455027' }, features: ['snout', 'spikes', 'tail'] },
  { name: 'Hippo', emoji: '🦛', habitat: 'River', palette: { base: '#8A9096', accent: '#666C72' }, features: ['bigHead', 'tail'] },
  { name: 'Cheetah', emoji: '🐆', habitat: 'Savanna', palette: { base: '#E3B76F', accent: '#2B2B2B' }, features: ['spots', 'tail'] },
  { name: 'Parrot', emoji: '🦜', habitat: 'Jungle', palette: { base: '#2E8B57', accent: '#FFD700' }, features: ['wings', 'beak', 'tail'] },
  { name: 'Turtle', emoji: '🐢', habitat: 'Ocean', palette: { base: '#4F8A5B', accent: '#A7C957' }, features: ['shell', 'flippers'] },
  { name: 'Owl', emoji: '🦉', habitat: 'Forest', palette: { base: '#8B6B4A', accent: '#D9C3A5' }, features: ['wings', 'beak', 'roundEars'] },
  { name: 'Squirrel', emoji: '🐿️', habitat: 'Forest', palette: { base: '#A0522D', accent: '#D9A441' }, features: ['bigTail', 'pointedEars'] },
  { name: 'Hedgehog', emoji: '🦔', habitat: 'Forest', palette: { base: '#8B7355', accent: '#5A4B37' }, features: ['spikes', 'pointedEars'] },
  { name: 'Bee', emoji: '🐝', habitat: 'Garden', palette: { base: '#F2C94C', accent: '#2B2B2B' }, features: ['stripes', 'wings'] },
];

const SPECIES_BY_NAME = new Map(ANIMAL_SPECIES.map((entry) => [entry.name.toLowerCase(), entry]));

function buildQuadruped(species) {
  const group = new THREE.Group();
  const has = (flag) => species.features.includes(flag);
  const { base, accent } = species.palette;
  const longNeck = has('longNeck');
  const headY = longNeck ? 1.28 : 0.80;
  const headZ = longNeck ? -0.62 : -0.56;

  // Torso and belly.
  place(group, sphereGeometry(), base, [0, 0.56, 0], [0.46, 0.32, 0.58], null, 'body');
  place(group, sphereGeometry(), accent, [0, 0.44, -0.06], [0.36, 0.16, 0.46]);

  // Four legs, individually tagged for the trot animation.
  const legPositions = [
    [-0.26, 0.20, -0.34, 'legFL'],
    [0.26, 0.20, -0.34, 'legFR'],
    [-0.26, 0.20, 0.34, 'legBL'],
    [0.26, 0.20, 0.34, 'legBR'],
  ];
  for (const [x, y, z, part] of legPositions) {
    place(group, cylinderGeometry(), base, [x, y, z], [0.075, 0.40, 0.075], null, part);
    place(group, sphereGeometry(), accent, [x, 0.045, z], [0.085, 0.05, 0.10]);
  }

  if (longNeck) {
    place(group, cylinderGeometry(), base, [0, 1.00, headZ + 0.08], [0.13, 0.56, 0.13], [0.12, 0, 0], 'neck');
  }

  // Head, muzzle, eyes, ears.
  place(group, sphereGeometry(), base, [0, headY, headZ], has('bigHead') ? [0.30, 0.28, 0.30] : [0.22, 0.21, 0.22], null, 'head');
  place(group, sphereGeometry(), accent, [0, headY - 0.07, headZ - 0.19], [0.13, 0.09, 0.15]);
  eyes(group, 0.10, headY + 0.05, headZ - 0.18);
  for (const side of [-1, 1]) {
    if (has('roundEars')) {
      place(group, sphereGeometry(), base, [side * 0.17, headY + 0.19, headZ + 0.02], [0.09, 0.10, 0.06]);
    } else {
      const tall = has('pointedEars') || has('longEars') ? 0.20 : 0.14;
      place(group, coneGeometry(), base, [side * 0.14, headY + 0.18 + tall / 4, headZ + 0.02], [0.075, tall, 0.075]);
    }
    if (has('bigEars')) {
      place(group, sphereGeometry(), base, [side * 0.31, headY + 0.02, headZ + 0.04], [0.21, 0.22, 0.05]);
    }
  }

  // Tail.
  if (has('bigTail')) {
    place(group, coneGeometry(), base, [0, 0.62, 0.72], [0.13, 0.66, 0.13], [-0.95, 0, 0], 'tail');
  } else if (has('tail')) {
    place(group, cylinderGeometry(), accent, [0, 0.68, 0.60], [0.045, 0.36, 0.045], [-0.75, 0, 0], 'tail');
    place(group, sphereGeometry(), accent, [0, 0.84, 0.76], [0.07, 0.07, 0.07]);
  }

  // Feature sculpts.
  if (has('mane')) {
    place(group, sphereGeometry(), accent, [0, headY - 0.02, headZ + 0.13], [0.32, 0.34, 0.22]);
  }
  if (has('stripes')) {
    for (let i = 0; i < 5; i += 1) {
      const z = -0.38 + i * 0.19;
      place(group, boxGeometry(), accent, [0, 0.56, z], [0.94, 0.05, 0.075], [0, 0, (i % 2 ? 0.08 : -0.08)]);
    }
  }
  if (has('spots')) {
    const spots = [[-0.38, 0.72, -0.2], [0.34, 0.66, 0.1], [-0.25, 0.55, 0.34], [0.30, 0.78, 0.38], [0.12, 0.70, -0.42], [-0.40, 0.48, 0.12]];
    for (const [x, y, z] of spots) {
      place(group, sphereGeometry(), accent, [x, y, z], [0.07, 0.035, 0.07]);
    }
  }
  if (has('trunk')) {
    let z = headZ - 0.2;
    let y = headY - 0.07;
    for (let i = 0; i < 3; i += 1) {
      place(group, cylinderGeometry(), base, [0, y - i * 0.12, z - i * 0.05], [0.085 - i * 0.015, 0.15, 0.085 - i * 0.015], [0.35, 0, 0]);
    }
  }
  if (has('horn')) {
    place(group, coneGeometry(), accent, [0, headY, headZ - 0.30], [0.09, 0.32, 0.09], [-Math.PI / 2, 0, 0]);
  }
  if (has('horns')) {
    for (const side of [-1, 1]) {
      place(group, sphereGeometry(), accent, [side * 0.09, headY + 0.20, headZ - 0.02], [0.05, 0.07, 0.05]);
    }
  }
  if (has('hump')) {
    place(group, sphereGeometry(), accent, [0, 0.80, 0.16], [0.26, 0.24, 0.26]);
  }
  if (has('pouch')) {
    place(group, sphereGeometry(), accent, [0, 0.42, headZ + 0.06], [0.16, 0.18, 0.10]);
  }
  if (has('spikes')) {
    for (let i = 0; i < 10; i += 1) {
      const z = -0.42 + (i % 5) * 0.2;
      const x = i < 5 ? -0.18 : 0.18;
      place(group, coneGeometry(), accent, [x, 0.84, z], [0.045, 0.16, 0.045]);
    }
  }
  if (has('snout')) {
    place(group, boxGeometry(), base, [0, 0.62, -0.86], [0.30, 0.16, 0.52]);
  }
  return group;
}

function buildPenguin(species) {
  const group = new THREE.Group();
  const { base, accent } = species.palette;
  place(group, sphereGeometry(), base, [0, 0.52, 0], [0.34, 0.50, 0.32], null, 'body');
  place(group, sphereGeometry(), accent, [0, 0.48, -0.20], [0.25, 0.40, 0.14]);
  place(group, sphereGeometry(), base, [0, 0.94, -0.04], [0.21, 0.21, 0.21], null, 'head');
  eyes(group, 0.09, 0.98, -0.20, 0.026);
  place(group, coneGeometry(), '#F2A93B', [0, 0.88, -0.28], [0.065, 0.20, 0.065], [-Math.PI / 2, 0, 0], 'beak');
  for (const side of [-1, 1]) {
    place(group, boxGeometry(), base, [side * 0.38, 0.52, 0], [0.10, 0.42, 0.22], [0, 0, side * 0.18], side < 0 ? 'wingL' : 'wingR');
    place(group, boxGeometry(), '#F2A93B', [side * 0.16, 0.06, 0.06], [0.14, 0.06, 0.20]);
  }
  return group;
}

function buildBird(species) {
  const group = new THREE.Group();
  const { base, accent } = species.palette;
  place(group, sphereGeometry(), base, [0, 0.54, 0], [0.30, 0.34, 0.42], null, 'body');
  place(group, sphereGeometry(), accent, [0, 0.46, -0.20], [0.20, 0.20, 0.24]);
  place(group, sphereGeometry(), base, [0, 0.88, -0.30], [0.21, 0.21, 0.21], null, 'head');
  eyes(group, 0.10, 0.92, -0.45);
  place(group, coneGeometry(), '#F2A93B', [0, 0.84, -0.52], [0.075, 0.22, 0.075], [-Math.PI / 2, 0, 0], 'beak');
  for (const side of [-1, 1]) {
    place(group, boxGeometry(), base, [side * 0.42, 0.58, 0.02], [0.52, 0.07, 0.30], [0, 0, side * 0.25], side < 0 ? 'wingL' : 'wingR');
    place(group, cylinderGeometry(), '#F2A93B', [side * 0.12, 0.12, 0], [0.035, 0.24, 0.035]);
  }
  place(group, coneGeometry(), accent, [0, 0.52, 0.55], [0.16, 0.40, 0.16], [Math.PI / 2, 0, 0], 'tail');
  if (species.name === 'Owl') {
    for (const side of [-1, 1]) {
      place(group, coneGeometry(), base, [side * 0.15, 1.05, -0.30], [0.08, 0.16, 0.08]);
    }
  }
  return group;
}

function buildStreamlinedMarine(species) {
  const group = new THREE.Group();
  const { base, accent } = species.palette;
  place(group, sphereGeometry(), base, [0, 0.56, 0], [0.28, 0.30, 0.85], null, 'body');
  place(group, sphereGeometry(), accent, [0, 0.44, -0.10], [0.23, 0.12, 0.66]);
  place(group, sphereGeometry(), base, [0, 0.60, -0.76], [0.23, 0.23, 0.24], null, 'head');
  eyes(group, 0.18, 0.66, -0.88, 0.025);
  place(group, coneGeometry(), base, [0, 0.92, 0.10], [0.16, 0.42, 0.16], [0, 0, 0], 'fin');
  for (const side of [-1, 1]) {
    place(group, coneGeometry(), base, [side * 0.30, 0.46, -0.28], [0.12, 0.34, 0.12], [0, 0, side * 1.0], side < 0 ? 'wingL' : 'wingR');
    place(group, coneGeometry(), accent, [side * 0.13, 0.52, 0.90], [0.12, 0.32, 0.10], [Math.PI / 2, 0, side * 0.5], 'tail');
  }
  if (species.name === 'Shark') {
    place(group, coneGeometry(), base, [0, 0.56, -1.02], [0.16, 0.30, 0.16], [-Math.PI / 2, 0, 0], 'beak');
  }
  return group;
}

function buildOctopus(species) {
  const group = new THREE.Group();
  const { base, accent } = species.palette;
  place(group, sphereGeometry(), base, [0, 0.66, 0], [0.36, 0.40, 0.36], null, 'body');
  place(group, sphereGeometry(), accent, [0, 0.48, -0.24], [0.24, 0.16, 0.16]);
  eyes(group, 0.15, 0.72, -0.32, 0.035);
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2;
    const x = Math.cos(angle) * 0.26;
    const z = Math.sin(angle) * 0.26;
    place(
      group,
      cylinderGeometry(),
      i % 2 ? base : accent,
      [x * 1.5, 0.20, z * 1.5],
      [0.06, 0.42, 0.06],
      [Math.sin(angle) * 0.5, 0, -Math.cos(angle) * 0.5],
      i % 2 ? 'legFL' : 'legFR'
    );
  }
  return group;
}

function buildTurtle(species) {
  const group = new THREE.Group();
  const { base, accent } = species.palette;
  place(group, sphereGeometry(), accent, [0, 0.44, 0], [0.46, 0.28, 0.52], [0, 0, 0], 'body');
  place(group, sphereGeometry(), base, [0, 0.58, 0], [0.42, 0.22, 0.48]);
  place(group, sphereGeometry(), base, [0, 0.46, -0.55], [0.18, 0.18, 0.18], null, 'head');
  eyes(group, 0.10, 0.50, -0.68, 0.024);
  for (const side of [-1, 1]) {
    place(group, boxGeometry(), base, [side * 0.48, 0.28, -0.20], [0.32, 0.10, 0.20], [0, 0, side * 0.25], side < 0 ? 'wingL' : 'wingR');
    place(group, boxGeometry(), base, [side * 0.46, 0.26, 0.34], [0.26, 0.09, 0.18]);
  }
  return group;
}

function buildFrog(species) {
  const group = new THREE.Group();
  const { base, accent } = species.palette;
  place(group, sphereGeometry(), base, [0, 0.32, 0], [0.34, 0.26, 0.40], null, 'body');
  place(group, sphereGeometry(), accent, [0, 0.24, -0.08], [0.26, 0.12, 0.30]);
  for (const side of [-1, 1]) {
    place(group, sphereGeometry(), base, [side * 0.17, 0.55, -0.18], [0.13, 0.13, 0.13], null, 'head');
    place(group, sphereGeometry(), '#111116', [side * 0.17, 0.59, -0.28], [0.055, 0.055, 0.03]);
    place(group, cylinderGeometry(), base, [side * 0.30, 0.16, 0.16], [0.09, 0.30, 0.09], [0.6, 0, side * 0.4], side < 0 ? 'legFL' : 'legFR');
  }
  return group;
}

function buildCrocodile(species) {
  const group = new THREE.Group();
  const { base, accent } = species.palette;
  place(group, sphereGeometry(), base, [0, 0.34, 0], [0.34, 0.24, 0.86], null, 'body');
  place(group, boxGeometry(), base, [0, 0.32, -0.86], [0.36, 0.16, 0.56], null, 'head');
  place(group, boxGeometry(), accent, [0, 0.24, -0.88], [0.30, 0.06, 0.50]);
  eyes(group, 0.16, 0.46, -0.66, 0.03);
  place(group, coneGeometry(), base, [0, 0.34, 0.94], [0.20, 0.72, 0.20], [Math.PI / 2, 0, 0], 'tail');
  for (const z of [-0.5, -0.25, 0, 0.25, 0.5]) {
    place(group, coneGeometry(), accent, [0, 0.60, z], [0.06, 0.16, 0.06]);
  }
  for (const x of [-0.30, 0.30]) {
    for (const z of [-0.42, 0.42]) {
      place(group, cylinderGeometry(), base, [x, 0.13, z], [0.08, 0.26, 0.08]);
    }
  }
  return group;
}

function buildBee(species) {
  const group = new THREE.Group();
  const { base, accent } = species.palette;
  place(group, sphereGeometry(), base, [0, 0.50, 0], [0.24, 0.22, 0.36], null, 'body');
  for (const z of [-0.12, 0.08, 0.28]) {
    place(group, sphereGeometry(), accent, [0, 0.50, z], [0.245, 0.225, 0.055]);
  }
  place(group, sphereGeometry(), accent, [0, 0.54, -0.40], [0.18, 0.18, 0.18], null, 'head');
  eyes(group, 0.09, 0.58, -0.54, 0.03);
  for (const side of [-1, 1]) {
    place(group, sphereGeometry(), '#E8F4FF', [side * 0.24, 0.78, 0], [0.30, 0.03, 0.20], [0, 0, side * 0.3], side < 0 ? 'wingL' : 'wingR', { transparent: true, opacity: 0.75 });
  }
  return group;
}

const BUILDERS = {
  Penguin: buildPenguin,
  Eagle: buildBird,
  Parrot: buildBird,
  Owl: buildBird,
  Dolphin: buildStreamlinedMarine,
  Shark: buildStreamlinedMarine,
  Octopus: buildOctopus,
  Turtle: buildTurtle,
  Frog: buildFrog,
  Crocodile: buildCrocodile,
  Bee: buildBee,
};

/** Normalize any sculpt to 1.0 m tall, bottom-center origin (+Y up). */
function finalize(group, species) {
  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const height = size.y || 1;
  const scale = 1 / height;
  group.scale.setScalar(scale);
  group.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  const wrapper = new THREE.Group();
  wrapper.add(group);
  wrapper.userData.species = species.name;
  wrapper.userData.emoji = species.emoji;
  wrapper.userData.habitat = species.habitat;
  wrapper.userData.height = 1;
  return wrapper;
}

/**
 * Build one static low-poly sculpt.
 * @param {string} name animal name (case-insensitive)
 * @returns {THREE.Group} normalized 1 m sculpt with tagged parts
 */
export function buildAnimalMesh(name) {
  const species = SPECIES_BY_NAME.get(String(name || '').trim().toLowerCase());
  if (!species) throw new Error(`Unknown animal species: ${name}`);
  const builder = BUILDERS[species.name] || buildQuadruped;
  return finalize(builder(species), species);
}

/** Build every sculpt once; safe to call repeatedly (geometry/materials are cached). */
export function buildAllAnimalMeshes() {
  const meshes = new Map();
  for (const species of ANIMAL_SPECIES) {
    meshes.set(species.name, buildAnimalMesh(species.name));
  }
  return meshes;
}

export function getSpecies(name) {
  return SPECIES_BY_NAME.get(String(name || '').trim().toLowerCase()) || null;
}
