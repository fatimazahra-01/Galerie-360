// NOUVEAU : ambiance extérieure = ciel (shader), étoiles, lune, brouillard FogExp2, pluie (particules), éclairs,
// et le changement d'ambiance de la victoire (aube : ciel orange, brume dissipée).
import * as THREE from 'three';
import gsap from 'gsap';
import { emit } from './bus.js';

const NIGHT_FOG = { color: 0x0b1018, density: 0.017 };
const DAWN_FOG = { color: 0xd9a27c, density: 0.0035 };
const lerpColor = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

export class Weather {
  constructor(scene, camera, rig, renderer = null) {
    this.scene = scene; this.camera = camera; this.rig = rig; this.renderer = renderer;
    this.group = new THREE.Group(); this.group.name = 'weather';
    this.state = { dawn: 0, rain: 1, flash: 0 };
    this.mode = 'exterior';
    this._nextStrike = 4 + Math.random() * 6;

    this._buildSky(); this._buildStars(); this._buildRain(); this._buildLights();
    scene.add(this.group);
    this.apply();
  }

  _buildSky() {
    this.skyU = {
      uDawn: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 },
      uMoonDir: { value: new THREE.Vector3(-0.5, 0.55, -0.67).normalize() },
      uSunDir: { value: new THREE.Vector3(0.2, 0.06, -1).normalize() }
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vDir; uniform float uDawn, uFlash, uTime; uniform vec3 uMoonDir, uSunDir;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ float v = 0.0, a = 0.5; for(int i=0;i<4;i++){ v += a*noise(p); p *= 2.02; a *= 0.5; } return v; }
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 top = mix(vec3(0.008,0.014,0.04), vec3(0.22,0.33,0.58), uDawn);
          vec3 hor = mix(vec3(0.05,0.07,0.12), vec3(1.0,0.56,0.26), uDawn);
          vec3 col = mix(hor, top, pow(h, 0.5));
          vec2 uv = d.xz / (d.y + 0.28) * 1.3 + vec2(uTime * 0.012, 0.0);
          float c = smoothstep(0.42, 0.9, fbm(uv)) * smoothstep(0.0, 0.25, d.y);
          vec3 cloud = mix(vec3(0.035,0.045,0.07), vec3(0.95,0.58,0.42) * 0.85, uDawn) + uFlash * vec3(0.55,0.6,0.8);
          col = mix(col, cloud, c * 0.85);
          float m = smoothstep(0.9985, 0.9993, dot(d, normalize(uMoonDir)));
          col += vec3(0.85,0.9,1.0) * m * (1.0 - uDawn) * (1.0 - c);
          float s = smoothstep(0.995, 0.9985, dot(d, normalize(uSunDir)));
          col += vec3(1.0,0.82,0.5) * s * uDawn * 2.0;
          col += uFlash * vec3(0.3,0.36,0.5) * (1.0 - h * 0.5);
          gl_FragColor = vec4(col, 1.0);
        }`
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), mat);
    this.sky.frustumCulled = false; this.sky.renderOrder = -10;
    this.group.add(this.sky);
  }

  _buildStars() {
    const n = 1400, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random(), v = Math.random() * 0.95 + 0.05, a = u * Math.PI * 2, r = 380;
      pos[i * 3] = Math.cos(a) * Math.sqrt(1 - v * v) * r; pos[i * 3 + 1] = v * r; pos[i * 3 + 2] = Math.sin(a) * Math.sqrt(1 - v * v) * r;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.8, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false; this.group.add(this.stars);
  }

  _buildRain() {
    const N = 3500, pos = new Float32Array(N * 6), tail = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * 40, y = Math.random() * 30, z = (Math.random() - 0.5) * 40;
      pos.set([x, y, z, x, y, z], i * 6); tail[i * 2] = 0; tail[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aTail', new THREE.BufferAttribute(tail, 1));
    this.rainU = { uTime: { value: 0 }, uAlpha: { value: 1 }, uCam: { value: new THREE.Vector3() } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.rainU, transparent: true, depthWrite: false, fog: false,
      vertexShader: `attribute float aTail; uniform float uTime; uniform vec3 uCam;
        void main(){
          vec3 p = position;
          p.y = mod(p.y - uTime * 20.0, 30.0);
          p.xz = mod(p.xz - uCam.xz + 20.0, 40.0) - 20.0 + uCam.xz;
          p.y += uCam.y - 6.0 + aTail * 0.8; p.x += aTail * 0.18;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: 'uniform float uAlpha; void main(){ gl_FragColor = vec4(0.66, 0.74, 0.88, 0.32 * uAlpha); }'
    });
    this.rain = new THREE.LineSegments(g, m); this.rain.frustumCulled = false; this.group.add(this.rain);
  }

  _buildLights() {
    this.moon = new THREE.DirectionalLight(0x6f86c8, 0.55); this.moon.position.set(-30, 40, -20);   // lune bleutée
    this.flash = new THREE.DirectionalLight(0xaabbff, 0); this.flash.position.set(10, 40, 10);
    this.group.add(this.moon, this.flash);
  }

  // ------------------------------------------------------------ réglages
  /** Applique l'état courant (fog, ambiance, lune) — appelé à chaque changement d'aube. */
  apply() {
    const d = this.state.dawn;
    if (this.mode !== 'exterior') return;
    const fogColor = lerpColor(NIGHT_FOG.color, DAWN_FOG.color, d);
    if (!(this.scene.fog instanceof THREE.FogExp2)) this.scene.fog = new THREE.FogExp2(fogColor, NIGHT_FOG.density);
    this.scene.fog.color.copy(fogColor);
    this.scene.fog.density = THREE.MathUtils.lerp(NIGHT_FOG.density, DAWN_FOG.density, d);
    this.scene.background = fogColor;
    this.moon.color.copy(lerpColor(0x6f86c8, 0xffb070, d));
    this.moon.intensity = THREE.MathUtils.lerp(0.55, 1.5, d);
    this.moon.position.set(THREE.MathUtils.lerp(-30, 30, d), THREE.MathUtils.lerp(40, 14, d), THREE.MathUtils.lerp(-20, -40, d));
    this.rig.set({
      ambientColor: lerpColor(0x28324e, 0xb08a78, d), ambientIntensity: THREE.MathUtils.lerp(0.35, 0.7, d),
      skyColor: lerpColor(0x3d4a78, 0xffb98a, d), groundColor: lerpColor(0x15110d, 0x4a3a2c, d), hemiIntensity: THREE.MathUtils.lerp(0.28, 0.7, d)
    });
    this.skyU.uDawn.value = d;
    this.stars.material.opacity = 0.8 * (1 - d);
    if (this.renderer) this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.0, 1.25, d);
  }

  /** 'exterior' : tout est visible ; 'interior' : on coupe ciel, pluie, lune et éclairs (économie de rendu). */
  setMode(mode) {
    this.mode = mode;
    const ext = mode === 'exterior';
    this.group.visible = ext;
    if (ext) this.apply();
  }

  strike() {
    const f = this.flash;
    const tl = gsap.timeline();
    tl.to(f, { intensity: 3.2, duration: 0.04 }).to(f, { intensity: 0.4, duration: 0.07 })
      .to(f, { intensity: 2.4, duration: 0.04 }).to(f, { intensity: 0, duration: 0.55, ease: 'power2.out' });
    emit('weather:thunder', { delay: 400 + Math.random() * 1800 });   // pour que C joue le tonnerre en retard sur l'éclair
  }

  /** Victoire : l'aube se lève, la pluie s'arrête, la brume se dissipe. */
  dawn(duration = 9) {
    return new Promise((res) => {
      gsap.to(this.state, { dawn: 1, rain: 0, duration, ease: 'power1.inOut', onUpdate: () => this.apply(), onComplete: res });
    });
  }

  reset() { gsap.killTweensOf(this.state); this.state.dawn = 0; this.state.rain = 1; this.apply(); }

  update(t, dt) {
    if (this.mode !== 'exterior') return;
    this.sky.position.copy(this.camera.position); this.stars.position.copy(this.camera.position);
    this.skyU.uTime.value = t;
    this.rainU.uTime.value = t; this.rainU.uCam.value.copy(this.camera.position);
    this.rainU.uAlpha.value = this.state.rain;
    this.rain.visible = this.state.rain > 0.01;
    this.skyU.uFlash.value = this.flash.intensity / 3.2;
    if (this.state.dawn < 0.2 && t > this._nextStrike) { this.strike(); this._nextStrike = t + 6 + Math.random() * 12; }
  }
}
