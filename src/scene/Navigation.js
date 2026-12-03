// MODIFIÉ (v2 → v3) : même rôle (PointerLockControls + WASD + collisions), mais :
//  - collisions fournies par World (liste filtrée par étage, rectangles + cercle joueur)
//  - hauteur du sol variable (marches de l'entrée, étages)
//  - head bob + secousse (ascenseur), joystick tactile, mode « porté » (escalator)
import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import gsap from 'gsap';
import { LAYOUT } from './Layout.js';
import { emit, on } from './bus.js';

const RADIUS = 0.35;

export class Navigation {
  constructor(camera, domElement, { getColliders = () => [], groundAt = () => 0, getShake = () => 0, touch = false } = {}) {
    this.camera = camera; this.dom = domElement;
    this.getColliders = getColliders; this.groundAt = groundAt; this.getShake = getShake;
    this.touch = touch;
    this.controls = new PointerLockControls(camera, domElement);
    this.pos = new THREE.Vector3(0, 0, 0);          // position des PIEDS (monde)
    this.input = { x: 0, y: 0 };                    // joystick : x droite, y avant
    this.keys = new Set();
    this.enabled = false;                           // actif quand le jeu a démarré et qu'aucun overlay n'est ouvert
    this.carried = false; this.frozen = false;                           // vrai pendant l'escalator
    this.sprint = 1.7; this.speed = 2.6;
    this.phase = 0; this._bobAmp = 0; this._yaw = 0; this._pitch = 0;
    this.level = 0;
    this._f = new THREE.Vector3(); this._r = new THREE.Vector3();
    this._bind();
    this.controls.addEventListener('lock', () => emit('player:lock'));
    this.controls.addEventListener('unlock', () => emit('player:unlock'));
    // fin d'une fiche artefact : on reprend la main
    this.offs = [
      on('artifact:select', () => this.setEnabled(false)),
      on('artifact:close', () => { this.setEnabled(true); this.relock(); }),
      on('game:over', () => this.setEnabled(false)),
    ];
  }

  _bind() {
    const map = { KeyW: 'f', KeyZ: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', KeyQ: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'sp', ShiftRight: 'sp' };
    addEventListener('keydown', (e) => { if (map[e.code]) this.keys.add(map[e.code]); });
    addEventListener('keyup', (e) => { if (map[e.code]) this.keys.delete(map[e.code]); });
    addEventListener('blur', () => this.keys.clear());
  }

  setEnabled(v) { this.enabled = v; if (!v) { this.keys.clear(); this.input.x = this.input.y = 0; if (this.controls.isLocked) this.controls.unlock(); } }
  lock() { this.frozen = false; if (!this.touch) this.controls.lock(); }
  /** Compat. v2 : libère la souris ET gèle la caméra (le zoom CameraTransition prend la main). */
  unlock() { this.frozen = true; this.keys.clear(); this.input.x = this.input.y = 0; if (this.controls.isLocked) this.controls.unlock(); }
  get isLocked() { return this.locked; }
  /** Pointer lock re-demandé après une fiche : si le navigateur refuse (pas de geste utilisateur), un clic suffit. */
  relock() {
    if (this.touch) return;
    try { this.controls.lock(); } catch (e) { /* ignoré */ }
    const once = () => { if (this.enabled && !this.controls.isLocked) this.controls.lock(); this.dom.removeEventListener('click', once); };
    this.dom.addEventListener('click', once);
  }
  get locked() { return this.touch || this.controls.isLocked; }

  /** Regard : utilisé par le tactile (dx, dy en pixels). */
  look(dx, dy) {
    const e = new THREE.Euler(0, 0, 0, 'YXZ'); e.setFromQuaternion(this.camera.quaternion);
    e.y -= dx * 0.0035; e.x = THREE.MathUtils.clamp(e.x - dy * 0.0035, -1.35, 1.35);
    this.camera.quaternion.setFromEuler(e);
  }

  // ---- placement
  teleport(x, y, z) { this.pos.set(x, y, z); if (this.levelAt) this.level = this.levelAt(y); this._sync(0); }
  setYaw(rad) { const e = new THREE.Euler(0, rad, 0, 'YXZ'); this.camera.quaternion.setFromEuler(e); }
  glideTo(x, y, z, d = 0.5) { gsap.to(this.pos, { x, y, z, duration: d, ease: 'power2.inOut' }); }

  _blocked(x, z) {
    for (const c of this.getColliders(this.level)) {
      if (c.enabled === false) continue;
      const nx = Math.max(c.x0, Math.min(x, c.x1)), nz = Math.max(c.z0, Math.min(z, c.z1));
      const dx = x - nx, dz = z - nz;
      if (dx * dx + dz * dz < RADIUS * RADIUS) return true;
    }
    return false;
  }

  update(dt) {
    if (this.frozen) return;
    dt = Math.min(dt, 0.05);
    let moved = 0;
    if (this.enabled && !this.carried && this.locked) {
      let ix = this.input.x, iy = this.input.y;
      if (this.keys.has('f')) iy += 1; if (this.keys.has('b')) iy -= 1;
      if (this.keys.has('r')) ix += 1; if (this.keys.has('l')) ix -= 1;
      const len = Math.hypot(ix, iy);
      if (len > 0.01) {
        if (len > 1) { ix /= len; iy /= len; }
        this.camera.getWorldDirection(this._f); this._f.y = 0; this._f.normalize();
        this._r.set(-this._f.z, 0, this._f.x);
        const v = this.speed * (this.keys.has('sp') ? this.sprint : 1) * dt;
        const dx = (this._f.x * iy + this._r.x * ix) * v, dz = (this._f.z * iy + this._r.z * ix) * v;
        // déplacements séparés par axe : on glisse le long des murs au lieu de s'arrêter net
        if (!this._blocked(this.pos.x + dx, this.pos.z)) this.pos.x += dx;
        if (!this._blocked(this.pos.x, this.pos.z + dz)) this.pos.z += dz;
        moved = Math.hypot(dx, dz);
      }
      // hauteur du sol (marches, étages)
      const gy = this.groundAt(this.pos.x, this.pos.z, this.level);
      this.pos.y += (gy - this.pos.y) * Math.min(1, dt * 14);
    }
    this._sync(dt, moved);
  }

  _sync(dt, moved = 0) {
    // head bob : amplitude lissée, fréquence liée à la distance parcourue
    const target = moved > 0 ? 1 : 0;
    this._bobAmp += (target - this._bobAmp) * Math.min(1, dt * 8);
    this.phase += moved * 2.2;
    const bobY = Math.sin(this.phase * 2) * 0.035 * this._bobAmp;
    const bobX = Math.cos(this.phase) * 0.02 * this._bobAmp;
    const sh = this.getShake();
    const shx = sh ? (Math.random() - 0.5) * sh : 0, shy = sh ? (Math.random() - 0.5) * sh : 0;
    this.camera.position.set(this.pos.x + bobX + shx, this.pos.y + LAYOUT.eye + bobY + shy, this.pos.z);
  }

  dispose() { this.offs.forEach((f) => f()); this.controls.dispose(); }
}
