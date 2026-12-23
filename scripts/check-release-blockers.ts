import { execFileSync } from 'node:child_process';

import { checkReleaseBlockers, RELEASE_BLOCKERS_QUERY } from '../.github/scripts/release.ts';
import rootPackage from '../package.json' with { type: 'json' };

function readBlockersJson(): string {
  return execFileSync(
    'gh',
    ['api', 'graphql', '-F', 'owner={owner}', '-F', 'name={repo}', '-f', `query=${RELEASE_BLOCKERS_QUERY}`],
    { encoding: 'utf8' }
  );
}

const [baseVersion] = process.argv.slice(2);

const { passed, report } = checkReleaseBlockers({ baseVersion, readBlockersJson, version: rootPackage.version });
process.stdout.write(report);
process.exitCode = passed ? 0 : 1;
