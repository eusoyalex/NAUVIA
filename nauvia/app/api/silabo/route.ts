import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { SILABO_PROMPT, sanitizeExtraction, type SilaboExtraction } from '@/lib/silabo';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
const LIMIT_PER_HOUR = 10;
const hits = new Map<string, number[]>(); // límite simple en memoria (por instancia)

function demoResult(): SilaboExtraction {
  const d = (n: number) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  return {
    passing_grade: 11,
    assessments: [
      { name: 'Práctica 1', weight_percent: 10 }, { name: 'Práctica 2', weight_percent: 10 },
      { name: 'Examen parcial', weight_percent: 30 }, { name: 'Proyecto', weight_percent: 15 }, { name: 'Examen final', weight_percent: 35 },
    ],
    rules: [
      { type: 'sustitutorio', description: 'El sustitutorio reemplaza la nota más baja entre el parcial y el final, si la mejora (ejemplo simulado).', params: { replaces: 'named', names: ['parcial', 'final'], only_if_higher: true } },
      { type: 'nota_eliminada', description: 'Se elimina la práctica con la nota más baja (ejemplo simulado).', params: { group: 'práctica', count: 1 } },
      { type: 'redondeo', description: 'La nota final se redondea al entero más cercano; 0.5 sube (ejemplo simulado).', params: { mode: 'half_up', decimals: 0 } },
      { type: 'asistencia_minima', description: 'Se requiere 70% de asistencia para rendir el examen final (ejemplo simulado).', params: { percent: 70 } },
    ],
    events: [
      { title: 'Práctica 1', kind: 'Práctica calificada', date: d(7) }, { title: 'Examen parcial', kind: 'Examen parcial', date: d(21), from_week: 1, to_week: 4 },
      { title: 'Entrega de proyecto', kind: 'Entrega de trabajo', date: d(35) }, { title: 'Examen final', kind: 'Examen final', date: d(56), from_week: 1, to_week: 8 },
    ],
    topics: ['Límites y continuidad', 'Derivadas', 'Aplicaciones de la derivada', 'Optimización', 'Integral definida', 'Técnicas de integración', 'Integrales impropias', 'Series']
      .map((title, i) => ({ week: i + 1, title })),
    warnings: ['Modo demo: estos datos son un ejemplo simulado, no provienen de tu archivo.'],
  };
}

export async function POST(req: Request) {
  const demo = process.env.NEXT_PUBLIC_DEMO !== '0' || process.env.NEXT_PUBLIC_REQUIRE_AUTH !== '1';
  let userId = 'demo';

  if (!demo) {
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!token || !url || !anon) return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
    const { data, error } = await createClient(url, anon).auth.getUser(token);
    if (error || !data.user) return NextResponse.json({ error: 'Sesión no válida.' }, { status: 401 });
    userId = data.user.id;
  }

  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < 3600_000);
  if (recent.length >= LIMIT_PER_HOUR) return NextResponse.json({ error: 'Alcanzaste el límite de lecturas por hora. Intenta más tarde.' }, { status: 429 });
  hits.set(userId, [...recent, now]);

  let file: File | null = null;
  try { const f = (await req.formData()).get('file'); file = f instanceof File ? f : null; } catch { /* sin archivo */ }
  if (!file) return NextResponse.json({ error: 'Adjunta un archivo.' }, { status: 400 });
  if (!ALLOWED.includes(file.type)) return NextResponse.json({ error: 'Formato no admitido. Usa PDF, PNG, JPG o WEBP (si es Word, guárdalo como PDF).' }, { status: 415 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'El archivo supera 8 MB.' }, { status: 413 });

  if (demo) { await new Promise((r) => setTimeout(r, 1500)); return NextResponse.json({ extraction: demoResult(), demo: true }); }

  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ error: 'El servidor no tiene configurada GEMINI_API_KEY.' }, { status: 500 });
  const model = process.env.GEMINI_MODEL || 'gemini-flash-latest';

  try {
    const base64 = Buffer.from(await file.arrayBuffer()).toString('base64');
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: SILABO_PROMPT }, { inline_data: { mime_type: file.type, data: base64 } }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json' },
      }),
      signal: AbortSignal.timeout(55_000),
    });
    if (res.status === 429) return NextResponse.json({ error: 'El servicio de IA está saturado o llegaste a su límite gratuito. Intenta en unos minutos.' }, { status: 503 });
    if (!res.ok) return NextResponse.json({ error: 'El servicio de IA no pudo procesar el archivo.' }, { status: 502 });
    const body = await res.json();
    const text: string | undefined = body?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text ?? '').join('');
    if (!text) return NextResponse.json({ error: 'No se obtuvo respuesta del sílabo. Prueba con otro archivo.' }, { status: 502 });
    const json = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
    return NextResponse.json({ extraction: sanitizeExtraction(json) });
  } catch {
    return NextResponse.json({ error: 'No se pudo leer el sílabo. Intenta de nuevo.' }, { status: 502 });
  }
}
