/**
 * Habitat diorama shells and signature props.
 *
 * Agreed creative brief: open-front stage, 6.0 x 6.0 x 3.0 m, +Y up, floor at
 * y = 0, origin at AABB bottom-center. Repeated flora uses InstancedMesh.
 */

import * as THREE from '../../vendor/three/three.module.js';

export const HABITATS = ['savanna', 'forest', 'ocean', 'jungle'];

export const HABITAT_THEMES = {
  savanna: {
    skyTop: '#7EC8E3', skyHorizon: '#FFE3A3', ground: '#D9B871',
    wall: '#C9A55C', background: '#BFE3F2', label: 'Savanna',
  },
  forest: {
    skyTop: '#8FC7A6', skyHorizon: '#E8F0C8', ground: '#7A9B5B',
    wall: '#5E7C4A', background: '#DCEBD2', label: 'Forest',
  },
  ocean: {
    skyTop: '#6FB6DE', skyHorizon: '#C7EEF5', ground: '#E8D9A8',
    wall: '#8FC9D6', background: '#CDEEF7', label: 'Ocean',
  },
  jungle: {
    skyTop: '#6FAE86', skyHorizon: '#D6E9A8', ground: '#5F8A4A',
    wall: '#3F6B3A', background: '#D7EBC9', label: 'Jungle',
  },
};

function makeMaterial(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, ...options });
}

/** Deterministic RNG so QA bounds and renders are reproducible. */
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const seedFor = (name) => [...name].reduce((acc, char) => (acc * 31 + char.charCodeAt(0)) >>> 0, 7);

/**
 * Open-front stage shell. AABB is exactly 6 x 6 x 3 with floor at y = 0.
 * @param {string} habitat one of HABITATS
 * @returns {THREE.Group}
 */
export function buildHabitatShell(habitat) {
  const id = HABITATS.includes(habitat) ? habitat : HABITATS[0];
  const theme = HABITAT_THEMES[id];
  const group = new THREE.Group();
  group.userData.habitat = id;
  group.userData.part = 'shell';

  // Floor (zero thickness keeps min.y at exactly 0).
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), makeMaterial(theme.ground, { side: THREE.DoubleSide }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = true;
  group.add(floor);

  // Curved-feel backdrop: vertical gradient built from vertex colours.
  const backdropGeometry = new THREE.PlaneGeometry(6, 3, 1, 6);
  const colors = [];
  const top = new THREE.Color(theme.skyTop);
  const horizon = new THREE.Color(theme.skyHorizon);
  const pos = backdropGeometry.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const t = THREE.MathUtils.clamp((pos.getY(i) + 1.5) / 3, 0, 1);
    const color = horizon.clone().lerp(top, t);
    colors.push(color.r, color.g, color.b);
  }
  backdropGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const backdrop = new THREE.Mesh(
    backdropGeometry,
    makeMaterial('#ffffff', { vertexColors: true, side: THREE.DoubleSide, roughness: 1 })
  );
  backdrop.position.set(0, 1.5, -2.98);
  backdrop.receiveShadow = true;
  group.add(backdrop);

  // Low side walls + front lip create the "toy stage" silhouette.
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 6), makeMaterial(theme.wall));
    wall.position.set(side * 2.96, 0.225, 0);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);
  }
  const lip = new THREE.Mesh(new THREE.BoxGeometry(6, 0.22, 0.08), makeMaterial(theme.wall));
  lip.position.set(0, 0.11, 2.96);
  lip.receiveShadow = true;
  group.add(lip);

  return group;
}

function addInstanced(group, geometry, color, positions, options = {}) {
  const { part, ...materialOptions } = options;
  const mesh = new THREE.InstancedMesh(geometry, makeMaterial(color, materialOptions), positions.length);
  const dummy = new THREE.Object3D();
  positions.forEach((item, index) => {
    dummy.position.set(item.x, item.y, item.z);
    dummy.rotation.set(item.rx || 0, item.ry || 0, item.rz || 0);
    dummy.scale.set(item.sx ?? 1, item.sy ?? 1, item.sz ?? 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    if (item.color) mesh.setColorAt(index, new THREE.Color(item.color));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.part = part || 'flora';
  mesh.computeBoundingBox();
  group.add(mesh);
  return mesh;
}

function tree(group, x, z, height, trunkColor, leafColor, rounded) {
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09 * height, 0.13 * height, height * 0.6, 6),
    makeMaterial(trunkColor)
  );
  trunk.position.set(x, height * 0.3, z);
  trunk.castShadow = true;
  group.add(trunk);

  if (rounded) {
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(height * 0.42, 9, 6), makeMaterial(leafColor));
    canopy.scale.set(1.25, 0.55, 1.1);
    canopy.position.set(x, height * 0.72, z);
    canopy.castShadow = true;
    group.add(canopy);
  } else {
    for (let i = 0; i < 2; i += 1) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(height * (0.32 - i * 0.07), height * 0.45, 7),
        makeMaterial(leafColor)
      );
      cone.position.set(x, height * (0.62 + i * 0.22), z);
      cone.castShadow = true;
      group.add(cone);
    }
  }
}

