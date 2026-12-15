-- =====================================================================
-- Vinum Academicum – uređivanje sadržaja stranice iz administracije
-- Pokrenite CIJELU datoteku jednom u Supabase > SQL Editor (nakon 001 i 002).
-- Postojeće tablice i narudžbe se NE mijenjaju; tablici products samo se DODAJU stupci.
-- Sigurno je pokrenuti više puta.
-- =====================================================================

-- ---------- Izmjene tekstova, slika, videa i poveznica ----------
-- Ključ (key) odgovara atributu data-va / data-va-img / data-va-video / data-va-bg / data-va-href / data-va-ph u HTML-u.
-- Ako za ključ nema retka, stranica prikazuje izvorni sadržaj iz HTML-a.
create table if not exists public.site_content (
  key               text primary key check (key ~ '^[a-z0-9][a-z0-9.\-]*$'),
  value             text,                 -- tekst / oblikovani tekst / adresa slike ili videa
  href              text,                 -- poveznica (za gumbe i poveznice)
  alt               text,                 -- opis slike
  hidden            boolean not null default false,  -- sakrij element na stranici
  updated_at        timestamptz not null default now(),
  updated_by_email  text
);

create table if not exists public.site_content_history (
  id                bigint generated always as identity primary key,
  key               text not null,
  old_row           jsonb,
  new_row           jsonb,
  changed_by_email  text,
  created_at        timestamptz not null default now()
);
create index if not exists site_content_history_key_idx on public.site_content_history (key, created_at desc);
create index if not exists site_content_history_created_idx on public.site_content_history (created_at desc);

-- ---------- Uključivanje / isključivanje dijelova stranice ----------
create table if not exists public.site_sections (
  key         text primary key,             -- npr. index.partneri (atribut data-va-section)
  enabled     boolean not null default true,
  updated_at  timestamptz not null default now(),
  updated_by_email text
);

-- ---------- Opće postavke ----------
create table if not exists public.site_settings (
  key         text primary key,
  value       jsonb,
  updated_at  timestamptz not null default now(),
  updated_by_email text
);
insert into public.site_settings (key, value) values
  ('shop_enabled',        'true'::jsonb),
  ('show_anchor_prices',  'true'::jsonb),
  ('anchor_label',        to_jsonb('Bazna cijena (10. 9. 2026.)'::text)),
  ('prices_note',         to_jsonb('Sve cijene su s PDV-om i vrijede od 10. 9. 2026.'::text))
on conflict (key) do nothing;

-- ---------- Vina: detalji za pop-up, slika i bazna (sidrena) cijena ----------
alter table public.products add column if not exists image_url    text;
alter table public.products add column if not exists img_class    text;
alter table public.products add column if not exists vrsta        text;
alter table public.products add column if not exists godina       text;
alter table public.products add column if not exists vol          text;
alter table public.products add column if not exists kolicina     text;
alter table public.products add column if not exists tip          text;
alter table public.products add column if not exists opis         text;
alter table public.products add column if not exists gastro       text;
alter table public.products add column if not exists posluzivanje text;
alter table public.products add column if not exists cuvanje      text;
alter table public.products add column if not exists anchor_price numeric(10,2) check (anchor_price is null or anchor_price >= 0);

create table if not exists public.product_price_history (
  id                bigint generated always as identity primary key,
  product_id        text not null,
  old_price         numeric(10,2),
  new_price         numeric(10,2),
  old_anchor        numeric(10,2),
  new_anchor        numeric(10,2),
  changed_by_email  text,
  created_at        timestamptz not null default now()
);
create index if not exists product_price_history_idx on public.product_price_history (product_id, created_at desc);

-- bazna cijena = cijena koja vrijedi danas (10. 9. 2026. referentni datum); postavlja se samo gdje još nije upisana
update public.products set anchor_price = price where anchor_price is null and price is not null;

-- ako se promijeni cijena vina koje još nema baznu cijenu, stara cijena postaje bazna;
-- postojeća bazna cijena se NIKAD ne mijenja sama (mijenja se samo ručno u panelu)
create or replace function public.products_before_update() returns trigger language plpgsql as $$
begin
  if new.price is distinct from old.price and new.anchor_price is null and old.price is not null then
    new.anchor_price := old.price;
  end if;
  return new;
