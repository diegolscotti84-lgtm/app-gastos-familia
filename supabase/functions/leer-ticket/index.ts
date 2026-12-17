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

// Solo 4 datos (el resto se rellena a mano): así la respuesta es mínima y llega en pocos segundos.
const PROMPT = 'Lee este ticket de compra de España y devuelve SOLO un JSON con 4 campos: ' +
  'store (nombre de la cadena o comercio, por ejemplo Lidl, Ahorramas, Mercadona), ' +
  'date (fecha de la compra en formato YYYY-MM-DD), ' +
  'total_eur (importe TOTAL pagado, número con punto decimal), ' +
  'card_last4 (últimos 4 dígitos de la tarjeta si aparecen, por ejemplo de ************3939 sería 3939; si no, null). ' +
  'No incluyas las líneas de productos. Si no ves un dato, pon null.';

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

const PREFERRED = ['gemini-3.6-flash', 'gemini-2.5-flash', 'gemini-3.5-flash', 'gemini-3.8-flash'];

// Forma fija de la respuesta: así Gemini no se enrolla ni se queda generando espacios sin fin.
const SCHEMA = {
  type: 'OBJECT',
  properties: {
    store: { type: 'STRING', nullable: true },
    date: { type: 'STRING', nullable: true },
    total_eur: { type: 'NUMBER', nullable: true },
    card_last4: { type: 'STRING', nullable: true },
  },
};

// plain: petición mínima, por si un modelo no acepta el esquema o el ajuste de razonamiento.
function requestBody(model: string, image: string, mime: string, plain: boolean): string {
  const gc: Record<string, unknown> = { responseMimeType: 'application/json', maxOutputTokens: 4096 };
  if (!plain) {
    gc.responseSchema = SCHEMA;
    // Razonamiento corto: leer un ticket no necesita pensar mucho y así tarda segundos, no minutos.
    if (/^gemini-2\.5-flash/.test(model)) gc.thinkingConfig = { thinkingBudget: 0 };
    else if (/^gemini-([3-9]|\d\d)/.test(model)) gc.thinkingConfig = { thinkingLevel: 'low' };
  }
  return JSON.stringify({
    contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data: image } }] }],
    generationConfig: gc,
  });
}

// Saca el JSON del ticket de la respuesta de Gemini (ignora las partes de "pensamiento").
function parseTicket(body: string): unknown {
  const cand = (JSON.parse(body).candidates || [])[0] || {};
  const text = ((cand.content || {}).parts || []).filter((p: any) => p.text && !p.thought).map((p: any) => p.text).join('');
  if (!text) throw new Error('respuesta vacía' + (cand.finishReason ? ' (' + cand.finishReason + ')' : ''));
  return JSON.parse(text.replace(/^\s*```(json)?\s*|\s*```\s*$/g, '').trim());
}

// Cada modelo tiene como mucho 30 s; en total, 75 s (la app deja de esperar a los 90 s).
const MODEL_TIMEOUT_MS = 30_000;
const TOTAL_MS = 75_000;

