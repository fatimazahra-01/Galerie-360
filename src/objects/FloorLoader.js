import { on, idOf } from '../scene/bus.js';

/**
 * Chargement paresseux : les modèles d'un étage (artefacts, gardien, relique, fantômes cachés)
 * ne sont chargés que lorsque c'est utile. ensure('floor1') est idempotent.
 */
export class FloorLoader {
  constructor({ world, placer, actors, guardians, ghosts, relics, getArtifacts }) {
    Object.assign(this, { world, placer, actors, guardians, ghosts, relics, getArtifacts });
    this.tasks = new Map();
    this.offs = [
      on('escalator:start', (d) => { if (d?.dir === 'up') this.ensure(d.to); }),    // anticipation pendant la montée
      on('floor:enter',     (d) => this.ensure(d?.id)),                            // arrivée sur l'étage
      on('floor:unlocked',  (d) => this.ensure(idOf(d)))                           // étage débloqué (ou touche U en dev)
    ];
  }

  ensure(floorId) {
    if (!floorId || !this.world.floorById(floorId)) return Promise.resolve();
    if (this.tasks.has(floorId)) return this.tasks.get(floorId);
    const p = this._load(floorId).catch((e) => {
      this.tasks.delete(floorId); // autorise un nouvel essai en cas d'échec réseau
      console.error(`[FloorLoader] échec sur ${floorId}`, e);
    });
    this.tasks.set(floorId, p);
    return p;
  }

  async _load(floorId) {
    const all = await this.getArtifacts();
    const list = all.filter((a) => (a.floor ?? 'floor1') === floorId);

    const before = new Set(this.placer.entries.keys());
    await this.placer.load(list);
    for (const [id, entry] of this.placer.entries) {
      if (before.has(id)) continue;
      if (entry.artifact.type === 'relic') this.relics.register(entry);
    }
    this.actors.init(this.placer);

    await this.guardians.spawnFor(floorId);
    this.ghosts.addHidden(floorId);
    this.world.invalidateColliders?.(floorId); // World met les collisions en cache par étage
  }

  dispose() { this.offs.forEach((f) => f()); }
}