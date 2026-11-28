/**
 * Three.js habitat viewer for Wild Animals Adventure.
 *
 * Lifecycle guards per surgical-building Stage D:
 *   - DPR clamp <= 2, ResizeObserver container guard, IntersectionObserver pause
 *   - explicit dispose() of owned GPU resources, shared sculpt caches preserved
 *   - reduced-motion static frames, canvas aria-hidden + descriptive container
 *   - graceful no-WebGL fallback so the host game is never broken by 3D
 */

import * as THREE from '../../vendor/three/three.module.js';
import { buildAnimalMesh, getSpecies } from './animals.js?v=10e0568e';
import {
  HABITATS,
  HABITAT_THEMES,
  buildHabitatShell,
  buildHabitatProps,
} from './habitats.js?v=902aae31';
import {
  ANIMATION_NAMES,
  createAnimator,
  prefersReducedMotion,
} from './animations.js?v=16f3c159';

/** Triangle count including instanced geometry. */
export function countTriangles(root) {
  let triangles = 0;
  if (!root || typeof root.traverse !== 'function') return 0;
  root.traverse((object) => {
    if (!object.isMesh || !object.geometry) return;
    const geometry = object.geometry;
    const count = geometry.index ? geometry.index.count : geometry.attributes.position?.count || 0;
    const instances = object.isInstancedMesh ? object.count : 1;
    triangles += (count / 3) * instances;
  });
  return Math.round(triangles);
}

/** AABB of an object as plain min/max arrays. */
export function getBounds(root) {
  if (!root || typeof root.traverse !== 'function') return null;
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return null;
  return { min: box.min.toArray(), max: box.max.toArray() };
}

function disposeOwned(root) {
  if (!root) return;
  root.traverse((object) => {
    if (!object.isMesh || object.userData.shared) return;
    // InstancedMesh keeps instanceMatrix/instanceColor buffers that are only
    // released by its own dispose(), not by geometry/material disposal.
    if (object.isInstancedMesh && typeof object.dispose === 'function') object.dispose();
    if (object.geometry && !object.userData.shared) object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (material && !object.userData.shared) material.dispose();
    }
  });
}

function markShared(group) {
  group.traverse((child) => {
    if (child.isMesh) child.userData.shared = true;
  });
}

function fallbackHandle(container, message) {
  const note = document.createElement('p');
  note.className = 'three-d-fallback';
  note.textContent = message;
  container.appendChild(note);
  const noop = () => {};
  return {
    canvas: null,
    supported: false,
    playAnimation: () => false,
    setHabitat: noop,
    setAnimals: noop,
    setReducedMotion: noop,
    stats: () => ({ supported: false, triangles: 0, vertices: 0, meshes: 0 }),
    destroy() {
      note.remove();
    },
  };
}

/**
 * Mount an interactive habitat diorama into a container element.
 *
 * @param {HTMLElement} container
 * @param {{habitat?:string, animals?:string[], reducedMotion?:boolean, width?:number, height?:number}} options
 * @returns {{canvas, supported:boolean, playAnimation:Function, setHabitat:Function,
 *            setAnimals:Function, stats:Function, destroy:Function}}
 */
