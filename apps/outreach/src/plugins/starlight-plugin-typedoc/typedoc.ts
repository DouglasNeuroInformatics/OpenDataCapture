import path from 'node:path';
import url from 'node:url';

import type { AstroConfig, AstroIntegrationLogger } from 'astro';
import { Application, PageEvent, ParameterType, RendererEvent } from 'typedoc';
import type { RouterTarget, TypeDocOptions } from 'typedoc';
import type { MarkdownPageEvent, PluginOptions } from 'typedoc-plugin-markdown';

import { StarlightTypeDocLogger } from './logger';
import { addFrontmatter } from './markdown';
import { StarlightTypeDocRouter } from './router';
import { getStarlightTypeDocOutputDirectory } from './starlight';
import { StarlightTypeDocTheme } from './theme';

import type { StarlightTypeDocOptions } from './index';

const defaultTypeDocConfig: TypeDocConfig = {
  excludeInternal: true,
  excludePrivate: true,
  excludeProtected: true,
  githubPages: false,
  readme: 'none',
  router: 'starlight-typedoc',
  theme: 'starlight-typedoc'
};

const markdownPluginConfig: TypeDocConfig = {
  hideBreadcrumbs: true,
  hidePageHeader: true,
  hidePageTitle: true
};

async function generateTypeDoc(options: StarlightTypeDocOptions, config: AstroConfig, logger: AstroIntegrationLogger) {
  const baseOutputDirectory = options.output;
  const outputDirectory = `${options.locale}/${baseOutputDirectory}`;
  const outputPath = path.join(url.fileURLToPath(config.srcDir), 'content/docs', outputDirectory);

  const app = await bootstrapApp(
    options.entryPoints,
    options.tsconfig,
    outputDirectory,
    outputPath,
    config.base,
    logger
  );

  const pageUrls = new Map<RouterTarget, string>();
  app.renderer.on(RendererEvent.END, ({ pages }) => {
    for (const page of pages) {
      pageUrls.set(page.model, page.url);
    }
  });

  const reflections = await app.convert();

  if (
    (!reflections?.groups || reflections.groups.length === 0) &&
    !reflections?.children?.some((child) => (child.groups ?? []).length > 0)
  ) {
    throw new Error('Failed to generate TypeDoc documentation.');
  }

  await app.generateOutputs(reflections);

  return { baseOutputDirectory, pageUrls, reflections };
}

async function bootstrapApp(
  entryPoints: TypeDocOptions['entryPoints'],
  tsconfig: TypeDocOptions['tsconfig'],
  outputDirectory: string,
  outputPath: string,
  base: string,
  logger: AstroIntegrationLogger
) {
  const app = await Application.bootstrapWithPlugins({
    ...defaultTypeDocConfig,
    ...markdownPluginConfig,
    entryPoints,
    outputs: [{ name: 'markdown', path: outputPath }],
    plugin: ['typedoc-plugin-markdown'],
    tsconfig
  });
  app.logger = new StarlightTypeDocLogger(logger);
  app.renderer.defineRouter('starlight-typedoc', StarlightTypeDocRouter);
  app.renderer.defineTheme('starlight-typedoc', StarlightTypeDocTheme);
  app.renderer.on(PageEvent.BEGIN, (event) => {
    // @ts-expect-error - inherited code
    onRendererPageBegin(event);
  });
  app.renderer.on(PageEvent.END, (event) => {
    // @ts-expect-error - inherited code
    onRendererPageEnd(event);
  });
  app.options.addDeclaration({
    defaultValue: getStarlightTypeDocOutputDirectory(outputDirectory, base),
    help: 'The starlight-typedoc output directory containing the generated documentation markdown files relative to the `src/content/docs/` directory.',
    name: 'starlight-typedoc-output',
    type: ParameterType.String
  });

  return app;
}

function onRendererPageBegin(event: MarkdownPageEvent) {
  if (event.frontmatter) {
    event.frontmatter.editUrl = false;
    event.frontmatter.next = false;
    event.frontmatter.prev = false;
    event.frontmatter.title = event.model.name;
  }
}

function onRendererPageEnd(event: MarkdownPageEvent) {
  if (event.contents && !event.frontmatter) {
    event.contents = addFrontmatter(event.contents, {
      editUrl: false,
      next: false,
      prev: false,
      // Wrap in quotes to prevent issue with special characters in frontmatter
      title: `"${event.model.name}"`
    });
  }
}

type TypeDocConfig = Partial<Omit<TypeDocOptions, 'entryPoints' | 'tsconfig'> & PluginOptions>;

export { generateTypeDoc };
