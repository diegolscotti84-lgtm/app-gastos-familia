// Supabase Edge Function "leer-ticket": lee la foto de un ticket con Gemini.
// La clave de Gemini vive solo en el servidor (secreto GEMINI_API_KEY): el navegador nunca la ve.
// Solo la pueden usar miembros del hogar con sesión, con un límite diario por hogar (TICKETS_POR_DIA, por defecto 40).
//
// Despliegue (una vez): ver PASOS.md, apartado "Lectura de tickets para todos".
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const PROMPT = 'Eres un lector de tickets de compra de España. Devuelve SOLO JSON con: ' +
  'store (nombre del comercio), date (YYYY-MM-DD), total_eur (total pagado, número con punto decimal), ' +
  'card_last4 (últimos 4 dígitos de la tarjeta si aparecen, si no null), ' +
  'lines (lista de {name, qty, price_eur}). Si no ves un dato, pon null.';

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

let modelsCache: string[] | null = null;

// Modelos flash estables con visión, del más nuevo al más antiguo (igual que hacía la app).
async function pickModels(key: string): Promise<string[]> {
  if (modelsCache) return modelsCache;
  const forced = Deno.env.get('GEMINI_MODEL');
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=' + encodeURIComponent(key));
  if (!res.ok) throw new Error('No pude listar los modelos de Gemini (' + res.status + ')');
  const list = ((await res.json()).models || [])
    .filter((m: any) => {
      const name = String(m.name || '').replace('models/', '');
      return (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/.test(name) &&
        /flash/.test(name) && !/preview|exp|tts|image|embedding|live|audio|thinking/.test(name);
    })
    .map((m: any) => String(m.name).replace('models/', ''))
    .sort((a: string, b: string) => {
      const va = parseFloat((a.match(/gemini-(\d+(\.\d+)?)/) || [0, '0'])[1] as string);
      const vb = parseFloat((b.match(/gemini-(\d+(\.\d+)?)/) || [0, '0'])[1] as string);
      return vb !== va ? vb - va : Number(/lite/.test(a)) - Number(/lite/.test(b));
    });
  modelsCache = forced ? [forced, ...list.filter((m: string) => m !== forced)] : list;
  if (!modelsCache.length) throw new Error('La clave del servidor no tiene modelos de Gemini con visión');
  return modelsCache;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) return json({ error: 'Falta el secreto GEMINI_API_KEY en Supabase' }, 500);

  // Cliente con la sesión del usuario: todo pasa por el RLS de la base de datos.
  const auth = req.headers.get('Authorization') || '';
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, publicKey(), {
    global: { headers: { Authorization: auth } },
  });
  const { data: userData } = await sb.auth.getUser();
  const user = userData?.user;
  if (!user) return json({ error: 'Inicia sesión para leer tickets' }, 401);

  const { data: member } = await sb.from('household_members').select('household_id').eq('user_id', user.id).maybeSingle();
  if (!member) return json({ error: 'No perteneces a ningún hogar' }, 403);

  // Límite diario por hogar.
  const limit = parseInt(Deno.env.get('TICKETS_POR_DIA') || '40', 10);
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await sb.from('ticket_reads').select('id', { count: 'exact', head: true })
    .eq('household_id', member.household_id).gte('created_at', since);
  if ((count || 0) >= limit) return json({ error: 'Límite de ' + limit + ' tickets en 24 horas alcanzado. Prueba mañana.' }, 429);

  let body: { image?: string; mime?: string };
  try { body = await req.json(); } catch { return json({ error: 'Petición no válida' }, 400); }
  const image = body.image || '';
  if (!image || image.length > 8_000_000) return json({ error: 'Foto vacía o demasiado grande' }, 400);

  await sb.from('ticket_reads').insert({ household_id: member.household_id, user_id: user.id });

  let models: string[];
  try { models = await pickModels(key); } catch (e) { return json({ error: (e as Error).message }, 502); }

  for (let attempt = 0; attempt < 2; attempt++) {
    for (const model of models) {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model +
        ':generateContent?key=' + encodeURIComponent(key), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: body.mime || 'image/jpeg', data: image } }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      });
      if (res.status === 404 || res.status === 429 || res.status === 503) continue;
      const text = await res.text();
      if (!res.ok) return json({ error: 'Gemini respondió error ' + res.status, model }, 502);
      try {
        const out = JSON.parse(text).candidates[0].content.parts[0].text;
        return json({ model, data: JSON.parse(out.replace(/^```json\s*|```$/g, '').trim()) });
      } catch {
        return json({ error: 'No pude leer la respuesta de Gemini', model }, 502);
      }
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  return json({ error: 'Ningún modelo de Gemini respondió. Prueba más tarde.' }, 503);
});
