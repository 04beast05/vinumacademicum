/* Vinum Academicum – vizualni uređivač stranice (kao Wix / WordPress).
   Desno je prava stranica; tekst se piše izravno na njoj, a sve se SAMO sprema (bez gumba „Spremi”).
   Lijevo: dijelovi stranice (povlačenje, uključi/isključi, brisanje), odabrani element i dodavanje novih elemenata. */
(function(){
  var A = window.VA_ADMIN; if (!A) return;
  var sb = A.sb, esc = A.esc, toast = A.toast;
  var $ = function(id){ return document.getElementById(id); };
  var PAGES = [['index', 'Početna'], ['kontakt', 'Kontakt'], ['kosarica', 'Košarica'], ['gdpr', 'Privatnost']];
  var BLOCK_TYPES = [
    { t:'tekst', n:'Tekst', d:'Naslov, tekst i po želji gumb.', def:{ oznaka:'', naslov:'Novi naslov', tekst:'Kliknite na ovaj tekst i počnite pisati.', gumb_tekst:'', gumb_link:'', pozadina:'svijetla', poravnanje:'sredina' } },
    { t:'slika_tekst', n:'Slika i tekst', d:'Fotografija s jedne strane, tekst s druge.', def:{ oznaka:'', naslov:'Naslov', tekst:'Kliknite na ovaj tekst i počnite pisati.', slika:'', strana:'lijevo', gumb_tekst:'', gumb_link:'', pozadina:'svijetla' } },
    { t:'banner', n:'Velika slika s naslovom', d:'Fotografija preko cijele širine i naslov preko nje.', def:{ oznaka:'', naslov:'Veliki naslov', tekst:'Kratki tekst preko slike', slika:'', gumb_tekst:'', gumb_link:'' } },
    { t:'galerija', n:'Galerija slika', d:'Više fotografija u mreži.', def:{ oznaka:'', naslov:'Galerija', slike:[], pozadina:'svijetla' } },
    { t:'video', n:'Video', d:'YouTube poveznica ili vlastiti video (MP4).', def:{ oznaka:'', naslov:'Video', tekst:'', video:'', pozadina:'svijetla' } }
  ];
  var LINKS = [['', '— odaberite —'], ['index.html#kolekcija-vina', 'Kolekcija vina'], ['kosarica.html', 'Košarica'], ['kontakt.html', 'Kontakt'], ['index.html#nasa-prica', 'Naša priča'], ['index.html#terroir', 'Terroir']];

  var page = 'index', frame = null, C = null, sel = null, selSec = null, sections = [], device = 'desk', blocks = [], settings = {}, built = false;

  /* ================= automatsko spremanje ================= */
  var queue = {}, timer = null, saving = false, failed = false, backupDone = false;
  function status(st){
    var el = $('edStatus'); if (!el) return;
    el.className = 'ed-status ' + st;
    el.textContent = st === 'ok' ? '✓ Sve je spremljeno' : st === 'busy' ? 'Spremam…' : st === 'wait' ? 'Promjene čekaju spremanje…' : 'Nije spremljeno – pokušavam ponovno';
  }
  function pending(){ return Object.keys(queue).length > 0 || saving; }
  window.addEventListener('beforeunload', function(e){ if (pending()){ e.preventDefault(); e.returnValue = ''; } });
  function enqueue(op){
    var id;
    if (op.type === 'content'){ id = 'c:' + op.key; var q = queue[id] || { type:'content', key:op.key, row:{} }; Object.assign(q.row, op.row); queue[id] = q; }
    else if (op.type === 'block'){ id = 'b:' + op.id; var b = queue[id] || { type:'block', id:op.id, fields:{} }; Object.assign(b.fields, op.fields || {}); if (op.enabled != null) b.enabled = op.enabled; queue[id] = b; }
    else if (op.type === 'setting'){ id = 's:' + op.key; queue[id] = op; }
    else if (op.type === 'section'){ id = 'x:' + op.key; queue[id] = op; }
    status('wait');
    clearTimeout(timer); timer = setTimeout(flush, op.now ? 50 : 900);
  }
  function backup(){
    if (backupDone) return Promise.resolve();
    backupDone = true;
    return sb.from('site_versions').select('created_at').eq('auto', true).order('created_at', { ascending:false }).limit(1).then(function(r){
      var last = r.data && r.data[0] && new Date(r.data[0].created_at).getTime();
      if (!last || Date.now() - last > 12 * 3600 * 1000) return sb.rpc('save_site_version', { p_label:'Automatska kopija (prije izmjena)', p_auto:true });
    }).catch(function(){});
  }
  function run(op){
    if (op.type === 'content') return sb.from('site_content').upsert(Object.assign({ key:op.key }, op.row), { onConflict:'key' });
    if (op.type === 'block'){
      var b = blocks.filter(function(x){ return x.id === op.id; })[0]; if (!b) return Promise.resolve({});
      var row = { data:b.data }; if (op.enabled != null) row.enabled = op.enabled;
      return sb.from('site_blocks').update(row).eq('id', op.id);
    }
    if (op.type === 'setting') return sb.from('site_settings').upsert({ key:op.key, value:op.value }, { onConflict:'key' });
    if (op.type === 'section') return sb.from('site_sections').upsert({ key:op.key, enabled:op.enabled }, { onConflict:'key' });
  }
  function flush(){
    if (saving){ clearTimeout(timer); timer = setTimeout(flush, 400); return; }
    var ops = Object.keys(queue).map(function(k){ return queue[k]; }); queue = {};
    if (!ops.length){ status(failed ? 'err' : 'ok'); return; }
    saving = true; status('busy');
    backup().then(function(){ return Promise.all(ops.map(function(op){ return Promise.resolve(run(op)).then(function(r){ if (r && r.error) throw r.error; }).catch(function(e){ requeue(op); throw e; }); })); })
      .then(function(){ saving = false; failed = false; status(Object.keys(queue).length ? 'wait' : 'ok'); if (Object.keys(queue).length) flush(); })
      .catch(function(e){ saving = false; failed = true; status('err'); console.error(e); clearTimeout(timer); timer = setTimeout(flush, 5000); });
  }
  function requeue(op){
    if (op.type === 'content'){ var id = 'c:' + op.key; if (queue[id]) op.row = Object.assign({}, op.row, queue[id].row); queue[id] = op; }
    else if (op.type === 'block') queue['b:' + op.id] = op;
    else if (op.type === 'setting') queue['s:' + op.key] = queue['s:' + op.key] || op;
    else if (op.type === 'section') queue['x:' + op.key] = queue['x:' + op.key] || op;
  }
  A.editorPending = pending;

  /* ================= veza sa stranicom u okviru (iframe) ================= */
  var ed = window.VA_EDITOR = {
    esc: esc,
    change: function(c){
      if (c.type === 'content') enqueue({ type:'content', key:c.key, row:{ value:c.value }, now:c.now });
      if (c.type === 'block'){
        var b = blocks.filter(function(x){ return x.id === c.id; })[0]; if (!b) return;
        b.data = b.data || {}; b.data[c.field] = c.value; var f = {}; f[c.field] = c.value;
        enqueue({ type:'block', id:c.id, fields:f, now:c.now });
      }
    },
    select: function(info, secKey){ sel = info; selSec = secKey; if (info || secKey) showSide('sel'); renderSel(); markList(); },
    pickImage: function(info){ changeMedia(info); },
    editWine: function(id){
      var p = (A.cms.products() || []).filter(function(x){ return x.id === id; })[0];
      var open = function(){ var q = (A.cms.products() || []).filter(function(x){ return x.id === id; })[0]; if (q) A.cms.editWine(q); };
      if (p) open(); else A.cms.loadVina().then(open);
    },
    sectionAction: function(key, act){ sectionAction(key, act); },
    ready: function(list){ sections = list; renderList(); },
    sectionName: function(k){ return secName(k); }
  };
  function secName(k){
    if (k.indexOf('block:') === 0){
      var b = blocks.filter(function(x){ return 'block:' + x.id === k; })[0];
      var t = b && BLOCK_TYPES.filter(function(x){ return x.t === b.type; })[0];
      return (t ? t.n : 'Element') + (b && b.data && b.data.naslov ? ' – ' + String(b.data.naslov).slice(0, 30) : '');
    }
    return (A.cms.sectionNames || {})[k] || k;
  }
  function win(){ return frame && frame.contentWindow; }
  function cms(){ var w = win(); return w && w.VA_CMS; }

  /* ================= izgled uređivača ================= */
  function build(){
    var host = $('editorHost'); if (!host || built) return; built = true;
    host.innerHTML =
      '<div class="ed">' +
        '<div class="ed-top">' +
          '<div class="ed-pages">' + PAGES.map(function(p){ return '<button type="button" data-pg="' + p[0] + '"' + (p[0] === page ? ' class="is-on"' : '') + '>' + p[1] + '</button>'; }).join('') + '</div>' +
          '<div class="ed-dev"><button type="button" data-dev="desk" class="is-on" title="Računalo">🖥 Računalo</button><button type="button" data-dev="mob" title="Mobitel">📱 Mobitel</button></div>' +
          '<span id="edStatus" class="ed-status ok">✓ Sve je spremljeno</span>' +
          '<a class="btn ghost" id="edOpen" target="_blank" rel="noopener" href="../index.html">Otvori stranicu ↗</a>' +
        '</div>' +
        '<div class="ed-body">' +
          '<aside class="ed-side">' +
            '<div class="ed-tabs"><button type="button" data-side="list" class="is-on">Dijelovi stranice</button><button type="button" data-side="sel">Odabrano</button><button type="button" data-side="add">+ Dodaj</button></div>' +
            '<div class="ed-pane" data-pane="list"><p class="ed-tip"><b>Kako uređivati:</b> kliknite bilo koji tekst na stranici desno i pišite. Kliknite sliku da je promijenite. Sve se sprema samo.</p><ul class="ed-list" id="edList"></ul>' +
              '<button type="button" class="btn ghost big ed-wide" id="edAllTexts">Popis svih tekstova (napredno)</button></div>' +
            '<div class="ed-pane" data-pane="sel" hidden><div id="edSel"></div></div>' +
            '<div class="ed-pane" data-pane="add" hidden><p class="ed-tip">Odaberite što želite dodati. Novi element se stavlja ispod dijela koji je trenutno odabran (ili na dno stranice).</p>' +
              '<div class="ed-add">' + BLOCK_TYPES.map(function(t){ return '<button type="button" data-add="' + t.t + '"><b>' + esc(t.n) + '</b><span>' + esc(t.d) + '</span></button>'; }).join('') + '</div>' +
              '<p class="ed-tip">Skočni prozor (akcija, obavijest) dodajete u izborniku lijevo: <a href="#" id="edToPopups">Skočni prozori</a>.</p></div>' +
          '</aside>' +
          '<div class="ed-canvas" id="edCanvas"><div class="ed-frame-wrap"><iframe id="edFrame" title="Pregled stranice za uređivanje"></iframe><div class="ed-loading" id="edLoading">Učitavam stranicu…</div></div></div>' +
        '</div>' +
      '</div>' +
      '<div class="ed-small">Uređivanje stranice radi na računalu ili tabletu (širi ekran). Na mobitelu možete mijenjati narudžbe, vina i skočne prozore.</div>';
    frame = $('edFrame');
    host.querySelectorAll('[data-pg]').forEach(function(b){ b.onclick = function(){ if (b.dataset.pg === page) return; flushNow(); page = b.dataset.pg; host.querySelectorAll('[data-pg]').forEach(function(x){ x.classList.toggle('is-on', x === b); }); load(); }; });
    host.querySelectorAll('[data-dev]').forEach(function(b){ b.onclick = function(){ device = b.dataset.dev; host.querySelectorAll('[data-dev]').forEach(function(x){ x.classList.toggle('is-on', x === b); }); $('edCanvas').classList.toggle('is-mob', device === 'mob'); }; });
    host.querySelectorAll('[data-side]').forEach(function(b){ b.onclick = function(){ showSide(b.dataset.side); }; });
    host.querySelectorAll('[data-add]').forEach(function(b){ b.onclick = function(){ addBlock(b.dataset.add); }; });
    $('edAllTexts').onclick = function(){ flushNow(); $('editorHost').hidden = true; $('listWrap').hidden = false; document.body.classList.remove('ed-active'); A.cms.loadList(); };
    $('listBack').onclick = function(){ $('listWrap').hidden = true; $('editorHost').hidden = false; document.body.classList.add('ed-active'); load(); };
    $('edToPopups').onclick = function(e){ e.preventDefault(); A.goTab('popups'); };
    frame.addEventListener('load', function(){ $('edLoading').hidden = true; });
  }
  function showSide(name){
    document.querySelectorAll('.ed-tabs [data-side]').forEach(function(b){ b.classList.toggle('is-on', b.dataset.side === name); });
    document.querySelectorAll('.ed-pane').forEach(function(p){ p.hidden = p.dataset.pane !== name; });
  }
  function flushNow(){ if (Object.keys(queue).length){ clearTimeout(timer); flush(); } }
  function load(){
    sel = null; selSec = null; sections = []; renderList(); renderSel();
    $('edLoading').hidden = false;
    $('edOpen').href = '../' + page + '.html';
    Promise.all([sb.from('site_blocks').select('*').order('created_at'), sb.from('site_settings').select('key,value')]).then(function(r){
      if (r[0].error){ toast('Nedostaje baza za uređivač – pokrenite datoteku 005_uredjivac.sql u Supabaseu.', true); }
      blocks = r[0].data || []; settings = {}; (r[1].data || []).forEach(function(x){ settings[x.key] = x.value; });
      frame.src = '../' + page + '.html?va-edit=1&t=' + Date.now();
    });
  }
  // svježi podaci iz baze → stranica u okviru (nakon promjene vina i sl.)
  function refreshFrameData(){
    var c = cms(); if (!c) return;
    sb.rpc('public_site_data').then(function(r){ if (r.data && r.data.content){ c.apply(Object.assign({}, r.data, { blocks:blocks })); } });
  }
  document.addEventListener('va:wines-changed', function(){ if (!$('tSadrzaj').hidden) refreshFrameData(); });

  /* ================= popis dijelova stranice ================= */
  function renderList(){
    var ul = $('edList'); if (!ul) return;
    if (!sections.length){ ul.innerHTML = '<li class="ed-empty">Učitavanje…</li>'; return; }
    ul.innerHTML = sections.map(function(s, i){
      return '<li draggable="true" data-k="' + esc(s.key) + '" class="' + (s.off ? 'is-off' : '') + (selSec === s.key ? ' is-sel' : '') + '">' +
        '<span class="ed-drag" title="Povucite za premještanje">⠿</span><button type="button" class="ed-name" data-a="go">' + esc(secName(s.key)) + (s.off ? ' <em>(skriveno)</em>' : '') + '</button>' +
        '<span class="ed-li-act"><button type="button" data-a="up" aria-label="Gore"' + (i === 0 ? ' disabled' : '') + '>↑</button><button type="button" data-a="down" aria-label="Dolje"' + (i === sections.length - 1 ? ' disabled' : '') + '>↓</button>' +
        '<button type="button" class="sw sw-xs" role="switch" aria-checked="' + !s.off + '" data-a="toggle" title="' + (s.off ? 'Skriveno – kliknite za prikaz' : 'Prikazano – kliknite za skrivanje') + '"><span class="sw-k"></span></button>' +
        (s.block ? '<button type="button" data-a="delete" class="del" aria-label="Obriši">🗑</button>' : '') + '</span></li>';
    }).join('');
  }
  function markList(){ var ul = $('edList'); if (!ul) return; ul.querySelectorAll('li').forEach(function(li){ li.classList.toggle('is-sel', li.dataset.k === selSec); }); }
  document.addEventListener('click', function(e){
    var b = e.target.closest('#edList [data-a]'); if (!b) return;
    var k = b.closest('li').dataset.k, a = b.dataset.a;
    if (a === 'go'){ selSec = k; markList(); var w = win(); if (w && w.VA_EDIT) w.VA_EDIT.scrollTo(k); sel = null; renderSel(); return; }
    sectionAction(k, a);
  });
  var dragLi = null;
  document.addEventListener('dragstart', function(e){ var li = e.target.closest && e.target.closest('#edList li'); if (!li) return; dragLi = li; li.classList.add('is-drag'); try { e.dataTransfer.setData('text/plain', li.dataset.k); e.dataTransfer.effectAllowed = 'move'; } catch(x){} });
  document.addEventListener('dragover', function(e){
    if (!dragLi) return; var li = e.target.closest && e.target.closest('#edList li'); if (!li || li === dragLi) return; e.preventDefault();
    var r = li.getBoundingClientRect(); li.parentNode.insertBefore(dragLi, e.clientY > r.top + r.height / 2 ? li.nextSibling : li);
  });
  document.addEventListener('dragend', function(){
    if (!dragLi) return; dragLi.classList.remove('is-drag'); dragLi = null;
    saveOrder(Array.prototype.map.call($('edList').children, function(li){ return li.dataset.k; }));
  });
  function saveOrder(keys){
    var so = Object.assign({}, settings.section_order || {}); so[page] = keys; settings.section_order = so;
    enqueue({ type:'setting', key:'section_order', value:so, now:true });
    var c = cms(); if (c) c.patch({ settings:{ section_order:so } });
  }

  /* ================= radnje nad dijelom stranice ================= */
  function sectionAction(key, act){
    var keys = sections.map(function(s){ return s.key; }), i = keys.indexOf(key), c = cms();
    if (act === 'up' || act === 'down'){
      var j = act === 'up' ? i - 1 : i + 1; if (i < 0 || j < 0 || j >= keys.length) return;
      if (key === 'index.hero' || keys[j] === 'index.hero'){ toast('Velika fotografija na vrhu početne stranice uvijek ostaje prva.', true); return; }
      keys[i] = keys[j]; keys[j] = key; saveOrder(keys); return;
    }
    if (act === 'toggle'){
      var s = sections[i], on = s ? s.off : true;
      if (key.indexOf('block:') === 0){
        var id = key.slice(6), b = blocks.filter(function(x){ return x.id === id; })[0]; if (!b) return;
        b.enabled = on; enqueue({ type:'block', id:id, enabled:on, now:true }); if (c) c.patch({ blocks:blocks });
      } else {
        enqueue({ type:'section', key:key, enabled:on, now:true });
        var part = { sections:{} }; part.sections[key] = on ? null : false; if (c) c.patch(part);
      }
      toast(on ? 'Dio je ponovno prikazan posjetiteljima.' : 'Dio je skriven – posjetitelji ga ne vide (ništa nije obrisano).');
      return;
    }
    if (act === 'settings'){ selSec = key; sel = null; showSide('sel'); renderSel(); return; }
    if (act === 'add'){ selSec = key; showSide('add'); return; }
    if (act === 'delete' && key.indexOf('block:') === 0){
      A.cms.confirmBox('Obrisati ovaj element?', 'Element „' + esc(secName(key)) + '” bit će uklonjen sa stranice. Ako se predomislite, vratite ga u „Verzije i kopije”.', 'Obriši', true).then(function(yes){
        if (!yes) return;
        var id = key.slice(6);
        flushNow();
        sb.from('site_blocks').delete().eq('id', id).then(function(r){
          if (r.error) return A.cms.fail(r.error);
          blocks = blocks.filter(function(x){ return x.id !== id; });
          saveOrder(keys.filter(function(k){ return k !== key; }));
          var c2 = cms(); if (c2) c2.patch({ blocks:blocks });
          sel = null; selSec = null; renderSel(); toast('Element je obrisan.');
        });
      });
    }
  }
  function addBlock(type){
    var t = BLOCK_TYPES.filter(function(x){ return x.t === type; })[0]; if (!t) return;
    flushNow();
    sb.from('site_blocks').insert({ page:page, type:type, data:JSON.parse(JSON.stringify(t.def)), enabled:true }).select().single().then(function(r){
      if (r.error) return A.cms.fail(r.error);
      var b = r.data; blocks.push(b);
      var keys = sections.map(function(s){ return s.key; }), at = selSec ? keys.indexOf(selSec) : -1;
      if (at > -1) keys.splice(at + 1, 0, 'block:' + b.id); else keys.push('block:' + b.id);
      var so = Object.assign({}, settings.section_order || {}); so[page] = keys; settings.section_order = so;
      enqueue({ type:'setting', key:'section_order', value:so, now:true });
      var c = cms(); if (c) c.patch({ blocks:blocks, settings:{ section_order:so } });
      selSec = 'block:' + b.id; sel = null; showSide('sel'); renderSel();
      setTimeout(function(){ var w = win(); if (w && w.VA_EDIT) w.VA_EDIT.scrollTo('block:' + b.id); }, 150);
      toast('Element „' + t.n + '” je dodan. Kliknite na tekst u njemu i pišite.');
    });
  }

  /* ================= panel „Odabrano” ================= */
  function contentRow(key){ var c = cms(), d = c && c.data(); return (d && d.content && d.content[key]) || {}; }
  function renderSel(){
    var box = $('edSel'); if (!box) return;
    if (!sel && !selSec){ box.innerHTML = '<p class="ed-tip">Kliknite na tekst, sliku ili dio stranice desno – ovdje će se pojaviti njegove postavke.</p>'; return; }
    var h = '';
    if (sel){
      var r = sel.key ? contentRow(sel.key) : {};
      if (sel.kind === 'text' || sel.kind === 'rich'){
        h += '<h3>Tekst</h3><p class="ed-tip">Pišite izravno na stranici. Sprema se samo.</p>';
        if (sel.link != null) h += '<label class="lbl">Kamo vodi ovaj gumb / poveznica<input data-href value="' + esc(r.h || sel.link || '') + '" placeholder="https://… ili tel:+385… ili mailto:…"></label>';
        h += hideRow(r) + resetRow(r);
      } else if (sel.kind === 'img' || sel.kind === 'video'){
        h += '<h3>' + (sel.kind === 'img' ? 'Slika' : 'Video') + '</h3>' +
          '<div class="ed-prev">' + (sel.kind === 'img' ? '<img src="' + esc(sel.src) + '" alt="">' : '<video src="' + esc(sel.src) + '" muted controls preload="metadata"></video>') + '</div>' +
          '<button type="button" class="btn big ed-wide" data-media>' + (sel.kind === 'img' ? 'Promijeni sliku' : 'Promijeni video') + '</button>';
        if (sel.kind === 'img') h += '<label class="lbl">Opis slike (za slabovidne i tražilice)<input data-alt value="' + esc(r.a != null ? r.a : sel.alt) + '"></label>';
        h += hideRow(r) + resetRow(r);
      } else if (sel.kind === 'href'){
        h += '<h3>' + esc(sel.label) + '</h3><label class="lbl">Adresa poveznice<input data-href value="' + esc(r.h || sel.href) + '"></label>' + hideRow(r) + resetRow(r);
      } else if (sel.kind === 'block-text' || sel.kind === 'block-img'){
        selSec = 'block:' + sel.id;
      }
    }
    if (selSec && selSec.indexOf('block:') === 0) h += blockForm(selSec.slice(6));
    else if (selSec && !sel){
      var s = sections.filter(function(x){ return x.key === selSec; })[0];
      h += '<h3>' + esc(secName(selSec)) + '</h3>' +
        '<div class="ed-btns"><button type="button" class="btn ghost" data-sa="up">↑ Gore</button><button type="button" class="btn ghost" data-sa="down">↓ Dolje</button><button type="button" class="btn ghost" data-sa="toggle">' + (s && s.off ? 'Prikaži' : 'Sakrij') + '</button></div>' +
        (s && s.bg ? '<button type="button" class="btn big ed-wide" data-bg="' + esc(s.bg) + '">Promijeni pozadinsku sliku</button>' : '') +
        '<p class="ed-tip">Tekst i slike u ovom dijelu mijenjate klikom na njih na stranici.</p>';
    }
    box.innerHTML = h;
    wireSel(box);
  }
  function hideRow(r){ return '<label class="check"><input type="checkbox" data-hide' + (r.x ? ' checked' : '') + '> Sakrij na stranici</label>'; }
  function resetRow(r){ return (r.v != null || r.h || r.a != null || r.x) ? '<button type="button" class="btn ghost ed-wide" data-reset>Vrati izvorno</button>' : ''; }
  function wireSel(box){
    var key = sel && sel.key, c = cms();
    var patch = function(row){ var part = { content:{} }; part.content[key] = Object.assign({}, contentRow(key), row); if (c) c.patch(part); };
    var href = box.querySelector('[data-href]');
    if (href) href.addEventListener('input', function(){ enqueue({ type:'content', key:key, row:{ href:href.value.trim() || null } }); patch({ h:href.value.trim() || undefined }); });
    var alt = box.querySelector('[data-alt]');
    if (alt) alt.addEventListener('input', function(){ enqueue({ type:'content', key:key, row:{ alt:alt.value.trim() } }); patch({ a:alt.value.trim() }); });
    var hide = box.querySelector('[data-hide]');
    if (hide) hide.onchange = function(){ enqueue({ type:'content', key:key, row:{ hidden:hide.checked }, now:true }); patch({ x:hide.checked || undefined }); renderSel(); };
    var reset = box.querySelector('[data-reset]');
    if (reset) reset.onclick = function(){
      A.cms.confirmBox('Vratiti izvorno?', 'Ovaj element vratit će se na tekst ili sliku kakva je bila u izvornoj stranici.', 'Vrati izvorno').then(function(yes){
        if (!yes) return; delete queue['c:' + key];
        sb.from('site_content').delete().eq('key', key).then(function(rr){ if (rr.error) return A.cms.fail(rr.error); var part = { content:{} }; part.content[key] = null; if (c) c.patch(part); toast('Vraćeno izvorno.'); renderSel(); });
      });
    };
    var media = box.querySelector('[data-media]'); if (media) media.onclick = function(){ changeMedia(sel); };
    var bg = box.querySelector('[data-bg]'); if (bg) bg.onclick = function(){ changeMedia({ kind:'bg', key:bg.dataset.bg }); };
    box.querySelectorAll('[data-sa]').forEach(function(b){ b.onclick = function(){ sectionAction(selSec, b.dataset.sa); setTimeout(renderSel, 300); }; });
    wireBlockForm(box);
  }
  function changeMedia(info){
    var kind = info.kind === 'video' ? 'video' : (info.kind === 'block-img' || info.kind === 'img' || info.kind === 'bg') ? 'img' : null;
    if (!kind) return;
    A.cms.chooseAndUpload(kind, kind === 'video' ? 'video' : 'slike').then(function(url){
      if (!url) return;
      var c = cms();
      if (info.kind === 'block-img'){
        var b = blocks.filter(function(x){ return x.id === info.id; })[0]; if (!b) return;
        if (info.index != null){ b.data.slike = (b.data.slike || []).slice(); b.data.slike[info.index] = url; } else b.data[info.field] = url;
        enqueue({ type:'block', id:b.id, fields:{}, now:true }); if (c) c.patch({ blocks:blocks });
      } else {
        enqueue({ type:'content', key:info.key, row:{ value:url }, now:true });
        var part = { content:{} }; part.content[info.key] = Object.assign({}, contentRow(info.key), { v:url }); if (c) c.patch(part);
        if (sel && sel.key === info.key){ sel.src = url; renderSel(); }
      }
      toast(kind === 'video' ? 'Video je promijenjen.' : 'Slika je promijenjena.');
    }).catch(A.cms.fail);
  }

  /* ---------- postavke novog elementa (bloka) ---------- */
  function blockForm(id){
    var b = blocks.filter(function(x){ return x.id === id; })[0]; if (!b) return '';
    var d = b.data || {}, t = BLOCK_TYPES.filter(function(x){ return x.t === b.type; })[0] || { n:'Element' };
    var opt = function(f, label, list){ return '<label class="lbl">' + label + '<select data-bf="' + f + '">' + list.map(function(o){ return '<option value="' + o[0] + '"' + ((d[f] || list[0][0]) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>'; };
    var h = '<h3>' + esc(t.n) + '</h3><p class="ed-tip">Naslov i tekst pišete izravno na stranici. Ovdje su ostale postavke.</p>';
    if (b.type === 'slika_tekst' || b.type === 'banner')
      h += '<div class="ed-prev">' + (d.slika ? '<img src="' + esc(d.slika) + '" alt="">' : '<span>Još nema slike</span>') + '</div><button type="button" class="btn big ed-wide" data-bimg>' + (d.slika ? 'Promijeni sliku' : 'Odaberi sliku') + '</button>';
    if (b.type === 'slika_tekst') h += opt('strana', 'Slika je', [['lijevo', 'lijevo'], ['desno', 'desno']]);
    if (b.type === 'galerija'){
      h += '<div class="ed-gal">' + (d.slike || []).map(function(u, i){ return '<div><img src="' + esc(u) + '" alt=""><button type="button" data-grm="' + i + '" aria-label="Ukloni">×</button></div>'; }).join('') + '</div>' +
        '<button type="button" class="btn big ed-wide" data-gadd>+ Dodaj sliku u galeriju</button>';
    }
    if (b.type === 'video') h += '<label class="lbl">YouTube poveznica<input data-bf="video" value="' + esc(/^https?:\/\/(www\.)?(youtube|youtu\.be)/.test(d.video || '') ? d.video : '') + '" placeholder="https://www.youtube.com/watch?v=…"></label><button type="button" class="btn ghost ed-wide" data-bvid>…ili učitaj vlastiti video (MP4)</button>';
    if (b.type !== 'galerija' && b.type !== 'video'){
      h += '<label class="lbl">Kamo vodi gumb<select data-blink>' + LINKS.map(function(l){ return '<option value="' + esc(l[0]) + '"' + (d.gumb_link === l[0] ? ' selected' : '') + '>' + esc(l[1]) + '</option>'; }).join('') + '</select></label>' +
        '<input data-bf="gumb_link" value="' + esc(d.gumb_link || '') + '" placeholder="ili upišite adresu: https://…" aria-label="Adresa gumba">' +
        '<p class="ed-tip">Tekst gumba pišete na stranici. Ako je tekst gumba prazan, gumb se ne prikazuje.</p>';
    }
    if (b.type === 'tekst') h += opt('poravnanje', 'Poravnanje', [['sredina', 'na sredini'], ['lijevo', 'lijevo']]);
    if (b.type !== 'banner') h += opt('pozadina', 'Pozadina', [['svijetla', 'bijela'], ['siva', 'svijetlo siva'], ['tamna', 'crna']]);
    h += '<div class="ed-btns" style="margin-top:18px"><button type="button" class="btn ghost" data-sa="up">↑ Gore</button><button type="button" class="btn ghost" data-sa="down">↓ Dolje</button><button type="button" class="btn ghost" data-sa="toggle">' + (b.enabled === false ? 'Prikaži' : 'Sakrij') + '</button></div>' +
      '<button type="button" class="btn danger ed-wide" data-bdel>Obriši ovaj element</button>';
    return h;
  }
  function wireBlockForm(box){
    if (!selSec || selSec.indexOf('block:') !== 0) return;
    var id = selSec.slice(6), b = blocks.filter(function(x){ return x.id === id; })[0]; if (!b) return;
    var c = cms(), upd = function(now, redraw){ enqueue({ type:'block', id:id, fields:{}, now:now }); if (c && redraw !== false) c.patch({ blocks:blocks }); };
    box.querySelectorAll('[data-bf]').forEach(function(el){
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', function(){ b.data[el.dataset.bf] = el.value.trim(); upd(false, true); if (el.dataset.bf === 'gumb_link'){ var s = box.querySelector('[data-blink]'); if (s) s.value = LINKS.some(function(l){ return l[0] === el.value.trim(); }) ? el.value.trim() : ''; } });
    });
    var bl = box.querySelector('[data-blink]'); if (bl) bl.onchange = function(){ if (!bl.value) return; b.data.gumb_link = bl.value; box.querySelector('[data-bf="gumb_link"]').value = bl.value; upd(true); };
    var bimg = box.querySelector('[data-bimg]'); if (bimg) bimg.onclick = function(){ changeMediaThen({ kind:'block-img', id:id, field:'slika' }); };
    var gadd = box.querySelector('[data-gadd]'); if (gadd) gadd.onclick = function(){ changeMediaThen({ kind:'block-img', id:id, field:'slike', index:(b.data.slike || []).length }); };
    box.querySelectorAll('[data-grm]').forEach(function(x){ x.onclick = function(){ b.data.slike.splice(+x.dataset.grm, 1); upd(true); renderSel(); }; });
    var bvid = box.querySelector('[data-bvid]'); if (bvid) bvid.onclick = function(){
      A.cms.chooseAndUpload('video', 'video').then(function(url){ if (!url) return; b.data.video = url; upd(true); renderSel(); toast('Video je učitan.'); }).catch(A.cms.fail);
    };
    var del = box.querySelector('[data-bdel]'); if (del) del.onclick = function(){ sectionAction(selSec, 'delete'); };
  }
  function changeMediaThen(info){ var before = JSON.stringify(blocks); changeMedia(info); var t = setInterval(function(){ if (JSON.stringify(blocks) !== before){ clearInterval(t); renderSel(); } }, 400); setTimeout(function(){ clearInterval(t); }, 120000); }

  /* ================= pokretanje ================= */
  document.addEventListener('va:tab', function(e){
    var on = e.detail === 'sadrzaj';
    document.body.classList.toggle('ed-active', on && $('listWrap') && $('listWrap').hidden);
    if (on){ build(); if ($('listWrap').hidden && (!frame.src || frame.src === 'about:blank' || frame.src === location.href)) load(); }
    else flushNow();
  });
})();
