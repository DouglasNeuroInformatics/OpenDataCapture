import { execFileSync, spawn } from 'node:child_process';

import { queueVitestRun } from './vitest-queue.ts';

// Vitest and Playwright queue by themselves too, but too late for the commands run through here. By then
// Vitest has claimed the coverage directory, which fails while another run has it, and a build has
// replaced files that another run in this checkout is using.
const [tool, ...args] = process.argv.slice(2);
const command = process.argv.slice(2).join(' ');
switch (tool) {
  case 'turbo': {
    // Loading it checks settings that only the end-to-end suite needs
    const { queuePlaywrightRun } = await import('./playwright-queue.ts');
    await queuePlaywrightRun({ command });
    break;
  }
  case 'vitest':
    await queueVitestRun({ command });
    execFileSync('pnpm', ['build:exports'], { stdio: 'inherit' });
    break;
  default:
    throw new Error(`Expected turbo or vitest, got '${tool}'`);
}

const child = spawn(tool, args, { stdio: 'inherit' });
// A terminal interrupts the child as well. This process outlives it, to keep the place in the queue.
process.on('SIGINT', () => undefined);
process.on('SIGTERM', () => child.kill('SIGTERM'));
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
