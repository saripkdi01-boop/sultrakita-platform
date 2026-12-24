-- Jalankan SETELAH deploy kode baru terverifikasi, sebelum lockdown.
-- Jangan supabase db push; jalankan per bagian di SQL Editor.
begin;
revoke select on public.businesses from anon;
grant select (id, name, slug, category, description, city, province, address, phone,
  whatsapp, email, website, logo_url, cover_url, hours, latitude, longitude,
  is_verified, is_featured, view_count, created_at, updated_at, status)
  on public.businesses to anon;

do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ') into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'properties'
    and column_name <> 'verification_documents';
  execute 'revoke select on public.properties from anon';
  execute format('grant select (%s) on public.properties to anon', cols);
end $$;
commit;
