'use client';

import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowRight, Check, Eye, EyeOff, Facebook, LockKeyhole,
  Mail, ShieldCheck, Sparkles, UserRound, X, BriefcaseBusiness, House,
  ShoppingBag, UsersRound
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { usePreferences } from '@/lib/preferences';
import { getCoreLabels } from '@/lib/i18n/dictionaries';
import { mergeLabels } from '@/lib/i18n/dict-authprofile';
import { clearUtmCookie, readUtmFromCookie } from '@/lib/utm';
import { claimReferralBestEffort } from '@/lib/referral-claim-client';
import { safeRedirectPath } from '@/lib/security/safe-redirect';
import { NusantaraHero } from '@/components/illustrations';

const GOOGLE_OAUTH_GATEWAY_URL = process.env.NEXT_PUBLIC_GOOGLE_OAUTH_GATEWAY_URL || '';
const MAX_SIGNUP_AVATAR_BYTES = 5 * 1024 * 1024;

// TODO(launch): Tombol Login Facebook dikontrol feature flag — BUKAN hardcode.
// Urutan penentu nilai: (1) prop `facebookLoginEnabled` dari halaman /login & /signup
// (dibaca server-side dari site_settings via getFeatureFlags() — bisa diubah admin
// dari /admin/settings TANPA deploy ulang); (2) fallback env
// NEXT_PUBLIC_ENABLE_FACEBOOK_LOGIN (default di bawah = mati).
// Provider Facebook belum di-enable di dashboard Supabase (butuh akun/app Facebook
// bernama SUKI milik owner). Kode login Facebook TIDAK dihapus, hanya disembunyikan.
// Untuk menyalakan: (1) enable provider Facebook di dashboard Supabase,
// (2) nyalakan flag facebook_login_enabled di /admin/settings.

function prepareSignupAvatar(file: File, msgs: { canvas: string; process: string; read: string }): Promise<File> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);
    image.onload = () => {
      const size = Math.min(image.naturalWidth, image.naturalHeight);
      const sx = (image.naturalWidth - size) / 2;
      const sy = (image.naturalHeight - size) / 2;
      const canvas = document.createElement('canvas');
      canvas.width = 512; canvas.height = 512;
      const context = canvas.getContext('2d');
      if (!context) { URL.revokeObjectURL(objectUrl); reject(new Error(msgs.canvas)); return; }
      context.drawImage(image, sx, sy, size, size, 0, 0, 512, 512);
      canvas.toBlob(blob => {
        URL.revokeObjectURL(objectUrl);
        if (!blob) { reject(new Error(msgs.process)); return; }
        resolve(new File([blob], 'profile-avatar.jpg', { type: 'image/jpeg' }));
      }, 'image/jpeg', 0.88);
    };
    image.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error(msgs.read)); };
    image.src = objectUrl;
  });
}

function safeRedirect(value: string | null, fallback = '/dashboard') {
  const path = safeRedirectPath(value, fallback);
  const pathname = new URL(path, 'http://local').pathname.replace(/\/+$/, '');
  return ['/login', '/signup', '/auth/callback'].includes(pathname) ? fallback : path;
}

function authMessage(message: string, fallback: string) {
  return /rate limit|too many|security purposes/i.test(message)
    ? 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.'
    : fallback;
}

const PHONE_LOGIN_ENABLED = process.env.NEXT_PUBLIC_ENABLE_PHONE_LOGIN === 'true';

type Mode = 'login' | 'signup';


function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <a href="/" aria-label="SUKI Apps home" className="group flex items-center gap-2.5">
      <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-[13px] bg-[#0d4b43] shadow-[0_8px_24px_rgba(13,75,67,.16)] ring-1 ring-black/5">
        <img src="/brand/suki-logo-mark.svg" alt="" className="h-7 w-7 object-contain" />
      </span>
      {!compact && <span className="font-display text-[21px] font-bold tracking-[-.035em] text-[#123b35]">SUKI</span>}
    </a>
  );
}

