import { z } from 'zod';
export const rfiId = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().max(2147483647));
