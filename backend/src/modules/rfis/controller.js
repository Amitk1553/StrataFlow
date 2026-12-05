import { listRfis, getRfi, rfiHistory } from './service.js';
import { createDraft, changeRevision } from './workflow.js';
import { createBody, decisionBody, editBody, rfiId, revisionNo, scheduleBody, versionBody } from './validation.js';
import { ApiError } from '../../middleware/errors.js';

export function rfiControllers(prisma) {
  function parse(schema, value) {
    const result = schema.safeParse(value);
    if (!result.success) throw new ApiError(400, 'INVALID_INPUT', result.error.issues[0].message);
    return result.data;
  }
  function change(action, schema) {
    return async (req, res) => {
      const data = await changeRevision(prisma, req.user, req.pkg, parse(rfiId, req.params.id),
        parse(revisionNo, req.params.revisionNo), action, parse(schema, req.body));
      res.json({ success: true, data });
    };
  }
  return {
    create: async (req, res) => {
      const data = await createDraft(prisma, req.user, req.pkg, parse(createBody, req.body));
      res.status(201).json({ success: true, data });
    },
    edit: change('EDIT', editBody),
    submit: change('SUBMIT', versionBody),
    schedule: change('SCHEDULE', scheduleBody),
    inspect: change('INSPECT', versionBody),
    decide: change('DECIDE', decisionBody),
    list: async (req, res) => res.json({ success: true, data: await listRfis(prisma, req.user, req.pkg.id) }),
    history: async (req, res) => res.json({ success: true, data: await rfiHistory(prisma, req.user, req.pkg.id, parse(rfiId, req.params.id)) }),
    detail: async (req, res) => {
      const id = rfiId.safeParse(req.params.id);
      if (!id.success) throw new ApiError(400, 'INVALID_INPUT', 'Invalid RFI id.');
      res.json({ success: true, data: await getRfi(prisma, req.user, req.pkg.id, id.data) });
    }
  };
}
