// NOUVEAU : mini-interface de la partie A (autonome, sans dépendance) :
//  - messages courts (« porte verrouillée », « barrière… ») via l'événement `ui:hint`
//  - écran de fin `game:over` (ex. ascenseur) avec bouton « Recommencer » → émet `game:restart`
import { on, emit } from './bus.js';

const CSS = `
.a-toast{position:fixed;left:50%;bottom:96px;transform:translate(-50%,10px);max-width:80vw;padding:10px 18px;border-radius:999px;
  background:rgba(14,12,20,.86);color:#f1e6cf;font:500 15px/1.3 system-ui,sans-serif;border:1px solid rgba(255,214,140,.35);
  opacity:0;transition:opacity .3s,transform .3s;pointer-events:none;z-index:60}
.a-toast.show{opacity:1;transform:translate(-50%,0)}
.a-over{position:fixed;inset:0;z-index:90;display:none;flex-direction:column;align-items:center;justify-content:center;gap:18px;
  background:radial-gradient(ellipse at center,rgba(40,0,0,.82),rgba(0,0,0,.97));color:#f1e6cf;font-family:Georgia,serif;text-align:center;padding:24px}
.a-over.show{display:flex}
.a-over h1{margin:0;font-size:clamp(32px,6vw,64px);letter-spacing:.04em;color:#e0453a}
.a-over p{margin:0;max-width:34em;font-size:clamp(15px,2vw,19px);opacity:.9}
.a-over button{margin-top:8px;padding:12px 28px;font:600 16px system-ui,sans-serif;color:#1a1208;background:#ffd27a;border:0;border-radius:999px;cursor:pointer}
.a-over button:hover{background:#ffe3a8}`;

const MESSAGES = {
  elevator: "Le câble a cédé. L'ascenseur du musée n'a jamais été réparé…",
  default: 'Le musée vous a emporté.'
};

export class Hud {
  constructor() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.toast = document.createElement('div'); this.toast.className = 'a-toast';
    this.over = document.createElement('div'); this.over.className = 'a-over';
    this.over.innerHTML = '<h1>VOUS ÊTES MORT</h1><p></p><button type="button">Recommencer</button>';
    document.body.append(this.toast, this.over);
    this.msg = this.over.querySelector('p');
    this.over.querySelector('button').addEventListener('click', () => { this.over.classList.remove('show'); emit('game:restart'); });
    this._t = 0;
    this.offs = [
      on('ui:hint', (d) => this.say(d?.text)),
      on('door:locked', (d) => this.say(d?.text)),
      on('game:over', (d) => { this.msg.textContent = MESSAGES[d?.cause] ?? MESSAGES.default; this.over.classList.add('show'); }),
    ];
  }
  say(text, ms = 3200) {
    if (!text) return;
    this.toast.textContent = text; this.toast.classList.add('show');
    clearTimeout(this._t); this._t = setTimeout(() => this.toast.classList.remove('show'), ms);
  }
  dispose() { this.offs.forEach((f) => f()); this.toast.remove(); this.over.remove(); }
}