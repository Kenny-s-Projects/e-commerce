import { readFileSync } from 'node:fs'

/*
 * Dans quelle commune de Kinshasa tombe un point ?
 * Contours : communes-kinshasa.json (OpenStreetMap, © contributeurs, licence ODbL), le même fichier que le site
 * (webapp/client/src/data/communes-kinshasa.json ; un test vérifie qu'ils sont identiques).
 */
const communes = JSON.parse(readFileSync(new URL('./communes-kinshasa.json', import.meta.url), 'utf8'))

// Point dans un polygone (lancer de rayon) ; ring : [[lng, lat], …]
function inRing(lat, lng, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

const inPolygon = (lat, lng, [outer, ...holes]) => inRing(lat, lng, outer) && !holes.some((h) => inRing(lat, lng, h))

/** Commune du point, ou null si le point n'est dans aucune commune connue */
export function communeAt(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  for (const f of communes.features) {
    const g = f.geometry
    const polygons = g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]
    if (polygons.some((p) => inPolygon(lat, lng, p))) return f.properties.commune
  }
  return null
}

/** Communes dont on connaît le contour (une commune ouverte dans les Paramètres doit en avoir un) */
export const knownCommunes = () => communes.features.map((f) => f.properties.commune)
