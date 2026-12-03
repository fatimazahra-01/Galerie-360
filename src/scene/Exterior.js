// NOUVEAU : l'extérieur du musée (façade, escaliers d'entrée, grille en fer, arbres morts, sol boueux, lampadaires).
// Les murs du bâtiment sont ceux de Floor (hall) ; ici on ajoute tout ce qui est « dehors ».
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LAYOUT } from './Layout.js';
import { getTexture, makeLabel } from './Textures.js';

const GROUND_Y = -0.6;
const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05, ...o });
const R = (cx, cz, hx, hz) => ({ x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz });

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Arbre mort : tronc + branches fusionnés en UNE géométrie (1 draw call par arbre / instance).
function deadTreeGeometry(seed) {
  const r = rng(seed), parts = [], up = new THREE.Vector3(0, 1, 0);
  const add = (len, r0, r1, pos, dir) => {
    const g = new THREE.CylinderGeometry(r1, r0, len, 5, 1);
    g.translate(0, len / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
    g.applyMatrix4(new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1)));
    parts.push(g);
    return pos.clone().addScaledVector(dir.clone().normalize(), len);
  };
  const trunkTop = add(3.2 + r() * 1.5, 0.28, 0.12, new THREE.Vector3(), new THREE.Vector3((r() - .5) * .2, 1, (r() - .5) * .2));
  const n = 6 + ((r() * 4) | 0);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, t = 0.35 + r() * 0.65;
    const base = new THREE.Vector3(0, 1.2 + t * (trunkTop.y - 1.2), 0);
    const dir = new THREE.Vector3(Math.cos(a), 0.5 + r() * 0.9, Math.sin(a));
    const tip = add(1.0 + r() * 1.3, 0.09, 0.03, base, dir);
    if (r() > 0.4) add(0.5 + r() * 0.6, 0.04, 0.015, tip, new THREE.Vector3(Math.cos(a + 1), 1, Math.sin(a + 1)));
  }
  return mergeGeometries(parts);
}

export class Exterior {
  constructor() {
    this.group = new THREE.Group(); this.group.name = 'exterior';
    this.colliders = []; this.crackle = null; this.lampLights = [];
    this._t = 0; this._nextBurst = 2; this._burstUntil = 0;
    this._buildGround(); this._buildStairs(); this._buildFacade(); this._buildFence(); this._buildTrees(); this._buildLamps();
    // limites invisibles (on ne sort pas du terrain)
    const B = 1.0;
    for (const c of [R(-30 - B, 8, B, 40), R(30 + B, 8, B, 40), R(0, 46 + B, 32, B), R(0, -30 - B, 32, B)])
      this.colliders.push({ ...c, level: null, enabled: true, tag: 'bounds' });
  }

  /** Hauteur du sol sous (x,z) : boue à -0,6 m, 3 marches jusqu'au seuil du hall à 0. */
  groundY(x, z) {
    if (Math.abs(x) < 3.5) {
      if (z <= 13.4) return z >= 12.0 ? 0 : 0;
      if (z <= 14.4) return -0.2;
      if (z <= 15.4) return -0.4;
    }
    return GROUND_Y;
  }

  _col(r, tag = 'solid') { this.colliders.push({ ...r, level: null, enabled: true, tag }); }