/**
 * Signature props for a habitat, all inside the 6 x 6 stage footprint.
 * @param {string} habitat one of HABITATS
 * @returns {THREE.Group} with at least one InstancedMesh
 */
export function buildHabitatProps(habitat) {
  const id = HABITATS.includes(habitat) ? habitat : HABITATS[0];
  const random = seededRandom(seedFor(id));
  const group = new THREE.Group();
  group.userData.habitat = id;
  group.userData.part = 'props';

  const scatter = (count, minY = 0) => Array.from({ length: count }, () => ({
    x: (random() - 0.5) * 5.2,
    y: minY + random() * 0.05,
    z: (random() - 0.5) * 5.2,
    ry: random() * Math.PI * 2,
    sx: 0.7 + random() * 0.6,
    sy: 0.7 + random() * 0.6,
    sz: 0.7 + random() * 0.6,
  }));

  if (id === 'savanna') {
    tree(group, -2.0, -1.6, 1.9, '#8B6B3F', '#6E9B45', true);
    tree(group, 2.1, -0.9, 1.6, '#8B6B3F', '#7FA84E', true);
    tree(group, 1.4, -2.1, 1.4, '#8B6B3F', '#6E9B45', true);
    addInstanced(group, new THREE.DodecahedronGeometry(0.28, 0), '#9A8B72', scatter(6), { part: 'rocks' });
    addInstanced(group, new THREE.ConeGeometry(0.12, 0.42, 5), '#B7C96A', scatter(120), { part: 'grass' });
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(0.85, 20),
      makeMaterial('#6FC1D8', { transparent: true, opacity: 0.8, roughness: 0.2 })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(0.6, 0.03, 1.4);
    group.add(water);
  } else if (id === 'forest') {
    tree(group, -2.1, -1.8, 2.2, '#7A5433', '#3F7A43', false);
    tree(group, -0.9, -2.2, 1.8, '#7A5433', '#4C8A4B', false);
    tree(group, 1.2, -1.9, 2.1, '#7A5433', '#3F7A43', false);
    tree(group, 2.2, -0.6, 1.7, '#7A5433', '#4C8A4B', false);
    const logs = scatter(3);
    addInstanced(group, new THREE.CylinderGeometry(0.16, 0.16, 0.9, 7), '#7A5433', logs.map((p) => ({ ...p, y: 0.16, rz: Math.PI / 2 })), { part: 'logs' });
    addInstanced(group, new THREE.ConeGeometry(0.13, 0.26, 7), '#D96B5B', scatter(28), { part: 'mushrooms' });
  } else if (id === 'ocean') {
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 5.8),
      makeMaterial('#53B6D6', { transparent: true, opacity: 0.45, roughness: 0.15 })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.04;
    group.add(water);
    const coral = scatter(42).map((p, i) => ({ ...p, color: ['#F28B82', '#FFB74D', '#BA68C8', '#4FC3A1'][i % 4] }));
    addInstanced(group, new THREE.ConeGeometry(0.15, 0.55, 5), '#ffffff', coral, { part: 'coral' });
    addInstanced(group, new THREE.CylinderGeometry(0.035, 0.05, 0.95, 5), '#2E8B57', scatter(26), { part: 'kelp' });
    addInstanced(group, new THREE.DodecahedronGeometry(0.32, 0), '#8FA6A0', scatter(7), { part: 'rocks' });
  } else {
    tree(group, -2.2, -1.7, 2.3, '#6B4B2A', '#2E7D43', true);
    tree(group, -0.6, -2.2, 2.0, '#6B4B2A', '#38964F', true);
    tree(group, 1.4, -2.0, 2.2, '#6B4B2A', '#2E7D43', true);
    tree(group, 2.3, -0.5, 1.8, '#6B4B2A', '#38964F', true);
    addInstanced(group, new THREE.CylinderGeometry(0.025, 0.025, 0.9, 4), '#4E9B5C', scatter(16).map((p) => ({ ...p, y: 0.6 })), { part: 'vines' });
    addInstanced(group, new THREE.ConeGeometry(0.2, 0.5, 5), '#7BC96F', scatter(30), { part: 'leaves' });
  }

  return group;
}

/** Convenience: shell + props as one group. */
export function buildHabitatDiorama(habitat) {
  const group = new THREE.Group();
  group.add(buildHabitatShell(habitat));
  group.add(buildHabitatProps(habitat));
  group.userData.habitat = HABITATS.includes(habitat) ? habitat : HABITATS[0];
  return group;
}
