import { z } from 'zod'
import { lat, lng } from '../delivery/delivery.schemas.js'

export const PROVIDERS = ['M-Pesa', 'Orange Money', 'Airtel Money']

// Corps attendu pour POST /api/v1/orders (le checkout du site).
// Carte : aucune donnée de carte ne passe par notre API, elle sera saisie chez le prestataire de paiement.
export const createOrderBody = z
  .object({
    customer: z.object({
      name: z.string().trim().min(2, 'Nom obligatoire'),
      phone: z.string().trim().regex(/^\+?[0-9 ]{8,20}$/, 'Téléphone invalide'),
      // Obligatoire (connecté ou non) : la confirmation, avec le numéro et le lien de suivi, part à cette adresse
      email: z.string('E-mail obligatoire').trim().toLowerCase().min(1, 'E-mail obligatoire').pipe(z.email('E-mail invalide')),
    }),
    mode: z.enum(['livraison', 'retrait']),
    address: z
      .object({
        // Commune : envoyée par le site, mais le serveur la déduit toujours du point (lat, lng)
        commune: z.string().trim().max(80).optional(),
        quartier: z.string().trim().max(80).optional(),
        street: z.string().trim().min(2, 'Adresse obligatoire').max(200),
        landmark: z.string().trim().max(200).optional(),
        // Point de la carte (épingle) : obligatoire pour une livraison
        lat: lat.optional(),
        lng: lng.optional(),
        placeId: z.string().trim().max(300).optional(),
        source: z.enum(['suggestion', 'carte', 'gps']).optional(),
        accuracy: z.number().min(0).max(100000).optional(), // précision GPS en mètres (« Me localiser »)
      })
      .optional(),
    paymentMethod: z.enum(['mobile_money', 'carte'], 'Moyen de paiement : mobile_money ou carte'),
    provider: z.enum(PROVIDERS).optional(),
    payerPhone: z.string().trim().regex(/^\+?[0-9 ]{8,20}$/, 'Numéro mobile money invalide').optional(),
    note: z.string().trim().max(500).optional(),
    items: z
      .array(
        z.object({
          variantId: z.uuid('Article invalide'),
          quantity: z.number().int().min(1).max(50),
          giftMessage: z.string().trim().max(120).optional(),
        }),
      )
      .min(1, 'Panier vide')
      .max(50),
  })
  .superRefine((o, ctx) => {
    if (o.mode === 'livraison' && !o.address)
      ctx.addIssue({ code: 'custom', path: ['address'], message: 'Adresse de livraison obligatoire' })
    else if (o.mode === 'livraison' && (o.address.lat == null || o.address.lng == null))
      ctx.addIssue({ code: 'custom', path: ['address'], message: 'Placez l’épingle sur la carte : elle est obligatoire pour la livraison' })
    if (o.paymentMethod === 'mobile_money' && !o.provider)
      ctx.addIssue({ code: 'custom', path: ['provider'], message: 'Opérateur mobile money obligatoire' })
    if (o.paymentMethod === 'mobile_money' && !o.payerPhone)
      ctx.addIssue({ code: 'custom', path: ['payerPhone'], message: 'Numéro mobile money obligatoire' })
  })

export const orderParams = z.object({ id: z.uuid() })
export const cancelBody = z.object({ reason: z.string().trim().max(300).optional() }).optional()
export const mineQuery = z.object({ tab: z.enum(['en_attente', 'en_cours', 'refusees', 'terminees']).optional() })

export const listQuery = z.object({
  tab: z.enum(['en_attente', 'en_cours', 'refusees', 'terminees']).optional(),
  search: z.string().trim().max(60).optional(),
  date: z.enum(['today', 'all']).default('all'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

// Suivi sans compte : numéro de commande + téléphone utilisé à la commande
export const trackParams = z.object({ number: z.string().trim().regex(/^KC-\d{4,}$/i, 'Numéro de commande invalide') })
export const trackQuery = z.object({ phone: z.string().trim().min(8, 'Téléphone obligatoire') })
