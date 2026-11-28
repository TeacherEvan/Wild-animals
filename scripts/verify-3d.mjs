#!/usr/bin/env node
/**
 * verify-3d.mjs — headless QA verifier for the Wild Animals 3D modules.
 *
 * Validates the spatial dimensions, geometry budgets, instancing and animation
 * contract agreed in spatial/creative_brief.json, then writes a JSON debrief to
 * spatial/qa_debrief.json. Exits 1 on any failed check.
 *
 * Run:  node scripts/verify-3d.mjs
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// THREE is loaded dynamically in main() so the warning filter below is
// registered before the vendored ESM file is evaluated.
let THREE = null;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPORT_PATH = path.join(ROOT, 'spatial', 'qa_debrief.json');
const THREE_PATH = path.join(ROOT, 'vendor', 'three', 'three.module.js');

const MODULE_FILES = {
  animals: 'src/three-d/animals.js',
  habitats: 'src/three-d/habitats.js',
  animations: 'src/three-d/animations.js',
};

const EXPECTED_ANIMATIONS = [
  'Idle_Breathe',
  'Locomotion_Trot',
  'Jump_Arc',
  'Action_Interact',
];

const SPEC = {
  // AABB size in [x, y, z]: 6 x 6 floor footprint in XZ, 3 m height along +Y.
  shellSize: [6.0, 3.0, 6.0],
  shellTolerancePct: 2.5,
  floorToleranceM: 0.02,
  maxVerticesPerMesh: 65535,
  maxSceneTriangles: 10000,
  maxAnimalTriangles: 2000,
  animalHeightRangeM: [0.75, 1.25],
  originToleranceM: 0.15,
};

const checks = [];
const notes = [];

function check(id, pass, detail) {
  checks.push({ id, pass: Boolean(pass), detail });
  return Boolean(pass);
}

function sha256(file) {
  if (!existsSync(file)) return null;
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function rel(target) {
  return path.relative(ROOT, target).split(path.sep).join('/');
}

function round(value, digits = 4) {
  return Number.isFinite(value) ? Number(value.toFixed(digits)) : null;
}

function boxToJSON(box) {
  if (!box || box.isEmpty()) {
    return { empty: true, min: null, max: null, size: null, center: null };
  }
  const min = box.min.toArray();
  const max = box.max.toArray();
  return {
    empty: false,
    min: min.map((v) => round(v)),
    max: max.map((v) => round(v)),
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]].map((v) => round(v)),
    center: [
      (min[0] + max[0]) / 2,
      (min[1] + max[1]) / 2,
      (min[2] + max[2]) / 2,
    ].map((v) => round(v)),
  };
}

/** Collect per-mesh geometry stats for any THREE.Object3D tree. */
function geometryMetrics(root) {
  const metrics = {
    rootType: root?.type ?? null,
    isGroup: root?.isGroup === true,
    meshes: 0,
    instancedMeshes: 0,
    instances: 0,
    baseVertices: 0,
    renderedVertices: 0,
    baseTriangles: 0,
    renderedTriangles: 0,
    maxMeshVertices: 0,
    oversizedMeshes: [],
    meshesDetail: [],
    bounds: null,
  };

  if (!root || typeof root.traverse !== 'function') return metrics;

  root.updateMatrixWorld(true);
  metrics.bounds = boxToJSON(new THREE.Box3().setFromObject(root));

  let index = 0;
  root.traverse((object) => {
    if (!object.isMesh) return; // InstancedMesh inherits isMesh === true
    const geometry = object.geometry;
    const position = geometry?.getAttribute?.('position');
    const indexAttr = geometry?.getIndex?.();
    const vertexCount = position?.count ?? 0;
    const baseTriangles = Math.floor((indexAttr ? indexAttr.count : vertexCount) / 3);
    const instances = object.isInstancedMesh ? Math.max(1, object.count || 0) : 1;

    metrics.meshes += 1;
    if (object.isInstancedMesh) {
      metrics.instancedMeshes += 1;
      metrics.instances += instances;
    }
    metrics.baseVertices += vertexCount;
    metrics.renderedVertices += vertexCount * instances;
    metrics.baseTriangles += baseTriangles;
    metrics.renderedTriangles += baseTriangles * instances;
    metrics.maxMeshVertices = Math.max(metrics.maxMeshVertices, vertexCount);

    if (vertexCount > SPEC.maxVerticesPerMesh) {
      metrics.oversizedMeshes.push({
        name: object.name || `${object.type}#${index}`,
        vertices: vertexCount,
      });
    }
    metrics.meshesDetail.push({
      name: object.name || `${object.type}#${index}`,
      type: object.type,
      instanced: Boolean(object.isInstancedMesh),
      instances,
      vertices: vertexCount,
      triangles: baseTriangles,
      renderedTriangles: baseTriangles * instances,
    });
    index += 1;
  });

  return metrics;
}

