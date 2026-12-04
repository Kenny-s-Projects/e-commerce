import { getSection } from '../settings/settings.service.js'
import { communeAt } from './delivery.geo.js'

/*
 * Zones de livraison : communes ouvertes et leurs frais (Paramètres › Livraison), contours des communes (delivery.geo).
 * La décision « livrable ou non » est TOUJOURS prise ici, jamais sur la foi du navigateur.
 */

/** Zones actives : [{ commune, fee, delay }] */
export async function activeZones() {
  const delivery = (await getSection('delivery')) ?? {}
  return (delivery.zones ?? []).filter((z) => z.active).map(({ commune, fee, delay }) => ({ commune, fee: Number(fee), delay: delay ?? null }))
}

/**
 * Le point (épingle) est-il livrable ?
 * → { deliverable, commune, fee, delay, communes: [communes livrées] }
 */
export async function checkPoint(lat, lng, zones) {
  const list = zones ?? (await activeZones())
  const commune = communeAt(lat, lng)
  const zone = commune ? list.find((z) => z.commune.toLowerCase() === commune.toLowerCase()) : null
  return {
    deliverable: Boolean(zone),
    commune,
    fee: zone ? zone.fee : null,
    delay: zone ? zone.delay : null,
    communes: list.map((z) => z.commune),
  }
}

/** Message « pas livrable » avec les communes livrées (affiché sous l'adresse au checkout) */
export const outOfZoneMessage = (communes) =>
  `Livraison pas disponible à cette adresse. Nous livrons actuellement à : ${communes.length ? communes.join(', ') : '—'}.`
