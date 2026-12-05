import { credentials } from './validation.js';
import { login } from './service.js';
import { ApiError } from '../../middleware/errors.js';

export function loginController(prisma, secret) {
  return async (req, res) => {
    const result = credentials.safeParse(req.body);
    if (!result.success) throw new ApiError(400, 'INVALID_INPUT', 'Provide an email and password.');
    const data = await login(prisma, secret, result.data);
    res.set('Cache-Control', 'no-store').json({ success: true, data });
  };
}
