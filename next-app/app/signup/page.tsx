import { Suspense } from 'react';
import '../login/login-wc.css';
import { AuthGate } from '@/components/auth/AuthGate';
import { AppLayout } from '@/components/layout/AppLayout';
import { isFacebookLoginEnabled } from '@/lib/settings/feature-flags';

// Flag disegarkan paling lama tiap 5 menit.
export const revalidate = 300;

export default async function SignupPage() {
  const facebookLoginEnabled = await isFacebookLoginEnabled();
  return (
    <AppLayout>
      <Suspense fallback={<div role="status" className="min-h-screen bg-[#f6faf8] p-6 text-center">Memuat…</div>}>
        <AuthGate initialMode="signup" facebookLoginEnabled={facebookLoginEnabled} />
      </Suspense>
    </AppLayout>
  );
}
