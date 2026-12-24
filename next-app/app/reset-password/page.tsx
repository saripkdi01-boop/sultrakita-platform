'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setError('');
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) { setError('Gagal menyimpan. Minta link reset baru atau pakai password lain.'); setBusy(false); return; }
    router.push('/dashboard');
  }

  return (
    <main className="mx-auto max-w-sm p-6">
      <form onSubmit={save} className="space-y-4">
        <label className="block font-semibold" htmlFor="new-password">Password baru (minimal 8 karakter)</label>
        <input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-xl border p-3" />
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="w-full rounded-xl bg-[#6d1f3c] p-3 text-white">{busy ? 'Menyimpan…' : 'Simpan password'}</button>
      </form>
    </main>
  );
}
