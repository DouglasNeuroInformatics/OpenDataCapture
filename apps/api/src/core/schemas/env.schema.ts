import { $BooleanLike, $NumberLike, $UrlLike } from '@douglasneuroinformatics/libjs';
import { $BaseEnv, $MongoEnv } from '@douglasneuroinformatics/libnest';
import { z } from 'zod/v4';

export type $Env = z.infer<typeof $Env>;
export const $Env = $BaseEnv
  .omit({ API_PORT: true })
  .extend($MongoEnv.shape)
  .extend({
    API_DEV_SERVER_PORT: $NumberLike.pipe(z.number().int().nonnegative()).optional(),
    // Both are capped where the limits stood before tokens could be renewed: no token outlives the
    // hour one always lasted, and no chain of renewals outlives what was accepted when they were added.
    AUTH_ABSOLUTE_TIMEOUT_HOURS: $NumberLike.pipe(z.number().int().min(1).max(12)).default(12),
    AUTH_IDLE_TIMEOUT_MINUTES: $NumberLike.pipe(z.number().int().min(5).max(60)).default(15),
    GATEWAY_API_KEY: z.string().min(32),
    GATEWAY_DEV_SERVER_PORT: $NumberLike.pipe(z.number().positive().int()).optional(),
    GATEWAY_ENABLED: $BooleanLike,
    GATEWAY_INTERNAL_NETWORK_URL: $UrlLike.optional(),
    GATEWAY_REFRESH_INTERVAL: $NumberLike.pipe(z.number().positive().int()),
    GATEWAY_SITE_ADDRESS: $UrlLike.optional(),
    GITHUB_TOKEN: z.string().min(1).optional(),
    MONGO_DEV_DATABASE_NAME: z.string().min(1).optional(),
    PASSWORD_BREACH_CHECK_ENABLED: $BooleanLike.default(true),
    // Optional so that an instance set up before it existed still starts; SetupService refuses setup without it.
    SETUP_TOKEN: z.string().min(32).optional(),
    STORAGE_ACCESS_KEY: z.string().min(1).optional(),
    STORAGE_BUCKET: z.string().min(1).optional(),
    STORAGE_ENABLED: $BooleanLike.optional(),
    STORAGE_ENDPOINT: z.url().optional(),
    STORAGE_PUBLIC_ENDPOINT: z.url().optional(),
    STORAGE_REGION: z.string().optional(),
    STORAGE_SECRET_KEY: z.string().min(1).optional()
  })
  .transform((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      if (!env.GATEWAY_SITE_ADDRESS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'GATEWAY_SITE_ADDRESS must be defined in production'
        });
      }
    } else if (env.NODE_ENV === 'development') {
      if (!env.API_DEV_SERVER_PORT) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'API_DEV_SERVER_PORT must be defined in development'
        });
      }
    }
    if (env.STORAGE_ENABLED) {
      for (const key of ['STORAGE_ACCESS_KEY', 'STORAGE_BUCKET', 'STORAGE_ENDPOINT', 'STORAGE_SECRET_KEY'] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `${key} must be defined when STORAGE_ENABLED is true`,
            path: [key]
          });
        }
      }
    }
    if (env.HASH_PEPPER !== undefined && env.HASH_PEPPER === env.SECRET_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'HASH_PEPPER must not be the same value as SECRET_KEY',
        path: ['HASH_PEPPER']
      });
    }
    return { ...env, API_PORT: env.API_DEV_SERVER_PORT ?? 80 };
  });
