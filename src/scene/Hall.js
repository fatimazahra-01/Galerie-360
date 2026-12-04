// NOUVEAU : contenu propre au hall d'entrée (étage 0) : autel, porte principale enchaînée, ascenseur piège.
// Floor.js construit le décor de base ; Hall.js ajoute les objets « de jeu ».
import * as THREE from 'three';
import gsap from 'gsap';
import { LAYOUT } from './Layout.js';
import { getTexture, makeLabel } from './Textures.js';
import { emit, on } from './bus.js';
import { Elevator } from './Elevator.js';

const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.1, ...o });
const rect = (cx, cz, hx, hz) => ({ x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz });

export class Hall {
  constructor(floor) {
    this.floor = floor;
    this.opened = false;
    this._buildAltar();
    this._buildChainedDoor();
    this.elevator = new Elevator(floor);
    this.offs = [on('game:win', () => this.openDoor())];
  }

  // ------------------------------------------------------------ autel (point de départ de l'énigme)
  _buildAltar() {
    const f = this.floor, g = new THREE.Group();
    const stone = std({ map: getTexture('stone', 1, 1), color: 0x77706a });
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.35, 1.2), stone); base.position.y = 0.175;
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 0.8), stone); top.position.y = 0.8;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, 1.0), std({ color: 0x2b2622, roughness: 0.4 })); slab.position.y = 1.3;
    g.add(base, top, slab);
    // bougies (une seule lumière vacillante pour tout l'autel)
    const wax = std({ color: 0xe8dcc0 }), flame = new THREE.MeshBasicMaterial({ color: 0xffb35a });
    for (const dx of [-0.65, 0, 0.65]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.28, 8), wax); c.position.set(dx, 1.5, 0);
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), flame); fl.position.set(dx, 1.7, 0); fl.scale.y = 1.6;
      g.add(c, fl);
    }
    const light = new THREE.PointLight(0xff9a45, 7, 7, 1.8); light.position.set(0, 1.9, 0.2);
    f.addFlicker(light, 7, 0.5, 12);
    g.position.set(1.5, 0, -0.8); f.group.add(g);
    f.addCollider(rect(1.5, -0.8, 1.05, 0.65), 'altar');
    f.altar = g;
    // zone cliquable (le raycast vise ce mesh invisible, plus facile à cibler)
    const hit = new THREE.Mesh(new THREE.BoxGeometry(2, 1.6, 1.2), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(1.5, 0.8, -0.8); f.group.add(hit);
    f.addInteractable(hit, { type: 'action', id: 'altar', label: "Autel", onUse: () => emit('altar:use', { floor: f.id }) });
  }

  // ------------------------------------------------------------ porte principale enchaînée
  _buildChainedDoor() {
    const f = this.floor, h = LAYOUT.height, hd = LAYOUT.depth / 2;
    const wood = std({ map: getTexture('wood', 1, 1), color: 0x5a3a22 });
    const iron = std({ color: 0x1d1d20, metalness: 0.9, roughness: 0.35 });
    const g = new THREE.Group(); g.position.set(3.2, 0, -hd + 0.02);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.6, 0.3), iron); frame.position.y = 1.8;
    g.add(frame);
    this.leaves = [];
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(s * 1.45, 0, 0.18);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.45, 3.4, 0.14), wood); leaf.position.set(-s * 0.725, 1.7, 0);
      pivot.add(leaf); g.add(pivot); this.leaves.push({ pivot, s });
    }
    // chaînes : deux maillons répétés en diagonale (InstancedMesh) + gros cadenas
    const link = new THREE.TorusGeometry(0.07, 0.022, 6, 10);
    const N = 22, chains = new THREE.InstancedMesh(link, iron, N * 2), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) {
      const t = i / (N - 1), a = k ? 1 : -1;
      e.set(0, (i % 2) * Math.PI / 2, a * 0.6); q.setFromEuler(e);
      m.compose(new THREE.Vector3(-1.4 + 2.8 * t, 0.5 + 2.6 * (k ? 1 - t : t), 0.3), q, new THREE.Vector3(1, 1, 1));
      chains.setMatrixAt(k * N + i, m);
    }
    this.chains = chains; g.add(chains);
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.14), std({ color: 0x8a7a3a, metalness: 0.9, roughness: 0.3 }));
    lock.position.set(0, 1.6, 0.34); g.add(lock); this.lock = lock;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.35), new THREE.MeshBasicMaterial({ map: makeLabel('SORTIE VERROUILLÉE') }));
    sign.position.set(0, 3.85, 0.2); g.add(sign);
    f.group.add(g); this.door = g;
    f.addCollider(rect(3.2, -hd + 0.2, 1.7, 0.4), 'mainDoor'); this.collider = f.colliders[f.colliders.length - 1];
    const hit = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.6, 0.8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(3.2, 1.8, -hd + 0.3); f.group.add(hit);
    f.addInteractable(hit, { type: 'action', id: 'mainDoor', label: 'Porte principale',
      onUse: () => emit(this.opened ? 'ui:hint' : 'door:locked', { text: this.opened ? 'La porte est ouverte.' : 'Enchaînée… il faut d\'abord libérer le musée.' }) });
  }

  /** Victoire : le cadenas tombe, les chaînes cèdent, les battants s'ouvrent. */
  openDoor() {
    if (this.opened) return;
    this.opened = true; this.collider.enabled = false;
    const tl = gsap.timeline();
    tl.to(this.lock.position, { y: 0.2, duration: 0.6, ease: 'bounce.out' })
      .to(this.chains.scale, { y: 0.001, duration: 0.8, ease: 'power2.in' }, 0)
      .add(() => { this.chains.visible = false; })
      .to(this.leaves.map((l) => l.pivot.rotation), { y: (i) => this.leaves[i].s * -1.7, duration: 2.6, ease: 'power2.inOut' }, 0.8);
    emit('door:opened', { id: 'mainDoor' });
  }

  update(t, dt) { this.elevator.update(t, dt); }
  dispose() { this.offs.forEach((f) => f()); }
}
