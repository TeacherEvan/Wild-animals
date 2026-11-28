/**
 * Opt-in bridge from the existing Habitat Match mode to the 3D viewer.
 *
 * Zero-regression rules:
 *   - never mutates an existing element, ID, data-attribute or callback
 *   - only appends new nodes inside .habitat-game-container
 *   - Three.js is dynamically imported on first click (initial payload unchanged)
 *   - destroys cleanly if the mode changes or the container is removed
 */

const HABITAT_ZONE_SELECTOR = '.habitat-zone[data-accepts]';
const ANIMAL_SELECTOR = '.animal-card[data-animal]';
const state = new WeakMap();
const tracked = new Set();

function detectHabitat(container) {
  const zone = container.querySelector(HABITAT_ZONE_SELECTOR);
  const value = zone?.getAttribute('data-accepts') || '';
  return ['savanna', 'forest', 'ocean', 'jungle'].includes(value) ? value : 'savanna';
}

function detectAnimals(container) {
  return [...container.querySelectorAll(ANIMAL_SELECTOR)]
    .map((card) => card.getAttribute('data-animal'))
    .filter(Boolean)
    .slice(0, 3);
}

function closeViewer(container, entry) {
  if (!entry) return;
  // Invalidate any in-flight dynamic import before tearing down.
  entry.token = (entry.token || 0) + 1;
  entry.handle?.destroy();
  entry.handle = null;
  entry.panel?.remove();
  entry.panel = null;
  entry.button.textContent = '🧊 3D View';
  entry.button.setAttribute('aria-pressed', 'false');
}

async function openViewer(container, entry) {
  const button = entry.button;
  const token = (entry.token || 0) + 1;
  entry.token = token;
  button.disabled = true;
  button.textContent = 'Loading 3D…';
  try {
    const { mountHabitatViewer } = await import('./habitat-viewer.js?v=0954af32');
    // The user may have closed the panel (or switched modes) while loading.
    if (entry.token !== token || !container.isConnected) return;

    const panel = document.createElement('div');
    panel.className = 'three-d-panel';
    panel.setAttribute('aria-label', '3D habitat view');
    Object.assign(panel.style, {
      position: 'relative',
      width: '100%',
      minHeight: '260px',
      aspectRatio: '16 / 9',
      margin: '16px 0',
      overflow: 'hidden',
      borderRadius: '20px',
      background: '#cdeef7',
      contain: 'layout style',
    });

    const stage = document.createElement('div');
    Object.assign(stage.style, { position: 'absolute', inset: '0' });
    panel.appendChild(stage);

    const controls = document.createElement('div');
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', '3D animal animations');
    Object.assign(controls.style, {
      position: 'absolute', left: '8px', bottom: '8px', zIndex: '2',
      display: 'flex', gap: '6px', flexWrap: 'wrap',
    });
    const animations = [
      ['Idle_Breathe', '🌬️ Idle'],
      ['Locomotion_Trot', '🏃 Trot'],
      ['Jump_Arc', '⬆️ Jump'],
      ['Action_Interact', '👋 Cheer'],
    ];
    for (const [name, label] of animations) {
      const control = document.createElement('button');
      control.type = 'button';
      control.textContent = label;
      control.setAttribute('aria-label', `Play ${name} animation`);
      Object.assign(control.style, {
        minWidth: '44px', minHeight: '44px', border: '1px solid #ffffff80',
        borderRadius: '12px', background: '#1f2937cc', color: '#fff',
        cursor: 'pointer', padding: '4px 10px', fontSize: '0.85rem',
      });
      control.addEventListener('click', (event) => {
        event.stopPropagation();
        entry.handle?.playAnimation(name);
      });
      controls.appendChild(control);
    }
    panel.appendChild(controls);

    container.appendChild(panel);
    entry.panel = panel;
    // Let the viewer size itself from the live container; ResizeObserver can
    // then keep the projection correct on orientation/responsive changes.
    entry.handle = mountHabitatViewer(stage, {
      habitat: detectHabitat(container),
      animals: detectAnimals(container),
    });

    button.textContent = '✖ Close 3D';
    button.setAttribute('aria-pressed', 'true');
  } catch (error) {
    console.error('Failed to open 3D habitat view:', error);
    entry.panel?.remove();
    entry.panel = null;
    entry.handle = null;
    button.textContent = '3D unavailable';
  } finally {
    if (entry.token === token) button.disabled = false;
  }
}

function install(container) {
  if (!container || tracked.has(container)) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'three-d-toggle';
  button.textContent = '🧊 3D View';
  button.setAttribute('aria-label', 'Open the 3D habitat view');
  button.setAttribute('aria-pressed', 'false');
  Object.assign(button.style, {
    minWidth: '44px', minHeight: '44px', margin: '8px',
    borderRadius: '14px', border: '1px solid #ffffff66',
    background: '#2E8B57', color: '#fff', cursor: 'pointer',
    fontWeight: '700', padding: '8px 16px',
  });
  container.appendChild(button);
  const entry = { button, panel: null, handle: null, token: 0 };
  state.set(container, entry);
  tracked.add(container);
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    if (entry.panel) closeViewer(container, entry);
    else openViewer(container, entry);
  });
}

function scan() {
  for (const container of document.querySelectorAll('.habitat-game-container')) install(container);
  for (const container of [...tracked]) {
    const entry = state.get(container);
    if (!entry) continue;
    if (!container.isConnected) {
      closeViewer(container, entry);
      state.delete(container);
      tracked.delete(container);
    } else {
      if (entry.panel && !entry.panel.isConnected) closeViewer(container, entry);
      if (!entry.button.isConnected) {
        // A mode re-render replaced the children without removing the container.
        container.appendChild(entry.button);
      }
    }
  }
}

if (typeof document !== 'undefined') {
  scan();
  // Batch host-game DOM mutations into at most one scan per frame.
  let scheduled = false;
  const scheduleScan = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scan();
    });
  };
  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.body, { childList: true, subtree: true });
  window.WildAnimals3D = Object.freeze({
    scan,
    install,
    version: '1.0.0',
  });
}

export { install, scan };
