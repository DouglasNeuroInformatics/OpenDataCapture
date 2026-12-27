/* eslint-disable no-console -- the server logs to the terminal it was started from */

import { renderToString } from 'react-dom/server';

import * as fs from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';

import { formatError } from '@douglasneuroinformatics/libjs';
import { bundle, BUNDLER_FILE_EXT_REGEX, inferLoader } from '@opendatacapture/instrument-bundler';
import type { BundlerInput } from '@opendatacapture/instrument-bundler';
import { encodeUnicodeToBase64 } from '@opendatacapture/runtime-internal';
import { generateMetadata, resolveRuntimeAsset } from '@opendatacapture/runtime-meta';
import type { RuntimeMetadataMap } from '@opendatacapture/runtime-meta';
import chalk from 'chalk';

import { Root } from './root';

import type { InstrumentEntry, RootProps } from './root';

declare const __TAILWIND_STYLES__: string;

function timestamp(): string {
  return chalk.dim(new Date().toLocaleTimeString('en', { hour12: false }));
}

function log(message: string): void {
  console.log(`${timestamp()} ${message}`);
}

function logError(message: string): void {
  console.error(`${timestamp()} ${message}`);
}

function logFailure(err: unknown, summary: string): void {
  const formattedError = err instanceof Error ? formatError(err) : err;
  logError(`${chalk.dim(String(formattedError))}\n`);
  logError(chalk.red('✘') + chalk.bold.red(` Error: ${summary}`));
}

class InstrumentLoader {
  private encodedBundle: null | string;
  private pendingBuild: null | Promise<void>;
  private watcher: fs.FSWatcher;

  constructor(
    private readonly target: string,
    private readonly label: string,
    private readonly verbose: boolean
  ) {
    this.encodedBundle = null;
    this.pendingBuild = null;
    this.watcher = this.watch();
  }

  private get displayName(): string {
    return this.label || 'instrument';
  }

  close(): void {
    this.watcher.close();
  }

  async getEncodedBundle(): Promise<null | string> {
    if (!this.encodedBundle && !this.pendingBuild) {
      this.updateEncodedBundle({ rewatch: true });
    }
    while (this.pendingBuild) {
      await this.pendingBuild;
    }
    return this.encodedBundle;
  }

  private async build({ rewatch }: { rewatch: boolean }): Promise<null | string> {
    try {
      if (rewatch) {
        // On Linux a watcher stays with the directory it was opened on, so it never reports a change to
        // one that was deleted and then recreated at the same path.
        this.watcher.close();
        this.watcher = this.watch();
      }
      const inputs: BundlerInput[] = [];
      const filepaths = await fs.promises
        .readdir(this.target, 'utf-8')
        .then((filenames) => filenames.filter((filename) => BUNDLER_FILE_EXT_REGEX.test(filename)))
        .then((filenames) => filenames.map((filename) => path.resolve(this.target, filename)));

      for (const filepath of filepaths) {
        const loader = inferLoader(filepath);
        const content: string | Uint8Array = await fs.promises.readFile(
          filepath,
          loader === 'dataurl' ? null : 'utf-8'
        );
        inputs.push({
          content: content instanceof Uint8Array ? new Uint8Array(content) : content,
          name: path.basename(filepath)
        });
      }
      const start = Date.now();
      const encodedBundle = encodeUnicodeToBase64(await bundle({ inputs }));
      const elapsed = Date.now() - start;
      const timing = this.verbose ? chalk.dim(` (${elapsed}ms)`) : '';
      const labelPart = this.label ? chalk.dim(` [${this.label}]`) : '';
      log(chalk.green('✓') + labelPart + chalk.dim(' Bundle ready') + timing);
      return encodedBundle;
    } catch (err) {
      logFailure(err, `Failed to compile ${this.displayName}`);
      return null;
    }
  }

  private updateEncodedBundle({ rewatch }: { rewatch: boolean }): void {
    const build = this.build({ rewatch }).then((encodedBundle) => {
      // Replaced by a newer build, or cleared because the watcher failed: this one may hold an old source.
      if (this.pendingBuild !== build) {
        return;
      }
      this.encodedBundle = encodedBundle;
      this.pendingBuild = null;
    });
    this.pendingBuild = build;
  }

