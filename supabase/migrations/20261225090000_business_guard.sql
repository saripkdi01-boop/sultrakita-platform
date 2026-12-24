begin;

-- 1. Kolom moderasi hanya boleh diubah admin atau proses server.
create or replace function public.guard_business_moderation()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if exists (select 1 from public.profiles p
             where p.id = auth.uid() and p.role in ('admin', 'super_admin')) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status not in ('draft', 'pending') then new.status := 'pending'; end if;
    new.is_verified := false;
    new.is_featured := false;
    new.view_count := 0;
    new.created_at := now();
  else
    if new.status is distinct from old.status and new.status not in ('draft', 'pending') then
      new.status := old.status;
    end if;
    new.is_verified := old.is_verified;
    new.is_featured := old.is_featured;
    new.view_count := old.view_count;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists businesses_guard_moderation on public.businesses;
create trigger businesses_guard_moderation
  before insert or update on public.businesses
  for each row execute function public.guard_business_moderation();

-- 3. Pemilik hanya boleh mengubah status inquiry.
revoke update on public.business_inquiries from anon, authenticated;
grant update (status) on public.business_inquiries to authenticated;

-- 4. Penghitung tampilan.
create or replace function public.increment_business_views(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.businesses set view_count = view_count + 1
  where id = p_id and status = 'approved';
end;
$$;

commit;
