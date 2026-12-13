// NOUVEAU : chef d'orchestre de la partie A. Il remplace « new Room(...) » de la v2.
// Construit l'extérieur, la météo, les étages (depuis floors.json), les escalators, l'ascenseur,
// et gère à chaque frame : étage actif, lumières/ombres, intérieur/extérieur, collisions, déclencheurs.
import * as THREE from 'three';
import gsap from 'gsap';
import { LAYOUT } from './Layout.js';
import { Floor } from './Floor.js';
import { Hall } from './Hall.js';
import { Escalator } from './Escalator.js';
import { Exterior } from './Exterior.js';
import { Weather } from './Weather.js';
import { createRig } from './Lights.js';
import { on, emit, idOf } from './bus.js';

export class World {
  constructor(scene, camera, renderer) {
    this.scene = scene; this.camera = camera; this.renderer = renderer;
    this.rig = createRig(scene);
    this.group = new THREE.Group(); this.group.name = 'world'; scene.add(this.group);
    this.exterior = new Exterior(); this.group.add(this.exterior.group);
    this.weather = new Weather(scene, camera, this.rig, renderer);
    this.floors = []; this.escalators = []; this.hall = null;
    this.level = 0; this.indoor = false; this.nav = null; this.t = 0;
    this._cols = new Map();
    this.offs = [];
  }

  /** floorsCfg = contenu de public/floors.json ({ floors:[...] } ou tableau). Le premier étage est le hall. */
  build(floorsCfg) {
    const list = Array.isArray(floorsCfg) ? floorsCfg : floorsCfg.floors;
    list.forEach((cfg, i) => {
      const fl = new Floor({ ...cfg, theme: i === 0 ? 'hall' : cfg.theme }, i, { top: i === list.length - 1 });
      this.group.add(fl.group); this.floors.push(fl);
    });
    this.hall = new Hall(this.floors[0]);
    for (let i = 0; i < this.floors.length - 1; i++) this.escalators.push(new Escalator(this.floors[i], this.floors[i + 1]));
    this._wireEvents();
    this.setLevel(0, true);
    return this;
  }

  attach(nav) { this.nav = nav; nav.levelAt = (y) => this.levelAt(y); }

  _wireEvents() {
    this.offs.push(
      on('floor:unlocked', (d) => { const f = this.floorById(idOf(d)); if (f) f.setLocked(false); }),
      on('floor:locked', (d) => { const f = this.floorById(idOf(d)); if (f) f.setLocked(true); }),
      on('game:win', () => this.victory())
    );
  }

  // ------------------------------------------------------------ accès pour les autres modules
  floorById(id) { return this.floors.find((f) => f.id === id) ?? null; }
  anchor(floorId, name) { return this.floorById(floorId)?.anchor(name) ?? null; }
  get spawn() { return new THREE.Vector3(0, this.exterior.groundY(0, LAYOUT.exterior.spawnZ), LAYOUT.exterior.spawnZ); }

  getColliders = (level) => {
    if (!this._cols.has(level)) {
      const f = this.floors[level];
      this._cols.set(level, [...(f ? f.colliders : []), ...(level === 0 ? this.exterior.colliders : [])]);
    }
    return this._cols.get(level);
  };
  groundAt = (x, z, level) => (level === 0 && z > LAYOUT.exterior.frontZ - 1 ? this.exterior.groundY(x, z) : level * LAYOUT.pitch);
  getOccluders = () => this.floors.flatMap((f) => (f.group.visible ? f.occluders : []));
  getActions = () => (this.floors[this.level] ? this.floors[this.level].interactables : []);
  getShake = () => this.hall?.elevator?.shake ?? 0;

  /** Test / secours : lève la barrière du prochain étage verrouillé (équivaut à `floor:unlocked`). */
  unlockNext() {
    const f = this.floors.find((fl) => fl.locked);
    if (f) emit('floor:unlocked', { id: f.id });
    return f?.id ?? null;
  }

  /** Après un game:over : l'ascenseur est réparé, le joueur revient à l'entrée du hall. */
  restart() {
    this.hall.elevator.reset();
    const n = this.nav; if (!n) return;
    n.teleport(0, 0, 9); n.setYaw(0); n.carried = false; n.setEnabled(true); n.lock();
    this.setLevel(0, true);
  }

