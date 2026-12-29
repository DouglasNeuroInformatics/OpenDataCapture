import type { Server } from 'node:http';

import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { updateSetupState } from '@/lib/setup-state';
import type { RootProps } from '@/Root';

import { rootRouter } from '../root.router';

const { loadRoot, prisma } = vi.hoisted(() => ({
  loadRoot: vi.fn((props: unknown) => JSON.stringify(props)),
  prisma: { remoteAssignmentModel: { findFirst: vi.fn() } }
}));

vi.mock('@/lib/prisma', () => ({ prisma }));

const target = { bundle: 'export default {}', id: 'instrument-1', kind: 'FORM' };

let baseUrl: string;
let server: Server;

function storeAssignment(stored: {
  completedAt?: Date;
  encryptedData?: null | string;
  expiresAt?: Date;
  redirectUrl?: null | string;
  targetStringified?: string;
}) {
  prisma.remoteAssignmentModel.findFirst.mockResolvedValueOnce({
    completedAt: null,
    encryptedData: null,
    expiresAt: new Date(Date.now() + 60_000),
    expiryTimeZone: 'UTC',
    id: 'assignment-1',
    redirectUrl: null,
    targetStringified: JSON.stringify(target),
    ...stored
  });
}

async function getRootProps(path: string, headers?: { [key: string]: string }): Promise<RootProps> {
  const response = await fetch(`${baseUrl}${path}`, { headers });
  return response.json();
}

describe('rootRouter', () => {
  beforeAll(async () => {
    const app = express();
    app.use((_, res, next) => {
      res.locals.loadRoot = loadRoot;
      next();
    });
    app.use('/', rootRouter);
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    const address = server.address();
    if (typeof address !== 'object' || address === null) {
      throw new Error('Expected the test server to listen on a TCP port');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    updateSetupState({ activeLanguages: ['en', 'fr'] });
  });

  describe('GET /assignments/:id', () => {
    it('should explain an unknown assignment in a page of its own, since a patient who reopens an imported one lands here', async () => {
      prisma.remoteAssignmentModel.findFirst.mockResolvedValueOnce(null);
      const response = await fetch(`${baseUrl}/assignments/missing?lang=fr`);
      expect(response.status).toBe(404);
      expect(response.headers.get('Content-Type')).toMatch(/^text\/html/);
      expect(await response.json()).toEqual({
        activeLanguages: ['en', 'fr'],
        kind: 'unavailable',
        language: 'fr',
        reason: 'ASSIGNMENT_NOT_FOUND'
      });
    });

    it('should tell a patient who reopens a completed assignment so, rather than let them submit it twice', async () => {
      storeAssignment({ completedAt: new Date() });
      const response = await fetch(`${baseUrl}/assignments/assignment-1`);
      expect(response.status).toBe(409);
      expect(response.headers.get('Content-Type')).toMatch(/^text\/html/);
      expect(await response.json()).toMatchObject({ kind: 'unavailable', reason: 'ASSIGNMENT_COMPLETED' });
    });

    it('should tell a patient who opens an expired link so, though a page already open may still submit', async () => {
      storeAssignment({ expiresAt: new Date() });
      const response = await fetch(`${baseUrl}/assignments/assignment-1`);
      expect(response.status).toBe(410);
      expect(await response.json()).toMatchObject({ kind: 'unavailable', reason: 'ASSIGNMENT_EXPIRED' });
    });

    it('should call an assignment completed before its link expired completed, not expired', async () => {
      storeAssignment({ completedAt: new Date(), expiresAt: new Date(0) });
      await expect(getRootProps('/assignments/assignment-1')).resolves.toMatchObject({
        reason: 'ASSIGNMENT_COMPLETED'
      });
    });

    it('should fail with a server error when the stored instrument no longer parses, so a corrupt bundle is never rendered', async () => {
      storeAssignment({ targetStringified: JSON.stringify({ id: 'instrument-1' }) });
      const response = await fetch(`${baseUrl}/assignments/assignment-1`);
      expect(response.status).toBe(500);
      expect(loadRoot).not.toHaveBeenCalled();
    });

    it('should not call a link inactive when the lookup itself fails, since the assignment may still be open', async () => {
      prisma.remoteAssignmentModel.findFirst.mockRejectedValueOnce(new Error('database is locked'));
      const response = await fetch(`${baseUrl}/assignments/assignment-1`);
      expect(response.status).toBe(500);
      expect(loadRoot).not.toHaveBeenCalled();
    });

    it('should render the assignment without the token that authorizes submissions, which only verification gives out', async () => {
      storeAssignment({});
      expect(await getRootProps('/assignments/assignment-1?lang=fr')).toEqual({
        activeLanguages: ['en', 'fr'],
        id: 'assignment-1',
        initialSeriesIndex: 0,
        kind: 'assignment',
        language: 'fr',
        target
      });
    });

    it('should open a link with no language in the language the browser asks for, which is how most links are created', async () => {
      storeAssignment({});
      expect(
        await getRootProps('/assignments/assignment-1', { 'accept-language': 'fr-CA,fr;q=0.9,en;q=0.8' })
      ).toMatchObject({ language: 'fr' });
    });

    it('should name Accept-Language as what the page varies on, so a shared cache cannot serve one subject the language of another', async () => {
      storeAssignment({});
      const response = await fetch(`${baseUrl}/assignments/assignment-1`);
      expect(response.headers.get('vary')).toBe('Accept-Language');
    });

    it('should hand the page the redirect URL the assignment was created with, so it can send the subject on', async () => {
      storeAssignment({ redirectUrl: 'https://example.com/done' });
      expect(await getRootProps('/assignments/assignment-1')).toMatchObject({
        redirectUrl: 'https://example.com/done'
      });
    });

    it('should resume a series after the items already submitted, so a returning patient does not repeat them', async () => {
      storeAssignment({ encryptedData: '$item-1$item-2' });
      expect(await getRootProps('/assignments/assignment-1')).toMatchObject({ initialSeriesIndex: 2 });
    });
  });

  describe('GET /', () => {
    it('should serve the rendered root as HTML, so the browser renders the landing page instead of showing markup', async () => {
      const response = await fetch(baseUrl);
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toMatch(/^text\/html/);
    });

    it('should render the landing page in the first active language when none is requested', async () => {
      updateSetupState({ activeLanguages: ['fr', 'en'] });
      expect(await getRootProps('/')).toEqual({ activeLanguages: ['fr', 'en'], kind: 'landing', language: 'fr' });
    });
  });
});
