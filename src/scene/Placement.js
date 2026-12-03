// NOUVEAU : petit utilitaire qui dit à ArtifactPlacer OÙ poser un artefact dans le bâtiment multi-étages.
// Dans ArtifactPlacer on ne change que 3 lignes (voir MIGRATION.md) :
//     const pl = resolvePlacement(art, world);
//     pl.parent.add(object3D); object3D.position.copy(pl.position); object3D.rotation.y = pl.rotationY;
import * as THREE from 'three';
import { createSpot } from './Lights.js';

/**
 * art : une entrée de artifacts.json. Nouveaux champs (optionnels) :
 *   "floor": "floor1"           étage où poser l'objet (défaut : premier étage après le hall)
 *   "position": [x, y, z]       coordonnées LOCALES à l'étage (0,0,0 = centre au sol de l'étage)
 *   "rotationY": 1.57           orientation (radians)
 *   "spot": true|false          spot d'éclairage au-dessus (défaut : true)
 *   "shadow": true|false        ce spot projette-t-il des ombres ? (max 3 par étage, géré automatiquement)
 */
export function resolvePlacement(art, world) {
  const floor = world.floorById(art.floor) ?? world.floors[1] ?? world.floors[0];
  const p = art.position ?? [0, 0, 0];
  const position = new THREE.Vector3(p[0], p[1] ?? 0, p[2]);
  if (art.spot !== false) createSpot(floor, position, !!art.shadow);
  return { floor, parent: floor.group, position, rotationY: art.rotationY ?? 0 };
}
