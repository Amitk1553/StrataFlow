import { listRfis, getRfi } from './service.js';
import { rfiId } from './validation.js';
import { ApiError } from '../../middleware/errors.js';

export function rfiControllers(prisma) {
  return {
    list: async (req, res) => res.json({ success: true, data: await listRfis(prisma, req.user, req.pkg.id) }),
    detail: async (req, res) => {
      const id = rfiId.safeParse(req.params.id);
      if (!id.success) throw new ApiError(400, 'INVALID_INPUT', 'Invalid RFI id.');
      res.json({ success: true, data: await getRfi(prisma, req.user, req.pkg.id, id.data) });
    }
  };
}
