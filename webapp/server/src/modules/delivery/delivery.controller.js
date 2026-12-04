import * as service from './delivery.service.js'

export const check = async (req, res) => res.json(await service.checkPoint(req.valid.query.lat, req.valid.query.lng))