function strength(password: string) {
  let score = 0;
  if (password.length >= 8) score++;
  if (/[A-Z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  return score;
}

// Normalisasi nomor Indonesia ke E.164 (+62...): terima 08xx, 62xx, +62xx,
// atau 8xx tanpa 0. Supabase signInWithOtp/verifyOtp wajib format E.164.
function normalizePhone(raw: string) {
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('+62')) return digits;
  if (digits.startsWith('62')) return `+${digits}`;
  if (digits.startsWith('0')) return `+62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `+62${digits}`;
  return digits;
}

function isValidPhone(raw: string) {
  return /^\+62[0-9]{8,13}$/.test(normalizePhone(raw));
}

const fieldClass = 'auth-input h-12 w-full rounded-[14px] border border-[#dce8e3] bg-[#fbfdfc] pl-11 pr-4 text-[14px] font-medium text-[#173f39] outline-none transition placeholder:text-[#9aada8] hover:border-[#c5dad3] focus:border-[#188875] focus:bg-white focus:ring-4 focus:ring-[#188875]/10';

export function AuthGate({
  initialMode = 'login',
  facebookLoginEnabled = process.env.NEXT_PUBLIC_ENABLE_FACEBOOK_LOGIN === 'true',
}: {
  initialMode?: Mode;
  /** Dikontrol server-side dari site_settings (admin) — lihat TODO di atas. */
  facebookLoginEnabled?: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<'email'|'google'|'facebook'|'phone'|null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // Metode form di bawah tombol sosial: email+password (default, perilaku lama)
  // atau login/daftar nomor HP via OTP SMS Supabase.
  const [method, setMethod] = useState<'email' | 'phone'>('email');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [phoneStep, setPhoneStep] = useState<'send' | 'verify'>('send');
  const [signupAvatar, setSignupAvatar] = useState<File | null>(null);
  const [signupAvatarPreview, setSignupAvatarPreview] = useState('');
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => { if (event.persisted) setBusy(null); };
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);
  const { language } = usePreferences();

  const t = mergeLabels(getCoreLabels(language), language);
  const score = useMemo(() => strength(password), [password]);

  // Label khusus HP: hanya ada di kamus id/en; bahasa lain fallback ke
  // Indonesia (jangan tampilkan undefined).
  const ph = (key: string, fallback: string) =>
    (t as Record<string, string | undefined>)[key] ?? fallback;

  useEffect(() => {
    if (params.get('error')) setError(t.authErrSocialSession);
  }, [params]);

  function changeMode(next: Mode) {
    setMode(next); setError(''); setNotice('');
    const query = params.toString();
    router.replace(`${next === 'login' ? '/login' : '/signup'}${query ? `?${query}` : ''}`);
  }

  async function selectSignupAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      setError(t.authErrPhotoType); return;
    }
    if (file.size > MAX_SIGNUP_AVATAR_BYTES) { setError(t.authErrPhotoSize); return; }
    try {
      const processed = await prepareSignupAvatar(file, { canvas: t.authErrCanvas, process: t.authErrPhotoProcess, read: t.authErrPhotoRead });
      setSignupAvatar(processed); setSignupAvatarPreview(URL.createObjectURL(processed)); setError('');
    } catch { setError(t.authErrPhotoProcessRetry); }
  }

  async function saveSignupAvatar(userId: string, file: File) {
    const objectPath = `${userId}/${crypto.randomUUID()}.jpg`;
    const { error: uploadError } = await supabase!.storage.from('avatars').upload(objectPath, file, {
      cacheControl: '3600', contentType: 'image/jpeg', upsert: false
    });
    if (uploadError) throw uploadError;
    const { data } = supabase!.storage.from('avatars').getPublicUrl(objectPath);
    const { error: profileError } = await supabase!.from('profiles').update({ avatar_url: data.publicUrl }).eq('id', userId);
    if (profileError) throw profileError;
  }

  async function social(provider: 'google'|'facebook') {
    if (provider === 'facebook' && !facebookLoginEnabled) { setError(t.authErrFacebookOff); return; }
    setBusy(provider); setError('');
    const next = safeRedirect(params.get('redirect'));
    try {
      if (provider === 'google' && GOOGLE_OAUTH_GATEWAY_URL) {
        const gateway = new URL(GOOGLE_OAUTH_GATEWAY_URL, window.location.origin);
        gateway.searchParams.set('next', next);
        window.location.assign(gateway.toString());
        return;
      }
      if (!supabase) { setBusy(null); setError(t.authErrNotConfigured); return; }
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (authError) { setBusy(null); setError(authMessage(authError.message, 'Login belum dapat dimulai. Coba lagi.')); }
    } catch {
      setBusy(null);
      setError('Koneksi bermasalah. Coba lagi.');
    }
  }

  async function finishLogin(userId?: string) {
    claimReferralBestEffort();
    let dest = safeRedirect(params.get('redirect'));
    if ((dest === '/dashboard' || dest === '/') && supabase && userId) {
      try {
        const { data: profile } = await supabase.from('profiles').select('role').eq('id', userId).maybeSingle();
        const role = (profile as { role?: string } | null)?.role;
        if (role === 'admin' || role === 'super_admin') dest = '/dashboard/admin';
      } catch {
        // Tetap ke tujuan default.
      }
    }
    router.push(dest);
  }

  async function sendPhoneOtp(event?: FormEvent) {
    event?.preventDefault();
    if (!PHONE_LOGIN_ENABLED) { setError(ph('authPhoneErrNotEnabled', 'Login nomor HP belum aktif. Silakan pakai Google atau email.')); return; }
    if (!supabase) { setError(t.authErrNotConfigured); return; }
    if (busy || cooldown > 0) return;
    if (!isValidPhone(phone)) { setError(ph('authPhoneErrInvalid', 'Nomor HP tidak valid. Contoh: 0812 3456 7890.')); return; }
    setBusy('phone'); setError(''); setNotice('');
    try {
      const { error: authError } = await supabase.auth.signInWithOtp({ phone: normalizePhone(phone) });
      if (authError) { setError(authMessage(authError.message, 'Kode belum dapat dikirim. Coba lagi.')); return; }
      setPhoneStep('verify');
      setCooldown(60);
      setNotice(ph('authPhoneNoticeSent', 'Kode OTP dikirim via SMS. Cek pesan masuk kamu.'));
    } catch {
      setError('Koneksi bermasalah. Coba lagi.');
    } finally {
      setBusy(null);
    }
  }

  async function verifyPhoneOtp(event: FormEvent) {
    event.preventDefault();
    if (!supabase) { setError(t.authErrNotConfigured); return; }
    const code = otp.replace(/\D/g, '');
    if (code.length < 6) { setError(ph('authPhoneErrOtpShort', 'Kode OTP 6 digit. Periksa SMS kamu.')); return; }
    setBusy('phone'); setError(''); setNotice('');
    try {
      const { data, error: authError } = await supabase.auth.verifyOtp({ phone: normalizePhone(phone), token: code, type: 'sms' });
      if (authError || !data.session) { setError(authMessage(authError?.message || '', 'Kode salah atau kedaluwarsa.')); return; }
      await finishLogin(data.session.user.id);
    } catch {
      setError('Koneksi bermasalah. Coba lagi.');
    } finally {
      setBusy(null);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!supabase) { setError(t.authErrNotConfigured); return; }
    setError(''); setNotice('');
    if (mode === 'signup') {
      if (username.length < 3 || !/^[a-zA-Z0-9_]+$/.test(username)) { setError(t.authErrUsername); return; }
      if (password !== confirm) { setError(t.authErrPasswordMismatch); return; }
      if (score < 4) { setError(t.authErrPasswordWeak); return; }
    }
    setBusy('email');
    let navigating = false;
    try {
      if (mode === 'signup') {
        const utm = readUtmFromCookie();
        const next = safeRedirect(params.get('redirect'), '/');
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(), password,
          options: {
            data: {
              username, full_name: fullName.trim(),
              ...(utm ? { utm_source: utm.utm_source, utm_medium: utm.utm_medium, utm_campaign: utm.utm_campaign } : {}),
            },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
          },
        });
        if (authError) {
          setError(/database error/i.test(authError.message)
            ? 'Pendaftaran gagal. Coba username lain.'
            : authMessage(authError.message, 'Pendaftaran belum berhasil. Periksa data atau coba masuk.'));
          return;
        }
        if (!data.session) { setNotice(signupAvatar ? t.authNoticeVerifyAvatar : t.authNoticeVerifyEmail); return; }
        if (signupAvatar && data.user) {
          try { await saveSignupAvatar(data.user.id, signupAvatar); }
          catch { setNotice(t.authNoticeAvatarPending); }
        }
        if (utm) clearUtmCookie();
        claimReferralBestEffort();
        navigating = true;
        router.push(next);
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) { setError(authMessage(authError.message, 'Gagal masuk. Periksa email, password, dan verifikasi email kamu.')); return; }
        navigating = true;
        await finishLogin(data.user.id);
      }
    } catch {
      navigating = false;
      setError('Koneksi bermasalah. Coba lagi.');
    } finally {
      if (!navigating) setBusy(null);
    }
  }

  async function forgot() {
    if (!supabase || !email) { setError(t.authErrEmailFirst); return; }
    setError(''); setNotice('');
    const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    if (authError) setError(authMessage(authError.message, 'Link belum dapat dikirim. Coba lagi.'));
    else setNotice(t.authNoticeResetSent);
  }

  return (
    <main className="auth-shell min-h-[100svh] bg-[#f6faf8] text-[#163e38] selection:bg-[#bcebdc] selection:text-[#123b35]">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-40 -top-40 h-[28rem] w-[28rem] rounded-full bg-[#d8f4e9] blur-3xl opacity-70" />
        <div className="absolute -bottom-48 -right-32 h-[30rem] w-[30rem] rounded-full bg-[#f3e8cb] blur-3xl opacity-60" />
        <div className="absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#d7eae3] opacity-50" />
      </div>

      <div className="relative mx-auto grid w-full max-w-[1240px] items-center gap-8 px-5 pb-8 pt-6 sm:px-7 lg:min-h-[calc(100svh-80px)] lg:grid-cols-[1fr_470px] lg:gap-16 lg:px-8 lg:pb-10">
        <section className="hidden lg:block">
          <div className="max-w-[590px]">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-[#d7e9e2] bg-white/65 px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-[.16em] text-[#39776c] backdrop-blur">
              <Sparkles size={14} /> {t.authHeroBadge}
            </div>
            <h1 className="font-display text-[clamp(3.4rem,5vw,5.4rem)] font-black leading-[.94] tracking-[-.055em] text-[#103e37]">
              {t.authHeroTitleA}
              <span className="mt-2 block text-[#188875]">{t.authHeroTitleB}</span>
            </h1>
            <p className="mt-7 max-w-[500px] text-[16px] leading-7 text-[#607d76]">
              {t.authHeroDesc}
            </p>

            <div className="mt-10 grid max-w-[550px] grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { icon: ShoppingBag, label: t.marketplace },
                { icon: House, label: t.property },
                { icon: BriefcaseBusiness, label: t.authFeatureJobs },
                { icon: UsersRound, label: t.groups },
              ].map(({ icon: Icon, label }) => (
                <div key={label} className="rounded-2xl border border-[#deebe6] bg-white/70 p-3.5 shadow-[0_8px_30px_rgba(21,73,64,.05)] backdrop-blur">
                  <Icon size={17} className="text-[#188875]" />
                  <span className="mt-8 block text-xs font-bold text-[#355951]">{label}</span>
                </div>
              ))}
            </div>

            <div className="mt-8 flex items-center gap-2 text-xs font-semibold text-[#718b85]">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[#e3f4ed]"><ShieldCheck size={15} className="text-[#188875]" /></span>
              {t.authSecureNote}
            </div>

            {/* Visual Transformation V1.0 — ilustrasi Digital Nusantara (dekoratif). */}
            <div className="dn-login-art" aria-hidden="true">
              <NusantaraHero />
            </div>
          </div>
        </section>

        <section className="auth-card mx-auto w-full max-w-[470px] rounded-[26px] border border-white/90 bg-white/95 p-4 shadow-[0_24px_80px_rgba(18,70,61,.13)] backdrop-blur-xl sm:p-5 lg:p-6">
          <div className="mb-5 flex items-center justify-between lg:hidden"><Logo compact /></div>

          <div className="grid grid-cols-2 rounded-[15px] bg-[#eef6f2] p-1" aria-label={t.authModeLabel}>
            <button type="button" onClick={() => changeMode('login')} aria-current={mode === 'login'} className={`min-h-10 rounded-[11px] text-[13px] font-extrabold transition focus:outline-none focus:ring-2 focus:ring-[#188875]/20 ${mode === 'login' ? 'bg-white text-[#153e38] shadow-sm' : 'text-[#718a84] hover:text-[#476961]'}`}>{t.login}</button>
            <button type="button" onClick={() => changeMode('signup')} aria-current={mode === 'signup'} className={`min-h-10 rounded-[11px] text-[13px] font-extrabold transition focus:outline-none focus:ring-2 focus:ring-[#188875]/20 ${mode === 'signup' ? 'bg-white text-[#153e38] shadow-sm' : 'text-[#718a84] hover:text-[#476961]'}`}>{t.register}</button>
          </div>

          <div className="mt-6">
            <h2 className="font-display text-[28px] font-black leading-tight tracking-[-.035em] text-[#123d36]">{mode === 'login' ? t.authWelcomeBack : t.authSignupTitle}</h2>
            <p className="mt-2 text-[13px] leading-5 text-[#718983]">{t.authSub}</p>
          </div>

          <div className={`mt-5 grid gap-2.5 ${facebookLoginEnabled ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <button type="button" disabled={!!busy} onClick={() => void social('google')} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[13px] border border-[#dce8e3] bg-white px-2.5 text-[12px] font-extrabold text-[#38564f] transition hover:-translate-y-px hover:border-[#c6d9d2] hover:shadow-sm focus:outline-none focus:ring-4 focus:ring-[#188875]/10 disabled:cursor-wait disabled:opacity-50">
              <span className="grid h-5 w-5 place-items-center rounded-full border border-[#e5ebe8] bg-white text-[13px] font-black text-[#4285f4]">G</span>
              {busy === 'google' ? '...' : t.authContinueGoogle}
            </button>
            {/* Tombol Facebook disembunyikan bila flag facebookLoginEnabled mati — lihat TODO di atas. */}
            {facebookLoginEnabled && (
            <button type="button" disabled={!!busy} onClick={() => void social('facebook')} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[13px] bg-[#1877f2] px-2.5 text-[12px] font-extrabold text-white transition hover:-translate-y-px hover:bg-[#166de0] focus:outline-none focus:ring-4 focus:ring-[#1877f2]/20 disabled:cursor-wait disabled:opacity-50">
              <Facebook size={16} fill="currentColor" /> {busy === 'facebook' ? '...' : 'Facebook'}
            </button>
            )}
          </div>

          {/* Tiga cara masuk/daftar: Google (di atas) + Email + Nomor HP. */}
          {PHONE_LOGIN_ENABLED && (
          <div className="mt-5 grid grid-cols-2 rounded-[15px] bg-[#eef6f2] p-1" aria-label={ph('authMethodLabel', 'Cara masuk')}>
            <button type="button" onClick={() => { setMethod('email'); setError(''); setNotice(''); }} aria-current={method === 'email'} className={`min-h-10 rounded-[11px] text-[13px] font-extrabold transition focus:outline-none focus:ring-2 focus:ring-[#188875]/20 ${method === 'email' ? 'bg-white text-[#153e38] shadow-sm' : 'text-[#718a84] hover:text-[#476961]'}`}>{t.profileEmail}</button>
            <button type="button" onClick={() => { setMethod('phone'); setError(''); setNotice(''); }} aria-current={method === 'phone'} className={`min-h-10 rounded-[11px] text-[13px] font-extrabold transition focus:outline-none focus:ring-2 focus:ring-[#188875]/20 ${method === 'phone' ? 'bg-white text-[#153e38] shadow-sm' : 'text-[#718a84] hover:text-[#476961]'}`}>{ph('authMethodPhone', 'Nomor HP')}</button>
          </div>
          )}

          <div className="my-5 flex items-center gap-3 text-[10px] font-bold uppercase tracking-[.12em] text-[#a0b1ac]">
            <span className="h-px flex-1 bg-[#e7efec]" /> {method === 'phone' ? ph('authOrPhone', 'atau nomor HP') : t.authOrEmail} <span className="h-px flex-1 bg-[#e7efec]" />
          </div>

          {method === 'email' ? (
          <form onSubmit={submit} className="space-y-2.5">
            {mode === 'signup' && (
              <>
                <div className="relative">
                  <label className="sr-only" htmlFor="fullName">{t.authFullName}</label>
                  <UserRound className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#78938c]" size={16} aria-hidden="true" />
                  <input id="fullName" required value={fullName} onChange={event => setFullName(event.target.value)} className={fieldClass} placeholder={t.authFullName} autoComplete="name" />
                </div>
                <div className="relative">
                  <label className="sr-only" htmlFor="username">{t.authUsername}</label>
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[13px] font-black text-[#78938c]" aria-hidden="true">@</span>
                  <input id="username" required value={username} onChange={event => setUsername(event.target.value.toLowerCase())} className={fieldClass} placeholder={t.authUsername} autoComplete="username" />
                </div>

                <div className="flex items-center gap-3 rounded-[14px] border border-[#dce8e3] bg-[#fbfdfc] p-2.5">
                  <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-[#e6f6ef] text-[11px] font-black text-[#188875]">
                    {signupAvatarPreview ? <img src={signupAvatarPreview} alt={t.authPhotoPreview} className="h-full w-full object-cover" /> : fullName.slice(0, 2).toUpperCase() || 'FK'}
                  </div>
                  <label className="min-w-0 flex-1 cursor-pointer">
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={selectSignupAvatar} className="sr-only" disabled={!!busy} />
                    <span className="block text-[12px] font-extrabold text-[#188875]">{signupAvatar ? t.authChangePhoto : t.authAddPhoto}</span>
                    <small className="mt-0.5 block text-[10px] leading-4 text-[#819891]">{t.authPhotoHint}</small>
                  </label>
                </div>
              </>
            )}

            <div className="relative">
              <label className="sr-only" htmlFor="email">{t.profileEmail}</label>
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#78938c]" size={16} aria-hidden="true" />
              <input id="email" type="email" required value={email} onChange={event => setEmail(event.target.value)} className={fieldClass} placeholder={t.authEmailPlaceholder} autoComplete="email" />
            </div>

            <div className="relative">
              <label className="sr-only" htmlFor="password">{t.authPassword}</label>
              <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#78938c]" size={16} aria-hidden="true" />
              <input id="password" type={showPassword ? 'text' : 'password'} required value={password} onChange={event => setPassword(event.target.value)} className={`${fieldClass} pr-11`} placeholder={t.authPassword} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
              <button type="button" onClick={() => setShowPassword(value => !value)} className="absolute right-2.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[#78938c] hover:bg-[#edf6f2] focus:outline-none focus:ring-2 focus:ring-[#188875]/20" aria-label={showPassword ? t.authHidePassword : t.authShowPassword}>
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            {mode === 'signup' && (
              <>
                <div className="flex gap-1.5 pt-0.5" aria-label={t.authPasswordStrength.replace('{score}', String(score))}>
                  {[1, 2, 3, 4].map(item => (
                    <span key={item} className={`h-1.5 flex-1 rounded-full transition-colors ${score >= item ? (score >= 4 ? 'bg-[#188875]' : score >= 2 ? 'bg-[#d9ad4e]' : 'bg-[#d67d69]') : 'bg-[#e7efec]'}`} />
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-[#7e958f]">
                  {[
                    [password.length >= 8, t.authPw8Chars], [/[A-Z]/.test(password), t.authPwUpper],
                    [/[0-9]/.test(password), t.authPwDigit], [/[^A-Za-z0-9]/.test(password), t.authPwSymbol]
                  ].map(([ok, label]) => <span key={label as string} className={ok ? 'text-[#188875]' : ''}>{ok ? <Check size={11} className="mr-1 inline" /> : <X size={11} className="mr-1 inline" />}{label as string}</span>)}
                </div>
                <div className="relative">
                  <label className="sr-only" htmlFor="confirm">{t.authConfirmPassword}</label>
                  <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#78938c]" size={16} aria-hidden="true" />
                  <input id="confirm" type={showPassword ? 'text' : 'password'} required value={confirm} onChange={event => setConfirm(event.target.value)} className={fieldClass} placeholder={t.authConfirmPassword} autoComplete="new-password" />
                </div>
              </>
            )}

            {mode === 'login' && (
              <div className="flex justify-end px-0.5 text-[11px]">
                <button type="button" onClick={() => void forgot()} className="min-h-10 font-extrabold text-[#188875] hover:underline focus:outline-none focus:ring-2 focus:ring-[#188875]/20">{t.authForgotPassword}</button>
              </div>
            )}

            {error && <div role="alert" className="rounded-[13px] border border-[#f4d9d3] bg-[#fff7f5] p-3 text-[11px] leading-5 text-[#a84f40]">{error}</div>}
            {notice && <div role="status" className="rounded-[13px] border border-[#d0eadf] bg-[#f0faf5] p-3 text-[11px] leading-5 text-[#187461]">{notice}</div>}

            <button type="submit" disabled={!!busy} className="group mt-0.5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-[#103f38] px-4 text-[13px] font-extrabold text-white shadow-[0_10px_26px_rgba(16,63,56,.17)] transition hover:-translate-y-px hover:bg-[#15594f] focus:outline-none focus:ring-4 focus:ring-[#188875]/20 disabled:cursor-wait disabled:opacity-60">
              {busy === 'email' ? t.authProcessing : mode === 'login' ? t.authLoginCta : t.authSignupCta}
              <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
            </button>
          </form>
          ) : (
          <form onSubmit={phoneStep === 'send' ? sendPhoneOtp : verifyPhoneOtp} className="space-y-2.5">
            {phoneStep === 'send' ? (
              <>
                <div className="relative">
                  <label className="sr-only" htmlFor="phone">{ph('authMethodPhone', 'Nomor HP')}</label>
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[13px] font-black text-[#78938c]" aria-hidden="true">+62</span>
                  <input id="phone" type="tel" required value={phone} onChange={event => setPhone(event.target.value)} className={fieldClass} placeholder={ph('authPhonePlaceholder', '812 3456 7890')} autoComplete="tel" inputMode="tel" />
                </div>
                <p className="px-0.5 text-[11px] leading-5 text-[#718983]">{ph('authPhoneNewAccountNote', 'Kode OTP dikirim via SMS. Nomor baru otomatis dibuatkan akun.')}</p>
              </>
            ) : (
              <>
                <div className="relative">
                  <label className="sr-only" htmlFor="otp">{ph('authPhoneOtpLabel', 'Kode OTP')}</label>
                  <ShieldCheck className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#78938c]" size={16} aria-hidden="true" />
                  <input id="otp" type="text" required value={otp} onChange={event => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} className={`${fieldClass} tracking-[0.3em]`} placeholder={ph('authPhoneOtpPlaceholder', '6 digit kode SMS')} autoComplete="one-time-code" inputMode="numeric" />
                </div>
                <div className="flex items-center justify-between px-0.5 text-[11px]">
                  <button type="button" onClick={() => { setPhoneStep('send'); setOtp(''); setError(''); setNotice(''); }} className="font-extrabold text-[#188875] hover:underline focus:outline-none focus:ring-2 focus:ring-[#188875]/20">{ph('authPhoneChangeNumber', 'Ganti nomor')}</button>
                  <button type="button" disabled={!!busy || cooldown > 0} onClick={() => void sendPhoneOtp()} className="font-extrabold text-[#188875] hover:underline focus:outline-none focus:ring-2 focus:ring-[#188875]/20 disabled:opacity-50">
                    {cooldown > 0 ? `Kirim ulang (${cooldown} dtk)` : ph('authPhoneResend', 'Kirim ulang kode')}
                  </button>
                </div>
              </>
            )}

            {error && <div role="alert" className="rounded-[13px] border border-[#f4d9d3] bg-[#fff7f5] p-3 text-[11px] leading-5 text-[#a84f40]">{error}</div>}
            {notice && <div role="status" className="rounded-[13px] border border-[#d0eadf] bg-[#f0faf5] p-3 text-[11px] leading-5 text-[#187461]">{notice}</div>}

            <button type="submit" disabled={!!busy || (phoneStep === 'send' && cooldown > 0)} className="group mt-0.5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-[#103f38] px-4 text-[13px] font-extrabold text-white shadow-[0_10px_26px_rgba(16,63,56,.17)] transition hover:-translate-y-px hover:bg-[#15594f] focus:outline-none focus:ring-4 focus:ring-[#188875]/20 disabled:cursor-wait disabled:opacity-60">
              {busy === 'phone' ? t.authProcessing
                : phoneStep === 'verify' ? ph('authPhoneVerifyCta', 'Verifikasi & masuk')
                : cooldown > 0 ? `Tunggu ${cooldown} dtk`
                : ph('authPhoneSendOtp', 'Kirim kode OTP')}
              <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
            </button>
          </form>
          )}

          <p className="mt-4 text-center text-[10px] leading-4.5 text-[#8ba29c]">
            {t.authTermsPrefix} <a href="/legal/terms" className="font-extrabold text-[#188875] hover:underline">{t.authTermsLink}</a> {t.authAnd} <a href="/legal/privacy" className="font-extrabold text-[#188875] hover:underline">{t.authPrivacyLink}</a> SUKI Apps.
          </p>
          <div className="mt-4 flex items-center justify-center gap-4 border-t border-[#edf2f0] pt-3.5 text-[10px] font-semibold text-[#8ba29c]">
            <span className="flex items-center gap-1"><ShieldCheck size={13} className="text-[#188875]" /> SSL Secure</span>
            <span className="flex items-center gap-1"><LockKeyhole size={12} className="text-[#188875]" /> {t.authDataProtected}</span>
          </div>
        </section>
      </div>
    </main>
  );
}
