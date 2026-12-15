-- =====================================================================
-- Vinum Academicum – dodaci za narudžbe: ručni unos (telefon/uživo), promjena broja, brisanje sa zapisnikom
-- Pokrenite CIJELU datoteku u Supabase > SQL Editor (nakon 001–003). Sigurno je pokrenuti više puta.
-- Postojeće narudžbe ostaju; dodaju se samo stupci i funkcije.
-- =====================================================================

alter table public.orders add column if not exists source text not null default 'web';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_source_chk') then
    alter table public.orders add constraint orders_source_chk check (source in ('web','telefon','uzivo','email','ostalo'));
  end if;
end $$;
alter table public.orders add column if not exists created_by_email text;
-- narudžba upisana uživo ne mora imati e-mail ni mobitel (web-obrazac ih i dalje traži)
alter table public.orders alter column email drop not null;
alter table public.orders alter column phone drop not null;
create index if not exists orders_number_lower_idx on public.orders (lower(order_number));

-- Zapisnik obrisanih narudžbi: bez osobnih podataka kupca (brisanje mora stvarno izbrisati podatke)
create table if not exists public.order_deletions (
  id                bigint generated always as identity primary key,
  order_number      text not null,
  status            text,
  total_amount      numeric(10,2),
  order_created_at  timestamptz,
  deleted_by        uuid,
  deleted_by_email  text,
  reason            text,
  deleted_at        timestamptz not null default now()
);
alter table public.order_deletions enable row level security;
drop policy if exists order_deletions_admin_read on public.order_deletions;
create policy order_deletions_admin_read on public.order_deletions for select to authenticated using (public.is_admin());
revoke all on public.order_deletions from anon;
revoke insert, update, delete on public.order_deletions from authenticated;

create or replace function public.valid_order_number(n text) returns boolean language sql immutable as $$
  select n ~ '^[A-Za-z0-9][A-Za-z0-9./_ -]{0,39}$'
$$;

-- ---------- Ručni unos narudžbe (poziva SAMO Edge Function nakon provjere administratora) ----------
-- p: customer_type, imena..., email, phone, pickup_method, customer_note, source, status (pending|confirmed),
--    order_number (neobavezno), actor_id, actor_email, admin_note,
--    items: [{product_id?, product_name?, quantity, unit_price? (prazno = cijena iz tablice products)}]
create or replace function public.admin_create_order(p jsonb)
returns table (o_id uuid, o_number text)
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_num text := nullif(btrim(coalesce(p->>'order_number','')), '');
  v_status text := case when p->>'status' = 'confirmed' then 'confirmed' else 'pending' end;
  v_source text := case when p->>'source' in ('telefon','uzivo','email','ostalo') then p->>'source' else 'ostalo' end;
  v_actor uuid := nullif(p->>'actor_id','')::uuid;
  v_item jsonb; v_prod public.products%rowtype; v_qty int; v_name text; v_price numeric(10,2);
  v_total numeric(10,2) := 0; v_priced boolean := true;
