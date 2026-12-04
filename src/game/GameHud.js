// HUD de jeu (partie C) : objectif, reliques, fantômes, chrono, vignette de peur, intro, écran de victoire.
import { on } from '../scene/bus.js';
import { typewrite } from './typewriter.js';
import { S } from './GameState.js';

const CSS = `
.gh-panel{position:fixed;top:14px;left:14px;z-index:40;display:none;flex-direction:column;gap:8px;max-width:min(320px,70vw);padding:12px 14px;
  border-radius:12px;background:rgba(14,12,20,.72);border:1px solid rgba(255,214,140,.28);color:#f1e6cf;font:500 14px/1.35 Inter,system-ui,sans-serif;pointer-events:none}
.gh-panel.show{display:flex}
.gh-obj{margin:0}.gh-obj b{color:#ffd27a;font-weight:600}
.gh-row{display:flex;align-items:center;gap:10px}
.gh-relics{display:flex;gap:6px}
.gh-relics span{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font-size:15px;border:1px dashed rgba(255,214,140,.45);opacity:.55}
.gh-relics span.got{border-style:solid;background:rgba(255,210,122,.22);opacity:1;box-shadow:0 0 10px rgba(255,210,122,.6)}
.gh-meta{font-size:13px;opacity:.85}
.gh-fear{position:fixed;inset:0;z-index:30;pointer-events:none;opacity:0;transition:opacity .25s;
  background:radial-gradient(ellipse at center,transparent 45%,rgba(160,10,10,.75) 100%)}
.gh-story{position:fixed;left:50%;bottom:14vh;transform:translateX(-50%);z-index:55;max-width:min(640px,86vw);text-align:center;color:#f1e6cf;
  font:italic 500 clamp(18px,2.4vw,24px)/1.4 'Cormorant Garamond',Georgia,serif;text-shadow:0 2px 12px #000;pointer-events:none;opacity:0;transition:opacity .6s}
.gh-story.show{opacity:1}
.gh-end{position:fixed;inset:0;z-index:95;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;padding:24px;
  background:radial-gradient(ellipse at center,rgba(60,38,10,.88),rgba(0,0,0,.96));color:#f6e9cc;font-family:'Cormorant Garamond',Georgia,serif}
.gh-end.show{display:flex}
.gh-end h1{margin:0;font-size:clamp(34px,6vw,64px);color:#ffd27a;letter-spacing:.04em}
.gh-rank{font:700 clamp(64px,12vw,120px)/1 Georgia,serif;color:#ffd27a;text-shadow:0 0 30px rgba(255,210,122,.6)}
.gh-stats{display:grid;grid-template-columns:auto auto;gap:6px 22px;font:500 17px Inter,system-ui,sans-serif;text-align:left}
.gh-stats dt{opacity:.75}.gh-stats dd{margin:0;font-weight:600}
.gh-end button{margin-top:10px;padding:12px 28px;border:0;border-radius:999px;background:#ffd27a;color:#1a1208;font:600 16px Inter,system-ui,sans-serif;cursor:pointer}
@media (prefers-reduced-motion:reduce){.gh-fear,.gh-story{transition:none}}`;

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const RELIC_ICON = { ankh: '☥', laurel: '🌿', 'crystal-eye': '👁' };

