// Textures générées par code (canvas 512 px max) : zéro fichier image, donc rien à compresser (≤ 2K respecté).
import * as THREE from 'three';

const cache = new Map();

function rng(seed) {                       // petit générateur déterministe
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function speckle(g, S, r, n, colors, minR = 0.5, maxR = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[(r() * colors.length) | 0];
    const rad = minR + r() * (maxR - minR);
    g.fillRect(r() * S, r() * S, rad, rad);
  }
}

const PAINTERS = {
  stone(g, S, r) {
    g.fillStyle = '#8a857d'; g.fillRect(0, 0, S, S);
    speckle(g, S, r, 5000, ['#7a756d', '#9a958c', '#6c675f', '#a39e95'], 1, 3);
    g.strokeStyle = 'rgba(30,28,25,.55)'; g.lineWidth = 2;
    for (let y = 0; y <= S; y += S / 4) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
    for (let row = 0; row < 4; row++)
      for (let x = (row % 2) * S / 4; x <= S; x += S / 2) {
        g.beginPath(); g.moveTo(x, row * S / 4); g.lineTo(x, (row + 1) * S / 4); g.stroke();
      }
  },
  sand(g, S, r) {
    g.fillStyle = '#c9a96a'; g.fillRect(0, 0, S, S);
    speckle(g, S, r, 9000, ['#b8975a', '#d8bb80', '#a9874b', '#e2c88f'], 1, 2.5);
    g.strokeStyle = 'rgba(120,90,40,.25)';
    for (let i = 0; i < 40; i++) {
      g.beginPath(); const y = r() * S; g.moveTo(0, y);
      g.bezierCurveTo(S * .3, y + r() * 10 - 5, S * .6, y + r() * 10 - 5, S, y + r() * 10 - 5); g.stroke();
    }
  },
  marble(g, S, r) {
    g.fillStyle = '#e4e2dc'; g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(120,125,135,.35)'; g.lineWidth = 1.2;
    for (let i = 0; i < 18; i++) {
      g.beginPath(); let x = r() * S, y = 0; g.moveTo(x, y);
      while (y < S) { x += (r() - 0.5) * 40; y += 20 + r() * 25; g.lineTo(x, y); }
      g.stroke();
    }
    g.strokeStyle = 'rgba(60,60,60,.35)'; g.lineWidth = 3; g.strokeRect(0, 0, S, S);
  },
  carpet(g, S, r) {
    g.fillStyle = '#6b1d24'; g.fillRect(0, 0, S, S);
    speckle(g, S, r, 6000, ['#5a161d', '#7b2830'], 1, 2);
    g.strokeStyle = '#c9a24a'; g.lineWidth = 6; g.strokeRect(24, 24, S - 48, S - 48);
    g.lineWidth = 2; g.strokeRect(44, 44, S - 88, S - 88);
    g.fillStyle = '#c9a24a';
    for (let i = 0; i < 4; i++) {
      g.save(); g.translate(S / 2, S / 2); g.rotate(i * Math.PI / 2);
      g.beginPath(); g.moveTo(0, -S * .3); g.lineTo(S * .08, 0); g.lineTo(0, S * .3); g.lineTo(-S * .08, 0); g.closePath(); g.fill(); g.restore();
    }
  },
  mud(g, S, r) {
    g.fillStyle = '#2b2218'; g.fillRect(0, 0, S, S);
    speckle(g, S, r, 9000, ['#1f180f', '#3a2e20', '#16110a', '#4a3b29'], 1, 4);
    g.fillStyle = 'rgba(15,20,25,.5)';
    for (let i = 0; i < 14; i++) { g.beginPath(); g.ellipse(r() * S, r() * S, 10 + r() * 30, 5 + r() * 14, r() * 3, 0, 6.3); g.fill(); }
  },
  plaster(g, S, r) {
    g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, S, S);
    speckle(g, S, r, 7000, ['#aaa396', '#c8c1b4', '#9d968a'], 1, 3);
  },
  wallpaper(g, S, r) {
    g.fillStyle = '#5a1f28'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#6d2a34';
    for (let y = 0; y < S; y += 64) for (let x = 0; x < S; x += 64) {
      g.beginPath(); g.moveTo(x + 32, y + 8); g.lineTo(x + 52, y + 32); g.lineTo(x + 32, y + 56); g.lineTo(x + 12, y + 32); g.closePath(); g.fill();
    }
    speckle(g, S, r, 3000, ['#4c1920', '#712d38'], 1, 2);
  },
  hiero(g, S, r) {
    g.fillStyle = '#b59560'; g.fillRect(0, 0, S, S);
    speckle(g, S, r, 5000, ['#a68652', '#c4a672'], 1, 3);
    g.strokeStyle = '#3d2c14'; g.fillStyle = '#3d2c14'; g.lineWidth = 3;
    const cell = S / 8;
    for (let row = 0; row < 8; row++) for (let col = 0; col < 4; col++) {
      const x = col * cell * 2 + cell * .3, y = row * cell + cell * .15, k = (r() * 6) | 0;
      g.beginPath();
      if (k === 0) g.ellipse(x + 14, y + 20, 12, 18, 0, 0, 6.3);                       // œil / œuf
      else if (k === 1) { g.moveTo(x, y + 36); g.lineTo(x + 14, y + 4); g.lineTo(x + 28, y + 36); g.closePath(); }
      else if (k === 2) { g.moveTo(x, y + 18); g.bezierCurveTo(x + 10, y, x + 20, y + 36, x + 30, y + 18); }
      else if (k === 3) { g.rect(x + 6, y + 4, 8, 32); g.rect(x + 2, y + 12, 24, 6); }   // ankh stylisé
      else if (k === 4) { g.arc(x + 14, y + 14, 10, 0, 6.3); g.moveTo(x + 14, y + 24); g.lineTo(x + 14, y + 40); }
      else { g.moveTo(x, y + 8); g.lineTo(x + 28, y + 8); g.moveTo(x, y + 20); g.lineTo(x + 28, y + 20); g.moveTo(x, y + 32); g.lineTo(x + 28, y + 32); }
      g.stroke();
    }
  },
  wood(g, S, r) {
    g.fillStyle = '#4a3220'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#523724' : '#432c1b'; g.fillRect(0, i * S / 8, S, S / 8 - 2);
      g.strokeStyle = 'rgba(20,10,5,.35)';
      for (let k = 0; k < 6; k++) { g.beginPath(); const y = i * S / 8 + r() * S / 8; g.moveTo(0, y); g.lineTo(S, y + r() * 4 - 2); g.stroke(); }
    }
  },
  metal(g, S, r) {
    g.fillStyle = '#6a6e73'; g.fillRect(0, 0, S, S);
    speckle(g, S, r, 3000, ['#5d6166', '#777b80'], 1, 2);
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2;
    for (let x = 0; x <= S; x += S / 2) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke(); }
  }
};

