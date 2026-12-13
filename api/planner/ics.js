import { createClient } from '@supabase/supabase-js';
import { buildIcsString } from '../../src/utils/icsFeed.js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';

const supabase = (supabaseUrl && supabaseKey) ? createClient(supabaseUrl, supabaseKey) : null;

function sendText(res, status, body, contentType = 'text/plain; charset=utf-8', extraHeaders = {}) {
  if (typeof res.status === 'function' && typeof res.send === 'function') {
    res.setHeader('Content-Type', contentType);
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
    return res.status(status).send(body);
  }
  res.statusCode = status;
  res.setHeader('Content-Type', contentType);
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.end(body);
}

function getSupabase() {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';
  return (supabaseUrl && supabaseKey) ? createClient(supabaseUrl, supabaseKey) : null;
}

export default async function handler(req, res) {
  // Support both query param `token` or url param `[token]`
  const token = req.query?.token || req.url?.split('/ics/')[1]?.split('/')[0]?.split('?')[0];
  const supabase = getSupabase();

  if (!token || !/^[0-9a-f-]{36}$/i.test(token)) {
    return sendText(res, 400, 'Invalid calendar feed token');
  }

  if (!supabase) {
    return sendText(res, 500, 'Database not configured');
  }

  try {
    const { data, error } = await supabase.rpc('get_planner_feed_data', { p_token: token });
    if (error || !data) {
      return sendText(res, 404, 'Calendar feed not found');
    }

    const icsContent = buildIcsString(data);

    return sendText(res, 200, icsContent, 'text/calendar; charset=utf-8', {
      'Content-Disposition': 'inline; filename="andinu-planner.ics"',
      'Cache-Control': 'no-cache, no-store, max-age=0, must-revalidate'
    });
  } catch (err) {
    console.error('iCal feed error:', err);
    return sendText(res, 500, 'Internal Server Error');
  }
}
