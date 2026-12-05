import { z } from 'zod';
import { credentials } from '../auth/validation.js';
const id = z.int().positive().max(2147483647);
const ids = z.array(id).refine(list => new Set(list).size === list.length, 'IDs must be distinct.');
export const packageInput = z.strictObject({ code: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/), memberIds: ids.default([]) });
export const membershipInput = z.strictObject({ memberIds: ids });
export const orderInput = z.strictObject({ layerIds: ids.length(6) });
export const userInput = credentials.extend({
  role: z.enum(['ADMIN', 'CONTRACTOR', 'PROJECT_MANAGER', 'ENGINEER']), organisationId: id.nullable().optional()
});
export const userChanges = userInput.partial().refine(data => Object.keys(data).length > 0, 'Provide at least one field.');
