// Archivos con "_" en /api no se exponen como endpoints en Vercel.
import { createHmac } from 'node:crypto';
import { Firestore } from '@google-cloud/firestore';
import { Storage } from '@google-cloud/storage';
import { spend, type Usage } from './_limit.js';

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

// JSON completo de la llave de la cuenta de servicio. Si falta una variable, la función
// falla al arrancar: mejor que un historial con las fotos rotas.
const account = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT!);
const google = {
  projectId: account.project_id,
  credentials: { client_email: account.client_email, private_key: account.private_key },
};

const db = new Firestore(google);
export const sightings = db.collection('car_sightings');
export const photos = new Storage(google).bucket(process.env.PHOTOS_BUCKET!);

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

const WHAT = { analysis: 'análisis', saves: 'autos guardados', deletes: 'autos borrados' };

// Gasta un análisis, guardado o borrado del día; devuelve la respuesta de rechazo si no quedan.
// Si el contador falla también rechaza: sin límite, cualquiera gasta la cuota y el espacio.
// ponytail: "persona" = IP, así que un mismo wifi comparte cupo; usar login si llega a molestar.
export async function limitDaily(req: Request, kind: keyof typeof WHAT): Promise<Response | null> {
  // Vercel pone x-real-ip y no deja que el cliente lo falsifique. Se guarda solo un hash.
  const who = createHmac('sha256', account.private_key)
    .update(req.headers.get('x-real-ip') ?? 'sin-ip')
    .digest('hex');
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const ref = db.doc(`limits/${kind}`);
  try {
    const result = await db.runTransaction(async (tx) => {
      const next = spend((await tx.get(ref)).data() as Usage | undefined, who, day);
      if (typeof next !== 'string') tx.set(ref, next);
      return next;
    });
    if (result === 'person') return json({ error: `Llegaste al límite de ${WHAT[kind]} de hoy. Vuelve mañana.` }, 429);
    if (result === 'total') return json({ error: `La app llegó al límite de ${WHAT[kind]} de hoy. Vuelve mañana.` }, 429);
    return null;
  } catch (e) {
    console.error('limitDaily', kind, e);
    return json({ error: 'No se pudo verificar el límite de uso. Intenta más tarde.' }, 503);
  }
}

// Decodifica base64 y exige que sea un JPEG de tamaño razonable.
export function decodeJpeg(base64: unknown): Buffer | null {
  if (typeof base64 !== 'string' || base64.length > MAX_IMAGE_BYTES * 1.4) return null;
  const buf = Buffer.from(base64, 'base64');
  if (buf.length < 4 || buf.length > MAX_IMAGE_BYTES) return null;
  if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null;
  return buf;
}
