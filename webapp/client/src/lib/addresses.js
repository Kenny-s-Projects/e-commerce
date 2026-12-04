import { api } from './api.js'

// Adresses enregistrées du client connecté (API : /users/me/addresses)
export const listAddresses = () => api.get('/users/me/addresses')
export const createAddress = (a) => api.post('/users/me/addresses', a)
export const updateAddress = (id, a) => api.patch(`/users/me/addresses/${id}`, a)
export const deleteAddress = (id) => api.del(`/users/me/addresses/${id}`)

/** Zones de livraison ouvertes (Paramètres › Livraison), pour la carte */
export const deliveryZones = () =>
  api.get('/settings/public', undefined, { auth: false }).then((s) => s?.delivery?.zones ?? [])

/** Adresse enregistrée → valeur de la carte (AddressPicker) */
export const toPlace = (a) => ({ street: a.street ?? '', lat: a.lat, lng: a.lng, placeId: a.placeId ?? null, source: a.source ?? 'carte', accuracy: null })
