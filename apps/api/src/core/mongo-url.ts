// Imported by `scripts/drop-worktree-data.ts` under plain Node as well as by the api, so it holds no decorators,
// path aliases or runtime imports.

import type { $MongoEnv } from '@douglasneuroinformatics/libnest';
import type { z } from 'zod/v4';

/** The URL of database `databaseName` on the MongoDB instance the `MONGO_*` variables describe */
export function buildMongoUrl(env: z.infer<typeof $MongoEnv>, databaseName: string): URL {
  const url = new URL(`${env.MONGO_URI.href}/${databaseName}`);
  const params = {
    directConnection: env.MONGO_DIRECT_CONNECTION,
    replicaSet: env.MONGO_REPLICA_SET,
    retryWrites: env.MONGO_RETRY_WRITES,
    w: env.MONGO_WRITE_CONCERN
  };
  for (const [key, value] of Object.entries(params)) {
    if (value) {
      url.searchParams.append(key, String(value));
    }
  }
  return url;
}
