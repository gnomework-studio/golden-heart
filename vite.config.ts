import { defineConfig, type Plugin } from 'vite';
import { offline } from './pwa';

/** `npm run build:single` folds the JS and CSS into one self-contained index.html. */
function inlineEverything(): Plugin {
  return {
    name: 'inline-everything',
    enforce: 'post',
    generateBundle(_opts, bundle) {
      const html = bundle['index.html'];
      if (!html || html.type !== 'asset') return;
      let page = String(html.source).replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n?/g, '');
      for (const [name, item] of Object.entries(bundle)) {
        if (item.type === 'chunk') {
          const code = item.code.replace(/<\/script/g, '<\\/script');
          page = page.replace(/<script type="module"[^>]*><\/script>/, '');
          page = page.replace('</body>', () => `<script type="module">${code}</script></body>`);
          delete bundle[name];
        } else if (name.endsWith('.css')) {
          page = page.replace(/<link rel="stylesheet" crossorigin[^>]*>/, () => `<style>${String(item.source)}</style>`);
          delete bundle[name];
        }
      }
      html.source = page;
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [inlineEverything()] : [offline()],
  publicDir: mode === 'single' ? false : 'public',
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', assetsInlineLimit: mode === 'single' ? 1e6 : 0, chunkSizeWarningLimit: 900, modulePreload: false },
}));
