const CACHE_NAME = 'finixx-cache-v8';
const urlsToCache = [
  '/',
  '/manifest.json',
  '/assets/images/logo.png',
  '/assets/css/theme.css',
  '/assets/music/radio/tracks.json',
  '/games/2048/index.html',
  '/games/neon-drift/index.html',
  '/games/neon-drift/constants.js',
  '/games/neon-drift/models.js',
  '/games/neon-drift/track.js',
  '/games/neon-drift/game.js',
  '/games/neon-drift/vendor/three.module.js',
  '/games/neon-drift/vendor/three.core.js',
  '/games/ludo/index.html',
  '/games/ludo/style.css',
  '/games/ludo/constants.js',
  '/games/ludo/rules.js',
  '/games/ludo/ai.js',
  '/games/ludo/online.js',
  '/games/ludo/game.js',
  '/games/space-fire/index.html',
  '/games/space-fire/constants.js',
  '/games/space-fire/entities.js',
  '/games/space-fire/combat.js',
  '/games/space-fire/game.js',
  '/games/space-fire/ghg.png',
  '/games/space-fire/background.jpg',
  '/games/space-fire/UFO2.png',
  '/games/space-fire/asteriod.png',
  '/games/space-fire/asteriod2.png',
  '/games/pacman/index.html',
  '/games/pacman/style.css',
  '/assets/js/pacman.js',
  '/games/ping-pong/index.html',
  '/assets/js/pong.js',
  '/games/tic-tac-toe/index.html',
  '/games/tic-tac-toe/style.css',
  '/games/tic-tac-toe/game.js',
  '/games/scribble/index.html',
  '/games/scribble/scribble.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        return cache.addAll(urlsToCache);
      })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheWhitelist.indexOf(cacheName) === -1) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  // Ignore non-GET requests, cross-origin requests, API calls, and URLs with query params
  if (event.request.method !== 'GET') {
    return;
  }
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.search !== '') {
    return;
  }

  // Do not cache auth/account routes
  const skipDynamicAuthPaths = ['/login', '/profile', '/history'];
  const shouldCacheResponse = !skipDynamicAuthPaths.includes(url.pathname) && !url.pathname.match(/\.(mp4|webm|m4a|mp3)$/);

  // Network-first so updated game assets load immediately when online, with cache fallback offline
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (shouldCacheResponse && response && response.status === 200 && response.type === 'basic') {
          const responseToCache = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return response;
      })
      .catch(() => {
        return caches.match(event.request);
      })
  );
});
