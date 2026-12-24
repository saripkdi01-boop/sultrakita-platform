begin;
drop policy if exists business_inquiries_insert on public.business_inquiries;
revoke insert on public.business_inquiries from anon, authenticated;
commit;
