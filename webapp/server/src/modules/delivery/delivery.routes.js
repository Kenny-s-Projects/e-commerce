import { Router } from 'express'
import { validate } from '../../middlewares/validate.js'
import * as controller from './delivery.controller.js'
import { checkQuery } from './delivery.schemas.js'

// Zones de livraison (public : le checkout s'en sert avant la commande, sans compte)
export const deliveryRoutes = Router()

deliveryRoutes.get('/check', validate({ query: checkQuery }), controller.check) // ?lat=&lng= → livrable, commune, frais
