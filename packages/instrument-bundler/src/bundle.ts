import { encodeUnicodeToBase64 } from '@opendatacapture/runtime-internal';

import { build } from './build.js';
import { preprocess } from './preprocess.js';
import { transformImports } from './transform.js';
import * as esbuild from './vendor/esbuild.js';

import type { BundleOptions } from './schemas.js';
import type { BuildOutput } from './types.js';

const GLOBALS = `
  globalThis.__import = async (moduleName) => {
    try {
      return import(typeof globalThis.__resolveImport === 'function' ? globalThis.__resolveImport(moduleName) : moduleName);
    } catch (err) {
      throw new Error('Failed to import module: ' + moduleName, { cause: err });
    }
  };
`;

/**
 * Converts the bundle into an an immediately invoked function expression (IIFE) that returns the value of
 * a top-level variable '__exports'. The result is subject to tree shaking and minification.
 *
 * @param input - the bundle with no static imports and exports,
 * @returns the minified bundle wrapped in an IIFE
 */
export async function createBundle(output: BuildOutput, options: { minify: boolean }) {
  let inject = '';
  const style = output.css ? `"${encodeUnicodeToBase64(output.css)}"` : undefined;
  const scripts = output.legacyScripts?.length
    ? `[${output.legacyScripts.map((content) => `"${encodeUnicodeToBase64(content)}"`).join(', ')}]`
    : undefined;
  if (style || scripts) {
    inject = `Object.defineProperty(__exports.content, '__injectHead', { value: Object.freeze({ scripts: ${scripts}, style: ${style} }), writable: false });`;
  }
  // The instrument keeps a function body of its own: directly in the `try` block, its functions would be
  // block-scoped, where declaring one twice is a syntax error.
  const bundle = `(async () => {
    ${GLOBALS}
    let __ODC_BUNDLER_ERROR_CONTEXT;
    try {
      return await (async () => {
        ${output.js}
        ${inject}
        return __exports;
      })();
    } catch (err) {
      if (err instanceof ReferenceError) {
        throw new ReferenceError(err.message + " in global scope of file '" + __ODC_BUNDLER_ERROR_CONTEXT + "'", { cause: err });
      }
      throw err;
    }
  })()`;
  const result = await esbuild.transform(bundle, {
    charset: 'ascii',
    format: 'esm',
    minifyIdentifiers: false,
    minifySyntax: options.minify,
    minifyWhitespace: options.minify,
    platform: 'browser',
    target: 'es2022',
    treeShaking: true
  });
  return result.code;
}

export async function bundle({ inputs, logLevel = 'warning', minify = true }: BundleOptions): Promise<string> {
  preprocess(inputs);
  const result = await build({ inputs, logLevel });
  result.js = transformImports(result.js);
  return createBundle(result, { minify });
}
