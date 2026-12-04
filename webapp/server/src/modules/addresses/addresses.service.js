import { transaction } from '../../config/db.js'
import { conflict, notFound } from '../../shared/errors.js'
import { communeAt } from '../delivery/delivery.geo.js'
import { activeZones } from '../delivery/delivery.service.js'
import * as model from './addresses.model.js'

/*
 * Adresses enregistrées du client connecté (« Mes adresses », choix rapide au checkout).
 * La commune est toujours déduite du point (jamais saisie) ; « livrable » suit les zones ouvertes du moment.
 * Après une commande livrée, l'adresse est retenue automatiquement (rememberFromOrder).
 */
export const MAX_ADDRESSES = 10
const NEAR_METERS = 30 // même endroit : on met à jour l'adresse au lieu d'en créer une autre
const OUTSIDE = 'Hors zone'

const commune = (lat, lng) => communeAt(lat, lng) ?? OUTSIDE

function present(row, zones) {
  const lat = row.lat == null ? null : Number(row.lat)
  const lng = row.lng == null ? null : Number(row.lng)
  const zone = lat != null ? zones.find((z) => z.commune.toLowerCase() === String(row.commune).toLowerCase()) : null
  return {
    id: row.id,
    label: row.label,
    street: row.street,
    quartier: row.quartier,
    landmark: row.landmark,
    commune: row.commune,
    lat,
    lng,
    placeId: row.place_id,
    source: row.source,
    isDefault: row.is_default,
    deliverable: Boolean(zone),
    fee: zone ? zone.fee : null,
    updatedAt: row.updated_at,
  }
}

// Distance en mètres entre deux points (formule de haversine)
function meters(a, b) {
  const R = 6371000
  const rad = (d) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export async function list(user) {
  const [rows, zones] = await Promise.all([model.findByProfile(user.id), activeZones()])
  return rows.map((r) => present(r, zones))
}

export async function create(user, body) {
  const row = await transaction(async (db) => {
    const n = await model.countByProfile(db, user.id)
    if (n >= MAX_ADDRESSES) throw conflict('TOO_MANY_ADDRESSES', `${MAX_ADDRESSES} adresses au maximum : supprimez-en une`)
    const isDefault = n === 0 || Boolean(body.isDefault)
    if (isDefault) await model.clearDefault(db, user.id)
    return model.insert(db, user.id, { ...body, commune: commune(body.lat, body.lng), isDefault })
  })
  return present(row, await activeZones())
}

export async function update(user, id, body) {
  const row = await transaction(async (db) => {
    const cur = await model.lockOne(db, user.id, id)
    if (!cur) throw notFound('Adresse')
    const next = {
      label: body.label ?? cur.label,
      street: body.street ?? cur.street,
      quartier: body.quartier ?? cur.quartier,
      landmark: body.landmark ?? cur.landmark,
      lat: body.lat ?? Number(cur.lat),
      lng: body.lng ?? Number(cur.lng),
      placeId: body.lat != null ? body.placeId ?? null : body.placeId ?? cur.place_id,
      source: body.source ?? cur.source,
      isDefault: body.isDefault ?? cur.is_default,
    }
    next.commune = commune(next.lat, next.lng)
    if (body.isDefault && !cur.is_default) await model.clearDefault(db, user.id)
    return model.update(db, id, next)
  })
  return present(row, await activeZones())
}

export async function remove(user, id) {
  await transaction(async (db) => {
    const cur = await model.lockOne(db, user.id, id)
    if (!cur) throw notFound('Adresse')
    await model.remove(db, id)
    if (cur.is_default) await model.promoteLatest(db, user.id)
  })
  return { deleted: true }
}

/**
 * Commande livrée par un client connecté : l'adresse est retenue pour la prochaine fois.
 * Même endroit (moins de 30 m) qu'une adresse enregistrée → mise à jour ; sinon nouvelle adresse (si moins de 10).
 */
export async function rememberFromOrder(db, userId, address) {
  if (!userId || !Number.isFinite(address?.lat) || !Number.isFinite(address?.lng)) return null
  const saved = await model.findByProfile(userId, db)
  const near = saved.find((a) => a.lat != null && meters({ lat: Number(a.lat), lng: Number(a.lng) }, address) <= NEAR_METERS)
  const data = { street: address.street, landmark: address.landmark ?? null, quartier: address.quartier ?? null, lat: address.lat, lng: address.lng, placeId: address.place_id ?? null, source: address.source ?? null, commune: address.commune }
  if (near) return model.update(db, near.id, { ...data, label: near.label, isDefault: near.is_default })
  if (saved.length >= MAX_ADDRESSES) return null
  return model.insert(db, userId, { ...data, isDefault: saved.length === 0 })
}

