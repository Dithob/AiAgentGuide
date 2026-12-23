import { defineConfig } from 'astro/config';
import remarkBreaks from 'remark-breaks';

// 与 scripts/sync-content.mjs 的 base 保持一致；输出到仓库根下的 astro/
// 线上：https://dithob.github.io/AiAgentGuide/astro/ ，书页在其 /book/ 下
export default defineConfig({
  site: 'https://dithob.github.io',
  base: '/AiAgentGuide/astro',
  outDir: '../astro',
  trailingSlash: 'always',
  publicDir: './public',
  markdown: {
    remarkPlugins: [remarkBreaks],
    shikiConfig: {
      themes: { light: 'github-light', dark: 'github-dark' },
      wrap: false,
    },
  },
  devToolbar: { enabled: false },
});
