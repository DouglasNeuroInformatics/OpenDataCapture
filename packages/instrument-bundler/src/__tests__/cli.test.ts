import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// `cli.ts` runs `program.parse()` at module top level, against `process.argv`, so each test stubs
// argv and re-imports a fresh module instance. `commander` calls `process.exit` on an invalid
// argument; mocking it to throw lets a test observe that without killing the worker process.
let tmpDir: string;
let inputBase: string;
let outputBase: string;
let exitSpy: ReturnType<typeof vi.spyOn>;

function writeInstrument(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'index.ts'),
    'export default { content: {}, details: {}, kind: "FORM", language: "en", measures: {} };'
  );
}

describe('cli', () => {
  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'instrument-bundler-cli-'));
    inputBase = path.join(tmpDir, 'input');
    outputBase = path.join(tmpDir, 'output');
    writeInstrument(path.join(inputBase, 'FORM_INSTRUMENT_STUB'));
    exitSpy = vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`EXIT:${code}`);
    });
    vi.resetModules();
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { force: true, recursive: true });
    exitSpy.mockRestore();
    vi.restoreAllMocks();
  });

  it('should write the raw bundle to a .js file mirroring the input directory name', async () => {
    process.argv = ['node', 'cli.js', inputBase, '--outdir', outputBase, '--raw'];
    await import('../cli.js');
    const content = fs.readFileSync(path.join(outputBase, 'FORM_INSTRUMENT_STUB.js'), 'utf-8');
    expect(content.trimStart().startsWith('(async')).toBe(true);
  });

  it('should write a longer, unminified bundle when --no-minify is given', async () => {
    const minifiedOutputBase = path.join(tmpDir, 'minified');
    process.argv = ['node', 'cli.js', inputBase, '--outdir', minifiedOutputBase, '--raw'];
    await import('../cli.js');
    vi.resetModules();
    process.argv = ['node', 'cli.js', inputBase, '--outdir', outputBase, '--raw', '--no-minify'];
    await import('../cli.js');
    const minified = fs.readFileSync(path.join(minifiedOutputBase, 'FORM_INSTRUMENT_STUB.js'), 'utf-8');
    const unminified = fs.readFileSync(path.join(outputBase, 'FORM_INSTRUMENT_STUB.js'), 'utf-8');
    expect(unminified.length).toBeGreaterThan(minified.length);
  });

  it('should wrap the bundle as a default export string when --raw is not given', async () => {
    process.argv = ['node', 'cli.js', inputBase, '--outdir', outputBase];
    await import('../cli.js');
    const content = fs.readFileSync(path.join(outputBase, 'FORM_INSTRUMENT_STUB.js'), 'utf-8');
    expect(content.startsWith('export default ')).toBe(true);
    expect(() => JSON.parse(content.replace('export default ', ''))).not.toThrow();
  });

  it('should resolve a relative target and outdir against the current working directory', async () => {
    const relativeInputBase = path.relative(process.cwd(), inputBase);
    const relativeOutputBase = path.relative(process.cwd(), outputBase);
    process.argv = ['node', 'cli.js', relativeInputBase, '--outdir', relativeOutputBase];
    await import('../cli.js');
    expect(fs.existsSync(path.join(outputBase, 'FORM_INSTRUMENT_STUB.js'))).toBe(true);
  });

  it('should emit a declaration file alongside the bundle when --declaration is given', async () => {
    process.argv = ['node', 'cli.js', inputBase, '--outdir', outputBase, '--declaration'];
    await import('../cli.js');
    const declaration = fs.readFileSync(path.join(outputBase, 'FORM_INSTRUMENT_STUB.d.ts'), 'utf-8');
    expect(declaration).toContain('declare const bundle: string;');
  });

  it('should remove the existing output directory first when --clean is given', async () => {
    fs.mkdirSync(outputBase, { recursive: true });
    fs.writeFileSync(path.join(outputBase, 'stale.txt'), 'stale');
    process.argv = ['node', 'cli.js', inputBase, '--outdir', outputBase, '--clean'];
    await import('../cli.js');
    expect(fs.existsSync(path.join(outputBase, 'stale.txt'))).toBe(false);
  });

  it('should log verbose progress messages only when --verbose is given', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    process.argv = ['node', 'cli.js', inputBase, '--outdir', outputBase, '--verbose'];
    await import('../cli.js');
    expect(
      logSpy.mock.calls.some(([message]) => typeof message === 'string' && message.includes('Resolved input base'))
    ).toBe(true);
  });

  it('should not try to create an output directory that already exists', async () => {
    fs.mkdirSync(outputBase, { recursive: true });
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    process.argv = ['node', 'cli.js', inputBase, '--outdir', outputBase, '--verbose'];
    await import('../cli.js');
    expect(
      logSpy.mock.calls.some(([message]) => typeof message === 'string' && message.startsWith('Creating directory:'))
    ).toBe(false);
  });

  it('should create the output directory when it does not exist yet', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    process.argv = ['node', 'cli.js', inputBase, '--outdir', outputBase, '--verbose'];
    await import('../cli.js');
    expect(logSpy).toHaveBeenCalledWith(`Creating directory: ${outputBase}`);
  });

  it('should embed a binary asset next to the entry, reading it as bytes rather than text', async () => {
    const pngBytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      'base64'
    );
    fs.writeFileSync(path.join(inputBase, 'FORM_INSTRUMENT_STUB', 'logo.png'), pngBytes);
    fs.writeFileSync(
      path.join(inputBase, 'FORM_INSTRUMENT_STUB', 'index.ts'),
      'import logo from "./logo.png"; export default { content: {}, details: { logo }, kind: "FORM", language: "en", measures: {} };'
    );
    process.argv = ['node', 'cli.js', inputBase, '--outdir', outputBase, '--raw'];
    await import('../cli.js');
    const content = fs.readFileSync(path.join(outputBase, 'FORM_INSTRUMENT_STUB.js'), 'utf-8');
    expect(content).toContain(`data:image/png;base64,${pngBytes.toString('base64')}`);
  });

  it('should build an instrument directory whose name contains glob characters', async () => {
    writeInstrument(path.join(inputBase, '[x]'));
    process.argv = ['node', 'cli.js', inputBase, '--outdir', outputBase];
    await import('../cli.js');
    expect(fs.existsSync(path.join(outputBase, '[x].js'))).toBe(true);
  });

  // glob reads a backslash as an escape on every platform, so a directory named with one, which POSIX
  // allows, stands in for the separators of a Windows path.
  it.each(['glob[1]', 'glob{a,b}', 'C:\\Users\\lib'])(
    'should build every instrument of a target named %s, reading its path literally',
    async (name) => {
      const target = path.join(tmpDir, name);
      writeInstrument(path.join(target, 'forms', 'FOO'));
      process.argv = ['node', 'cli.js', target, '--outdir', outputBase];
      await import('../cli.js');
      expect(fs.existsSync(path.join(outputBase, 'forms', 'FOO.js'))).toBe(true);
    }
  );

  it('should not build a sibling directory that the name of the target matches as a glob', async () => {
    writeInstrument(path.join(tmpDir, 'lib*', 'FOO'));
    writeInstrument(path.join(tmpDir, 'libX', 'BAR'));
    process.argv = ['node', 'cli.js', path.join(tmpDir, 'lib*'), '--outdir', outputBase];
    await import('../cli.js');
    expect(fs.readdirSync(outputBase)).toEqual(['FOO.js']);
    expect(fs.readdirSync(path.join(tmpDir, 'libX'))).toEqual(['BAR']);
  });

  it('should build the instruments of a symlinked directory', async () => {
    writeInstrument(path.join(tmpDir, 'shared', 'FOO'));
    fs.symlinkSync(path.join(tmpDir, 'shared'), path.join(inputBase, 'linked'));
    process.argv = ['node', 'cli.js', inputBase, '--outdir', outputBase];
    await import('../cli.js');
    expect(fs.existsSync(path.join(outputBase, 'linked', 'FOO.js'))).toBe(true);
  });

  it('should name the directory of a file it cannot bundle, since it builds a whole tree', async () => {
    const filepath = path.join(inputBase, 'FORM_INSTRUMENT_STUB', 'README.md');
    fs.writeFileSync(filepath, '');
    process.argv = ['node', 'cli.js', inputBase, '--outdir', outputBase];
    await expect(import('../cli.js')).rejects.toThrow(filepath);
  });

  it('should write to an output directory whose name contains a replacement pattern', async () => {
    process.argv = ['node', 'cli.js', inputBase, '--outdir', path.join(tmpDir, 'out$$')];
    await import('../cli.js');
    expect(fs.existsSync(path.join(tmpDir, 'out$$', 'FORM_INSTRUMENT_STUB.js'))).toBe(true);
  });

  it('should exit with an error when the target directory does not exist', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    process.argv = ['node', 'cli.js', path.join(tmpDir, 'missing'), '--outdir', outputBase];
    await expect(import('../cli.js')).rejects.toThrow(/EXIT/);
    errorSpy.mockRestore();
  });

  it('should exit with an error when the target is not a directory', async () => {
    const filePath = path.join(tmpDir, 'not-a-directory.txt');
    fs.writeFileSync(filePath, '');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    process.argv = ['node', 'cli.js', filePath, '--outdir', outputBase];
    await expect(import('../cli.js')).rejects.toThrow(/EXIT/);
    errorSpy.mockRestore();
  });
});
