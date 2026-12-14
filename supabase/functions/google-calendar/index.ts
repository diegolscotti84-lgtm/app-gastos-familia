// Supabase Edge Function "google-calendar": mantiene conectado Google Calendar sin pedir permisos cada hora.
// - POST { refresh_token }  -> guarda el permiso largo de Google de quien llama (tras pulsar "Conectar calendario").
// - POST {}                 -> devuelve un permiso nuevo de 1 hora para leer y crear eventos.
// El permiso largo y el secreto de Google viven solo en el servidor (secretos GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET).
//
// Despliegue (una vez): ver PASOS.md, apartado "Google Calendar siempre conectado".
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

// Clave pública del proyecto: la nueva (publishable) o, si no, la antigua (anon).
function publicKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}');
    const k = keys['default'] || Object.values(keys)[0];
    if (k) return String(k);
  } catch { /* sin claves nuevas */ }
  return Deno.env.get('SUPABASE_ANON_KEY') || '';
}

// Clave de servicio: la nueva (secret) o, si no, la antigua (service_role).
function serviceKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
    const k = keys['default'] || Object.values(keys)[0];
    if (k) return String(k);
  } catch { /* sin claves nuevas */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const clientId = Deno.env.get('GOOGLE_CLIENT_ID');
  const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET');
  if (!clientId || !clientSecret) return json({ error: 'Faltan los secretos GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en Supabase' }, 500);

  // Quién llama: se comprueba con su sesión de la app.
  const auth = req.headers.get('Authorization') || '';
  const sbUser = createClient(Deno.env.get('SUPABASE_URL')!, publicKey(), {
    global: { headers: { Authorization: auth } },
  });
  const { data: userData } = await sbUser.auth.getUser();
  const user = userData?.user;
  if (!user) return json({ error: 'Inicia sesión' }, 401);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey(), { auth: { persistSession: false } });

  let body: { refresh_token?: string } = {};
  try { body = await req.json(); } catch { /* cuerpo vacío */ }

  // Guardar el permiso largo recibido al conectar.
  if (body.refresh_token) {
    const { error } = await admin.from('google_tokens').upsert({
      user_id: user.id, refresh_token: String(body.refresh_token), updated_at: new Date().toISOString(),
    });
    if (error) return json({ error: 'No pude guardar la conexión: ' + error.message }, 500);
    return json({ ok: true });
  }

  // Dar un permiso nuevo de 1 hora.
  const { data: row, error: readErr } = await admin.from('google_tokens').select('refresh_token').eq('user_id', user.id).maybeSingle();
  if (readErr) return json({ error: 'No pude leer la conexión: ' + readErr.message }, 500);
  if (!row) return json({ error: 'reconectar', detail: 'Sin conexión guardada' }, 404);

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: row.refresh_token,
      grant_type: 'refresh_token',
    }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok || !out.access_token) {
    // invalid_grant: el permiso se retiró o caducó (por ejemplo, app de Google en modo "Prueba": 7 días).
    if (out.error === 'invalid_grant') {
      await admin.from('google_tokens').delete().eq('user_id', user.id);
      return json({ error: 'reconectar', detail: out.error_description || 'invalid_grant' }, 401);
    }
    return json({ error: 'Google respondió error ' + res.status, detail: out.error_description || out.error || '' }, 502);
  }
  return json({ access_token: out.access_token, expires_in: out.expires_in || 3600 });
});
