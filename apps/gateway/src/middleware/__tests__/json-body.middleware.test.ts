import type { Server } from 'node:http';

import express from 'express';
import type { RequestHandler } from 'express';
import type { MockInstance } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { errorHandlerMiddleware } from '../error-handler.middleware';
import { createJsonBodyMiddleware } from '../json-body.middleware';

/** Not JSON. The parser's error carries it as `body`, and quotes all of it in its message and stack. */
const UNPARSABLE_BODY = 'private answers';

const openServers: Server[] = [];

/** Sends `body` as JSON to a route that parses it with `middleware` and answers with what was parsed. */
async function send(middleware: RequestHandler, body: string) {
  const app = express();
  app.post('/', middleware, (req, res) => {
    res.json(req.body);
  });
  app.use(errorHandlerMiddleware);
  const server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  openServers.push(server);
  const address = server.address();
  if (typeof address !== 'object' || address === null) {
    throw new Error('Expected the test server to listen on a TCP port');
  }
  return fetch(`http://127.0.0.1:${address.port}/`, {
    body,
    headers: { 'Content-Type': 'application/json' },
    method: 'POST'
  });
}

describe('createJsonBodyMiddleware', () => {
  let write: MockInstance<typeof process.stdout.write>;

  beforeEach(() => {
    // The logger is the real one, so that what it writes of an error is what is asserted on.
    write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    openServers.splice(0).forEach((server) => server.close());
    vi.restoreAllMocks();
  });

  it('should parse a JSON body within the limit, so the route reads what was sent', async () => {
    const response = await send(createJsonBodyMiddleware({ limit: '1kb' }), '{"score":1}');
    expect(await response.json()).toStrictEqual({ score: 1 });
  });

  it('should answer 413 to a body over the limit, so the sender is told that the request was at fault and not the gateway', async () => {
    const body = JSON.stringify({ text: 'x'.repeat(2000) });
    const response = await send(createJsonBodyMiddleware({ limit: '1kb' }), body);
    expect(await response.json()).toStrictEqual({ message: 'Invalid Request Body', statusCode: 413 });
  });

  it('should answer 400 to a body that is not JSON', async () => {
    const response = await send(createJsonBodyMiddleware({ limit: '1kb' }), UNPARSABLE_BODY);
    expect(await response.json()).toStrictEqual({ message: 'Invalid Request Body', statusCode: 400 });
  });

  it('should have none of a body that is not JSON written to the log, where every property of the error handled is written', async () => {
    await send(createJsonBodyMiddleware({ limit: '1kb' }), UNPARSABLE_BODY);
    const logged = write.mock.calls.map(([chunk]) => String(chunk)).join('');
    expect(logged).toContain('Invalid Request Body');
    expect(logged).not.toContain('private');
  });

  it('should answer 400 when the parser names no status for what it refuses, since that is still a fault in the request', async () => {
    vi.spyOn(express, 'json').mockReturnValueOnce((_req, _res, next) => next(new Error('refused')));
    const response = await send(createJsonBodyMiddleware({ limit: '1kb' }), '{}');
    expect(response.status).toBe(400);
  });
});
