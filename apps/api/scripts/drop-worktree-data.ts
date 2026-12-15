#!/usr/bin/env node

/* eslint-disable no-console -- reports what it deleted, or why it refused, to the terminal */

// Deletes a worktree's MongoDB database and, when storage is enabled, its bucket. `scripts/worktree.sh remove`
// passes the worktree's .env and the names derived from its branch, and nothing is deleted unless that file
// names exactly those. It reads the file itself, since `node --env-file` lets a variable the shell already
// holds win over the file. Either may never have been created, when the api never started in the worktree.
//
//   drop-worktree-data.ts <env-file> <database> <bucket>

import * as fs from 'node:fs';
import * as util from 'node:util';

import {
  DeleteBucketCommand,
  DeleteObjectsCommand,
  NoSuchBucket,
  paginateListObjectsV2,
  S3Client
} from '@aws-sdk/client-s3';
import { $BooleanLike } from '@douglasneuroinformatics/libjs';
import { $MongoEnv } from '@douglasneuroinformatics/libnest';
import { MongoClient } from 'mongodb';
import { z } from 'zod/v4';

import { buildMongoUrl } from '../src/core/mongo-url.ts';

// Only a worktree's names contain -wt-, so no other checkout's data can be named here
const $WorktreeName = z.string().regex(/-wt-/, 'Expected the name of a worktree, which contains -wt-');

const [envFile, database, bucket] = z.tuple([z.string(), $WorktreeName, $WorktreeName]).parse(process.argv.slice(2));

const ownName = (name: string) => {
  return z.literal(name, {
    error: (issue) => `Expected ${name}, derived from this worktree's branch, but .env has ${String(issue.input)}`
  });
};

const $Env = $MongoEnv
  .extend({
    MONGO_DEV_DATABASE_NAME: ownName(database),
    STORAGE_ACCESS_KEY: z.string().optional(),
    STORAGE_BUCKET: ownName(bucket),
    STORAGE_ENABLED: $BooleanLike.optional(),
    STORAGE_ENDPOINT: z.url().optional(),
    STORAGE_REGION: z.string().optional(),
    STORAGE_SECRET_KEY: z.string().optional()
  })
  .transform((env, ctx) => {
    if (!env.STORAGE_ENABLED) {
      return { ...env, storage: null };
    }
    if (!env.STORAGE_ACCESS_KEY || !env.STORAGE_ENDPOINT || !env.STORAGE_SECRET_KEY) {
      ctx.addIssue({
        code: 'custom',
        message: 'STORAGE_ACCESS_KEY, STORAGE_ENDPOINT and STORAGE_SECRET_KEY must be set when STORAGE_ENABLED is true'
      });
      return z.NEVER;
    }
    const storage = {
      accessKeyId: env.STORAGE_ACCESS_KEY,
      endpoint: env.STORAGE_ENDPOINT,
      region: env.STORAGE_REGION,
      secretAccessKey: env.STORAGE_SECRET_KEY
    };
    return { ...env, storage };
  });

// A blank line in .env is an unset variable, as libnest's parseEnv reads it for the api
const parsed = $Env.safeParse(
  Object.fromEntries(Object.entries(util.parseEnv(fs.readFileSync(envFile, 'utf8'))).filter(([, value]) => value))
);
if (!parsed.success) {
  console.error(`Nothing was deleted. ${envFile}:\n${z.prettifyError(parsed.error)}`);
  process.exit(1);
}
const env = parsed.data;

const mongo = new MongoClient(buildMongoUrl(env, database).href);
try {
  await mongo.db(database).dropDatabase();
} finally {
  await mongo.close();
}
console.log(`Dropped database ${database}`);

if (env.storage) {
  const s3 = new S3Client({
    credentials: { accessKeyId: env.storage.accessKeyId, secretAccessKey: env.storage.secretAccessKey },
    endpoint: env.storage.endpoint,
    forcePathStyle: true,
    region: env.storage.region
  });
  try {
    for await (const page of paginateListObjectsV2({ client: s3 }, { Bucket: bucket })) {
      const objects = page.Contents?.map(({ Key }) => ({ Key })) ?? [];
      if (objects.length > 0) {
        await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: objects } }));
      }
    }
    await s3.send(new DeleteBucketCommand({ Bucket: bucket }));
    console.log(`Deleted bucket ${bucket}`);
  } catch (error) {
    if (!(error instanceof NoSuchBucket)) {
      throw error;
    }
  }
}
