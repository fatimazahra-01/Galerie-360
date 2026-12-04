// Point d'entrée de la partie C. Un seul appel dans main.js :  initGame();
import { GameState } from './GameState.js';
import { RiddleEngine } from './RiddleEngine.js';
import { GameHud } from './GameHud.js';
import { GameAudio } from './GameAudio.js';

export async function initGame() {
  const load = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u} introuvable (${r.status})`); return r.json(); });
  const [floorsCfg, riddles] = await Promise.all([load('/floors.json'), load('/riddles.json')]);
  const state = new GameState(floorsCfg);
  const audio = new GameAudio();
  const engine = new RiddleEngine(state, riddles, audio);
  const hud = new GameHud(state, floorsCfg);
  Object.assign(window, { gameState: state, riddleEngine: engine });   // pratique pour déboguer dans la console
  if (new URLSearchParams(location.search).has('reset')) state.reset();
  console.info('[game] partie C chargée : HUD, énigmes et audio actifs');
  return { state, engine, hud, audio };
}
