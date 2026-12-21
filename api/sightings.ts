import { randomUUID } from 'node:crypto';
import { decodeJpeg, json, limitDaily, photos, requireUser, sightings } from './_lib.js';

const SPEC_KEYS = ['motor', 'transmision', 'traccion', 'carroceria', 'color', 'pais_origen', 'notas'];

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : null);
const num = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;

export async function GET(req: Request): Promise<Response> {
  const denied = await requireUser(req);
  if (denied) return denied;
  try {
    const { docs } = await sightings.orderBy('taken_at', 'desc').get();
    const expires = Date.now() + 60 * 60 * 1000;
    return json(
      await Promise.all(
        docs.map(async (d) => {
          const [photo_url] = await photos
            .file(d.get('photo_url'))
            .getSignedUrl({ version: 'v4', action: 'read', expires });
          return { ...d.data(), id: d.id, photo_url };
        }),
      ),
    );
  } catch (e) {
    console.error('GET sightings', e);
    return json({ error: 'No se pudo cargar el historial. Intenta más tarde.' }, 500);
  }
}

export async function POST(req: Request): Promise<Response> {
  const denied = await requireUser(req);
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return json({ error: 'Cuerpo inválido' }, 400);

  const image = decodeJpeg(body.photo);
  if (!image) return json({ error: 'Imagen inválida' }, 400);

  const source = body.source === 'camera' || body.source === 'gallery' ? body.source : null;
  const takenAt = new Date(typeof body.taken_at === 'string' ? body.taken_at : NaN);
  if (!source || isNaN(takenAt.getTime())) return json({ error: 'Datos inválidos' }, 400);

  const rawSpecs = (body.specs ?? {}) as Record<string, unknown>;
  const specs = Object.fromEntries(
    SPEC_KEYS.map((k) => [k, str(rawSpecs[k], k === 'notas' ? 2000 : 200)]),
  );

  // ponytail: un guardado que falla también gasta cupo, como un análisis fallido; devolverlo si molesta.
  const limited = await limitDaily(req, 'saves');
  if (limited) return limited;

  const id = randomUUID();
  const photo = photos.file(`${id}.jpg`);
  const sighting = sightings.doc(id);
  try {
    await photo.save(image, { contentType: 'image/jpeg', resumable: false });
    await sighting.create({
      created_at: new Date().toISOString(),
      photo_url: photo.name, // ruta dentro del bucket; GET la cambia por una URL firmada
      marca: str(body.marca),
      modelo: str(body.modelo),
      año: num(body.año, 1880, 2100),
      specs,
      latitude: num(body.latitude, -90, 90),
      longitude: num(body.longitude, -180, 180),
      taken_at: takenAt.toISOString(),
      source,
    });
  } catch (e) {
    console.error('POST sightings', e);
    // El error puede llegar con el auto ya guardado (respuesta perdida). Si no se puede
    // saber, se deja la foto: mejor una suelta que un auto sin foto.
    const saved = await sighting.get().then((s) => s.exists, () => null);
    if (saved) return json({ ok: true }, 201);
    if (saved === false) await photo.delete({ ignoreNotFound: true }).catch(() => {});
    return json({ error: 'No se pudo guardar el auto. Intenta más tarde.' }, 500);
  }

  return json({ ok: true }, 201);
}

export async function DELETE(req: Request): Promise<Response> {
  const denied = await requireUser(req);
  if (denied) return denied;
  const id = new URL(req.url).searchParams.get('id');
  if (!id || !/^[\w-]{1,64}$/.test(id)) return json({ error: 'Auto inválido' }, 400);

  const limited = await limitDaily(req, 'deletes');
  if (limited) return limited;

  try {
    const doc = sightings.doc(id);
    const snap = await doc.get();
    if (!snap.exists) return json({ ok: true });
    // Primero el auto: si falla la foto queda suelta, pero nunca un auto sin foto.
    await doc.delete();
    await photos.file(snap.get('photo_url')).delete({ ignoreNotFound: true }).catch((e) => console.error('DELETE photo', e));
    return json({ ok: true });
  } catch (e) {
    console.error('DELETE sightings', e);
    return json({ error: 'No se pudo borrar el auto. Intenta más tarde.' }, 500);
  }
}
