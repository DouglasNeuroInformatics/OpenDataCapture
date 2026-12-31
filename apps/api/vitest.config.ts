import path from 'node:path';

import libnest from '@douglasneuroinformatics/libnest/testing/plugin';
import { defineProject, mergeConfig } from 'vitest/config';
import type { Plugin } from 'vitest/config';

import { baseConfig } from '../../vitest.config';

const [swcPlugin, libnestPlugin] = libnest({
  baseUrl: path.resolve(import.meta.dirname, 'src'),
  paths: {
    '@/*': ['*']
  }
});

const apiFilePattern = new RegExp(`^${(import.meta.dirname + path.sep).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);

// libnest exposes no include option and its SWC plugin tries to disable the default transform, so SWC
// would also transform the workspace packages this project imports. SWC source maps place functions
// differently from the Oxc transform every other project uses, which makes merged coverage count each
// of those functions twice, with one copy never hit. SWC is only needed for the decorators in this app.
const apiOnlySwcPlugin: Plugin = {
  ...swcPlugin,
  config: undefined,
  transform(code, id, options) {
    if (!apiFilePattern.test(id) || typeof swcPlugin.transform !== 'function') {
      return null;
    }
    return swcPlugin.transform.call(this, code, id, options);
  }
};

export default mergeConfig(
  baseConfig,
  defineProject({
    oxc: {
      exclude: [/\.js$/, apiFilePattern]
    },
    plugins: [apiOnlySwcPlugin, libnestPlugin],
    root: import.meta.dirname,
    test: {
      // The integration suites create users through the real UsersService, which would otherwise ask
      // the Have I Been Pwned API about every password. They hash passwords with a pepper, as an
      // instance with a generated .env does, and set the instance up with a token, whether or not the
      // local .env holds either.
      env: {
        HASH_PEPPER: 'integration-suite-pepper-not-a-secret',
        PASSWORD_BREACH_CHECK_ENABLED: 'false',
        SETUP_TOKEN: 'integration-suite-setup-token-not-a-secret'
      },
      globals: true,
      name: 'api'
    }
  })
);
