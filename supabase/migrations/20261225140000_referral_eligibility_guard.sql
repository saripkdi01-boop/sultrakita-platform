-- DRAFT Auth Batch 6 (Claude Sonnet 5.6, 25 Des 2026) — BELUM DIJALANKAN, BELUM DIUJI.
-- Tujuan: akun lama yang belum punya referred_by tidak bisa mengklaim referral;
-- hanya akun baru yang eligible. Batas 30 hari disetujui Suki 25 Des 2026
-- (usulan Claude 7 hari disetujui Suki, koreksi 25 Des 2026).
-- Urutan aman: jalankan HANYA setelah kode Batch 6 ter-deploy (route memetakan
-- error 'referral account not eligible' -> 422, callback menandai terminal).
-- Jalankan per bagian di SQL Editor, JANGAN supabase db push.
-- Uji dulu di salinan database. Samakan REFERRAL_FINGERPRINT_SALT dengan host lama.

begin;
create or replace function public.guard_referral_eligibility()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.referred_by is null and new.referred_by is not null
     and not exists (select 1 from auth.users u
       where u.id = new.auth_user_id and u.created_at > now() - interval '7 days') then
    raise exception 'referral account not eligible';
  end if;
  return new;
end $$;

drop trigger if exists referral_accounts_guard_eligibility on public.referral_accounts;
create trigger referral_accounts_guard_eligibility
before update of referred_by on public.referral_accounts
for each row execute function public.guard_referral_eligibility();
commit;
