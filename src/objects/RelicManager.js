import * as THREE from 'three';
import gsap from 'gsap';
import { on, emit } from '../scene/bus.js';
import { glowTexture } from './glow.js';

const GLOW = { ankh: 0xffc23a, laurel: 0xffe08a, 'crystal-eye': 0x5ad8ff };

export class RelicManager {
  constructor(placer) {
    this.placer = placer;
    this.items = new Map(); // id d'artefact -> { entry, halo, y0, done }
    this.collected = new Set();
    this.current = null;
    this.offs = [
      on('artifact:select', (d) => { this.current = d?.type === 'relic' ? d : null; }),
      on('artifact:close', () => this._onClose())
    ];
  }

  /** À appeler pour chaque entrée du placer dont artifact.type === 'relic' (idempotent). */
  register(entry) {
    const a = entry.artifact;
    if (this.items.has(a.id) || this.collected.has(a.id)) return;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: GLOW[a.relicId] ?? 0xffd27a, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.55
    }));
    halo.scale.setScalar(1.1);
    halo.position.set(0, 0.3, 0);
    entry.root.add(halo);
    this.items.set(a.id, { entry, halo, y0: entry.model.position.y, done: false });
  }

  // fermeture de la fiche d'une relique = relique ramassée
  _onClose() {
    const a = this.current;
    this.current = null;
    if (!a || this.collected.has(a.id)) return;
    this.collected.add(a.id);
    emit('relic:collected', { id: a.relicId ?? a.id, artifact: a.id, floor: a.floor, title: a.title, count: this.collected.size });

    const it = this.items.get(a.id);
    if (!it) return;
    const r = it.entry.root;
    gsap.timeline({ delay: 1.0 }) // pendant le retour caméra
      .to(r.position, { y: '+=0.7', duration: 1.0, ease: 'power2.in' }, 0)
      .to(r.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 1.0, ease: 'power2.in' }, 0)
      .add(() => this._remove(it));
  }

  _remove(it) {
    it.done = true;
    it.entry.root.visible = false;
    const i = this.placer.roots.indexOf(it.entry.root);
    if (i >= 0) this.placer.roots.splice(i, 1); // n'est plus ciblable
    it.entry.root.traverse((o) => {
      o.geometry?.dispose();
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      ms.forEach((m) => { if (!m.isSpriteMaterial) m.map?.dispose(); m.dispose(); });
    });
  }

  update(dt, t) {
    for (const it of this.items.values()) {
      if (it.done || !it.entry.root.parent?.visible) continue;
      it.entry.model.rotation.y += dt * 0.8;
      it.entry.model.position.y = it.y0 + Math.sin(t * 1.6) * 0.03;
      it.halo.material.opacity = 0.45 + Math.sin(t * 2) * 0.15;
    }
  }

  dispose() { this.offs.forEach((f) => f()); }
}