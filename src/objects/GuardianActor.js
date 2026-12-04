import * as THREE from 'three';
import gsap from 'gsap';
import { AnimationPlayer } from './AnimationPlayer.js';
import { normalizeModel } from './normalizeModel.js';
import { createSpot } from '../scene/Lights.js';
import { glowTexture } from './glow.js';
import { distanceXZ } from './Effects.js';

const RED = 0xff2a1a, GREEN = 0x37ff7a;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Statue provisoire (si le .glb du gardien est absent) : le jeu reste testable
export function placeholderStatue() {
  const mat = new THREE.MeshStandardMaterial({ color: 0x8d877c, roughness: 0.8 });
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.9, 4, 10), mat);
  body.position.y = 0.75;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), mat);
  head.position.y = 1.5;
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.12, 0.8), mat);
  base.position.y = 0.06;
  g.add(body, head, base);
  return g;
}

export class GuardianActor {
  constructor({ name, floor, cfg, gltf }) {
    this.name = name;
    this.floor = floor;
    this.cfg = cfg;
    this.state = cfg.sleep ? 'sleep' : 'idle'; // sleep → waking → idle
    this.solved = false;
    this.engaged = false;
    this.dist = 99;
    this.blinkT = 3 + Math.random() * 3;
    this.seed = Math.random() * 10;
    this.haloBoost = 1;
    this.hasEyes = Boolean(cfg.eyes);
    this.eyeOn = this.hasEyes && !cfg.sleep;

    const model = gltf?.scene ?? placeholderStatue();
    normalizeModel(model, cfg.size ?? 1.6, 0); // origine au centre-bas, taille réelle en mètres
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        if (o.isSkinnedMesh) o.frustumCulled = false;
      }
    });
    if (cfg.tiltX) model.rotation.x += cfg.tiltX;
    if (cfg.tiltZ) model.rotation.z += cfg.tiltZ;
    this.model = model;
    this.player = gltf?.animations?.length
      ? new AnimationPlayer(model, gltf.animations, cfg.animations)
      : null;
    this.player?.play('idle');

    // ailes éventuelles (nœuds dont le nom correspond à cfg.wings)
    this.wings = [];
    if (cfg.wings) {
      model.traverse((o) => {
        if (cfg.wings.test(o.name) && !(o.parent && cfg.wings.test(o.parent.name))) {
          this.wings.push(o);
        }
      });
    }

    // root (position / orientation sur l'étage) > pivot (tourne vers le joueur) > model
    this.root = new THREE.Group();
    this.root.name = `guardian-${name}`;
    this.pivot = new THREE.Group();
    this.root.add(this.pivot);
    this.pivot.add(model);
    this.root.updateMatrixWorld(true);
    this.box = new THREE.Box3().setFromObject(this.root); // root encore à l'identité : repère du modèle
    this.dim = this.box.getSize(new THREE.Vector3());

    if (this.hasEyes) {
      this._buildEyes(cfg.eyes);
    }
  }

  // ------------------------------------------------------------ yeux lumineux (gargouille uniquement)
  _eyePos(e, s) {
    const phi = this.cfg.frontYaw ?? 0; // direction de la face du modèle (0 = +Z)
    const f = new THREE.Vector3(Math.sin(phi), 0, Math.cos(phi));
    const r = new THREE.Vector3(Math.cos(phi), 0, -Math.sin(phi));
    const c = this.box.getCenter(new THREE.Vector3());
    const ext = Math.abs(f.x) * this.dim.x / 2 + Math.abs(f.z) * this.dim.z / 2;
    const width = Math.abs(r.x) * this.dim.x + Math.abs(r.z) * this.dim.z;
    c.y = this.box.min.y + (e.y ?? 0.75) * this.dim.y;
    return c.addScaledVector(f, ext - (e.inset ?? 0.1) * ext * 2).addScaledVector(r, s * (e.spread ?? 0.08) * width);
  }

  _buildEyes(e) {
    this.eyeGroup = new THREE.Group();
    this.eyeMat = new THREE.MeshBasicMaterial({ color: RED, fog: false });
    this.eyeMeshes = [];
    this.halos = [];
    this.eyeR = e.r ?? 0.035;
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(this.eyeR, 12, 10), this.eyeMat);
      const h = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTexture(),
          color: RED,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
          opacity: 0.8
        })
      );
      h.scale.setScalar(this.eyeR * 7);
      this.eyeMeshes.push(m);
      this.halos.push(h);
      this.eyeGroup.add(m, h);
    }
    this.pivot.add(this.eyeGroup);
    this.placeEyes(e);
    this.eyeGroup.visible = this.eyeOn;
  }

  /** Repositionne les yeux (réglage en direct : guardians.get('gargoyle').placeEyes({ y: 0.8, inset: 0.1 })) */
  placeEyes(e = {}) {
    if (!this.hasEyes) return;
    this.cfg.eyes = { ...(this.cfg.eyes ?? {}), ...e };
    [-1, 1].forEach((s, i) => {
      const p = this._eyePos(this.cfg.eyes, s);
      this.eyeMeshes[i].position.copy(p);
      this.halos[i].position.copy(p);
    });
  }

  setEyeColor(hex) {
    if (!this.hasEyes) return;
    this.eyeMat.color.setHex(hex);
    this.halos.forEach((h) => h.material.color.setHex(hex));
  }

  eyesVisible(v) {
    if (!this.hasEyes) return;
    this.eyeOn = v;
    this.eyeGroup.visible = v;
  }

  // ------------------------------------------------------------ placement sur l'étage
  attach() {
    const a = this.floor.anchors.guardian; // [x, y, z] local à l'étage (floors.json)
    this.baseYaw = this.cfg.facing ?? -Math.PI / 2; // regarde vers l'ouest : escalator / barrière
    this.root.position.set(a[0], a[1] + (this.cfg.y ?? 0), a[2]);
    this.root.rotation.y = this.baseYaw - (this.cfg.frontYaw ?? 0);
    this.floor.group.add(this.root);
    this.root.updateWorldMatrix(true, true);

    const wb = new THREE.Box3().setFromObject(this.root);
    this.worldCenter = wb.getCenter(new THREE.Vector3());
    if (this.cfg.collider !== false) {
      const m = 0.15;
      this.collider = this.floor.addCollider(
        { x0: wb.min.x - m, x1: wb.max.x + m, z0: wb.min.z - m, z1: wb.max.z + m },
        'guardian'
      );
    }

    createSpot(
      this.floor,
      {
        x: a[0],
        y: (a[1] ?? 0) + (this.cfg.y ?? 0) + (this.cfg.size ?? 1.6) * 0.5,
        z: a[2]
      },
      false,
      { color: this.cfg.light ?? 0xffd9a0, intensity: 70 }
    );

    if (this.state === 'sleep') this.pivot.rotation.y = Math.PI; // dos tourné : il « dort »
  }

  // ------------------------------------------------------------ boucle
  update(dt, camPos, t) {
    this.player?.update(dt);
    if (!this.worldCenter) return;
    const c = this.worldCenter;
    this.dist = distanceXZ(c, camPos);
    if (this.state === 'sleep' || this.state === 'waking') return;

    // la statue tourne vers le joueur (angle limité)
    let target = 0;
    if (this.dist < (this.cfg.lookRange ?? 7) && Math.abs(camPos.y - this.floor.eyeY) < 3) {
      const toCam = Math.atan2(camPos.x - c.x, camPos.z - c.z);
      const max = THREE.MathUtils.degToRad(this.cfg.maxYaw ?? 40);
      target = THREE.MathUtils.clamp(wrap(toCam - this.baseYaw), -max, max);
    }
    this.pivot.rotation.y = THREE.MathUtils.damp(this.pivot.rotation.y, target, 3, dt);

    if (this.hasEyes) {
      const k = 1 + Math.sin(t * 3 + this.seed) * 0.12;
      this.halos.forEach((h) => h.scale.setScalar(this.eyeR * 7 * k * this.haloBoost));
      this.blinkT -= dt;
      if (this.blinkT <= 0 && this.eyeOn) {
        this.blinkT = 4 + Math.random() * 5;
        gsap.to(this.eyeMeshes.map((m) => m.scale), { y: 0.08, duration: 0.07, yoyo: true, repeat: 1 });
      }
    }
  }

  // ------------------------------------------------------------ réactions
  alert() {
    if (!this.hasEyes) return;
    this.eyesVisible(true);
    this.setEyeColor(RED);
    gsap.fromTo(this, { haloBoost: 2 }, { haloBoost: 1, duration: 0.8 });
  }

  wake() {
    // gargouille : se retourne, ouvre les ailes
    if (this.state !== 'sleep') return;
    this.state = 'waking';
    this.eyesVisible(true);
    this.setEyeColor(RED);
    this.player?.playOnce('wake', 'idle');
    gsap.timeline({ onComplete: () => { this.state = 'idle'; } })
      .to(this.pivot.rotation, { y: 0, duration: 1.4, ease: 'back.out(1.4)' }, 0)
      .add(() => this.flap(3), 0.2)
      .to(this.pivot.position, { x: '+=0.03', duration: 0.05, yoyo: true, repeat: 9 }, 0);
  }

  flap(n = 4) {
    if (!this.wings.length) {
      gsap.fromTo(
        this.pivot.scale,
        { x: 1, y: 1, z: 1 },
        { x: 1.04, y: 1.04, z: 1.04, duration: 0.2, yoyo: true, repeat: 1 }
      );
      return;
    }
    this.wings.forEach((w, i) =>
      gsap.to(w.rotation, {
        z: w.rotation.z + (i % 2 ? 1 : -1) * 0.5,
        duration: 0.18,
        yoyo: true,
        repeat: n * 2 - 1,
        ease: 'sine.inOut'
      })
    );
  }

  success() {
    // bonne réponse : yeux verts (si présents), révérence, s'écarte
    if (this.solved) return;
    this.solved = true;
    this.engaged = false;
    if (this.state === 'sleep' || this.state === 'waking') {
      this.state = 'idle';
      this.pivot.rotation.y = 0;
    }
    if (this.hasEyes) {
      this.eyesVisible(true);
      this.setEyeColor(GREEN);
      gsap.fromTo(this, { haloBoost: 2.2 }, { haloBoost: 1, duration: 1.2 });
    }
    gsap.to(this.pivot.rotation, { x: 0.18, duration: 0.5, yoyo: true, repeat: 1, ease: 'power2.inOut' });
    this.flap(3);
    this.player?.playOnce('success', 'idle');

    const mv = this.cfg.moveAside;
    if (mv) {
      if (this.collider) this.collider.enabled = false;
      gsap.to(this.root.position, {
        x: `+=${mv[0]}`,
        y: `+=${mv[1]}`,
        z: `+=${mv[2]}`,
        duration: 2.2,
        ease: 'power2.inOut',
        delay: 0.8,
        onComplete: () => {
          this.worldCenter.add(new THREE.Vector3(mv[0], mv[1], mv[2]));
          if (this.collider) {
            this.collider.x0 += mv[0];
            this.collider.x1 += mv[0];
            this.collider.z0 += mv[2];
            this.collider.z1 += mv[2];
            this.collider.enabled = true;
          }
        }
      });
    }
  }

  fail(final = false) {
    // mauvaise réponse : yeux rouges (si présents), grondement
    if (this.solved) return;
    if (this.hasEyes) {
      this.eyesVisible(true);
      this.setEyeColor(RED);
      gsap.fromTo(this, { haloBoost: 3 }, { haloBoost: 1, duration: 0.9 });
    }
    gsap.to(this.pivot.position, { x: '+=0.04', duration: 0.04, yoyo: true, repeat: 11 });
    if (final) this.engaged = false;
  }

  release() {
    this.eyesVisible(false);
  }

  // victoire : la malédiction est brisée
  dispose() {
    const targets = [
      this,
      this.pivot.rotation,
      this.pivot.position,
      this.pivot.scale,
      this.root.position,
      ...(this.eyeMeshes?.map((m) => m.scale) ?? []),
      ...this.wings.map((w) => w.rotation)
    ];
    gsap.killTweensOf(targets);
    this.player?.dispose();
    this.root.removeFromParent();
    this.root.traverse((o) => {
      o.geometry?.dispose();
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      ms.forEach((m) => {
        if (!m.isSpriteMaterial) m.map?.dispose();
        m.dispose();
      });
    });
  }
}