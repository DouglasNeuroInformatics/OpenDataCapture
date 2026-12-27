import * as vm from 'node:vm';

import { $AnyInstrument } from '@opendatacapture/schemas/instrument';
import { describe, expect, it } from 'vitest';

import { bundle, createBundle } from '../bundle.js';
import { repositories } from './repositories/index.js';

import type { BundlerInput } from '../schemas.js';

describe('createBundle', () => {
  it('should wrap the build output in an IIFE that returns __exports, with no injected head when there is no css or legacy script', async () => {
    const code = await createBundle({ js: 'const __exports = { kind: "FORM" };' }, { minify: false });
    expect(code).not.toContain('__injectHead');
    await expect((0, eval)(code)).resolves.toEqual({ kind: 'FORM' });
  });

  it('should inject the encoded style when the build produced css', async () => {
    const code = await createBundle(
      { css: 'body { color: red; }', js: 'const __exports = { content: {} };' },
      { minify: false }
    );
    const result = await (0, eval)(code);
    expect(result.content.__injectHead.style).toBeTypeOf('string');
    expect(result.content.__injectHead.scripts).toBeUndefined();
  });

  it('should inject the encoded legacy scripts when the build produced any', async () => {
    const code = await createBundle(
      { js: 'const __exports = { content: {} };', legacyScripts: ['console.log(1)'] },
      { minify: false }
    );
    const result = await (0, eval)(code);
    expect(result.content.__injectHead.scripts).toHaveLength(1);
    expect(result.content.__injectHead.style).toBeUndefined();
  });

  it('should minify the output when minify is true', async () => {
    const verbose = 'const __exports = { kind: "FORM", padding: 1 + 1 };';
    const minified = await createBundle({ js: verbose }, { minify: true });
    const unminified = await createBundle({ js: verbose }, { minify: false });
    expect(minified.length).toBeLessThan(unminified.length);
  });
});

// The produced bundle rewrites every import into a call to `globalThis.__import`, which invokes a
// real dynamic `import()` — unsupported by indirect `eval` in this test environment (Node throws
// `ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING`), so `bundle()`'s output is asserted on as a string here
// rather than executed; `InstrumentInterpreter`, which runs a bundle for real, is covered under
// `packages/instrument-interpreter`.
describe('bundle', () => {
  it('should preprocess, build and wrap a form source into an executable-shaped IIFE', async () => {
    const code = await bundle({ inputs: repositories.get('form')! });
    expect(code).toContain('FORM_INSTRUMENT_STUB');
    expect(code.trimStart().startsWith('(async()=>{')).toBe(true);
  });

  it('should inject the built css when bundling an interactive source', async () => {
    const code = await bundle({ inputs: repositories.get('interactive')! });
    expect(code).toContain('__injectHead');
  });

  // As the API evaluates a bundle: in a Node vm context, which has no DOM and resolves /runtime/v1 to the
  // built runtime. The dynamic imports run in the main context, outside the module runner of vitest.
  describe('when evaluated without a DOM', () => {
    const createContext = () => {
      return vm.createContext({
        __resolveImport: (specifier: string) => {
          return import.meta.resolve(specifier.replace(/^\/runtime\/v1/, '@opendatacapture/runtime-v1'));
        }
      });
    };

    async function evaluate(inputs: BundlerInput[], context = createContext()) {
      return vm.runInContext(await bundle({ inputs, minify: false }), context, {
        importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER
      }) as Promise<unknown>;
    }

    async function evaluateSource(source: string, context?: vm.Context) {
      return evaluate(
        [
          { content: "import './helper.js'; export default { result: globalThis.result };", name: 'index.ts' },
          { content: source, name: 'helper.js' }
        ],
        context
      );
    }

    it('should produce a guarded form that the API accepts', async () => {
      const instrument = await evaluate(repositories.get('form-dom-guard')!);
      expect((await $AnyInstrument.safeParseAsync(instrument)).error).toBeUndefined();
    });

    it('should let a typeof guard on window skip the DOM access', async () => {
      await expect(evaluate(repositories.get('form-dom-guard')!)).resolves.toMatchObject({
        content: { weight: { label: 'Weight (kg)' } }
      });
    });

    it('should accept an instrument that names a variable of its own after a DOM global', async () => {
      await expect(evaluate(repositories.get('form-dom-guard')!)).resolves.toMatchObject({
        content: { consent: { label: 'I have read version 2 of the Consent Form' } }
      });
    });

    it('should name the file that accesses the DOM at module scope', async () => {
      await expect(evaluateSource('globalThis.result = window.innerWidth;')).rejects.toMatchObject({
        message: "window is not defined in global scope of file 'helper.js'",
        name: 'ReferenceError'
      });
    });

    it('should name the right file when another bundle is evaluated at the same time', async () => {
      const context = createContext();
      const isWaiting = Promise.withResolvers<void>();
      const otherIsDone = Promise.withResolvers<void>();
      Object.assign(context, { otherIsDone: otherIsDone.promise, startWaiting: isWaiting.resolve });
      const rejection = expect(
        evaluateSource('startWaiting(); await otherIsDone; window.innerWidth;', context)
      ).rejects.toMatchObject({ message: "window is not defined in global scope of file 'helper.js'" });
      await isWaiting.promise;
      await evaluate([{ content: 'export default {};', name: 'index.ts' }], context);
      otherIsDone.resolve();
      await rejection;
    });

    it('should leave an error unrelated to a missing global as the instrument threw it', async () => {
      await expect(evaluateSource("throw new TypeError('Unexpected');")).rejects.toMatchObject({
        message: 'Unexpected',
        name: 'TypeError'
      });
    });

    it('should accept a script that declares a function twice, as a function body does', async () => {
      const source = 'function f() { return 1; } function f() { return 2; } globalThis.result = f();';
      await expect(evaluateSource(source)).resolves.toEqual({ result: 2 });
    });
  });
});
