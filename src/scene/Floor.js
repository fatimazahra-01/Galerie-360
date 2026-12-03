// NOUVEAU (remplace Room.js) : composant Floor configurable = « une salle réutilisable ».
// new Floor({ id:'floor1', theme:'egypt', ... }, level, { top })  →  floor.group à ajouter à la scène.
// La salle de la v2 (Room.js) devient l'étage 1 : mêmes idées (sol, murs, colonnes, spots), mais pilotées par un thème.
import * as THREE from 'three';
import gsap from 'gsap';
import { LAYOUT, TRIGGERS } from './Layout.js';
import { getTexture, makePainting } from './Textures.js';
import { MAX_SHADOW_LIGHTS } from './Lights.js';
import { emit } from './bus.js';

export const THEMES = {
  hall:   { wallTex: 'plaster',   wallColor: 0x7a6a60, floorTex: 'marble', floorColor: 0x77716b, ambient: 0x4a4040, ambientI: 0.40,
            fog: { color: 0x0e0b0b, density: 0.030 }, light: 0xffcf9a, veil: 0x9b6bff },
  egypt:  { wallTex: 'hiero',     wallColor: 0xe0c38e, floorTex: 'sand',   floorColor: 0xd8b97f, ambient: 0x5a4630, ambientI: 0.45,
            fog: { color: 0x2a1f12, density: 0.030 }, light: 0xffa655, veil: 0xffb347 },
  greece: { wallTex: 'marble',    wallColor: 0xe4e8f0, floorTex: 'marble', floorColor: 0xc9cdd8, ambient: 0x4a5878, ambientI: 0.45,
            fog: { color: 0x182030, density: 0.024 }, light: 0xbcd2ff, veil: 0x5aa8ff },
  europe: { wallTex: 'wallpaper', wallColor: 0xffffff, floorTex: 'wood',   floorColor: 0xcaa47c, ambient: 0x4a3036, ambientI: 0.42,
            fog: { color: 0x1b0c10, density: 0.030 }, light: 0xffc58a, veil: 0xff4d5e }
};

const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05, ...o });
const rect = (cx, cz, hx, hz) => ({ x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz });

// ---------------------------------------------------------------- Barrière (voile d'énergie)
export class Barrier {
  constructor(floor, color) {
    this.floor = floor;
    const v = LAYOUT.vestibule, e = LAYOUT.esc;
    this.group = new THREE.Group();
    const len = v.z1 - v.z0, cz = (v.z0 + v.z1) / 2;
    this.uniforms = { uTime: { value: 0 }, uOpacity: { value: 1 }, uColor: { value: new THREE.Color(color) } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uTime, uOpacity; uniform vec3 uColor; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
        void main(){
          float wave = sin(vUv.y * 38.0 + uTime * 2.2) * 0.5 + 0.5;
          float n = h(floor(vec2(vUv.x * 24.0, vUv.y * 40.0 + uTime * 6.0)));
          float edge = smoothstep(0.0, 0.1, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
          float a = (0.16 + 0.22 * wave + 0.28 * n) * edge * uOpacity;
          gl_FragColor = vec4(uColor * (1.1 + n), a);
        }`
    });
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(len, 4.4), mat);
    veil.rotation.y = Math.PI / 2;
    veil.position.set(e.x1, 2.2, cz);
    veil.renderOrder = 5;
    this.group.add(veil);
    const postMat = std({ color: 0x222228, metalness: 0.8, roughness: 0.35, emissive: color, emissiveIntensity: 0.6 });
    for (const z of [v.z0 + 0.1, v.z1 - 0.1]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 4.4, 10), postMat);
      p.position.set(e.x1, 2.2, z); this.group.add(p);
    }
    this.light = new THREE.PointLight(color, 6, 7, 2);   // petite lueur (désactivée quand l'étage n'est pas actif)
    this.light.position.set(e.x1 + 0.3, 2, cz);
    this.group.add(this.light);
    // collision : rectangle épais pour qu'on ne le traverse jamais
    this.collider = { ...{ x0: e.x1 - 0.3, x1: e.x1 + 0.2, z0: v.z0, z1: v.z1 }, level: floor.level, enabled: true, tag: 'barrier' };
    this.rect = this.collider;
    floor.colliders.push(this.collider);
    this.locked = true;
  }
  update(t) { this.uniforms.uTime.value = t; }
  unlock(instant = false) {
    if (!this.locked) return;
    this.locked = false; this.collider.enabled = false;
    const done = () => { this.group.visible = false; };
    if (instant) { this.uniforms.uOpacity.value = 0; done(); return; }
    gsap.to(this.uniforms.uOpacity, { value: 0, duration: 1.6, ease: 'power2.out', onComplete: done });
    gsap.to(this.light, { intensity: 0, duration: 1.2 });
  }
  lock() {
    this.locked = true; this.collider.enabled = true; this.group.visible = true;
    this.uniforms.uOpacity.value = 1; this.light.intensity = 6;
  }
}

// ---------------------------------------------------------------- Floor
export class Floor {
  constructor(cfg, level = 0, { top = false } = {}) {
    this.cfg = cfg; this.id = cfg.id; this.level = level; this.top = top;
    this.themeName = cfg.theme in THEMES ? cfg.theme : 'hall';
    this.theme = { ...THEMES[this.themeName], ...(cfg.themeOverride ?? {}) };
    this.width = cfg.size?.width ?? LAYOUT.width;
    this.depth = cfg.size?.depth ?? LAYOUT.depth;
    this.height = cfg.size?.height ?? LAYOUT.height;
    this.group = new THREE.Group();
    this.group.name = `floor-${this.id}`;
    this.group.position.y = level * LAYOUT.pitch;
    this.colliders = []; this.spots = []; this.flickers = []; this.interactables = []; this.occluders = [];
    this.lamps = [];                       // lumières d'ambiance (torches, lustres) coupées quand l'étage est inactif
    this.active = false;
    this.barrier = null;
    this.ghostZones = cfg.ghostZones ?? this._defaultGhostZones();
    this.anchors = {
      entry: [0, 0, -9.5], guardian: [0.8, 0, -9.5], relic: [0, 0, 5], mirror: [7.7, 1.6, 1.5], ...(cfg.anchors ?? {})
    };
    this._build();
  }

  // ---- positions utiles pour B / C : coordonnées MONDE d'une ancre de l'étage
  anchor(name) {
    const a = this.anchors[name] ?? [0, 0, 0];
    return new THREE.Vector3(a[0], a[1] + this.group.position.y, a[2]);
  }
  get baseY() { return this.group.position.y; }
  get eyeY() { return this.group.position.y + LAYOUT.eye; }

  addSpot(spot) { this.group.add(spot, spot.target); this.spots.push(spot); spot.visible = this.active; }
  addFlicker(light, base, amp = 0.35, speed = 9) {
    this.group.add(light); this.flickers.push({ light, base, amp, speed, seed: Math.random() * 100 });
    light.visible = this.active;
  }
  addInteractable(mesh, info) { mesh.userData.interact = info; this.interactables.push(mesh); }
  addCollider(r, tag = 'solid') { const c = { ...r, level: this.level, enabled: true, tag }; this.colliders.push(c); return c; }

  /** Socle d'un artefact (coordonnées LOCALES à l'étage). Renvoie { topY } comme l'ancien Room.addPedestal. */
  addPedestal(x, y, z, height = 1, size = 0.9) {
    if (!this._pedMat) this._pedMat = std({ map: getTexture('marble', 1, 1), color: 0x9a948c, roughness: 0.55 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(size, height, size), this._pedMat);
    m.position.set(x, y + height / 2, z); m.castShadow = true; m.receiveShadow = true;
    this.group.add(m);
    this.addCollider(rect(x, z, size / 2, size / 2), 'pedestal');
    return { mesh: m, topY: height };   // hauteur du socle (comme l ancien Room)
  }

  /** Vitrine en verre (MeshPhysicalMaterial + transmission) posée sur le socle. y = hauteur du dessus du socle. */
  addVitrine(x, y, z, width, height) {
    if (!this._glassMat) this._glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.04, metalness: 0, transmission: 0.96, thickness: 0.06, ior: 1.15, transparent: true, opacity: 1
    });
    const g = new THREE.Mesh(new THREE.BoxGeometry(width, height, width), this._glassMat);
    g.position.set(x, y + height / 2, z); g.renderOrder = 2;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.04, width + 0.06), std({ color: 0x2a2622, metalness: 0.7, roughness: 0.3 }));
    cap.position.set(x, y + height + 0.02, z);
    this.group.add(g, cap);
    this.addCollider(rect(x, z, width / 2 + 0.03, width / 2 + 0.03), 'vitrine');
    return g;
  }

  // ------------------------------------------------------------ construction
  _mat(texName, color, rx, ry, extra = {}) {
    return std({ map: getTexture(texName, rx, ry), color, ...extra });
  }

  _build() {
    const T = this.theme, w = this.width, d = this.depth, h = this.height, hw = w / 2, hd = d / 2;
    const e = LAYOUT.esc;

    // --- dalle de sol (trou pour l'escalator qui arrive d'en bas)
    const shape = new THREE.Shape();
    shape.moveTo(-hw, -hd); shape.lineTo(hw, -hd); shape.lineTo(hw, hd); shape.lineTo(-hw, hd); shape.closePath();
    if (this.level > 0) {
      const hole = new THREE.Path();       // y de la forme = -z du monde
      hole.moveTo(e.x0, -e.zTop); hole.lineTo(e.x1, -e.zTop); hole.lineTo(e.x1, -e.zHoleEnd); hole.lineTo(e.x0, -e.zHoleEnd); hole.closePath();
      shape.holes.push(hole);
    }
    const slabGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false });
    slabGeo.rotateX(-Math.PI / 2); slabGeo.translate(0, -0.4, 0);
    const floorMat = this._mat(T.floorTex, T.floorColor, 0.25, 0.25);
    const sideMat = std({ color: 0x1a1816 });
    const slab = new THREE.Mesh(slabGeo, [floorMat, sideMat]);
    slab.receiveShadow = true; slab.name = 'slab';
    this.group.add(slab); this.occluders.push(slab);

    // --- toit (dernier étage uniquement ; sinon le plafond = dessous de la dalle de l'étage du dessus)
    if (this.top) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.4, d + 0.8), this._mat('stone', 0x555050, 4, 6));
      roof.position.y = h + 0.2; this.group.add(roof);
    }

    // --- murs (épaisseur 0,4 à l'extérieur du rectangle jouable) + colliders
    const wallDefs = [
      { name: 'W', x: -hw - 0.2, z: 0, sx: 0.4, sz: d + 0.8 },
      { name: 'E', x: hw + 0.2, z: 0, sx: 0.4, sz: d + 0.8 },
      { name: 'N', x: 0, z: -hd - 0.2, sx: w, sz: 0.4 }
    ];
    if (this.level === 0) {
      const gap = 1.3, segW = hw - gap;      // porte d'entrée : ouverture de 2,6 m au centre du mur sud
      wallDefs.push({ name: 'S1', x: -(gap + segW / 2), z: hd + 0.2, sx: segW, sz: 0.4 },
                    { name: 'S2', x: gap + segW / 2, z: hd + 0.2, sx: segW, sz: 0.4 });
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(gap * 2, h - 3.2, 0.4), this._mat(T.wallTex, T.wallColor, 1, 1));
      lintel.position.set(0, 3.2 + (h - 3.2) / 2, hd + 0.2); this.group.add(lintel);
    } else wallDefs.push({ name: 'S', x: 0, z: hd + 0.2, sx: w, sz: 0.4 });

    for (const wd of wallDefs) {
      const longSide = Math.max(wd.sx, wd.sz);
      const m = new THREE.Mesh(new THREE.BoxGeometry(wd.sx, h, wd.sz), this._mat(T.wallTex, T.wallColor, longSide / 4, h / 4));
      m.position.set(wd.x, h / 2, wd.z); m.receiveShadow = true; m.name = `wall-${wd.name}`;
      this.group.add(m); this.occluders.push(m);
      this.addCollider(rect(wd.x, wd.z, wd.sx / 2, wd.sz / 2), 'wall');
    }

    // --- zone interdite de l'escalator (trou / corps de l'escalator) : le joueur n'y entre qu'en étant « porté »
    this.addCollider({ x0: e.x0, x1: e.x1, z0: e.zTop, z1: this.top ? e.zHoleEnd : e.bodyEnd }, 'escalator');
    // …et le palier (vestibule) est fermé côté sud par ce même rectangle ; barrière côté est :
    if (this.level > 0 && !(this.cfg.locked === false)) this.barrier = new Barrier(this, T.veil), this.group.add(this.barrier.group);

    // --- garde-corps autour du trou (rail lumineux) pour que ça ait l'air voulu
    if (this.level > 0) {
      const rail = std({ color: 0x2b2b30, metalness: 0.9, roughness: 0.3 });
      const rz = (e.zTop + e.zHoleEnd) / 2, rl = e.zHoleEnd - e.zTop;
      const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, rl), rail); r1.position.set(e.x1 + 0.05, 1.0, rz);
      const r2 = new THREE.Mesh(new THREE.BoxGeometry(e.x1 - e.x0, 0.08, 0.08), rail); r2.position.set((e.x0 + e.x1) / 2, 1.0, e.zHoleEnd);
      this.group.add(r1, r2);
    }

    // --- décor propre au thème
    (this['_decor_' + this.themeName] ?? this._decor_hall).call(this);
    this.group.traverse((o) => { if (o.isMesh && o.material && !o.material.isShaderMaterial) { o.castShadow = o.castShadow || false; } });
    this.setActive(false);
  }

  // ---- helpers de décor
  _columns(points, { radius = 0.42, mat, capMat, flutes = 14, base = true } = {}) {
    const h = this.height;
    const shaft = new THREE.CylinderGeometry(radius * 0.92, radius, h - 0.7, flutes);
    const cap = new THREE.BoxGeometry(radius * 2.7, 0.35, radius * 2.7);
    const foot = new THREE.BoxGeometry(radius * 2.5, 0.3, radius * 2.5);
    const i1 = new THREE.InstancedMesh(shaft, mat, points.length);
    const i2 = new THREE.InstancedMesh(cap, capMat ?? mat, points.length);
    const i3 = new THREE.InstancedMesh(foot, capMat ?? mat, points.length);
    const m = new THREE.Matrix4();
    points.forEach(([x, z], i) => {
      i1.setMatrixAt(i, m.makeTranslation(x, h / 2, z));
      i2.setMatrixAt(i, m.makeTranslation(x, h - 0.17, z));
      i3.setMatrixAt(i, m.makeTranslation(x, 0.15, z));
      this.addCollider(rect(x, z, radius + 0.08, radius + 0.08), 'column');
    });
    for (const im of [i1, i2, i3]) { im.castShadow = false; im.receiveShadow = true; this.group.add(im); }
    return [i1, i2, i3];
  }

  _torch(x, y, z, withLight) {
    const g = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.5, 6), std({ color: 0x3a2a18 }));
    const fire = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffa040 }));
    fire.position.y = 0.33; fire.scale.y = 1.5;
    g.add(stick, fire); g.position.set(x, y, z); this.group.add(g);
    if (withLight) {
      const l = new THREE.PointLight(this.theme.light, 9, 8, 1.8);
      l.position.set(x + Math.sign(-x) * 0.3, y + 0.5, z);
      this.addFlicker(l, 9, 0.45, 11);
    }
    return g;
  }

  // ---- thèmes
  _decor_hall() {
    // le contenu propre au hall (autel, porte enchaînée) est construit par Hall.js ; ici : colonnes + lustre mort
    const mat = this._mat('marble', 0x8a847c, 1, 3);
    this._columns([[-4.5, 8], [4.5, 8], [4.5, -9], [-1, -9.5]].filter(([x, z]) => !(x < -2 && z < 4)), { mat });
    const l = new THREE.PointLight(this.theme.light, 14, 14, 1.6); l.position.set(0, this.height - 0.8, 0);
    this.addFlicker(l, 14, 0.25, 6);
  }

  _decor_egypt() {
    const mat = this._mat('sand', 0xd8b97f, 1, 3);
    const pts = []; for (const x of [3.4, 6.6]) for (const z of [-8, -2, 4, 10]) pts.push([x, z]);
    this._columns(pts, { mat, flutes: 8, radius: 0.5 });
    [-9, -3, 3, 9].forEach((z, i) => this._torch(7.7, 2.3, z, i % 2 === 0));
    [4, 9].forEach((z) => this._torch(-7.7, 2.3, z, false));
    // obélisques décoratifs
    const ob = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.4, 3.4, 4), std({ color: 0x2a2620, roughness: 0.4 }));
    for (const [x, z] of [[-5.5, 9.5], [5, -10]]) { const o = ob.clone(); o.position.set(x, 1.7, z); o.rotation.y = Math.PI / 4; this.group.add(o); this.addCollider(rect(x, z, 0.45, 0.45)); }
    this.anchors.entry = [0, 0, -9.5];
  }

  _decor_greece() {
    const mat = this._mat('marble', 0xeeeeee, 1, 3);
    const pts = []; for (const x of [3.4, 6.6]) for (const z of [-8, -2, 4, 10]) pts.push([x, z]);
    this._columns(pts, { mat, flutes: 20, radius: 0.4 });
    // amphores : un seul InstancedMesh (LatheGeometry)
    const prof = [[0.0, 0], [0.16, 0.02], [0.26, 0.2], [0.3, 0.5], [0.22, 0.8], [0.12, 0.95], [0.14, 1.05], [0.2, 1.12]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    const am = new THREE.InstancedMesh(new THREE.LatheGeometry(prof, 14), std({ color: 0xb4572a, roughness: 0.6 }), 8);
    const m = new THREE.Matrix4();
    [[-7.4, 6], [-7.4, 9.5], [7.4, -10.5], [7.4, 10.5], [-1.2, -11.2], [1.2, -11.2], [-7.4, 11]].forEach(([x, z], i) => {
      am.setMatrixAt(i, m.makeTranslation(x, 0, z)); this.addCollider(rect(x, z, 0.35, 0.35), 'prop');
    });
    am.count = 7; this.group.add(am);
    // piédestal d'Hercule (le modèle est apporté par B) : socle bas
    const ped = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 1.6), this._mat('marble', 0xcccccc, 1, 1));
    ped.position.set(this.anchors.guardian[0], 0.25, this.anchors.guardian[2]); this.group.add(ped);
    this.addCollider(rect(this.anchors.guardian[0], this.anchors.guardian[2], 0.85, 0.85), 'prop');
    const l = new THREE.PointLight(0x9fb9ff, 10, 12, 1.8); l.position.set(0, this.height - 1, 0);
    this.addFlicker(l, 10, 0.15, 4);
  }

  _decor_europe() {
    // tapis
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 20), this._mat('carpet', 0xffffff, 1, 8));
    carpet.rotation.x = -Math.PI / 2; carpet.position.set(1.2, 0.012, 0); carpet.receiveShadow = true; this.group.add(carpet);
    // tableaux (cadre + toile procédurale) : mur est et mur nord
    const frameMat = std({ color: 0xb08a3c, metalness: 0.6, roughness: 0.35 });
    const place = (x, y, z, ry, i) => {
      const g = new THREE.Group();
      const f = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.8, 0.1), frameMat);
      const c = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.55), new THREE.MeshStandardMaterial({ map: makePainting(i + 1), roughness: 0.9 }));
      c.position.z = 0.056; g.add(f, c); g.position.set(x, y, z); g.rotation.y = ry; this.group.add(g);
    };
    [-9, -5, -1, 4, 8].forEach((z, i) => place(7.93, 2.4, z, -Math.PI / 2, i));
    [-4, 0, 4].forEach((x, i) => place(x, 2.5, -11.93, 0, i + 5));
    // statues : socle + silhouette en primitives
    const stone = std({ color: 0xd8d4cc, roughness: 0.5 });
    for (const [x, z] of [[-7, 11], [7, 11], [7, -11]]) {
      const s = new THREE.Group();
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), stone); p.position.y = 0.45;
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.9, 4, 10), stone); body.position.y = 1.7;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), stone); head.position.y = 2.55;
      s.add(p, body, head); s.position.set(x, 0, z); this.group.add(s); this.addCollider(rect(x, z, 0.55, 0.55), 'prop');
    }
    // lustres (ampoules émissives + une seule lumière vacillante)
    for (const z of [-5, 5]) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.04, 6, 20), frameMat); ring.rotation.x = Math.PI / 2;
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.0, 4), frameMat); chain.position.y = 0.5;
      g.add(ring, chain);
      for (let i = 0; i < 6; i++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }));
        const a = (i / 6) * Math.PI * 2; b.position.set(Math.cos(a) * 0.6, 0.07, Math.sin(a) * 0.6); g.add(b);
      }
      g.position.set(1.2, this.height - 1.0, z); this.group.add(g);
      const l = new THREE.PointLight(this.theme.light, 12, 11, 1.7); l.position.set(1.2, this.height - 1.3, z);
      this.addFlicker(l, 12, 0.5, 7);
    }
    // miroir (mur est) : plan sombre brillant, repère pour un fantôme (ghost:spawn type "mirror")
    const mirror = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.2),
      std({ color: 0x0b0f14, metalness: 1, roughness: 0.04, emissive: 0x0a1018, emissiveIntensity: 0.5 }));
    mirror.position.set(7.92, 1.7, 1.5); mirror.rotation.y = -Math.PI / 2; this.group.add(mirror);
    this.mirror = mirror;
  }

  // ------------------------------------------------------------ fantômes : zones de déclenchement
  _defaultGhostZones() {
    const id = this.id;
    return [
      { id: `${id}-end`,    type: 'silhouette', rect: { x0: 2, x1: 4.5, z0: 5, z1: 8 },     at: [3, 0, -11], cooldown: 40 },
      { id: `${id}-glass`,  type: 'hand',       rect: { x0: -1.5, x1: 1.5, z0: -2, z1: 1 }, at: [0, 1.1, -0.5], cooldown: 40 },
      { id: `${id}-mirror`, type: 'mirror',     rect: { x0: 4.5, x1: 7, z0: 0, z1: 3.5 },   at: [7.7, 1.6, 1.5], cooldown: 40 },
      { id: `${id}-cross`,  type: 'cross',      rect: { x0: -1.5, x1: 1.5, z0: 8, z1: 11 }, at: [-7, 0, 6], to: [7, 0, 6], cooldown: 50 }
    ];
  }

  /** Appelé par World à chaque frame pour l'étage actif. Renvoie rien, émet `ghost:spawn`. */
  checkGhostZones(x, z, now) {
    for (const zn of this.ghostZones) {
      if (zn._done && now - zn._last < (zn.cooldown ?? 40) * 1000) continue;
      if (x >= zn.rect.x0 && x <= zn.rect.x1 && z >= zn.rect.z0 && z <= zn.rect.z1) {
        zn._done = true; zn._last = now;
        const y0 = this.baseY;
        emit('ghost:spawn', {
          type: zn.type, floor: this.id, zone: zn.id,
          position: [zn.at[0], zn.at[1] + y0, zn.at[2]],
          to: zn.to ? [zn.to[0], zn.to[1] + y0, zn.to[2]] : null
        });
      }
    }
  }

  // ------------------------------------------------------------ état
  setVisible(v) { this.group.visible = v; }

  /** Active (lumières + ombres) ou désactive l'étage. Seul l'étage où se trouve le joueur est « actif ». */
  setActive(a) {
    this.active = a;
    let shadows = 0;
    for (const s of this.spots) {
      s.visible = a;
      const want = a && s.userData.wantsShadow && shadows < MAX_SHADOW_LIGHTS;
      if (want) shadows++;
      if (s.castShadow !== want) { s.castShadow = want; }
    }
    for (const f of this.flickers) f.light.visible = a;
    if (this.barrier) this.barrier.light.visible = a && this.barrier.locked;
  }

  setLocked(locked, instant = false) {
    if (!this.barrier) return;
    if (locked) this.barrier.lock(); else this.barrier.unlock(instant);
  }
  get locked() { return !!this.barrier && this.barrier.locked; }

  update(t) {
    if (!this.group.visible) return;
    if (this.barrier) this.barrier.update(t);
    if (!this.active) return;
    for (const f of this.flickers) {
      const n = Math.sin(t * f.speed + f.seed) * 0.5 + Math.sin(t * f.speed * 2.7 + f.seed * 3) * 0.5;
      const dip = Math.sin(t * 0.7 + f.seed) > 0.97 ? 0.15 : 1;       // micro-coupure occasionnelle
      f.light.intensity = f.base * (1 + n * f.amp) * dip;
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.map?.dispose(); m.dispose(); });
    });
  }
}

export { TRIGGERS };