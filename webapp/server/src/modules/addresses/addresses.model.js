import { query } from '../../config/db.js'

// Adresses enregistrées : accès aux données (SQL uniquement). `db` = client de la transaction en cours.
const COLS = `id, label, commune, quartier, street, landmark, lat, lng, place_id, source, is_default, created_at, updated_at`

export async function findByProfile(profileId, db = { query }) {
  const { rows } = await db.query(
    `select ${COLS} from public.addresses where profile_id = $1 order by is_default desc, updated_at desc`,
    [profileId],
  )
  return rows
}

export async function lockOne(db, profileId, id) {
  const { rows } = await db.query(`select ${COLS} from public.addresses where id = $1 and profile_id = $2 for update`, [id, profileId])
  return rows[0] ?? null
}

export async function countByProfile(db, profileId) {
  const { rows } = await db.query('select count(*)::int as n from public.addresses where profile_id = $1', [profileId])
  return rows[0].n
}

export async function clearDefault(db, profileId) {
  await db.query('update public.addresses set is_default = false where profile_id = $1 and is_default', [profileId])
}

export async function insert(db, profileId, a) {
  const { rows } = await db.query(
    `insert into public.addresses (profile_id, label, commune, quartier, street, landmark, lat, lng, place_id, source, is_default)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning ${COLS}`,
    [profileId, a.label ?? null, a.commune, a.quartier ?? null, a.street, a.landmark ?? null, a.lat, a.lng, a.placeId ?? null, a.source ?? null, Boolean(a.isDefault)],
  )
  return rows[0]
}

export async function update(db, id, a) {
  const { rows } = await db.query(
    `update public.addresses set label = $2, commune = $3, quartier = $4, street = $5, landmark = $6, lat = $7, lng = $8,
            place_id = $9, source = $10, is_default = $11, updated_at = now()
      where id = $1 returning ${COLS}`,
    [id, a.label ?? null, a.commune, a.quartier ?? null, a.street, a.landmark ?? null, a.lat, a.lng, a.placeId ?? null, a.source ?? null, Boolean(a.isDefault)],
  )
  return rows[0]
}

export async function remove(db, id) {
  await db.query('delete from public.addresses where id = $1', [id])
}

/** La plus récente devient l'adresse par défaut (après suppression de l'adresse par défaut) */
export async function promoteLatest(db, profileId) {
  await db.query(
    `update public.addresses set is_default = true
      where id = (select id from public.addresses where profile_id = $1 order by updated_at desc limit 1)`,
    [profileId],
  )
}
