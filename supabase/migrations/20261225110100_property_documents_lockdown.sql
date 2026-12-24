begin;
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ') into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'properties'
    and column_name <> 'verification_documents';
  execute 'revoke select on public.properties from authenticated';
  execute format('grant select (%s) on public.properties to authenticated', cols);
end $$;
commit;
