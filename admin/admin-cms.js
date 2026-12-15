/* Vinum Academicum – uređivanje stranice iz panela: vina i cijene, tekstovi i slike, uključivanje dijelova.
   Sve izmjene sprema u Supabase (site_content, site_sections, site_settings, products) uz provjeru administratora (RLS).
   Stranica ih učitava preko assets/cms.js; ako izmjene nema, prikazuje se izvorni HTML. */
(function(){
  var A = window.VA_ADMIN; if (!A) return;
  var sb = A.sb, esc = A.esc, toast = A.toast;
  var $ = function(id){ return document.getElementById(id); };
  var BUCKET = 'site-media';
  var PAGES = [
    { id:'index', name:'Početna stranica' }, { id:'kontakt', name:'Kontakt' },
    { id:'kosarica', name:'Košarica' }, { id:'gdpr', name:'Politika privatnosti' },
    { id:'g', name:'Zajedničko na svim stranicama', hint:'Izbornik, podnožje, logotip i provjera punoljetnosti – promjena vrijedi na svim stranicama.' }
  ];
  var GROUP_NAMES = {
    'index.hero':'Vrh stranice – velika fotografija i naslov', 'index.kolekcija-vina':'Kolekcija vina (naslov i tekst ispod vina)',
    'index.partneri':'Restorani s kojima surađujemo', 'index.podrum':'Vinski podrum', 'index.nasa-prica':'Naša priča',
    'index.terroir-video':'Terroir – video traka', 'index.terroir':'Terroir – tekst i četiri kartice', 'index.rudinske-glave':'Rudinske glave',
    'index.posjetite-nas':'Instagram i društvene mreže', 'index.posjetite-vinariju':'Posjetite vinariju (video na dnu)',
    'kontakt.kontakt-hero':'Naslov stranice Kontakt', 'kontakt.kontakt':'Kontakt podaci, radno vrijeme i obrazac',
    'kosarica.kontakt-hero':'Naslov stranice Košarica', 'kosarica.va-cart':'Košarica, koraci i obrazac za narudžbu',
    'gdpr.kontakt-hero':'Naslov stranice Privatnost', 'gdpr.gdpr':'Tekst politike privatnosti',
    'g.logo':'Logotip (bijeli)', 'g.nav':'Gornji izbornik', 'g.menu':'Izbornik koji se otvara klikom na ☰',
    'g.footer':'Podnožje stranice', 'g.age':'Provjera punoljetnosti (prvi ekran)'
  };
  var IMG_CLASSES = [['', 'Uobičajeno'], ['wine-big', 'Veća boca'], ['wine-far', 'Manja / udaljenija boca'], ['wine-far wine-nize', 'Manja i spuštena boca']];

  var overrides = {}, dirty = 0, loadedOnce = {};

  /* ================= pomoćne ================= */
  function ok(r){ if (r && r.error) throw r.error; return r; }
  function fail(e){ toast('Nije uspjelo: ' + ((e && (e.message || e.error_description)) || e || 'greška'), true); }
  function num(v){ v = String(v == null ? '' : v).trim().replace(/\s/g, '').replace('€', '').replace(',', '.'); if (v === '') return null; var n = Number(v); return isNaN(n) || n < 0 ? NaN : Math.round(n * 100) / 100; }
  function fmt(n){ return n == null || n === '' ? '' : Number(n).toFixed(2).replace('.', ','); }
  function slug(s){ return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function siteUrl(path){ return new URL('../' + path, location.href).href; }
  function absMedia(u, page){ if (!u) return ''; if (/^(https?:|data:|blob:)/.test(u)) return u; return new URL(u, siteUrl((page && page !== 'g' ? page : 'index') + '.html')).href; }
  function previewLink(page, key){ return siteUrl((page && page !== 'g' ? page : 'index') + '.html') + '?va-preview=1&va-highlight=' + encodeURIComponent(key); }
  function setDirty(on){ dirty = Math.max(0, dirty + (on ? 1 : -1)); }
  A.canLeave = function(){ return !dirty || confirm('Imate nespremljene izmjene. Želite li ih odbaciti?') && ((dirty = 0), true); };
  window.addEventListener('beforeunload', function(e){ if (dirty){ e.preventDefault(); e.returnValue = ''; } });

  function confirmBox(title, text, okLabel, danger){
    return new Promise(function(res){
      A.openModal('<h3>' + esc(title) + '</h3><p class="sub">' + text + '</p><div class="modal-actions"><button class="btn ghost big" data-mclose>Odustani</button><button class="btn big' + (danger ? ' danger' : '') + '" id="cbOk">' + esc(okLabel) + '</button></div>');
      var done = false;
      $('cbOk').onclick = function(){ done = true; A.closeModal(); res(true); };
      var m = $('modal'), obs = new MutationObserver(function(){ if (m.hidden){ obs.disconnect(); if (!done) res(false); } });
      obs.observe(m, { attributes: true, attributeFilter: ['hidden'] });
    });
  }

  /* ---------- slike: smanjenje u pregledniku i spremanje u Storage ---------- */
  function prepareImage(file){
    return new Promise(function(res, rej){
      if (!file || !/^image\//.test(file.type)) return rej(new Error('Odabrana datoteka nije slika (JPG, PNG, WEBP).'));
      if (/svg|gif/.test(file.type)) return res({ blob:file, type:file.type, ext:file.type.indexOf('svg') > -1 ? 'svg' : 'gif' });
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function(){
        var max = 2400, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
        var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(function(b){
          if (!b) return res({ blob:file, type:file.type, ext:(file.name.split('.').pop() || 'jpg').toLowerCase() });
          res({ blob:b, type:b.type, ext:b.type === 'image/webp' ? 'webp' : b.type === 'image/jpeg' ? 'jpg' : 'png' });
        }, 'image/webp', 0.86);
      };
      img.onerror = function(){ URL.revokeObjectURL(url); rej(new Error('Slika se ne može otvoriti. Spremite je kao JPG ili PNG pa pokušajte ponovno.')); };
      img.src = url;
    });
  }
  function uploadBlob(blob, type, ext, folder){
    var path = folder + '/' + new Date().toISOString().slice(0, 10) + '-' + Math.random().toString(36).slice(2, 10) + '.' + ext;
    return sb.storage.from(BUCKET).upload(path, blob, { contentType:type, cacheControl:'31536000', upsert:false }).then(function(r){
      if (r.error) throw r.error;
      return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    });
  }
  function pickFile(accept){
    return new Promise(function(res){
      var i = document.createElement('input'); i.type = 'file'; i.accept = accept;
      i.onchange = function(){ res(i.files && i.files[0] ? i.files[0] : null); };
      i.click();
    });
  }
  function chooseAndUpload(kind, folder){
    return pickFile(kind === 'video' ? 'video/mp4,video/webm' : 'image/*').then(function(f){
      if (!f) return null;
      if (kind === 'video'){
        if (!/^video\/(mp4|webm)$/.test(f.type)) throw new Error('Video mora biti MP4 ili WEBM.');
        if (f.size > 50 * 1024 * 1024) throw new Error('Video je veći od 50 MB. Smanjite ga (npr. u HandBrakeu) pa pokušajte ponovno.');
        toast('Učitavam video… ne zatvarajte stranicu.');
        return uploadBlob(f, f.type, f.type === 'video/webm' ? 'webm' : 'mp4', folder);
      }
      toast('Učitavam sliku…');
      return prepareImage(f).then(function(p){ return uploadBlob(p.blob, p.type, p.ext, folder); });
    });
  }

  /* ================= VINA I CIJENE ================= */
  var products = [], settings = {};
  function loadSettings(){
    return sb.from('site_settings').select('key,value').then(function(r){
      settings = {}; (r.data || []).forEach(function(x){ settings[x.key] = x.value; });
      return r;
    });
  }
  function saveSetting(key, value){ return sb.from('site_settings').upsert({ key:key, value:value }, { onConflict:'key' }).then(ok).then(function(){ settings[key] = value; }); }
  function loadVina(){
    $('vinaHost').innerHTML = '<div class="loading">Učitavanje…</div>';
    return Promise.all([sb.from('products').select('*').order('sort_order').order('name'), loadSettings()]).then(function(r){
      if (r[0].error){
        $('vinaHost').innerHTML = '<div class="empty">Vina se ne mogu učitati: ' + esc(r[0].error.message) + '<br>Je li pokrenuta datoteka <b>003_sadrzaj_stranice.sql</b>?</div>'; return;
      }
      products = r[0].data || []; renderVina();
    }).catch(fail);
  }
  function renderVina(){
    var lbl = settings.anchor_label != null ? settings.anchor_label : 'Bazna cijena (10. 9. 2026.)';
    var note = settings.prices_note != null ? settings.prices_note : 'Sve cijene su s PDV-om i vrijede od 10. 9. 2026.';
    var show = settings.show_anchor_prices !== false;
    $('vinaHost').innerHTML =
      '<div class="box"><h2 class="box-t">1. Natpisi uz cijene</h2>' +
        '<label class="lbl">Natpis uz baznu cijenu<input id="sAnchor" value="' + esc(lbl) + '"></label>' +
        '<p class="small">Prikazuje se ispod cijene svakog vina, npr. „' + esc(lbl) + ': 7,90 €”.</p>' +
        '<label class="lbl">Napomena ispod popisa vina<input id="sNote" value="' + esc(note) + '"></label>' +
        '<label class="check"><input type="checkbox" id="sShow"' + (show ? ' checked' : '') + '> Prikaži bazne cijene na stranici</label>' +
        '<div class="row-end"><button class="btn big" id="sSave">Spremi natpise</button></div></div>' +

      '<div class="box"><h2 class="box-t">2. Cijene svih vina</h2>' +
        '<p class="small"><b>Cijena</b> je prava cijena po kojoj se vino prodaje. <b>Bazna cijena</b> je cijena na referentni dan (10. 9. 2026.) i ne mijenja se sama. ' +
        'Ako vinu promijenite cijenu, bazna ostaje ista – upravo je tako propisano. Iznose pišite sa zarezom, npr. 8,15. Prazna cijena = „cijena prema ponudi”.</p>' +
        '<table class="price-t"><thead><tr><th>Vino</th><th>Cijena (€)</th><th>Bazna cijena (€)</th><th>Na stranici</th></tr></thead><tbody>' +
        products.map(function(p){
          return '<tr data-id="' + esc(p.id) + '"><td><b>' + esc(p.name) + '</b></td>' +
            '<td><input inputmode="decimal" data-f="price" value="' + fmt(p.price) + '" aria-label="Cijena ' + esc(p.name) + '"></td>' +
            '<td><input inputmode="decimal" data-f="anchor_price" value="' + fmt(p.anchor_price) + '" aria-label="Bazna cijena ' + esc(p.name) + '"></td>' +
            '<td>' + (p.active ? '<span class="pill on">Prikazano</span>' : '<span class="pill off">Sakriveno</span>') + '</td></tr>';
        }).join('') +
        '</tbody></table><div class="row-end"><span class="small" id="pState"></span><button class="btn big" id="pSave" disabled>Spremi sve cijene</button></div></div>' +

      '<div class="box"><h2 class="box-t">3. Opisi, slike i redoslijed vina</h2>' +
        '<p class="small">Kliknite <b>Uredi</b> za opis, sliku boce, sortu, godinu i ostale podatke iz skočnog prozora vina. Strelicama mijenjate redoslijed na stranici.</p>' +
        '<div class="wine-list">' + products.map(function(p, i){
          return '<div class="wine-item' + (p.active ? '' : ' is-off') + '" data-id="' + esc(p.id) + '">' +
            '<div class="wine-thumb">' + (p.image_url ? '<img src="' + esc(absMedia(p.image_url)) + '" alt="">' : '') + '</div>' +
            '<div class="wine-meta"><b>' + esc(p.name) + '</b><span>' + esc([p.vrsta, p.godina].filter(Boolean).join(' · ') || '—') + (p.active ? '' : ' · <em>sakriveno</em>') + '</span></div>' +
            '<div class="wine-btns"><button class="btn ghost sq" data-mv="-1" aria-label="Pomakni gore"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
            '<button class="btn ghost sq" data-mv="1" aria-label="Pomakni dolje"' + (i === products.length - 1 ? ' disabled' : '') + '>↓</button>' +
            '<button class="btn big" data-edit>Uredi</button></div></div>';
        }).join('') + '</div>' +
        '<div class="row-end"><a class="btn ghost big as-link" target="_blank" rel="noopener" href="' + esc(previewLink('index', 'index.kolekcija-vina')) + '">Pogledaj na stranici</a><button class="btn big" id="wAdd">+ Dodaj novo vino</button></div></div>';

    $('sSave').onclick = function(){
      var b = this; b.disabled = true;
      Promise.all([saveSetting('anchor_label', $('sAnchor').value.trim()), saveSetting('prices_note', $('sNote').value.trim()), saveSetting('show_anchor_prices', $('sShow').checked)])
        .then(function(){ toast('Natpisi su spremljeni.'); }).catch(fail).then(function(){ b.disabled = false; });
    };
    var tbody = $('vinaHost').querySelector('.price-t tbody');
    tbody.addEventListener('input', function(){ $('pSave').disabled = false; $('pState').textContent = 'Imate nespremljene promjene.'; if (!tbody.dataset.d){ tbody.dataset.d = 1; setDirty(true); } });
    $('pSave').onclick = function(){
      var rows = [], bad = null;
      Array.prototype.forEach.call(tbody.querySelectorAll('tr'), function(tr){
        var p = products.filter(function(x){ return x.id === tr.dataset.id; })[0];
        var price = num(tr.querySelector('[data-f=price]').value), anchor = num(tr.querySelector('[data-f=anchor_price]').value);
        if ((price !== null && isNaN(price)) || (anchor !== null && isNaN(anchor))){ bad = p.name; tr.classList.add('bad'); return; }
        tr.classList.remove('bad');
        if (price !== (p.price == null ? null : Number(p.price)) || anchor !== (p.anchor_price == null ? null : Number(p.anchor_price))) rows.push({ id:p.id, price:price, anchor_price:anchor });
      });
      if (bad){ toast('Neispravan iznos kod vina „' + bad + '”. Upišite npr. 8,15.', true); return; }
      if (!rows.length){ toast('Nema promjena.'); return; }
      var b = this; b.disabled = true;
      Promise.all(rows.map(function(r){ return sb.from('products').update({ price:r.price, anchor_price:r.anchor_price }).eq('id', r.id).then(ok); }))
        .then(function(){ if (tbody.dataset.d){ setDirty(false); } toast('Spremljeno: ' + rows.length + (rows.length === 1 ? ' vino.' : ' vina.')); A.reloadProducts(); return loadVina(); })
        .catch(function(e){ b.disabled = false; fail(e); });
    };
    $('vinaHost').querySelector('.wine-list').addEventListener('click', function(e){
      var it = e.target.closest('.wine-item'); if (!it) return;
      if (e.target.closest('[data-edit]')) return editWine(products.filter(function(p){ return p.id === it.dataset.id; })[0]);
      var mv = e.target.closest('[data-mv]'); if (mv) return moveWine(it.dataset.id, +mv.dataset.mv);
    });
    $('wAdd').onclick = function(){ editWine(null); };
  }
  function moveWine(id, d){
    var i = products.findIndex(function(p){ return p.id === id; }), j = i + d;
    if (i < 0 || j < 0 || j >= products.length) return;
    var list = products.slice(); var t = list[i]; list[i] = list[j]; list[j] = t;
    Promise.all(list.map(function(p, k){ return p.sort_order === k + 1 ? null : sb.from('products').update({ sort_order:k + 1 }).eq('id', p.id).then(ok); }))
      .then(function(){ toast('Redoslijed je spremljen.'); A.reloadProducts(); loadVina(); }).catch(fail);
  }
  function editWine(p){
    var isNew = !p; p = p || { active:true, img_class:'' };
    var f = function(name, label, val, area, help){
      return '<label class="lbl">' + label + (area ? '<textarea data-w="' + name + '" rows="4">' + esc(val || '') + '</textarea>' : '<input data-w="' + name + '" value="' + esc(val == null ? '' : val) + '">') + '</label>' + (help ? '<p class="small">' + help + '</p>' : '');
    };
    var img = p.image_url || '';
    A.openModal('<h3>' + (isNew ? 'Novo vino' : esc(p.name)) + '</h3><p class="sub">Polja koja ostavite prazna neće se prikazati u skočnom prozoru vina.</p>' +
      '<div class="fgap">' + f('name', 'Naziv vina*', p.name) +
      '<div class="img-edit"><div class="img-prev" id="wImgPrev">' + (img ? '<img src="' + esc(absMedia(img)) + '" alt="">' : '<span>Nema slike</span>') + '</div>' +
        '<div><button type="button" class="btn ghost big" id="wImg">Promijeni sliku boce</button><p class="small">Najbolje: PNG s prozirnom pozadinom, uspravna boca.</p>' +
        '<label class="lbl">Veličina boce na kartici<select data-w="img_class">' + IMG_CLASSES.map(function(c){ return '<option value="' + c[0] + '"' + ((p.img_class || '') === c[0] ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('') + '</select></label></div></div>' +
      '<div class="two">' + f('price', 'Cijena (€)', fmt(p.price)) + f('anchor_price', 'Bazna cijena (€)', fmt(p.anchor_price), false) + '</div>' +
      '<div class="two">' + f('vrsta', 'Vrsta (npr. Bijelo vino)', p.vrsta) + f('godina', 'Godina berbe', p.godina) + '</div>' +
      '<div class="three">' + f('vol', 'Alkohol (npr. 12,5% vol.)', p.vol) + f('kolicina', 'Količina (npr. 0,75 L)', p.kolicina) + f('tip', 'Tip (npr. Suho vino)', p.tip) + '</div>' +
      f('opis', 'Opis vina', p.opis, true) + f('gastro', 'Gastro preporuka', p.gastro, true) +
      f('posluzivanje', 'Temperatura i posluživanje', p.posluzivanje, true) + f('cuvanje', 'Uvjeti čuvanja', p.cuvanje, true) +
      '<label class="check"><input type="checkbox" data-w="active"' + (p.active ? ' checked' : '') + '> Prikaži ovo vino na stranici i u košarici</label>' +
      '<div class="msg" id="wErr"></div></div>' +
      '<div class="modal-actions"><button class="btn ghost big" data-mclose>Odustani</button><button class="btn big" id="wSave">' + (isNew ? 'Dodaj vino' : 'Spremi') + '</button></div>');
    var box = $('mBody');
    $('wImg').onclick = function(){
      var b = this; b.disabled = true;
      chooseAndUpload('img', 'vina').then(function(url){ if (url){ img = url; $('wImgPrev').innerHTML = '<img src="' + esc(url) + '" alt="">'; toast('Slika je učitana – kliknite Spremi.'); } })
        .catch(fail).then(function(){ b.disabled = false; });
    };
    $('wSave').onclick = function(){
      var v = function(n){ var el = box.querySelector('[data-w="' + n + '"]'); return el.type === 'checkbox' ? el.checked : el.value.trim(); };
      var err = $('wErr'); err.textContent = '';
      var row = { name:v('name'), vrsta:v('vrsta') || null, godina:v('godina') || null, vol:v('vol') || null, kolicina:v('kolicina') || null, tip:v('tip') || null,
                  opis:v('opis') || null, gastro:v('gastro') || null, posluzivanje:v('posluzivanje') || null, cuvanje:v('cuvanje') || null,
                  img_class:v('img_class'), active:v('active'), image_url:img || null, price:num(v('price')), anchor_price:num(v('anchor_price')) };
      if (!row.name){ err.textContent = 'Upišite naziv vina.'; return; }
      if (isNaN(row.price) || isNaN(row.anchor_price)){ err.textContent = 'Neispravan iznos. Upišite npr. 8,15.'; return; }
      var b = this, q; b.disabled = true;
      if (isNew){
        var id = slug(row.name), n = 2; while (products.some(function(x){ return x.id === id; })) id = slug(row.name) + '-' + (n++);
        row.id = id; row.sort_order = products.reduce(function(m, x){ return Math.max(m, x.sort_order || 0); }, 0) + 1;
        if (row.anchor_price === null && row.price !== null) row.anchor_price = row.price;
        q = sb.from('products').insert(row);
      } else q = sb.from('products').update(row).eq('id', p.id);
      q.then(ok).then(function(){ A.closeModal(); toast(isNew ? 'Vino je dodano.' : 'Spremljeno.'); A.reloadProducts(); loadVina(); })
        .catch(function(e){ b.disabled = false; err.textContent = 'Spremanje nije uspjelo: ' + (e.message || e); });
    };
  }

  /* ================= TEKSTOVI I SLIKE ================= */
  var pageCache = {}, curPage = 'index', openGroups = {};
  function loadOverrides(){
    return sb.from('site_content').select('*').then(function(r){
      if (r.error) throw r.error;
      overrides = {}; (r.data || []).forEach(function(x){ overrides[x.key] = x; });
    });
  }
  function parsePage(page){
    if (pageCache[page]) return Promise.resolve(pageCache[page]);
    return fetch(siteUrl(page + '.html'), { cache:'no-store' }).then(function(r){ if (!r.ok) throw new Error('Stranica ' + page + '.html se ne može učitati.'); return r.text(); })
      .then(function(html){ var doc = new DOMParser().parseFromString(html, 'text/html'); pageCache[page] = doc; return doc; });
  }
  function kindLabel(el, attr){
    if (attr === 'data-va-img') return 'Slika';
    if (attr === 'data-va-video') return 'Video';
    if (attr === 'data-va-bg') return 'Pozadinska slika';
    if (attr === 'data-va-href') return 'Poveznica (ikona)';
    if (attr === 'data-va-ph') return 'Tekst u praznom polju obrasca';
    var t = el.tagName;
    if (t === 'TITLE') return 'Naslov u kartici preglednika';
    if (/^H[1-3]$/.test(t)) return 'Naslov';
    if (/^H[4-6]$/.test(t)) return 'Podnaslov';
    if (t === 'P') return 'Odlomak teksta';
    if (t === 'A' || t === 'BUTTON') return 'Gumb / poveznica';
    if (t === 'LI') return 'Stavka popisa';
    return 'Kratki tekst';
  }
  function collect(doc, page){
    var attrs = ['data-va', 'data-va-img', 'data-va-video', 'data-va-bg', 'data-va-href', 'data-va-ph'];
    var items = [], seen = {};
    Array.prototype.forEach.call(doc.querySelectorAll(attrs.map(function(a){ return '[' + a + ']'; }).join(',')), function(el){
      attrs.forEach(function(a){
        if (!el.hasAttribute(a)) return;
        var key = el.getAttribute(a); if (seen[key]) return; seen[key] = 1;
        var srcEl = el.tagName === 'VIDEO' ? el.querySelector('source') : el;
        var src = srcEl ? srcEl.getAttribute('src') : '';
        if (a === 'data-va-bg') src = ({ 'index.podrum.bg1':'assets/img/tajna naseg podruma.jpg' })[key] || 'assets/img/kontakt.jpg';
        var group = key.indexOf('g.') === 0 ? key.split('.').slice(0, 2).join('.') : (el.closest('[data-va-section]') ? el.closest('[data-va-section]').getAttribute('data-va-section') : page + '.meta');
        if (key === 'g.logo') group = 'g.logo';
        items.push({ key:key, attr:a, kind:a === 'data-va' ? (el.hasAttribute('data-va-rich') ? 'rich' : 'text') : a.replace('data-va-', ''),
          label:kindLabel(el, a), page:page, group:group, def:a === 'data-va' ? (el.hasAttribute('data-va-rich') ? el.innerHTML.trim() : el.innerHTML.replace(/<br\s*\/?>/gi, '\n').replace(/<br\b[^>]*>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]*\n[ \t]*/g, '\n').replace(/[ \t]+/g, ' ').trim()) : (a === 'data-va-ph' ? el.getAttribute('placeholder') : ''),
          src:src || '', alt:el.getAttribute('alt') || '', href:el.getAttribute('href') || '', link:el.hasAttribute('data-va-link') || a === 'data-va-href' });
      });
    });
    Array.prototype.forEach.call(doc.querySelectorAll('[data-va-list]'), function(el){
      items.push({ key:el.getAttribute('data-va-list'), attr:'data-va-list', kind:'list', label:'Dodatne slike u nizu', page:page, group:el.closest('[data-va-section]').getAttribute('data-va-section') });
    });
    return items;
  }
  function loadSadrzaj(){
    var host = $('sadrzajHost');
    host.innerHTML = '<div class="loading">Učitavanje…</div>';
    return Promise.all([loadOverrides(), Promise.all(['index', 'kontakt', 'kosarica', 'gdpr'].map(parsePage))]).then(function(){ renderSadrzaj(); })
      .catch(function(e){ host.innerHTML = '<div class="empty">' + esc(e.message || e) + '<br>Je li pokrenuta datoteka <b>003_sadrzaj_stranice.sql</b>?</div>'; });
  }
  function itemsFor(page){
    if (page !== 'g') return collect(pageCache[page], page).filter(function(i){ return i.key.indexOf('g.') !== 0; });
    var all = [], seen = {};
    ['index', 'kontakt', 'kosarica', 'gdpr'].forEach(function(pg){ collect(pageCache[pg], pg).forEach(function(i){ if (i.key.indexOf('g.') === 0 && !seen[i.key]){ seen[i.key] = 1; all.push(i); } }); });
    return all;
  }
  function renderSadrzaj(){
    var host = $('sadrzajHost');
    var pg = PAGES.filter(function(p){ return p.id === curPage; })[0];
    var items = itemsFor(curPage), groups = [], gmap = {};
    items.forEach(function(it){ if (!gmap[it.group]){ gmap[it.group] = []; groups.push(it.group); } gmap[it.group].push(it); });
    host.innerHTML =
      '<div class="page-pick">' + PAGES.map(function(p){ return '<button class="pp' + (p.id === curPage ? ' is-on' : '') + '" data-pg="' + p.id + '">' + esc(p.name) + '</button>'; }).join('') + '</div>' +
      (pg.hint ? '<p class="small">' + esc(pg.hint) + '</p>' : '') +
      '<div class="search-row"><input type="search" id="cSearch" placeholder="Traži tekst na ovoj stranici…"><button class="btn ghost big" id="cRecent">Nedavne izmjene</button></div>' +
      groups.map(function(g){
        var list = gmap[g], changed = list.filter(function(i){ return overrides[i.key] || (i.kind === 'list' && Object.keys(overrides).some(function(k){ return k.indexOf(i.key + '.x') === 0; })); }).length;
        var name = GROUP_NAMES[g] || (/\.meta$/.test(g) ? 'Naslov stranice u pregledniku' : g);
        return '<details class="grp" data-g="' + esc(g) + '"' + (openGroups[g] ? ' open' : '') + '><summary><span>' + esc(name) + '</span><small>' + list.length + ' ' + (list.length === 1 ? 'stavka' : 'stavki') + (changed ? ' · <b>' + changed + ' izmijenjeno</b>' : '') + '</small></summary><div class="grp-body"></div></details>';
      }).join('');
    host.querySelectorAll('.pp').forEach(function(b){ b.onclick = function(){ if (!A.canLeave()) return; curPage = b.dataset.pg; openGroups = {}; renderSadrzaj(); }; });
    host.querySelectorAll('details.grp').forEach(function(d){
      var fill = function(){ if (d.open && !d.dataset.filled){ d.dataset.filled = 1; renderGroup(d.querySelector('.grp-body'), gmap[d.dataset.g]); } openGroups[d.dataset.g] = d.open; };
      d.addEventListener('toggle', fill); fill();
    });
    $('cSearch').oninput = function(){
      var q = this.value.trim().toLowerCase();
      host.querySelectorAll('details.grp').forEach(function(d){
        var hit = !q || gmap[d.dataset.g].some(function(i){ var o = overrides[i.key]; return ((o && o.value) || i.def || '').toLowerCase().indexOf(q) > -1; });
        d.style.display = hit ? '' : 'none';
        if (q && hit && !d.open){ d.open = true; }
        d.querySelectorAll('.it').forEach(function(card){ card.style.display = !q || (card.dataset.txt || '').indexOf(q) > -1 ? '' : 'none'; });
      });
    };
    $('cRecent').onclick = showRecent;
  }
  function renderGroup(body, list){
    body.innerHTML = '';
    list.forEach(function(it){ body.appendChild(itemCard(it)); });
  }
  function itemCard(it){
    var o = overrides[it.key], card = document.createElement('div');
    card.className = 'it' + (o ? ' is-changed' : '') + (o && o.hidden ? ' is-hidden' : '');
    card.dataset.txt = (((o && o.value) || it.def || '') + '').toLowerCase();
    var head = '<div class="it-head"><span class="it-kind">' + esc(it.label) + '</span>' + (o ? '<span class="pill on">Izmijenjeno</span>' : '') + (o && o.hidden ? '<span class="pill off">Sakriveno</span>' : '') + '</div>';
    var tools = '<div class="it-tools">' +
      '<a class="btn ghost" target="_blank" rel="noopener" href="' + esc(previewLink(it.page, it.key)) + '">Prikaži na stranici</a>' +
      (it.kind !== 'ph' && it.kind !== 'list' && it.kind !== 'bg' ? '<label class="check sm"><input type="checkbox" data-hide' + (o && o.hidden ? ' checked' : '') + '> Sakrij na stranici</label>' : '') +
      (o ? '<button class="btn ghost" data-hist>Povijest</button><button class="btn ghost" data-reset>Vrati izvorno</button>' : '') + '</div>';
    var body = '';
    if (it.kind === 'text' || it.kind === 'ph'){
      var val = o && o.value != null ? o.value : it.def;
      body = '<textarea data-v rows="' + Math.min(10, Math.max(1, Math.ceil(val.length / 70) + (val.split('\n').length - 1))) + '">' + esc(val) + '</textarea>';
    } else if (it.kind === 'rich'){
      body = '<div class="rt-bar"><button type="button" data-cmd="bold"><b>B</b> Podebljano</button><button type="button" data-cmd="italic"><i>I</i> Koso</button><button type="button" data-cmd="link">Poveznica</button></div>' +
             '<div class="rt" contenteditable="true" data-v>' + ((o && o.value != null) ? o.value : it.def) + '</div>';
    } else if (it.kind === 'img' || it.kind === 'bg'){
      var cur = o && o.value ? o.value : absMedia(it.src, it.page);
      body = '<div class="img-edit"><div class="img-prev"><img src="' + esc(cur) + '" alt=""></div><div>' +
        '<button type="button" class="btn big" data-up="img">Promijeni sliku</button>' +
        (it.kind === 'img' ? '<label class="lbl">Opis slike (za slabovidne i tražilice)<input data-alt value="' + esc(o && o.alt != null ? o.alt : it.alt) + '"></label>' : '') + '</div></div>';
    } else if (it.kind === 'video'){
      var vs = o && o.value ? o.value : absMedia(it.src, it.page);
      body = '<div class="img-edit"><div class="img-prev"><video src="' + esc(vs) + '" muted playsinline preload="metadata" controls></video></div><div>' +
        '<button type="button" class="btn big" data-up="video">Promijeni video</button><p class="small">MP4, najviše 50 MB. Video se na stranici vrti bez zvuka.</p></div></div>';
    } else if (it.kind === 'list'){
      var extras = Object.keys(overrides).filter(function(k){ return k.indexOf(it.key + '.x') === 0; }).sort(function(a, b){ return parseInt(a.split('.x').pop(), 10) - parseInt(b.split('.x').pop(), 10); });
      body = '<p class="small">Ovdje dodajete NOVE slike u niz (npr. novi logotip restorana). Postojeće slike mijenjate iznad.</p><div class="extras">' +
        extras.map(function(k){ return '<div class="extra"><img src="' + esc(overrides[k].value) + '" alt=""><button class="btn ghost" data-delx="' + esc(k) + '">Ukloni</button></div>'; }).join('') +
        '</div><button type="button" class="btn big" data-addx>+ Dodaj sliku u niz</button>';
    }
    if (it.link) body += '<label class="lbl">Adresa poveznice (npr. https://… ili tel:+385…)<input data-href value="' + esc(o && o.href ? o.href : it.href) + '"></label>';
    var save = (it.kind === 'text' || it.kind === 'ph' || it.kind === 'rich' || it.link || it.kind === 'img') ? '<div class="row-end"><button class="btn big" data-save disabled>Spremi</button></div>' : '';
    if (o && o.value != null && (it.kind === 'text' || it.kind === 'ph')) body += '<p class="small orig">Izvorno: ' + esc(it.def.length > 160 ? it.def.slice(0, 160) + '…' : it.def) + '</p>';
    card.innerHTML = head + body + save + tools;
    wireCard(card, it);
    return card;
  }
  function wireCard(card, it){
    var saveBtn = card.querySelector('[data-save]'), changed = false;
    var mark = function(){ if (!saveBtn) return; if (!changed){ changed = true; setDirty(true); } saveBtn.disabled = false; card.classList.add('is-dirty'); };
    card.addEventListener('input', function(e){ if (e.target.matches('[data-v],[data-href],[data-alt]')) mark(); });
    card.querySelectorAll('.rt-bar button').forEach(function(b){
      b.onmousedown = function(e){ e.preventDefault(); };
      b.onclick = function(){
        var cmd = b.dataset.cmd;
        if (cmd === 'link'){ var u = prompt('Upišite adresu poveznice (npr. https://… ili mailto:…):'); if (!u) return; document.execCommand('createLink', false, u); }
        else document.execCommand(cmd, false, null);
        mark();
      };
    });
    var done = function(msg){ if (changed){ setDirty(false); changed = false; } toast(msg); return loadOverrides().then(function(){ var n = itemCard(it); card.replaceWith(n); }); };
    if (saveBtn) saveBtn.onclick = function(){
      var row = { key:it.key }, v = card.querySelector('[data-v]');
      if (v) row.value = it.kind === 'rich' ? v.innerHTML.trim() : v.value.replace(/\s+$/, '');
      var h = card.querySelector('[data-href]'); if (h) row.href = h.value.trim() || null;
      var al = card.querySelector('[data-alt]'); if (al) row.alt = al.value.trim();
      if (v && it.kind !== 'rich' && !row.value.trim() && it.kind !== 'ph'){ toast('Tekst ne može biti prazan. Ako ga ne želite prikazati, označite „Sakrij na stranici”.', true); return; }
      saveBtn.disabled = true;
      sb.from('site_content').upsert(row, { onConflict:'key' }).then(ok).then(function(){ return done('Spremljeno – promjena je na stranici.'); }).catch(function(e){ saveBtn.disabled = false; fail(e); });
    };
    var up = card.querySelector('[data-up]');
    if (up) up.onclick = function(){
      up.disabled = true;
      chooseAndUpload(up.dataset.up, it.kind === 'video' ? 'video' : 'slike').then(function(url){
        if (!url) return;
        var row = { key:it.key, value:url }, al = card.querySelector('[data-alt]'); if (al) row.alt = al.value.trim();
        return sb.from('site_content').upsert(row, { onConflict:'key' }).then(ok).then(function(){ return done(it.kind === 'video' ? 'Video je promijenjen.' : 'Slika je promijenjena.'); });
      }).catch(fail).then(function(){ up.disabled = false; });
    };
    var hide = card.querySelector('[data-hide]');
    if (hide) hide.onchange = function(){
      var on = hide.checked;
      confirmBox(on ? 'Sakriti ovaj element?' : 'Ponovno prikazati?', on ? 'Element se više neće vidjeti na stranici. Možete ga ponovno uključiti kad god želite.' : 'Element će se ponovno prikazati na stranici.', on ? 'Sakrij' : 'Prikaži')
        .then(function(yes){
          if (!yes){ hide.checked = !on; return; }
          return sb.from('site_content').upsert({ key:it.key, hidden:on }, { onConflict:'key' }).then(ok).then(function(){ return done(on ? 'Sakriveno.' : 'Ponovno prikazano.'); });
        }).catch(fail);
    };
    var reset = card.querySelector('[data-reset]');
    if (reset) reset.onclick = function(){
      confirmBox('Vratiti izvorni sadržaj?', 'Ovaj element vratit će se na tekst/sliku kakva je bila u izvornoj stranici. Prethodne verzije ostaju u Povijesti.', 'Vrati izvorno')
        .then(function(yes){ if (yes) return sb.from('site_content').delete().eq('key', it.key).then(ok).then(function(){ return done('Vraćeno izvorno.'); }); }).catch(fail);
    };
    var hist = card.querySelector('[data-hist]');
    if (hist) hist.onclick = function(){ showHistory(it.key, function(){ loadOverrides().then(function(){ card.replaceWith(itemCard(it)); }); }); };
    var addx = card.querySelector('[data-addx]');
    if (addx) addx.onclick = function(){
      addx.disabled = true;
      chooseAndUpload('img', 'slike').then(function(url){
        if (!url) return;
        var n = Object.keys(overrides).filter(function(k){ return k.indexOf(it.key + '.x') === 0; }).reduce(function(m, k){ return Math.max(m, parseInt(k.split('.x').pop(), 10) || 0); }, 0) + 1;
        return sb.from('site_content').insert({ key:it.key + '.x' + n, value:url, alt:'' }).then(ok).then(function(){ return done('Slika je dodana u niz.'); });
      }).catch(fail).then(function(){ addx.disabled = false; });
    };
    card.querySelectorAll('[data-delx]').forEach(function(b){
      b.onclick = function(){
        confirmBox('Ukloniti ovu sliku iz niza?', 'Slika se uklanja sa stranice.', 'Ukloni', true).then(function(yes){
          if (yes) return sb.from('site_content').delete().eq('key', b.dataset.delx).then(ok).then(function(){ return done('Uklonjeno.'); });
        }).catch(fail);
      };
    });
  }
  function preview(row){
    if (!row) return '<i>izvorni sadržaj stranice</i>';
    if (row.value && /^https?:\/\/.+\.(webp|jpe?g|png|gif|svg)(\?|$)/i.test(row.value)) return '<img class="h-img" src="' + esc(row.value) + '" alt="">';
    var t = String(row.value == null ? '' : row.value).replace(/<[^>]+>/g, '');
    return esc(t.length > 220 ? t.slice(0, 220) + '…' : t) + (row.hidden ? ' <span class="pill off">sakriveno</span>' : '');
  }
  function showHistory(key, after){
    A.openModal('<h3>Povijest izmjena</h3><div id="hBody"><div class="loading">Učitavanje…</div></div><div class="modal-actions"><button class="btn ghost big" data-mclose>Zatvori</button></div>');
    sb.from('site_content_history').select('*').eq('key', key).order('created_at', { ascending:false }).limit(30).then(function(r){
      var rows = r.data || [];
      $('hBody').innerHTML = rows.length ? '<ul class="hist">' + rows.map(function(h, i){
        return '<li><div class="h-meta">' + esc(A.dt(h.created_at)) + (h.changed_by_email ? ' · ' + esc(h.changed_by_email) : '') + '</div>' +
          '<div class="h-val"><b>Prije:</b> ' + preview(h.old_row) + '</div><button class="btn ghost" data-restore="' + i + '">Vrati na „prije”</button></li>';
      }).join('') + '</ul>' : '<p class="small">Nema zapisa.</p>';
      $('hBody').querySelectorAll('[data-restore]').forEach(function(b){
        b.onclick = function(){
          var h = rows[+b.dataset.restore], old = h.old_row;
          var q = old ? sb.from('site_content').upsert({ key:key, value:old.value, href:old.href, alt:old.alt, hidden:old.hidden }, { onConflict:'key' })
                      : sb.from('site_content').delete().eq('key', key);
          b.disabled = true;
          q.then(ok).then(function(){ A.closeModal(); toast('Vraćena je prethodna verzija.'); if (after) after(); }).catch(function(e){ b.disabled = false; fail(e); });
        };
      });
    });
  }
  function showRecent(){
    A.openModal('<h3>Nedavne izmjene</h3><p class="sub">Zadnjih 40 izmjena tekstova i slika, najnovije prve.</p><div id="hBody"><div class="loading">Učitavanje…</div></div><div class="modal-actions"><button class="btn ghost big" data-mclose>Zatvori</button></div>');
    sb.from('site_content_history').select('*').order('created_at', { ascending:false }).limit(40).then(function(r){
      var rows = r.data || [];
      $('hBody').innerHTML = rows.length ? '<ul class="hist">' + rows.map(function(h){
        return '<li><div class="h-meta">' + esc(A.dt(h.created_at)) + (h.changed_by_email ? ' · ' + esc(h.changed_by_email) : '') + ' · <code>' + esc(h.key) + '</code></div>' +
          '<div class="h-val"><b>Sada:</b> ' + preview(h.new_row) + '</div><button class="btn ghost" data-key="' + esc(h.key) + '">Povijest ovog elementa</button></li>';
      }).join('') + '</ul>' : '<p class="small">Još nema izmjena.</p>';
      $('hBody').querySelectorAll('[data-key]').forEach(function(b){ b.onclick = function(){ showHistory(b.dataset.key, function(){ loadSadrzaj(); }); }; });
    });
  }

  /* ================= UKLJUČI / ISKLJUČI ================= */
  var SECTION_NAMES = {
    'index.hero':'Velika fotografija i naslov na vrhu', 'index.kolekcija-vina':'Kolekcija vina', 'index.partneri':'Restorani s kojima surađujemo',
    'index.podrum':'Vinski podrum (virtualna šetnja)', 'index.nasa-prica':'Naša priča', 'index.terroir-video':'Terroir – video traka',
    'index.terroir':'Terroir – tekst i kartice', 'index.rudinske-glave':'Rudinske glave', 'index.posjetite-nas':'Instagram fotografije',
    'index.posjetite-vinariju':'Posjetite vinariju (video)', 'kontakt.kontakt-hero':'Naslov stranice', 'kontakt.kontakt':'Kontakt podaci i obrazac',
    'kosarica.kontakt-hero':'Naslov stranice', 'kosarica.va-cart':'Košarica i obrazac', 'gdpr.kontakt-hero':'Naslov stranice', 'gdpr.gdpr':'Tekst politike'
  };
  function loadDijelovi(){
    var host = $('dijeloviHost'); host.innerHTML = '<div class="loading">Učitavanje…</div>';
    Promise.all([sb.from('site_sections').select('*'), loadSettings(), Promise.all(['index', 'kontakt', 'kosarica', 'gdpr'].map(parsePage))]).then(function(r){
      if (r[0].error) throw r[0].error;
      var state = {}; (r[0].data || []).forEach(function(s){ state[s.key] = s.enabled; });
      var shopOn = settings.shop_enabled !== false;
      var closedMsg = settings.shop_closed_message || 'Narudžbe putem web-stranice trenutno nisu moguće. Za kupnju vina nazovite nas ili nam pišite – podatke pronađite na stranici Kontakt.';
      var html = '<div class="box sw-box' + (shopOn ? '' : ' is-off') + '"><div class="sw-row"><div><h2 class="box-t">Trgovina i košarica</h2>' +
        '<p class="small">Kad je isključeno: nestaju gumbi „Dodaj u košaricu”, ikona i poveznice košarice, a narudžbe se ne mogu poslati. Vina i cijene i dalje se vide.</p></div>' +
        switchHtml('shop', shopOn) + '</div>' +
        '<label class="lbl">Poruka na stranici Košarica dok je trgovina isključena<textarea id="shopMsg" rows="3">' + esc(closedMsg) + '</textarea></label>' +
        '<div class="row-end"><button class="btn big" id="shopMsgSave">Spremi poruku</button></div></div>';
      PAGES.filter(function(p){ return p.id !== 'g'; }).forEach(function(pg){
        var secs = Array.prototype.map.call(pageCache[pg.id].querySelectorAll('[data-va-section]'), function(s){ return s.getAttribute('data-va-section'); });
        html += '<div class="box"><h2 class="box-t">' + esc(pg.name) + '</h2>' + secs.map(function(k){
          var on = state[k] !== false;
          return '<div class="sw-row line' + (on ? '' : ' is-off') + '"><div><b>' + esc(SECTION_NAMES[k] || k) + '</b><br><a class="small" target="_blank" rel="noopener" href="' + esc(previewLink(pg.id, k)) + '">Pogledaj na stranici</a></div>' + switchHtml(k, on) + '</div>';
        }).join('') + '</div>';
      });
      host.innerHTML = html;
      $('shopMsgSave').onclick = function(){ var b = this; b.disabled = true; saveSetting('shop_closed_message', $('shopMsg').value.trim()).then(function(){ toast('Poruka je spremljena.'); }).catch(fail).then(function(){ b.disabled = false; }); };
      host.querySelectorAll('[data-sw]').forEach(function(btn){
        btn.onclick = function(){
          var k = btn.dataset.sw, on = btn.getAttribute('aria-checked') !== 'true';
          var name = k === 'shop' ? 'Trgovina i košarica' : (SECTION_NAMES[k] || k);
          var warn = k === 'index.hero' && !on ? '<br><br><b>Pažnja:</b> ovo je prvi dio koji posjetitelji vide.' : '';
          confirmBox((on ? 'Uključiti' : 'Isključiti') + ' „' + name + '”?', (on ? 'Dio će se ponovno prikazivati posjetiteljima.' : 'Dio se više neće prikazivati posjetiteljima. Ništa se ne briše.') + warn, on ? 'Uključi' : 'Isključi', !on)
            .then(function(yes){
              if (!yes) return;
              var q = k === 'shop' ? saveSetting('shop_enabled', on) : sb.from('site_sections').upsert({ key:k, enabled:on }, { onConflict:'key' }).then(ok);
              return q.then(function(){ toast(on ? 'Uključeno.' : 'Isključeno.'); loadDijelovi(); });
            }).catch(fail);
        };
      });
    }).catch(function(e){ host.innerHTML = '<div class="empty">' + esc(e.message || e) + '<br>Je li pokrenuta datoteka <b>003_sadrzaj_stranice.sql</b>?</div>'; });
  }
  function switchHtml(key, on){
    return '<button class="sw" role="switch" aria-checked="' + on + '" data-sw="' + esc(key) + '"><span class="sw-k"></span><span class="sw-t">' + (on ? 'Prikazano' : 'Sakriveno') + '</span></button>';
  }

  /* ================= pokretanje ================= */
  function openTab(t){
    if (t === 'cijene') loadVina();
    if (t === 'sadrzaj'){ if (!loadedOnce.sadrzaj){ loadedOnce.sadrzaj = 1; } loadSadrzaj(); }
    if (t === 'dijelovi') loadDijelovi();
  }
  document.addEventListener('va:tab', function(e){ openTab(e.detail); });
  document.addEventListener('va:admin-enter', function(){ pageCache = {}; });
})();