/** All vertices across an asset tree, for the 65535-per-mesh gate. */
function collectOversized(root, label, sink) {
  const metrics = geometryMetrics(root);
  for (const mesh of metrics.oversizedMeshes) {
    sink.push({ asset: label, ...mesh });
  }
  return metrics;
}

function approx(actual, expected, toleranceM) {
  return Number.isFinite(actual) && Math.abs(actual - expected) <= toleranceM;
}

async function importModule(relative, role) {
  const absolute = path.join(ROOT, relative);
  try {
    return await import(pathToFileURL(absolute).href);
  } catch (error) {
    const message = error?.message || String(error);
    console.error(`[verify-3d] ERROR: cannot import ${relative} (${role}).`);
    console.error(`  Cause: ${message}`);
    console.error(
      `  Fix: the parallel 3D builder must create ${relative} and export the agreed symbols before running this verifier.`
    );
    check(`module:${relative}`, false, message);
    return null;
  }
}

function buildSafely(label, factory, ...args) {
  try {
    const result = factory(...args);
    if (!result || typeof result.traverse !== 'function') {
      check(`shape:${label}`, false, `${label} did not return a THREE.Object3D`);
      return null;
    }
    check(`shape:${label}`, true, `${label} returned a ${result.type}`);
    return result;
  } catch (error) {
    check(`build:${label}`, false, `${label} threw: ${error?.message || error}`);
    return null;
  }
}

