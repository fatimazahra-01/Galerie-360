import * as THREE from 'three';
import gsap from 'gsap';
import { on, emit } from '../scene/bus.js';

const _p = new THREE.Vector3(), _d = new THREE.Vector3();
const COOLDOWN = 25000; // ms entre deux jumpscares de fantômes (les gardiens, eux, sont « forcés »)

const LOOKS = {
  ghost:    { skin: '#dfeaff', glow: '#6aa8ff' },
  sphinx:   { skin: '#d9b46a', glow: '#ff9a2a' },
  athena:   { skin: '#e6e9f2', glow: '#5aa8ff' },
  gargoyle: { skin: '#7d7f86', glow: '#ff3030' }
};
const _tex = {};

function scareTexture(who) {
  if (_tex[who]) return _tex[who];
  const L = LOOKS[who] ?? LOOKS.ghost;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');

  const halo = g.createRadialGradient(256, 256, 40, 256, 256, 256);
  halo.addColorStop(0, L.glow + 'aa');
  halo.addColorStop(1, L.glow + '00');
  g.fillStyle = halo;
  g.fillRect(0, 0, 512, 512);

  const f = g.createRadialGradient(256, 230, 20, 256, 260, 200);
  f.addColorStop(0, L.skin);
  f.addColorStop(1, '#1a1a22');
  g.fillStyle = f;
  g.beginPath();
  g.ellipse(256, 270, 150, 200, 0, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = '#000';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(256 + s * 64, 220, 40, 56, s * 0.25, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = L.glow;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(256 + s * 64, 225, 11, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#050005';
  g.beginPath();
  g.ellipse(256, 360, 70, 90, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#e8e4d8';
  for (let i = -3; i <= 3; i++) {
    g.beginPath();
    g.moveTo(256 + i * 18, 290);
    g.lineTo(256 + i * 18 + 9, 330 + (i % 2 ? 8 : 0));
    g.lineTo(256 + i * 18 + 18, 290);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (_tex[who] = t);
}

export class JumpscareManager {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.shake = 0; // lu par Navigation via getShake (voir main.js)
    this.busy = false;
    this.suspended = false;
    this.lastAt = -1e9;
    this.st = { d: 5, o: 0 };

    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      transparent: true, depthTest: false, depthWrite: false, fog: false, opacity: 0
    }));
    this.sprite.renderOrder = 1000;
    this.sprite.visible = false;
    this.sprite.scale.set(1.8, 1.8, 1);
    scene.add(this.sprite);

    this.flash = document.createElement('div');
    Object.assign(this.flash.style, {
      position: 'fixed', inset: '0', pointerEvents: 'none', opacity: '0', zIndex: '70',
      background: 'radial-gradient(ellipse at center, rgba(255,0,0,0.15), rgba(160,0,0,0.75))'
    });
    document.body.appendChild(this.flash);

    this.offs = [
      on('jumpscare', (d) => this.play(d)),
      on('artifact:select', () => { this.suspended = true; }),
      on('artifact:close',  () => { this.suspended = false; })
    ];
  }

  /** play({ who: 'ghost'|'sphinx'|'athena'|'gargoyle', floor, sendToHall, force }) */
  play({ who = 'ghost', floor = null, sendToHall = false, force = false } = {}) {
    if (this.busy || this.suspended) return false;
    const now = performance.now();
    if (!force && who === 'ghost' && now - this.lastAt < COOLDOWN) return false;
    this.busy = true;
    this.lastAt = now;

    const mat = this.sprite.material;
    mat.map = scareTexture(who);
    mat.needsUpdate = true;
    this.sprite.visible = true;

    const st = this.st;
    st.d = 5; st.o = 0;
    mat.opacity = 0;
    const setO = () => { mat.opacity = st.o; };

    gsap.timeline({
      onComplete: () => {
        this.sprite.visible = false;
        this.busy = false;
        emit('jumpscare:end', { who, floor, sendToHall }); // main.js : renvoie au hall si sendToHall
      }
    })
      .to(st, { o: 1, duration: 0.08, onUpdate: setO }, 0)
      .to(st, { d: 0.65, duration: 0.5, ease: 'power3.in' }, 0) // le visage fonce sur la caméra
      .add(() => this._impact(), 0.5)
      .to({}, { duration: 0.4 })
      .to(st, { o: 0, duration: 0.25, onUpdate: setO });
    return true;
  }

  _impact() {
    this.shake = 0.09;
    gsap.to(this, { shake: 0, duration: 0.8, ease: 'power2.out' });
    gsap.fromTo(this.flash, { opacity: 0.7 }, { opacity: 0, duration: 0.6 });
    const f0 = this.camera.fov;
    gsap.to(this.camera, {
      fov: f0 + 14, duration: 0.08, yoyo: true, repeat: 1,
      onUpdate: () => this.camera.updateProjectionMatrix()
    });
  }

  /** À appeler à chaque frame : garde le visage devant la caméra. */
  update() {
    if (!this.busy) return;
    this.camera.getWorldPosition(_p);
    this.camera.getWorldDirection(_d);
    this.sprite.position.copy(_p).addScaledVector(_d, this.st.d);
  }

  dispose() {
    this.offs.forEach((f) => f());
    this.scene.remove(this.sprite);
    this.flash.remove();
  }
}