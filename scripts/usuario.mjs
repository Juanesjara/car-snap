// Crea o cambia un usuario de la app. Pide la contraseña sin mostrarla y guarda solo su hash.
// Uso: node --env-file=.env scripts/usuario.mjs <nombre>
import { randomBytes, scryptSync } from 'node:crypto';
import { Firestore } from '@google-cloud/firestore';

const user = process.argv[2]?.trim().toLowerCase();
if (!user || !/^[a-z0-9_-]{1,32}$/.test(user)) throw new Error('Uso: node --env-file=.env scripts/usuario.mjs <nombre>');

const ask = (q) =>
  new Promise((done) => {
    process.stdout.write(q);
    process.stdin.setRawMode(true).resume();
    let s = '';
    process.stdin.on('data', function on(b) {
      for (const c of b.toString()) {
        if (c === '\x03') process.exit(1);
        if (c === '\r' || c === '\n') {
          process.stdin.setRawMode(false).pause().off('data', on);
          process.stdout.write('\n');
          return done(s);
        }
        s = c === '\x7f' ? s.slice(0, -1) : s + c;
      }
    });
  });

const password = await ask(`Contraseña para ${user}: `);
if (password.length < 6) throw new Error('Mínimo 6 caracteres.');
if ((await ask('Repítela: ')) !== password) throw new Error('No coinciden.');

const salt = randomBytes(16);
const hash = `${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`;
const a = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT);
const db = new Firestore({ projectId: a.project_id, credentials: { client_email: a.client_email, private_key: a.private_key } });
await db.doc(`users/${user}`).set({ hash });
console.log(`Listo: ${user} guardado.`);
