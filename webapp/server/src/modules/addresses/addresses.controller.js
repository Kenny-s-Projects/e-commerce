import * as service from './addresses.service.js'

export const list = async (req, res) => res.json(await service.list(req.user))
export const create = async (req, res) => res.status(201).json(await service.create(req.user, req.valid.body))
export const update = async (req, res) => res.json(await service.update(req.user, req.valid.params.id, req.valid.body))
export const remove = async (req, res) => res.json(await service.remove(req.user, req.valid.params.id))
