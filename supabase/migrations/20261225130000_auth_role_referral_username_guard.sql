-- Auth Batch 5 (Claude Sonnet 5.6, 25 Dec 2026) — DRAFT, BELUM DIJALANKAN, BELUM DIUJI.
-- JANGAN jalankan ke live sebelum prasyarat ini beres:
--   1. Cek definisi LIVE claim_referral + handle_new_user/handle_new_user_profile
--      dan policies profiles (query read-only bagian A Batch 5).
--   2. Uji seluruh file ini di salinan database dulu.
--   3. Bagian D (unique index username) hanya bila query duplikat lower(username)
--      hasilnya kosong.
--   4. Bagian C (revoke claim_referral) hanya bila SEMUA pemanggil memakai
--      service role. Grep repo 25 Dec 2026: pemanggil hanya
--      app/api/referral/route.ts (adminClient = SUPABASE_SERVICE_ROLE_KEY) dan
--      app/auth/callback/route.ts (admin = SUPABASE_SERVICE_ROLE_KEY).
--      Catatan: database/migrations/034_referral_antifraud_controls.sql sudah
--      memuat REVOKE ... FROM PUBLIC, anon, authenticated + GRANT ke service_role,
--      jadi bagian C mungkin sudah berlaku di live — verifikasi, jangan asumsi.
--   5. Bila panel admin mengubah role dengan sesi pengguna (authenticated),
--      pindahkan dulu ke service role, kalau tidak trigger bagian B akan
--      menolak perubahan role dari panel itu.
-- Urutan jalan yang disarankan setelah prasyarat: B, lalu C, lalu D.

-- B. Kunci role di profiles: pengguna tidak boleh mendaftar/mengubah diri
--    menjadi admin/super_admin lewat sesi anon/authenticated.
begin;
create or replace function public.guard_profile_role()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' and new.role::text in ('admin', 'super_admin') then
      raise exception 'role tidak diizinkan';
    elsif tg_op = 'UPDATE' and new.role is distinct from old.role then
      raise exception 'role tidak boleh diubah';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role before insert or update on public.profiles
for each row execute function public.guard_profile_role();
commit;

-- C. Kunci claim_referral ke service_role saja (fungsi menerima ID pengguna
--    sebagai parameter, jadi tidak boleh bisa dipanggil langsung klien).
do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc
    where proname = 'claim_referral' and pronamespace = 'public'::regnamespace
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- D. Username unik case-insensitive. HANYA jalankan bila query ini kosong:
--    select lower(username), count(*) from public.profiles
--    where username <> '' group by 1 having count(*) > 1;
create unique index if not exists profiles_username_lower_key
on public.profiles (lower(username)) where username <> '';
