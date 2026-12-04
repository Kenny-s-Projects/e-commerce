// Zones de livraison (épingle sur la carte), commandes livrées, adresses enregistrées du client
import '../jwt-secret.js'
import { before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import request from 'supertest'
import { SignJWT } from 'jose'
import { createTestDatabase } from '../db.js'

const { createApp } = await import('../../src/app.js')
const { loadUser } = await import('../../src/middlewares/auth.js')
const orders = await import('../../src/modules/orders/orders.service.js')
const settings = await import('../../src/modules/settings/settings.service.js')
const { communeAt } = await import('../../src/modules/delivery/delivery.geo.js')
const app = createApp()
let db, box, admin

// Points de référence (centres OpenStreetMap)
const GOMBE = { lat: -4.3086, lng: 15.3104 }       // près du cimetière de la Gombe
const GOMBE_NEAR = { lat: -4.30875, lng: 15.31055 } // à une vingtaine de mètres
const GOMBE_OTHER = { lat: -4.3150, lng: 15.2834 }  // autre quartier de Gombe
const KALAMU = { lat: -4.3496, lng: 15.3179 }
const LINGWALA = { lat: -4.3253, lng: 15.3013 }

async function signUp(email, name = 'Client') {
  const { rows } = await db.query(
    `insert into auth.users (email, raw_user_meta_data) values ($1, jsonb_build_object('full_name', $2::text)) returning id`,
    [email, name],
  )
  return loadUser(rows[0].id)
}
const token = (user) =>
  new SignJWT({ email: user.email, role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuer(`${process.env.SUPABASE_URL}/auth/v1`)
    .setAudience('authenticated')
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET))
const auth = async (user) => ({ Authorization: `Bearer ${await token(user)}` })

const checkout = (address, overrides = {}) => ({
  customer: { name: 'Aline Mbuyi', phone: '+243 810 000 000', email: 'aline@exemple.com' },
  mode: 'livraison',
  address,
  paymentMethod: 'carte',
  items: [{ variantId: box, quantity: 1 }],
  ...overrides,
})

before(async () => {
  db = await createTestDatabase()
  box = (await db.query(`select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.ref = 'GSB0010'`)).rows[0].id
  await db.query('update public.product_variants set stock = 200 where id = $1', [box])
  admin = await signUp('admin@exemple.com', 'Admin')
  await db.query(`insert into public.user_roles (user_id, role) values ($1, 'super_admin')`, [admin.id])
  admin = await loadUser(admin.id)
})

test('le contour de Gombe est le même côté site et côté serveur ; communes voisines hors de Gombe', () => {
  const server = readFileSync(new URL('../../src/modules/delivery/communes-kinshasa.json', import.meta.url), 'utf8')
  const client = readFileSync(new URL('../../../client/src/data/communes-kinshasa.json', import.meta.url), 'utf8')
  assert.equal(server, client)
  assert.equal(communeAt(GOMBE.lat, GOMBE.lng), 'Gombe')
  assert.equal(communeAt(GOMBE_OTHER.lat, GOMBE_OTHER.lng), 'Gombe')
  for (const p of [KALAMU, LINGWALA, { lat: -4.3190, lng: 15.3257 }, { lat: -4.3755, lng: 15.2474 }]) assert.equal(communeAt(p.lat, p.lng), null)
})

test('GET /delivery/check : Gombe livrable (frais des Paramètres), Kalamu non, point invalide refusé', async () => {
  const ok = await request(app).get('/api/v1/delivery/check').query(GOMBE)
  assert.equal(ok.status, 200)
  assert.deepEqual(ok.body, { deliverable: true, commune: 'Gombe', fee: 4, delay: 'Le jour même', communes: ['Gombe'] })
  const ko = await request(app).get('/api/v1/delivery/check').query(KALAMU)
  assert.deepEqual(ko.body, { deliverable: false, commune: null, fee: null, delay: null, communes: ['Gombe'] })
  assert.equal((await request(app).get('/api/v1/delivery/check').query({ lat: 'abc', lng: 15 })).status, 400)
})

test('commande livrée : épingle obligatoire, hors zone refusé avec les communes livrées, retrait sans épingle', async () => {
  const noPin = await request(app).post('/api/v1/orders').send(checkout({ commune: 'Gombe', street: 'Av. de la Justice' }))
  assert.equal(noPin.status, 400)
  assert.match(JSON.stringify(noPin.body.error), /épingle/)

  const out = await request(app).post('/api/v1/orders').send(checkout({ commune: 'Gombe', street: 'Rond-point Victoire', ...KALAMU }))
  assert.equal(out.status, 400)
  assert.equal(out.body.error.code, 'OUT_OF_ZONE')
  assert.equal(out.body.error.message, 'Livraison pas disponible à cette adresse. Nous livrons actuellement à : Gombe.')
  assert.equal(out.body.error.details[0].field, 'address')
  assert.deepEqual(out.body.error.details[0].communes, ['Gombe'])

  const pickup = await orders.placeOrder(null, checkout(undefined, { mode: 'retrait' }))
  assert.ok(pickup.number)
})

test('commande livrée à Gombe : commune et frais décidés par le serveur, point enregistré', async () => {
  // Le navigateur prétend « Lingwala » : le serveur garde la commune du point
  const res = await request(app)
    .post('/api/v1/orders')
    .send(checkout({ commune: 'Lingwala', street: '25 Av. de la Justice', landmark: 'portail bleu', ...GOMBE, placeId: 'gp-123', source: 'suggestion', accuracy: 12.4 }))
  assert.equal(res.status, 201, JSON.stringify(res.body))
  const { rows } = await db.query('select address_snapshot as a, delivery_fee, total from public.orders where id = $1', [res.body.id])
  const a = rows[0].a
  assert.equal(a.commune, 'Gombe')
  assert.equal(a.street, '25 Av. de la Justice')
  assert.equal(a.landmark, 'portail bleu')
  assert.deepEqual([a.lat, a.lng, a.place_id, a.source, a.accuracy_m], [GOMBE.lat, GOMBE.lng, 'gp-123', 'suggestion', 12])
  assert.ok(a.zone_checked_at)
  assert.equal(rows[0].delivery_fee, 4)

  // Frais changés dans les Paramètres → appliqués à la commande suivante
  const delivery = await settings.getSection('delivery')
  await settings.update(admin, 'delivery', { ...delivery, zones: delivery.zones.map((z) => (z.commune === 'Gombe' ? { ...z, fee: 6 } : z)) })
  const next = await orders.placeOrder(null, checkout({ street: 'Bd du 30 Juin', ...GOMBE_OTHER }))
  assert.equal((await db.query('select delivery_fee from public.orders where id = $1', [next.id])).rows[0].delivery_fee, 6)
  await settings.update(admin, 'delivery', delivery)

  // Le dashboard reçoit le point (bouton « Ouvrir l'itinéraire »)
  const view = await orders.getOrder(admin, res.body.id)
  assert.deepEqual([view.address.lat, view.address.lng], [GOMBE.lat, GOMBE.lng])
})

test('adresses enregistrées : réservées au client connecté, commune déduite du point, adresse par défaut', async () => {
  assert.equal((await request(app).get('/api/v1/users/me/addresses')).status, 401)
  const aline = await signUp('aline@exemple.com', 'Aline')
  const h = await auth(aline)

  const home = await request(app).post('/api/v1/users/me/addresses').set(h).send({ label: 'Maison', street: '25 Av. de la Justice', landmark: 'portail bleu', ...GOMBE, source: 'carte' })
  assert.equal(home.status, 201, JSON.stringify(home.body))
  assert.equal(home.body.commune, 'Gombe')
  assert.equal(home.body.deliverable, true)
  assert.equal(home.body.fee, 4)
  assert.equal(home.body.isDefault, true) // la première l'est d'office

  const far = await request(app).post('/api/v1/users/me/addresses').set(h).send({ label: 'Famille', street: 'Rond-point Victoire', ...KALAMU })
  assert.equal(far.body.commune, 'Hors zone')
  assert.equal(far.body.deliverable, false)
  assert.equal(far.body.isDefault, false)
  assert.equal((await request(app).post('/api/v1/users/me/addresses').set(h).send({ street: 'Sans épingle' })).status, 400)

  // Choisir par défaut, puis déplacer l'épingle
  const def = await request(app).patch(`/api/v1/users/me/addresses/${far.body.id}`).set(h).send({ isDefault: true })
  assert.equal(def.body.isDefault, true)
  let list = (await request(app).get('/api/v1/users/me/addresses').set(h)).body
  assert.deepEqual(list.map((a) => [a.label, a.isDefault]), [['Famille', true], ['Maison', false]])
  const moved = await request(app).patch(`/api/v1/users/me/addresses/${far.body.id}`).set(h).send({ ...GOMBE_OTHER, street: 'Bd du 30 Juin' })
  assert.equal(moved.body.commune, 'Gombe')
  assert.equal(moved.body.deliverable, true)

  // Un autre client n'y a pas accès
  const other = await auth(await signUp('autre@exemple.com'))
  assert.equal((await request(app).patch(`/api/v1/users/me/addresses/${home.body.id}`).set(other).send({ label: 'X' })).status, 404)
  assert.equal((await request(app).delete(`/api/v1/users/me/addresses/${home.body.id}`).set(other)).status, 404)
  assert.deepEqual((await request(app).get('/api/v1/users/me/addresses').set(other)).body, [])

  // Supprimer l'adresse par défaut : la plus récente prend sa place
  assert.equal((await request(app).delete(`/api/v1/users/me/addresses/${far.body.id}`).set(h)).status, 200)
  list = (await request(app).get('/api/v1/users/me/addresses').set(h)).body
  assert.deepEqual(list.map((a) => [a.label, a.isDefault]), [['Maison', true]])
})

test('10 adresses au maximum', async () => {
  const user = await signUp('dix@exemple.com')
  const h = await auth(user)
  for (let i = 0; i < 10; i++) {
    const r = await request(app).post('/api/v1/users/me/addresses').set(h).send({ street: `Adresse ${i}`, lat: GOMBE.lat + i * 0.0005, lng: GOMBE.lng })
    assert.equal(r.status, 201)
  }
  const full = await request(app).post('/api/v1/users/me/addresses').set(h).send({ street: 'Une de trop', ...GOMBE })
  assert.equal(full.status, 409)
  assert.equal(full.body.error.code, 'TOO_MANY_ADDRESSES')
})

test('commande d’un client connecté : son adresse est retenue, sans doublon au même endroit', async () => {
  const user = await signUp('fidele@exemple.com', 'Fidèle')
  await orders.placeOrder(user, checkout({ street: '25 Av. de la Justice', landmark: 'portail bleu', ...GOMBE }))
  await orders.placeOrder(user, checkout({ street: '25 Av. de la Justice (2e étage)', landmark: 'portail bleu', ...GOMBE_NEAR }))
  await orders.placeOrder(user, checkout({ street: 'Bd du 30 Juin', ...GOMBE_OTHER }))
  await orders.placeOrder(user, checkout(undefined, { mode: 'retrait' })) // retrait : rien à retenir
  const list = (await request(app).get('/api/v1/users/me/addresses').set(await auth(user))).body
  assert.equal(list.length, 2)
  assert.ok(list.some((a) => a.street === '25 Av. de la Justice (2e étage)' && a.isDefault))
  assert.ok(list.some((a) => a.street === 'Bd du 30 Juin' && !a.isDefault))
  // Commande sans compte : rien n'est retenu
  const before = (await db.query('select count(*)::int as n from public.addresses')).rows[0].n
  await orders.placeOrder(null, checkout({ street: 'Av. du Port', ...GOMBE }))
  assert.equal((await db.query('select count(*)::int as n from public.addresses')).rows[0].n, before)
})
