import * as THREE from 'three';
import gsap from 'gsap';
import { on, emit } from '../scene/bus.js';
import { createGhost } from './GhostFactory.js';

const _cam = new THREE.Vector3();
const HOLD = { silhouette: 2.8, mirror: 1.7, hand: 1.5, sheet: 2.0 }; // durée d'affichage (s)
const face = (g, cam) => { g.rotation.y = Math.atan2(cam.x - g.position.x, cam.z - g.position.z); };

// 10 fantômes cachés à collectionner (coordonnées LOCALES à l'étage : [x, hauteur, z]). À ajuster en jouant.
export const HIDDEN = [
  { id: 'ghost-1',  floor: 'hall',   at: [-7.2, 1.2, 10.8] },
  { id: 'ghost-2',  floor: 'hall',   at: [ 7.2, 1.3,  7.5] },
  { id: 'ghost-3',  floor: 'floor1', at: [-7.2, 1.2,  3.8] },
  { id: 'ghost-4',  floor: 'floor1', at: [ 7.3, 1.4, 11  ] },
  { id: 'ghost-5',  floor: 'floor1', at: [-0.5, 1.6,-11.2] },
  { id: 'ghost-6',  floor: 'floor2', at: [-7.3, 1.3, -5  ] },
  { id: 'ghost-7',  floor: 'floor2', at: [ 7.2, 1.5,  8.5] },
  { id: 'ghost-8',  floor: 'floor2', at: [-3,   1.0, 11.2] },
  { id: 'ghost-9',  floor: 'floor3', at: [-7.3, 1.3,  0  ] },
  { id: 'ghost-10', floor: 'floor3', at: [ 3.5, 1.5,-11.3] }
];

export class GhostManager {
  constructor(scene, camera, world) {
    this.scene = scene;
    this.camera = camera;
    this.world = world;
    this.active = new Set();  // apparitions en cours
    this.hidden = new Map();  // fantômes cachés (id -> { gh, floor, y0, seed, caught })
    this.found = new Set();
    this.minGap = 9000;       // ms minimum entre deux apparitions (pas de spam)
    this.last = -1e9;
    this.suspended = false;   // vrai quand une fiche artefact est ouverte

    this.offs = [
      on('ghost:spawn', (d) => this.spawn(d.type, d.position, d)),
      on('game:win', () => this.finale()),
      on('artifact:select', () => { this.suspended = true; }),
      on('artifact:close',  () => { this.suspended = false; })
    ];
  }

  // ------------------------------------------------------------ apparitions
  /** spawn('mirror', [x, y, z], { to: [x, y, z], force, hold, rise }) : coordonnées MONDE. */
  spawn(type = 'sheet', position, opts = {}) {
    if (!position || this.suspended) return null;
    const now = performance.now();
    if (!opts.force && now - this.last < this.minGap) return null;
    this.last = now;

    const gh = createGhost(type);
    gh.group.position.set(position[0], position[1], position[2]);
    gh.group.scale.setScalar(0.75);
    gh.setOpacity(0);
    this.scene.add(gh.group);
    this.active.add(gh);

    const st = { o: 0 };
    const fade = (v, d) => ({ o: v, duration: d, onUpdate: () => gh.setOpacity(st.o) });
    const tl = gsap.timeline({ onComplete: () => this._remove(gh) });
    tl.to(st, fade(1, 0.22), 0)
      .to(gh.group.scale, { x: 1, y: 1, z: 1, duration: 0.25, ease: 'back.out(3)' }, 0);

    if (type === 'cross' && opts.to) {
      // « cross » : le fantôme traverse le couloir
      tl.to(gh.group.position, { x: opts.to[0], y: opts.to[1], z: opts.to[2], duration: 2.6, ease: 'none' }, 0.2);
      tl.to(st, fade(0, 0.35), '>-0.35');
    } else {
      tl.to(gh.group.position, { x: '+=0.04', duration: 0.04, yoyo: true, repeat: 7 }, 0.1); // tremblement d'apparition
      tl.to({}, { duration: opts.hold ?? HOLD[type] ?? 2 });
      tl.to(st, fade(0, 0.35));
      if (opts.rise) tl.to(gh.group.position, { y: `+=${opts.rise}`, duration: 0.35 }, '<');
    }
    return gh;
  }