export function mountHabitatViewer(container, options = {}) {
  if (!container || typeof container.appendChild !== 'function') {
    throw new Error('mountHabitatViewer requires a container element');
  }

  const habitat = HABITATS.includes(options.habitat) ? options.habitat : HABITATS[0];
  let animalNames = Array.isArray(options.animals) && options.animals.length
    ? options.animals.slice(0, 6)
    : ['Lion'];
  let reducedMotion = options.reducedMotion ?? prefersReducedMotion();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch {
    return fallbackHandle(container, '3D habitat view is unavailable on this device. The rest of the game still works.');
  }

  const measure = (rect) => ({
    width: Math.max(1, Math.min(4096, Math.floor(rect?.width || container.clientWidth || options.width || 640))),
    height: Math.max(1, Math.min(4096, Math.floor(rect?.height || container.clientHeight || options.height || 360))),
  });
  const size = measure();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(size.width, size.height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const canvas = renderer.domElement;
  canvas.className = 'three-d-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(HABITAT_THEMES[habitat].background);
  const camera = new THREE.PerspectiveCamera(42, size.width / size.height, 0.1, 100);
  camera.position.set(...(Array.isArray(options.cameraPosition) ? options.cameraPosition : [0, 2.3, 8.2]));
  camera.lookAt(...(Array.isArray(options.cameraTarget) ? options.cameraTarget : [0, 1, 0]));

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8f7f60, 1.45));
  const sun = new THREE.DirectionalLight(0xffffff, 1.65);
  sun.position.set(3.5, 6, 4.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -6;
  sun.shadow.camera.right = 6;
  sun.shadow.camera.top = 6;
  sun.shadow.camera.bottom = -6;
  scene.add(sun);

  const root = new THREE.Group();
  scene.add(root);
  let animators = [];
  let activeHabitat = habitat;
  let rafId = null;
  let lastTime = 0;
  let visible = true;
  let destroyed = false;
  let removeMotionListener = null;

  function rebuild() {
    for (const child of [...root.children]) {
      root.remove(child);
      disposeOwned(child);
    }
    for (const animator of animators) animator.dispose();
    animators = [];
    root.add(buildHabitatShell(activeHabitat));
    root.add(buildHabitatProps(activeHabitat));

    const spread = Math.min(1.35, 5.4 / Math.max(animalNames.length, 1));
    animalNames.forEach((name, index) => {
      if (!getSpecies(name)) return;
      const sculpt = buildAnimalMesh(name);
      markShared(sculpt);
      sculpt.position.set((index - (animalNames.length - 1) / 2) * spread, 0.02, 0.35);
      root.add(sculpt);
      const animator = createAnimator(sculpt);
      animator.setReducedMotion(reducedMotion);
      animators.push(animator);
    });
    scene.background = new THREE.Color(HABITAT_THEMES[activeHabitat].background);
    container.setAttribute(
      'role',
      'img'
    );
    container.setAttribute(
      'aria-label',
      `${HABITAT_THEMES[activeHabitat].label} habitat with ${animalNames.join(', ')}`
    );
  }

  function frame(time) {
    if (destroyed) return;
    const dt = lastTime ? (time - lastTime) / 1000 : 0.016;
    lastTime = time;
    if (!reducedMotion) {
      for (const animator of animators) animator.update(dt);
    }
    renderer.render(scene, camera);
    // Reduced motion keeps a single static frame instead of re-rendering forever.
    rafId = reducedMotion ? null : requestAnimationFrame(frame);
  }

  function requestRender() {
    if (destroyed || rafId !== null) return;
    rafId = requestAnimationFrame(frame);
  }

  function setRunning(run) {
    if (destroyed) return;
    if (run && rafId === null) {
      lastTime = 0;
      rafId = requestAnimationFrame(frame);
    } else if (!run && rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  rebuild();
  setRunning(true);

  let resizeObserver = null;
  let intersectionObserver = null;
  const onWindowResize = (entries) => {
    const next = measure(entries?.[0]?.contentRect);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    camera.aspect = next.width / next.height;
    camera.updateProjectionMatrix();
    renderer.setSize(next.width, next.height, false);
    requestRender();
  };

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(onWindowResize);
    resizeObserver.observe(container);
  } else if (typeof window !== 'undefined') {
    window.addEventListener('resize', onWindowResize);
  }

  if (typeof IntersectionObserver !== 'undefined') {
    intersectionObserver = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? true;
      setRunning(visible && !document.hidden);
    }, { threshold: 0.05 });
    intersectionObserver.observe(container);
  }

  const onVisibility = () => setRunning(visible && !document.hidden);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);

  // Follow OS reduced-motion changes for the lifetime of the viewer.
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      const query = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onMotionChange = (event) => {
        reducedMotion = Boolean(event.matches);
        for (const animator of animators) animator.setReducedMotion(reducedMotion);
        if (reducedMotion) {
          if (rafId !== null) cancelAnimationFrame(rafId);
          rafId = null;
          requestRender();
        } else {
          setRunning(visible && !document.hidden);
        }
      };
      if (typeof query.addEventListener === 'function') {
        query.addEventListener('change', onMotionChange);
        removeMotionListener = () => query.removeEventListener('change', onMotionChange);
      } else if (typeof query.addListener === 'function') {
        query.addListener(onMotionChange);
        removeMotionListener = () => query.removeListener(onMotionChange);
      }
    } catch {
      removeMotionListener = null;
    }
  }

  return {
    canvas,
    supported: true,
    playAnimation(name) {
      if (!ANIMATION_NAMES.includes(name)) return false;
      for (const animator of animators) animator.play(name);
      return true;
    },
    setHabitat(next) {
      if (destroyed || !HABITATS.includes(next)) return;
      activeHabitat = next;
      rebuild();
      requestRender();
    },
    setAnimals(list) {
      if (destroyed || !Array.isArray(list)) return;
      animalNames = list.slice(0, 6);
      rebuild();
      requestRender();
    },
    setReducedMotion(value) {
      reducedMotion = Boolean(value);
      for (const animator of animators) animator.setReducedMotion(reducedMotion);
      if (reducedMotion) {
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = null;
        requestRender();
      } else {
        setRunning(visible && !document.hidden);
      }
    },
    stats() {
      return {
        supported: true,
        habitat: activeHabitat,
        animals: [...animalNames],
        triangles: countTriangles(root),
        bounds: getBounds(root),
        animators: animators.length,
        animation: animators[0]?.current() || null,
      };
    },
    destroy() {
      if (destroyed) return;
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
      destroyed = true;
      removeMotionListener?.();
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      if (typeof window !== 'undefined' && !resizeObserver) window.removeEventListener('resize', onWindowResize);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      for (const animator of animators) animator.dispose();
      animators = [];
      for (const child of [...root.children]) {
        root.remove(child);
        disposeOwned(child);
      }
      renderer.dispose();
      // dispose() clears Three caches; the GL context itself needs an explicit
      // loss event or repeated open/close cycles exhaust the browser's limit.
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

export { HABITATS, ANIMATION_NAMES };
