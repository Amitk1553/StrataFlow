import { z } from 'zod';

const databaseUrl = z.url({ protocol: /^postgres(?:ql)?$/ }).refine(value => {
  const url = URL.parse(value);
  return Boolean(url?.hostname && url.pathname.length > 1);
}, 'A database name and host are required');

const settings = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: databaseUrl,
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  CORS_ORIGIN: z.url({ protocol: /^https?$/ }).optional(),
  JWT_SECRET: z.string().min(32).optional()
}).refine(env => env.NODE_ENV !== 'production' || Boolean(env.JWT_SECRET), {
  path: ['JWT_SECRET'], message: 'Production requires a signing secret.'
});

export function readEnv(source) {
  const result = settings.safeParse(source);
  if (!result.success) {
    const fields = result.error.issues.map(issue => issue.path.join('.'));
    throw new Error(`Invalid environment settings: ${[...new Set(fields)].join(', ')}`);
  }
  return result.data;
}
