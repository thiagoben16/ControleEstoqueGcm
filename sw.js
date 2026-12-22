const CACHE_NAME = 'estoque-pwa-v1';
const ASSETS_TO_CACHE = [
  '/',
  '/login.html',
  '/index.html',
  '/requisicoes.html',
  '/style.css',
  '/login.css',
  '/requisicoes.css'
];

// Instala e guarda os arquivos visuais básicos em cache
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE);
    })
  );
  self.skipWaiting();
});

// Limpa caches antigos quando você atualizar a versão
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    })
  );
});

// Estratégia Network-First: busca sempre os dados atualizados na rede
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
