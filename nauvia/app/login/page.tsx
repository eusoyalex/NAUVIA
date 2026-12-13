'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase';
import { ArrowLeft, GraduationCap } from 'lucide-react';

export default function LoginPage() {
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const previewName = fullName.trim().split(/\s+/)[0] || 'Alexandre';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const supabase = createClient();
      const redirectTo =
        typeof window !== 'undefined'
          ? `${window.location.origin}/auth/callback?next=/dashboard`
          : undefined;
      const result =
        mode === 'signup'
          ? await supabase.auth.signUp({
              email,
              password,
              options: {
                data: { full_name: fullName.trim() },
                ...(redirectTo ? { emailRedirectTo: redirectTo } : {}),
              },
            })
          : await supabase.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (mode === 'signup' && !result.data.session) {
        setMessage('Revisa tu correo para confirmar tu cuenta.');
      } else {
        router.push('/dashboard');
        router.refresh();
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'No se pudo completar la operación.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-10 inline-flex items-center gap-2 text-sm text-muted">
          <ArrowLeft size={16} /> Volver al inicio
        </Link>
        <div className="rounded-[2rem] border border-line bg-white p-7 shadow-soft sm:p-9">
          <div className="mb-8 flex items-center gap-2 font-semibold">
            <span className="rounded-xl bg-ink p-2 text-white">
              <GraduationCap size={20} />
            </span>{' '}
            {mode === 'signup' ? `${previewName} Space` : 'Tu Space'}
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">
            {mode === 'signup' ? 'Crea tu espacio' : 'Qué gusto verte'}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {mode === 'signup'
              ? 'Pon tu nombre y tu espacio aparecerá personalizado como tu propio Space.'
              : 'Ingresa para continuar con tus cursos.'}
          </p>
          <form onSubmit={submit} className="mt-8 space-y-4">
            {mode === 'signup' && (
              <label className="block text-sm font-medium">
                Tu nombre
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-line bg-paper px-4 py-3 outline-none focus:border-accent"
                  placeholder="Ej. Alexandre"
                />
              </label>
            )}
            <label className="block text-sm font-medium">
              Correo electrónico
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-2 w-full rounded-xl border border-line bg-paper px-4 py-3 outline-none focus:border-accent"
                placeholder="tu@correo.com"
              />
            </label>
            <label className="block text-sm font-medium">
              Contraseña
              <input
                required
                minLength={8}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-2 w-full rounded-xl border border-line bg-paper px-4 py-3 outline-none focus:border-accent"
                placeholder="Mínimo 8 caracteres"
              />
            </label>
            <button
              disabled={busy}
              className="w-full rounded-full bg-ink px-5 py-3 font-medium text-white hover:bg-accent disabled:opacity-50"
            >
              {busy ? 'Procesando...' : mode === 'signup' ? `Crear ${previewName} Space` : 'Iniciar sesión'}
            </button>
          </form>
          {message && (
            <p role="status" className="mt-4 rounded-xl bg-paper p-3 text-sm text-muted">
              {message}
            </p>
          )}
          <p className="mt-6 text-center text-sm text-muted">
            {mode === 'signup' ? '¿Ya tienes cuenta?' : '¿Primera vez aquí?'}{' '}
            <button
              onClick={() => {
                setMode(mode === 'signup' ? 'login' : 'signup');
                setMessage('');
              }}
              className="font-medium text-accent underline"
            >
              {mode === 'signup' ? 'Inicia sesión' : 'Crear cuenta'}
            </button>
          </p>
        </div>
      </div>
    </main>
  );
}
