import { z } from 'zod'
import { lat, lng } from '../delivery/delivery.schemas.js'

const text = (max) => z.string().trim().max(max)

// Une adresse enregistrée : le texte et le point de la carte (épingle obligatoire)
export const addressBody = z.object({
  label: text(40).optional(),                       // « Maison », « Bureau »…
  street: text(200).min(2, 'Adresse obligatoire'),
  quartier: text(80).optional(),
  landmark: text(200).optional(),                   // repère pour le livreur
  lat,
  lng,
  placeId: text(300).optional(),
  source: z.enum(['suggestion', 'carte', 'gps']).optional(),
  isDefault: z.boolean().optional(),
})
export const updateBody = addressBody.partial()
export const idParams = z.object({ id: z.uuid() })
