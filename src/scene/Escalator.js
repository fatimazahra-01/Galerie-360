// NOUVEAU : escalator mécanique à deux voies entre deux étages. Les marches défilent (InstancedMesh) et
// le joueur est PORTÉ par une animation GSAP (position tweenée le long de la rampe) : pas de physique, donc pas de bug.
import * as THREE from 'three';
import gsap from 'gsap';
import { LAYOUT, TRIGGERS, inRect } from './Layout.js';
import { emit } from './bus.js';

const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.6, ...o });

export class Escalator {
  /** lower / upper : les deux Floor consécutifs (lower.level + 1 === upper.level). */
  constructor(lower, upper) {
    this.lower = lower; this.upper = upper;
    const e = LAYOUT.esc, P = LAYOUT.pitch;
    this.e = e; this.P = P;
    this.len = Math.hypot(e.zBase - e.zTop, P);               // longueur de la rampe
    this.angle = Math.atan2(P, e.zBase - e.zTop);              // pente
    this.riding = false;
    this.group = new THREE.Group(); this.group.name = `escalator-${lower.id}-${upper.id}`;
    lower.group.add(this.group);                                // repère = celui de l'étage du bas
    this.N = Math.round(this.len / 0.4);                        // une marche tous les 40 cm
    this.stepLen = this.len / this.N;
    const stepGeo = new THREE.BoxGeometry(e.laneW - 0.1, 0.06, this.stepLen * 0.92);
    this.steps = new THREE.InstancedMesh(stepGeo, std({ color: 0x8c8f96 }), this.N * 2);
    this.steps.frustumCulled = false;
    this.group.add(this.steps);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(1, 1, 1); this._p = new THREE.Vector3();
    // flancs, mains courantes et socle sous la rampe
    const side = std({ color: 0x2a2b30 }), rail = std({ color: 0x15151a, roughness: 0.8 });
    for (const x of [e.x0 + 0.05, (e.upX + e.downX) / 2, e.x1 - 0.05]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, this.len), side);
      this._place(b, x, this.len / 2, -0.12); this.group.add(b);
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, this.len), rail);
      this._place(h, x, this.len / 2, 0.95); this.group.add(h);
    }
    const under = new THREE.Mesh(new THREE.BoxGeometry(e.x1 - e.x0, 0.12, this.len), std({ color: 0x18181b }));
    this._place(under, (e.x0 + e.x1) / 2, this.len / 2, -0.25); this.group.add(under);
    // rubans lumineux aux arrivées (guide)
    for (const [x, z, y] of [[e.upX, e.zBase + 0.1, 0.02], [e.downX, e.zTop - 0.1, P + 0.02]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(e.laneW, 0.2), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.55 }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); (y > 1 ? upper.group : this.group).add(m);
      if (y > 1) m.position.y = 0.02;
    }
    this.light = new THREE.PointLight(0xffd9a0, 5, 7, 2); this.light.position.set((e.upX + e.downX) / 2, 1.6, 0);
    lower.addFlicker(this.light, 5, 0.18, 5);
    this._lit = false;
    this.update(0, 0);
  }

  /** Position monde-étage d'un point à la distance s le long de la rampe (0 = bas, len = haut), décalé de `off` au-dessus. */
  pointAt(s, x, off = 0) {
    const f = s / this.len;
    return new THREE.Vector3(x, f * this.P + off, this.e.zBase - f * (this.e.zBase - this.e.zTop));
  }

  _place(mesh, x, s, off) {          // place un mesh sur la rampe, orienté dans la pente
    const p = this.pointAt(s, x, 0);
    const n = new THREE.Vector3(0, Math.cos(this.angle), Math.sin(this.angle));   // normale de la rampe
    mesh.position.copy(p).addScaledVector(n, off);
    mesh.rotation.x = this.angle;
  }

  update(t, dt) {
    const e = this.e;
    const shift = ((t * e.speed) % this.stepLen);
    const n = new THREE.Vector3(0, Math.cos(this.angle), Math.sin(this.angle));
    const qq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), this.angle);
    for (let lane = 0; lane < 2; lane++) {
      const x = lane === 0 ? e.upX : e.downX, dir = lane === 0 ? 1 : -1;
      for (let i = 0; i < this.N; i++) {
        let s = i * this.stepLen + dir * shift;
        s = ((s % this.len) + this.len) % this.len;
        this._p.copy(this.pointAt(s + this.stepLen / 2, x, 0)).addScaledVector(n, 0.02);
        this._m.compose(this._p, qq, this._s);
        this.steps.setMatrixAt(lane * this.N + i, this._m);
      }
    }
    this.steps.instanceMatrix.needsUpdate = true;
  }

  /** Teste si le joueur (x,z sur l'étage `level`) déclenche une montée ou une descente. */
  checkPlayer(x, z, level, nav) {
    if (this.riding || nav.carried) return;
    if (level === this.lower.level && inRect(x, z, TRIGGERS.up)) this.ride('up', nav);
    else if (level === this.upper.level && inRect(x, z, TRIGGERS.down)) this.ride('down', nav);
  }

  ride(dir, nav) {
    if (this.riding) return Promise.resolve();
    this.riding = true; nav.carried = true;
    const e = this.e, up = dir === 'up', x = up ? e.upX : e.downX;
    const base = this.lower.baseY;
    const from = up ? 0 : this.len, to = up ? this.len : 0;
    const dur = this.len / e.speed;
    const prox = { s: from };
    emit('escalator:start', { dir, from: (up ? this.lower : this.upper).id, to: (up ? this.upper : this.lower).id });
    // on se place d'abord sur la voie (court glissement), puis la rampe porte le joueur
    const start = this.pointAt(from, x); const startWorld = new THREE.Vector3(start.x, start.y + base, start.z);
    const tl = gsap.timeline({ onComplete: () => {
            // on dépose le joueur juste après l'arrivée (hors de la zone de déclenchement, sur le palier / devant la base)
      const out = up ? new THREE.Vector3(x, base + this.P, e.zTop - 0.9) : new THREE.Vector3(x, base, e.zBase + 0.9);
      nav.teleport(out.x, out.y, out.z);
      nav.carried = false; this.riding = false;
      emit('escalator:end', { dir, floor: (up ? this.upper : this.lower).id });
    } });
    tl.add(() => nav.glideTo(startWorld.x, startWorld.y, startWorld.z, 0.5), 0)
      .to(prox, { s: to, duration: dur, ease: 'none', onUpdate: () => {
        const p = this.pointAt(prox.s, x);
        nav.teleport(p.x, p.y + base, p.z, { keepLevel: true });
      } }, 0.5);
    return tl.then();
  }
}
