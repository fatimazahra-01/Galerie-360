import * as THREE from 'three';

let _body = null, _face = null;
const bodyGeo = () => (_body ??= new THREE.LatheGeometry(
  [[0, 0], [0.32, 0.02], [0.37, 0.25], [0.34, 0.6], [0.29, 0.95], [0.24, 1.25], [0.19, 1.45], [0.11, 1.58], [0, 1.62]]
    .map(([x, y]) => new THREE.Vector2(x, y)), 28
));

// Drap translucide : le bas ondule, les bords sont plus lumineux (effet fresnel)
function ghostMaterial(color, rim) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 }, uOpacity: { value: 1 },
      uColor: { value: new THREE.Color(color) }, uRim: { value: new THREE.Color(rim) }
    },
    vertexShader: `
      uniform float uTime; varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        vec3 p = position;
        float k = 1.0 - uv.y;
        float ang = atan(p.z, p.x);
        p.x += sin(uTime * 3.0 + p.y * 5.0 + ang * 3.0) * 0.045 * k;
        p.z += cos(uTime * 2.6 + p.y * 4.0 + ang * 2.0) * 0.045 * k;
        vY = uv.y; vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uOpacity; uniform vec3 uColor; uniform vec3 uRim;
      varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
        float a = (0.35 + 0.65 * f) * (0.35 + 0.65 * smoothstep(0.0, 0.35, vY)) * uOpacity;
        gl_FragColor = vec4(mix(uColor, uRim, f), a);
        #include <colorspace_fragment>
      }`
  });
}

const basic = (color, base = 1) => {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: base, depthWrite: false, fog: false });
  m.userData.base = base;
  return m;
};

// Visage criant pour le fantôme « dans le miroir »
function faceTexture() {
  if (_face) return _face;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 340;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 170, 10, 128, 170, 150);
  grad.addColorStop(0, 'rgba(235,245,255,0.95)');
  grad.addColorStop(0.7, 'rgba(190,210,230,0.7)');
  grad.addColorStop(1, 'rgba(190,210,230,0)');
  g.fillStyle = grad; g.beginPath(); g.ellipse(128, 170, 100, 150, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(5,8,12,0.95)';
  g.beginPath(); g.ellipse(88, 140, 24, 34, -0.15, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(168, 140, 24, 34, 0.15, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(128, 250, 20, 50, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(128, 170); g.lineTo(118, 205); g.lineTo(138, 205); g.fill();
  _face = new THREE.CanvasTexture(c);
  _face.colorSpace = THREE.SRGBColorSpace;
  return _face;
}

/**
 * createGhost('sheet' | 'cross' | 'silhouette' | 'hand' | 'mirror')
 * → { group, faceCamera, setOpacity(v), tick(t), dispose() }
 * `group` est libre d'être déplacé / mis à l'échelle ; l'échelle « esthétique » est sur un groupe interne.
 */
export function createGhost(kind = 'sheet') {
  const group = new THREE.Group();
  const inner = new THREE.Group();
  group.add(inner);
  const mats = [];

  const sheet = ({ color, rim, eyeColor, mouth, scale }) => {
    const bm = ghostMaterial(color, rim);
    mats.push(bm);
    inner.add(new THREE.Mesh(bodyGeo(), bm));
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.42, 4, 8), bm);
      arm.position.set(s * 0.34, 1.05, 0.14);
      arm.rotation.x = 1.2;
      inner.add(arm);
    }
    const eyeMat = basic(eyeColor, 0.95);
    mats.push(eyeMat);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), eyeMat);
      eye.scale.set(1, 1.7, 0.4);
      eye.position.set(s * 0.1, 1.38, 0.2);
      inner.add(eye);
    }
    if (mouth) {
      const mo = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), eyeMat);
      mo.scale.set(1, 1.9, 0.4);
      mo.position.set(0, 1.18, 0.24);
      inner.add(mo);
    }
    inner.scale.setScalar(scale);
  };

  if (kind === 'silhouette') {
    sheet({ color: 0x050608, rim: 0x4a6a9a, eyeColor: 0xff2a1a, mouth: false, scale: 1.25 });
  } else if (kind === 'hand') {
    const skin = basic(0xdfeaff, 0.8);
    mats.push(skin);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), skin);
    palm.scale.set(1, 1.1, 0.3);
    inner.add(palm);
    const xs = [-0.07, -0.035, 0, 0.035, 0.07], lens = [0.07, 0.1, 0.11, 0.1, 0.075];
    xs.forEach((x, i) => {
      const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, lens[i], 4, 6), skin);
      f.position.set(x * 1.1, 0.1 + lens[i] / 2, 0);
      f.rotation.z = -x * 3.2;
      inner.add(f);
    });
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.5, 4, 8), skin);
    arm.position.set(0, -0.35, -0.05);
    inner.add(arm);
    inner.scale.setScalar(1.8);
  } else if (kind === 'mirror') {
    const m = new THREE.MeshBasicMaterial({ map: faceTexture(), transparent: true, opacity: 0.9, depthWrite: false, fog: false });
    m.userData.base = 0.9;
    mats.push(m);
    inner.add(new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.2), m));
  } else {
    sheet({ color: 0xcfe8ff, rim: 0xffffff, eyeColor: 0x05070a, mouth: true, scale: 1 });
  }

  return {
    kind, group, faceCamera: true,
    setOpacity(v) {
      for (const m of mats) {
        if (m.uniforms) m.uniforms.uOpacity.value = v;
        else m.opacity = v * (m.userData.base ?? 1);
      }
    },
    tick(t) { for (const m of mats) if (m.uniforms) m.uniforms.uTime.value = t; },
    dispose() {
      group.traverse((o) => { if (o.geometry && o.geometry !== _body) o.geometry.dispose(); });
      mats.forEach((m) => m.dispose());
    }
  };
}