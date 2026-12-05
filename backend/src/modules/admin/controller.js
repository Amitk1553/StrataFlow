import { ApiError } from '../../middleware/errors.js';
import { rfiId } from '../rfis/validation.js';
import { identity } from '../auth/service.js';
import { listPackages, createPackage, setMembers, orderLayers, saveUser } from './service.js';
import { packageInput, membershipInput, orderInput, userInput, userChanges } from './validation.js';

function parse(schema, value) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ApiError(400, 'INVALID_INPUT', parsed.error.issues[0].message);
  return parsed.data;
}
function reply(operation, status = 200) {
  return async (req, res) => res.status(status).json({ success: true, data: await operation(req) });
}
export function adminControllers(prisma) {
  return {
    packages: reply(req => listPackages(prisma, req.user)),
    createPackage: reply(req => createPackage(prisma, req.user, parse(packageInput, req.body)), 201),
    members: reply(req => setMembers(prisma, req.user, req.pkg, parse(membershipInput, req.body).memberIds)),
    layers: reply(() => prisma.layer.findMany({ orderBy: { position: 'asc' } })),
    order: reply(req => orderLayers(prisma, req.user, parse(orderInput, req.body).layerIds)),
    users: reply(() => prisma.user.findMany({ select: identity, orderBy: { email: 'asc' } })),
    organisations: reply(() => prisma.organisation.findMany({ orderBy: { name: 'asc' } })),
    createUser: reply(req => saveUser(prisma, req.user, parse(userInput, req.body)), 201),
    updateUser: reply(req => saveUser(prisma, req.user, parse(userChanges, req.body), parse(rfiId, req.params.id)))
  };
}