async function main() {
  // Note: Node may emit a benign MODULE_TYPELESS_PACKAGE_JSON warning for the
  // vendored .js (root package.json has no "type": "module", which is out of
  // scope for this worker). It does not affect verification.

  try {
    THREE = await import(pathToFileURL(THREE_PATH).href);
  } catch (error) {
    console.error(`[verify-3d] FATAL: cannot import ${rel(THREE_PATH)}: ${error?.message || error}`);
    process.exitCode = 1;
    return;
  }

  const report = {
    schema: 'wild-animals/spatial-qa-debrief/v1',
    generated_at: new Date().toISOString(),
    three: {
      source: rel(THREE_PATH),
      revision: THREE.REVISION ?? null,
      bytes: existsSync(THREE_PATH) ? readFileSync(THREE_PATH).length : null,
      sha256: sha256(THREE_PATH),
    },
    spec: SPEC,
    source_hashes: {},
    metrics: { animals: {}, habitats: {}, scenes: {} },
    checks: [],
    pass: false,
    failures: [],
    notes,
  };

  for (const file of Object.values(MODULE_FILES)) {
    report.source_hashes[file] = sha256(path.join(ROOT, file));
  }

  const [animalsMod, habitatsMod, animationsMod] = await Promise.all([
    importModule(MODULE_FILES.animals, 'species meshes'),
    importModule(MODULE_FILES.habitats, 'habitat shells and props'),
    importModule(MODULE_FILES.animations, 'animation animator'),
  ]);

  const oversizedMeshes = [];
  const builtAnimals = [];
  const builtShells = new Map();
  const builtProps = new Map();

  // ---------------------------------------------------------------- animals
  if (animalsMod) {
    const species = animalsMod.ANIMAL_SPECIES;
    const buildAnimalMesh = animalsMod.buildAnimalMesh;
    const speciesValid =
      Array.isArray(species) &&
      species.length > 0 &&
      species.every(
        (s) =>
          s &&
          typeof s.name === 'string' &&
          typeof s.emoji === 'string' &&
          typeof s.habitat === 'string' &&
          s.palette !== undefined &&
          s.features !== undefined
      );
    check(
      'animals:ANIMAL_SPECIES',
      speciesValid,
      `expected non-empty array of {name, emoji, habitat, palette, features}, got ${
        Array.isArray(species) ? `${species.length} entries` : typeof species
      }`
    );
    check(
      'animals:buildAnimalMesh',
      typeof buildAnimalMesh === 'function',
      `expected function, got ${typeof buildAnimalMesh}`
    );

    if (speciesValid && typeof buildAnimalMesh === 'function') {
      for (const entry of species) {
        const label = `animal:${entry.name}`;
        const mesh = buildSafely(label, buildAnimalMesh, entry.name);
        if (!mesh) {
          report.metrics.animals[entry.name] = { error: `build failed for ${entry.name}` };
          continue;
        }
        builtAnimals.push({ name: entry.name, mesh });
        const metrics = collectOversized(mesh, label, oversizedMeshes);
        const [minH, maxH] = SPEC.animalHeightRangeM;
        const height = metrics.bounds?.size?.[1] ?? 0;
        const center = metrics.bounds?.center ?? [0, 0, 0];

        report.metrics.animals[entry.name] = {
          emoji: entry.emoji,
          habitat: entry.habitat,
          ...metrics,
          height_m: round(height),
          origin_center_xz_m: [round(center[0]), round(center[2])],
          userData_species: mesh.userData?.species ?? null,
        };

        check(
          `${label}:group`,
          metrics.isGroup,
          `expected THREE.Group, got ${metrics.rootType}`
        );
        check(
          `${label}:userData.species`,
          typeof mesh.userData?.species === 'string' && mesh.userData.species.length > 0,
          `userData.species = ${JSON.stringify(mesh.userData?.species ?? null)}`
        );
        check(
          `${label}:height`,
          height >= minH && height <= maxH,
          `height ${round(height)} m, expected ${minH}-${maxH} m`
        );
        check(
          `${label}:bottom-origin`,
          approx(metrics.bounds?.min?.[1] ?? NaN, 0, 0.05) &&
            Math.abs(center[0]) <= SPEC.originToleranceM &&
            Math.abs(center[2]) <= SPEC.originToleranceM,
          `min.y=${round(metrics.bounds?.min?.[1] ?? NaN)}, center.x=${round(
            center[0]
          )}, center.z=${round(center[2])}`
        );
        check(
          `${label}:low-poly`,
          metrics.renderedTriangles < SPEC.maxAnimalTriangles,
          `${metrics.renderedTriangles} triangles, budget < ${SPEC.maxAnimalTriangles}`
        );
      }
    }
  }

  // --------------------------------------------------------------- habitats
  if (habitatsMod) {
    const habitats = habitatsMod.HABITATS;
    const buildShell = habitatsMod.buildHabitatShell;
    const buildProps = habitatsMod.buildHabitatProps;
    const habitatsValid = Array.isArray(habitats) && habitats.length > 0;
    check(
      'habitats:HABITATS',
      habitatsValid,
      `expected non-empty array of habitat ids, got ${
        Array.isArray(habitats) ? `${habitats.length} entries` : typeof habitats
      }`
    );
    check(
      'habitats:buildHabitatShell',
      typeof buildShell === 'function',
      `expected function, got ${typeof buildShell}`
    );
    check(
      'habitats:buildHabitatProps',
      typeof buildProps === 'function',
      `expected function, got ${typeof buildProps}`
    );

    if (habitatsValid && typeof buildShell === 'function' && typeof buildProps === 'function') {
      for (const habitat of habitats) {
        const shell = buildSafely(`shell:${habitat}`, buildShell, habitat);
        const props = buildSafely(`props:${habitat}`, buildProps, habitat);
        const shellMetrics = shell ? collectOversized(shell, `shell:${habitat}`, oversizedMeshes) : null;
        const propsMetrics = props ? collectOversized(props, `props:${habitat}`, oversizedMeshes) : null;

        report.metrics.habitats[habitat] = {
          shell: shellMetrics,
          props: propsMetrics,
        };

        if (shellMetrics) {
          const size = shellMetrics.bounds?.size ?? [NaN, NaN, NaN];
          const tolerance = SPEC.shellSize.map(
            (expected) => (expected * SPEC.shellTolerancePct) / 100
          );
          const dimsOk = SPEC.shellSize.every((expected, i) =>
            approx(size[i], expected, tolerance[i])
          );
          check(
            `shell:${habitat}:bounds`,
            dimsOk,
            `AABB size [x,y,z]=${JSON.stringify(size.map(round))} vs [6,3,6] m ` +
              `(6x6 floor in XZ, 3 m height in +Y) +/-${SPEC.shellTolerancePct}%`
          );
          check(
            `shell:${habitat}:floor`,
            approx(shellMetrics.bounds?.min?.[1] ?? NaN, 0, SPEC.floorToleranceM),
            `AABB min.y = ${round(shellMetrics.bounds?.min?.[1] ?? NaN)}, expected 0`
          );
          builtShells.set(habitat, shell);
        }
        if (propsMetrics) {
          check(
            `props:${habitat}:InstancedMesh`,
            propsMetrics.instancedMeshes >= 1,
            `${propsMetrics.instancedMeshes} InstancedMesh(es), ${propsMetrics.instances} instances`
          );
          builtProps.set(habitat, props);
        }
      }
    }
  }

  // ------------------------------------------------- global vertex ceiling
  check(
    'geometry:max-65535-vertices-per-mesh',
    oversizedMeshes.length === 0,
    oversizedMeshes.length === 0
      ? `all meshes within ${SPEC.maxVerticesPerMesh} vertices`
      : `oversized: ${JSON.stringify(oversizedMeshes)}`
  );

  // ------------------------------------------------- representative scenes
  const habitatsList = Array.isArray(habitatsMod?.HABITATS) ? habitatsMod.HABITATS : [];
  if (habitatsList.length > 0 && builtShells.size > 0 && builtAnimals.length >= 3) {
    const animalsForScene = builtAnimals.slice(0, 3).map((a) => a.mesh);
    const speciesNames = builtAnimals.slice(0, 3).map((a) => a.name);
    habitatsList.forEach((habitat) => {
      const shell = builtShells.get(habitat);
      const props = builtProps.get(habitat);
      if (!shell || !props) return;
      const scene = new THREE.Group();
      scene.name = `scene:${habitat}`;
      scene.add(shell.clone(true), props.clone(true), ...animalsForScene.map((m) => m.clone(true)));
      // buildHabitat* groups must keep their own transforms when cloned into a scene.
      scene.updateMatrixWorld(true);
      const metrics = geometryMetrics(scene);
      report.metrics.scenes[habitat] = {
        shell: habitat,
        props: habitat,
        animals: speciesNames,
        ...metrics,
      };
      check(
        `scene:${habitat}:triangles`,
        metrics.renderedTriangles < SPEC.maxSceneTriangles,
        `${metrics.renderedTriangles} rendered triangles, budget < ${SPEC.maxSceneTriangles}`
      );
    });
    notes.push(
      `Representative scene = shell + props + 3 animals (${speciesNames.join(', ')}), evaluated for every habitat.`
    );
  } else {
    check(
      'scene:representative',
      false,
      'not enough built assets to assemble shell + props + 3 animals (missing habitat or species modules/builds)'
    );
  }

  // ---------------------------------------------------------------- animated
  if (animationsMod) {
    const names = animationsMod.ANIMATION_NAMES;
    const createAnimator = animationsMod.createAnimator;
    const namesOk =
      Array.isArray(names) &&
      names.length === EXPECTED_ANIMATIONS.length &&
      names.every((name, i) => name === EXPECTED_ANIMATIONS[i]);
    check(
      'animations:ANIMATION_NAMES',
      namesOk,
      `expected ${JSON.stringify(EXPECTED_ANIMATIONS)}, got ${JSON.stringify(names)}`
    );
    check(
      'animations:createAnimator',
      typeof createAnimator === 'function',
      `expected function, got ${typeof createAnimator}`
    );

    if (typeof createAnimator === 'function' && builtAnimals.length > 0) {
      const sampleMesh = builtAnimals[0].mesh;
      for (const reducedMotion of [false, true]) {
        let animator = null;
        const label = `animator:update(dt=0.016,reducedMotion=${reducedMotion})`;
        try {
          animator = createAnimator(sampleMesh);
          const apiOk =
            animator &&
            typeof animator.update === 'function' &&
            typeof animator.play === 'function' &&
            typeof animator.setReducedMotion === 'function' &&
            typeof animator.dispose === 'function';
          check(`animator:api[${reducedMotion}]`, apiOk, `update/play/setReducedMotion/dispose present`);
          if (apiOk) {
            animator.setReducedMotion(reducedMotion);
            animator.update(0.016);
            check(label, true, 'update(0.016) completed without throwing');
            if (namesOk) {
              for (const name of names) animator.play(name);
              animator.update(0.016);
              check(
                `animator:play-all[${reducedMotion}]`,
                true,
                `played all ${names.length} animations and updated`
              );
            }
            animator.dispose();
            check(`animator:dispose[${reducedMotion}]`, true, 'dispose() completed without throwing');
          } else {
            check(label, false, 'animator API incomplete; update not invoked');
          }
        } catch (error) {
          check(label, false, `threw: ${error?.message || error}`);
          try {
            animator?.dispose?.();
          } catch {
            /* best-effort cleanup */
          }
        }
      }
    } else {
      check(
        'animations:animator-runtime',
        false,
        'createAnimator unavailable or no animal mesh available to animate'
      );
    }
  }

  // --------------------------------------------------------------- finalize
  report.checks = checks;
  report.failures = checks.filter((c) => !c.pass).map((c) => ({ id: c.id, detail: c.detail }));
  report.pass = report.failures.length === 0;
  report.summary = {
    species_checked: Object.keys(report.metrics.animals).length,
    habitats_checked: Object.keys(report.metrics.habitats).length,
    scenes_checked: Object.keys(report.metrics.scenes).length,
    checks_total: checks.length,
    checks_passed: checks.length - report.failures.length,
    checks_failed: report.failures.length,
  };

  mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(`[verify-3d] report: ${rel(REPORT_PATH)}`);
  console.log(
    `[verify-3d] ${report.summary.checks_passed}/${report.summary.checks_total} checks passed; pass=${report.pass}`
  );
  if (!report.pass) {
    for (const failure of report.failures) {
      console.error(`[verify-3d] FAIL ${failure.id}: ${failure.detail}`);
    }
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('[verify-3d] FATAL:', error?.stack || error);
  process.exitCode = 1;
});
