import { z } from 'zod'

// Un point sur la carte (Kinshasa est vers -4,3 / 15,3 ; on accepte tout point valide sur Terre)
export const lat = z.coerce.number('Latitude invalide').min(-90, 'Latitude invalide').max(90, 'Latitude invalide')
export const lng = z.coerce.number('Longitude invalide').min(-180, 'Longitude invalide').max(180, 'Longitude invalide')

export const checkQuery = z.object({ lat, lng })
