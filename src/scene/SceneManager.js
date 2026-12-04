// MODIFIÉ (v2 → v3) : mêmes responsabilités (renderer, scène, caméra, resize, boucle). Changements :
//  - caméra far = 600 (on voit le bâtiment depuis la grille), near = 0.08
//  - ACES tone mapping + ombres douces, pixelRatio plafonné à 2 (optimisation)
//  - rig/groupe de caméra conservé tel quel (inoffensif)
import * as THREE from 'three';

export class SceneManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1018);
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 600);
    this.rig = new THREE.Group(); this.rig.add(this.camera); this.scene.add(this.rig);

    this.pauseRender = false;
    this.clock = new THREE.Clock();
    this.updaters = [];
    window.addEventListener('resize', () => this.resize());
  }

  onResize() { this.resize(); }
  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight; this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  /** Ajoute une fonction (dt, t) appelée à chaque frame. */
  onUpdate(fn) { this.updaters.push(fn); return () => this.updaters.splice(this.updaters.indexOf(fn), 1); }

  start() {
    this.renderer.setAnimationLoop(() => {
      const dt = this.clock.getDelta(), t = this.clock.elapsedTime;
      for (const fn of this.updaters) fn(dt, t);
      this.renderer.render(this.scene, this.camera);
    });
  }
  stop() { this.renderer.setAnimationLoop(null); }
}
