import { z } from 'zod';

const baseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  CORS_ALLOWED_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean)
    )
});

const supabaseSchema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1)
});

function loadEnv() {
  const base = baseSchema.parse(process.env);
  const required = base.NODE_ENV === 'production';
  const supabase = required
    ? supabaseSchema.parse(process.env)
    : supabaseSchema.partial().parse(process.env);

  if (required && !supabase.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required in production');
  }

  return { ...base, ...supabase };
}

export type Env = z.infer<typeof baseSchema> & Partial<z.infer<typeof supabaseSchema>>;

export const env: Env = loadEnv();
