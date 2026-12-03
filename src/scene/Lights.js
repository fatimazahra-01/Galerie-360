// MODIFIÉ (v2 → v3) : même fichier, mais les lumières sont maintenant rattachées à un étage (Floor)
// pour pouvoir n'allumer que l'étage actuel (budget de lumières / ombres).
import * as THREE from 'three';

export const MAX_SHADOW_LIGHTS = 3;   // 3 spots avec ombres max par étage (consigne : 3-4)

/** Compatibilité v2 : lumière ambiante très faible + hémisphère. Renvoie aussi un petit pilote. */
export function addBaseLights(scene) {
  const ambient = new THREE.AmbientLight(0x303048, 0.35);
  const hemi = new THREE.HemisphereLight(0x5a6a9a, 0x1a1410, 0.25);
  scene.add(ambient, hemi);
  return { ambient, hemi };
}

/** Rig global : ambiance + hémisphère, réglables selon l'endroit (extérieur nuit / étage / aube). */
export function createRig(scene) {
  const { ambient, hemi } = addBaseLights(scene);
  return {
    ambient, hemi,
    set({ ambientColor, ambientIntensity, skyColor, groundColor, hemiIntensity } = {}) {
      if (ambientColor !== undefined) ambient.color.set(ambientColor);
      if (ambientIntensity !== undefined) ambient.intensity = ambientIntensity;
      if (skyColor !== undefined) hemi.color.set(skyColor);
      if (groundColor !== undefined) hemi.groundColor.set(groundColor);
      if (hemiIntensity !== undefined) hemi.intensity = hemiIntensity;
    }
  };
}

/**
 * Un spot « musée » au-dessus d'un objet. `center` est en coordonnées LOCALES à l'étage
 * ({x,y,z} = position de l'objet dans floor.group). L'ombre n'est réellement activée que si
 * l'étage est actif et si le quota MAX_SHADOW_LIGHTS n'est pas dépassé (géré par Floor.setActive).
 */
export function createSpot(floor, center, castShadow = false, opts = {}) {
  const c = Array.isArray(center) ? { x: center[0], y: center[1], z: center[2] } : center;
  const spot = new THREE.SpotLight(
    opts.color ?? 0xfff1d6, opts.intensity ?? 55, opts.distance ?? 11,
    opts.angle ?? 0.42, opts.penumbra ?? 0.65, opts.decay ?? 1.6
  );
  spot.position.set(c.x, floor.height - 0.35, c.z);
  spot.target.position.set(c.x, c.y ?? 0, c.z);
  spot.userData.wantsShadow = castShadow;
  spot.shadow.mapSize.set(512, 512);
  spot.shadow.bias = -0.0004;
  spot.shadow.radius = 4;
  spot.shadow.camera.near = 0.5;
  spot.shadow.camera.far = 9;
  floor.addSpot(spot);
  return spot;
}
