import path from 'node:path';

import { defineConfig, mergeConfig } from 'vitest/config';

// Project configs merge this rather than the default export, because Vitest 5 treats a `projects`
// field inside a referenced project config as a nested set of projects.
export const baseConfig = defineConfig({
  test: {
    // Each test file loads its modules into a new process. The garbage that leaves behind makes V8 grow
    // the space for new objects, by far more than the tests need, and keep it until the process exits.
    execArgv: ['--max-semi-space-size=16'],
    // A path rather than an import, because the Docker images type-check this file without scripts/
    globalSetup: path.resolve(import.meta.dirname, 'scripts/vitest-queue.ts'),
    include: ['**/*.{test,spec}.?(c|m)[jt]s?(x)'],
    watch: false
  }
});

export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      coverage: {
        exclude: [
          '**/coverage/**',
          '**/dist/**',
          '**/node_modules/**',
          '**/public/**',
          '**/*.d.?(c|m)ts',
          '**/*{.,-}{test,test-d,spec}.?(c|m)[jt]s?(x)',
          '**/*.config.?(c|m)[jt]s?(x)',
          '**/*.stories.?(c|m)[jt]s?(x)',
          '**/__tests__/**',
          'apps/gateway/src/entry-client.tsx',
          'apps/gateway/src/main.ts',
          'apps/web/src/main.tsx',
          'apps/web/src/route-tree.ts',
          'apps/web/src/testing/**'
        ],
        include: [
          '.github/scripts/*.?(c|m)[jt]s',
          'apps/{api,gateway,web}/src/**/*.?(c|m)[jt]s?(x)',
          'packages/*/src/**/*.?(c|m)[jt]s?(x)'
        ],
        provider: 'v8',
        reportsDirectory: path.resolve(import.meta.dirname, 'coverage'),
        skipFull: true,
        thresholds: {
          100: true
        }
      },
      projects: [
        '.github/vitest.config.ts',
        'apps/*/vitest.config.ts',
        'packages/*/vitest.config.ts',
        'runtime/*/vitest.config.ts'
      ]
    }
  })
);
