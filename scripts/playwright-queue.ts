import os from 'node:os';
import { parseArgs } from 'node:util';

import { apiPort, gatewayPort, playgroundPort, webPort, workerCount } from '../testing/src/support/env.ts';
import { queueTestRun } from './test-queue.ts';

const { values: flags } = parseArgs({
  // What follows a `--` is for Playwright too, once turbo has passed it on
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: {
    debug: { type: 'string' },
    list: { type: 'boolean' },
    ui: { type: 'boolean' },
    'ui-host': { type: 'string' },
    'ui-port': { type: 'string' },
    workers: { short: 'j', type: 'string' }
  },
  strict: false
});

function parseWorkersFlag(flag: string): number {
  const value = parseInt(flag, 10);
  return flag.endsWith('%') ? Math.max(Math.floor((os.availableParallelism() * value) / 100), 1) : value;
}

export async function queuePlaywrightRun({ command }: { command: string }): Promise<void> {
  const workers = typeof flags.workers === 'string' ? parseWorkersFlag(flags.workers) : workerCount;
  // The four servers and the database take about 4 GiB, and each worker's browser about 1
  await queueTestRun({ command, gibibytes: 4 + workers, ports: [apiPort, gatewayPort, playgroundPort, webPort] });
}

/** Queues a run that was started as `playwright test`, from the config it loads before it starts the servers. */
export async function queueDirectPlaywrightRun(): Promise<void> {
  // Each worker process loads the config too, without the command's arguments
  if (process.argv[2] !== 'test' || flags.list) {
    return;
  }
  // These wait for a person, and would hold a place in the queue for as long as they are left open
  if (flags.debug || process.env.PWDEBUG || flags.ui || flags['ui-host'] || flags['ui-port']) {
    return;
  }
  await queuePlaywrightRun({ command: ['playwright', ...process.argv.slice(2)].join(' ') });
}
