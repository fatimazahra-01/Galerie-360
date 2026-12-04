// main.js v3 — adapté à VOTRE main.js (loader, initUI, ActorManager, ArtifactViewer, CameraTransition, pauseRender conservés).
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
import { GuardianManager } from './objects/GuardianManager.js';
import { JumpscareManager } from './objects/JumpscareManager.js';
import { GhostManager } from './objects/GhostManager.js';
import { RelicManager } from './objects/RelicManager.js';
import { FloorLoader } from './objects/FloorLoader.js';
import { ArtifactViewer } from './viewer/ArtifactViewer.js';
import { preloadArtifact } from './viewer/loadArtifact.js';
import { on } from './scene/bus.js';
import { initUI } from './ui/ui.js';
import { initGame } from './game/index.js';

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
initGame();                      // partie C : état, énigmes, HUD, audio
new ArtifactViewer();
const state = { inArtifact: false, started: false };
const touch = isTouchDevice();

async function boot() {
  // 1) le monde (extérieur + étages) à la place de Room
  const floorsCfg = await (await fetch('/floors.json')).json();
  const world = new World(sm.scene, sm.camera, sm.renderer).build(floorsCfg);
  const jumpscares = new JumpscareManager(sm.scene, sm.camera);

  // 2) navigation (même nom, nouvelles options + secousse jumpscare)
  const navigation = new Navigation(sm.camera, canvas, {
    getColliders: world.getColliders,
    groundAt: world.groundAt,
    getShake: () => world.getShake() + jumpscares.shake,
    touch
  });
  world.attach(navigation);
  if (touch) new TouchControls(navigation);

  // 3) artefacts, gardiens, fantômes et reliques (chargement par étage via FloorLoader)
  const placer = new ArtifactPlacer(sm.scene, world, loadingManager);
  const transition = new CameraTransition(sm.camera, navigation);
  const actors = new ActorManager(sm.scene, sm.camera);
  const guardians = new GuardianManager(sm.scene, sm.camera, world);
  const ghosts = new GhostManager(sm.scene, sm.camera, world);
  const relics = new RelicManager(placer);

  let artifactsData = [];                 // (gardé pour compatibilité)
  const getArtifacts = async () => {
    if (artifactsData.length) return artifactsData;
    const r = await fetch('/artifacts.json');
    if (!r.ok) throw new Error('artifacts.json introuvable');
    artifactsData = await r.json();
    return artifactsData;
  };

  const floorLoader = new FloorLoader({
    world,
    placer,
    actors,
    guardians,
    ghosts,
    relics,
    getArtifacts
  });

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
    getActions: world.getActions,
    getOccluders: world.getOccluders,
    onSelect: selectArtifact,
    resolveArtifact: (id) => placer.getArtifact(id)
  });

  // surbrillance au survol
  let lastHover = null;
  window.addEventListener('artifact:hover', (e) => {
    if (lastHover) placer.setHighlight(lastHover, false);
    lastHover = e.detail?.id ?? null;
    if (lastHover) placer.setHighlight(lastHover, true);
  });

  try {
    await floorLoader.ensure('hall');
    interaction.refreshTargets();
  } catch (e) { console.error('Erreur de chargement initial :', e); }
  hideLoader();

  // Retour au hall après 3 échecs d'énigme (jumpscare final)
  on('jumpscare:end', (d) => {
    if (d?.sendToHall) {
      world.restart?.();
      const s = world.spawn;
      if (s) {
        navigation.teleport(s.x, s.y, s.z);
        navigation.setYaw(0);
      }
    }
  });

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
    jumpscares.update();
    if (sm.pauseRender) return;
    actors.update(dt);
    guardians.update(dt, t);
    ghosts.update(dt, t);
    relics.update(dt, t);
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
  window.world = world;
  window.nav = navigation;
  window.actors = actors;
  window.guardians = guardians;
  window.ghosts = ghosts;
  window.relics = relics;
  window.jumpscares = jumpscares;
  window.placer = placer;
}
boot().catch((e) => { console.error('Erreur au démarrage :', e); hideLoader(); });