// Modelos flash estables con visión, del más nuevo al más antiguo (igual que hacía la app).
async function pickModels(key: string): Promise<string[]> {
  if (modelsCache) return modelsCache;
  const forced = Deno.env.get('GEMINI_MODEL');
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=' + encodeURIComponent(key));
  if (!res.ok) throw new Error('No pude listar los modelos de Gemini (' + res.status + ')');
  const list = ((await res.json()).models || [])
    .filter((m: any) => {
      const name = String(m.name || '').replace('models/', '');
      return (m.supportedGenerationMethods || []).includes('generateContent') && /^gemini-\d/.test(name) &&
        /flash/.test(name) && !/preview|exp|tts|image|embedding|live|audio|thinking/.test(name);
    })
    .map((m: any) => String(m.name).replace('models/', ''))
    .sort((a: string, b: string) => {
      // Primero los modelos estables y probados para tickets; luego el resto, del más nuevo al más antiguo.
      const pa = PREFERRED.includes(a) ? PREFERRED.indexOf(a) : 99;
      const pb = PREFERRED.includes(b) ? PREFERRED.indexOf(b) : 99;
      if (pa !== pb) return pa - pb;
      const la = Number(/lite/.test(a)), lb = Number(/lite/.test(b));
      if (la !== lb) return la - lb;
      const va = parseFloat((a.match(/gemini-(\d+(\.\d+)?)/) || [0, '0'])[1] as string);
      const vb = parseFloat((b.match(/gemini-(\d+(\.\d+)?)/) || [0, '0'])[1] as string);
      return vb - va;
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

  let body: { image?: string; mime?: string; model?: string; attempt?: number };
  try { body = await req.json(); } catch { return json({ error: 'Petición no válida' }, 400); }
  const image = body.image || '';
  if (!image || image.length > 8_000_000) return json({ error: 'Foto vacía o demasiado grande' }, 400);

  // Un ticket cuenta una vez aunque la app pruebe varios modelos.
  if (!body.attempt || body.attempt <= 1) {
    await sb.from('ticket_reads').insert({ household_id: member.household_id, user_id: user.id });
  }

  const mime = body.mime || 'image/jpeg';

  // La app pide un modelo concreto (para enseñar cuál prueba): se intenta solo ese, con 30 s como máximo.
  const asked = String(body.model || '');
  if (/^gemini-[\w.-]*flash[\w.-]*$/.test(asked)) {
    let lastProblem = '';
    for (const plain of [false, true]) {
      let res: Response;
      try {
        res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + asked +
          ':generateContent?key=' + encodeURIComponent(key), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: requestBody(asked, image, mime, plain),
          signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
        });
      } catch {
        return json({ error: 'sin respuesta de Gemini en 30 s', model: asked, retry: true }, 504);
      }
      const text = await res.text();
      if (res.status === 400 && !plain) { lastProblem = 'error 400'; continue; }
      if (!res.ok) {
        let detail = '';
        try { detail = JSON.parse(text).error.message; } catch { detail = text.slice(0, 160); }
        return json({ error: 'Gemini respondió error ' + res.status + ': ' + detail, model: asked, retry: true }, 502);
      }
      try {
        return json({ model: asked, data: parseTicket(text) });
      } catch (e) {
        return json({ error: 'respuesta no válida: ' + (e as Error).message, model: asked, retry: true }, 502);
      }
    }
    return json({ error: lastProblem || 'no respondió', model: asked, retry: true }, 502);
  }

  let models: string[];
  try { models = await pickModels(key); } catch (e) { return json({ error: (e as Error).message }, 502); }

  const started = Date.now();
  let lastProblem = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    for (const model of models) {
      for (const plain of [false, true]) {
        const left = TOTAL_MS - (Date.now() - started);
        if (left < 5_000) return json({ error: 'Gemini no respondió a tiempo (' + lastProblem + '). Prueba otra vez.' }, 504);
        let res: Response;
        try {
          res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model +
            ':generateContent?key=' + encodeURIComponent(key), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: requestBody(model, image, mime, plain),
            signal: AbortSignal.timeout(Math.min(MODEL_TIMEOUT_MS, left)),
          });
        } catch {
          lastProblem = model + ' tardó demasiado';
          break; // siguiente modelo
        }
        const text = await res.text();
        if (res.status === 400 && !plain) { lastProblem = model + ' error 400'; continue; } // sin esquema ni razonamiento
        if (res.status === 404 || res.status === 429 || res.status === 503) { lastProblem = model + ' error ' + res.status; break; }
        if (!res.ok) return json({ error: 'Gemini respondió error ' + res.status, model }, 502);
        try {
          return json({ model, data: parseTicket(text) });
        } catch (e) {
          lastProblem = model + ': ' + (e as Error).message;
          break;
        }
      }
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  return json({ error: 'Ningún modelo de Gemini respondió (' + lastProblem + '). Prueba más tarde.' }, 503);
});
