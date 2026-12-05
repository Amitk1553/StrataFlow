import { z } from 'zod';
export const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).refine(value => Buffer.byteLength(value) <= 72)
});

export const registration = credentials.extend({
  password: z.string().min(8).refine(value => Buffer.byteLength(value) <= 72)
});