  private watch(): fs.FSWatcher {
    const watcher = fs.watch(this.target, { recursive: false }, (_eventType, filename) => {
      log(chalk.yellow('↺') + chalk.dim(` [${this.label}] File changed, rebuilding...`));
      // The directory's own name means that it was deleted, moved or replaced.
      this.updateEncodedBundle({ rewatch: filename === path.basename(this.target) });
    });
    watcher.on('error', (err) => {
      this.encodedBundle = null;
      this.pendingBuild = null;
      logFailure(err, `Stopped watching ${this.displayName} for changes until its page is next requested`);
    });
    return watcher;
  }
}

class InstrumentLoaderMap {
  private instruments: InstrumentEntry[] = [];
  private loaders = new Map<string, InstrumentLoader>();

  constructor(
    private readonly target: string,
    private readonly verbose: boolean
  ) {}

  close(): void {
    for (const loader of this.loaders.values()) {
      loader.close();
    }
  }

  async getEncodedBundle(type: string, name: string): Promise<null | string> {
    const loader = this.loaders.get(`${type}/${name}`);
    if (!loader) {
      return null;
    }
    return loader.getEncodedBundle();
  }

  getInstrumentList(): InstrumentEntry[] {
    return this.instruments;
  }

  async init(): Promise<void> {
    for (const type of ['forms', 'interactive'] as const) {
      const typeDir = path.join(this.target, type);
      if (!fs.existsSync(typeDir)) {
        continue;
      }
      const entries = await fs.promises.readdir(typeDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) {
          continue;
        }
        const key = `${type}/${entry.name}`;
        this.instruments.push({ name: entry.name, type });
        this.loaders.set(key, new InstrumentLoader(path.join(typeDir, entry.name), key, this.verbose));
      }
    }
    this.instruments.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
    log(chalk.green('✓') + chalk.dim(` Found ${this.instruments.length} instruments`));
  }
}

type ServerMode = 'all' | 'single';

class SingleModeHandler {
  private instrumentLoader: InstrumentLoader;
  private runtimeMetadata: RuntimeMetadataMap;

  constructor(params: { instrumentLoader: InstrumentLoader; runtimeMetadata: RuntimeMetadataMap }) {
    this.instrumentLoader = params.instrumentLoader;
    this.runtimeMetadata = params.runtimeMetadata;
  }

  close(): void {
    this.instrumentLoader.close();
  }

  async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (req.method !== 'GET') {
      res.writeHead(405, { 'Content-Type': 'text/plain' });
      res.end('Method Not Allowed');
    } else if (req.url === '/') {
      const encodedBundle = await this.instrumentLoader.getEncodedBundle();
      if (encodedBundle) {
        const html = await this.renderPage({ encodedBundle, page: 'single' });
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`<!DOCTYPE html>${html}`);
      } else {
        res.writeHead(503, { 'Content-Type': 'text/plain' });
        res.end('Bundle Loading or Error (See Console)');
      }
    } else if (req.url?.startsWith('/runtime')) {
      const asset = await resolveRuntimeAsset(req.url.replace(/^\/?runtime\//, ''), this.runtimeMetadata);
      if (!asset) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
      } else {
        res.writeHead(200, { 'Content-Type': asset.contentType });
        res.end(asset.content);
      }
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
    }
  }

  private async renderPage(props: RootProps): Promise<string> {
    const clientBundle = await fs.promises
      .readFile(path.resolve(import.meta.dirname, 'client.js'), 'utf-8')
      .then((text) => `const __ROOT_PROPS__ = ${JSON.stringify(props)}; ${text}`);

    return renderToString(
      <html lang="en">
        <head>
          <meta charSet="UTF-8" />
          <meta content="width=device-width, initial-scale=1.0" name="viewport" />
          <title>Open Data Capture</title>
          <style>{atob(__TAILWIND_STYLES__)}</style>
        </head>
        <body>
          <div id="root">
            <Root {...props} />
          </div>
        </body>
        <script dangerouslySetInnerHTML={{ __html: clientBundle }} type="module" />
      </html>
    );
  }
}

class AllModeHandler {
  private loaderMap: InstrumentLoaderMap;
  private runtimeMetadata: RuntimeMetadataMap;
  private verbose: boolean;

