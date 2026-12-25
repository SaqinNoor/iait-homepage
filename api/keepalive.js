// Supabase keep-alive endpoint: GET /api/keepalive
//
// Supabase Free projects pause after about a week without database activity.
// Vercel Cron calls this four times a day, and UptimeRobot polls it as an
// external monitor. Each call runs a real PostgREST query against the
// RLS-protected public.profiles table with the public anon key. The anon role
// has no SELECT policy there, so PostgREST returns [] (HTTP 200) without
// exposing data while still exercising Postgres.
//
// Replies 200 when the query works. Replies 503 when Supabase reports the
// project is paused (HTTP 540), 502 for other upstream failures, and 500 when
// the environment is not configured, so uptime monitors mark the check down.

const UPSTREAM_TIMEOUT_MS = 8000;

function send(res, method, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(method === 'HEAD' ? undefined : JSON.stringify(payload));
}

module.exports = async function handler(req, res) {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return send(res, method, 405, { ok: false, error: 'Method not allowed' });
  }

  // Vercel already has VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY configured
  // for the static build. Plain names are accepted too for local testing.
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();

  if (!supabaseUrl || !anonKey) {
    console.error('keepalive: Supabase URL or anon key is missing from the environment');
    return send(res, method, 500, { ok: false, error: 'Keep-alive is not configured' });
  }

  let response;
  let text;
  try {
    response = await fetch(
      `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/profiles?select=id&limit=1`,
      {
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      },
    );
    text = await response.text();
  } catch (error) {
    console.error(`keepalive: Supabase request failed: ${error && error.message ? error.message : error}`);
    return send(res, method, 502, { ok: false, error: 'Supabase request failed' });
  }

  const checkedAt = new Date().toISOString();

  if (response.status === 540) {
    console.error('keepalive: Supabase reported HTTP 540 (project paused or unavailable)');
    return send(res, method, 503, {
      ok: false,
      status: response.status,
      error: 'Supabase project is paused or unavailable',
      checkedAt,
    });
  }

  if (!response.ok) {
    console.error(`keepalive: Supabase query returned HTTP ${response.status}`);
    return send(res, method, 502, {
      ok: false,
      status: response.status,
      error: 'Supabase query failed',
      checkedAt,
    });
  }

  let rows;
  try {
    rows = JSON.parse(text);
  } catch {
    rows = null;
  }

  if (!Array.isArray(rows)) {
    console.error('keepalive: Supabase query did not return a JSON array');
    return send(res, method, 502, {
      ok: false,
      status: response.status,
      error: 'Unexpected Supabase response',
      checkedAt,
    });
  }

  return send(res, method, 200, {
    ok: true,
    status: response.status,
    rows: rows.length,
    checkedAt,
  });
};
