-- =====================================================================
-- Vinum Academicum – vizualni uređivač: novi elementi, skočni prozori, verzije stranice,
-- „nije na stanju”, statistika posjeta (bez kolačića).
-- Pokrenite CIJELU datoteku u Supabase > SQL Editor (NAKON 003 i 004). Sigurno je pokrenuti više puta.
-- Sve stane u besplatni Supabase paket: tablice su male, posjete se zbrajaju po danu (ne sprema se svaka posjeta).
-- =====================================================================

-- ---------- Vina: „na stanju” ----------
alter table public.products add column if not exists in_stock boolean not null default true;

-- Web-narudžba ne smije sadržavati vino koje nije na stanju (ručno upisane narudžbe smiju – odluka djelatnika).
-- Greška INVALID_PRODUCT već postoji u funkciji posalji-narudzbu → kupac vidi „vino trenutno nije dostupno”.
create or replace function public.order_items_stock_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.product_id is not null
     and exists (select 1 from public.orders o where o.id = new.order_id and o.source = 'web')
     and exists (select 1 from public.products p where p.id = new.product_id and not p.in_stock) then
    raise exception 'INVALID_PRODUCT';
  end if;
  return new;
end $$;
drop trigger if exists order_items_stock on public.order_items;
create trigger order_items_stock before insert on public.order_items for each row execute function public.order_items_stock_check();

-- ---------- Novi elementi (blokovi) koje djelatnici dodaju na stranicu ----------
create table if not exists public.site_blocks (
  id                uuid primary key default gen_random_uuid(),
  page              text not null check (page in ('index','kontakt','kosarica','gdpr')),
  type              text not null,
  data              jsonb not null default '{}'::jsonb,
  enabled           boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  updated_by_email  text
);
drop trigger if exists site_blocks_touch on public.site_blocks;
create trigger site_blocks_touch before insert or update on public.site_blocks for each row execute function public.touch_updated();

-- ---------- Skočni prozori ----------
create table if not exists public.site_popups (
  id                uuid primary key default gen_random_uuid(),
  name              text not null default 'Skočni prozor',
  enabled           boolean not null default false,
  data              jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  updated_by_email  text
);
drop trigger if exists site_popups_touch on public.site_popups;
create trigger site_popups_touch before insert or update on public.site_popups for each row execute function public.touch_updated();

-- ---------- Verzije stranice (za vraćanje i preuzimanje kopije) ----------
create table if not exists public.site_versions (
  id                bigint generated always as identity primary key,
  label             text,
  auto              boolean not null default false,
  snapshot          jsonb not null,
  created_at        timestamptz not null default now(),
  created_by_email  text
);
create index if not exists site_versions_created_idx on public.site_versions (created_at desc);

-- ---------- Statistika posjeta: zbroj po danu, stranici, uređaju i izvoru (bez kolačića i osobnih podataka) ----------
create table if not exists public.page_stats (
  day       date not null,
  path      text not null,
  device    text not null,
  source    text not null,
  views     int  not null default 0,
  visits    int  not null default 0,
  primary key (day, path, device, source)
);

create or replace function public.track_visit(p_path text, p_device text, p_source text, p_new boolean)
returns void language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Europe/Zagreb')::date;
  v_path text := case when p_path in ('index','kontakt','kosarica','gdpr') then p_path else 'ostalo' end;
  v_dev  text := case when p_device in ('mobitel','tablet','racunalo') then p_device else 'racunalo' end;
  v_src  text := case when p_source in ('izravno','google','facebook','instagram','druge stranice') then p_source else 'druge stranice' end;
begin
  insert into public.page_stats (day, path, device, source, views, visits)
  values (d, v_path, v_dev, v_src, 1, case when p_new then 1 else 0 end)
  on conflict (day, path, device, source) do update
    set views = public.page_stats.views + 1, visits = public.page_stats.visits + case when p_new then 1 else 0 end;
end $$;
revoke all on function public.track_visit(text, text, text, boolean) from public;
grant execute on function public.track_visit(text, text, text, boolean) to anon, authenticated;