begin
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') not between 1 and 40 then
    raise exception 'INVALID_ITEMS';
  end if;
  if v_num is null then
    v_num := 'VA-' || to_char(now() at time zone 'Europe/Zagreb', 'YYYY') || '-' || lpad(nextval('public.order_number_seq')::text, 5, '0');
    while exists (select 1 from public.orders where lower(order_number) = lower(v_num)) loop
      v_num := 'VA-' || to_char(now() at time zone 'Europe/Zagreb', 'YYYY') || '-' || lpad(nextval('public.order_number_seq')::text, 5, '0');
    end loop;
  else
    if not public.valid_order_number(v_num) then raise exception 'INVALID_NUMBER'; end if;
    if exists (select 1 from public.orders where lower(order_number) = lower(v_num)) then raise exception 'NUMBER_TAKEN'; end if;
  end if;

  insert into public.orders (order_number, customer_type, first_name, last_name, company_name, oib, street_address, postal_code, city,
      contact_first_name, contact_last_name, email, phone, pickup_method, customer_note, admin_note, status, source, created_by_email,
      gdpr_consent, confirmed_at, confirmed_by)
  values (v_num, case when p->>'customer_type' = 'company' then 'company' else 'individual' end,
      nullif(btrim(p->>'first_name'),''), nullif(btrim(p->>'last_name'),''), nullif(btrim(p->>'company_name'),''), nullif(btrim(p->>'oib'),''),
      nullif(btrim(p->>'street_address'),''), nullif(btrim(p->>'postal_code'),''), nullif(btrim(p->>'city'),''),
      nullif(btrim(p->>'contact_first_name'),''), nullif(btrim(p->>'contact_last_name'),''),
      nullif(btrim(p->>'email'),''), nullif(btrim(p->>'phone'),''),
      case when p->>'pickup_method' = 'delivery' then 'delivery' else 'ftrr' end,
      nullif(btrim(p->>'customer_note'),''), nullif(btrim(p->>'admin_note'),''), v_status, v_source, p->>'actor_email',
      false, case when v_status = 'confirmed' then now() end, case when v_status = 'confirmed' then v_actor end)
  returning id into v_id;

  for v_item in select * from jsonb_array_elements(p->'items') loop
    v_qty := (v_item->>'quantity')::int;
    if v_qty is null or v_qty < 1 or v_qty > 1200 then raise exception 'INVALID_ITEMS'; end if;
    select * into v_prod from public.products pr where pr.id = v_item->>'product_id';
    v_name := coalesce(nullif(btrim(v_item->>'product_name'),''), v_prod.name);
    if v_name is null then raise exception 'INVALID_ITEMS'; end if;
    v_price := case when v_item ? 'unit_price' and nullif(v_item->>'unit_price','') is not null then (v_item->>'unit_price')::numeric
                    when v_item ? 'unit_price' then null else v_prod.price end;
    if v_price is not null and v_price < 0 then raise exception 'INVALID_ITEMS'; end if;
    insert into public.order_items (order_id, product_id, product_name, quantity, unit_price)
      values (v_id, v_prod.id, v_name, v_qty, v_price);
    if v_price is null then v_priced := false; else v_total := v_total + round(v_qty * v_price, 2); end if;
  end loop;

  update public.orders set total_amount = case when v_priced then v_total end where id = v_id;
  insert into public.order_status_history (order_id, from_status, to_status, changed_by, changed_by_email, note)
    values (v_id, null, v_status, v_actor, p->>'actor_email',
            'Narudžba upisana ručno (' || case v_source when 'telefon' then 'telefon' when 'uzivo' then 'uživo' when 'email' then 'e-mail' else 'ostalo' end || ')');
  return query select v_id, v_num;
exception when unique_violation then
  raise exception 'NUMBER_TAKEN';
end $$;

-- ---------- Promjena broja narudžbe ----------
create or replace function public.admin_set_order_number(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_num text := btrim(coalesce(p->>'order_number',''));
begin
  select * into o from public.orders where id = (p->>'order_id')::uuid for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.valid_order_number(v_num) then raise exception 'INVALID_NUMBER'; end if;
  if v_num = o.order_number then return jsonb_build_object('changed', false, 'order_number', v_num); end if;
  if exists (select 1 from public.orders where lower(order_number) = lower(v_num) and id <> o.id) then raise exception 'NUMBER_TAKEN'; end if;
  update public.orders set order_number = v_num where id = o.id;
  insert into public.order_status_history (order_id, from_status, to_status, changed_by, changed_by_email, note)
    values (o.id, o.status, o.status, nullif(p->>'actor_id','')::uuid, p->>'actor_email', 'Broj narudžbe promijenjen: ' || o.order_number || ' → ' || v_num);
  return jsonb_build_object('changed', true, 'order_number', v_num);
exception when unique_violation then raise exception 'NUMBER_TAKEN';
end $$;

-- ---------- Brisanje narudžbe (trajno; stavke, povijest i e-mail zapisi brišu se kaskadno) ----------
create or replace function public.admin_delete_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  select * into o from public.orders where id = (p->>'order_id')::uuid for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  insert into public.order_deletions (order_number, status, total_amount, order_created_at, deleted_by, deleted_by_email, reason)
    values (o.order_number, o.status, o.total_amount, o.created_at, nullif(p->>'actor_id','')::uuid, p->>'actor_email', nullif(btrim(coalesce(p->>'reason','')),''));
  delete from public.orders where id = o.id;
  return jsonb_build_object('deleted', true, 'order_number', o.order_number);
end $$;

revoke all on function public.admin_create_order(jsonb)     from public, anon, authenticated;
revoke all on function public.admin_set_order_number(jsonb) from public, anon, authenticated;
revoke all on function public.admin_delete_order(jsonb)     from public, anon, authenticated;
grant execute on function public.admin_create_order(jsonb)     to service_role;
grant execute on function public.admin_set_order_number(jsonb) to service_role;
grant execute on function public.admin_delete_order(jsonb)     to service_role;

-- ---------- Podaci prodavatelja na potvrdi narudžbe (mijenjaju se u panelu) ----------
insert into public.site_settings (key, value) values
  ('doc_company', jsonb_build_object(
     'naziv', 'Vinum Academicum d.o.o.', 'adresa', 'Vukovarska ul. 17, 34000 Požega', 'oib', '68603972982',
     'telefon', '+385 99 271 0088', 'email', 'imalcic@ftrr.hr', 'iban', '',
     'napomena', 'Ovaj dokument nije račun. Račun se izdaje pri preuzimanju i plaćanju vina.')),
  ('vat_rate', '25'::jsonb)
on conflict (key) do nothing;
