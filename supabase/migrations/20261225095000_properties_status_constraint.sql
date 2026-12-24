-- Jalankan sebelum property_guard (20261225100000).
-- Jangan supabase db push; jalankan per bagian di SQL Editor.
begin;
alter table public.properties drop constraint properties_status_check;
alter table public.properties add constraint properties_status_check
  check (status in ('draft','pending_review','rejected','available','rented','sold','archived'));
commit;
