import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { parseUtmCookieServer, UTM_COOKIE } from '@/lib/utm';
import { parseReferralCookieServer, REF_COOKIE } from '@/lib/referral-attribution';
import { safeRedirectPath } from '@/lib/security/safe-redirect';

function decode(value: string) {
  try { return decodeURIComponent(value); } catch { return value; }
}

function requestCookies(request: Request) {
  return request.headers.get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const separator = part.indexOf('=');
      return {
        name: separator >= 0 ? part.slice(0, separator) : part,
        value: separator >= 0 ? decode(part.slice(separator + 1)) : '',
      };
    }) || [];
}

function safeRedirect(value: string | null) {
  const path = safeRedirectPath(value);
  const pathname = new URL(path, 'http://local').pathname.replace(/\/+$/, '');
  return ['/login', '/signup', '/auth/callback'].includes(pathname) ? '/dashboard' : path;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const next = url.searchParams.get('next');
  const safeNext = safeRedirect(next);

  if (!code) {
    return NextResponse.redirect(new URL('/login?error=auth_callback', url.origin));
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.redirect(new URL('/login?error=auth_config', url.origin));
  }

  const response = NextResponse.redirect(new URL(safeNext, url.origin));
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => requestCookies(request),
      setAll: (cookies: { name: string; value: string; options: CookieOptions }[]) => {
        cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data: session, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !session.user) {
    return NextResponse.redirect(new URL('/login?error=auth_callback', url.origin));
  }
  const user = session.user;
  response.headers.set('Cache-Control', 'private, no-store');

  // Satu query untuk role admin dan atribusi UTM. Best-effort.
  try {
    const utm = parseUtmCookieServer(request.headers.get('cookie'));
    if (safeNext === '/dashboard' || utm?.utm_source) {
      const { data: profile } = await supabase
        .from('profiles').select('role,utm_source').eq('id', user.id).maybeSingle();

      if (safeNext === '/dashboard' && (profile?.role === 'admin' || profile?.role === 'super_admin')) {
        response.headers.set('Location', new URL('/dashboard/admin', url.origin).toString());
      }

      if (utm?.utm_source && profile) {
        if (!profile.utm_source) {
          await supabase.from('profiles').update({
            utm_source: utm.utm_source,
            utm_medium: utm.utm_medium,
            utm_campaign: utm.utm_campaign,
          }).eq('id', user.id).is('utm_source', null);
        }
        response.cookies.set(UTM_COOKIE, '', { path: '/', maxAge: 0, sameSite: 'lax' });
      }
    }
  } catch {
    // Login tetap sukses tanpa redirect admin atau atribusi.
  }

  // Klaim referral first-touch untuk signup OAuth: baca cookie sk_ref lalu
  // panggil RPC claim_referral via service role (anti-fraud tetap jalan di DB).
  // Best-effort: kegagalan tidak menggagalkan login; cookie dipertahankan agar
  // klaim bisa dicoba lagi, kecuali statusnya terminal.
  try {
    const refCode = parseReferralCookieServer(request.headers.get('cookie'));
    const adminKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (refCode && adminKey && supabaseUrl && Date.now() <= Date.parse('2026-12-31T23:59:59.999Z')) {
        const { createClient } = await import('@supabase/supabase-js');
        const admin = createClient(supabaseUrl, adminKey, { auth: { persistSession: false, autoRefreshToken: false } });
        const eventKey = createHash('sha256').update(`signup:${user.id}:${refCode}`).digest('hex');
        const { error: claimError } = await admin.rpc('claim_referral', {
          p_referred_user_id: user.id,
          p_referral_code: refCode,
          p_source_channel: 'oauth',
          p_event_key: eventKey,
          p_metadata: {},
        });
        const message = claimError?.message || '';
        const terminal = !claimError || /already referred|not found|self referral|invalid referral claim|referral claim race|not eligible/i.test(message);
        if (terminal) {
          response.cookies.set(REF_COOKIE, '', { path: '/', maxAge: 0, sameSite: 'lax' });
        }
    }
  } catch {
    // Abaikan — login tetap sukses tanpa klaim referral.
  }

  return response;
}
