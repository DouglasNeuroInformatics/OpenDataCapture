import { describe, expect, it, vi } from 'vitest';

import { checkReleaseBlockers, planRelease, planReleaseOutputs, RELEASE_BLOCKERS_QUERY } from '../release.ts';

const MAIN = 'refs/heads/main';
const RELEASE_2 = 'refs/heads/release/2';

describe('planRelease', () => {
  it('should build edge without releasing when main carries a tagged version', () => {
    expect(planRelease({ ref: MAIN, tags: ['v2.5.2'], version: '2.5.2' })).toEqual({
      edge: true,
      latest: false,
      major: '2',
      release: false,
      version: '2.5.2'
    });
  });

  it('should release main as latest when its version is new and the highest', () => {
    expect(planRelease({ ref: MAIN, tags: ['v2.5.2'], version: '2.6.0' })).toEqual({
      edge: true,
      latest: true,
      major: '2',
      release: true,
      version: '2.6.0'
    });
  });

  it('should refuse a release from main below any tag, so latest never moves back', () => {
    expect(() => planRelease({ ref: MAIN, tags: ['v3.0.0'], version: '2.6.0' })).toThrow(
      '2.6.0 is older than v3.0.0; bump past it first'
    );
  });

  it('should release a superseded major from its branch without moving latest', () => {
    expect(planRelease({ ref: RELEASE_2, tags: ['v2.6.0', 'v3.0.0'], version: '2.6.1' })).toEqual({
      edge: false,
      latest: false,
      major: '2',
      release: true,
      version: '2.6.1'
    });
  });

  it('should refuse a release branch whose major is still the newest, so it cannot plan latest', () => {
    expect(() => planRelease({ ref: RELEASE_2, tags: ['v2.6.0', 'v3.0.0-rc.1'], version: '2.6.1' })).toThrow(
      'No major above 2 is tagged, so 2.x is still released from refs/heads/main'
    );
  });

  it('should refuse an untagged patch older than its line, so a retry cannot move the major tag back', () => {
    expect(() => planRelease({ ref: RELEASE_2, tags: ['v2.6.2', 'v3.0.0'], version: '2.6.1' })).toThrow(
      '2.6.1 is older than v2.6.2; bump past it first'
    );
  });

  it('should not count a two-digit major as part of a one-digit line', () => {
    expect(() => planRelease({ ref: RELEASE_2, tags: ['v20.0.0'], version: '2.6.1' })).not.toThrow();
  });

  it('should ignore tags that are not plain versions', () => {
    expect(planRelease({ ref: MAIN, tags: ['v9-beta', 'v9.0.0-rc.1', '9.0.0'], version: '2.6.0' })).toMatchObject({
      latest: true
    });
  });

  it('should refuse a release branch whose version is already tagged, so a dispatch without a bump fails', () => {
    expect(() => planRelease({ ref: RELEASE_2, tags: ['v2.6.1', 'v3.0.0'], version: '2.6.1' })).toThrow(
      'v2.6.1 is already released; bump the version on refs/heads/release/2 first'
    );
  });

  it('should refuse a version from another major on a release branch', () => {
    expect(() => planRelease({ ref: RELEASE_2, tags: ['v4.0.0'], version: '3.0.0' })).toThrow(
      'Version 3.0.0 does not belong on refs/heads/release/2'
    );
  });

  it('should refuse any other ref, so a feature branch cannot publish', () => {
    expect(() => planRelease({ ref: 'refs/heads/release/2.5', tags: [], version: '2.5.3' })).toThrow(
      'Releases are cut from refs/heads/main or refs/heads/release/<major>, not refs/heads/release/2.5'
    );
  });

  it('should refuse a version that cannot be an image tag', () => {
    expect(() => planRelease({ ref: MAIN, tags: [], version: '2.6.0-rc.1' })).toThrow(
      "The root package.json version '2.6.0-rc.1' is not <major>.<minor>.<patch>"
    );
  });
});

describe('planReleaseOutputs', () => {
  it('should expose the plan for the root version and every listed tag as workflow outputs', () => {
    expect(planReleaseOutputs({ ref: MAIN, tagList: 'v2.5.1\nv2.5.2\n', version: '2.6.0' })).toEqual({
      githubOutput: 'edge=true\nlatest=true\nmajor=2\nrelease=true\nversion=2.6.0\n',
      notice: null
    });
  });

  it('should say that a release of a superseded major skips npm, so the missing publish is not a surprise', () => {
    expect(planReleaseOutputs({ ref: RELEASE_2, tagList: 'v2.6.0\nv3.0.0\n', version: '2.6.1' }).notice).toBe(
      'Skipping npm: 2.6.1 releases the superseded 2 line, and npm publishes from main only'
    );
  });
});

