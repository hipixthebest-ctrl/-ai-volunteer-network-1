const CACHE = 'ai-network-v3';

self.addEventListener('install', (e) => {
    e.waitUntil(
        caches.open(CACHE).then(c => c.addAll([
            '/',
            '/app',
            '/login',
            '/download',
            '/manifest.json'
        ])).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        caches.keys().then(keys => 
            Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (e) => {
    if (e.request.url.includes('socket.io') || e.request.url.includes('/auth/')) return;
    
    e.respondWith(
        caches.match(e.request).then(cached => 
            cached || fetch(e.request).then(response => {
                if (e.request.method === 'GET' && response.ok) {
                    const clone = response.clone();
                    caches.open(CACHE).then(c => c.put(e.request, clone));
                }
                return response;
            }).catch(() => caches.match('/'))
        )
    );
});

self.addEventListener('push', (e) => {
    const data = e.data ? e.data.json() : {};
    e.waitUntil(
        self.registration.showNotification(data.title || 'AI Network', {
            body: data.body || 'Новое уведомление',
            icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">🧠</text></svg>',
            badge: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">🧠</text></svg>',
            vibrate: [200, 100, 200],
            tag: 'ai-network'
        })
    );
});
