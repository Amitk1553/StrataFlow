import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { ApiError } from '../../middleware/errors.js';

const dummyHash = bcrypt.hashSync(randomBytes(32).toString('hex'), 12);
const issuer = 'strataflow-api';
export const identity = { id: true, email: true, role: true, organisationId: true };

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
