import { Router } from 'express'
import { requireAuth } from '../../middlewares/auth.js'
import { validate } from '../../middlewares/validate.js'
import * as controller from './addresses.controller.js'
import { addressBody, idParams, updateBody } from './addresses.schemas.js'

// Adresses enregistrées du client connecté (/api/v1/users/me/addresses)
export const addressesRoutes = Router()

addressesRoutes.use(requireAuth)
addressesRoutes.get('/', controller.list)                                                              // mes adresses (par défaut d'abord)
addressesRoutes.post('/', validate({ body: addressBody }), controller.create)                           // ajouter (10 au maximum)
addressesRoutes.patch('/:id', validate({ params: idParams, body: updateBody }), controller.update)     // modifier, ou choisir par défaut
addressesRoutes.delete('/:id', validate({ params: idParams }), controller.remove)
