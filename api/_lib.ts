// Archivos con "_" en /api no se exponen como endpoints en Vercel.
import { createHash, createHmac, scryptSync, timingSafeEqual } from 'node:crypto';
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

// Usuarios en Firestore: users/{nombre} = { hash } (scrypt). Se crean con scripts/usuario.mjs.
const users = db.collection('users');
const same = (a: string, b: string) =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
// La sesión incluye el hash: si cambias la contraseña, ese usuario tiene que volver a entrar.
const sign = (user: string, hash: string) =>
  createHmac('sha256', account.private_key).update(`login:${user}:${hash}`).digest('hex');
const hashOf = async (user: string): Promise<string | null> =>
  /^[a-z0-9_-]{1,32}$/.test(user) ? ((await users.doc(user).get()).get('hash') ?? null) : null;

export async function login(user: string, password: string): Promise<string | null> {
  const hash = await hashOf(user);
  if (!hash) return null;
  const [salt, key] = hash.split(':');
  const tried = scryptSync(password, Buffer.from(salt, 'hex'), 64).toString('hex');
  return same(tried, key) ? `${user}.${sign(user, hash)}` : null;
}

export async function requireUser(req: Request): Promise<Response | null> {
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  const dot = token.lastIndexOf('.');
  const user = token.slice(0, dot);
  try {
    const hash = dot > 0 ? await hashOf(user) : null;
    if (hash && same(token.slice(dot + 1), sign(user, hash))) return null;
  } catch (e) {
    console.error('requireUser', e);
    return json({ error: 'No se pudo verificar la sesión. Intenta más tarde.' }, 503);
  }
  return json({ error: 'Inicia sesión.' }, 401);
}

const WHAT = {
  analysis: 'análisis',
  saves: 'autos guardados',
  deletes: 'autos borrados',
  logins: 'intentos de inicio de sesión',
};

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
