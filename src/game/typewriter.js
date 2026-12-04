// Effet « machine à écrire ». Retourne { skip(), done } : skip() affiche tout le texte d'un coup.
export function typewrite(el, text, speed = 28) {
  let i = 0, timer = 0, finish;
  const done = new Promise((res) => (finish = res));
  el.textContent = '';
  const tick = () => {
    i += 1;
    el.textContent = text.slice(0, i);
    if (i >= text.length) { finish(); return; }
    timer = setTimeout(tick, speed);
  };
  if (!text) finish(); else tick();
  return { done, skip() { clearTimeout(timer); el.textContent = text; finish(); } };
}
