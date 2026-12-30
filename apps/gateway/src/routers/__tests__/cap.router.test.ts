import type { Server } from 'node:http';
import { gzipSync } from 'node:zlib';

import type Cap from '@cap.js/server';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { errorHandlerMiddleware } from '@/middleware/error-handler.middleware';
import { generateToken } from '@/utils/auth';

import { capRouter } from '../cap.router';

const { cap, prisma } = vi.hoisted(() => ({
  cap: {
    createChallenge: vi.fn<Cap['createChallenge']>(),
    redeemChallenge: vi.fn<Cap['redeemChallenge']>(),
    validateToken: vi.fn<Cap['validateToken']>()
  },
  prisma: { remoteAssignmentModel: { findFirst: vi.fn() } }
}));

const challenge = { challenge: { c: 1, d: 4, s: 2 }, expires: 1_000, token: 'challenge-token' };

vi.mock('@/config', () => ({ config: { apiKey: 'k'.repeat(32) } }));
vi.mock('@/lib/cap', () => ({ cap }));
vi.mock('@/lib/prisma', () => ({ prisma }));
vi.mock('@/logger', () => ({ logger: { error: vi.fn() } }));

let baseUrl: string;
let server: Server;

function post(path: string, body: unknown) {
  return fetch(`${baseUrl}${path}`, {
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST'
  });
}

/** Each is valid but for its size: over the ten kilobytes these routes parse, where the widget sends under one. */
const oversizedSolution = { solutions: Array.from({ length: 6000 }, () => 0), token: 'token' };
const oversizedVerification = { id: 'assignment-1', token: 't'.repeat(11_000) };

describe('capRouter', () => {
  beforeAll(async () => {
    const app = express();
    app.use('/api/auth', capRouter);
    app.use(errorHandlerMiddleware);
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    const address = server.address();
    if (typeof address !== 'object' || address === null) {
      throw new Error('Expected the test server to listen on a TCP port');
    }
    baseUrl = `http://127.0.0.1:${address.port}/api/auth`;
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('POST /challenge', () => {
    it('should respond with the challenge Cap resolves, not the pending promise, so the widget has a challenge to solve', async () => {
      cap.createChallenge.mockResolvedValueOnce(challenge);
      const response = await post('/challenge', {});
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(challenge);
    });

    it('should issue a challenge that expires in five minutes, so a stale challenge cannot be solved later', async () => {
      cap.createChallenge.mockResolvedValueOnce(challenge);
      await post('/challenge', {});
      expect(cap.createChallenge).toHaveBeenCalledWith({ challengeDifficulty: 4, expiresMs: 300_000 });
    });
  });

  describe('POST /redeem', () => {
    it('should reject a malformed solution without consulting Cap', async () => {
      const response = await post('/redeem', { solutions: 'not-an-array', token: 'token' });
      expect(response.status).toBe(400);
      expect(cap.redeemChallenge).not.toHaveBeenCalled();
    });

    it('should return the result of redeeming the solution with Cap', async () => {
      cap.redeemChallenge.mockResolvedValueOnce({ success: true, token: 'redeemed-token' });
      const response = await post('/redeem', { solutions: [1, 2, 3], token: 'token' });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ success: true, token: 'redeemed-token' });
      expect(cap.redeemChallenge).toHaveBeenCalledWith({ solutions: [1, 2, 3], token: 'token' });
    });
  });

  describe('POST /verify', () => {
    it('should reject a request without a token before validating anything', async () => {
      const response = await post('/verify', { id: 'assignment-1' });
      expect(response.status).toBe(400);
      expect(cap.validateToken).not.toHaveBeenCalled();
    });

    it('should refuse an invalid token without giving out one of its own, so a bot cannot submit', async () => {
      cap.validateToken.mockResolvedValueOnce({ success: false });
      const response = await post('/verify', { id: 'assignment-1', token: 'bad-token' });
      expect(response.status).toBe(403);
      expect(await response.json()).not.toHaveProperty('token');
    });

    it('should give out the token that authorizes submissions, which any later process of the gateway accepts', async () => {
      cap.validateToken.mockResolvedValueOnce({ success: true });
      // An hour past its expiry, which a page opened before it is still given to submit.
      prisma.remoteAssignmentModel.findFirst.mockResolvedValueOnce({
        completedAt: null,
        expiresAt: new Date(Date.now() - 60 * 60 * 1000),
        expiryTimeZone: 'UTC',
        id: 'assignment-1'
      });
      const response = await post('/verify', { id: 'assignment-1', token: 'good-token' });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ token: generateToken('assignment-1') });
      expect(cap.validateToken).toHaveBeenCalledWith('good-token');
    });

    it('should refuse to verify an assignment that no longer exists, rather than let a patient fill it in', async () => {
      cap.validateToken.mockResolvedValueOnce({ success: true });
      prisma.remoteAssignmentModel.findFirst.mockResolvedValueOnce(null);
      const response = await post('/verify', { id: 'missing', token: 'good-token' });
      expect(await response.json()).toMatchObject({ code: 'ASSIGNMENT_NOT_FOUND', statusCode: 404 });
    });
  });

  describe('request bodies', () => {
    it.each([
      ['/redeem', oversizedSolution],
      ['/verify', oversizedVerification]
    ])(
      'should refuse a body sent to %s that is larger than any the widget sends, so an anonymous request cannot have megabytes parsed',
      async (path, body) => {
        const response = await post(path, body);
        expect(response.status).toBe(413);
        expect(cap.redeemChallenge).not.toHaveBeenCalled();
        expect(cap.validateToken).not.toHaveBeenCalled();
      }
    );

    it('should hold a compressed body to the same size once inflated, so a few bytes cannot expand into megabytes to parse', async () => {
      const body = gzipSync(JSON.stringify(oversizedSolution));
      expect(body.byteLength).toBeLessThan(1000);
      const response = await fetch(`${baseUrl}/redeem`, {
        body,
        headers: { 'Content-Encoding': 'gzip', 'Content-Type': 'application/json' },
        method: 'POST'
      });
      expect(response.status).toBe(413);
      expect(cap.redeemChallenge).not.toHaveBeenCalled();
    });
  });
});
