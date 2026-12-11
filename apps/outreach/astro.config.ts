import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';

import sitemap from '@astrojs/sitemap';
import starlight from '@astrojs/starlight';
import tailwind from '@tailwindcss/vite';
import { defineConfig, sharpImageService } from 'astro/config';

import { starlightTypeDocPlugin, starlightTypeDocSidebarGroup } from './src/plugins/starlight-plugin-typedoc';

const require = module.createRequire(import.meta.url);

const runtimeCoreRoot = path.dirname(require.resolve('@opendatacapture/runtime-core/package.json'));

// https://astro.build/config
export default defineConfig({
  build: {
    assets: '_assets'
  },
  compressHTML: true,
  image: {
    service: sharpImageService()
  },
  integrations: [
    sitemap({
      i18n: {
        defaultLocale: 'en',
        locales: {
          en: 'en',
          fr: 'fr'
        }
      }
    }),
    starlight({
      components: {
        SiteTitle: path.resolve(import.meta.dirname, './src/components/common/SiteTitle.astro')
      },
      customCss: [path.resolve(import.meta.dirname, './src/styles/starlight.css')],
      defaultLocale: 'en',
      disable404Route: true,
      favicon: '/favicon.ico',
      head: [
        {
          content: await fs.promises.readFile(
            path.resolve(import.meta.dirname, './src/scripts/theme-observer.js'),
            'utf-8'
          ),
          tag: 'script'
        }
      ],
      locales: {
        en: {
          label: 'English'
        },
        fr: {
          label: 'Français'
        }
      },
      markdown: {
        headingLinks: false,
        // Vite compiles MDX at its real path under /docs, not the symlinked path in src/content/docs
        processedDirs: ['../../docs']
      },
      plugins: [
        starlightTypeDocPlugin({
          entryPoints: [path.resolve(runtimeCoreRoot, 'lib/index.d.ts')],
          locale: 'en',
          output: 'runtime-core-docs',
          sidebar: {
            collapsed: true,
            label: 'Runtime Core API',
            translations: { fr: 'API de Runtime Core' }
          },
          tsconfig: path.resolve(runtimeCoreRoot, 'tsconfig.json')
        })
      ],
      sidebar: [
        {
          items: [{ autogenerate: { directory: 'docs/1-introduction' } }],
          label: 'Introduction'
        },
        {
          items: [{ autogenerate: { directory: 'docs/2-tutorials' } }],
          label: 'Tutorials',
          translations: { fr: 'Tutoriels' }
        },
        {
          items: [{ autogenerate: { directory: 'docs/3-guides' } }],
          label: 'Guides'
        },
        {
          items: [{ autogenerate: { directory: 'docs/4-concepts' } }],
          label: 'Concepts'
        },
        {
          items: [{ autogenerate: { directory: 'docs/5-reference' } }],
          label: 'Reference',
          translations: { fr: 'Référence' }
        },
        {
          label: 'Changelog',
          slug: 'docs/changelog',
          translations: { fr: 'Journal des modifications' }
        },
        starlightTypeDocSidebarGroup
      ],
      social: [
        {
          href: 'https://github.com/DouglasNeuroInformatics/OpenDataCapture',
          icon: 'github',
          label: 'GitHub'
        }
      ],
      tableOfContents: {
        maxHeadingLevel: 4,
        minHeadingLevel: 2
      },
      title: 'Open Data Capture'
    })
  ],
  output: 'static',
  redirects: {
    '/docs': '/en/docs/introduction/home',
    '/en/docs': '/en/docs/introduction/home',
    '/en/docs/updating/v2.0.0': '/en/docs/changelog/#200',
    '/fr/docs': '/fr/docs/introduction/home'
  },
  // Starlight imposed this on the whole site until 0.43; keeping it leaves every scoped style's specificity as it was
  scopedStyleStrategy: 'where',
  server: {
    port: parseInt(process.env.OUTREACH_DEV_SERVER_PORT ?? '4000', 10)
  },
  site: 'https://opendatacapture.org',
  vite: {
    plugins: [tailwind()],
    // this is necessary because the MDX imports will attempt to resolve from their actual location
    resolve: {
      alias: [
        { find: '@', replacement: path.resolve(import.meta.dirname, 'src') },
        // only the bare specifier: a prefix would also rewrite Starlight's own `@astrojs/starlight/components/*` imports
        {
          find: /^@astrojs\/starlight\/components$/,
          replacement: require.resolve('@astrojs/starlight/components')
        }
      ]
    }
  }
});
