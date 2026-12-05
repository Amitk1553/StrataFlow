import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { ApiError } from '../../middleware/errors.js';

const dummyHash = bcrypt.hashSync(randomBytes(32).toString('hex'), 12);
const issuer = 'strataflow-api';
export const identity = { id: true, email: true, role: true, organisationId: true };

export async function register(prisma, { email, password }) {
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    return await prisma.$transaction(async tx => {
      const user = await tx.user.create({ select: identity, data: { email, passwordHash, role: 'CONTRACTOR',
        organisation: { create: { name: 'Independent contractor ' + randomBytes(10).toString('hex') } } } });
      await tx.auditLog.create({ data: { actorId: user.id, entity: 'user', entityId: String(user.id),
        action: 'REGISTER', newValue: user } });
      return user;
    });
  } catch (err) {
    if (err.code === 'P2002') throw new ApiError(409, 'ACCOUNT_EXISTS', 'An account with that email already exists. Sign in to continue.');
    throw err;
  }
}

export async function login(prisma, secret, { email, password }) {
  const user = await prisma.user.findUnique({ where: { email } });
  const matches = await bcrypt.compare(password, user?.passwordHash ?? dummyHash);
  if (!user || !matches) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  const token = jwt.sign({ version: user.sessionVersion }, secret, { subject: String(user.id), algorithm: 'HS256', issuer, expiresIn: '1h' });
  return { token };
}

export function tokenSession(token, secret) {
  const payload = jwt.verify(token, secret, { algorithms: ['HS256'], issuer });
  return { id: Number(payload.sub), version: payload.version ?? 0 };
}