export const TEXTURE_NAMES = Object.keys(PAINTERS);

/** Texture répétée (clone léger : l'image canvas est partagée). */
export function getTexture(name, rx = 1, ry = 1, size = 512) {
  const key = `${name}@${size}`;
  if (!cache.has(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d');
    (PAINTERS[name] ?? PAINTERS.plaster)(g, size, rng(name.length * 7919 + size));
    const base = new THREE.CanvasTexture(canvas);
    base.wrapS = base.wrapT = THREE.RepeatWrapping;
    base.colorSpace = THREE.SRGBColorSpace;
    base.anisotropy = 4;
    cache.set(key, base);
  }
  const t = cache.get(key).clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

/** Petite étiquette / panneau texte (enseigne de l'ascenseur, plaques…). */
export function makeLabel(text, { w = 512, h = 128, bg = '#1a1a1a', fg = '#ffd27a', font = 'bold 64px sans-serif' } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Tableau/cadre (étage européen) : paysage ou portrait peint de façon procédurale. */
export function makePainting(seed = 1, w = 256, h = 320) {
  const r = rng(seed * 977);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, h);
  const hue = (r() * 360) | 0;
  sky.addColorStop(0, `hsl(${hue},35%,28%)`); sky.addColorStop(1, `hsl(${(hue + 40) % 360},40%,12%)`);
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 3; i++) {
    g.fillStyle = `hsl(${(hue + 20 * i) % 360},30%,${14 + i * 6}%)`;
    g.beginPath(); g.moveTo(0, h * (0.6 + i * 0.1));
    for (let x = 0; x <= w; x += 32) g.lineTo(x, h * (0.55 + i * 0.1) + r() * 30);
    g.lineTo(w, h); g.lineTo(0, h); g.fill();
  }
  g.fillStyle = 'rgba(230,200,150,.85)'; g.beginPath(); g.ellipse(w * (.3 + r() * .4), h * .3, 22, 28, 0, 0, 6.3); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
