// MODIFIÉ (v2 → v3) : même principe (raycaster au centre de l'écran → artifact:hover / artifact:select),
// mais : (1) les murs et dalles masquent les objets (on ne clique pas à travers un mur / un étage),
// (2) en plus des artefacts, on gère des « actions » (bouton ascenseur, autel, porte), (3) support tactile (bouton E).
import * as THREE from 'three';
import { emit, on } from './bus.js';

const REACH = 8;

export class Interaction {
  /**
   * getArtifacts() : meshes/groupes des artefacts (userData.artifactId ou userData.id)
   * getActions()   : meshes d'action (userData.interact = { type:'action', id, label, onUse })
   * getOccluders() : murs + dalles (World)
   */
  constructor(camera, domElement, nav, { getArtifacts = () => [], getActions = () => [], getOccluders = () => [], onSelect = null, resolveArtifact = null, bindClick = false } = {}) {
    this.onSelect = onSelect; this.resolveArtifact = resolveArtifact;
    this.camera = camera; this.dom = domElement; this.nav = nav;
    this.getArtifacts = getArtifacts; this.getActions = getActions; this.getOccluders = getOccluders;
    this.ray = new THREE.Raycaster(); this.ray.far = REACH;
    this.hover = null;                       // { kind:'artifact'|'action', id, obj, info }
    this.enabled = true;
    this.extra = [];                         // objets ajoutés à la main via add() (compat. v2)
    this._center = new THREE.Vector2(0, 0);

    this._click = () => { if (this.nav.locked) this.use(); };
    this._key = (e) => { if (e.code === 'KeyE' || e.code === 'Enter') this.use(); };
    if (bindClick) dom_add(domElement, 'click', this._click); addEventListener('keydown', this._key);
    this.offs = [
      on('player:use', () => this.use()),
      on('artifact:select', () => { this.enabled = false; this._set(null); }),
      on('artifact:close', () => { this.enabled = true; }),
    ];
  }

  /** Compat. v2 : ajouter un artefact après coup. */
  add(obj) { this.extra.push(obj); }
  setTargets(list) { this.extra = [...list]; }

  _resolve(obj) {                            // remonte la hiérarchie jusqu'au parent qui porte l'info
    while (obj) {
      const u = obj.userData || {};
      if (u.interact) return { kind: u.interact.type === 'artifact' ? 'artifact' : 'action', id: u.interact.id, obj, info: u.interact };
      if (u.artifactId || (u.isArtifact && u.id)) return { kind: 'artifact', id: u.artifactId ?? u.id, obj, info: u };
      obj = obj.parent;
    }
    return null;
  }

  _set(h) {
    const prev = this.hover?.id ?? null, next = h?.id ?? null;
    this.hover = h;
    if (prev === next) return;
    if (h?.kind === 'action') emit('interact:hover', { id: next, label: h.info.label ?? '' });
    else if (!h && this._lastKind === 'action') emit('interact:hover', { id: null });
    if (!h || h.kind === 'artifact' || this._lastKind === 'artifact') emit('artifact:hover', { id: h?.kind === 'artifact' ? next : null });
    this._lastKind = h?.kind ?? null;
  }

  update() {
    if (!this.enabled || !this.nav.locked || this.nav.carried) { if (this.hover) this._set(null); return; }
    this.ray.setFromCamera(this._center, this.camera);
    const targets = [...this.getArtifacts(), ...this.getActions(), ...this.extra];
    const hits = this.ray.intersectObjects([...targets, ...this.getOccluders()], true);
    const occ = this.getOccluders();
    let found = null;
    for (const h of hits) {                  // le premier objet touché décide : un mur devant = rien
      if (occ.includes(h.object)) break;
      const r = this._resolve(h.object);
      if (r && targets.includes(r.obj)) { found = r; break; }
    }
    this._set(found);
  }

  click() { this.use(); }
  refreshTargets() { /* les cibles sont relues à chaque frame via getArtifacts() */ }

  use() {
    if (!this.enabled || !this.hover) return;
    const h = this.hover;
    if (h.kind === 'artifact') {
      const data = this.resolveArtifact?.(h.id) ?? { id: h.id };
      if (this.onSelect) this.onSelect(data); else emit('artifact:select', data);
    }
    else h.info.onUse?.();
  }

  dispose() { this.offs.forEach((f) => f()); removeEventListener('keydown', this._key); this.dom.removeEventListener('click', this._click); }
}

function dom_add(el, ev, fn) { el.addEventListener(ev, fn); }
