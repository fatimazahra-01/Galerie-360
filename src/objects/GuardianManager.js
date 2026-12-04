import * as THREE from 'three';
import { on, emit } from '../scene/bus.js';
import { loadGLB } from '../viewer/loadArtifact.js';
import { GuardianActor } from './GuardianActor.js';

// Réglages par gardien. À ajuster modèle par modèle (voir « Régler un gardien » plus bas).
export const GUARDIANS = {
  sphinx: {
    model: '/models/guardians/sphinx.glb',
    size: 1.7,
    frontYaw: 0,
    moveAside: [3, 0, -0.5],
    light: 0xffc27a
  },
  athena: {
    model: '/models/guardians/athena.glb',
    size: 2.4,
    y: 0.5,
    tiltX: 0.2,
    collider: false,
    frontYaw: 0, // socle de 0,5 m déjà posé par Floor.js
    light: 0xbcd2ff
  },
  gargoyle: {
    model: '/models/guardians/gargoyle.glb',
    size: 1.4,
    frontYaw: 0,
    sleep: true,
    wings: /wing|aile/i,
    eyes: { y: 0.8, spread: 0.07, inset: 0.1, r: 0.03 },
    moveAside: [0, 0, 2.0],
    light: 0xff9a7a
  }
};

const FALLBACK = { floor1: 'sphinx', floor2: 'athena', floor3: 'gargoyle' }; // si floors.json n'a pas de champ "guardian"
const _cam = new THREE.Vector3();

export class GuardianManager {
  constructor(scene, camera, world) {
    this.scene = scene;
    this.camera = camera;
    this.world = world;
    this.actors = new Map(); // nom -> GuardianActor
    this.current = null;

    this.offs = [
      on('riddle:solved', (d) => this._find(d)?.success()),
      on('riddle:failed', (d) => {
        const a = this._find(d);
        if (!a) return;
        const final = !!(d?.final || d?.attempts >= 3 || d?.remaining === 0);
        a.fail(final);
        if (final) emit('jumpscare', { who: a.name, floor: a.floor.id, force: true, sendToHall: true }); // 3 échecs : jumpscare + retour au hall
      }),
      on('floor:unlocked', (d) => {
        const a = this._find(d);
        if (a && !a.solved) a.success();
      }), // secours (touche U en dev)
      on('game:win', () => this.actors.forEach((a) => a.release()))
    ];
  }

  get(name) { return this.actors.get(name); }

  _find(d) {
    const key = typeof d === 'string' ? d : d?.guardian ?? d?.id ?? d?.floor ?? d?.floorId;
    return [...this.actors.values()].find((a) => a.name === key || a.floor.id === key) ?? this.current ?? null;
  }

  async spawnFor(floorId) {
    const floor = this.world.floorById(floorId);
    const name = floor?.cfg.guardian ?? FALLBACK[floorId];
    const cfg = GUARDIANS[name];
    if (!floor || !cfg || this.actors.has(name)) return;

    let gltf = null;
    try {
      gltf = await loadGLB(cfg.model);
    } catch {
      console.warn(`[guardians] modèle introuvable (${cfg.model}) : statue provisoire utilisée`);
    }
    if (this.actors.has(name)) return;

    const actor = new GuardianActor({ name, floor, cfg, gltf });
    actor.attach();
    this.actors.set(name, actor);
    return actor;
  }

  update(dt, t) {
    this.camera.getWorldPosition(_cam);
    this.current = null;
    for (const a of this.actors.values()) {
      if (!a.floor.group.visible) continue;
      a.update(dt, _cam, t);
      if (Math.abs(_cam.y - a.floor.eyeY) > 3) continue;

      const reach = a.cfg.approachDist ?? 3;
      if (a.dist < reach) {
        this.current = a;
        if (!a.solved && !a.engaged) {
          a.engaged = true;
          if (a.state === 'sleep') a.wake();
          else a.alert();
          emit('guardian:approach', { guardian: a.name, floor: a.floor.id, relic: a.floor.cfg.relic });
        }
      } else if (a.dist > reach + 1.2 && a.engaged) {
        a.engaged = false;
      }
    }
  }

  dispose() {
    this.offs.forEach((f) => f());
    this.actors.forEach((a) => a.dispose());
    this.actors.clear();
  }
}