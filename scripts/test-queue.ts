import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

type TestRun = {
  checkout: string;
  command: string;
  gibibytes: number;
  pid: number;
  ports: number[];
};

type QueuedTestRun = TestRun & { ticket: number };

const DAY = 24 * 60 * 60 * 1000;

const GIBIBYTE = 2 ** 30;

const POLL_INTERVAL = 2_000;

// Half the memory, and never the 12 GiB that the system, an editor, a browser and a few agents fill
const MEMORY_BUDGET = Math.min(os.totalmem() / 2, os.totalmem() - 12 * GIBIBYTE) / GIBIBYTE;

const checkout = path.resolve(import.meta.dirname, '..');

function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

function hasExited(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    // A sandbox refuses to signal a process it did not start, which says nothing of whether it runs
    return hasErrorCode(error, 'ESRCH');
  }
}

function getTicketPath(queueDir: string, ticket: number): string {
  return path.join(queueDir, `${ticket}.json`);
}

function listTickets(queueDir: string): number[] {
  return fs
    .readdirSync(queueDir)
    .filter((filename) => filename.endsWith('.json'))
    .map((filename) => parseInt(filename, 10))
    .sort((a, b) => a - b);
}

function readQueue(queueDir: string): QueuedTestRun[] {
  const bootedAt = Date.now() - os.uptime() * 1000;
  return listTickets(queueDir).flatMap((ticket) => {
    const filepath = getTicketPath(queueDir, ticket);
    const modifiedAt = fs.statSync(filepath, { throwIfNoEntry: false })?.mtimeMs;
    // A restart gives the pids of the runs it ended to other processes
    if (modifiedAt === undefined || modifiedAt < Math.max(bootedAt, Date.now() - DAY)) {
      return [];
    }
    const contents = fs.readFileSync(filepath, 'utf8');
    return contents === '' ? [] : [{ ...(JSON.parse(contents) as TestRun), ticket }];
  });
}

/** Empties the tickets of runs that were killed, before another process is given the same pid. */
function retireExitedRuns(queueDir: string): void {
  for (const { pid, ticket } of readQueue(queueDir)) {
    if (hasExited(pid)) {
      fs.writeFileSync(getTicketPath(queueDir, ticket), '');
    }
  }
}

/**
 * Linking a finished file into place is atomic, so each ticket has one holder and no reader sees half a
 * file. A run that ends empties its file and leaves it, because a ticket taken twice would let two runs
 * each miss the other. Readers pass over a file after a day, and it is deleted after two, though never
 * the one with the highest number.
 */
function takeTicket(queueDir: string, run: TestRun): number {
  const draft = path.join(queueDir, `${run.pid}.draft`);
  fs.writeFileSync(draft, JSON.stringify(run));
  try {
    for (;;) {
      const tickets = listTickets(queueDir);
      const ticket = (tickets.at(-1) ?? 0) + 1;
      const filepath = getTicketPath(queueDir, ticket);
      try {
        fs.linkSync(draft, filepath);
      } catch (error) {
        if (hasErrorCode(error, 'EEXIST')) {
          continue;
        }
        throw error;
      }
      process.on('exit', () => fs.writeFileSync(filepath, ''));
      for (const earlierPath of tickets.map((earlier) => getTicketPath(queueDir, earlier))) {
        const modifiedAt = fs.statSync(earlierPath, { throwIfNoEntry: false })?.mtimeMs;
        if (modifiedAt !== undefined && modifiedAt < Date.now() - 2 * DAY) {
          fs.rmSync(earlierPath, { force: true });
        }
      }
      return ticket;
    }
  } finally {
    fs.rmSync(draft);
  }
}

/**
 * Counting the runs that wait ahead as well as those that started keeps memory for them, so a stream
 * of small runs cannot hold back a large one. A run with nothing ahead of it waits for nothing.
 */
function findBlockingRuns(run: TestRun, runsAhead: QueuedTestRun[]): QueuedTestRun[] {
  // Runs in one checkout share build output and the coverage report
  const conflictingRuns = runsAhead.filter((other) => {
    return other.checkout === run.checkout || other.ports.some((port) => run.ports.includes(port));
  });
  if (conflictingRuns.length > 0) {
    return conflictingRuns;
  }
  // They take turns, so a checkout never needs more than its largest run does
  const gibibytesByCheckout = new Map<string, number>();
  for (const { checkout: otherCheckout, gibibytes } of runsAhead) {
    gibibytesByCheckout.set(otherCheckout, Math.max(gibibytesByCheckout.get(otherCheckout) ?? 0, gibibytes));
  }
  const total = [...gibibytesByCheckout.values()].reduce((sum, gibibytes) => sum + gibibytes, run.gibibytes);
  return total > MEMORY_BUDGET ? runsAhead : [];
}

/**
 * Waits until this process can run its tests beside those of every other worktree without exhausting
 * the machine's memory. It keeps its place in the queue until it exits, for the processes it starts too.
 */
export async function queueTestRun(options: Pick<TestRun, 'command' | 'gibibytes' | 'ports'>): Promise<void> {
  // The git common directory is the one place every worktree shares
  const gitCommonDir = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    cwd: checkout,
    encoding: 'utf8'
  }).trim();
  const queueDir = path.join(gitCommonDir, 'opendatacapture-test-queue');
  fs.mkdirSync(queueDir, { recursive: true });
  if (readQueue(queueDir).some((other) => String(other.pid) === process.env.TEST_QUEUE_PID)) {
    return;
  }

  const run: TestRun = { ...options, checkout, pid: process.pid };
  const ticket = takeTicket(queueDir, run);
  process.env.TEST_QUEUE_PID = String(process.pid);
  let announcement = '';
  for (;;) {
    retireExitedRuns(queueDir);
    const blockingRuns = findBlockingRuns(
      run,
      readQueue(queueDir).filter((other) => other.ticket < ticket)
    );
    if (blockingRuns.length === 0) {
      return;
    }
    const nextAnnouncement = blockingRuns
      .map((other) => `  ${other.command} (pid ${other.pid}) in ${other.checkout}\n`)
      .join('');
    if (nextAnnouncement !== announcement) {
      announcement = nextAnnouncement;
      process.stderr.write(`Waiting for other test runs, which is expected:\n${announcement}`);
    }
    await sleep(POLL_INTERVAL);
  }
}