-- ---------- RLS ----------
alter table public.site_blocks   enable row level security;
alter table public.site_popups   enable row level security;
alter table public.site_versions enable row level security;
alter table public.page_stats    enable row level security;
drop policy if exists site_blocks_admin on public.site_blocks;
create policy site_blocks_admin on public.site_blocks for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists site_popups_admin on public.site_popups;
create policy site_popups_admin on public.site_popups for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists site_versions_admin_read on public.site_versions;
create policy site_versions_admin_read on public.site_versions for select to authenticated using (public.is_admin());
drop policy if exists site_versions_admin_delete on public.site_versions;
create policy site_versions_admin_delete on public.site_versions for delete to authenticated using (public.is_admin());
drop policy if exists site_versions_admin_label on public.site_versions;
create policy site_versions_admin_label on public.site_versions for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists page_stats_admin_read on public.page_stats;
create policy page_stats_admin_read on public.page_stats for select to authenticated using (public.is_admin());
revoke all on public.site_blocks, public.site_popups, public.site_versions, public.page_stats from anon;
revoke insert on public.site_versions from authenticated;
revoke insert, update, delete on public.page_stats from authenticated;

-- ---------- Snimka cijelog sadržaja stranice ----------
create or replace function public.site_snapshot() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return jsonb_build_object(
    'format', 'vinum-academicum-stranica', 'verzija', 1, 'vrijeme', now(),
    'content',  coalesce((select jsonb_agg(jsonb_build_object('key', c.key, 'value', c.value, 'href', c.href, 'alt', c.alt, 'hidden', c.hidden)) from public.site_content c), '[]'::jsonb),
    'sections', coalesce((select jsonb_agg(jsonb_build_object('key', s.key, 'enabled', s.enabled)) from public.site_sections s), '[]'::jsonb),
    'settings', coalesce((select jsonb_agg(jsonb_build_object('key', s.key, 'value', s.value)) from public.site_settings s), '[]'::jsonb),
    'blocks',   coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'page', b.page, 'type', b.type, 'data', b.data, 'enabled', b.enabled)) from public.site_blocks b), '[]'::jsonb),
    'popups',   coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'enabled', p.enabled, 'data', p.data)) from public.site_popups p), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price', p.price, 'anchor_price', p.anchor_price, 'active', p.active,
                  'in_stock', p.in_stock, 'sort_order', p.sort_order, 'image_url', p.image_url, 'img_class', p.img_class, 'vrsta', p.vrsta, 'godina', p.godina,
                  'vol', p.vol, 'kolicina', p.kolicina, 'tip', p.tip, 'opis', p.opis, 'gastro', p.gastro, 'posluzivanje', p.posluzivanje, 'cuvanje', p.cuvanje)) from public.products p), '[]'::jsonb)
  );
end $$;

-- Spremi verziju (auto = automatska kopija; najviše 60 automatskih, starije se brišu)
create or replace function public.save_site_version(p_label text, p_auto boolean default false) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  insert into public.site_versions (label, auto, snapshot, created_by_email)
    values (nullif(btrim(coalesce(p_label,'')),''), coalesce(p_auto,false), public.site_snapshot(), (select auth.jwt()) ->> 'email')
    returning id into v_id;
  delete from public.site_versions where auto and id not in (select id from public.site_versions where auto order by created_at desc limit 60);
  return v_id;
end $$;

