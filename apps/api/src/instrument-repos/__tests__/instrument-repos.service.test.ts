import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { ConfigService, getModelToken, LoggingService } from '@douglasneuroinformatics/libnest';
import type { Model } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { bundle } from '@opendatacapture/instrument-bundler';
import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAppAbility } from '@/auth/ability.utils';

import { InstrumentsService } from '../../instruments/instruments.service';
import { InstrumentReposService } from '../instrument-repos.service';

vi.mock('@opendatacapture/instrument-bundler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opendatacapture/instrument-bundler')>()),
  bundle: vi.fn()
}));

// Typed view onto the service's private members, so tests can exercise them (and stub the network-
// bound import step) without resorting to `any`. Kept as a standalone interface rather than an
// intersection with the class, whose private members would collapse the type to `never`.
type InternalService = {
  decrypt(value: string): string | undefined;
  discoverInstrumentDirs(repoDir: string): string[];
  encrypt(plaintext: string): string;
  importInstruments(
    owner: string,
    repoName: string,
    accessToken?: string
  ): Promise<{ createdIds: string[]; failures: unknown[]; instrumentIds: string[] }>;
  normalizeUrl(url: string): string;
  parseGitHubUrl(url: string): { owner: string; repoName: string };
  reconcileOrphanedInstruments(): Promise<void>;
  syncRepo(repo: unknown): Promise<{ error: unknown; ok: false } | { ok: true; repo: { id: string } }>;
};

