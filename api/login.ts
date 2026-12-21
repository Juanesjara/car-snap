import { json, limitDaily, login } from './_lib.js';

export async function POST(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => null)) as { user?: unknown; password?: unknown } | null;
  const user = typeof body?.user === 'string' ? body.user.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  // Cada intento gasta cupo: frena a quien pruebe contraseñas.
  const limited = await limitDaily(req, 'logins');
  if (limited) return limited;

  const token = await login(user, password).catch((e) => {
    console.error('login', e);
    return null;
  });
  return token ? json({ token }) : json({ error: 'Usuario o contraseña incorrectos.' }, 401);
}
