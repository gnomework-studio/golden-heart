import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import type { Plugin } from 'vite';

/** Writes sw.js with the exact files of this build, so the installed game plays with no signal. */
export function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(_opts, bundle) {
      const still = readdirSync('public', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`);
      const hash = createHash('sha256');
      for (const path of still.sort()) hash.update(path).update(readFileSync(path));
      for (const [name, item] of Object.entries(bundle).sort(([a], [b]) => (a < b ? -1 : 1))) hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
      const files = ['./', ...still.map((p) => p.replace(/^public\//, './')), ...Object.keys(bundle).filter((n) => n !== 'index.html').map((n) => `./${n}`)];
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker(`golden-heart-${hash.digest('hex').slice(0, 12)}`, files) });
    },
  };
}

// The other Gnomework games share this origin and its caches, so only ever touch golden-heart-*.
const worker = (cache: string, files: string[]): string => `const CACHE = ${JSON.stringify(cache)};
const FILES = ${JSON.stringify(files)};
const full = (path) => new URL(path, self.registration.scope).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(full(f), { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('golden-heart-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Pages come from the network when it answers quickly, so a new version shows up on the next launch.
const page = async (request) => {
  try {
    const fresh = await fetch(request, { cache: 'no-cache', signal: AbortSignal.timeout(3000) });
    if (fresh.ok) return fresh;
  } catch { /* No signal. Play the saved copy. */ }
  return (await caches.match(full('./'), { cacheName: CACHE })) ?? fetch(request);
};

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  e.respondWith(request.mode === 'navigate' ? page(request)
    : caches.match(request, { cacheName: CACHE }).then((hit) => hit ?? fetch(request)));
});
`;
