import { ApiError } from './errors.js';
import { identity, tokenSession } from '../modules/auth/service.js';

export function authenticate(prisma, secret) {
  return async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const token = /^Bearer (\S+)$/i.exec(req.get('authorization') ?? '')?.[1];
    let session;
    try {
      session = tokenSession(token, secret);
    } catch {
      throw new ApiError(401, 'UNAUTHENTICATED', 'A valid login is required.');
    }
    const user = await prisma.user.findUnique({ where: { id: session.id }, select: { ...identity, sessionVersion: true } });
    if (!user || user.sessionVersion !== session.version) throw new ApiError(401, 'UNAUTHENTICATED', 'A new login is required.');
    req.user = user;
    next();
  };
}

export function requireRoles(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.user.role)) throw new ApiError(403, 'FORBIDDEN', 'Your role cannot access this resource.');
    next();
  };
}

export function requireMembership(prisma) {
  return async (req, _res, next) => {
    req.pkg = await prisma.package.findFirst({
      where: { code: req.params.code, members: { some: { userId: req.user.id } } },
      select: { id: true, code: true, lengthM: true }
    });
    if (!req.pkg) throw new ApiError(404, 'NOT_FOUND', 'Package not found.');
    next();
  };
}
