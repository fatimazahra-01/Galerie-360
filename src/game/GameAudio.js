// Audio de jeu (partie C) : ambiance par étage, SFX, battement de cœur près d'un gardien.
// Tous les fichiers sont OPTIONNELS : un fichier absent est simplement ignoré (pas d'erreur).
import { Howl } from 'howler';
import { on } from '../scene/bus.js';

const A = '/audio/';
const AMBIENT = { hall: 'amb-hall.mp3', floor1: 'amb-egypt.mp3', floor2: 'amb-greece.mp3', floor3: 'amb-europe.mp3' };
const SFX = {
  ghost: 'ghost.mp3',
  ok: 'riddle-ok.mp3', fail: 'riddle-fail.mp3', unlock: 'unlock.mp3', relic: 'relic.mp3', jumpscare: 'jumpscare.mp3',
  elevator: 'elevator.mp3', over: 'gameover.mp3', win: 'win.mp3', escalator: 'escalator.mp3', door: 'door.mp3'
};
const quiet = () => {};

export class GameAudio {
  constructor() {
    this.amb = {}; this.sfx = {}; this.cur = null; this.started = false;
    for (const [k, f] of Object.entries(AMBIENT)) this.amb[k] = new Howl({ src: [A + f], loop: true, volume: 0, onloaderror: quiet });
    for (const [k, f] of Object.entries(SFX)) this.sfx[k] = new Howl({ src: [A + f], volume: 0.8, onloaderror: quiet });
    this.voices = new Map(); this.voiceNow = null; this._ghostT = 0;
    this.heart = new Howl({ src: [A + 'heartbeat.mp3'], loop: true, volume: 0, onloaderror: quiet });

    on('game:start', () => { this.started = true; this.heart.play(); });
    on('floor:enter', (d) => this.ambience(d?.id));
    on('riddle:solved', () => this.play('ok'));
    on('riddle:failed', () => this.play('fail'));
    on('floor:unlocked', () => this.play('unlock'));
    on('relic:collected', () => this.play('relic'));
    on('jumpscare', () => this.play('jumpscare'));
    on('elevator:enter', () => this.play('elevator'));
    on('escalator:start', () => this.play('escalator'));
    on('game:over', () => { this.play('over'); this.fadeAmb(0); });
    on('game:win', () => { this.play('win'); });
    on('door:opened', () => this.play('door'));
    on('ghost:spawn', () => { const n = Date.now(); if (n - this._ghostT > 2500) { this._ghostT = n; this.play('ghost'); } });
    on('game:restart', () => this.ambience('hall'));
    on('state:change', (d) => { if (d.state === 'LOBBY' && !this.cur) this.ambience('hall'); });
    setInterval(() => this._heart(), 120);
  }

  play(n) { this.sfx[n]?.play(); }

  /** Charge une voix à l'avance (pour connaître sa durée). */
  _howl(src) {
    let h = this.voices.get(src);
    if (!h) { h = new Howl({ src: [src], volume: 1, onloaderror: quiet }); this.voices.set(src, h); }
    return h;
  }
  preload(src) { if (src) this._howl(src); }

  /** Voix d'un gardien (une seule à la fois). Renvoie la durée en ms (0 si le fichier n'existe pas). */
  voice(src) {
    this.stopVoice();
    if (!src) return 0;
    const h = this._howl(src);
    this.voiceNow = h; h.play();
    return h.state() === 'loaded' ? h.duration() * 1000 : 0;
  }
  stopVoice() { this.voiceNow?.stop(); this.voiceNow = null; }

  ambience(id) {
    if (!this.started || !AMBIENT[id] || id === this.cur) return;
    this.cur = id;
    for (const [k, h] of Object.entries(this.amb)) {
      if (k === id) { if (!h.playing()) h.play(); h.fade(h.volume(), 0.35, 1800); }
      else if (h.playing()) { h.fade(h.volume(), 0, 1800); setTimeout(() => { if (this.cur !== k) h.pause(); }, 1900); }
    }
  }
  fadeAmb(v) { for (const h of Object.values(this.amb)) h.fade(h.volume(), v, 800); this.cur = null; }

  _heart() {
    const f = window.__fear ?? 0;                           // 0..1, mis à jour par GameHud
    this.heart.volume(f * 0.8);
    this.heart.rate(0.9 + f * 0.9);                         // accélère quand on s'approche
  }
}