import { mountHabitatViewer } from '../src/three-d/habitat-viewer.js?v=0954af32';

const params = new URLSearchParams(location.search);
const habitat = params.get('habitat') || 'savanna';
const residents = {
  savanna: 'Lion,Elephant,Giraffe',
  forest: 'Bear,Wolf,Fox',
  ocean: 'Dolphin,Shark,Octopus',
  jungle: 'Monkey,Gorilla,Tiger',
};
const animals = (params.get('animals') || residents[habitat] || residents.savanna)
  .split(',')
  .filter(Boolean);
const angles = {
  front_0: [0, 2.3, 8.2],
  right_90: [8.2, 2.3, 0],
  top_ortho: [0, 9, 0.01],
  iso_45: [6, 5, 6],
};
const angle = params.get('angle') || 'front_0';

const handle = mountHabitatViewer(document.getElementById('stage'), {
  habitat,
  animals,
  cameraPosition: angles[angle] || angles.front_0,
  reducedMotion: params.get('reduced') === '1',
});
window.__viewer = handle;
document.getElementById('readout').textContent =
  `${habitat} · ${angle} · ${handle.supported ? 'WebGL ready' : 'no WebGL'}`;
