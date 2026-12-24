begin;
revoke insert on public.property_inquiries from anon, authenticated;
commit;
