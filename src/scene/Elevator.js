// NOUVEAU : ascenseur piège du hall. Appel par le bouton → portes s'ouvrent → on entre → portes se ferment →
// montée simulée → le câble lâche → émet `game:over` (cause : "elevator").
import * as THREE from 'three';
import gsap from 'gsap';
import { LAYOUT, inRect } from './Layout.js';
import { emit } from './bus.js';

const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.5, ...o });

export class Elevator {
  constructor(floor) {
    this.floor = floor;
    const { x, z, size } = LAYOUT.elevator;
    const hs = size / 2, wallX = LAYOUT.width / 2;
    this.zone = { x0: x - hs + 0.2, x1: wallX - 0.2, z0: z - hs + 0.2, z1: z + hs - 0.2 };   // intérieur de la cabine
    this.state = 'idle';           // idle → open → riding → dead
    this.t = 0;
    this.group = new THREE.Group();
    const metal = std({ color: 0x6d6a62, roughness: 0.4 });
    const dark = std({ color: 0x1c1b1a });
    const xw = wallX - 0.05, xf = x - hs;
    // fond + côtés + plafond de la cabine
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.0, size), metal); back.position.set(xw, 1.5, z);
    const sideA = new THREE.Mesh(new THREE.BoxGeometry(wallX - xf, 3.0, 0.1), metal); sideA.position.set((xf + wallX) / 2, 1.5, z - hs);
    const sideB = sideA.clone(); sideB.position.z = z + hs;
    const ceil = new THREE.Mesh(new THREE.BoxGeometry(wallX - xf, 0.1, size), dark); ceil.position.set((xf + wallX) / 2, 3.0, z);
    const floorM = new THREE.Mesh(new THREE.BoxGeometry(wallX - xf, 0.06, size), std({ color: 0x2a2724 })); floorM.position.set((xf + wallX) / 2, 0.03, z);
    this.group.add(back, sideA, sideB, ceil, floorM);
    // portes coulissantes (deux battants)
    this.doors = [-1, 1].map((s) => {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.0, hs), metal);
      d.position.set(xf, 1.5, z + s * hs / 2); d.userData.closedZ = z + s * hs / 2; d.userData.s = s; this.group.add(d); return d;
    });
    // lampe de cabine + voyant + bouton d'appel (extérieur)
    this.light = new THREE.PointLight(0xfff0cf, 0, 6, 1.8); this.light.position.set(x + 0.8, 2.7, z); this.group.add(this.light);
    this.lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.5), new THREE.MeshBasicMaterial({ color: 0xfff0cf }));
    this.lamp.position.set(x + 0.8, 2.94, z); this.group.add(this.lamp);
    this.btnMat = new THREE.MeshBasicMaterial({ color: 0x35d06a });
    const btn = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.1), this.btnMat); btn.position.set(xf - 0.1, 1.25, z - hs - 0.35);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.24), dark); panel.position.set(xf - 0.07, 1.25, z - hs - 0.35);
    this.group.add(panel, btn);
    // zone cliquable pour le bouton
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.7, 0.7), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.copy(btn.position); this.group.add(hit);
    floor.addInteractable(hit, { type: 'action', id: 'elevator', label: "Appeler l'ascenseur", onUse: () => this.call() });
    floor.group.add(this.group);
    // colliders : fond + côtés (la face avant est ouverte, fermée par la porte quand elle est fermée)
    floor.addCollider({ x0: xf, x1: wallX, z0: z - hs - 0.05, z1: z - hs + 0.05 }, 'elevator');
    floor.addCollider({ x0: xf, x1: wallX, z0: z + hs - 0.05, z1: z + hs + 0.05 }, 'elevator');
    this.doorCollider = floor.addCollider({ x0: xf - 0.1, x1: xf + 0.1, z0: z - hs, z1: z + hs }, 'elevatorDoor');
    this.shake = 0;
  }

  _setDoors(open, d = 1.0) {
    const hs = LAYOUT.elevator.size / 2;
    this.doors.forEach((dr) => gsap.to(dr.position, { z: dr.userData.closedZ + (open ? dr.userData.s * hs * 0.48 : 0), duration: d, ease: 'power2.inOut' }));
    this.doorCollider.enabled = !open;
  }

  call() {
    if (this.state !== 'idle') return;
    this.state = 'open';
    this.btnMat.color.setHex(0xffb020);
    gsap.to(this.light, { intensity: 6, duration: 0.6 });
    this._setDoors(true);
    emit('elevator:open', {});
  }

  /** Appelé par World à chaque frame avec la position du joueur (coordonnées de l'étage). */
  checkPlayer(x, z, level) {
    if (this.state !== 'open' || level !== this.floor.level) return;
    if (inRect(x, z, this.zone)) this._ride();
  }

  _ride() {
    this.state = 'riding';
    emit('elevator:enter', {});
    this._setDoors(false, 0.9);
    const tl = gsap.timeline();
    tl.add(() => { this.shake = 0.01; emit('elevator:ride', { phase: 'up' }); }, 1.0)
      .to(this.light, { intensity: 1.5, duration: 0.2, repeat: 7, yoyo: true, ease: 'none' }, 3.5)     // lumière qui grésille
      .add(() => { this.shake = 0.05; emit('elevator:ride', { phase: 'cable' }); }, 5.5)               // le câble lâche
      .to(this.light, { intensity: 0, duration: 0.08 }, 6.4)
      .add(() => { this.shake = 0; this.state = 'dead'; emit('game:over', { cause: 'elevator', floor: this.floor.id }); }, 7.2);
  }

  /** Remet l'ascenseur à zéro (rejouer après un game:over). */
  reset() {
    gsap.killTweensOf(this.light); this.state = 'idle'; this.shake = 0; this.light.intensity = 0;
    this.btnMat.color.setHex(0x35d06a); this._setDoors(false, 0.01);
  }

  update(t, dt) { /* animations gérées par GSAP ; `shake` est lu par Navigation */ }
}
