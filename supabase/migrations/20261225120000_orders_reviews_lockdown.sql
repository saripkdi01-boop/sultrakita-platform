begin;
do $$
begin
  if to_regclass('public.orders') is not null then
    revoke insert, update, delete on public.orders from anon, authenticated;
  end if;
  if to_regclass('public.reviews') is not null then
    revoke insert, update, delete on public.reviews from anon, authenticated;
  end if;
end $$;
commit;