  _buildGround() {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), std({ map: getTexture('mud', 60, 60), color: 0x8a8070, roughness: 1 }));
    g.rotation.x = -Math.PI / 2; g.position.y = GROUND_Y; g.receiveShadow = false; this.group.add(g);
    const path = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 30), std({ map: getTexture('stone', 1, 8), color: 0x9a948a }));
    path.rotation.x = -Math.PI / 2; path.position.set(0, GROUND_Y + 0.01, 31); this.group.add(path);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(LAYOUT.width + 1.2, 0.58, LAYOUT.depth + 1.2), std({ map: getTexture('stone', 4, 6), color: 0x77716a }));
    plinth.position.y = -0.31; this.group.add(plinth);
  }

  _buildStairs() {
    const stone = std({ map: getTexture('stone', 2, 1), color: 0xa09a90 });
    const mk = (z0, z1, top) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(7, top - GROUND_Y, z1 - z0), stone);
      m.position.set(0, GROUND_Y + (top - GROUND_Y) / 2, (z0 + z1) / 2); this.group.add(m);
    };
    mk(12.4, 13.4, 0); mk(13.4, 14.4, -0.2); mk(14.4, 15.4, -0.4);
  }

  _buildFacade() {
    const h = LAYOUT.height, hd = LAYOUT.depth / 2;
    const stone = std({ map: getTexture('stone', 1, 2), color: 0xb8b2a6 });
    // portique : 4 colonnes + entablement
    const colGeo = new THREE.CylinderGeometry(0.5, 0.56, h + 0.8, 16);
    const im = new THREE.InstancedMesh(colGeo, stone, 4);
    const m = new THREE.Matrix4();
    [-6.4, -4.4, 4.4, 6.4].forEach((x, i) => {
      im.setMatrixAt(i, m.makeTranslation(x, (h + 0.8) / 2 - 0.2, hd + 1.9));
      this._col(R(x, hd + 1.9, 0.6, 0.6), 'column');
    });
    this.group.add(im);
    const ent = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.7, 2.8), stone); ent.position.set(0, h + 0.55, hd + 1.4); this.group.add(ent);
    // fronton triangulaire
    const tri = new THREE.Shape(); tri.moveTo(-7.6, 0); tri.lineTo(7.6, 0); tri.lineTo(0, 2.2); tri.closePath();
    const ped = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.6, bevelEnabled: false }), stone);
    ped.position.set(0, h + 0.9, hd + 0.9); this.group.add(ped);
    // enseigne
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.9),
      new THREE.MeshStandardMaterial({ map: makeLabel('MUSÉE VALDEMAR · 1923', { w: 1024, h: 180, bg: '#16130f', fg: '#b79a58', font: 'bold 84px serif' }), roughness: 0.6 }));
    sign.position.set(0, 4.5, hd + 0.42); this.group.add(sign);
    // fenêtres des étages (vitres sombres, légère lueur)
    const win = new THREE.MeshStandardMaterial({ color: 0x0a0d12, emissive: 0x2a2010, emissiveIntensity: 0.6, roughness: 0.2, metalness: 0.5 });
    for (let lv = 1; lv <= 3; lv++) for (const x of [-5.5, -2.5, 2.5, 5.5]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.0), win);
      w.position.set(x, lv * LAYOUT.pitch + 2.6, hd + 0.42); this.group.add(w);
    }
    // fenêtres du hall (de chaque côté de la porte)
    for (const x of [-5.5, 5.5]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.0), win); w.position.set(x, 2.6, hd + 0.42); this.group.add(w);
    }
  }

  _buildFence() {
    const half = 18, front = LAYOUT.exterior.gateZ, back = -20, gap = 1.9;
    const bar = new THREE.CylinderGeometry(0.025, 0.025, 2.1, 5); bar.translate(0, 1.05, 0);
    const spike = new THREE.ConeGeometry(0.05, 0.16, 5); spike.translate(0, 2.18, 0);
    const iron = std({ color: 0x111114, metalness: 0.9, roughness: 0.45 });
    const bars = [];
    const line = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(len / 0.3);
      for (let i = 0; i <= n; i++) { const t = i / n; bars.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]); }
      // 2 traverses
      const ang = Math.atan2(x1 - x0, z1 - z0);
      for (const y of [0.35, 1.7]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, len), iron);
        rail.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); rail.rotation.y = ang; this.group.add(rail);
      }
    };
    line(-half, front, -gap, front); line(gap, front, half, front);
    line(-half, front, -half, back); line(half, front, half, back); line(-half, back, half, back);
    const im = new THREE.InstancedMesh(bar, iron, bars.length), sp = new THREE.InstancedMesh(spike, iron, bars.length);
    const m = new THREE.Matrix4();
    bars.forEach(([x, z], i) => { m.makeTranslation(x, GROUND_Y, z); im.setMatrixAt(i, m); sp.setMatrixAt(i, m); });
    this.group.add(im, sp);
    // colliders de la grille
    this._col(R((-half - gap) / 2, front, (half - gap) / 2, 0.2), 'fence');
    this._col(R((half + gap) / 2, front, (half - gap) / 2, 0.2), 'fence');
    this._col(R(-half, (front + back) / 2, 0.2, (front - back) / 2), 'fence');
    this._col(R(half, (front + back) / 2, 0.2, (front - back) / 2), 'fence');
    this._col(R(0, back, half, 0.2), 'fence');
    // piliers de l'entrée + vantaux de portail entrouverts
    const pil = std({ map: getTexture('stone', 1, 2), color: 0x8f897f });
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.7, 3.2, 0.7), pil); p.position.set(s * (gap + 0.35), GROUND_Y + 1.6, front); this.group.add(p);
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), pil); c.position.set(s * (gap + 0.35), GROUND_Y + 3.4, front); this.group.add(c);
      this._col(R(s * (gap + 0.35), front, 0.4, 0.4), 'pillar');
      const leaf = new THREE.Group();
      const fr = new THREE.Mesh(new THREE.BoxGeometry(gap - 0.1, 2.0, 0.05), iron); fr.position.set(-s * (gap - 0.1) / 2, 1.0, 0); leaf.add(fr);
      leaf.position.set(s * gap, GROUND_Y, front); leaf.rotation.y = s * 1.2; this.group.add(leaf);
    }
  }

  _buildTrees() {
    const r = rng(42), mat = std({ color: 0x1b1612, roughness: 1 });
    const variants = [deadTreeGeometry(1), deadTreeGeometry(7), deadTreeGeometry(13)];
    const spots = [];
    while (spots.length < 24) {
      const x = (r() - 0.5) * 56, z = -18 + r() * 62;
      const nearPath = Math.abs(x) < 4.2 && z > 12;
      const inBuilding = Math.abs(x) < 10.5 && z > -14 && z < 17;
      const nearFence = Math.abs(Math.abs(x) - 18) < 0.8 || Math.abs(z - 24) < 0.8 || Math.abs(z + 20) < 0.8;
      if (nearPath || inBuilding || nearFence) continue;
      spots.push([x, z, r(), r()]);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    variants.forEach((geo, vi) => {
      const mine = spots.filter((_, i) => i % 3 === vi);
      const im = new THREE.InstancedMesh(geo, mat, mine.length);
      mine.forEach(([x, z, a, b], i) => {
        const s = 0.85 + b * 0.7;
        m.compose(new THREE.Vector3(x, GROUND_Y, z), q.setFromEuler(e.set(0, a * 6.28, 0)), new THREE.Vector3(s, s, s));
        im.setMatrixAt(i, m); this._col(R(x, z, 0.35, 0.35), 'tree');
      });
      this.group.add(im);
    });
  }

  _buildLamps() {
    const iron = std({ color: 0x15151a, metalness: 0.85, roughness: 0.5 });
    const spots = [[-2.8, 19, 'crackle'], [2.8, 27, 'steady'], [-2.8, 35, 'dead'], [2.8, 43, 'dead']];
    for (const [x, z, kind] of spots) {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 4, 8), iron); pole.position.y = 2;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 0.05), iron); arm.position.set(-Math.sign(x) * 0.3, 4, 0);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8),
        new THREE.MeshBasicMaterial({ color: kind === 'dead' ? 0x1a1a1a : 0xffe2a0 }));
      bulb.position.set(-Math.sign(x) * 0.6, 3.85, 0);
      g.add(pole, arm, bulb); g.position.set(x, GROUND_Y, z); this.group.add(g);
      this._col(R(x, z, 0.15, 0.15), 'lamp');
      if (kind !== 'dead') {
        const l = new THREE.PointLight(0xffd9a0, kind === 'crackle' ? 22 : 14, 15, 1.6);
        l.position.set(x - Math.sign(x) * 0.6, GROUND_Y + 3.7, z); this.group.add(l);
        this.lampLights.push({ light: l, bulb, base: l.intensity });
        if (kind === 'crackle') this.crackle = this.lampLights[this.lampLights.length - 1];
      }
    }
  }

  /** 0 = nuit, 1 = aube : les lampadaires s'éteignent peu à peu. */
  setDawn(f) { this.dawn = f; }

  update(t, dt) {
    const dim = 1 - (this.dawn ?? 0);
    for (const L of this.lampLights) {
      let k = 1;
      if (L === this.crackle) {                       // le lampadaire qui grésille : rafales de scintillement
        if (t > this._nextBurst) { this._burstUntil = t + 0.4 + Math.random() * 0.9; this._nextBurst = this._burstUntil + 1.5 + Math.random() * 5; }
        if (t < this._burstUntil) k = Math.random() > 0.45 ? Math.random() * 0.2 : 1.1;
      }
      L.light.intensity = L.base * k * dim;
      L.bulb.material.color.setHex(k < 0.3 ? 0x403828 : 0xffe2a0);
    }
  }
}
