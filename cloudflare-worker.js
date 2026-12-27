// Standalone Cloudflare Worker for GitHub Pages + Worker mode
// Paste this entire file into Cloudflare Workers (free 100,000 req/day),
// then paste your Worker URL (e.g. https://aether-proxy.yourname.workers.dev) into Settings in Aether Sound!

const TARGET_BASE = 'https://flac.music.hi.cn';
const ALLOWED_ACTS = new Set(['search', 'getUrl', 'getLyric', 'song', 'album', 'playlist', 'getShare']);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const act = (url.searchParams.get('act') || '').trim();

    if (act === 'ping' || !act) {
      return new Response(JSON.stringify({ code: 0, msg: 'pong', provider: 'cloudflare-worker' }), {
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=UTF-8' },
      });
    }

    if (act === 'download') {
      const targetUrl = url.searchParams.get('url');
      const filename = url.searchParams.get('filename') || 'track.mp3';
      if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
        return new Response('Invalid url', { status: 400, headers: CORS_HEADERS });
      }
      const audioRes = await fetch(targetUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
      });
      const outHeaders = new Headers(CORS_HEADERS);
      outHeaders.set('Content-Type', audioRes.headers.get('content-type') || 'application/octet-stream');
      const contentLen = audioRes.headers.get('content-length');
      if (contentLen) outHeaders.set('Content-Length', contentLen);
      outHeaders.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
      return new Response(audioRes.body, { status: audioRes.status, headers: outHeaders });
    }

    if (!ALLOWED_ACTS.has(act)) {
      return new Response(JSON.stringify({ code: -1, msg: `Unsupported action: ${act}` }), {
        status: 400,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=UTF-8' },
      });
    }

    try {
      const bodyText = await request.text();
      const homeRes = await fetch(`${TARGET_BASE}/`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
      });
      const setCookie = homeRes.headers.get('set-cookie');
      const headers = {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Referer': `${TARGET_BASE}/`,
        'Origin': TARGET_BASE,
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        'Accept': 'application/json, text/plain, */*',
      };
      if (setCookie) headers['Cookie'] = setCookie.split(';')[0];

      const upstream = await fetch(`${TARGET_BASE}/ajax.php?act=${encodeURIComponent(act)}`, {
        method: 'POST',
        headers,
        body: bodyText,
      });

      const respText = await upstream.text();
      return new Response(respText, {
        status: upstream.status,
        headers: {
          ...CORS_HEADERS,
          'Content-Type': 'application/json; charset=UTF-8',
          'Cache-Control': 'no-store',
        },
      });
    } catch (err) {
      return new Response(JSON.stringify({ code: -1, msg: `Proxy error: ${err.message}` }), {
        status: 502,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=UTF-8' },
      });
    }
  },
};
