// Vercel Serverless Function: CORS & Session Proxy for flac.music.hi.cn
// Deployed automatically when you import this GitHub repo into Vercel (Free, zero server needed)

const TARGET_BASE = 'https://flac.music.hi.cn';
const ALLOWED_ACTS = new Set(['search', 'getUrl', 'getLyric', 'song', 'album', 'playlist', 'getShare']);

let cachedCookie = '';
let cookieExpireAt = 0;

async function ensureSessionCookie() {
  if (cachedCookie && Date.now() < cookieExpireAt) {
    return cachedCookie;
  }
  try {
    const res = await fetch(`${TARGET_BASE}/`, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      cachedCookie = setCookie.split(';')[0];
      cookieExpireAt = Date.now() + 1000 * 60 * 30; // 30 min
    }
  } catch {
    // Proceed without cookie if homepage fetch fails
  }
  return cachedCookie;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const act = String(req.query.act || '').trim();
  if (act === 'ping') {
    return res.status(200).json({ code: 0, msg: 'pong', provider: 'vercel' });
  }

  if (!ALLOWED_ACTS.has(act)) {
    return res.status(400).json({ code: -1, msg: `Unsupported action: ${act}` });
  }

  try {
    let bodyStr = '';
    if (typeof req.body === 'string') {
      bodyStr = req.body;
    } else if (req.body && typeof req.body === 'object') {
      bodyStr = new URLSearchParams(req.body).toString();
    } else {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      bodyStr = Buffer.concat(chunks).toString('utf8');
    }

    const cookie = await ensureSessionCookie();
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Referer': `${TARGET_BASE}/`,
      'Origin': TARGET_BASE,
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      'Accept': 'application/json, text/plain, */*',
    };
    if (cookie) headers['Cookie'] = cookie;

    const upstream = await fetch(`${TARGET_BASE}/ajax.php?act=${encodeURIComponent(act)}`, {
      method: 'POST',
      headers,
      body: bodyStr,
    });

    const newCookie = upstream.headers.get('set-cookie');
    if (newCookie) {
      cachedCookie = newCookie.split(';')[0];
      cookieExpireAt = Date.now() + 1000 * 60 * 30;
    }

    const text = await upstream.text();
    res.setHeader('Content-Type', 'application/json; charset=UTF-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(upstream.status).send(text);
  } catch (err) {
    return res.status(502).json({
      code: -1,
      msg: `代理请求上游失败: ${err.message || 'Unknown error'}`,
    });
  }
}