end $$;
drop trigger if exists products_anchor on public.products;
create trigger products_anchor before update on public.products for each row execute function public.products_before_update();

create or replace function public.products_log_price() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.price is distinct from old.price or new.anchor_price is distinct from old.anchor_price then
    insert into public.product_price_history (product_id, old_price, new_price, old_anchor, new_anchor, changed_by_email)
    values (new.id, case when tg_op = 'UPDATE' then old.price end, new.price,
            case when tg_op = 'UPDATE' then old.anchor_price end, new.anchor_price, (select auth.jwt()) ->> 'email');
  end if;
  return new;
end $$;
drop trigger if exists products_price_log on public.products;
create trigger products_price_log after insert or update on public.products for each row execute function public.products_log_price();

-- ---------- Povijest izmjena sadržaja (za gumb „Vrati prethodno”) ----------
create or replace function public.site_content_log() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.site_content_history (key, old_row, new_row, changed_by_email)
  values (coalesce(new.key, old.key),
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end,
          (select auth.jwt()) ->> 'email');
  return coalesce(new, old);
end $$;
drop trigger if exists site_content_history_trg on public.site_content;
create trigger site_content_history_trg after insert or update or delete on public.site_content
  for each row execute function public.site_content_log();

create or replace function public.touch_updated() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by_email := (select auth.jwt()) ->> 'email';
  return new;
end $$;
drop trigger if exists site_content_touch on public.site_content;
create trigger site_content_touch before insert or update on public.site_content for each row execute function public.touch_updated();
drop trigger if exists site_sections_touch on public.site_sections;
create trigger site_sections_touch before insert or update on public.site_sections for each row execute function public.touch_updated();
drop trigger if exists site_settings_touch on public.site_settings;
create trigger site_settings_touch before insert or update on public.site_settings for each row execute function public.touch_updated();

-- ---------- Row Level Security: piše i čita SAMO administrator ----------
alter table public.site_content          enable row level security;
alter table public.site_content_history  enable row level security;
alter table public.site_sections         enable row level security;
alter table public.site_settings         enable row level security;
alter table public.product_price_history enable row level security;

drop policy if exists site_content_admin on public.site_content;
create policy site_content_admin on public.site_content for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists site_sections_admin on public.site_sections;
create policy site_sections_admin on public.site_sections for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists site_settings_admin on public.site_settings;
create policy site_settings_admin on public.site_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists site_content_history_admin on public.site_content_history;
create policy site_content_history_admin on public.site_content_history for select to authenticated using (public.is_admin());
drop policy if exists product_price_history_admin on public.product_price_history;
create policy product_price_history_admin on public.product_price_history for select to authenticated using (public.is_admin());

revoke all on public.site_content, public.site_content_history, public.site_sections, public.site_settings, public.product_price_history from anon;
revoke insert, update, delete on public.site_content_history, public.product_price_history from authenticated;

-- ---------- Javni podaci za stranicu (jedan zahtjev) ----------
create or replace function public.public_site_data() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'content',  coalesce((select jsonb_object_agg(c.key, jsonb_strip_nulls(jsonb_build_object(
                    'v', c.value, 'h', c.href, 'a', c.alt, 'x', case when c.hidden then true end))) from public.site_content c), '{}'::jsonb),
    'sections', coalesce((select jsonb_object_agg(s.key, s.enabled) from public.site_sections s), '{}'::jsonb),
    'settings', coalesce((select jsonb_object_agg(s.key, s.value) from public.site_settings s), '{}'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object(
                    'id', p.id, 'name', p.name, 'price', p.price, 'anchor_price', p.anchor_price, 'sort_order', p.sort_order,
                    'image_url', p.image_url, 'img_class', p.img_class, 'vrsta', p.vrsta, 'godina', p.godina, 'vol', p.vol,
                    'kolicina', p.kolicina, 'tip', p.tip, 'opis', p.opis, 'gastro', p.gastro, 'posluzivanje', p.posluzivanje,
                    'cuvanje', p.cuvanje) order by p.sort_order, p.name) from public.products p where p.active), '[]'::jsonb)
  );
