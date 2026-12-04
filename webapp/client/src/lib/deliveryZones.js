import communes from '../data/communes-kinshasa.json'

/*
 * Zones de livraison : dans quelle commune tombe un point (épingle de la carte) ?
 * Contours des communes : data/communes-kinshasa.json (OpenStreetMap). Aujourd'hui : Gombe.
 * Le site s'en sert pour répondre tout de suite ; le serveur refera la même vérification à la commande.
 */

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

function inPolygon(lat, lng, polygon) {
  const [outer, ...holes] = polygon
  return inRing(lat, lng, outer) && !holes.some((h) => inRing(lat, lng, h))
}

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

/**
 * Le point est-il livrable ?
 *  zones : zones actives de Paramètres › Livraison ([{ commune, fee, delay }])
 *  → { deliverable, commune, zone }
 */
export function deliveryZoneFor(lat, lng, zones) {
  const commune = communeAt(lat, lng)
  const zone = commune ? zones.find((z) => z.commune.toLowerCase() === commune.toLowerCase()) ?? null : null
  return { deliverable: Boolean(zone), commune, zone }
}

/** Centre de Gombe : position de départ de la carte */
export const GOMBE_CENTER = { lat: -4.3069, lng: 15.3045 }