  // ------------------------------------------------------------ étages
  levelAt(y) { return THREE.MathUtils.clamp(Math.floor((y + 1.2) / LAYOUT.pitch), 0, this.floors.length - 1); }

  /** Un seul étage « actif » (lumières + ombres) ; ses voisins restent visibles sans lumière ; les autres sont masqués. */
  setLevel(l, force = false) {
    if (!force && l === this.level) return;
    this.level = l;
    this.floors.forEach((f) => { f.setVisible(Math.abs(f.level - l) <= 1); f.setActive(f.level === l); });
    this.exterior.group.visible = l === 0;
    this._applyAmbience();
    emit('floor:enter', { id: this.floors[l].id, level: l, theme: this.floors[l].themeName });
  }

  _applyAmbience() {
    const T = this.floors[this.level].theme;
    if (!this.indoor && this.level === 0) return;             // dehors : c'est Weather qui règle brouillard et ambiance
    if (!(this.scene.fog instanceof THREE.FogExp2)) this.scene.fog = new THREE.FogExp2(T.fog.color, T.fog.density);
    gsap.to(this.scene.fog, { density: T.fog.density, duration: 1.2 });
    this.scene.fog.color.set(T.fog.color); this.scene.background = new THREE.Color(T.fog.color);
    this.rig.set({ ambientColor: T.ambient, ambientIntensity: T.ambientI * 1.6* (this._dawnIn ? 2 : 1), skyColor: T.ambient, groundColor: 0x120e0c, hemiIntensity: 0.35 });
    if (this.renderer) this.renderer.toneMappingExposure = 1.25;
  }

  _setIndoor(v) {
    if (v === this.indoor) return;
    this.indoor = v;
    this.weather.setMode(v ? 'interior' : 'exterior');
    if (v) this._applyAmbience();
  }

  /** Victoire : l'aube se lève (extérieur + intérieur plus clair). */
  victory() {
    this._dawnIn = true;
    this.weather.dawn(9);
    this.exterior.setDawn(1);
    if (this.scene.fog) gsap.to(this.scene.fog, { density: 0.006, duration: 8 });
    const T = this.floors[this.level].theme;
    this.rig.set({ ambientColor: 0xffc89a, ambientIntensity: T.ambientI * 2.2 });
  }

  // ------------------------------------------------------------ boucle
  update(t, dt) {
    this.t = t;
    const nav = this.nav;
    if (nav) {
      const p = nav.pos;
      const lvl = this.levelAt(p.y);
      if (lvl !== this.level) { this.setLevel(lvl); nav.level = lvl; }
      this._setIndoor(!(this.level === 0 && p.z > LAYOUT.exterior.frontZ + 0.2));
      if (nav.enabled && !nav.carried) {
        const y0 = this.floors[this.level].baseY;
        this.escalators.forEach((e) => e.checkPlayer(p.x, p.z, this.level, nav));
        this.hall.elevator.checkPlayer(p.x, p.z, this.level);
        this.floors[this.level].checkGhostZones(p.x, p.z, t * 1000);
        const bar = this.floors[this.level].barrier;
        if (bar && bar.locked && p.x > LAYOUT.esc.x1 - 1.4 && p.x < LAYOUT.esc.x1 + 0.6 && p.z < LAYOUT.vestibule.z1 && p.z > LAYOUT.vestibule.z0 && t - (this._hintT ?? -9) > 5) {
          this._hintT = t; emit('ui:hint', { text: "Une barrière d'énergie bloque le passage. Il faut libérer cet étage (énigme) pour entrer." });
        }
        void y0;
      }
    }
    this.floors.forEach((f) => f.update(t));
    this.escalators.forEach((e) => (e.lower.group.visible || e.upper.group.visible) && e.update(t, dt));
    this.hall?.update(t, dt);
    if (!this.indoor) { this.weather.update(t, dt); this.exterior.update(t, dt); }
  }

  dispose() {
    this.offs.forEach((f) => f());
    this.floors.forEach((f) => f.dispose());
  }
}