$$;
revoke all on function public.public_site_data() from public;
grant execute on function public.public_site_data() to anon, authenticated;

-- ---------- Spremnik za slike i videe (Supabase Storage) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-media', 'site-media', true, 52428800,
        array['image/jpeg','image/png','image/webp','image/gif','image/svg+xml','video/mp4','video/webm'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists site_media_admin_select on storage.objects;
create policy site_media_admin_select on storage.objects for select to authenticated using (bucket_id = 'site-media' and public.is_admin());
drop policy if exists site_media_admin_insert on storage.objects;
create policy site_media_admin_insert on storage.objects for insert to authenticated with check (bucket_id = 'site-media' and public.is_admin());
drop policy if exists site_media_admin_update on storage.objects;
create policy site_media_admin_update on storage.objects for update to authenticated using (bucket_id = 'site-media' and public.is_admin());
drop policy if exists site_media_admin_delete on storage.objects;
create policy site_media_admin_delete on storage.objects for delete to authenticated using (bucket_id = 'site-media' and public.is_admin());

-- ---------- Detalji vina (preneseni iz dosadašnjeg pop-upa u index.html) ----------
update public.products set image_url = coalesce(image_url, 'assets/img/wines_bottle_images/b1_grasevina.png'), img_class = coalesce(img_class, ''),
  vrsta = coalesce(vrsta, 'Bijelo vino'), godina = coalesce(godina, '2024'), vol = coalesce(vol, '12,5% vol.'), kolicina = coalesce(kolicina, '0,75 L (750 ml)'), tip = coalesce(tip, 'Suho vino'),
  opis = coalesce(opis, 'Ugodno svježe vino, svijetle slamnato-žute boje. Na mirisu dosta voćnosti te cvjetnih nota, koji upućuje na svježu jabuku i donekle na breskvu, te ponešto livadnog cvijeća. U ustima dobro zaobljeno, skladno, dobra tijela s dobrom kiselosti te na kraju s ugodnom blagom gorčinom koja je karakteristična za sortu Graševina.'),
  gastro = coalesce(gastro, 'Izvrsno prati riječnu i morsku ribu, bijelo meso, kremaste tjestenine, slavonske nareske i polutvrde sireve.'),
  posluzivanje = coalesce(posluzivanje, 'Poslužiti na 10–12 °C, u čaši za bijela vina kako bi se voćne i cvjetne arome što bolje izrazile.'),
  cuvanje = coalesce(cuvanje, 'Čuvati na tamnom i hladnom mjestu, pri stabilnoj temperaturi, bez izravnog svjetla, vibracija i većih temperaturnih oscilacija.')
  where id = 'grasevina';
update public.products set image_url = coalesce(image_url, 'assets/img/wines_bottle_images/b2_kumovo.png'), img_class = coalesce(img_class, ''),
  vrsta = coalesce(vrsta, 'Bijelo vino'), godina = coalesce(godina, '2022'), vol = coalesce(vol, '12,5% vol.'), kolicina = coalesce(kolicina, '0,75 L (750 ml)'), tip = coalesce(tip, 'Suho vino'),
  opis = coalesce(opis, 'Slamnato žute boje s blagim odsjajom narančaste boje. Ugodnog je sortnog mirisa, s isprepletenim notama jabuke, kruške i nektarine. Vino je živahno i zrelo. Okus je pun i zaobljen, pomalo slankasto, ugodne svježine i postojanosti.'),
  gastro = coalesce(gastro, 'Odlično prati ribu, morske plodove, bijelo meso i perad, kao i kremaste tjestenine i jela s blagim voćnim elementima.'),
  posluzivanje = coalesce(posluzivanje, 'Poslužiti na 10–12 °C, u čaši za bijela vina kako bi se otvorile voćne i mineralne note.'),
  cuvanje = coalesce(cuvanje, 'Čuvati na tamnom i hladnom mjestu, pri stabilnoj temperaturi, bez izravnog svjetla i vibracija.')
  where id = 'kumovo-pinot-sivi';
update public.products set image_url = coalesce(image_url, 'assets/img/wines_bottle_images/b10_dolce_aurea.png'), img_class = coalesce(img_class, ''),
  vrsta = coalesce(vrsta, 'Kupaža bijelih vina'), godina = coalesce(godina, '2024'), vol = coalesce(vol, '11,5% vol.'), kolicina = coalesce(kolicina, '0,75 L (750 ml)'), tip = coalesce(tip, 'Poluslatko vino'),
  opis = coalesce(opis, 'Vino je svijetlo žute boje. Mirisom bogato s naglašenim notama svježeg i zrelog voća. U okusu je izrazito puno, ugodno, poluslatko i svježe. S obzirom na svoju slatkoću idealna je slastica za posebne prilike.'),
  gastro = coalesce(gastro, 'Posebno dobro pristaje uz voćne tartove, lagane kremaste deserte, cheesecake, plave sireve i lagano začinjena jela.'),
  posluzivanje = coalesce(posluzivanje, 'Poslužiti na 8–10 °C, u manjoj čaši za aromatična i slatka bijela vina.'),
  cuvanje = coalesce(cuvanje, 'Čuvati na tamnom i hladnom mjestu, pri stabilnoj temperaturi, zaštićeno od izravnog svjetla i naglih promjena temperature.')
  where id = 'dolce-aurea';
update public.products set image_url = coalesce(image_url, 'assets/img/wines_bottle_images/b11_grasevina_academia.png'), img_class = coalesce(img_class, ''),
  vrsta = coalesce(vrsta, 'Bijelo vino'), godina = coalesce(godina, '2022'), vol = coalesce(vol, '13,0% vol.'), kolicina = coalesce(kolicina, '0,75 L (750 ml)'), tip = coalesce(tip, 'Suho vino'),
  opis = coalesce(opis, 'Slamnato žute boje s blagom zelenkastom nijansom. Miris upućuje na zelenu jabuku, limun i limetu koji savršeno prate vaniliju uz nježni dodir slavonske hrastovine. Vino u ustima daje raskoš svježine u kombinaciji sa nježnom slasti, kremasto i zaobljeno, a opet moćnoga tijela i dugog postojanja.'),
  gastro = coalesce(gastro, 'Odlično prati pečenu i masniju ribu, piletinu i puretinu u kremastim umacima, tjestenine s gljivama te zrelije polutvrde sireve.'),
  posluzivanje = coalesce(posluzivanje, 'Poslužiti na 10–12 °C, u čaši za punija bijela vina kako bi se razvile voćne, kremaste i drvene note.'),
  cuvanje = coalesce(cuvanje, 'Čuvati na tamnom i hladnom mjestu, pri stabilnoj temperaturi, bez izravnog svjetla i vibracija.')
  where id = 'grasevina-academia';
update public.products set image_url = coalesce(image_url, 'assets/img/wines_bottle_images/b12_sauvignon.png'), img_class = coalesce(img_class, ''),
  vrsta = coalesce(vrsta, 'Bijelo vino'), godina = coalesce(godina, '2025'), vol = coalesce(vol, '12,5% vol.'), kolicina = coalesce(kolicina, '0,75 L (750 ml)'), tip = coalesce(tip, 'Suho vino'),
  opis = coalesce(opis, 'Vino svijetle zelenkasto-žute boje, izražajnog i svježeg mirisa u kojem se ističu prepoznatljive sortne arome zelenog voća, citrusa i svježeg bilja. Na nepcu je živahno, svježe i skladno, s izraženim kiselinama koje mu daju lakoću i pitkost. Završetak je čist, svjež i postojan, s karakterističnom aromatikom Sauvignona koja ostaje dugo prisutna.'),
  gastro = coalesce(gastro, 'Odlično prati kozji sir, svježe salate, bijelu ribu, školjke i lagana jela s biljnim umacima.'),
  posluzivanje = coalesce(posluzivanje, 'Poslužiti na 8–10 °C, u čaši za aromatična bijela vina.'),
  cuvanje = coalesce(cuvanje, 'Čuvati na tamnom i hladnom mjestu, pri stabilnoj temperaturi, bez izravnog svjetla i većih temperaturnih oscilacija.')
  where id = 'sauvignon';
update public.products set image_url = coalesce(image_url, 'assets/img/wines_bottle_images/b8_rudina.png'), img_class = coalesce(img_class, 'wine-big'),
  vrsta = coalesce(vrsta, 'Bijelo vino'), godina = coalesce(godina, '2025'), vol = coalesce(vol, '11,5% vol.'), kolicina = coalesce(kolicina, '1 L (1000 ml)'), tip = coalesce(tip, 'Suho vino'),
  opis = coalesce(opis, ''),
  gastro = coalesce(gastro, 'Pristaje uz hladna predjela, bijelu ribu, piletinu, lagane tjestenine i svježe sireve.'),
  posluzivanje = coalesce(posluzivanje, 'Poslužiti na 10–12 °C, dobro rashlađeno, u čaši za bijela vina.'),
  cuvanje = coalesce(cuvanje, 'Čuvati na tamnom i hladnom mjestu, pri stabilnoj temperaturi, bez izravnog svjetla i većih temperaturnih oscilacija.')
  where id = 'rudina';
update public.products set image_url = coalesce(image_url, 'assets/img/wines_bottle_images/c3_merlot.png'), img_class = coalesce(img_class, ''),
  vrsta = coalesce(vrsta, 'Crno vino'), godina = coalesce(godina, '2021'), vol = coalesce(vol, '13,0% vol.'), kolicina = coalesce(kolicina, '0,75 L (750 ml)'), tip = coalesce(tip, 'Suho vino'),
  opis = coalesce(opis, 'Vino koje dolazi sa južnog obronka parka prirode Papuk, maceracijom dobiva intenzivno rubin crvenu boju. Ugodnog mirisa sušenih šljiva, crnog ribiza i prezrelih jagoda. Karakterističnog okusa za Merlot sa jakim alkoholom te zaobljenih tanina, suho vino. Dozrijevanje se odvilo u hrastovim bačvama.'),
  gastro = coalesce(gastro, 'Odlično prati sporo pečenu govedinu, svinjsko pečenje, jela s gljivama, junetinu u umaku i zrelije polutvrde sireve.'),
  posluzivanje = coalesce(posluzivanje, 'Poslužiti na 16–18 °C. Preporučuje se kratko prozračivanje prije posluživanja.'),
  cuvanje = coalesce(cuvanje, 'Čuvati na tamnom i hladnom mjestu, pri stabilnoj temperaturi i bez izlaganja svjetlu, vibracijama i naglim promjenama temperature.')
  where id = 'merlot';
update public.products set image_url = coalesce(image_url, 'assets/img/wines_bottle_images/c4_cabernet sauvignon crno.png'), img_class = coalesce(img_class, ''),
  vrsta = coalesce(vrsta, 'Crno vino'), godina = coalesce(godina, ''), vol = coalesce(vol, '13,0% vol.'), kolicina = coalesce(kolicina, '0,75 L (750 ml)'), tip = coalesce(tip, 'Suho vino'),
  opis = coalesce(opis, 'Grožđe za ovo vino proizvedeno je na 350 metara nadmorske visine, na južnim padinama parka prirode Papuk. Vino tamne rubin boje popraćeno intenzivnim mirisima koji asociraju na crni ribizli, kupinu i borovnicu te crvenu sušenu papriku. Snažno, a opet kremasto u ustima gdje skladno dolazi do izražaja Barrique okusom vanilije i dima.'),
  gastro = coalesce(gastro, 'Posebno dobro pristaje uz odreske s grilla, junetinu, divljač, jela s paprom, sporo pečena mesa i intenzivne zrele sireve.'),
  posluzivanje = coalesce(posluzivanje, 'Poslužiti na 16–18 °C. Preporučuje se prozračivanje prije posluživanja kako bi se vino otvorilo.'),
  cuvanje = coalesce(cuvanje, 'Čuvati na tamnom i hladnom mjestu, pri stabilnoj temperaturi, bez izravnog svjetla, vibracija i većih temperaturnih oscilacija.')
  where id = 'cabernet-sauvignon';
update public.products set image_url = coalesce(image_url, 'assets/img/wines_bottle_images/c6_pinot crni obicni crno.png'), img_class = coalesce(img_class, ''),
  vrsta = coalesce(vrsta, 'Crno vino'), godina = coalesce(godina, ''), vol = coalesce(vol, '12,5% vol.'), kolicina = coalesce(kolicina, '0,75 L (750 ml)'), tip = coalesce(tip, 'Suho vino'),
  opis = coalesce(opis, 'Vino je tamne rubinsko crvene boje s ugodnom voćnosti u kojoj se ističu mirisi kupine, jagoda i ribizla. S obzirom na odležavanje u barriqueu upotpunjuje se kremastim i ugodno zaobljenim taninskim okusom.'),
  gastro = coalesce(gastro, 'Odlično prati patku, pečenu perad, svinjetinu, losos, jela s gljivama i suhomesnate proizvode.'),
  posluzivanje = coalesce(posluzivanje, 'Poslužiti na 14–16 °C, u široj čaši za crna vina. Kratko prozračivanje može dodatno otvoriti voćne i barrique note.'),
  cuvanje = coalesce(cuvanje, 'Čuvati na tamnom i hladnom mjestu, pri stabilnoj temperaturi, bez izlaganja svjetlu i vibracijama.')
  where id = 'pinot-crni';
update public.products set image_url = coalesce(image_url, 'assets/img/wines_bottle_images/c7_syrah crno.png'), img_class = coalesce(img_class, ''),
  vrsta = coalesce(vrsta, 'Crno vino'), godina = coalesce(godina, ''), vol = coalesce(vol, '13,0% vol.'), kolicina = coalesce(kolicina, '0,75 L (750 ml)'), tip = coalesce(tip, 'Suho vino'),
  opis = coalesce(opis, 'Vrhunsko vino tamne, crveno ljubičaste boje te snažne strukture. Intenzivnog mirisa koji snažno upućuje na zrele kupine i crni ribizli te pikantnost crnog papra i kave. U ustima bogat, pun skladan, a opet svjež i snažan. Arome crne čokolade, vanilije i ugodnog utiska Barriqua.'),
  gastro = coalesce(gastro, 'Odlično prati janjeće pečenje, odreske s grilla, sporo pečeno meso, pikantnija mesna jela i snažne zrele sireve.'),
  posluzivanje = coalesce(posluzivanje, 'Poslužiti na 16–18 °C, uz prozračivanje prije posluživanja kako bi se otvorile arome crnog voća, začina i barriquea.'),
  cuvanje = coalesce(cuvanje, 'Čuvati na tamnom i hladnom mjestu, pri stabilnoj temperaturi, bez izravnog svjetla, vibracija i naglih promjena temperature.')
  where id = 'syrah';
update public.products set image_url = coalesce(image_url, 'assets/img/wines_bottle_images/b14_muskat_zuti.png'), img_class = coalesce(img_class, 'wine-far wine-nize'),
  vrsta = coalesce(vrsta, 'Bijelo vino'), godina = coalesce(godina, '2025'), vol = coalesce(vol, '11,5% vol.'), kolicina = coalesce(kolicina, '0,5 L (500 ml)'), tip = coalesce(tip, 'Poluslatko vino'),
  opis = coalesce(opis, 'Svjetlo žute boje, izraženog voćnog muškatnog i cvjetnog mirisa sa naglaskom na miris bazge. U ustima vino je umjereno slatko s puno svježine i balansirajućih kiselina. Tijelom je više na strani laganih vina. Dojam koji dobivamo na nepcu i okusi koji se razvijaju vrlo su podudarani mirisnoj aromatici vina, vino ima dug završetak.'),
  gastro = coalesce(gastro, 'Odlično prati voćne kolače, deserte s bademima i orašastim plodovima, svježe voće, kremaste deserte i aromatične sireve.'),
  posluzivanje = coalesce(posluzivanje, 'Poslužiti na 8–10 °C, u manjoj aromatičnoj čaši koja naglašava muškatne i cvjetne note.'),
  cuvanje = coalesce(cuvanje, 'Čuvati na tamnom i hladnom mjestu, pri stabilnoj temperaturi, bez izravnog svjetla i većih temperaturnih oscilacija.')
  where id = 'muskat-zuti';
update public.products set image_url = coalesce(image_url, 'assets/img/wines_bottle_images/p5_chardonnay.png'), img_class = coalesce(img_class, 'wine-far'),
  vrsta = coalesce(vrsta, 'Bijelo vino'), godina = coalesce(godina, '2011'), vol = coalesce(vol, '11,0% vol.'), kolicina = coalesce(kolicina, '0,375 L (375 ml)'), tip = coalesce(tip, 'Slatko vino'),
  opis = coalesce(opis, 'Moćnik među našim bijelim vinima koji svojom tamno slamnato žutom bojom dominira u čaši. Njegovan je dvanaest mjeseci na finom talogu u bačvama Slavonskog hrasta. Harmoničan spoj voćnih aroma i drveta daje poseban ugođaj za Vaša osjetila mirisa i okusa. Moćnog alkohola koji se savršeno uklopio mirisima i okusima.'),
  gastro = coalesce(gastro, 'Odlično pristaje uz crème brûlée, karamelizirane voćne deserte, deserte s orašastim plodovima te plemenite sireve poput Roqueforta.'),
  posluzivanje = coalesce(posluzivanje, 'Poslužiti na 10–12 °C, u manjoj čaši za slatka i desertna vina.'),
  cuvanje = coalesce(cuvanje, 'Čuvati na tamnom i hladnom mjestu, pri stabilnoj temperaturi, bez izravnog svjetla, vibracija i naglih promjena temperature.')
  where id = 'chardonnay-izborna-berba-prosusenih-bobica';
update public.products set image_url = coalesce(image_url, 'assets/img/wines_bottle_images/p13_pinot_crni_izborna_berba crno.png'), img_class = coalesce(img_class, 'wine-far'),
  vrsta = coalesce(vrsta, 'Crno vino'), godina = coalesce(godina, '2018'), vol = coalesce(vol, '12,0% vol.'), kolicina = coalesce(kolicina, '0,5 L (500 ml)'), tip = coalesce(tip, 'Slatko vino'),
  opis = coalesce(opis, 'Slatko vino koje se svojom osobnošću ističe od drugih vina. Zanimljivog mirisa prezrelog voća i sušenih grožđica, a na nepce iznenađuje svojom slatkoćom i punoćom. Živahnog karaktera i dugog postojanja, te snažnog alkohola.'),
  gastro = coalesce(gastro, 'Posebno dobro pristaje uz deserte od tamne čokolade, čokoladne torte, deserte od šumskog voća, suho voće i intenzivne plemenite sireve.'),
  posluzivanje = coalesce(posluzivanje, 'Poslužiti na 12–14 °C, u manjoj čaši za slatka vina kako bi se naglasile voćne i slatkaste arome.'),
  cuvanje = coalesce(cuvanje, 'Čuvati na tamnom i hladnom mjestu, pri stabilnoj temperaturi, bez izravnog svjetla i vibracija.')
  where id = 'pinot-crni-izborna-berba';
update public.products set image_url = coalesce(image_url, 'assets/img/wines_bottle_images/p15_grasevina_ledena.png'), img_class = coalesce(img_class, 'wine-far'),
  vrsta = coalesce(vrsta, 'Bijelo vino'), godina = coalesce(godina, '2011'), vol = coalesce(vol, '10,5% vol.'), kolicina = coalesce(kolicina, '0,375 L (375 ml)'), tip = coalesce(tip, 'Slatko vino'),
  opis = coalesce(opis, 'Vino izražajne zlatno-ambarne boje, bogatog i slojevitog mirisa u kojem se isprepliću note prezrelog voća, sušenih grožđica i meda. Na nepcu je raskošno, puno i izraženo slatko, ali uz dovoljno svježine koja mu daje ravnotežu. Dugog i postojanog završetka, s karakterom koji se razvija u svakom gutljaju.'),
  gastro = coalesce(gastro, 'Odlično pristaje uz voćne tartove, cheesecake, deserte od marelice i breskve, sladoled te plemenite sireve poput Stiltona.'),
  posluzivanje = coalesce(posluzivanje, 'Poslužiti dobro rashlađeno na 7–10 °C, u manjoj čaši za slatka i desertna vina.'),
  cuvanje = coalesce(cuvanje, 'Čuvati na tamnom i hladnom mjestu, pri stabilnoj temperaturi, bez izravnog svjetla, vibracija i temperaturnih oscilacija.')
  where id = 'grasevina-ledeno-vino';
