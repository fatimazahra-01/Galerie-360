// Machine à états du jeu (partie C) : progression, reliques, temps, morts, score, sauvegarde.
import { on, emit } from '../scene/bus.js';

export const S = {
  MENU: 'MENU', EXTERIOR: 'EXTERIOR', LOBBY: 'LOBBY',
  FLOOR_1: 'FLOOR_1', FLOOR_2: 'FLOOR_2', FLOOR_3: 'FLOOR_3',
  FINALE: 'FINALE', WIN: 'WIN', GAME_OVER: 'GAME_OVER'
};
const KEY = 'galerie360:save:v1';
const BEST = 'galerie360:best:v1';

export function computeRank(s) {
  const pts = 300 + s.ghosts * 50 + s.firstTry * 100 - s.deaths * 150 - Math.max(0, s.time - 600) * 0.5;
  const rank = pts >= 900 ? 'S' : pts >= 700 ? 'A' : pts >= 450 ? 'B' : 'C';
  return { rank, points: Math.max(0, Math.round(pts)) };
}

export class GameState {
  constructor(floorsCfg) {
    const list = Array.isArray(floorsCfg) ? floorsCfg : floorsCfg.floors;
    this.floors = list.filter((f) => f.id !== 'hall');            // étages jouables
    this.totalRelics = this.floors.filter((f) => f.relic).length || 3;
    this.state = S.MENU;
    this.solved = new Set();        // étages libérés
    this.relics = new Set();        // reliques ramassées
    this.ghosts = 0; this.deaths = 0; this.firstTry = 0; this.elapsed = 0;
    this.running = false; this.resumed = false;
    this._load();
    this._wire();
    setInterval(() => { if (this.running) this.elapsed += 1; }, 1000);
    setInterval(() => this._pollLobby(), 400);
  }

  get stats() {
    return { time: this.elapsed, ghosts: this.ghosts, firstTry: this.firstTry, deaths: this.deaths, relics: this.relics.size };
  }
  isSolved(floorId) { return this.solved.has(floorId); }
  floorIndex(id) { return this.floors.findIndex((f) => f.id === id); }

  _set(next) {
    if (next === this.state) return;
    const prev = this.state; this.state = next;
    emit('state:change', { state: next, prev });
  }

  _wire() {
    on('game:start', () => {
      this.running = true;
      this._set(S.EXTERIOR);
      if (this.solved.size) this._restore();
    });
    on('floor:enter', (d) => {
      if (this.state === S.FINALE || this.state === S.WIN || this.state === S.GAME_OVER || this.state === S.MENU) return;
      if (d?.id === 'hall') { if (this.state.startsWith('FLOOR')) this._set(S.LOBBY); return; }
      const i = this.floorIndex(d?.id);
      if (i >= 0) this._set(S[`FLOOR_${i + 1}`]);
    });
    on('riddle:solved', (d) => {
      if (d?.firstTry) this.firstTry += 1;
      emit('floor:unlocked', { id: d?.floor });                    // A retire la barrière, B charge l'étage
    });
    on('floor:unlocked', (d) => {
      const id = typeof d === 'string' ? d : d?.id ?? d?.floor;
      if (id && !this.solved.has(id)) { this.solved.add(id); this._save(); }
    });
    on('relic:collected', (d) => { this.relics.add(d?.id); this._save(); });
    on('ghost:found', (d) => { this.ghosts = Math.max(this.ghosts, d?.count ?? 0); });
    on('altar:use', () => this._altar());
    on('game:over', () => { this.deaths += 1; this.running = false; this._set(S.GAME_OVER); this._save(); });
    on('game:restart', () => { this.running = true; this._set(S.LOBBY); });
  }

  _pollLobby() {
    if (this.state === S.EXTERIOR && window.world?.indoor) this._set(S.LOBBY);
  }

  _altar() {
    if (this.state === S.FINALE || this.state === S.WIN) return;
    const missing = this.totalRelics - this.relics.size;
    if (missing > 0) {
      emit('ui:hint', { text: `L'autel reste froid… il manque encore ${missing} relique${missing > 1 ? 's' : ''}.` });
      return;
    }
    this._set(S.FINALE);
    this.running = false;
    emit('ui:hint', { text: 'Les reliques s’illuminent… la malédiction se brise.' });
    setTimeout(() => emit('game:win', this.stats), 1500);          // A : aube · B : fantômes · Hall : porte
    setTimeout(() => {
      const res = computeRank(this.stats);
      this._set(S.WIN);
      this._bestRank(res);
      localStorage.removeItem(KEY);
      emit('game:end', { stats: this.stats, ...res });
    }, 10500);
  }

  _bestRank(res) {
    try {
      const old = JSON.parse(localStorage.getItem(BEST) || 'null');
      if (!old || res.points > old.points) localStorage.setItem(BEST, JSON.stringify({ ...res, time: this.elapsed }));
    } catch { /* ignoré */ }
  }

  // ---------- sauvegarde (progression conservée après un rechargement) ----------
  _save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        solved: [...this.solved], relics: [...this.relics],
        deaths: this.deaths, firstTry: this.firstTry, elapsed: this.elapsed
      }));
    } catch { /* ignoré */ }
  }
  _load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!s) return;
      this.solved = new Set(s.solved ?? []); this.relics = new Set(s.relics ?? []);
      this.deaths = s.deaths ?? 0; this.firstTry = s.firstTry ?? 0; this.elapsed = s.elapsed ?? 0;
      this.resumed = this.solved.size > 0 || this.relics.size > 0;
    } catch { /* sauvegarde corrompue : on repart de zéro */ }
  }
  reset() { try { localStorage.removeItem(KEY); } catch { /* ignoré */ } }

  /** Rouvre les étages déjà libérés, puis attend que le gardien soit chargé pour le « libérer » aussi. */
  _restore() {
    for (const id of this.solved) {
      emit('floor:unlocked', { id });
      const name = this.floors.find((f) => f.id === id)?.guardian;
      let tries = 0;
      const iv = setInterval(() => {
        const g = window.guardians?.get(name);
        if (g) { if (!g.solved) g.success(); clearInterval(iv); }
        else if (++tries > 60) clearInterval(iv);
      }, 500);
    }
    emit('ui:hint', { text: 'Progression restaurée.' });
  }
}
