const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'public, max-age=120, s-maxage=300, stale-while-revalidate=600'
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (!isAllowedOrigin(request, env)) {
      return json({ error: 'origin_not_allowed' }, 403);
    }

    if (request.method === 'OPTIONS') {
      return cors(new Response(null, { status: 204 }), request, env);
    }

    try {
      if (url.pathname === '/health') {
        return cors(json({ ok: true, now: new Date().toISOString() }), request, env);
      }

      if (url.pathname === '/v1/recipes/latest' && request.method === 'GET') {
        const response = await getLatestRecipes(request, env);
        return cors(response, request, env);
      }

      if (url.pathname === '/v1/feeds' && request.method === 'GET') {
        requireAdmin(request, env);
        const response = await listFeeds(env);
        return cors(response, request, env);
      }

      if (url.pathname === '/v1/feeds' && request.method === 'POST') {
        requireAdmin(request, env);
        const payload = await request.json();
        const response = await createFeed(env, payload);
        return cors(response, request, env);
      }

      if (url.pathname.startsWith('/v1/feeds/') && request.method === 'DELETE') {
        requireAdmin(request, env);
        const id = Number(url.pathname.split('/').pop());
        const response = await deleteFeed(env, id);
        return cors(response, request, env);
      }

      return cors(json({ error: 'not_found' }, 404), request, env);
    } catch (error) {
      return cors(json({ error: 'internal_error', detail: String(error?.message || error) }, 500), request, env);
    }
  }
};

async function getLatestRecipes(request, env) {
  const url = new URL(request.url);
  const limit = Math.min(Number(url.searchParams.get('limit') || 36), 120);

  const cacheKey = new Request(`${url.origin}/cache/latest?limit=${limit}`);
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const feeds = await env.DB.prepare(
    `SELECT id, name, feed_url FROM feeds WHERE active = 1 ORDER BY priority DESC, id DESC`
  ).all();

  const timeoutMs = Number(env.FEED_TIMEOUT_MS || 4000);
  const tasks = (feeds.results || []).map((f) => fetchLatestEntry(f, timeoutMs));
  const settled = await Promise.allSettled(tasks);

  const items = settled
    .filter((r) => r.status === 'fulfilled' && r.value)
    .map((r) => r.value)
    .sort((a, b) => new Date(b.fechaISO).getTime() - new Date(a.fechaISO).getTime())
    .slice(0, limit);

  const response = json(items, 200);
  response.headers.set('x-cache-status', 'MISS');
  await cache.put(cacheKey, response.clone());
  return response;
}

async function fetchLatestEntry(feed, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('timeout'), timeoutMs);

  try {
    const resp = await fetch(feed.feed_url, {
      signal: controller.signal,
      headers: {
        'user-agent': 'venalacocina-bot/1.0 (+https://www.venalacocina.com)'
      }
    });

    if (!resp.ok) {
      throw new Error(`Feed ${feed.feed_url} devolvió ${resp.status}`);
    }

    const xml = await resp.text();
    const item = extractLatestFromXml(xml);
    if (!item) return null;

    return {
      blog: feed.name,
      titulo: item.title || 'Receta sin título',
      link: item.link || '#',
      imagen: item.image || '',
      fechaISO: item.pubDate || new Date().toISOString()
    };
  } finally {
    clearTimeout(timer);
  }
}

function extractLatestFromXml(xml) {
  const normalized = xml.replace(/\n/g, ' ');
  const candidate = firstTagContent(normalized, 'item') || firstTagContent(normalized, 'entry');
  if (!candidate) return null;

  const title = decodeXml(firstTagContent(candidate, 'title'));
  const link = extractLink(candidate);
  const pubDate = parseDate(
    firstTagContent(candidate, 'pubDate') ||
      firstTagContent(candidate, 'published') ||
      firstTagContent(candidate, 'updated')
  );
  const image = extractImage(candidate);

  return { title, link, pubDate, image };
}

function firstTagContent(xml, tag) {
  const match = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? match[1] : '';
}

function extractLink(candidate) {
  const atomHref = candidate.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>(?:<\/link>)?/i);
  if (atomHref) return atomHref[1];

  const rssLink = firstTagContent(candidate, 'link')?.trim();
  if (rssLink) return rssLink;

  return '#';
}

function extractImage(candidate) {
  const media = candidate.match(/<media:content[^>]*url=["']([^"']+)["']/i);
  if (media) return media[1];

  const enclosure = candidate.match(/<enclosure[^>]*url=["']([^"']+)["'][^>]*type=["']image\//i);
  if (enclosure) return enclosure[1];

  const content = firstTagContent(candidate, 'content:encoded') || firstTagContent(candidate, 'description');
  const img = content?.match(/<img[^>]*src=["']([^"']+)["']/i);
  return img ? img[1] : '';
}

function parseDate(value) {
  if (!value) return new Date().toISOString();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function decodeXml(str = '') {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

async function listFeeds(env) {
  const rows = await env.DB.prepare(`SELECT id, name, feed_url, site_url, active, priority, updated_at FROM feeds ORDER BY priority DESC, id DESC`).all();
  return json(rows.results || [], 200);
}

async function createFeed(env, payload) {
  const name = String(payload?.name || '').trim();
  const feedUrl = String(payload?.feed_url || '').trim();
  const siteUrl = String(payload?.site_url || '').trim();
  const priority = Number(payload?.priority || 0);

  if (!name || !feedUrl) {
    return json({ error: 'name_and_feed_url_required' }, 400);
  }

  const result = await env.DB.prepare(
    `INSERT INTO feeds (name, feed_url, site_url, priority, active, updated_at)
     VALUES (?, ?, ?, ?, 1, datetime('now'))`
  ).bind(name, feedUrl, siteUrl, priority).run();

  return json({ ok: true, id: result.meta.last_row_id }, 201);
}

async function deleteFeed(env, id) {
  if (!Number.isInteger(id) || id <= 0) {
    return json({ error: 'invalid_id' }, 400);
  }

  await env.DB.prepare(`DELETE FROM feeds WHERE id = ?`).bind(id).run();
  return json({ ok: true, deleted: id }, 200);
}

function requireAdmin(request, env) {
  const token = request.headers.get('x-admin-token');
  if (!token || token !== env.ADMIN_TOKEN) {
    throw new Error('unauthorized');
  }
}

function isAllowedOrigin(request, env) {
  const allowed = String(env.ALLOWED_ORIGINS || '*');
  if (allowed === '*') return true;

  const origin = request.headers.get('origin');
  if (!origin) return true;

  return allowed.split(',').map((x) => x.trim()).includes(origin);
}

function cors(response, request, env) {
  const headers = new Headers(response.headers);
  const origin = request.headers.get('origin') || '*';
  const allowed = String(env.ALLOWED_ORIGINS || '*');

  headers.set('access-control-allow-origin', allowed === '*' ? '*' : origin);
  headers.set('access-control-allow-methods', 'GET,POST,DELETE,OPTIONS');
  headers.set('access-control-allow-headers', 'content-type,x-admin-token');
  headers.set('vary', 'origin');

  return new Response(response.body, { status: response.status, headers });
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: JSON_HEADERS
  });
}
