import { z } from 'zod';

const schema = z.object({
  PORT: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(65535)).default(3000),
  CLIENT_ORIGIN: z.url({ protocol: /^https?$/ }).transform((value) => new URL(value).origin)
    .default('http://127.0.0.1:5173'),
  MONGODB_URI: z.string().trim().regex(/^mongodb(?:\+srv)?:\/\/\S+$/),
});

export function readConfig(env = process.env) {
  const result = schema.safeParse(env);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.'));
    throw new Error(`Invalid or missing environment settings: ${fields.join(', ')}`);
  }

  return result.data;
}