-- Vrati stranicu na snimku (iz popisa verzija ili iz preuzete datoteke). Prije vraćanja sprema se trenutno stanje.
-- Narudžbe se NIKAD ne diraju. Vina koja su dodana nakon snimke ostaju (samo se njihovi podaci ne mijenjaju).
create or replace function public.restore_site_snapshot(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p->>'format' is distinct from 'vinum-academicum-stranica' or jsonb_typeof(p->'content') is distinct from 'array' then
    raise exception 'INVALID_SNAPSHOT';
  end if;
  perform public.save_site_version('Prije vraćanja verzije', true);

  delete from public.site_content where true;
  insert into public.site_content (key, value, href, alt, hidden)
    select x->>'key', x->>'value', x->>'href', x->>'alt', coalesce((x->>'hidden')::boolean, false)
    from jsonb_array_elements(p->'content') x where coalesce(x->>'key','') ~ '^[a-z0-9][a-z0-9.\-]*$';

  delete from public.site_sections where true;
  insert into public.site_sections (key, enabled)
    select x->>'key', coalesce((x->>'enabled')::boolean, true) from jsonb_array_elements(coalesce(p->'sections','[]'::jsonb)) x where x->>'key' is not null;

  for r in select * from jsonb_array_elements(coalesce(p->'settings','[]'::jsonb)) loop
    insert into public.site_settings (key, value) values (r->>'key', r->'value')
      on conflict (key) do update set value = excluded.value;
  end loop;

  delete from public.site_blocks where true;
  insert into public.site_blocks (id, page, type, data, enabled)
    select coalesce((x->>'id')::uuid, gen_random_uuid()), x->>'page', x->>'type', coalesce(x->'data','{}'::jsonb), coalesce((x->>'enabled')::boolean, true)
    from jsonb_array_elements(coalesce(p->'blocks','[]'::jsonb)) x where x->>'page' in ('index','kontakt','kosarica','gdpr');

  delete from public.site_popups where true;
  insert into public.site_popups (id, name, enabled, data)
    select coalesce((x->>'id')::uuid, gen_random_uuid()), coalesce(x->>'name','Skočni prozor'), coalesce((x->>'enabled')::boolean, false), coalesce(x->'data','{}'::jsonb)
    from jsonb_array_elements(coalesce(p->'popups','[]'::jsonb)) x;

  for r in select * from jsonb_array_elements(coalesce(p->'products','[]'::jsonb)) loop
    update public.products set
      name = coalesce(r->>'name', name), price = (r->>'price')::numeric, anchor_price = (r->>'anchor_price')::numeric,
      active = coalesce((r->>'active')::boolean, active), in_stock = coalesce((r->>'in_stock')::boolean, in_stock),
      sort_order = coalesce((r->>'sort_order')::int, sort_order), image_url = r->>'image_url', img_class = r->>'img_class',
      vrsta = r->>'vrsta', godina = r->>'godina', vol = r->>'vol', kolicina = r->>'kolicina', tip = r->>'tip', opis = r->>'opis',
      gastro = r->>'gastro', posluzivanje = r->>'posluzivanje', cuvanje = r->>'cuvanje'
    where id = r->>'id';
  end loop;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.site_snapshot() from public, anon;
revoke all on function public.save_site_version(text, boolean) from public, anon;
revoke all on function public.restore_site_snapshot(jsonb) from public, anon;
grant execute on function public.site_snapshot() to authenticated;
grant execute on function public.save_site_version(text, boolean) to authenticated;
grant execute on function public.restore_site_snapshot(jsonb) to authenticated;

-- ---------- Javni podaci za stranicu: + novi elementi, skočni prozori, „na stanju” ----------
create or replace function public.public_site_data() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'content',  coalesce((select jsonb_object_agg(c.key, jsonb_strip_nulls(jsonb_build_object(
                    'v', c.value, 'h', c.href, 'a', c.alt, 'x', case when c.hidden then true end))) from public.site_content c), '{}'::jsonb),
    'sections', coalesce((select jsonb_object_agg(s.key, s.enabled) from public.site_sections s), '{}'::jsonb),
    'settings', coalesce((select jsonb_object_agg(s.key, s.value) from public.site_settings s
                          where s.key not in ('doc_company','vat_rate')), '{}'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object(
                    'id', p.id, 'name', p.name, 'price', p.price, 'anchor_price', p.anchor_price, 'sort_order', p.sort_order,
                    'in_stock', p.in_stock, 'image_url', p.image_url, 'img_class', p.img_class, 'vrsta', p.vrsta, 'godina', p.godina, 'vol', p.vol,
                    'kolicina', p.kolicina, 'tip', p.tip, 'opis', p.opis, 'gastro', p.gastro, 'posluzivanje', p.posluzivanje,
                    'cuvanje', p.cuvanje) order by p.sort_order, p.name) from public.products p where p.active), '[]'::jsonb),
    'blocks',   coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'page', b.page, 'type', b.type, 'data', b.data, 'enabled', b.enabled)
                    order by b.created_at) from public.site_blocks b), '[]'::jsonb),
    'popups',   coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'data', p.data, 'v', extract(epoch from p.updated_at)::bigint)
                    order by p.updated_at desc) from public.site_popups p where p.enabled), '[]'::jsonb)
  );
$$;
revoke all on function public.public_site_data() from public;
grant execute on function public.public_site_data() to anon, authenticated;