export class GameHud {
  constructor(gs, floorsCfg) {
    this.gs = gs;
    this.relicIds = (Array.isArray(floorsCfg) ? floorsCfg : floorsCfg.floors).filter((f) => f.relic).map((f) => f.relic);
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.panel = document.createElement('div'); this.panel.className = 'gh-panel';
    this.panel.innerHTML = `<p class="gh-obj"></p>
      <div class="gh-row"><div class="gh-relics" aria-label="Reliques">${this.relicIds.map((id) =>
        `<span data-id="${id}" title="${id}">${RELIC_ICON[id] ?? '◆'}</span>`).join('')}</div></div>
      <div class="gh-meta"><span class="gh-gh">👻 0/10</span> · <span class="gh-t">0:00</span></div>`;
    this.fear = document.createElement('div'); this.fear.className = 'gh-fear';
    this.story = document.createElement('p'); this.story.className = 'gh-story'; this.story.setAttribute('aria-live', 'polite');
    this.end = document.createElement('div'); this.end.className = 'gh-end';
    this.end.innerHTML = `<h1>La malédiction est brisée</h1><div class="gh-rank"></div><dl class="gh-stats"></dl>
      <button type="button">Rejouer</button>`;
    document.body.append(this.panel, this.fear, this.story, this.end);
    this.obj = this.panel.querySelector('.gh-obj');
    this.end.querySelector('button').addEventListener('click', () => { this.gs.reset(); location.reload(); });

    on('game:start', () => { this.panel.classList.add('show'); this.refresh(); this._intro(); });
    on('state:change', () => this.refresh());
    on('relic:collected', () => this.refresh());
    on('floor:unlocked', () => this.refresh());
    on('ghost:found', (d) => { this.panel.querySelector('.gh-gh').textContent = `👻 ${d.count}/${d.total}`; });
    on('riddle:open', () => this.panel.classList.remove('show'));
    on('riddle:close', () => this.panel.classList.add('show'));
    on('game:end', (d) => this._end(d));
    setInterval(() => { this.panel.querySelector('.gh-t').textContent = fmt(this.gs.elapsed); }, 1000);
    requestAnimationFrame(() => this._loop());
  }

  refresh() {
    const gs = this.gs, n = gs.relics.size, total = gs.totalRelics;
    this.panel.querySelectorAll('.gh-relics span').forEach((el) => el.classList.toggle('got', gs.relics.has(el.dataset.id)));
    let txt;
    switch (gs.state) {
      case S.EXTERIOR: txt = 'Entre dans le <b>musée Valdemar</b>.'; break;
      case S.LOBBY: txt = n >= total ? 'Dépose les reliques sur l’<b>autel</b> du hall.' : 'Prends l’<b>escalator</b> : un gardien t’attend à l’étage.'; break;
      case S.FLOOR_1: case S.FLOOR_2: case S.FLOOR_3: {
        const f = gs.floors[Number(gs.state.slice(-1)) - 1];
        txt = n >= total ? 'Retourne au hall, à l’<b>autel</b>.'
          : gs.isSolved(f?.id) ? 'Trouve la <b>relique</b> de cet étage.' : 'Réponds à l’<b>énigme</b> du gardien.';
        break;
      }
      case S.FINALE: txt = 'La malédiction se brise…'; break;
      case S.GAME_OVER: txt = '…'; break;
      default: txt = '';
    }
    this.obj.innerHTML = txt;
  }

  _intro() {
    if (this.gs.resumed || this._introDone) return;
    this._introDone = true;
    const lines = [
      'Le musée Valdemar, fermé depuis 1923…',
      'On dit que ses gardiens n’ont jamais quitté leur poste.',
      'Trois reliques maintiennent la malédiction. Brise-la avant l’aube.'
    ];
    let i = 0;
    const next = () => {
      if (i >= lines.length) { this.story.classList.remove('show'); return; }
      this.story.classList.add('show');
      typewrite(this.story, lines[i++], 38).done.then(() => setTimeout(() => { this.story.classList.remove('show'); setTimeout(next, 700); }, 1800));
    };
    setTimeout(next, 1500);
  }

  _loop() {
    const g = window.guardians?.current;
    let v = 0;
    if (g && !g.solved && g.dist != null) v = Math.max(0, Math.min(1, 1 - g.dist / (g.cfg?.approachDist ?? 6)));
    this.fear.style.opacity = String(v ? 0.25 + v * 0.75 : 0);
    window.__fear = v;                                       // lu par GameAudio (battement de cœur)
    requestAnimationFrame(() => this._loop());
  }

  _end({ stats, rank, points }) {
    this.panel.classList.remove('show');
    this.end.querySelector('.gh-rank').textContent = rank;
    this.end.querySelector('.gh-stats').innerHTML = `
      <dt>Temps</dt><dd>${fmt(stats.time)}</dd>
      <dt>Fantômes trouvés</dt><dd>${stats.ghosts}/10</dd>
      <dt>Énigmes du 1er coup</dt><dd>${stats.firstTry}/${this.gs.totalRelics}</dd>
      <dt>Morts</dt><dd>${stats.deaths}</dd>
      <dt>Score</dt><dd>${points}</dd>`;
    this.end.classList.add('show');
    document.exitPointerLock?.();
  }
}
