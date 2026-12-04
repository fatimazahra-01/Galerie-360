// Petit bus d'événements : même mécanisme que avant (CustomEvent sur window).

export const emit = (name, detail = {}) =>
  window.dispatchEvent(new CustomEvent(name, { detail }));

export const on = (name, fn) => {
  const handler = (e) => fn(e.detail, e);
  window.addEventListener(name, handler);
  return () => window.removeEventListener(name, handler);
};

// Accepte "floor1", { id: "floor1" }, { floor: "floor1" } ou { floorId: "floor1" }
export const idOf = (detail) =>
  typeof detail === 'string' ? detail : detail?.id ?? detail?.floorId ?? detail?.floor ?? null;
