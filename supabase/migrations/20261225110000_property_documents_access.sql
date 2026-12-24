begin;

alter table public.properties add column if not exists has_documents boolean
  generated always as (coalesce(cardinality(verification_documents) > 0, false)) stored;
grant select (has_documents) on public.properties to authenticated;

create or replace function public.get_property_documents(p_ids uuid[])
returns table (property_id uuid, documents text[])
language sql stable security definer set search_path = public as $$
  select p.id, p.verification_documents from public.properties p
  where p.id = any(p_ids)
    and (p.seller_id = auth.uid() or exists (
      select 1 from public.profiles pr
      where pr.id = auth.uid() and pr.role in ('admin', 'super_admin')));
$$;
revoke all on function public.get_property_documents(uuid[]) from public, anon;
grant execute on function public.get_property_documents(uuid[]) to authenticated;

drop policy if exists properties_admin_select on public.properties;
create policy properties_admin_select on public.properties for select to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'super_admin')));
drop policy if exists properties_admin_update on public.properties;
create policy properties_admin_update on public.properties for update to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'super_admin')))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'super_admin')));

-- Angka lelang dan masa unggulan tidak boleh diisi klien.
create or replace function public.guard_property_auction_fields()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('anon', 'authenticated') or exists (
    select 1 from public.profiles where id = auth.uid() and role in ('admin', 'super_admin')
  ) then return new; end if;
  if tg_op = 'INSERT' then
    new.current_bid := null; new.total_bids := 0; new.featured_until := null;
  else
    new.current_bid := old.current_bid; new.total_bids := old.total_bids;
    new.featured_until := old.featured_until;
  end if;
  return new;
end; $$;
drop trigger if exists trg_guard_property_auction on public.properties;
create trigger trg_guard_property_auction before insert or update on public.properties
  for each row execute function public.guard_property_auction_fields();

create or replace function public.update_property_stats()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'property_favorites' then
    if tg_op = 'INSERT' then
      update properties set favorites_count = favorites_count + 1 where id = new.property_id;
    else
      update properties set favorites_count = greatest(favorites_count - 1, 0) where id = old.property_id;
    end if;
  elsif tg_table_name = 'property_inquiries' and tg_op = 'INSERT' then
    update properties set inquiries_count = inquiries_count + 1 where id = new.property_id;
  elsif tg_table_name = 'property_bids' and tg_op = 'INSERT' then
    update properties set current_bid = greatest(coalesce(current_bid, 0), new.bid_amount),
      total_bids = total_bids + 1 where id = new.property_id;
  end if;
  return null;
end; $$;

commit;