  constructor(params: { loaderMap: InstrumentLoaderMap; runtimeMetadata: RuntimeMetadataMap; verbose: boolean }) {
    this.loaderMap = params.loaderMap;
    this.runtimeMetadata = params.runtimeMetadata;
    this.verbose = params.verbose;
  }

  close(): void {
    this.loaderMap.close();
  }

  async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (this.verbose) {
      res.on('finish', () => {
        log(`${chalk.dim(req.method)} ${req.url} ${chalk.dim(res.statusCode)}`);
      });
    }

    if (req.method !== 'GET') {
      res.writeHead(405, { 'Content-Type': 'text/plain' });
      res.end('Method Not Allowed');
      return;
    }

    if (req.url === '/') {
      const html = await this.renderPage({ instruments: this.loaderMap.getInstrumentList(), page: 'index' });
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!DOCTYPE html>${html}`);
      return;
    }

    const instrumentMatch = req.url?.match(/^\/(forms|interactive)\/([^/]+)\/?$/);
    if (instrumentMatch) {
      const [, type, name] = instrumentMatch;
      const decodedName = decodeURIComponent(name!);
      const encodedBundle = await this.loaderMap.getEncodedBundle(type!, decodedName);
      if (!encodedBundle) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Instrument Not Found or Failed to Compile (See Console)');
        return;
      }
      const html = await this.renderPage({
        encodedBundle,
        instrumentName: decodedName,
        instrumentType: type!,
        page: 'instrument'
      });
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!DOCTYPE html>${html}`);
      return;
    }

    if (req.url?.startsWith('/runtime')) {
      const asset = await resolveRuntimeAsset(req.url.replace(/^\/?runtime\//, ''), this.runtimeMetadata);
      if (!asset) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
      } else {
        res.writeHead(200, { 'Content-Type': asset.contentType });
        res.end(asset.content);
      }
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
  }

  private async renderPage(props: RootProps): Promise<string> {
    const clientBundle = await fs.promises
      .readFile(path.resolve(import.meta.dirname, 'client.js'), 'utf-8')
      .then((text) => `const __ROOT_PROPS__ = ${JSON.stringify(props)}; ${text}`);

    return renderToString(
      <html lang="en">
        <head>
          <meta charSet="UTF-8" />
          <meta content="width=device-width, initial-scale=1.0" name="viewport" />
          <title>Open Data Capture</title>
          <style>{atob(__TAILWIND_STYLES__)}</style>
        </head>
        <body>
          <div id="root">
            <Root {...props} />
          </div>
        </body>
        <script dangerouslySetInnerHTML={{ __html: clientBundle }} type="module" />
      </html>
    );
  }
}

export class Server {
  private handler: AllModeHandler | SingleModeHandler;
  private port: number;
  private server: http.Server;

  private constructor(params: { handler: AllModeHandler | SingleModeHandler; port: number }) {
    this.handler = params.handler;
    this.port = params.port;
    this.server = http.createServer((req, res) => {
      this.handler.handle(req, res).catch((err: unknown) => {
        logFailure(err, `Failed to handle ${req.method} ${req.url}`);
        // Never too late to send: both handlers finish every `await` before they write a head.
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Server Error');
      });
    });
  }

  static async create({
    mode,
    port,
    target,
    verbose
  }: {
    mode: ServerMode;
    port: number;
    target: string;
    verbose: boolean;
  }) {
    const runtimeMetadata = await generateMetadata({ rootDir: import.meta.dirname });

    if (mode === 'all') {
      const loaderMap = new InstrumentLoaderMap(target, verbose);
      await loaderMap.init();
      return new this({
        handler: new AllModeHandler({ loaderMap, runtimeMetadata, verbose }),
        port
      });
    }

    return new this({
      handler: new SingleModeHandler({
        instrumentLoader: new InstrumentLoader(target, '', verbose),
        runtimeMetadata
      }),
      port
    });
  }

  async start(): Promise<void> {
    return new Promise((resolve) => {
      this.server.listen(this.port, () => {
        log(
          `${chalk.green('✓') + chalk.bold(' Ready')}  ${chalk.dim('➜')}  ${chalk.cyan.underline(
            `http://localhost:${this.port}`
          )}`
        );
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    this.handler.close();
    return new Promise((resolve, reject) => {
      this.server.close((err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });
  }
}
