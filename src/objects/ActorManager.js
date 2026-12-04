import * as THREE from 'three';
import { MummyActor } from './MummyActor.js';
import { MaskActor } from './MaskActor.js';
import { VaseActor } from './VaseActor.js';

const GAGS = { mummy: MummyActor, maskFollow: MaskActor, vaseBoo: VaseActor };
const _cam = new THREE.Vector3();

export class ActorManager {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.actors = new Map();
  }

  // Peut être appelé plusieurs fois (chargement par étage) : les gags déjà créés sont ignorés
  init(placer) {
    for (const [id, entry] of placer.entries) {
      if (this.actors.has(id)) continue;
      const Gag = GAGS[entry.artifact.gag];
      if (!Gag) continue;
      const actor = new Gag(this.scene, entry);
      actor.floorRef = placer.world.floorById(entry.floor);
      this.actors.set(id, actor);
    }
  }

  update(dt) {
    if (!this.actors.size) return;
    this.camera.getWorldPosition(_cam);
    for (const actor of this.actors.values()) {
      const f = actor.floorRef;
      if (f && Math.abs(_cam.y - f.eyeY) > 3) continue;   // le joueur est à un autre étage
      actor.update(dt, _cam);
    }
  }

  trigger(id) {
    this.actors.get(id)?.trigger?.();
  }

  dispose() {
    this.actors.forEach((a) => a.dispose?.());
    this.actors.clear();
  }
}