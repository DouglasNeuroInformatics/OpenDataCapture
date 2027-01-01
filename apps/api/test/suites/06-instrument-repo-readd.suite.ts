import { ConfigService, PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import type { Permissions } from '@opendatacapture/schemas/core';
import type { Group } from '@opendatacapture/schemas/group';
import type { User } from '@opendatacapture/schemas/user';
import JSZip from 'jszip';
import { beforeAll, expect, it, onTestFinished, vi } from 'vitest';

import type { RuntimePrismaClient } from '@/core/prisma';
import { decryptSecret, encryptSecret } from '@/core/secret-cipher';

import { defineSuite } from '../helpers';

const PASSWORD = 'DataCapture2025_Test';

type AuthHeaders = { authorization: string };

// Registering a repository through the API downloads it from GitHub, so each one these tests re-add is
// written directly, and every download a re-add would start is answered by a stub.
export default defineSuite('adding an instrument repository', function () {
  let adminHeaders: AuthHeaders;
  let ownGroup: Group;
  let otherGroup: Group;

  const prisma = () => this.app.get<RuntimePrismaClient>(PRISMA_CLIENT_TOKEN);
  const secretKey = () => this.app.get<ConfigService>(ConfigService).getOrThrow('SECRET_KEY');

  const login = async (username: string): Promise<AuthHeaders> => {
    const response = await this.app.inject({
      method: 'POST',
      payload: { password: PASSWORD, username },
      url: '/v1/auth/login'
    });
    expect(response.statusCode).toBe(200);
    return { authorization: `Bearer ${response.json<{ accessToken: string }>().accessToken}` };
  };

  const createGroup = async (name: string): Promise<Group> => {
    const response = await this.app.inject({
      headers: adminHeaders,
      method: 'POST',
      payload: { name, type: 'RESEARCH' },
      url: '/v1/groups'
    });
    expect(response.statusCode).toBe(201);
    return response.json<Group>();
  };

  /** A user in `ownGroup`, standard unless stated, holding exactly `permissions`, signed in. */
  const signInGrantee = async (
    username: string,
    permissions: Permissions,
    basePermissionLevel: 'GROUP_MANAGER' | 'STANDARD' = 'STANDARD'
  ): Promise<AuthHeaders> => {
    const created = await this.app.inject({
      headers: adminHeaders,
      method: 'POST',
      payload: {
        basePermissionLevel,
        firstName: 'Repo',
        groupIds: [ownGroup.id],
        lastName: 'Grantee',
        password: PASSWORD,
        username
      },
      url: '/v1/users'
    });
    expect(created.statusCode).toBe(201);
    const granted = await this.app.inject({
      headers: adminHeaders,
      method: 'PUT',
      payload: { kind: 'custom', permissions },
      url: `/v1/users/${created.json<User>().id}/permissions`
    });
    expect(granted.statusCode).toBe(200);
    return login(username);
  };

  const registerRepo = (repoName: string, groupIds: string[]) => {
    return prisma().instrumentRepo.create({
      data: {
        accessToken: encryptSecret('stored-token', secretKey()),
        groupIds,
        instrumentIds: [],
        name: repoName,
        owner: 'odc-test',
        repoName,
        url: `https://github.com/odc-test/${repoName}`
      }
    });
  };

  const storedToken = async (id: string) => {
    return (await prisma().instrumentRepo.findUniqueOrThrow({ where: { id } })).accessToken;
  };

  /**
   * Answers every GitHub download with a repository, and passes any other request on.
   *
   * `providesInstrument` adds one instrument directory, which a sync that is expected to succeed
   * needs: a repository providing none is refused outright. Its contents do not matter, since an
   * instrument that fails to load is recorded against the sync rather than refused. The tests that
   * expect a refusal leave it off, so they pay nothing for bundling an instrument no one reads.
   */
  const stubGitHub = async ({ providesInstrument = false }: { providesInstrument?: boolean } = {}) => {
    const zip = new JSZip();
    if (providesInstrument) {
      zip.file('repo/lib/forms/example/index.ts', "export default 'example';");
    }
    const archive = await zip.generateAsync({ type: 'arraybuffer' });
    const realFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      return typeof input === 'string' && input.startsWith('https://api.github.com/')
        ? Promise.resolve(new Response(archive))
        : realFetch(input, init);
    });
    onTestFinished(() => fetchSpy.mockRestore());
    return fetchSpy;
  };

  const expectSyncedWithNewToken = async (repoId: string, fetchSpy: Awaited<ReturnType<typeof stubGitHub>>) => {
    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(fetchSpy.mock.lastCall?.[1]?.headers).toMatchObject({ Authorization: 'Bearer new-token' });
    const token = await storedToken(repoId);
    expect(token && decryptSecret(token, secretKey())).toBe('new-token');
  };

  const assignToOwnGroup = (headers: AuthHeaders, repoId: string) => {
    return this.app.inject({
      headers,
      method: 'PATCH',
      payload: { instrumentRepoIds: [repoId] },
      url: `/v1/groups/${ownGroup.id}`
    });
  };

  const add = (headers: AuthHeaders, url: string) => {
    return this.app.inject({
      headers,
      method: 'POST',
      payload: { accessToken: 'new-token', url },
      url: '/v1/instrument-repos'
    });
  };

  beforeAll(async () => {
    adminHeaders = await login('admin');
    ownGroup = await createGroup('Repo Grantee Group');
    otherGroup = await createGroup('Repo Owner Group');
  });

  it("should refuse a user whose grants are confined to their own group with a 409, keeping another group's repository token", async () => {
    const headers = await signInGrantee('repo.scoped.updater', [
      { action: 'create', groupId: ownGroup.id, subject: 'InstrumentRepo' },
      { action: 'update', groupId: ownGroup.id, subject: 'InstrumentRepo' }
    ]);
    const repo = await registerRepo('scoped-updater-target', [otherGroup.id]);
    const fetchSpy = await stubGitHub();

    const response = await add(headers, repo.url);

    expect(response.statusCode).toBe(409);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await storedToken(repo.id)).toBe(repo.accessToken);
  });

  it('should refuse a user holding only a scoped create grant with a 409, rather than a 500', async () => {
    const headers = await signInGrantee('repo.scoped.creator', [
      { action: 'create', groupId: ownGroup.id, subject: 'InstrumentRepo' }
    ]);
    const repo = await registerRepo('scoped-creator-target', [otherGroup.id]);
    await stubGitHub();

    const response = await add(headers, repo.url);

    expect(response.statusCode).toBe(409);
    expect(await storedToken(repo.id)).toBe(repo.accessToken);
  });

  it('should refuse to register a new repository for a user whose grants are confined to a group with a 403, downloading nothing', async () => {
    const headers = await signInGrantee('repo.scoped.registrar', [
      { action: 'create', groupId: ownGroup.id, subject: 'InstrumentRepo' },
      { action: 'update', groupId: ownGroup.id, subject: 'InstrumentRepo' }
    ]);
    const url = 'https://github.com/odc-test/scoped-registrar-target';
    const fetchSpy = await stubGitHub();

    const response = await add(headers, url);

    expect(response.statusCode).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await prisma().instrumentRepo.count({ where: { url } })).toBe(0);
  });

  it("should re-sync for a user whose update grant covers the repository's group", async () => {
    const headers = await signInGrantee('repo.own.updater', [
      { action: 'create', groupId: ownGroup.id, subject: 'InstrumentRepo' },
      { action: 'update', groupId: ownGroup.id, subject: 'InstrumentRepo' }
    ]);
    const repo = await registerRepo('own-group-target', [ownGroup.id]);
    const fetchSpy = await stubGitHub({ providesInstrument: true });

    const response = await add(headers, repo.url);

    expect(response.statusCode).toBe(201);
    await expectSyncedWithNewToken(repo.id, fetchSpy);
  });

  it("should refuse a group manager who assigns another group's repository to their own first, keeping its token and its groups", async () => {
    const headers = await signInGrantee(
      'repo.assigning.manager',
      [
        { action: 'create', groupId: ownGroup.id, subject: 'InstrumentRepo' },
        { action: 'update', groupId: ownGroup.id, subject: 'InstrumentRepo' }
      ],
      'GROUP_MANAGER'
    );
    const repo = await registerRepo('assigning-manager-target', [otherGroup.id]);
    const fetchSpy = await stubGitHub();

    expect((await assignToOwnGroup(headers, repo.id)).statusCode).toBe(403);
    expect((await add(headers, repo.url)).statusCode).toBe(409);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await prisma().instrumentRepo.findUniqueOrThrow({ where: { id: repo.id } })).toMatchObject({
      accessToken: repo.accessToken,
      groupIds: [otherGroup.id]
    });
  });

  it('should let an administrator assign a repository to a group, which gives its members access to it', async () => {
    const repo = await registerRepo('assigned-target', [otherGroup.id]);

    const response = await assignToOwnGroup(adminHeaders, repo.id);

    expect(response.statusCode).toBe(200);
    const { groupIds } = await prisma().instrumentRepo.findUniqueOrThrow({ where: { id: repo.id } });
    expect(groupIds).toContain(ownGroup.id);
  });

  it('should let an administrator replace the token and re-sync, which is how an expired one is refreshed', async () => {
    const repo = await registerRepo('admin-target', [otherGroup.id]);
    const fetchSpy = await stubGitHub({ providesInstrument: true });

    const response = await add(adminHeaders, repo.url);

    expect(response.statusCode).toBe(201);
    await expectSyncedWithNewToken(repo.id, fetchSpy);
  });
});
