// Moteur d'énigmes (partie C) : dialogue avec le gardien, 3 essais, indice après 2 échecs, QCM de secours.
// Écoute  guardian:approach  →  émet  riddle:solved / riddle:failed  (GuardianManager anime le gardien).
import { on, emit } from '../scene/bus.js';
import { typewrite } from './typewriter.js';

const CSS = `
.rd-back{position:fixed;inset:0;z-index:80;display:none;align-items:flex-end;justify-content:center;padding:24px 16px 6vh;
  background:radial-gradient(ellipse at 50% 100%,rgba(0,0,0,.85),rgba(0,0,0,.35) 70%);}
.rd-back.show{display:flex}
.rd-card{width:min(680px,100%);padding:22px 26px 18px;border-radius:14px;color:#f1e6cf;
  background:rgba(16,12,10,.93);border:1px solid rgba(255,214,140,.4);box-shadow:0 10px 50px rgba(0,0,0,.7);font-family:'Cormorant Garamond',Georgia,serif}
.rd-card.shake{animation:rd-shake .4s}
@keyframes rd-shake{20%{transform:translateX(-8px)}40%{transform:translateX(8px)}60%{transform:translateX(-5px)}80%{transform:translateX(5px)}}
.rd-who{margin:0 0 6px;font:600 13px/1 Inter,system-ui,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#ffd27a}
.rd-q{margin:0 0 12px;font-size:clamp(20px,2.6vw,26px);line-height:1.35;min-height:2.7em}
.rd-tries{display:flex;gap:6px;margin-bottom:8px}
.rd-tries i{width:10px;height:10px;border-radius:50%;background:#ffd27a}
.rd-tries i.lost{background:#4a2a2a}
.rd-msg{margin:0 0 6px;min-height:1.4em;font-size:19px;color:#e9c987;font-style:italic}
.rd-hint{margin:0 0 8px;font:14px/1.3 Inter,system-ui,sans-serif;color:#9fd0ff}
.rd-choices{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}
.rd-choices button{padding:8px 14px;border-radius:999px;border:1px solid rgba(255,214,140,.5);background:transparent;color:#f1e6cf;font:500 15px Inter,system-ui,sans-serif;cursor:pointer}
.rd-choices button:hover,.rd-choices button:focus-visible{background:rgba(255,210,122,.18)}
.rd-form{display:flex;gap:8px}
.rd-form input{flex:1;padding:11px 14px;border-radius:8px;border:1px solid rgba(255,214,140,.5);background:#0c0907;color:#fff;font:17px Inter,system-ui,sans-serif}
.rd-form input:focus-visible{outline:2px solid #ffd27a}
.rd-form button,.rd-leave{padding:10px 18px;border:0;border-radius:8px;font:600 15px Inter,system-ui,sans-serif;cursor:pointer}
.rd-form button{background:#ffd27a;color:#1a1208}
.rd-leave{margin-top:10px;background:transparent;color:#bba98a;padding:4px 0;font-weight:500;text-decoration:underline}`;

// minuscules, sans accents, sans ponctuation, sans article de tête
export const norm = (s) => String(s ?? '')
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, ' ').replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b(le|la|les|l|un|une|des|du|de|d|mon|ton|son)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();

// vitesse (ms/lettre) pour que le texte finisse en même temps que la voix
const speedFor = (ms, text, fallback) => (ms > 0 ? Math.max(12, Math.min(90, (ms * 0.95) / Math.max(1, text.length))) : fallback);

export class RiddleEngine {
  constructor(gameState, riddles, audio) {
    this.gs = gameState; this.riddles = riddles; this.audio = audio;
    this.attempts = {};        // gardien -> échecs de l'énigme en cours
    this.variant = {};         // gardien -> indice de la variante (change après 3 échecs)
    this.open = false; this.ctx = null; this.typing = null;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this._build();
    // L'énigme ne s'ouvre PAS à l'arrivée : il faut s'approcher ET regarder le gardien pendant ~1,5 s.
    for (const g of Object.values(riddles)) {            // précharge les voix : on connaît leur durée au moment de jouer
      this.audio?.preload(g.audioOk); this.audio?.preload(g.audioKo);
      for (const r of [g, ...(g.spares ?? [])]) this.audio?.preload(r.audio);
    }
    this.armed = new Map(); this.look = new Map(); this.graceUntil = 0;
    on('floor:enter', () => { this.graceUntil = Date.now() + 3500; });   // le temps de voir le gardien
    setInterval(() => this._proximity(), 250);
  }