  _remove(gh) {
    this.scene.remove(gh.group);
    gh.dispose();
    this.active.delete(gh);
  }

  // ------------------------------------------------------------ fantômes cachés (compteur X/10)
  addHidden(floorId) {
    const floor = this.world.floorById(floorId);
    if (!floor) return;
    for (const h of HIDDEN.filter((x) => x.floor === floorId)) {
      if (this.hidden.has(h.id) || this.found.has(h.id)) continue;
      const gh = createGhost('sheet');
      gh.group.scale.setScalar(0.38); // petit esprit
      gh.group.position.set(h.at[0], h.at[1] - 0.3, h.at[2]);
      gh.setOpacity(0.5);
      const hit = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.y = 0.8;
      gh.group.add(hit); // zone cliquable plus large que le drap
      floor.group.add(gh.group);
      floor.addInteractable(gh.group, {
        type: 'action', id: h.id, label: 'Attraper le fantôme',
        onUse: () => this._catch(h.id)
      });
      this.hidden.set(h.id, { gh, floor, y0: gh.group.position.y, seed: Math.random() * 10, caught: false });
    }
  }

  _catch(id) {
    const h = this.hidden.get(id);
    if (!h || h.caught) return;
    this._vanishHidden(h, 0.9);
    this.found.add(id);
    emit('ghost:found', { id, count: this.found.size, total: HIDDEN.length }); // C : compteur HUD + score
    emit('ui:hint', { text: `Fantôme trouvé ${this.found.size}/${HIDDEN.length}` });
  }

  _vanishHidden(h, d = 0.9) {
    h.caught = true;
    const i = h.floor.interactables.indexOf(h.gh.group);
    if (i >= 0) h.floor.interactables.splice(i, 1); // n'est plus ciblable
    const st = { o: 0.5 };
    gsap.timeline({
      onComplete: () => {
        h.floor.group.remove(h.gh.group);
        h.gh.dispose();
        this.hidden.delete(this._idOf(h));
      }
    })
      .to(h.gh.group.position, { y: '+=0.8', duration: d, ease: 'power2.in' }, 0)
      .to(h.gh.group.scale, { x: 0.55, y: 0.55, z: 0.55, duration: d }, 0)
      .to(st, { o: 0, duration: d, onUpdate: () => h.gh.setOpacity(st.o) }, 0);
  }

  _idOf(h) {
    for (const [k, v] of this.hidden) if (v === h) return k;
    return null;
  }

  // ------------------------------------------------------------ victoire : tous les fantômes apparaissent puis disparaissent
  finale() {
    for (const h of [...this.hidden.values()]) if (!h.caught) this._vanishHidden(h, 1.4);
    const cx = 1.5, cz = -0.8; // autour de l'autel du hall
    const N = 14;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + Math.random() * 0.4, r = 2.5 + Math.random() * 4;
      const pos = [
        THREE.MathUtils.clamp(cx + Math.cos(a) * r, -7, 7),
        0.1 + Math.random() * 1.0,
        THREE.MathUtils.clamp(cz + Math.sin(a) * r, -11, 11)
      ];
      gsap.delayedCall(i * 0.2, () => this.spawn(i % 3 ? 'sheet' : 'silhouette', pos, { force: true, hold: 2.2, rise: 1.5 }));
    }
  }

  // ------------------------------------------------------------ boucle
  update(dt, t) {
    this.camera.getWorldPosition(_cam);
    for (const gh of this.active) {
      gh.tick(t);
      if (gh.faceCamera) face(gh.group, _cam);
    }
    for (const h of this.hidden.values()) {
      if (h.caught || !h.floor.group.visible) continue;
      h.gh.tick(t);
      h.gh.group.position.y = h.y0 + Math.sin(t * 1.6 + h.seed) * 0.05;
      face(h.gh.group, _cam);
    }
  }

  dispose() {
    this.offs.forEach((f) => f());
    [...this.active].forEach((g) => this._remove(g));
    this.hidden.forEach((h) => { h.floor.group.remove(h.gh.group); h.gh.dispose(); });
    this.hidden.clear();
  }
}