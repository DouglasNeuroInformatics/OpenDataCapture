import os from 'node:os';

import type { TestProject } from 'vitest/node';

import { queueTestRun } from './test-queue.ts';

// Too small to be worth a wait, such as the one file someone is working on
const MAX_UNQUEUED_TEST_FILES = 4;

type VitestRun = {
  command: string;
  maxWorkers?: number;
  testFileCount?: number;
};

export async function queueVitestRun({
  command,
  maxWorkers = Math.max(os.availableParallelism() - 1, 1),
  testFileCount = Infinity
}: VitestRun): Promise<void> {
  await queueTestRun({ command, gibibytes: 1 + 0.3 * Math.min(maxWorkers, testFileCount), ports: [] });
}

/** The global setup of every project in `vitest.config.ts`. */
export async function setup({ vitest }: TestProject): Promise<void> {
  const testFileCount = vitest.state.getPaths().length;
  // A watching run would hold its place in the queue for as long as it is left open
  if (vitest.config.watch || testFileCount <= MAX_UNQUEUED_TEST_FILES) {
    return;
  }
  if (vitest.config.coverage.enabled && !process.env.TEST_QUEUE_PID) {
    throw new Error(
      'Run `pnpm test:coverage`, with the same arguments, instead of `vitest --coverage`. It waits for other test runs ' +
        'before Vitest claims the coverage directory, where waiting would fail the runs ahead of this one.'
    );
  }
  const command = ['vitest', ...process.argv.slice(2)].join(' ');
  await queueVitestRun({ command, maxWorkers: vitest.config.maxWorkers, testFileCount });
}
