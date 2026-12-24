begin;

-- Sengaja security invoker: current_user membedakan klien dari proses server.
create or replace function public.prevent_seller_publication_bypass()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  if exists (select 1 from public.profiles
             where id = auth.uid() and role in ('admin', 'super_admin')) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status is distinct from 'draft' then new.status := 'pending_review'; end if;
    new.is_admin_verified := false;
    new.is_bank_verified := false;
    new.is_featured := false;
    new.published_at := null;
    new.views_count := 0;
    new.favorites_count := 0;
    new.inquiries_count := 0;
    return new;
  end if;

  if new.is_admin_verified is distinct from old.is_admin_verified
     or new.is_bank_verified is distinct from old.is_bank_verified
     or new.is_featured is distinct from old.is_featured
     or new.published_at is distinct from old.published_at
     or (new.status is distinct from old.status and (
          new.status in ('available', 'rejected')
          or (new.status in ('sold', 'rented') and old.status not in ('available', 'sold', 'rented'))
        )) then
    raise exception 'Only an admin can change property publication or verification state';
  end if;
  new.views_count := old.views_count;
  new.favorites_count := old.favorites_count;
  new.inquiries_count := old.inquiries_count;
  return new;
end;
$$;

drop trigger if exists trg_prevent_seller_publication_bypass on public.properties;
create trigger trg_prevent_seller_publication_bypass
  before insert or update on public.properties
  for each row execute function public.prevent_seller_publication_bypass();

-- Restrictive: tetap berlaku apa pun nama policy lama.
drop policy if exists property_inquiries_insert_guard on public.property_inquiries;
create policy property_inquiries_insert_guard on public.property_inquiries
  as restrictive for insert to anon, authenticated
  with check (
    inquirer_id = auth.uid()
    and exists (select 1 from public.properties p
                where p.id = property_id and p.status in ('available', 'rented', 'sold'))
  );

drop policy if exists property_bids_insert_guard on public.property_bids;
create policy property_bids_insert_guard on public.property_bids
  as restrictive for insert to anon, authenticated
  with check (
    bidder_id = auth.uid()
    and bid_amount > 0
    and exists (select 1 from public.properties p
                where p.id = property_id and p.is_lelang and p.status = 'available'
                  and (p.auction_start_date is null or p.auction_start_date <= (now() at time zone 'Asia/Makassar')::date)
                  and (p.auction_end_date is null or p.auction_end_date >= (now() at time zone 'Asia/Makassar')::date))
  );

revoke update on public.property_inquiries from anon, authenticated;
grant update (status, scheduled_viewing_at) on public.property_inquiries to authenticated;

commit;
