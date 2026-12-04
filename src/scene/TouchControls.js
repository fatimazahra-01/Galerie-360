// NOUVEAU : contrôles mobiles. Joystick virtuel à gauche (déplacement), glisser à droite (regarder), bouton d'action.
// Créé seulement sur écran tactile : sur PC il n'existe pas.
import { emit } from './bus.js';

export const isTouchDevice = () =>
  typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches;

export class TouchControls {
  constructor(nav, { onUse = () => emit('player:use') } = {}) {
    this.nav = nav; this.onUse = onUse;
    this.root = document.createElement('div');
    this.root.style.cssText = 'position:fixed;inset:0;z-index:20;pointer-events:none;touch-action:none;user-select:none;-webkit-user-select:none';
    this.zoneL = this._zone('left:0;bottom:0;width:45%;height:55%');
    this.zoneR = this._zone('right:0;top:0;width:55%;height:100%');
    this.base = this._disc(120, 'rgba(255,255,255,.10)', 'rgba(255,255,255,.28)'); this.knob = this._disc(56, 'rgba(255,255,255,.35)', 'rgba(255,255,255,.55)');
    this.base.style.cssText += ';left:24px;bottom:24px'; this.knob.style.cssText += ';left:56px;bottom:56px';
    this.btn = this._disc(76, 'rgba(255,214,140,.25)', 'rgba(255,214,140,.7)'); this.btn.textContent = 'E';
    this.btn.style.cssText += ';right:22px;bottom:34px;color:#ffe3a8;font:700 24px system-ui;display:flex;align-items:center;justify-content:center;pointer-events:auto';
    this.root.append(this.zoneL, this.zoneR, this.base, this.knob, this.btn);
    document.body.appendChild(this.root);
    this._bind();
  }
  _zone(css) { const d = document.createElement('div'); d.style.cssText = `position:absolute;pointer-events:auto;touch-action:none;${css}`; return d; }
  _disc(s, bg, bd) { const d = document.createElement('div'); d.style.cssText = `position:absolute;width:${s}px;height:${s}px;border-radius:50%;background:${bg};border:2px solid ${bd};pointer-events:none`; return d; }

  _bind() {
    const R = 52;                                       // rayon max du joystick (px)
    let idL = null, cx = 0, cy = 0, idR = null, lx = 0, ly = 0;
    const setKnob = (dx, dy) => { this.knob.style.transform = `translate(${dx}px,${-dy}px)`; };
    this.zoneL.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0]; idL = t.identifier; cx = t.clientX; cy = t.clientY; e.preventDefault();
    }, { passive: false });
    this.zoneL.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) if (t.identifier === idL) {
        let dx = t.clientX - cx, dy = t.clientY - cy; const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        this.nav.input.x = dx / R; this.nav.input.y = -dy / R; setKnob(dx, -dy);
      }
      e.preventDefault();
    }, { passive: false });
    const endL = (e) => { for (const t of e.changedTouches) if (t.identifier === idL) { idL = null; this.nav.input.x = 0; this.nav.input.y = 0; setKnob(0, 0); } };
    this.zoneL.addEventListener('touchend', endL); this.zoneL.addEventListener('touchcancel', endL);
    this.zoneR.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; idR = t.identifier; lx = t.clientX; ly = t.clientY; }, { passive: true });
    this.zoneR.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) if (t.identifier === idR) { this.nav.look((t.clientX - lx) * 1.2, (t.clientY - ly) * 1.2); lx = t.clientX; ly = t.clientY; }
      e.preventDefault();
    }, { passive: false });
    this.zoneR.addEventListener('touchend', () => { idR = null; });
    this.btn.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.onUse(); }, { passive: false });
  }
  setVisible(v) { this.root.style.display = v ? 'block' : 'none'; }
  dispose() { this.root.remove(); }
}
