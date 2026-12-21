import { useState, type FormEvent } from 'react';
import { ScreenHeader } from '../components/ScreenHeader';
import { login } from '../lib/api';

const INPUT =
  'w-full bg-surface border border-line text-ink placeholder-faint rounded-xl px-4 py-3 text-sm outline-none transition-colors focus:border-brand-500';

export function Login({ onDone }: { onDone: () => void }) {
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(user, password);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col h-full bg-base pt-safe">
      <ScreenHeader brand title="Iniciar sesión" />
      <form onSubmit={submit} className="flex flex-col gap-3 px-5">
        <input
          aria-label="Usuario"
          placeholder="Usuario"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          value={user}
          onChange={(e) => setUser(e.target.value)}
          className={INPUT}
        />
        <input
          type="password"
          aria-label="Contraseña"
          placeholder="Contraseña"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={INPUT}
        />
        {error && (
          <div className="bg-red-950/60 border border-red-800/70 rounded-xl px-4 py-3">
            <p className="text-red-200 text-sm">{error}</p>
          </div>
        )}
        <button
          type="submit"
          disabled={busy || !user || !password}
          className="w-full py-3 rounded-xl text-sm font-semibold bg-brand-600 active:bg-brand-700 text-white transition-colors duration-200 disabled:opacity-60"
        >
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}
