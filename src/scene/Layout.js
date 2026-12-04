// Constantes partagées par toute la partie A (une seule source de vérité pour les dimensions).
// Repère : x = gauche/droite, z = profondeur (+z = côté entrée), y = hauteur.

export const LAYOUT = {
  width: 16,        // largeur d'un étage (x de -8 à 8)
  depth: 24,        // profondeur d'un étage (z de -12 à 12)
  height: 5.6,      // hauteur sous plafond
  pitch: 6,         // hauteur entre deux étages
  eye: 1.7,         // hauteur des yeux

  // Escalator mécanique à deux voies (montée + descente) entre deux étages
  esc: {
    x0: -7.8, x1: -2.2,     // emprise en x (trou dans le plafond / le sol)
    zTop: -7.0,             // z de l'arrivée en haut (étage supérieur)
    zHoleEnd: -1.4,         // fin du trou vers le sud
    zBase: 3.0,             // z du départ en bas
    bodyEnd: 2.6,           // fin de la zone interdite (collision) côté départ
    upX: -6.4, downX: -3.4, // axe de chaque voie
    laneW: 1.5,
    speed: 0.9              // m/s
  },

  // Palier (vestibule) en haut de l'escalator : la barrière se trouve à son bord est
  vestibule: { x0: -8, x1: -2.2, z0: -12, z1: -7.0 },

  // Ascenseur piège dans le hall
  elevator: { x: 6.8, z: -3.8, size: 2.4 },

  exterior: { frontZ: 12.3, spawnZ: 40, gateZ: 24 }
};

// Zones de déclenchement de l'escalator (coordonnées x/z de l'étage)
export const TRIGGERS = {
  up:   { x0: -7.2, x1: -5.6, z0: 2.6, z1: 4.4 },    // en bas de la voie de montée
  down: { x0: -4.2, x1: -2.6, z0: -8.8, z1: -7.4 }   // en haut de la voie de descente (palier)
};

export const inRect = (x, z, r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
