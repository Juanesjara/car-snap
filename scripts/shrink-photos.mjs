// Uso único: reduce las fotos ya subidas a 1600px JPEG (SOBREESCRIBE los originales
// en Supabase; deja una copia local en photo-backup/).
//   npm i --no-save sharp
//   node --env-file=.env scripts/shrink-photos.mjs
// .env necesita SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';

const BUCKET = 'car-photos';
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// ponytail: una sola página de 1000 archivos; paginar si el bucket crece más.
const { data: files, error } = await supabase.storage.from(BUCKET).list('', { limit: 1000 });
if (error) throw error;

for (const f of files) {
  if (!f.metadata || f.metadata.size < 600_000) continue; // carpeta o ya es pequeña
  const { data: blob, error: dlError } = await supabase.storage.from(BUCKET).download(f.name);
  if (dlError) throw dlError;
  const original = Buffer.from(await blob.arrayBuffer());
  mkdirSync('photo-backup', { recursive: true });
  writeFileSync(`photo-backup/${f.name}`, original); // copia local del original
  const small = await sharp(original)
    .rotate() // aplica la orientación EXIF antes de descartar los metadatos
    .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();
  const { error: upError } = await supabase.storage
    .from(BUCKET)
    .upload(f.name, small, { contentType: 'image/jpeg', upsert: true });
  if (upError) throw upError;
  console.log(`${f.name}: ${f.metadata.size} -> ${small.length} bytes`);
}