describe('InstrumentReposService', () => {
  let service: InstrumentReposService;
  let internal: InternalService;
  let groupModel: MockedInstance<Model<'Group'>>;
  let instrumentModel: MockedInstance<Model<'Instrument'>>;
  let instrumentRepoModel: MockedInstance<Model<'InstrumentRepo'>>;
  let instrumentRepoSyncLogModel: MockedInstance<Model<'InstrumentRepoSyncLog'>>;
  let configService: MockedInstance<ConfigService>;
  let instrumentsService: MockedInstance<InstrumentsService>;
  let loggingService: MockedInstance<LoggingService>;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        InstrumentReposService,
        MockFactory.createForModelToken(getModelToken('Group')),
        MockFactory.createForModelToken(getModelToken('Instrument')),
        MockFactory.createForModelToken(getModelToken('InstrumentRepo')),
        MockFactory.createForModelToken(getModelToken('InstrumentRepoSyncLog')),
        MockFactory.createForService(ConfigService),
        MockFactory.createForService(InstrumentsService),
        MockFactory.createForService(LoggingService)
      ]
    }).compile();
    service = moduleRef.get(InstrumentReposService);
    internal = service as unknown as InternalService;
    groupModel = moduleRef.get(getModelToken('Group'));
    instrumentModel = moduleRef.get(getModelToken('Instrument'));
    instrumentRepoModel = moduleRef.get(getModelToken('InstrumentRepo'));
    instrumentRepoSyncLogModel = moduleRef.get(getModelToken('InstrumentRepoSyncLog'));

    configService = moduleRef.get(ConfigService);
    instrumentsService = moduleRef.get(InstrumentsService);
    loggingService = moduleRef.get(LoggingService);
    configService.getOrThrow.mockReturnValue('test-secret-key');

    // Sensible defaults so the reconciliation pass (which several methods trigger) never operates on
    // undefined collections.
    groupModel.findMany.mockResolvedValue([]);
    groupModel.count.mockResolvedValue(0);
    instrumentModel.findMany.mockResolvedValue([]);
    instrumentRepoModel.findMany.mockResolvedValue([]);
    instrumentRepoSyncLogModel.create.mockImplementation(
      ({ data }) => Promise.resolve({ id: 'log-1', ...data }) as never
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('token encryption', () => {
    it('encrypts and decrypts a token round-trip', () => {
      const token = 'ghp_super_secret_token';
      const encrypted = internal.encrypt(token);
      // Stored as `iv.authTag.ciphertext`, never the plaintext.
      expect(encrypted).not.toBe(token);
      expect(encrypted.split('.')).toHaveLength(3);
      expect(internal.decrypt(encrypted)).toBe(token);
    });

    it('returns undefined when decrypting a malformed value', () => {
      expect(internal.decrypt('not-a-valid-token')).toBeUndefined();
    });
  });

  describe('normalizeUrl', () => {
    it.each([
      ['https://github.com/owner/repo', 'https://github.com/owner/repo'],
      ['https://github.com/owner/repo/', 'https://github.com/owner/repo'],
      ['https://github.com/owner/repo.git', 'https://github.com/owner/repo'],
      ['https://github.com/owner/repo.git/', 'https://github.com/owner/repo'],
      ['https://github.com/owner/repo///', 'https://github.com/owner/repo']
    ])('normalizes %s to %s', (input, expected) => {
      expect(internal.normalizeUrl(input)).toBe(expected);
    });

    it('does not hang on input with many trailing slashes', () => {
      const input = `https://github.com/owner/repo${'/'.repeat(100_000)}`;
      expect(internal.normalizeUrl(input)).toBe('https://github.com/owner/repo');
    });
  });

  describe('parseGitHubUrl', () => {
    it('extracts the owner and repo from a valid github URL', () => {
      expect(internal.parseGitHubUrl('https://github.com/owner/repo.git')).toEqual({
        owner: 'owner',
        repoName: 'repo'
      });
    });

    it.each([
      'https://gitlab.com/owner/repo',
      'https://github.com.evil.com/owner/repo',
      'https://github.com/owner@evil.com/repo',
      'https://github.com/owner/repo?x=y',
      'https://github.com/owner'
    ])('rejects a crafted URL that could forge a request: %s', (url) => {
      // Guards against SSRF: only github.com with a strict owner/repo may reach the GitHub API call.
      expect(() => internal.parseGitHubUrl(url)).toThrow(BadRequestException);
    });
  });

  describe('findAll', () => {
    it('strips the access token from every repo before returning', async () => {
      instrumentRepoModel.findMany.mockResolvedValueOnce([
        { accessToken: 'encrypted', id: '1', instrumentIds: [], name: 'repo' }
      ]);
      const result = await service.findAll();
      expect(result[0]).not.toHaveProperty('accessToken');
      expect(result[0]).toMatchObject({ id: '1', name: 'repo' });
    });
  });

  describe('deleteById', () => {
    it('throws a NotFoundException when the repo does not exist', async () => {
      instrumentRepoModel.findFirst.mockResolvedValueOnce(null);
      await expect(service.deleteById('missing')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws a ConflictException when a group still uses the repo', async () => {
      instrumentRepoModel.findFirst.mockResolvedValueOnce({ id: '1', name: 'repo' });
      groupModel.count.mockResolvedValueOnce(1);
      await expect(service.deleteById('1')).rejects.toBeInstanceOf(ConflictException);
      expect(instrumentRepoModel.delete).not.toHaveBeenCalled();
    });

    it('deletes the repo and strips secrets when no group uses it', async () => {
      instrumentRepoModel.findFirst.mockResolvedValueOnce({ id: '1', name: 'repo' });
      groupModel.count.mockResolvedValueOnce(0);
      instrumentRepoModel.delete.mockResolvedValueOnce({ accessToken: 'encrypted', id: '1', name: 'repo' });
      const result = await service.deleteById('1');
      expect(instrumentRepoModel.delete).toHaveBeenCalledWith({ where: { id: '1' } });
      expect(result).not.toHaveProperty('accessToken');
    });
  });

  describe('create', () => {
    it('imports a new repo, parsing owner/repoName from the URL and storing an encrypted token', async () => {
      const importSpy = vi
        .spyOn(internal, 'importInstruments')
        .mockResolvedValue({ createdIds: ['i1'], failures: [], instrumentIds: ['i1'] });
      instrumentRepoModel.findFirst.mockResolvedValueOnce(null);
      instrumentRepoModel.create.mockResolvedValueOnce({ id: 'r1', name: 'repo' });

      const result = await service.create({ accessToken: 'tok', url: 'https://github.com/owner/repo' });

      expect(importSpy).toHaveBeenCalledWith('owner', 'repo', 'tok');
      expect(instrumentRepoModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            // stringContaining('.') proves the value is the `iv.tag.ct` ciphertext, not the plaintext.
            accessToken: expect.stringContaining('.'),
            name: 'repo',
            owner: 'owner',
            repoName: 'repo',
            url: 'https://github.com/owner/repo'
          })
        })
      );
      expect(result).not.toHaveProperty('accessToken');
    });

    it('stores a null token when none is provided', async () => {
      vi.spyOn(internal, 'importInstruments').mockResolvedValue({ createdIds: [], failures: [], instrumentIds: [] });
      instrumentRepoModel.findFirst.mockResolvedValueOnce(null);
      instrumentRepoModel.create.mockResolvedValueOnce({ id: 'r1', name: 'repo' });

      await service.create({ url: 'https://github.com/owner/repo' });

      expect(instrumentRepoModel.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ accessToken: null }) })
      );
    });

    it('re-syncs an already-registered repo instead of creating a duplicate', async () => {
      instrumentRepoModel.findFirst.mockResolvedValueOnce({ id: 'existing' });
      const syncSpy = vi
        .spyOn(internal, 'syncRepo')
        .mockResolvedValue({ ok: true, repo: { accessToken: 'secret', id: 'existing' } as never });

      const result = await service.create({ url: 'https://github.com/owner/repo' });

      expect(syncSpy).toHaveBeenCalledWith({ id: 'existing' });
      expect(instrumentRepoModel.create).not.toHaveBeenCalled();
      expect(result).toStrictEqual({ id: 'existing' });
    });

    it('should report a failed re-sync of an already-registered repo, so re-adding it is not silent', async () => {
      const error = new BadGatewayException('GitHub is down');
      instrumentRepoModel.findFirst.mockResolvedValueOnce({ id: 'existing' });
      vi.spyOn(internal, 'syncRepo').mockResolvedValue({ error, ok: false });

      await expect(service.create({ url: 'https://github.com/owner/repo' })).rejects.toBe(error);
    });

    it('should log a failed import with no repo id, because the repo was never created', async () => {
      const error = new BadRequestException('Repository not found');
      instrumentRepoModel.findFirst.mockResolvedValueOnce(null);
      vi.spyOn(internal, 'importInstruments').mockRejectedValue(error);

      await expect(service.create({ url: 'https://github.com/owner/repo' })).rejects.toBe(error);
      expect(instrumentRepoModel.create).not.toHaveBeenCalled();
      expect(instrumentRepoSyncLogModel.create.mock.lastCall?.[0].data).toStrictEqual({
        action: 'IMPORT',
        createdCount: 0,
        failures: [],
        importedCount: 0,
        message: 'Repository not found',
        repoId: null,
        repoName: 'repo'
      });
    });

    it('should log a successful import against the new repo, with the instruments that failed', async () => {
      const failures = [{ instrumentDir: 'A', message: 'broken', stage: 'LOAD' }];
      instrumentRepoModel.findFirst.mockResolvedValueOnce(null);
      instrumentRepoModel.create.mockResolvedValueOnce({ id: 'r1', name: 'repo' });
      vi.spyOn(internal, 'importInstruments').mockResolvedValue({ createdIds: [], failures, instrumentIds: ['b'] });

      await service.create({ url: 'https://github.com/owner/repo' });

      expect(instrumentRepoSyncLogModel.create.mock.lastCall?.[0].data).toStrictEqual({
        action: 'IMPORT',
        createdCount: 0,
        failures,
        importedCount: 1,
        message: null,
        repoId: 'r1',
        repoName: 'repo'
      });
    });

    it('persists an updated token before re-syncing an existing repo', async () => {
      instrumentRepoModel.findFirst.mockResolvedValueOnce({ id: 'existing' });
      vi.spyOn(internal, 'syncRepo').mockResolvedValue({ ok: true, repo: { id: 'existing' } });

      await service.create({ accessToken: 'new-token', url: 'https://github.com/owner/repo' });

      expect(instrumentRepoModel.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ accessToken: expect.stringContaining('.') }),
          where: { id: 'existing' }
        })
      );
    });

    it('should re-sync with the updated token, so the sync re-adding starts does not download with the expired one', async () => {
      const updated = { accessToken: 'new-ciphertext', id: 'existing' };
      instrumentRepoModel.findFirst.mockResolvedValueOnce({ accessToken: 'old-ciphertext', id: 'existing' });
      instrumentRepoModel.update.mockResolvedValueOnce(updated);
      const syncSpy = vi.spyOn(internal, 'syncRepo').mockResolvedValue({ ok: true, repo: updated });

      await service.create({ accessToken: 'new-token', url: 'https://github.com/owner/repo' });

      expect(syncSpy).toHaveBeenCalledWith(updated);
    });

    it('does not touch the stored token when re-adding without one', async () => {
      instrumentRepoModel.findFirst.mockResolvedValueOnce({ id: 'existing' });
      vi.spyOn(internal, 'syncRepo').mockResolvedValue({ ok: true, repo: { id: 'existing' } });

      await service.create({ url: 'https://github.com/owner/repo' });

      expect(instrumentRepoModel.update).not.toHaveBeenCalled();
    });

    describe('registering a new repo as a caller', () => {
      const url = 'https://github.com/owner/repo';

      const stubImport = () => {
        instrumentRepoModel.findFirst.mockResolvedValueOnce(null);
        instrumentRepoModel.create.mockResolvedValueOnce({ id: 'r1', name: 'repo' });
        return vi
          .spyOn(internal, 'importInstruments')
          .mockResolvedValue({ createdIds: [], failures: [], instrumentIds: ['i1'] });
      };

      it('should refuse one whose create grant is confined to a group before downloading anything, since a new repo is in none', async () => {
        const ability = createAppAbility([
          { action: 'create', conditions: { groupIds: { hasSome: ['group-a'] } }, subject: 'InstrumentRepo' }
        ]);
        const importSpy = stubImport();

        await expect(service.create({ url }, { ability })).rejects.toBeInstanceOf(ForbiddenException);
        expect(importSpy).not.toHaveBeenCalled();
        expect(instrumentRepoModel.create).not.toHaveBeenCalled();
      });

      it('should import for one whose create grant covers every group', async () => {
        const ability = createAppAbility([{ action: 'create', subject: 'InstrumentRepo' }]);
        const importSpy = stubImport();

        await expect(service.create({ url }, { ability })).resolves.toMatchObject({ id: 'r1' });
        expect(importSpy).toHaveBeenCalledOnce();
      });

      it('should import without an ability, which is how setup adds the default repo', async () => {
        const importSpy = stubImport();

        await expect(service.create({ url })).resolves.toMatchObject({ id: 'r1' });
        expect(importSpy).toHaveBeenCalledOnce();
      });
    });

    describe('re-adding a registered repo as a caller', () => {
      const url = 'https://github.com/owner/repo';
      const confinedTo = (groupId: string) => ({ groupIds: { hasSome: [groupId] } });

      it('should refuse one whose update grant is confined to other groups, leaving the token untouched', async () => {
        const ability = createAppAbility([
          { action: 'create', conditions: confinedTo('group-a'), subject: 'InstrumentRepo' },
          { action: 'update', conditions: confinedTo('group-a'), subject: 'InstrumentRepo' }
        ]);
        instrumentRepoModel.findFirst.mockResolvedValueOnce({ groupIds: ['group-b'], id: 'existing' });
        const syncSpy = vi.spyOn(internal, 'syncRepo').mockResolvedValue({ ok: true, repo: { id: 'existing' } });

        await expect(service.create({ accessToken: 'invalid', url }, { ability })).rejects.toBeInstanceOf(
          ConflictException
        );
        expect(instrumentRepoModel.update).not.toHaveBeenCalled();
        expect(syncSpy).not.toHaveBeenCalled();
      });

      it('should refuse one holding only create as a conflict, rather than the 500 of a query it has no rule for', async () => {
        const ability = createAppAbility([{ action: 'create', subject: 'InstrumentRepo' }]);
        instrumentRepoModel.findFirst.mockResolvedValueOnce({ groupIds: [], id: 'existing' });
        vi.spyOn(internal, 'syncRepo').mockResolvedValue({ ok: true, repo: { id: 'existing' } });

        await expect(service.create({ accessToken: 'invalid', url }, { ability })).rejects.toBeInstanceOf(
          ConflictException
        );
        expect(instrumentRepoModel.update).not.toHaveBeenCalled();
      });

      it("should re-sync for one whose update grant covers one of the repo's groups", async () => {
        const ability = createAppAbility([
          { action: 'update', conditions: confinedTo('group-b'), subject: 'InstrumentRepo' }
        ]);
        instrumentRepoModel.findFirst.mockResolvedValueOnce({ groupIds: ['group-b', 'group-c'], id: 'existing' });
        const syncSpy = vi.spyOn(internal, 'syncRepo').mockResolvedValue({ ok: true, repo: { id: 'existing' } });

        await service.create({ url }, { ability });

        expect(syncSpy).toHaveBeenCalledOnce();
      });

      it('should let an administrator replace the token, which is how an expired one is refreshed', async () => {
        const ability = createAppAbility([{ action: 'manage', subject: 'all' }]);
        instrumentRepoModel.findFirst.mockResolvedValueOnce({ groupIds: [], id: 'existing' });
        const syncSpy = vi.spyOn(internal, 'syncRepo').mockResolvedValue({ ok: true, repo: { id: 'existing' } });

        await service.create({ accessToken: 'new-token', url }, { ability });

        const accessToken = instrumentRepoModel.update.mock.lastCall?.[0].data.accessToken;
        expect(typeof accessToken === 'string' && internal.decrypt(accessToken)).toBe('new-token');
        expect(instrumentRepoModel.update.mock.lastCall?.[0].where).toStrictEqual({ id: 'existing' });
        expect(syncSpy).toHaveBeenCalledOnce();
      });
    });
  });

  describe('sync', () => {
    it('throws a NotFoundException when the repo does not exist', async () => {
      instrumentRepoModel.findFirst.mockResolvedValueOnce(null);
      await expect(service.sync('missing')).rejects.toBeInstanceOf(NotFoundException);
    });

    it("should look the repo up within the repos the caller may update, so a sync cannot reach another group's", async () => {
      instrumentRepoModel.findFirst.mockResolvedValueOnce(null);

      await expect(service.sync('r1')).rejects.toBeInstanceOf(NotFoundException);

      expect(instrumentRepoModel.findFirst).toHaveBeenCalledWith({ where: { AND: [{}], id: 'r1' } });
    });

    it('should replace the instrument list with what the repo provides now, and return the sync log', async () => {
      const encryptedToken = internal.encrypt('stored-token');
      instrumentRepoModel.findFirst.mockResolvedValueOnce({
        accessToken: encryptedToken,
        id: 'r1',
        instrumentIds: ['old'],
        name: 'repo',
        owner: 'owner',
        repoName: 'repo'
      });
      const importSpy = vi
        .spyOn(internal, 'importInstruments')
        .mockResolvedValue({ createdIds: ['new'], failures: [], instrumentIds: ['new'] });
      instrumentRepoModel.update.mockResolvedValueOnce({ accessToken: encryptedToken, id: 'r1', name: 'repo' });

      const result = await service.sync('r1');

      // The decrypted token (not the ciphertext) is what gets used to fetch the repo.
      expect(importSpy).toHaveBeenCalledWith('owner', 'repo', 'stored-token');
      expect(instrumentRepoModel.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ instrumentIds: ['new'] }) })
      );
      expect(result).toMatchObject({ action: 'SYNC', importedCount: 1, message: null, repoId: 'r1' });
    });

    it('should log a sync that could not read the repo, then report it', async () => {
      const error = new BadGatewayException('GitHub is down');
      instrumentRepoModel.findFirst.mockResolvedValueOnce({
        accessToken: null,
        id: 'r1',
        instrumentIds: ['old'],
        name: 'repo',
        owner: 'owner',
        repoName: 'repo'
      });
      vi.spyOn(internal, 'importInstruments').mockRejectedValue(error);

      await expect(service.sync('r1')).rejects.toBe(error);
      expect(instrumentRepoModel.update).not.toHaveBeenCalled();
      expect(instrumentRepoSyncLogModel.create.mock.lastCall?.[0].data).toMatchObject({
        action: 'SYNC',
        message: 'GitHub is down',
        repoId: 'r1'
      });
    });
  });

  describe('syncAll', () => {
    const repo = (id: string) => ({ accessToken: null, id, instrumentIds: [], name: id, owner: 'owner', repoName: id });

    it('should sync every repo and carry on past one that cannot be read, returning a log for each', async () => {
      instrumentRepoModel.findMany.mockResolvedValueOnce([repo('a'), repo('b')]);
      instrumentRepoModel.update.mockResolvedValue({ id: 'b' });
      vi.spyOn(internal, 'importInstruments')
        .mockRejectedValueOnce(new BadGatewayException('GitHub is down'))
        .mockResolvedValueOnce({ createdIds: [], failures: [], instrumentIds: ['x'] });

      const logs = await service.syncAll();

      expect(logs).toMatchObject([
        { message: 'GitHub is down', repoId: 'a' },
        { importedCount: 1, message: null, repoId: 'b' }
      ]);
    });

    it('should only sync the repos the caller may update', async () => {
      instrumentRepoModel.findMany.mockResolvedValueOnce([]);

      await service.syncAll();

      expect(instrumentRepoModel.findMany).toHaveBeenCalledWith({ where: {} });
    });
  });

  describe('deleteSyncLogs', () => {
    it('should erase every sync log the caller may delete', async () => {
      instrumentRepoSyncLogModel.deleteMany.mockResolvedValueOnce({ count: 3 });

      await expect(service.deleteSyncLogs()).resolves.toStrictEqual({ count: 3 });
      expect(instrumentRepoSyncLogModel.deleteMany).toHaveBeenCalledWith({ where: {} });
      expect(instrumentRepoModel.update).not.toHaveBeenCalled();
    });
  });

  describe('findSyncLogs', () => {
    const query = { limit: 10, page: 1, sortBy: 'createdAt', sortOrder: 'desc' } as const;

    it('should return the requested page of the history, with how many pages there are', async () => {
      instrumentRepoSyncLogModel.findMany.mockResolvedValueOnce([{ id: 'log-1' }]);
      instrumentRepoSyncLogModel.count.mockResolvedValueOnce(25);

      await expect(service.findSyncLogs(query)).resolves.toStrictEqual({
        data: [{ id: 'log-1' }],
        pageCount: 3,
        total: 25
      });
      expect(instrumentRepoSyncLogModel.findMany).toHaveBeenCalledWith({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: 0,
        take: 10,
        where: { AND: [{}], repoId: undefined }
      });
    });

    it('should skip the pages before the one asked for, so page three is not page one', async () => {
      instrumentRepoSyncLogModel.findMany.mockResolvedValueOnce([]);
      instrumentRepoSyncLogModel.count.mockResolvedValueOnce(0);

      await service.findSyncLogs({ ...query, page: 3 });

      expect(instrumentRepoSyncLogModel.findMany.mock.lastCall?.[0]).toMatchObject({ skip: 20, take: 10 });
    });

    it('should confine the page to one repository when asked, so its dialog shows only its own', async () => {
      instrumentRepoSyncLogModel.findMany.mockResolvedValueOnce([]);
      instrumentRepoSyncLogModel.count.mockResolvedValueOnce(0);

      await service.findSyncLogs({ ...query, repoId: 'r1' });

      expect(instrumentRepoSyncLogModel.findMany.mock.lastCall?.[0]).toMatchObject({ where: { repoId: 'r1' } });
    });

    it('should order the history oldest first when asked, since the table sorts on the server', async () => {
      instrumentRepoSyncLogModel.findMany.mockResolvedValueOnce([]);
      instrumentRepoSyncLogModel.count.mockResolvedValueOnce(0);

      await service.findSyncLogs({ ...query, sortOrder: 'asc' });

      expect(instrumentRepoSyncLogModel.findMany.mock.lastCall?.[0]).toMatchObject({
        orderBy: [{ createdAt: 'asc' }, { id: 'desc' }]
      });
    });

    it.each([
      ['action', [{ action: 'asc' }]],
      ['createdCount', [{ createdCount: 'asc' }]],
      ['failedCount', [{ failures: { _count: 'asc' } }]],
      ['importedCount', [{ importedCount: 'asc' }]],
      ['repoName', [{ repoName: 'asc' }]],
      // A null message sorts lowest, so this runs success, partial, failed, matching the derived status.
      ['status', [{ message: 'asc' }, { failures: { _count: 'asc' } }]]
    ] as const)(
      'should order by %s, breaking ties on the id so pages neither repeat nor skip',
      async (sortBy, orderBy) => {
        instrumentRepoSyncLogModel.findMany.mockResolvedValueOnce([]);
        instrumentRepoSyncLogModel.count.mockResolvedValueOnce(0);

        await service.findSyncLogs({ ...query, sortBy, sortOrder: 'asc' });

        expect(instrumentRepoSyncLogModel.findMany.mock.lastCall?.[0]).toMatchObject({
          orderBy: [...orderBy, { id: 'desc' }]
        });
      }
    );
  });

  describe('findLatestSyncLogs', () => {
    it('should return the newest entry per repository, which no single page of the history holds', async () => {
      instrumentRepoModel.findMany.mockResolvedValueOnce([{ id: 'r1' }, { id: 'r2' }]);
      instrumentRepoSyncLogModel.findFirst
        .mockResolvedValueOnce({ id: 'log-r1', repoId: 'r1' })
        .mockResolvedValueOnce({ id: 'log-r2', repoId: 'r2' });

      await expect(service.findLatestSyncLogs()).resolves.toStrictEqual([
        { id: 'log-r1', repoId: 'r1' },
        { id: 'log-r2', repoId: 'r2' }
      ]);
      expect(instrumentRepoSyncLogModel.findFirst.mock.lastCall?.[0]).toMatchObject({
        orderBy: { createdAt: 'desc' },
        where: { repoId: 'r2' }
      });
    });

    it('should leave out a repository that has never been synced, rather than a null entry', async () => {
      instrumentRepoModel.findMany.mockResolvedValueOnce([{ id: 'r1' }]);
      instrumentRepoSyncLogModel.findFirst.mockResolvedValueOnce(null);

      await expect(service.findLatestSyncLogs()).resolves.toStrictEqual([]);
    });

    it('should download without a token when the repo stores none, so public repos sync', async () => {
      instrumentRepoModel.findFirst.mockResolvedValueOnce({
        accessToken: null,
        id: 'r1',
        instrumentIds: [],
        name: 'repo',
        owner: 'owner',
        repoName: 'repo'
      });
      const importSpy = vi
        .spyOn(internal, 'importInstruments')
        .mockResolvedValue({ createdIds: [], failures: [], instrumentIds: [] });
      instrumentRepoModel.update.mockResolvedValueOnce({ id: 'r1' });

      await service.sync('r1');

      expect(importSpy).toHaveBeenCalledWith('owner', 'repo', undefined);
    });
  });

  describe('onModuleInit', () => {
    it('should reconcile orphaned instruments at startup', async () => {
      await service.onModuleInit();
      expect(instrumentModel.findMany).toHaveBeenCalledWith({ where: { sourceRepoId: { not: null } } });
    });

    it('should log rather than crash the boot when reconciliation fails', async () => {
      instrumentRepoModel.findMany.mockRejectedValueOnce(new Error('database down'));
      await expect(service.onModuleInit()).resolves.toBeUndefined();
      expect(loggingService.error).toHaveBeenCalledWith(
        'Failed to reconcile orphaned instruments: Error: database down'
      );
    });
  });

  describe('reconcileOrphanedInstruments', () => {
    it('re-attributes an orphan to an existing repo that still provides it', async () => {
      instrumentRepoModel.findMany.mockResolvedValueOnce([{ id: 'repoA', instrumentIds: ['i1'], name: 'A' }]);
      instrumentModel.findMany.mockResolvedValueOnce([{ id: 'i1', sourceRepoId: 'deleted', sourceRepoName: 'old' }]);

      await internal.reconcileOrphanedInstruments();

      expect(instrumentModel.update).toHaveBeenCalledWith({
        data: { sourceRepoId: 'repoA', sourceRepoName: 'A' },
        where: { id: 'i1' }
      });
    });

    it('converts an orphan selected by a group into a manual instrument', async () => {
      instrumentRepoModel.findMany.mockResolvedValueOnce([]);
      instrumentModel.findMany.mockResolvedValueOnce([{ id: 'i1', sourceRepoId: 'deleted', sourceRepoName: 'old' }]);
      groupModel.findMany.mockResolvedValueOnce([{ accessibleInstrumentIds: ['i1'] }]);

      await internal.reconcileOrphanedInstruments();

      expect(instrumentModel.update).toHaveBeenCalledWith({
        data: { sourceRepoId: null, sourceRepoName: null },
        where: { id: 'i1' }
      });
    });

    it('leaves an orphan untouched when no repo provides it and no group selected it', async () => {
      instrumentRepoModel.findMany.mockResolvedValueOnce([]);
      instrumentModel.findMany.mockResolvedValueOnce([{ id: 'i1', sourceRepoId: 'deleted', sourceRepoName: 'old' }]);
      groupModel.findMany.mockResolvedValueOnce([{ accessibleInstrumentIds: [] }]);

      await internal.reconcileOrphanedInstruments();

      expect(instrumentModel.update).not.toHaveBeenCalled();
    });

    it('should re-attribute an orphan to the first repo that provides it when several do', async () => {
      instrumentRepoModel.findMany.mockResolvedValueOnce([
        { id: 'repoA', instrumentIds: ['i1'], name: 'A' },
        { id: 'repoB', instrumentIds: ['i1'], name: 'B' }
      ]);
      instrumentModel.findMany.mockResolvedValueOnce([{ id: 'i1', sourceRepoId: 'deleted', sourceRepoName: 'old' }]);

      await internal.reconcileOrphanedInstruments();

      expect(instrumentModel.update).toHaveBeenCalledOnce();
      expect(instrumentModel.update).toHaveBeenCalledWith({
        data: { sourceRepoId: 'repoA', sourceRepoName: 'A' },
        where: { id: 'i1' }
      });
    });

    it.each([
      { instrument: { id: 'i1', sourceRepoId: 'repoA', sourceRepoName: 'A' }, reason: 'while its repo exists' },
      { instrument: { id: 'i2', sourceRepoId: null, sourceRepoName: null }, reason: 'when it carries no repo' }
    ])('should leave an instrument alone $reason', async ({ instrument }) => {
      instrumentRepoModel.findMany.mockResolvedValueOnce([{ id: 'repoA', instrumentIds: [], name: 'A' }]);
      instrumentModel.findMany.mockResolvedValueOnce([instrument]);

      await internal.reconcileOrphanedInstruments();

      expect(groupModel.findMany).not.toHaveBeenCalled();
      expect(instrumentModel.update).not.toHaveBeenCalled();
    });

    it('does nothing when there are no repo-sourced instruments', async () => {
      instrumentRepoModel.findMany.mockResolvedValueOnce([]);
      instrumentModel.findMany.mockResolvedValueOnce([]);

      await internal.reconcileOrphanedInstruments();

      expect(instrumentModel.update).not.toHaveBeenCalled();
    });
  });

  describe('discoverInstrumentDirs', () => {
    let repoDir: string;

    const writeInstrument = (category: string, name: string) => {
      const dir = path.join(repoDir, 'lib', category, name);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'index.ts'), 'export default {};');
    };

    beforeEach(() => {
      repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odc-repo-'));
    });

    afterEach(() => {
      fs.rmSync(repoDir, { force: true, recursive: true });
    });

    it('should discover every instrument category, so a repo does not silently lose its series', () => {
      writeInstrument('file', 'SCAN');
      writeInstrument('forms', 'HAPPINESS');
      writeInstrument('interactive', 'CLICK');
      writeInstrument('series', 'HAPPINESS_WITH_CONSENT');

      const found = internal.discoverInstrumentDirs(repoDir).map((dir) => path.basename(dir));

      expect(found.sort()).toStrictEqual(['CLICK', 'HAPPINESS', 'HAPPINESS_WITH_CONSENT', 'SCAN']);
    });

    it('should return series after every scalar, because a series cannot be stored before its items', () => {
      writeInstrument('series', 'HAPPINESS_WITH_CONSENT');
      writeInstrument('forms', 'HAPPINESS');
      writeInstrument('interactive', 'CLICK');

      const found = internal.discoverInstrumentDirs(repoDir).map((dir) => path.basename(dir));

      expect(found.at(-1)).toBe('HAPPINESS_WITH_CONSENT');
    });

    it('should ignore a directory without an index file', () => {
      writeInstrument('forms', 'HAPPINESS');
      fs.mkdirSync(path.join(repoDir, 'lib', 'forms', 'README_ONLY'), { recursive: true });

      const found = internal.discoverInstrumentDirs(repoDir).map((dir) => path.basename(dir));

      expect(found).toStrictEqual(['HAPPINESS']);
    });
  });

  describe('importing a repository', () => {
    const url = 'https://github.com/owner/repo';
    const wrapper = 'owner-repo-abc123';
    let tempRoot: string;
    let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

    const zipball = async (files: { [name: string]: Buffer | string }, prefix = `${wrapper}/`) => {
      const zip = new JSZip();
      for (const [name, content] of Object.entries(files)) {
        zip.file(`${prefix}${name}`, content);
      }
      return new Response(await zip.generateAsync({ type: 'arraybuffer' }));
    };

    const instrumentFiles = (category: string, name: string) => ({
      [`lib/${category}/${name}/index.ts`]: `export default '${name}';`
    });

    const fetchedUrls = () => fetchMock.mock.calls.map(([input]) => input);

    const fetchedHeaders = () => fetchMock.mock.calls[0]?.[1]?.headers;

    beforeEach(() => {
      tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'odc-repos-spec-'));
      // os.tmpdir() reads TMPDIR, so every directory the import creates lands where the test can see it.
      vi.stubEnv('TMPDIR', tempRoot);
      expect(os.tmpdir()).toBe(tempRoot);
      fetchMock = vi.fn<typeof fetch>();
      vi.stubGlobal('fetch', fetchMock);
      vi.mocked(bundle)
        .mockReset()
        .mockImplementation(({ inputs }) => Promise.resolve(`bundle:${inputs.map((input) => input.name).join(',')}`));
      instrumentRepoModel.findFirst.mockResolvedValue(null);
      instrumentRepoModel.create.mockImplementation(({ data }) => Promise.resolve({ ...data, id: 'repo-1' }));
      instrumentsService.create.mockResolvedValue({ id: 'created' });
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      fs.rmSync(tempRoot, { force: true, recursive: true });
    });

    it('should request the main branch zipball from the GitHub API with the repo token', async () => {
      fetchMock.mockResolvedValueOnce(await zipball(instrumentFiles('forms', 'A')));

      await service.create({ accessToken: 'repo-token', url });

      expect(fetchedUrls()).toStrictEqual(['https://api.github.com/repos/owner/repo/zipball/main']);
      expect(fetchedHeaders()).toMatchObject({ Authorization: 'Bearer repo-token' });
    });

    it('should fall back to the server-wide token when the repo has none', async () => {
      configService.get.mockReturnValue('server-token');
      fetchMock.mockResolvedValueOnce(await zipball(instrumentFiles('forms', 'A')));

      await service.create({ url });

      expect(configService.get).toHaveBeenCalledWith('GITHUB_TOKEN');
      expect(fetchedHeaders()).toMatchObject({ Authorization: 'Bearer server-token' });
    });

    it('should send no authorization header when no token is configured', async () => {
      fetchMock.mockResolvedValueOnce(await zipball(instrumentFiles('forms', 'A')));

      await service.create({ url });

      expect(fetchedHeaders()).not.toHaveProperty('Authorization');
    });

    it('should fall back to the master branch when main cannot be downloaded', async () => {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
      fetchMock.mockResolvedValueOnce(await zipball(instrumentFiles('forms', 'A')));

      await service.create({ url });

      expect(fetchedUrls()).toStrictEqual([
        'https://api.github.com/repos/owner/repo/zipball/main',
        'https://api.github.com/repos/owner/repo/zipball/master'
      ]);
      expect(instrumentRepoModel.create.mock.lastCall?.[0].data.instrumentIds).toStrictEqual(['created']);
    });

    it('should suggest an access token when an unauthenticated download fails on both branches', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 404 }));

      const result = service.create({ url });

      await expect(result).rejects.toBeInstanceOf(BadGatewayException);
      await expect(result).rejects.toThrow('provide a GitHub personal access token');
      expect(instrumentRepoModel.create).not.toHaveBeenCalled();
    });

    it("should point at the token's permissions when an authenticated download fails on both branches", async () => {
      fetchMock.mockRejectedValue(new Error('network down'));

      await expect(service.create({ accessToken: 'repo-token', url })).rejects.toThrow(
        'the provided access token has permission to read this repository'
      );
    });

    it('should remove its temporary directory after a successful import', async () => {
      fetchMock.mockResolvedValueOnce(await zipball(instrumentFiles('forms', 'A')));

      await service.create({ url });

      expect(fs.readdirSync(tempRoot)).toStrictEqual([]);
    });

    it('should remove its temporary directory when the download fails', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 500 }));

      await expect(service.create({ url })).rejects.toBeInstanceOf(BadGatewayException);

      expect(fs.readdirSync(tempRoot)).toStrictEqual([]);
    });

    it('should import the series after the scalars, because a series cannot be stored before its items', async () => {
      fetchMock.mockResolvedValueOnce(
        await zipball({
          ...instrumentFiles('series', 'S'),
          ...instrumentFiles('forms', 'A'),
          ...instrumentFiles('file', 'F')
        })
      );
      vi.mocked(bundle).mockImplementation(({ inputs }) => Promise.resolve(String(inputs[0]?.content)));
      instrumentsService.create.mockImplementation(({ bundle }) => Promise.resolve({ id: bundle }));

      await service.create({ url });

      const instrumentIds = instrumentRepoModel.create.mock.lastCall?.[0].data.instrumentIds;
      expect(instrumentIds).toHaveLength(3);
      expect(instrumentIds?.at(-1)).toBe("export default 'S';");
    });

    it("should tag each instrument it creates with the repo's id and name", async () => {
      fetchMock.mockResolvedValueOnce(
        await zipball({ ...instrumentFiles('forms', 'A'), ...instrumentFiles('file', 'F') })
      );
      instrumentsService.create.mockResolvedValueOnce({ id: 'file-id' }).mockResolvedValueOnce({ id: 'form-id' });

      await service.create({ url });

      expect(instrumentModel.update.mock.calls.map(([args]) => args)).toStrictEqual(
        ['file-id', 'form-id'].map((id) => ({
          data: { sourceRepoId: 'repo-1', sourceRepoName: 'repo' },
          where: { id }
        }))
      );
    });

    it('should associate an instrument that already exists without taking over its provenance', async () => {
      fetchMock.mockResolvedValueOnce(await zipball(instrumentFiles('forms', 'A')));
      instrumentsService.create.mockRejectedValueOnce(
        new ConflictException("Instrument with ID 'existing' already exists!")
      );

      await service.create({ url });

      expect(instrumentRepoModel.create.mock.lastCall?.[0].data.instrumentIds).toStrictEqual(['existing']);
      expect(instrumentModel.update).not.toHaveBeenCalled();
    });

    it('should refuse a repository that provides no instrument directories, rather than import nothing', async () => {
      fetchMock.mockResolvedValueOnce(await zipball({ 'public/forms/A/index.ts': "export default 'A';" }));

      await expect(service.create({ url })).rejects.toThrow(
        'Found no instruments in owner/repo. An instrument is a directory holding an index.ts, index.tsx, index.js or index.jsx file, within lib/file, lib/forms, lib/interactive, lib/series at the root of the repository.'
      );
      expect(instrumentRepoModel.create).not.toHaveBeenCalled();
    });

    it('should log an empty repository as a failure, so it is not indistinguishable from a clean import', async () => {
      fetchMock.mockResolvedValueOnce(await zipball({ 'README.md': '# repo' }));

      await expect(service.create({ url })).rejects.toThrow('Found no instruments in owner/repo');

      expect(instrumentRepoSyncLogModel.create.mock.lastCall?.[0].data).toMatchObject({
        createdCount: 0,
        failures: [],
        importedCount: 0,
        message: expect.stringContaining('Found no instruments in owner/repo')
      });
    });

    // The refusal runs on a sync too, where returning before the update is what keeps a repository's
    // instruments listed: replacing the id list with nothing would de-list every one of them.
    it('should keep the instruments a registered repository provides when a sync finds none', async () => {
      instrumentRepoModel.findFirst.mockResolvedValueOnce({
        accessToken: null,
        id: 'r1',
        instrumentIds: ['stored'],
        name: 'repo',
        owner: 'owner',
        repoName: 'repo'
      });
      fetchMock.mockResolvedValueOnce(await zipball({ 'README.md': '# repo' }));

      await expect(service.sync('r1')).rejects.toThrow('Found no instruments in owner/repo');

      expect(instrumentRepoModel.update).not.toHaveBeenCalled();
      expect(instrumentRepoSyncLogModel.create.mock.lastCall?.[0].data).toMatchObject({
        action: 'SYNC',
        createdCount: 0,
        importedCount: 0,
        message: expect.stringContaining('Found no instruments in owner/repo'),
        repoId: 'r1'
      });
    });

    // A readable repository whose every instrument fails is not a repository that provides none, so the
    // stored list stands rather than being replaced with nothing.
    it('should keep the stored instrument list when a sync matches none of what it found', async () => {
      instrumentRepoModel.findFirst.mockResolvedValueOnce({
        accessToken: null,
        id: 'r1',
        instrumentIds: ['stored'],
        name: 'repo',
        owner: 'owner',
        repoName: 'repo'
      });
      fetchMock.mockResolvedValueOnce(await zipball(instrumentFiles('forms', 'A')));
      instrumentsService.create.mockRejectedValueOnce(new UnprocessableEntityException('details.title: Required'));

      await service.sync('r1');

      expect(instrumentRepoModel.update).not.toHaveBeenCalled();
      expect(instrumentRepoSyncLogModel.create.mock.lastCall?.[0].data).toMatchObject({
        createdCount: 0,
        importedCount: 0,
        message: null
      });
      expect(instrumentRepoSyncLogModel.create.mock.lastCall?.[0].data.failures).toHaveLength(1);
    });

    it('should count only the instruments it stored as created, so ones already present are not reported as new', async () => {
      fetchMock.mockResolvedValueOnce(
        await zipball({ ...instrumentFiles('forms', 'A'), ...instrumentFiles('forms', 'B') })
      );
      instrumentsService.create
        .mockResolvedValueOnce({ id: 'created' })
        .mockRejectedValueOnce(new ConflictException("Instrument with ID 'existing' already exists!"));

      await service.create({ url });

      expect(instrumentRepoSyncLogModel.create.mock.lastCall?.[0].data).toMatchObject({
        createdCount: 1,
        importedCount: 2
      });
    });

    it('should record a conflict that does not name the existing instrument as a failure', async () => {
      const message = 'An instrument with the same title already exists';
      fetchMock.mockResolvedValueOnce(await zipball(instrumentFiles('forms', 'A')));
      instrumentsService.create.mockRejectedValueOnce(new ConflictException(message));

      await service.create({ url });

      expect(instrumentRepoModel.create.mock.lastCall?.[0].data.instrumentIds).toStrictEqual([]);
      expect(instrumentRepoSyncLogModel.create.mock.lastCall?.[0].data.failures).toStrictEqual([
        { instrumentDir: 'A', message: `Cannot recover the existing instrument's id from: ${message}`, stage: 'LOAD' }
      ]);
    });

    it('should log an instrument that fails to import and carry on with the rest', async () => {
      const cause = new Error('invalid instrument');
      fetchMock.mockResolvedValueOnce(
        await zipball({ ...instrumentFiles('forms', 'A'), ...instrumentFiles('forms', 'B') })
      );
      instrumentsService.create.mockRejectedValueOnce(cause).mockResolvedValueOnce({ id: 'b-id' });

      await service.create({ url });

      expect(loggingService.error).toHaveBeenCalledWith({
        error: 'Failed to Import Instrument',
        instrumentDir: 'A',
        message: 'invalid instrument',
        stage: 'LOAD'
      });
      expect(instrumentRepoModel.create.mock.lastCall?.[0].data.instrumentIds).toStrictEqual(['b-id']);
      expect(instrumentRepoSyncLogModel.create.mock.lastCall?.[0].data).toMatchObject({
        failures: [{ instrumentDir: 'A', message: 'invalid instrument', stage: 'LOAD' }],
        importedCount: 1
      });
    });

    it('should record an instrument whose source does not compile as a bundle failure', async () => {
      fetchMock.mockResolvedValueOnce(await zipball(instrumentFiles('forms', 'A')));
      vi.mocked(bundle).mockRejectedValueOnce(new Error('Unexpected token'));

      await service.create({ url });

      expect(instrumentsService.create).not.toHaveBeenCalled();
      expect(instrumentRepoSyncLogModel.create.mock.lastCall?.[0].data.failures).toStrictEqual([
        { instrumentDir: 'A', message: 'Unexpected token', stage: 'BUNDLE' }
      ]);
    });

    it.each([
      {
        error: new UnprocessableEntityException({
          cause: { message: 'foo is not defined', name: 'ReferenceError' },
          message: 'Failed to interpret instrument bundle'
        }),
        expected: 'Failed to interpret instrument bundle - foo is not defined',
        reason: 'the error the bundle threw when evaluated'
      },
      {
        error: new UnprocessableEntityException({
          issues: [
            { message: 'Required', path: ['details', 'title'] },
            { message: 'Invalid instrument', path: [] }
          ],
          message: 'Instrument validation failed'
        }),
        expected: 'Instrument validation failed - details.title: Required - Invalid instrument',
        reason: 'each validation issue and where it is'
      },
      {
        error: new UnprocessableEntityException("Series item 'PHQ_9' edition 2 does not exist"),
        expected: "Series item 'PHQ_9' edition 2 does not exist",
        reason: 'the message alone when there is no further detail'
      },
      { error: 'not an error', expected: 'not an error', reason: 'whatever was thrown when it is not an Error' }
    ])('should explain a load failure with $reason', async ({ error, expected }) => {
      fetchMock.mockResolvedValueOnce(await zipball(instrumentFiles('forms', 'A')));
      instrumentsService.create.mockRejectedValueOnce(error);

      await service.create({ url });

      expect(instrumentRepoSyncLogModel.create.mock.lastCall?.[0].data.failures).toStrictEqual([
        { instrumentDir: 'A', message: expected, stage: 'LOAD' }
      ]);
    });

    it('should read media as binary, so images reach the bundler intact', async () => {
      const image = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
      fetchMock.mockResolvedValueOnce(
        await zipball({ ...instrumentFiles('forms', 'A'), 'lib/forms/A/logo.png': image })
      );

      await service.create({ url });

      expect(vi.mocked(bundle).mock.lastCall?.[0].inputs).toContainEqual({ content: image, name: 'logo.png' });
    });

    it('should skip files the bundler cannot load', async () => {
      fetchMock.mockResolvedValueOnce(
        await zipball({ ...instrumentFiles('forms', 'A'), 'lib/forms/A/README.md': '# A' })
      );

      await service.create({ url });

      expect(vi.mocked(bundle).mock.lastCall?.[0].inputs).toStrictEqual([
        { content: "export default 'A';", name: 'index.ts' }
      ]);
    });

    it('should skip an instrument directory with nothing to bundle', async () => {
      const zip = new JSZip();
      zip.folder(`${wrapper}/lib/forms/A/index.ts`);
      fetchMock.mockResolvedValueOnce(new Response(await zip.generateAsync({ type: 'arraybuffer' })));

      await service.create({ url });

      expect(bundle).not.toHaveBeenCalled();
      expect(instrumentRepoModel.create.mock.lastCall?.[0].data.instrumentIds).toStrictEqual([]);
    });

    it('should ignore loose files beside the instrument directories', async () => {
      fetchMock.mockResolvedValueOnce(await zipball({ ...instrumentFiles('forms', 'A'), 'lib/forms/notes.ts': '' }));

      await service.create({ url });

      expect(bundle).toHaveBeenCalledOnce();
    });

    it('should read an archive that has no single wrapping directory', async () => {
      fetchMock.mockResolvedValueOnce(await zipball({ ...instrumentFiles('forms', 'A'), 'README.md': '# repo' }, ''));

      await service.create({ url });

      expect(instrumentRepoModel.create.mock.lastCall?.[0].data.instrumentIds).toStrictEqual(['created']);
    });

    it('should never write an archive entry outside its temporary directory', async () => {
      const outside = path.join(tempRoot, 'outside', 'evil.ts');
      const zip = new JSZip();
      zip.file(outside, 'pwned');
      for (const [name, content] of Object.entries(instrumentFiles('forms', 'A'))) {
        zip.file(`${wrapper}/${name}`, content);
      }
      fetchMock.mockResolvedValueOnce(new Response(await zip.generateAsync({ type: 'arraybuffer' })));

      await service.create({ url });

      expect(fs.existsSync(outside)).toBe(false);
      expect(instrumentRepoModel.create.mock.lastCall?.[0].data.instrumentIds).toStrictEqual(['created']);
    });

    it('should treat an archive entry that resolves to the extraction directory itself as a failed download', async () => {
      const zip = new JSZip();
      // JSZip resolves `x/..` to an empty name on load, which targets the extraction root.
      zip.file('x/..', 'overwrite');
      fetchMock.mockResolvedValueOnce(new Response(await zip.generateAsync({ type: 'arraybuffer' })));
      fetchMock.mockResolvedValueOnce(await zipball(instrumentFiles('forms', 'A')));

      await service.create({ url });

      expect(fetchedUrls().at(-1)).toBe('https://api.github.com/repos/owner/repo/zipball/master');
      expect(instrumentRepoModel.create.mock.lastCall?.[0].data.instrumentIds).toStrictEqual(['created']);
    });
  });
});