  _proximity() {
    const gm = window.guardians;
    if (!gm?.actors || this.open || Date.now() < this.graceUntil) return;
    if (this.gs.state === 'GAME_OVER' || this.gs.state === 'MENU') return;
    const cam = gm.camera;
    const dir = cam.position.clone(); cam.getWorldDirection(dir);          // direction du regard
    const camPos = cam.getWorldPosition(cam.position.clone());
    for (const a of gm.actors.values()) {
      const id = a.floor?.id;
      if (a.dist > 8.5) this.armed.set(a.name, true);
      if (this.gs.isSolved(id) || a.solved || this.armed.get(a.name) === false) continue;
      if (!a.floor.group.visible || Math.abs(camPos.y - a.floor.eyeY) > 3) { this.look.set(a.name, 0); continue; }
      const e = a.root.matrixWorld.elements;                                // position monde du gardien
      const dx = e[12] - camPos.x, dz = e[14] - camPos.z, len = Math.hypot(dx, dz) || 1;
      const facing = (dir.x * dx + dir.z * dz) / (len * (Math.hypot(dir.x, dir.z) || 1)); // 1 = en face
      const ok = a.dist < 5.5 && facing > 0.75;                             // proche et ~40° du centre
      const t = ok ? (this.look.get(a.name) ?? 0) + 1 : 0;
      this.look.set(a.name, t);
      if (t >= 6) {                                                          // 6 x 0,25 s = 1,5 s
        this.armed.set(a.name, false); this.look.set(a.name, 0);
        this.show({ guardian: a.name, floor: id });
        return;
      }
    }
  }

  _build() {
    this.el = document.createElement('div');
    this.el.className = 'rd-back';
    this.el.innerHTML = `
      <div class="rd-card" role="dialog" aria-modal="true" aria-labelledby="rd-who">
        <p class="rd-who" id="rd-who"></p>
        <p class="rd-q" aria-live="polite"></p>
        <div class="rd-tries" aria-label="Essais restants"><i></i><i></i><i></i></div>
        <p class="rd-msg" aria-live="assertive"></p>
        <p class="rd-hint" hidden></p>
        <div class="rd-choices" hidden></div>
        <form class="rd-form" autocomplete="off">
          <input type="text" aria-label="Ta réponse" placeholder="Ta réponse…" maxlength="60" />
          <button type="submit">Répondre</button>
        </form>
        <button type="button" class="rd-leave">S'éloigner</button>
      </div>`;
    document.body.appendChild(this.el);
    const $ = (s) => this.el.querySelector(s);
    this.card = $('.rd-card'); this.who = $('.rd-who'); this.q = $('.rd-q'); this.tries = [...this.el.querySelectorAll('.rd-tries i')];
    this.msg = $('.rd-msg'); this.hintEl = $('.rd-hint'); this.choicesEl = $('.rd-choices');
    this.input = $('.rd-input') ?? $('input');
    $('.rd-form').addEventListener('submit', (e) => { e.preventDefault(); this.submit(this.input.value); });
    $('.rd-leave').addEventListener('click', () => this.close());
    this.q.addEventListener('click', () => this.typing?.skip());
    // la saisie ne doit pas déplacer le joueur, couper le son (M) ni lancer le bruit de pas
    for (const t of ['keydown', 'keyup']) this.input.addEventListener(t, (e) => {
      e.stopPropagation();
      if (t === 'keydown' && e.key === 'Escape') this.close();
    });
  }

  current(key) {
    const base = this.riddles[key];
    if (!base) return null;
    const list = [base, ...(base.spares ?? [])];
    const r = list[(this.variant[key] ?? 0) % list.length];
    return { ...r, name: base.name ?? key, audioOk: base.audioOk, audioKo: base.audioKo };
  }

