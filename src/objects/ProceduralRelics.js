import * as THREE from 'three';

// Reliques construites en code : solution de secours si le .glb est absent
// (le jeu reste jouable) ; elles peuvent aussi rester définitives.
const goldMat = () => new THREE.MeshStandardMaterial({
  color: 0xd4a84a,
  metalness: 1,
  roughness: 0.22,
  emissive: 0x3a2a08,
  emissiveIntensity: 0.6
});

function ankh() {
  const g = new THREE.Group(), m = goldMat();
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 12, 32), m);
  loop.position.y = 0.78;
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 0.1), m);
  bar.position.y = 0.25;
  const arms = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.1, 0.1), m);
  arms.position.y = 0.5;
  g.add(loop, bar, arms);
  return g;
}

function laurel() {
  const g = new THREE.Group(), m = goldMat();
  const R = 0.32, N = 26;
  const leafGeo = new THREE.SphereGeometry(0.07, 8, 6);
  leafGeo.scale(2.2, 0.35, 0.8);
  const leaves = new THREE.InstancedMesh(leafGeo, m, N * 2);
  const d = new THREE.Object3D();
  d.rotation.order = 'YXZ';
  let k = 0;
  for (const side of [-1, 1]) {
    for (let i = 0; i < N; i++) {
      const a = Math.PI / 2 + side * (0.35 + (i / (N - 1)) * 2.45); // deux branches ouvertes sur le devant
      d.position.set(Math.cos(a) * R, 0.03 * Math.sin(i * 1.7), Math.sin(a) * R);
      d.rotation.set(0, -a - Math.PI / 2, (i % 2 ? 1 : -1) * 0.35);
      d.updateMatrix();
      leaves.setMatrixAt(k++, d.matrix);
    }
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.012, 6, 40), m);
  ring.rotation.x = Math.PI / 2;
  g.add(leaves, ring);
  return g;
}

function crystalEye() {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 32, 24),
    new THREE.MeshPhysicalMaterial({
      color: 0x9fe8ff,
      roughness: 0.05,
      metalness: 0,
      transmission: 0.9,
      thickness: 0.4,
      ior: 1.5,
      emissive: 0x1a5a7a,
      emissiveIntensity: 0.5,
      transparent: true
    })
  );
  const iris = new THREE.Mesh(new THREE.CircleGeometry(0.14, 32), new THREE.MeshBasicMaterial({ color: 0x2fe0ff }));
  iris.position.z = 0.27;
  const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.06, 24), new THREE.MeshBasicMaterial({ color: 0x001018 }));
  pupil.position.z = 0.272;
  const stand = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 10, 28), goldMat());
  stand.rotation.x = Math.PI / 2;
  stand.position.y = -0.27;
  g.add(shell, iris, pupil, stand);
  g.position.y = 0.3;
  const wrap = new THREE.Group();
  wrap.add(g);
  return wrap;
}

const BUILDERS = { ankh, laurel, 'crystal-eye': crystalEye };

/** makeRelic('ankh' | 'laurel' | 'crystal-eye') → THREE.Group, ou null si le nom est inconnu. */
export function makeRelic(kind) {
  return BUILDERS[kind]?.() ?? null;
}