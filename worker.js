const NO_CACHE_PATHS = new Set(['/sw.js', '/manifest.webmanifest']);

export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    const { pathname } = new URL(request.url);

    if (!NO_CACHE_PATHS.has(pathname)) return response;

    // The browser must check the service worker and manifest for updates.
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'no-cache');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
