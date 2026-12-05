import { credentials, registration } from './validation.js';
import { login, register } from './service.js';
import { ApiError } from '../../middleware/errors.js';

export function registerController(prisma) {
  return async (req, res) => {
    const input = registration.safeParse(req.body);
    if (!input.success) throw new ApiError(400, 'INVALID_INPUT', 'Enter a valid email and a password of at least 8 characters and at most 72 bytes.');
    const user = await register(prisma, input.data);
    res.status(201).set('Cache-Control', 'no-store').json({ success: true, data: user });
  };
}

export function loginController(prisma, secret) {
  return async (req, res) => {
    const result = credentials.safeParse(req.body);
    if (!result.success) throw new ApiError(400, 'INVALID_INPUT', 'Provide an email and password.');
    const data = await login(prisma, secret, result.data);
    res.set('Cache-Control', 'no-store').json({ success: true, data });
  };
}
