/* Vinum Academicum – skočni prozori, verzije i sigurnosne kopije, traka s obaviješću, statistika, izvoz narudžbi, pomoć. */
(function(){
  var A = window.VA_ADMIN; if (!A) return;
  var sb = A.sb, esc = A.esc, toast = A.toast;
  var $ = function(id){ return document.getElementById(id); };
  var C = function(){ return A.cms; };
  function fmtDate(d){ if (!d) return ''; var p = String(d).slice(0, 10).split('-'); return p.length === 3 ? (+p[2]) + '. ' + (+p[1]) + '. ' + p[0] + '.' : d; }
  function money(n){ return Number(n || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' €'; }

  /* ================= SKOČNI PROZORI ================= */
  var TEMPLATES = [
    { id:'akcija', n:'Akcija / popust', d:'Slika, veliki popust (npr. −20 %) i tekst ispod.',
      data:{ tema:'tamna', raspored:'gore', oznaka:'Božićna akcija', naslov:'−20 %', podnaslov:'na sva bijela vina', tekst:'Akcija vrijedi do 31. 12. ili do isteka zaliha.', gumb_tekst:'Pogledaj vina', gumb_link:'index.html#kolekcija-vina', napomena:'', stranice:'sve', odgoda:3, ucestalost:'sesija', od:'', do:'' } },
    { id:'obavijest', n:'Obavijest', d:'Naslov i tekst, npr. radno vrijeme za blagdane.',
      data:{ tema:'svijetla', raspored:'gore', oznaka:'Obavijest', naslov:'Radno vrijeme za blagdane', podnaslov:'', tekst:'24. 12. radimo do 12 h. 25. i 26. 12. trgovina je zatvorena.', gumb_tekst:'', gumb_link:'', napomena:'', stranice:'sve', odgoda:2, ucestalost:'sesija', od:'', do:'' } },
    { id:'prazan', n:'Prazan prozor', d:'Sve polja popunjavate sami.',
      data:{ tema:'svijetla', raspored:'gore', oznaka:'', naslov:'Naslov', podnaslov:'', tekst:'', gumb_tekst:'', gumb_link:'', napomena:'', stranice:'sve', odgoda:3, ucestalost:'sesija', od:'', do:'' } }
  ];
  var PAGE_OPTS = [['sve', 'na svim stranicama'], ['index', 'samo na početnoj'], ['kontakt', 'samo na Kontaktu'], ['kosarica', 'samo u Košarici']];
  var FREQ = [['sesija', 'jednom po posjetu (preporučeno)'], ['dan', 'jednom dnevno'], ['jednom', 'samo jednom (nikad više)'], ['uvijek', 'pri svakom otvaranju stranice']];
  var popups = [];
  function loadPopups(){
    var host = $('popupsHost'); host.innerHTML = '<div class="loading">Učitavanje…</div>';
    sb.from('site_popups').select('*').order('created_at', { ascending:false }).then(function(r){
      if (r.error){ host.innerHTML = '<div class="empty">Skočni prozori još nisu spremni u bazi. Pokrenite datoteku <b>005_uredjivac.sql</b> u Supabaseu.</div>'; return; }
      popups = r.data || []; renderPopups();
    });
  }
  function today(){ return new Date().toISOString().slice(0, 10); }
  function popupState(p){
    var d = p.data || {};
    if (!p.enabled) return ['off', 'Isključen'];
    if (d.od && today() < d.od) return ['wait', 'Uključen – počinje ' + fmtDate(d.od)];
    if (d.do && today() > d.do) return ['off', 'Istekao ' + fmtDate(d.do)];
    return ['on', 'Prikazuje se posjetiteljima'];
  }
  function renderPopups(){
    var host = $('popupsHost');
    host.innerHTML = '<div class="row-end" style="justify-content:flex-start;margin:0 0 20px"><button class="btn big" id="pNew">+ Novi skočni prozor</button></div>' +
      (popups.length ? '<div class="pp-list">' + popups.map(function(p){
        var d = p.data || {}, st = popupState(p);
        return '<div class="pp-card" data-id="' + p.id + '"><div class="pp-thumb' + (d.tema === 'tamna' ? ' dark' : d.tema === 'bordo' ? ' bordo' : '') + '">' + (d.slika ? '<img src="' + esc(d.slika) + '" alt="">' : '') +
          '<b>' + esc(d.naslov || '') + '</b><small>' + esc(d.podnaslov || '') + '</small></div>' +
          '<div class="pp-info"><b>' + esc(p.name) + '</b><span class="pill ' + (st[0] === 'on' ? 'on' : st[0] === 'wait' ? 'wait' : 'off') + '">' + esc(st[1]) + '</span>' +
          '<small>' + esc((PAGE_OPTS.filter(function(o){ return o[0] === (d.stranice || 'sve'); })[0] || PAGE_OPTS[0])[1]) + ' · ' + esc((FREQ.filter(function(o){ return o[0] === (d.ucestalost || 'sesija'); })[0] || FREQ[0])[1]) +
          (d.od || d.do ? ' · ' + (d.od ? 'od ' + fmtDate(d.od) : '') + (d.do ? ' do ' + fmtDate(d.do) : '') : '') + '</small></div>' +
          '<div class="pp-act"><button type="button" class="sw" role="switch" aria-checked="' + !!p.enabled + '" data-pt><span class="sw-k"></span><span class="sw-t">' + (p.enabled ? 'Uključen' : 'Isključen') + '</span></button>' +
          '<button class="btn" data-pe>Uredi</button><button class="btn ghost" data-pv>Pregled</button><button class="btn ghost" data-pc>Kopiraj</button><button class="btn ghost danger-t" data-pd>Obriši</button></div></div>';
      }).join('') + '</div>' : '<div class="empty">Još nema skočnih prozora. Kliknite „+ Novi skočni prozor”.</div>');
    $('pNew').onclick = chooseTemplate;
    host.querySelectorAll('.pp-card').forEach(function(card){
      var p = popups.filter(function(x){ return x.id === card.dataset.id; })[0];
      card.querySelector('[data-pt]').onclick = function(){
        var on = !p.enabled;
        sb.from('site_popups').update({ enabled:on }).eq('id', p.id).then(function(r){ if (r.error) return C().fail(r.error); p.enabled = on; renderPopups();
          toast(on ? 'Skočni prozor je uključen. Posjetitelji ga vide pri sljedećem otvaranju stranice.' : 'Skočni prozor je isključen.'); });
      };
      card.querySelector('[data-pe]').onclick = function(){ editPopup(p); };
      card.querySelector('[data-pv]').onclick = function(){ window.VA_POPUP && window.VA_POPUP.show(fixImg(p.data)); };
      card.querySelector('[data-pc]').onclick = function(){
        sb.from('site_popups').insert({ name:p.name + ' (kopija)', enabled:false, data:p.data }).then(function(r){ if (r.error) return C().fail(r.error); toast('Kopija je napravljena (isključena).'); loadPopups(); });
      };
      card.querySelector('[data-pd]').onclick = function(){
        C().confirmBox('Obrisati skočni prozor?', '„' + esc(p.name) + '” bit će obrisan. Ako ga samo ne želite prikazivati, radije ga isključite.', 'Obriši', true).then(function(yes){
          if (yes) sb.from('site_popups').delete().eq('id', p.id).then(function(r){ if (r.error) return C().fail(r.error); toast('Obrisano.'); loadPopups(); });
        });
      };
    });
  }
  function fixImg(d){ d = Object.assign({}, d); if (d.gumb_link && !/^(https?:|#|mailto:|tel:)/.test(d.gumb_link)) d.gumb_link = '../' + d.gumb_link; return d; }
  function chooseTemplate(){
    A.openModal('<h3>Novi skočni prozor</h3><p class="sub">Odaberite predložak – sve se poslije može promijeniti.</p><div class="tpl-list">' +
      TEMPLATES.map(function(t){ return '<button type="button" data-tpl="' + t.id + '"><b>' + esc(t.n) + '</b><span>' + esc(t.d) + '</span></button>'; }).join('') +
      '</div><div class="modal-actions"><button class="btn ghost big" data-mclose>Odustani</button></div>');
    $('mBody').querySelectorAll('[data-tpl]').forEach(function(b){
      b.onclick = function(){
        var t = TEMPLATES.filter(function(x){ return x.id === b.dataset.tpl; })[0];
        sb.from('site_popups').insert({ name:t.n, enabled:false, data:JSON.parse(JSON.stringify(t.data)) }).select().single().then(function(r){
          if (r.error) return C().fail(r.error);
          popups.unshift(r.data); A.closeModal(); renderPopups(); editPopup(r.data);
        });
      };
    });
  }
  function editPopup(p){
    var d = Object.assign({}, p.data || {});
    var inp = function(k, label, ph){ return '<label class="lbl">' + label + '<input data-p="' + k + '" value="' + esc(d[k] || '') + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '></label>'; };
    var sel = function(k, label, list){ return '<label class="lbl">' + label + '<select data-p="' + k + '">' + list.map(function(o){ return '<option value="' + o[0] + '"' + (String(d[k] || list[0][0]) === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>'; };
    A.openModal('<div class="mwrap"><div class="box-head"><h3>Uredi skočni prozor</h3><span class="save-state" id="pState">Sve se sprema samo</span></div>' +
      '<div class="fgap">' +
      '<label class="lbl">Naziv (vidite ga samo vi u panelu)<input id="pName" value="' + esc(p.name) + '"></label>' +
      '<label class="check"><input type="checkbox" id="pOn"' + (p.enabled ? ' checked' : '') + '> <b>Uključeno</b> – prikazuje se posjetiteljima</label>' +
      '<div class="img-edit"><div class="img-prev" id="pImg">' + (d.slika ? '<img src="' + esc(d.slika) + '" alt="">' : '<span>Bez slike</span>') + '</div><div>' +
        '<button type="button" class="btn ghost big" id="pImgBtn">' + (d.slika ? 'Promijeni sliku' : 'Dodaj sliku') + '</button> ' + (d.slika ? '<button type="button" class="btn ghost" id="pImgRm">Ukloni sliku</button>' : '') +
        sel('raspored', 'Gdje je slika', [['gore', 'iznad teksta'], ['sirok', 'lijevo od teksta (širi prozor)']]) + '</div></div>' +
      '<div class="two">' + sel('tema', 'Boja prozora', [['svijetla', 'bijela'], ['tamna', 'crna'], ['bordo', 'bordo (vinska)']]) + inp('oznaka', 'Mala oznaka iznad naslova', 'npr. Božićna akcija') + '</div>' +
      inp('naslov', 'VELIKI NASLOV', 'npr. −20 %') + inp('podnaslov', 'Podnaslov', 'npr. na sva bijela vina') +
      '<label class="lbl">Tekst<textarea data-p="tekst" rows="3">' + esc(d.tekst || '') + '</textarea></label>' +
      '<div class="two">' + inp('gumb_tekst', 'Tekst gumba (prazno = bez gumba)', 'npr. Pogledaj vina') +
        '<label class="lbl">Kamo vodi gumb<select id="pLinkSel"><option value="">— odaberite —</option><option value="index.html#kolekcija-vina">Kolekcija vina</option><option value="kosarica.html">Košarica</option><option value="kontakt.html">Kontakt</option><option value="#">Samo zatvori prozor</option></select>' +
        '<input data-p="gumb_link" value="' + esc(d.gumb_link || '') + '" placeholder="ili upišite adresu" style="margin-top:8px"></label></div>' +
      inp('napomena', 'Sitni tekst na dnu (neobavezno)', 'npr. Akcija se ne zbraja s drugim popustima.') +
      '<div class="two">' + sel('stranice', 'Gdje se prikazuje', PAGE_OPTS) + sel('ucestalost', 'Koliko često ga isti posjetitelj vidi', FREQ) + '</div>' +
      '<div class="three"><label class="lbl">Prikazuj od datuma<input type="date" data-p="od" value="' + esc(d.od || '') + '"></label><label class="lbl">do datuma<input type="date" data-p="do" value="' + esc(d.do || '') + '"></label>' +
        '<label class="lbl">Iskoči nakon (sekundi)<input type="number" min="0" max="60" data-p="odgoda" value="' + esc(d.odgoda != null ? d.odgoda : 3) + '"></label></div>' +
      '<p class="small">Prozor iskače tek nakon što posjetitelj potvrdi punoljetnost. Ako je uključeno više prozora, posjetitelj vidi samo najnoviji.</p>' +
      '</div><div class="modal-actions"><button class="btn ghost big" id="pPrev">Pregled</button><button class="btn big" id="pDone">Gotovo – zatvori</button></div></div>');
    var box = $('mBody').querySelector('.mwrap'), st = $('pState'), t = null;
    var save = function(){
      if (!box.isConnected) return Promise.resolve();   // prozor je već zatvoren
      box.querySelectorAll('[data-p]').forEach(function(el){ d[el.dataset.p] = el.type === 'number' ? Math.max(0, Math.min(60, Number(el.value) || 0)) : el.value.trim(); });
      var row = { name:$('pName').value.trim() || 'Skočni prozor', enabled:$('pOn').checked, data:d };
      C().stamp(st, 'busy');
      return sb.from('site_popups').update(row).eq('id', p.id).then(function(r){ if (r.error){ C().stamp(st, 'err'); return C().fail(r.error); } Object.assign(p, row); C().stamp(st, 'ok'); });
    };
    var later = function(){ C().stamp(st, 'busy'); clearTimeout(t); t = setTimeout(save, 800); };
    box.addEventListener('input', later); box.addEventListener('change', later);
    $('pLinkSel').onchange = function(){ if (this.value){ box.querySelector('[data-p="gumb_link"]').value = this.value; later(); } };
    $('pImgBtn').onclick = function(){ C().chooseAndUpload('img', 'skocni').then(function(url){ if (!url) return; d.slika = url; save().then(function(){ editPopup(p); }); }).catch(C().fail); };
    if ($('pImgRm')) $('pImgRm').onclick = function(){ d.slika = ''; save().then(function(){ editPopup(p); }); };
    $('pPrev').onclick = function(){ save(); window.VA_POPUP && window.VA_POPUP.show(fixImg(d)); };
    $('pDone').onclick = function(){ clearTimeout(t); save().then(function(){ A.closeModal(); renderPopups(); }); };
  }

  /* ================= VERZIJE I SIGURNOSNE KOPIJE ================= */
  function loadVersions(){
    var host = $('verzijeHost'); host.innerHTML = '<div class="loading">Učitavanje…</div>';
    sb.from('site_versions').select('id,label,auto,created_at,created_by_email').order('created_at', { ascending:false }).limit(100).then(function(r){
      if (r.error){ host.innerHTML = '<div class="empty">Verzije još nisu spremne u bazi. Pokrenite datoteku <b>005_uredjivac.sql</b> u Supabaseu.</div>'; return; }
      var rows = r.data || [];
      host.innerHTML =
        '<div class="box"><h2 class="box-t">Spremi trenutnu verziju</h2><p class="small">Npr. prije većih promjena ili prije blagdanske akcije. Dajte joj ime da je lakše pronađete.</p>' +
          '<div class="qfind-row"><input id="vLabel" placeholder="npr. Prije božićne akcije"><button class="btn big" id="vSave">Spremi verziju</button></div></div>' +
        '<div class="box"><h2 class="box-t">Spremljene verzije</h2>' + (rows.length ? '<ul class="vlist">' + rows.map(function(v){
          return '<li><div><b>' + esc(v.label || (v.auto ? 'Automatska kopija' : 'Verzija')) + '</b>' + (v.auto ? ' <span class="pill wait">automatska</span>' : '') +
            '<small>' + esc(A.dt(v.created_at)) + (v.created_by_email ? ' · ' + esc(v.created_by_email) : '') + '</small></div>' +
            '<div class="vbtn"><button class="btn" data-vr="' + v.id + '">Vrati ovu verziju</button><button class="btn ghost" data-vd="' + v.id + '">Preuzmi kao datoteku</button>' +
            (v.auto ? '' : '<button class="btn ghost danger-t" data-vx="' + v.id + '">Obriši</button>') + '</div></li>';
        }).join('') + '</ul>' : '<p class="small">Još nema spremljenih verzija. Prva automatska kopija napravi se kad netko prvi put nešto promijeni u „Uredi stranicu”.</p>') + '</div>' +
        '<div class="box"><h2 class="box-t">Vrati iz preuzete datoteke</h2><p class="small">Ako ste ranije preuzeli kopiju (datoteka koja završava na <b>.json</b>), ovdje je možete vratiti.</p>' +
          '<button class="btn ghost big" id="vFile">Odaberi datoteku s kopijom…</button></div>' +
        '<div class="box"><h2 class="box-t">Što se sprema u verziju?</h2><p class="small">Svi tekstovi, slike, dodani elementi, redoslijed i skriveni dijelovi stranice, skočni prozori, postavke te podaci o vinima (nazivi, opisi, cijene, „na stanju”). ' +
          '<b>Narudžbe se ne spremaju i ne mijenjaju</b> – vraćanje verzije nikad ne briše narudžbe. Prije svakog vraćanja panel sam spremi trenutno stanje, pa se i vraćanje može poništiti.</p></div>';
      $('vSave').onclick = function(){
        var b = this; b.disabled = true;
        sb.rpc('save_site_version', { p_label:$('vLabel').value.trim() || 'Ručno spremljena verzija', p_auto:false }).then(function(rr){ b.disabled = false; if (rr.error) return C().fail(rr.error); toast('Verzija je spremljena.'); loadVersions(); });
      };
      host.querySelectorAll('[data-vr]').forEach(function(b){
        b.onclick = function(){
          var v = rows.filter(function(x){ return String(x.id) === b.dataset.vr; })[0];
          C().confirmBox('Vratiti stranicu na ovu verziju?', 'Stranica će izgledati kao <b>' + esc(A.dt(v.created_at)) + '</b>. Trenutno stanje prije toga se automatski sprema, pa ovo možete poništiti. Narudžbe se ne diraju.', 'Vrati ovu verziju')
            .then(function(yes){
              if (!yes) return;
              sb.from('site_versions').select('snapshot').eq('id', v.id).single().then(function(rr){
                if (rr.error) return C().fail(rr.error);
                return restore(rr.data.snapshot);
              });
            });
        };
      });
      host.querySelectorAll('[data-vd]').forEach(function(b){
        b.onclick = function(){
          var v = rows.filter(function(x){ return String(x.id) === b.dataset.vd; })[0];
          sb.from('site_versions').select('snapshot').eq('id', v.id).single().then(function(rr){ if (rr.error) return C().fail(rr.error); download(rr.data.snapshot, v.created_at); });
        };
      });
      host.querySelectorAll('[data-vx]').forEach(function(b){
        b.onclick = function(){ C().confirmBox('Obrisati ovu verziju?', 'Ova spremljena verzija bit će obrisana. Stranica se ne mijenja.', 'Obriši', true).then(function(yes){
          if (yes) sb.from('site_versions').delete().eq('id', b.dataset.vx).then(function(rr){ if (rr.error) return C().fail(rr.error); loadVersions(); });
        }); };
      });
      $('vFile').onclick = function(){
        var i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
        i.onchange = function(){
          var f = i.files && i.files[0]; if (!f) return;
          f.text().then(function(txt){
            var snap; try { snap = JSON.parse(txt); } catch(e){ return toast('Ta datoteka nije kopija stranice.', true); }
            if (!snap || snap.format !== 'vinum-academicum-stranica') return toast('Ta datoteka nije kopija ove stranice.', true);
            C().confirmBox('Vratiti stranicu iz datoteke?', 'Kopija iz datoteke je od <b>' + esc(A.dt(snap.vrijeme)) + '</b>. Trenutno stanje se prije toga automatski sprema. Narudžbe se ne diraju.', 'Vrati iz datoteke')
              .then(function(yes){ if (yes) restore(snap); });
          });
        };
        i.click();
      };
    });
  }
  function restore(snap){
    toast('Vraćam verziju…');
    return sb.rpc('restore_site_snapshot', { p:snap }).then(function(r){
      if (r.error) return C().fail(r.error);
      toast('Stranica je vraćena na odabranu verziju.'); loadVersions(); A.reloadProducts();
    });
  }
  function download(snap, when){
    var blob = new Blob([JSON.stringify(snap, null, 1)], { type:'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'vinum-academicum-kopija-' + String(when || new Date().toISOString()).slice(0, 16).replace(/[:T]/g, '-') + '.json';
    document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* ================= POSTAVKE: traka s obaviješću + podaci na potvrdama ================= */
  A.extraSettingsHtml = function(s){
    var a = s.announcement || {};
    return '<div class="box"><div class="box-head"><h2 class="box-t">Traka s obaviješću</h2><span class="save-state" id="barState"></span></div>' +
      '<p class="small">Uska traka na dnu ekrana, na svim stranicama – npr. „Besplatna dostava za narudžbe od 12 boca” ili „Trgovina je zatvorena 25. i 26. 12.”. Posjetitelj je može zatvoriti.</p>' +
      '<label class="check"><input type="checkbox" id="barOn"' + (a.enabled ? ' checked' : '') + '> <b>Prikaži traku</b></label>' +
      '<label class="lbl">Tekst obavijesti<input id="barText" value="' + esc(a.text || '') + '" placeholder="npr. Božićna akcija: −20 % na sva bijela vina!"></label>' +
      '<div class="two"><label class="lbl">Tekst poveznice (neobavezno)<input id="barLinkLabel" value="' + esc(a.link_label || '') + '" placeholder="npr. Pogledaj vina"></label>' +
      '<label class="lbl">Kamo vodi poveznica<input id="barLink" value="' + esc(a.link || '') + '" placeholder="npr. index.html#kolekcija-vina"></label></div>' +
      '<div class="three"><label class="lbl">Boja<select id="barStil"><option value="">crna</option><option value="bordo"' + (a.stil === 'bordo' ? ' selected' : '') + '>bordo</option><option value="svijetla"' + (a.stil === 'svijetla' ? ' selected' : '') + '>svijetla</option></select></label>' +
      '<label class="lbl">Od datuma<input type="date" id="barFrom" value="' + esc(a.start || '') + '"></label><label class="lbl">Do datuma<input type="date" id="barTo" value="' + esc(a.end || '') + '"></label></div></div>' +
      '<div class="box"><h2 class="box-t">Podaci na potvrdama narudžbi</h2><p class="small">Naziv, adresa, OIB, IBAN i stopa PDV-a koji se ispisuju na potvrdi narudžbe.</p><button class="btn ghost big" type="button" data-company>Uredi podatke prodavatelja</button></div>';
  };
  A.wireExtraSettings = function(host, s, saveSetting, autosave, stamp){
    var st = $('barState');
    var save = function(){
      var v = { enabled:$('barOn').checked, text:$('barText').value.trim(), link:$('barLink').value.trim(), link_label:$('barLinkLabel').value.trim(), stil:$('barStil').value, start:$('barFrom').value, end:$('barTo').value };
      if (v.enabled && !v.text){ stamp(st, 'err'); st.textContent = 'Upišite tekst obavijesti'; return; }
      stamp(st, 'busy'); saveSetting('announcement', v).then(function(){ stamp(st, 'ok'); }).catch(function(e){ stamp(st, 'err'); C().fail(e); });
    };
    ['barText', 'barLink', 'barLinkLabel'].forEach(function(id){ $(id).addEventListener('input', function(){ stamp(st, 'busy'); autosave('bar', save); }); });
    ['barOn', 'barStil', 'barFrom', 'barTo'].forEach(function(id){ $(id).addEventListener('change', save); });
    var cb = host.querySelector('[data-company]'); if (cb) cb.onclick = function(){ var x = document.querySelector('#tNarudzbe [data-company]'); if (x) x.click(); };
  };

  /* ================= STATISTIKA (nadzorna ploča) ================= */
  var statDays = 30;
  function bars(list, opts){
    opts = opts || {};
    var max = Math.max.apply(null, list.map(function(x){ return x.v; }).concat([1]));
    if (opts.vertical){
      return '<div class="vbars" role="img" aria-label="' + esc(opts.label || '') + '">' + list.map(function(x){
        var h = Math.round(x.v / max * 100);
        return '<div class="vb" tabindex="0"><span class="vb-bar" style="height:' + Math.max(h, x.v ? 2 : 0) + '%"></span><span class="vb-tip">' + esc(x.k) + '<b>' + esc(opts.fmt ? opts.fmt(x.v) : x.v) + '</b></span>' +
          (x.lab ? '<span class="vb-lab">' + esc(x.lab) + '</span>' : '') + '</div>';
      }).join('') + '</div>';
    }
    return '<div class="hbars">' + list.map(function(x){
      return '<div class="hb"><span class="hb-k">' + esc(x.k) + '</span><span class="hb-track"><span class="hb-bar" style="width:' + Math.max(1, Math.round(x.v / max * 100)) + '%"></span></span><span class="hb-v">' + esc(opts.fmt ? opts.fmt(x.v) : x.v) + '</span></div>';
    }).join('') + '</div>';
  }
  function renderStats(){
    var host = $('statsHost'); if (!host) return;
    var from = new Date(Date.now() - (statDays - 1) * 86400000).toISOString().slice(0, 10);
    sb.from('page_stats').select('*').gte('day', from).then(function(r){
      var rows = r.error ? null : (r.data || []);
      var html = '<h2 style="margin-top:46px">Posjete web-stranici</h2><div class="box"><div class="box-head"><div class="seg seg-sm">' +
        [[7, '7 dana'], [30, '30 dana'], [90, '3 mjeseca'], [365, '12 mjeseci']].map(function(x){ return '<button type="button" data-days="' + x[0] + '"' + (x[0] === statDays ? ' class="is-on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div></div>';
      if (!rows){ html += '<p class="small">Statistika posjeta još nije spremna u bazi. Pokrenite datoteku <b>005_uredjivac.sql</b> u Supabaseu – brojanje počinje od tog trenutka.</p></div>'; }
      else {
        var sum = function(f){ return rows.reduce(function(a, x){ return a + (f ? f(x) : x.visits); }, 0); };
        var visits = sum(), views = sum(function(x){ return x.views; });
        var byDay = {}; rows.forEach(function(x){ byDay[x.day] = (byDay[x.day] || 0) + x.visits; });
        var days = [], monthly = statDays > 90;
        if (monthly){
          var bm = {}; rows.forEach(function(x){ var m = String(x.day).slice(0, 7); bm[m] = (bm[m] || 0) + x.visits; });
          for (var i = 11; i >= 0; i--){ var dt = new Date(); dt.setDate(1); dt.setMonth(dt.getMonth() - i); var key = dt.toISOString().slice(0, 7); days.push({ k:key.slice(5) + '/' + key.slice(0, 4), v:bm[key] || 0, lab:key.slice(5) + '.' }); }
        } else for (var j = statDays - 1; j >= 0; j--){ var dd = new Date(Date.now() - j * 86400000).toISOString().slice(0, 10); days.push({ k:fmtDate(dd), v:byDay[dd] || 0, lab:statDays <= 31 && (j % (statDays > 7 ? 5 : 1) === 0) ? fmtDate(dd).split('. ').slice(0, 2).join('.') + '.' : '' }); }
        var group = function(f, names){ var m = {}; rows.forEach(function(x){ m[x[f]] = (m[x[f]] || 0) + x.visits; }); return Object.keys(m).map(function(k){ return { k:(names && names[k]) || k, v:m[k] }; }).sort(function(a, b){ return b.v - a.v; }); };
        html += '<div class="kpis"><div><b>' + visits + '</b><span>posjeta</span></div><div><b>' + views + '</b><span>otvorenih stranica</span></div><div><b>' + (visits ? (views / visits).toFixed(1).replace('.', ',') : '0') + '</b><span>stranica po posjetu</span></div></div>' +
          '<h3 class="st-h">Posjete po ' + (monthly ? 'mjesecima' : 'danima') + '</h3>' + bars(days, { vertical:true, label:'Posjete po danima' }) +
          '<div class="st-grid"><div><h3 class="st-h">Koje stranice</h3>' + bars(group('path', { index:'Početna', kontakt:'Kontakt', kosarica:'Košarica', gdpr:'Privatnost', ostalo:'Ostalo' })) + '</div>' +
          '<div><h3 class="st-h">Uređaj</h3>' + bars(group('device', { mobitel:'Mobitel', racunalo:'Računalo', tablet:'Tablet' })) + '</div>' +
          '<div><h3 class="st-h">Odakle dolaze</h3>' + bars(group('source', { izravno:'Izravno / upisana adresa', google:'Google', facebook:'Facebook', instagram:'Instagram', 'druge stranice':'Druge stranice' })) + '</div></div>' +
          '<p class="small">Brojimo bez kolačića i bez osobnih podataka – samo zbroj po danu. Jedan posjet = jedno otvaranje stranice u pregledniku (do zatvaranja preglednika).</p></div>';
      }
      // prodaja iz narudžbi
      var orders = A.orders() || [], done = orders.filter(function(o){ return o.status === 'confirmed' || o.status === 'completed'; });
      var bm2 = {}, bc = {}, wines = {}, src = { web:0, rucno:0 };
      done.forEach(function(o){
        var m = String(o.confirmed_at || o.created_at).slice(0, 7); bm2[m] = (bm2[m] || 0) + Number(o.total_amount || 0); bc[m] = (bc[m] || 0) + 1;
        (o.order_items || []).forEach(function(i){ wines[i.product_name] = (wines[i.product_name] || 0) + i.quantity; });
        if ((o.source || 'web') === 'web') src.web++; else src.rucno++;
      });
      var months = []; for (var k = 11; k >= 0; k--){ var d2 = new Date(); d2.setDate(1); d2.setMonth(d2.getMonth() - k); var key2 = d2.toISOString().slice(0, 7); months.push({ k:key2.slice(5) + '/' + key2.slice(0, 4) + ' · ' + (bc[key2] || 0) + ' narudžbi', v:Math.round((bm2[key2] || 0) * 100) / 100, lab:key2.slice(5) + '.' }); }
      var top = Object.keys(wines).map(function(n){ return { k:n, v:wines[n] }; }).sort(function(a, b){ return b.v - a.v; }).slice(0, 8);
      var total = done.reduce(function(a, o){ return a + Number(o.total_amount || 0); }, 0);
      html += '<h2 style="margin-top:46px">Prodaja (potvrđene i izvršene narudžbe)</h2><div class="box">' +
        '<div class="kpis"><div><b>' + done.length + '</b><span>narudžbi</span></div><div><b>' + money(total) + '</b><span>ukupno s PDV-om</span></div><div><b>' + (done.length ? money(total / done.length) : '—') + '</b><span>prosječna narudžba</span></div>' +
        '<div><b>' + src.web + ' / ' + src.rucno + '</b><span>web / ručno upisane</span></div></div>' +
        '<h3 class="st-h">Iznos po mjesecima (zadnjih 12)</h3>' + bars(months, { vertical:true, fmt:money, label:'Iznos po mjesecima' }) +
        '<h3 class="st-h">Najprodavanija vina (broj boca)</h3>' + (top.length ? bars(top, { fmt:function(v){ return v + ' boca'; } }) : '<p class="small">Još nema potvrđenih narudžbi.</p>') + '</div>';
      host.innerHTML = html;
      host.querySelectorAll('[data-days]').forEach(function(b){ b.onclick = function(){ statDays = +b.dataset.days; renderStats(); }; });
    });
  }

  /* ================= IZVOZ NARUDŽBI (Excel) ================= */
  function exportCsv(){
    var all = A.orders() || [], from = $('fFrom') && $('fFrom').value, to = $('fTo') && $('fTo').value, st = $('fStatus') && $('fStatus').value;
    var list = all.filter(function(o){ var d = o.created_at.slice(0, 10); return (!from || d >= from) && (!to || d <= to) && (!st || o.status === st); });
    if (!list.length){ toast('Nema narudžbi za izvoz (provjerite filtre).', true); return; }
    var q = function(v){ v = v == null ? '' : String(v); return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var n = function(v){ return v == null ? '' : Number(v).toFixed(2).replace('.', ','); };
    var head = ['Broj', 'Datum', 'Status', 'Izvor', 'Vrsta kupca', 'Kupac / tvrtka', 'OIB', 'Kontakt osoba', 'E-mail', 'Telefon', 'Adresa', 'Preuzimanje', 'Vina', 'Boca', 'Ukupno s PDV-om (€)', 'Napomena kupca', 'Interna napomena'];
    var lines = [head.join(';')].concat(list.map(function(o){
      return [o.order_number, A.dt(o.created_at), A.ST[o.status] || o.status, A.SRC[o.source || 'web'] || o.source, o.customer_type === 'company' ? 'Pravna' : 'Fizička', A.name(o), o.oib, A.contact(o),
        o.email, o.phone, o.customer_type === 'company' ? [o.street_address, o.postal_code, o.city].filter(Boolean).join(', ') : '', o.pickup_method === 'delivery' ? 'Dostava / po dogovoru' : 'Osobno (FTRR)',
        (o.order_items || []).map(function(i){ return i.product_name + ' × ' + i.quantity; }).join(', '), (o.order_items || []).reduce(function(a, i){ return a + i.quantity; }, 0),
        n(o.total_amount), o.customer_note, o.admin_note].map(q).join(';');
    }));
    var blob = new Blob(['﻿' + lines.join('\r\n')], { type:'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'narudzbe-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast('Preuzeto ' + list.length + ' narudžbi. Datoteku otvorite u Excelu.');
  }
  function injectExport(){
    var nar = $('tNarudzbe'); if (!nar || nar.querySelector('[data-export]')) return;
    var row = nar.querySelector('[data-company]'); if (!row) return;
    row.insertAdjacentHTML('beforebegin', '<button class="btn ghost big" type="button" data-export>Preuzmi narudžbe za Excel</button>');
    nar.querySelector('[data-export]').onclick = exportCsv;
  }

  /* ================= POMOĆ ================= */
  function renderHelp(){
    var q = function(t, body){ return '<details class="grp help"><summary><span>' + t + '</span></summary><div class="grp-body">' + body + '</div></details>'; };
    $('pomocHost').innerHTML =
      '<div class="box"><p class="small" style="font-size:17px;margin:0"><b>Sve se sprema samo.</b> Nema gumba „Spremi” – kad prestanete pisati, gore desno piše <b>✓ Sve je spremljeno</b>. Ako ikad nešto pođe po zlu, u „Verzije i kopije” stranicu vraćate jednim klikom.</p></div>' +
      q('Kako promijeniti tekst na stranici?', '<ol><li>Kliknite <b>Uredi stranicu</b> u izborniku lijevo.</li><li>Gore odaberite stranicu (Početna, Kontakt…).</li><li>Kliknite na tekst na stranici i pišite – kao u Wordu.</li><li>Pričekajte da piše „✓ Sve je spremljeno”. Gotovo.</li></ol>') +
      q('Kako promijeniti sliku?', '<ol><li>U „Uredi stranicu” kliknite na sliku.</li><li>Lijevo kliknite <b>Promijeni sliku</b> i odaberite fotografiju s računala.</li><li>Slika se sama smanji i spremi.</li></ol><p>Pozadinsku sliku dijela stranice mijenjate tako da kliknete prazno mjesto u tom dijelu, pa lijevo <b>Promijeni pozadinsku sliku</b>.</p>') +
      q('Kako dodati novi dio (tekst, sliku, galeriju, video)?', '<ol><li>U „Uredi stranicu” kliknite dio stranice ispod kojeg želite novi element.</li><li>Lijevo kliknite <b>+ Dodaj</b> i odaberite vrstu.</li><li>Kliknite na tekst u novom elementu i pišite. Sliku birate lijevo.</li></ol>') +
      q('Kako premjestiti, sakriti ili obrisati dio stranice?', '<p>U „Uredi stranicu”, lijevo u <b>Dijelovi stranice</b>: povucite dio za ručicu ⠿ ili koristite strelice ↑ ↓. Prekidač ga skriva (ništa se ne briše). Kantom 🗑 brišete elemente koje ste sami dodali.</p><p>Isto možete i na samoj stranici – kad mišem prijeđete preko dijela, gore lijevo pojave se gumbi.</p>') +
      q('Vino nije na stanju – što napraviti?', '<p>U izborniku <b>Vina</b> kod tog vina isključite <b>Na stanju</b>. Vino ostaje na stranici s oznakom „Trenutno nije na stanju” i ne može se naručiti. Kad stigne nova berba, prekidač uključite.</p>') +
      q('Kako napraviti skočni prozor za akciju?', '<ol><li>Izbornik <b>Skočni prozori</b> → <b>+ Novi skočni prozor</b> → <b>Akcija / popust</b>.</li><li>Upišite veliki naslov (npr. −20 %), tekst i po želji dodajte sliku.</li><li>Kliknite <b>Pregled</b> da vidite kako izgleda.</li><li>Označite <b>Uključeno</b>. Po želji upišite od kojeg do kojeg datuma vrijedi.</li></ol>') +
      q('Nova narudžba telefonom', '<p>Izbornik <b>Nadzorna ploča</b> ili <b>Narudžbe</b> → <b>+ Upiši narudžbu (telefon / uživo)</b>.</p>') +
      q('Pogriješio/la sam – kako vratiti?', '<p>Za jedan tekst: kliknite ga u „Uredi stranicu” pa lijevo <b>Vrati izvorno</b>. Za cijelu stranicu: <b>Verzije i kopije</b> → odaberite verziju od jučer ili prije → <b>Vrati ovu verziju</b>. Narudžbe se nikad ne diraju.</p>') +
      q('Mogu li nešto pokvariti?', '<p>Ne trajno. Svaka promjena teksta ima povijest, panel jednom dnevno sam sprema kopiju cijele stranice, a narudžbe su odvojene od uređivanja stranice.</p>');
  }

  /* ================= pokretanje ================= */
  document.addEventListener('va:tab', function(e){
    if (e.detail === 'popups') loadPopups();
    if (e.detail === 'verzije') loadVersions();
    if (e.detail === 'pomoc') renderHelp();
    if (e.detail === 'pregled') renderStats();
    if (e.detail === 'narudzbe') injectExport();
  });
  document.addEventListener('va:admin-enter', function(){ setTimeout(injectExport, 300); });
  document.addEventListener('va:orders', function(){ if ($('tPregled') && !$('tPregled').hidden) renderStats(); injectExport(); });
})();