describe('checkReleaseBlockers', () => {
  const respondWith = (label: null | { issues: { nodes: { number: number; title: string }[] } }) => {
    return () => JSON.stringify({ data: { repository: { label } } });
  };
  const readBlockersJson = respondWith({
    issues: {
      nodes: [
        { number: 12, title: 'Lost record' },
        { number: 34, title: 'Wrong total' }
      ]
    }
  });

  it('should say to revert a merged bump before the fix lands, so the fix does not release it unlisted', () => {
    expect(checkReleaseBlockers({ readBlockersJson, version: '2.6.0' })).toEqual({
      passed: false,
      report: [
        '::error::A release from main is blocked by #12 Lost record',
        '::error::A release from main is blocked by #34 Wrong total',
        'If the release can ship without a fix, remove the Release Blocker label. If the version bump is on main, then re-run its Release run.',
        'If it needs a fix and the version bump is on main, revert the bump before the fix lands, then bump again.',
        'Landing the fix first can release this version with a changelog that leaves the fix out.',
        'See .agents/docs/playbooks/cut-a-release.md.\n'
      ].join('\n')
    });
  });

  it('should ask for the open issues under the label alone, so a closed or unrelated issue blocks nothing', () => {
    expect(RELEASE_BLOCKERS_QUERY).toContain('label(name: "Release Blocker")');
    expect(RELEASE_BLOCKERS_QUERY).toContain('issues(states: OPEN, first: 100)');
  });

  it('should pass a release that no open issue blocks', () => {
    expect(
      checkReleaseBlockers({ readBlockersJson: respondWith({ issues: { nodes: [] } }), version: '2.6.0' })
    ).toEqual({ passed: true, report: 'No open issue blocks a release from main\n' });
  });

  it('should refuse a release when the label does not exist, so renaming it does not turn the check off', () => {
    expect(() => checkReleaseBlockers({ readBlockersJson: respondWith(null), version: '2.6.0' })).toThrow(
      'The repository has no label named Release Blocker, so no issue could stop a release'
    );
  });

  it('should refuse a release when the response is not the list of issues', () => {
    expect(() => checkReleaseBlockers({ readBlockersJson: () => '{"message":"Not Found"}', version: '2.6.0' })).toThrow(
      'Expected response.data to be an object'
    );
  });

  it('should fail a pull request that raises the version, and say to redo its open bump after the fix', () => {
    expect(checkReleaseBlockers({ baseVersion: '2.9.0', readBlockersJson, version: '2.10.0' })).toEqual({
      passed: false,
      report: [
        '::error::A release from main is blocked by #12 Lost record',
        '::error::A release from main is blocked by #34 Wrong total',
        'If the release can ship without a fix, remove the Release Blocker label and re-run this workflow run.',
        'If it needs a fix, redo the version bump once the fix is on main, or the changelog leaves the fix out.',
        'See .agents/docs/playbooks/cut-a-release.md.\n'
      ].join('\n')
    });
  });

  it('should pass a pull request without a bump unread, so neither a blocker nor an outage can stop its fix', () => {
    const readUnneededJson = vi.fn(readBlockersJson);
    expect(
      checkReleaseBlockers({ baseVersion: '2.6.0', readBlockersJson: readUnneededJson, version: '2.6.0' })
    ).toEqual({ passed: true, report: 'No version bump: 2.6.0 is not above 2.6.0\n' });
    expect(readUnneededJson).not.toHaveBeenCalled();
  });

  it('should pass a pull request that lowers the version, so a blocked bump can be reverted', () => {
    expect(checkReleaseBlockers({ baseVersion: '2.6.0', readBlockersJson, version: '2.5.2' }).passed).toBe(true);
  });

  it('should refuse a base version it cannot compare, so a failed read of the base does not pass', () => {
    expect(() => checkReleaseBlockers({ baseVersion: '', readBlockersJson, version: '2.6.0' })).toThrow(
      "The root package.json version '' is not <major>.<minor>.<patch>"
    );
  });
});