  show(d) {
    const key = d?.guardian, floor = d?.floor;
    if (this.open || !key || this.gs.isSolved(floor) || this.gs.state === 'GAME_OVER') return;
    const r = this.current(key);
    if (!r) { console.warn(`[riddles] aucune énigme pour « ${key} » dans riddles.json`); return; }
    this.open = true; this.ctx = { key, floor, r };
    console.info(`[riddles] énigme ouverte : ${key} (${floor})`);
    this.who.textContent = r.name;
    this.msg.textContent = ''; this.hintEl.hidden = true; this.choicesEl.hidden = true; this.choicesEl.innerHTML = '';
    this.input.value = ''; this.input.disabled = false;
    this._renderTries();
    if ((this.attempts[key] ?? 0) >= 2) this._revealHelp();
    this.el.classList.add('show');
    window.nav?.unlock();                                   // libère la souris et gèle la caméra
    document.exitPointerLock?.();
    const ms = this.audio?.voice(r.audio) ?? 0;
    this.typing = typewrite(this.q, r.question, speedFor(ms, r.question, 30));
    setTimeout(() => this.input.focus(), 50);
    emit('riddle:open', { guardian: key, floor });
  }

  _renderTries() {
    const lost = this.attempts[this.ctx.key] ?? 0;
    this.tries.forEach((t, i) => t.classList.toggle('lost', i < lost));
  }

  _revealHelp() {
    const { r } = this.ctx;
    this.hintEl.textContent = `Indice : ${r.hint}`; this.hintEl.hidden = false;
    if (r.choices?.length) {
      this.choicesEl.hidden = false; this.choicesEl.innerHTML = '';
      [...r.choices].sort(() => Math.random() - 0.5).forEach((c) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = c;
        b.addEventListener('click', () => this.submit(c));
        this.choicesEl.appendChild(b);
      });
    }
  }

  submit(text) {
    if (!this.open || this.input.disabled) return;
    const n = norm(text);
    if (!n) return;
    const { key, floor, r } = this.ctx;
    const ok = r.answers.some((a) => { const m = norm(a); return n === m || ` ${n} `.includes(` ${m} `); });
    this.typing?.skip();
    const att = this.attempts[key] ?? 0;

    if (ok) {
      this.input.disabled = true;
      const ms = this.audio?.voice(r.audioOk) ?? 0;
      this.typing = typewrite(this.msg, r.onSuccess, speedFor(ms, r.onSuccess, 26));
      this.attempts[key] = 0;
      emit('riddle:solved', { guardian: key, floor, attempts: att, firstTry: att === 0 });
      setTimeout(() => this.close(), 2400);
      return;
    }

    this.attempts[key] = att + 1;
    const remaining = 3 - this.attempts[key];
    this._renderTries();
    this.card.classList.remove('shake'); void this.card.offsetWidth; this.card.classList.add('shake');
    const msKo = this.audio?.voice(r.audioKo) ?? 0;
    this.typing = typewrite(this.msg, r.onFail, speedFor(msKo, r.onFail, 22));
    this.input.value = '';
    const final = remaining <= 0;
    emit('riddle:failed', { guardian: key, floor, attempts: this.attempts[key], remaining: Math.max(0, remaining), final });
    if (final) {
      this.input.disabled = true;
      this.attempts[key] = 0;
      this.variant[key] = (this.variant[key] ?? 0) + 1;      // nouvelle énigme au prochain essai
      setTimeout(() => this.close(false), 1200);               // jumpscare + retour au hall : gérés par B / main.js
    } else if (this.attempts[key] >= 2) this._revealHelp();
  }

  close(relock = true) {
    if (!this.open) return;
    this.open = false; this.ctx = null;
    this.el.classList.remove('show');
    this.input.blur();
    this.audio?.stopVoice();
    if (relock) { try { window.nav?.lock(); } catch { /* le clic suffira */ } }
    emit('riddle:close', {});
  }
}