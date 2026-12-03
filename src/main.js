// main.js v3 — adapté à VOTRE main.js (loader, initUI, ActorManager, ArtifactViewer, CameraTransition, pauseRender conservés).
// Lignes changées : Room → World, addBaseLights supprimé (World crée l'éclairage), Navigation/Interaction nouvelles signatures.
import * as THREE from 'three';
import { SceneManager } from './scene/SceneManager.js';
import { World } from './scene/World.js';
import { Navigation } from './scene/Navigation.js';
import { ArtifactPlacer } from './scene/ArtifactPlacer.js';
import { Interaction } from './scene/Interaction.js';
import { CameraTransition } from './scene/CameraTransition.js';
import { TouchControls, isTouchDevice } from './scene/TouchControls.js';
import { Hud } from './scene/Hud.js';
import { ActorManager } from './objects/ActorManager.js';
import { ArtifactViewer } from './viewer/ArtifactViewer.js';
import { preloadArtifact } from './viewer/loadArtifact.js';
import { initUI } from './ui/ui.js';

const canvas = document.getElementById('scene-canvas');

// Loader (HTML/CSS)
const loadingManager = new THREE.LoadingManager();
const hideLoader = () => document.getElementById('loader')?.classList.add('hidden');
loadingManager.onProgress = (url, loaded, total) => {
  const bar = document.getElementById('loader-bar');
  if (bar) bar.style.width = Math.round((loaded / total) * 100) + '%';
};
loadingManager.onLoad = hideLoader;

const sm = new SceneManager(canvas);
initUI({ camera: sm.camera });
new Hud();                       // messages + écran de fin (partie A)
new ArtifactViewer();
const state = { inArtifact: false, started: false };
const touch = isTouchDevice();

async function boot() {
  // 1) le monde (extérieur + étages) à la place de Room
  const floorsCfg = await (await fetch('/floors.json')).json();
  const world = new World(sm.scene, sm.camera, sm.renderer).build(floorsCfg);

  // 2) navigation (même nom, nouvelles options)
  const navigation = new Navigation(sm.camera, canvas, {
    getColliders: world.getColliders, groundAt: world.groundAt, getShake: world.getShake, touch
  });
  world.attach(navigation);
  if (touch) new TouchControls(navigation);

  // 3) artefacts : le placer reçoit `world` à la place de `room` (patch Placement.js dans ArtifactPlacer)
  const placer = new ArtifactPlacer(sm.scene, world, loadingManager);
  const transition = new CameraTransition(sm.camera, navigation);
  const actors = new ActorManager(sm.scene, sm.camera);
  let artifactsData = [];                 // (gardé pour compatibilité)

  function selectArtifact(artifact) {
    if (state.inArtifact) return;
    preloadArtifact(artifact);
    state.inArtifact = true;
    navigation.unlock();
    const focus = placer.getFocus(artifact.id);
    transition.zoomTo(artifact, focus, () => {
      window.dispatchEvent(new CustomEvent('artifact:select', { detail: artifact }));
      sm.pauseRender = true;
    });
  }

  const interaction = new Interaction(sm.camera, canvas, navigation, {
    getArtifacts: () => placer.roots.filter((r) => r.parent?.visible),   // artefacts des étages visibles
    getActions: world.getActions, getOccluders: world.getOccluders,
    onSelect: selectArtifact, resolveArtifact: (id) => placer.getArtifact(id)
  });

  // surbrillance au survol
  let lastHover = null;
  window.addEventListener('artifact:hover', (e) => {
    if (lastHover) placer.setHighlight(lastHover, false);
    lastHover = e.detail?.id ?? null;
    if (lastHover) placer.setHighlight(lastHover, true);
  });

  try {
    const r = await fetch('/artifacts.json');
    if (!r.ok) throw new Error('artifacts.json introuvable');
    artifactsData = await r.json();
    await placer.load(artifactsData);
    interaction.refreshTargets();
    actors.init(placer);
  } catch (e) { console.error('Erreur de chargement des artefacts :', e); }
  hideLoader();

  // 4) démarrage : on apparaît DEVANT la grille, face au musée
  const start = () => {
    const s = world.spawn; navigation.teleport(s.x, s.y, s.z); navigation.setYaw(0);
    navigation.setEnabled(true); state.started = true; navigation.lock();
    window.dispatchEvent(new CustomEvent('game:start'));
  };
  canvas.addEventListener('click', () => {
    if (state.inArtifact) return;
    if (!state.started) start();
    else if (!navigation.isLocked) navigation.lock();
    else interaction.click();
  });
  window.addEventListener('museum:enter', () => { if (!state.inArtifact) (state.started ? navigation.lock() : start()); });
  window.addEventListener('resize', () => sm.onResize());
  window.addEventListener('game:restart', () => world.restart());

  // Raccourcis de TEST (ouvrir http://localhost:5173/?dev) : U = débloquer le prochain étage, R = recommencer
  if (new URLSearchParams(location.search).has('dev')) {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyU') { const id = world.unlockNext(); console.info('[dev] étage débloqué :', id); }
      if (e.code === 'KeyR') world.restart();
    });
  }

  // 5) boucle
  const clock = new THREE.Clock();
  sm.renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    if (sm.pauseRender) return;
    actors.update(dt);
    navigation.update(dt);
    world.update(t, dt);
    interaction.enabled = navigation.isLocked && !state.inArtifact;
    interaction.update();
    sm.renderer.render(sm.scene, sm.camera);
  });

  window.addEventListener('artifact:close', () => {
    sm.pauseRender = false;
    transition.zoomBack(() => { state.inArtifact = false; navigation.setEnabled(true); });   // le visiteur reclique pour reprendre la main
  });
  window.world = world; window.nav = navigation;
}
boot().catch((e) => { console.error('Erreur au démarrage :', e); hideLoader(); });