#!/usr/bin/env node

/* eslint-disable no-console -- reports what it deleted to the terminal */

// Deletes the MongoDB database and, when storage is enabled, the bucket that a worktree's .env names, which
// `scripts/worktree.sh remove` has checked are the ones derived from the worktree's branch. Either may never
// have been created, when the api never started in the worktree.

import {
  DeleteBucketCommand,
  DeleteObjectsCommand,
  NoSuchBucket,
  paginateListObjectsV2,
  S3Client
} from '@aws-sdk/client-s3';
import { $BooleanLike, $UrlLike } from '@douglasneuroinformatics/libjs';
import { MongoClient } from 'mongodb';
import { z } from 'zod/v4';

// Only a worktree's names contain -wt-, so no other checkout's data can be named here
const $WorktreeName = z.string().regex(/-wt-/, 'Expected the name of a worktree, which contains -wt-');

const $Env = z.object({
  MONGO_DEV_DATABASE_NAME: $WorktreeName,
  MONGO_DIRECT_CONNECTION: $BooleanLike.optional(),
  MONGO_REPLICA_SET: z.string().optional(),
  MONGO_RETRY_WRITES: $BooleanLike.optional(),
  MONGO_URI: $UrlLike,
  MONGO_WRITE_CONCERN: z.string().optional(),
  STORAGE_ACCESS_KEY: z.string().optional(),
  STORAGE_BUCKET: $WorktreeName,
  STORAGE_ENABLED: $BooleanLike.optional(),
  STORAGE_ENDPOINT: z.url().optional(),
  STORAGE_REGION: z.string().optional(),
  STORAGE_SECRET_KEY: z.string().optional()
});

// A blank line in .env is an unset variable, as libnest's parseEnv reads it for the api
const env = $Env.parse(Object.fromEntries(Object.entries(process.env).filter(([, value]) => value)));

function required(value: string | undefined, name: string): string {
  if (!value) {
    throw new Error(`Expected ${name} to be set in .env when STORAGE_ENABLED is true`);
  }
  return value;
}

async function dropDatabase(): Promise<void> {
  // The options src/core/prisma.ts adds to the api's connection string
  const options = {
    directConnection: env.MONGO_DIRECT_CONNECTION,
    replicaSet: env.MONGO_REPLICA_SET,
    retryWrites: env.MONGO_RETRY_WRITES,
    w: env.MONGO_WRITE_CONCERN
  };
  const url = new URL(env.MONGO_URI);
  for (const [key, value] of Object.entries(options)) {
    if (value) {
      url.searchParams.append(key, String(value));
    }
  }
  const client = new MongoClient(url.href);
  try {
    await client.db(env.MONGO_DEV_DATABASE_NAME).dropDatabase();
  } finally {
    await client.close();
  }
  console.log(`Dropped database ${env.MONGO_DEV_DATABASE_NAME}`);
}

async function dropBucket(): Promise<void> {
  const bucket = env.STORAGE_BUCKET;
  const client = new S3Client({
    credentials: {
      accessKeyId: required(env.STORAGE_ACCESS_KEY, 'STORAGE_ACCESS_KEY'),
      secretAccessKey: required(env.STORAGE_SECRET_KEY, 'STORAGE_SECRET_KEY')
    },
    endpoint: required(env.STORAGE_ENDPOINT, 'STORAGE_ENDPOINT'),
    forcePathStyle: true,
    region: env.STORAGE_REGION
  });
  try {
    for await (const page of paginateListObjectsV2({ client }, { Bucket: bucket })) {
      const objects = page.Contents?.map(({ Key }) => ({ Key })) ?? [];
      if (objects.length > 0) {
        await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: objects } }));
      }
    }
    await client.send(new DeleteBucketCommand({ Bucket: bucket }));
    console.log(`Deleted bucket ${bucket}`);
  } catch (error) {
    if (!(error instanceof NoSuchBucket)) {
      throw error;
    }
  }
}

await dropDatabase();
if (env.STORAGE_ENABLED) {
  await dropBucket();
}
