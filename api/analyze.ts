import { GoogleGenerativeAI } from '@google/generative-ai';
import { decodeJpeg, json, limitDaily, requireUser } from './_lib.js';

const SYSTEM_PROMPT =
  'You are an expert car identifier. Analyze the image and return ONLY a valid JSON object ' +
  'with no markdown, no explanation. Schema: ' +
  '{ "marca": string, "modelo": string, "año": number | null, "motor": string | null, ' +
  '"transmision": string | null, "traccion": string | null, "carroceria": string | null, ' +
  '"color": string | null, "pais_origen": string | null, "notas": string | null } ' +
  'If you cannot identify the car, return { "error": "No car detected" }. ' +
  'All string values in Spanish. ' +
  // El modelo lite responde corto si no se le pide detalle.
  'Be specific and detailed, like a car enthusiast: motor with displacement, cylinders and aspiration ' +
  '(e.g. "1.6L Turbo 3 cilindros"); transmision with type and number of speeds; traccion with the system ' +
  'name if known; carroceria with doors; color describing exactly what you see. In "notas" write 1-3 ' +
  'sentences about what is visible in this specific car: generation, modifications, wraps, condition, ' +
  'plate or other details.';

// Acepta el nombre viejo: el valor ya está en Vercel y los Secret no se pueden releer.
const genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_KEY ?? process.env.VITE_GOOGLE_AI_KEY ?? '');

export async function POST(req: Request): Promise<Response> {
  const denied = await requireUser(req);
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { base64?: unknown } | null;
  const image = decodeJpeg(body?.base64);
  if (!image) return json({ error: 'Imagen inválida' }, 400);

  const limited = await limitDaily(req, 'analysis');
  if (limited) return limited;

  const model = genAI.getGenerativeModel({
    // gemini-2.5-flash ya no se da a proyectos nuevos; los flash grandes del plan gratis responden 503 seguido.
    model: 'gemini-3.1-flash-lite',
    systemInstruction: SYSTEM_PROMPT,
    generationConfig: { responseMimeType: 'application/json' },
  });

  let parsed: Record<string, unknown>;
  try {
    const result = await model.generateContent([
      { inlineData: { data: image.toString('base64'), mimeType: 'image/jpeg' } },
      'Identifica este auto y devuelve el JSON.',
    ]);
    parsed = JSON.parse(result.response.text()) as Record<string, unknown>;
  } catch {
    return json({ error: 'No se pudo analizar la imagen' }, 502);
  }

  if (parsed.error) return json({ error: String(parsed.error) }, 422);
  return json(parsed);
}
