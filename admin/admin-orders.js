/* Vinum Academicum – dodatne radnje s narudžbama: brzo otvaranje po broju, ručni unos (telefon/uživo),
   promjena broja, brisanje i ispis potvrde narudžbe s PDV-om. Sve promjene idu preko Edge Function
   `admin-order-action` (provjera administratora na serveru). */
(function(){
  var A = window.VA_ADMIN; if (!A) return;
  var sb = A.sb, esc = A.esc, toast = A.toast;
  var $ = function(id){ return document.getElementById(id); };
  var DEF_COMPANY = { naziv:'Vinum Academicum d.o.o.', adresa:'Vukovarska ul. 17, 34000 Požega', oib:'68603972982', telefon:'+385 99 271 0088',
                      email:'imalcic@ftrr.hr', iban:'', napomena:'Ovaj dokument nije račun. Račun se izdaje pri preuzimanju i plaćanju vina.' };

  function money(n){ return n == null || isNaN(n) ? '—' : Number(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' €'; }
  function num(v){ v = String(v == null ? '' : v).trim().replace(/\s/g, '').replace('€', '').replace(',', '.'); if (v === '') return null; var n = Number(v); return isNaN(n) || n < 0 ? NaN : Math.round(n * 100) / 100; }
  function fmt(n){ return n == null ? '' : Number(n).toFixed(2).replace('.', ','); }
  function dOnly(iso){ return iso ? new Date(iso).toLocaleDateString('hr-HR', { day:'numeric', month:'numeric', year:'numeric' }) : '—'; }
  function oibOk(o){ if (!/^\d{11}$/.test(o)) return false; var a = 10; for (var i = 0; i < 10; i++){ a = (a + +o[i]) % 10; if (a === 0) a = 10; a = (a * 2) % 11; } var k = 11 - a; if (k === 10) k = 0; return k === +o[10]; }

  function settings(){
    return sb.from('site_settings').select('key,value').then(function(r){
      var m = {}; (r.data || []).forEach(function(x){ m[x.key] = x.value; });
      var c = Object.assign({}, DEF_COMPANY, (m.doc_company && typeof m.doc_company === 'object') ? m.doc_company : {});
      var vat = Number(m.vat_rate); if (!(vat >= 0 && vat < 100)) vat = 25;
      return { company:c, vat:vat };
    });
  }

  /* ================= brzo otvaranje po broju ================= */
  function findOrders(q){
    q = q.trim().toLowerCase(); if (!q) return [];
    var list = A.orders();
    var exact = list.filter(function(o){ return String(o.order_number).toLowerCase() === q; });
    if (exact.length) return exact;
    if (/^\d+$/.test(q)){
      var n = parseInt(q, 10);
      var byNum = list.filter(function(o){ var m = /(\d+)\D*$/.exec(o.order_number); return m && parseInt(m[1], 10) === n; });
      if (byNum.length) return byNum;
    }
    return list.filter(function(o){ return String(o.order_number).toLowerCase().indexOf(q) > -1; });
  }
  function quickBox(id){
    return '<form class="qfind" data-qf><label for="' + id + '">Brzo otvaranje narudžbe po broju</label><div class="qfind-row">' +
      '<input id="' + id + '" inputmode="text" autocomplete="off" placeholder="npr. 12 ili VA-2026-00012"><button class="btn big" type="submit">Otvori</button>' +
      '<button class="btn ghost big" type="button" data-new>+ Upiši narudžbu (telefon / uživo)</button></div></form>';
  }
  function injectTop(){
    [['tPregled', 'qf1'], ['tNarudzbe', 'qf2']].forEach(function(x){
      var sec = $(x[0]); if (!sec || sec.querySelector('[data-qf]')) return;
      var h1 = sec.querySelector('h1'); h1.insertAdjacentHTML('afterend', quickBox(x[1]));
    });
    var nar = $('tNarudzbe');
    if (nar && !nar.querySelector('[data-company]')){
      nar.querySelector('#list').insertAdjacentHTML('afterend', '<div class="row-end" style="margin-top:28px"><button class="btn ghost big" type="button" data-company>Podaci prodavatelja na potvrdama</button></div>');
    }
    document.querySelectorAll('[data-qf]').forEach(function(f){
      if (f.dataset.wired) return; f.dataset.wired = 1;
      f.addEventListener('submit', function(e){
        e.preventDefault();
        var q = f.querySelector('input').value, hits = findOrders(q);
        if (!q.trim()){ toast('Upišite broj narudžbe.', true); return; }
        if (hits.length === 1){ A.openOrder(hits[0].id); return; }
        if (!hits.length){ toast('Narudžba s brojem „' + q.trim() + '” nije pronađena.', true); return; }
        A.goTab('narudzbe'); $('fSearch').value = q.trim(); $('fSearch').dispatchEvent(new Event('input'));
        toast('Pronađeno ' + hits.length + ' narudžbi – odaberite jednu s popisa.');
      });
      f.querySelector('[data-new]').onclick = function(){ manualForm(); };
    });
    var cb = document.querySelector('[data-company]'); if (cb) cb.onclick = companyForm;
  }
  document.addEventListener('va:admin-enter', function(){ setTimeout(injectTop, 0); });
  if ($('vApp') && !$('vApp').hidden) injectTop();

  /* ================= ručni unos narudžbe ================= */
  function manualForm(){
    var prods = A.products().slice().sort(function(a, b){ return (b.active - a.active) || (a.sort_order - b.sort_order); });
    var opts = '<option value="">— odaberite vino —</option>' + prods.map(function(p){ return '<option value="' + esc(p.id) + '">' + esc(p.name) + (p.active ? '' : ' (sakriveno)') + '</option>'; }).join('') + '<option value="__other">Nešto drugo (upišite naziv)…</option>';
    var rows = [{ product_id:'', product_name:'', quantity:6, unit_price:null }];
    var type = 'individual', src = 'telefon', status = 'pending';
    A.openModal('<h3>Upiši narudžbu</h3><p class="sub">Za narudžbe primljene telefonom, uživo ili e-mailom. Polja sa zvjezdicom (*) su obvezna.</p>' +
      '<div class="fgap mf">' +
      '<div><div class="lbl-t">1. Kako je narudžba stigla?</div><div class="seg" data-seg="src">' +
        [['telefon', 'Telefonom'], ['uzivo', 'Uživo'], ['email', 'E-mailom'], ['ostalo', 'Drugo']].map(function(x){ return '<button type="button" data-v="' + x[0] + '"' + (x[0] === src ? ' class="is-on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div></div>' +
      '<div><div class="lbl-t">2. Kupac</div><div class="seg" data-seg="type"><button type="button" data-v="individual" class="is-on">Fizička osoba</button><button type="button" data-v="company">Tvrtka (pravna osoba)</button></div>' +
        '<div data-only="company" hidden><label class="lbl">Naziv tvrtke*<input data-m="company_name"></label><div class="two"><label class="lbl">OIB*<input data-m="oib" inputmode="numeric" maxlength="11"></label><label class="lbl">Ulica i kućni broj*<input data-m="street_address"></label></div>' +
        '<div class="two"><label class="lbl">Poštanski broj*<input data-m="postal_code" inputmode="numeric" maxlength="5"></label><label class="lbl">Grad*<input data-m="city"></label></div></div>' +
        '<div class="two"><label class="lbl"><span data-lab="fn">Ime*</span><input data-m="first_name"></label><label class="lbl"><span data-lab="ln">Prezime*</span><input data-m="last_name"></label></div>' +
        '<div class="two"><label class="lbl">Telefon<input data-m="phone" inputmode="tel" placeholder="npr. 099 123 4567"></label><label class="lbl">E-mail<input data-m="email" inputmode="email" placeholder="ako ga kupac ima"></label></div>' +
        '<p class="small">Upišite barem telefon ili e-mail.</p></div>' +
      '<div><div class="lbl-t">3. Vina</div><table class="mi"><tbody id="miBody"></tbody></table>' +
        '<div class="row-start"><button type="button" class="btn ghost big" id="miAdd">+ Dodaj još jedno vino</button><div class="mi-total">Ukupno: <b id="miTotal">—</b></div></div>' +
        '<p class="small">Cijena se upiše sama iz popisa vina; možete je promijeniti (npr. popust). Prazna cijena = „prema ponudi”.</p></div>' +
      '<div><div class="lbl-t">4. Preuzimanje i napomene</div><label class="lbl">Način preuzimanja<select data-m="pickup_method"><option value="ftrr">' + esc(A.PICK.ftrr) + '</option><option value="delivery">' + esc(A.PICK.delivery) + '</option></select></label>' +
        '<label class="lbl">Napomena kupca (vidi je i kupac na potvrdi)<textarea data-m="customer_note" rows="2"></textarea></label>' +
        '<label class="lbl">Interna napomena (samo za vinariju)<textarea data-m="admin_note" rows="2"></textarea></label></div>' +
      '<div><div class="lbl-t">5. Stanje narudžbe</div><div class="seg" data-seg="status"><button type="button" data-v="pending" class="is-on">Nova – još treba dogovoriti</button><button type="button" data-v="confirmed">Već dogovorena – potvrđena</button></div>' +
        '<label class="check" id="mfMailWrap" hidden><input type="checkbox" data-m="send_email"> Pošalji kupcu e-mail s potvrdom narudžbe</label></div>' +
      '<div><div class="lbl-t">6. Broj narudžbe</div><label class="lbl">Ostavite prazno za automatski broj (npr. VA-2026-00015)<input data-m="order_number" maxlength="40"></label></div>' +
      '<div class="msg" id="mfErr" role="alert"></div></div>' +
      '<div class="modal-actions"><button class="btn ghost big" data-mclose>Odustani</button><button class="btn big" id="mfSave">Spremi narudžbu</button></div>');
    var box = $('mBody');
    var val = function(n){ var el = box.querySelector('[data-m="' + n + '"]'); return !el ? '' : el.type === 'checkbox' ? el.checked : el.value.trim(); };
    function draw(){
      $('miBody').innerHTML = rows.map(function(r, i){
        return '<tr data-i="' + i + '"><td class="mi-wine"><select data-f="product_id" aria-label="Vino">' + opts.replace('value="' + esc(r.product_id) + '"', 'value="' + esc(r.product_id) + '" selected') + '</select>' +
          (r.product_id === '__other' ? '<input data-f="product_name" placeholder="Naziv (npr. Poklon kutija)" value="' + esc(r.product_name) + '">' : '') + '</td>' +
          '<td class="mi-qty"><label class="sr">Boca</label><div class="qty"><button type="button" data-d="-1" aria-label="Manje">−</button><input data-f="quantity" inputmode="numeric" value="' + r.quantity + '" aria-label="Broj boca"><button type="button" data-d="1" aria-label="Više">+</button></div><small>boca' + (r.quantity >= 6 ? ' = ' + Math.floor(r.quantity / 6) + ' kart.' + (r.quantity % 6 ? ' + ' + (r.quantity % 6) : '') : '') + '</small></td>' +
          '<td class="mi-price"><input data-f="unit_price" inputmode="decimal" value="' + fmt(r.unit_price) + '" placeholder="€ / boca" aria-label="Cijena po boci"></td>' +
          '<td><button type="button" class="rm" data-rm aria-label="Ukloni">×</button></td></tr>';
      }).join('');
      total();
    }
    function total(){
      var t = 0, ok = rows.length > 0;
      rows.forEach(function(r){ if (r.unit_price == null || isNaN(r.unit_price)) ok = false; else t += r.quantity * r.unit_price; });
      $('miTotal').textContent = ok ? money(t) + ' s PDV-om' : 'cijena prema ponudi';
    }
    $('miBody').addEventListener('change', function(e){
      var tr = e.target.closest('tr'), r = rows[+tr.dataset.i];
      if (e.target.dataset.f === 'product_id'){
        r.product_id = e.target.value;
        var p = A.products().filter(function(x){ return x.id === r.product_id; })[0];
        r.unit_price = p && p.price != null ? Number(p.price) : null; r.product_name = '';
        draw();
      }
    });
    $('miBody').addEventListener('input', function(e){
      var tr = e.target.closest('tr'); if (!tr) return; var r = rows[+tr.dataset.i], f = e.target.dataset.f;
      if (f === 'quantity'){ r.quantity = Math.max(0, Math.floor(Number(e.target.value)) || 0); }
      if (f === 'unit_price'){ r.unit_price = num(e.target.value); }
      if (f === 'product_name') r.product_name = e.target.value;
      total();
    });
    $('miBody').addEventListener('click', function(e){
      var tr = e.target.closest('tr'); if (!tr) return; var r = rows[+tr.dataset.i];
      if (e.target.closest('[data-rm]')){ rows.splice(+tr.dataset.i, 1); if (!rows.length) rows.push({ product_id:'', product_name:'', quantity:6, unit_price:null }); draw(); }
      var d = e.target.closest('[data-d]'); if (d){ r.quantity = Math.max(1, Math.min(1200, r.quantity + +d.dataset.d)); draw(); }
    });
    $('miAdd').onclick = function(){ rows.push({ product_id:'', product_name:'', quantity:6, unit_price:null }); draw(); };
    box.querySelectorAll('[data-seg]').forEach(function(seg){
      seg.addEventListener('click', function(e){
        var b = e.target.closest('button[data-v]'); if (!b) return;
        seg.querySelectorAll('button').forEach(function(x){ x.classList.toggle('is-on', x === b); });
        if (seg.dataset.seg === 'src') src = b.dataset.v;
        if (seg.dataset.seg === 'status') status = b.dataset.v;
        if (seg.dataset.seg === 'type'){
          type = b.dataset.v;
          box.querySelector('[data-only="company"]').hidden = type !== 'company';
          box.querySelector('[data-lab="fn"]').textContent = type === 'company' ? 'Ime kontakt osobe*' : 'Ime*';
          box.querySelector('[data-lab="ln"]').textContent = type === 'company' ? 'Prezime kontakt osobe*' : 'Prezime*';
        }
        mailToggle();
      });
    });
    function mailToggle(){ $('mfMailWrap').hidden = !(status === 'confirmed' && /@/.test(val('email'))); }
    box.querySelector('[data-m="email"]').addEventListener('input', mailToggle);
    draw();

    $('mfSave').onclick = function(){
      var err = $('mfErr'); err.textContent = '';
      var fail = function(m, sel){ err.textContent = m; var el = sel && box.querySelector(sel); if (el) el.focus(); };
      if (!val('first_name') || !val('last_name')) return fail(type === 'company' ? 'Upišite ime i prezime kontakt osobe.' : 'Upišite ime i prezime kupca.', '[data-m="first_name"]');
      if (!val('phone') && !val('email')) return fail('Upišite barem telefon ili e-mail kupca.', '[data-m="phone"]');
      if (type === 'company'){
        if (!val('company_name') || !val('street_address') || !val('city')) return fail('Upišite naziv, adresu i grad tvrtke.', '[data-m="company_name"]');
        if (!oibOk(val('oib'))) return fail('OIB nije ispravan (11 znamenki).', '[data-m="oib"]');
        if (!/^\d{5}$/.test(val('postal_code'))) return fail('Poštanski broj mora imati 5 znamenki.', '[data-m="postal_code"]');
      }
      var items = [];
      for (var i = 0; i < rows.length; i++){
        var r = rows[i];
        if (!r.product_id) return fail('Odaberite vino u ' + (i + 1) + '. retku (ili ga uklonite gumbom ×).');
        if (r.product_id === '__other' && !r.product_name.trim()) return fail('Upišite naziv u ' + (i + 1) + '. retku.');
        if (!(r.quantity >= 1 && r.quantity <= 1200)) return fail('Količina u ' + (i + 1) + '. retku mora biti između 1 i 1200 boca.');
        if (r.unit_price !== null && isNaN(r.unit_price)) return fail('Cijena u ' + (i + 1) + '. retku nije ispravna. Upišite npr. 6,80.');
        var it = { quantity:r.quantity, unit_price:r.unit_price == null ? '' : r.unit_price };
        if (r.product_id === '__other') it.product_name = r.product_name.trim(); else it.product_id = r.product_id;
        items.push(it);
      }
      var body = { action:'create_manual', source:src, status:status, customer_type:type, items:items,
        email:val('email'), phone:val('phone'), pickup_method:val('pickup_method'), customer_note:val('customer_note'), admin_note:val('admin_note'),
        order_number:val('order_number'), send_email:!$('mfMailWrap').hidden && val('send_email') === true };
      if (type === 'company'){ body.company_name = val('company_name'); body.oib = val('oib'); body.street_address = val('street_address'); body.postal_code = val('postal_code'); body.city = val('city'); body.contact_first_name = val('first_name'); body.contact_last_name = val('last_name'); }
      else { body.first_name = val('first_name'); body.last_name = val('last_name'); }
      var b = this; b.disabled = true; b.textContent = 'Spremam…';
      A.callAdmin(body).then(function(r){
        b.disabled = false; b.textContent = 'Spremi narudžbu';
        if (!r.ok){ err.textContent = r.error || 'Spremanje nije uspjelo.'; return; }
        A.closeModal();
        toast('Narudžba ' + r.order_number + ' je upisana.' + (r.email ? (r.email.ok ? ' Kupcu je poslan e-mail.' : ' E-mail kupcu NIJE poslan.') : ''), r.email && !r.email.ok);
        A.reloadOrders().then(function(){ A.goTab('narudzbe'); A.openOrder(r.order_id); });
      });
    };
  }

  /* ================= radnje u detaljima narudžbe ================= */
  document.addEventListener('click', function(e){
    var b = e.target.closest('#dBody [data-x]'); if (!b) return;
    var o = A.current(); if (!o) return;
    if (b.dataset.x === 'print') return printDoc(o);
    if (b.dataset.x === 'number') return numberForm(o);
    if (b.dataset.x === 'delete') return deleteForm(o);
  });

  function numberForm(o){
    A.openModal('<h3>Promijeni broj narudžbe</h3><p class="sub">Sadašnji broj: <b>' + esc(o.order_number) + '</b>. Novi broj mora biti jedinstven (npr. broj iz vašeg knjigovodstva). Promjena se bilježi u povijesti narudžbe.</p>' +
      '<div class="fgap"><label class="lbl">Novi broj narudžbe<input id="nNum" maxlength="40" value="' + esc(o.order_number) + '"></label><div class="msg" id="nErr" role="alert"></div></div>' +
      '<div class="modal-actions"><button class="btn ghost big" data-mclose>Odustani</button><button class="btn big" id="nSave">Spremi novi broj</button></div>');
    $('nNum').focus(); $('nNum').select();
    $('nSave').onclick = function(){
      var v = $('nNum').value.trim(), b = this;
      if (!v){ $('nErr').textContent = 'Upišite broj.'; return; }
      if (v === o.order_number){ A.closeModal(); return; }
      b.disabled = true;
      A.callAdmin({ action:'set_number', order_id:o.id, order_number:v }).then(function(r){
        b.disabled = false;
        if (!r.ok){ $('nErr').textContent = r.error || 'Promjena nije uspjela.'; return; }
        A.closeModal(); toast('Broj narudžbe je promijenjen u ' + r.order_number + '.');
        A.reloadOrders().then(function(){ A.openOrder(o.id); });
      });
    };
  }

  function deleteForm(o){
    A.openModal('<h3>Obriši narudžbu ' + esc(o.order_number) + '?</h3>' +
      '<p class="sub"><b>Brisanje je trajno i ne može se poništiti.</b> Briše se narudžba s podacima kupca, vinima, poviješću i zapisima o e-mailovima. U zapisniku ostaje samo broj narudžbe, tko ju je i kada obrisao te razlog.</p>' +
      '<p class="sub">Ako narudžba samo nije realizirana, umjesto brisanja radije je <b>odbijte</b> – tako ostaje zapis.</p>' +
      '<div class="fgap"><label class="lbl">Razlog brisanja (neobavezno)<input id="dReason" maxlength="500" placeholder="npr. probna narudžba, zahtjev kupca za brisanje podataka"></label>' +
      '<label class="check"><input type="checkbox" id="dSure"> Razumijem da se brisanje ne može poništiti.</label><div class="msg" id="dErr" role="alert"></div></div>' +
      '<div class="modal-actions"><button class="btn ghost big" data-mclose>Odustani</button><button class="btn danger big" id="dGo" disabled>Trajno obriši</button></div>');
    $('dSure').onchange = function(){ $('dGo').disabled = !this.checked; };
    $('dGo').onclick = function(){
      var b = this; b.disabled = true; b.textContent = 'Brišem…';
      A.callAdmin({ action:'delete', order_id:o.id, reason:$('dReason').value.trim() }).then(function(r){
        if (!r.ok){ b.disabled = false; b.textContent = 'Trajno obriši'; $('dErr').textContent = r.error || 'Brisanje nije uspjelo.'; return; }
        A.closeModal(); A.closeDrawer(); toast('Narudžba ' + o.order_number + ' je obrisana.');
        A.reloadOrders();
      });
    };
  }

  /* ================= podaci prodavatelja na potvrdi ================= */
  function companyForm(){
    settings().then(function(s){
      var c = s.company, f = function(k, label, area){ return '<label class="lbl">' + label + (area ? '<textarea data-c="' + k + '" rows="3">' + esc(c[k] || '') + '</textarea>' : '<input data-c="' + k + '" value="' + esc(c[k] || '') + '">') + '</label>'; };
      A.openModal('<h3>Podaci prodavatelja na potvrdama</h3><p class="sub">Ovi podaci ispisuju se na vrhu potvrde narudžbe.</p><div class="fgap">' +
        f('naziv', 'Naziv tvrtke') + f('adresa', 'Adresa') + '<div class="two">' + f('oib', 'OIB') + '<label class="lbl">Stopa PDV-a (%)<input id="cVat" inputmode="decimal" value="' + String(s.vat).replace('.', ',') + '"></label></div>' +
        '<div class="two">' + f('telefon', 'Telefon') + f('email', 'E-mail') + '</div>' + f('iban', 'IBAN za uplatu (neobavezno)') + f('napomena', 'Napomena na dnu potvrde', true) +
        '<div class="msg" id="cErr"></div></div><div class="modal-actions"><button class="btn ghost big" data-mclose>Odustani</button><button class="btn big" id="cSave">Spremi</button></div>');
      $('cSave').onclick = function(){
        var v = {}; $('mBody').querySelectorAll('[data-c]').forEach(function(el){ v[el.dataset.c] = el.value.trim(); });
        var vat = num($('cVat').value); if (vat === null || isNaN(vat) || vat >= 100){ $('cErr').textContent = 'Stopa PDV-a nije ispravna (npr. 25).'; return; }
        var b = this; b.disabled = true;
        Promise.all([sb.from('site_settings').upsert({ key:'doc_company', value:v }, { onConflict:'key' }), sb.from('site_settings').upsert({ key:'vat_rate', value:vat }, { onConflict:'key' })])
          .then(function(r){ if (r[0].error || r[1].error) throw (r[0].error || r[1].error); A.closeModal(); toast('Spremljeno.'); })
          .catch(function(e){ b.disabled = false; $('cErr').textContent = 'Spremanje nije uspjelo: ' + (e.message || e); });
      };
    });
  }

  /* ================= ispis potvrde s PDV-om ================= */
  function vatLines(items, rate){
    var k = 1 + rate / 100, gross = 0, base = 0, priced = items.length > 0;
    var lines = items.map(function(i){
      if (i.unit_price == null){ priced = false; return { name:i.product_name, qty:i.quantity, unit:null, base:null, vat:null, gross:null }; }
      var g = Math.round(i.quantity * Number(i.unit_price) * 100) / 100, b = Math.round(g / k * 100) / 100;
      gross += g; base += b;
      return { name:i.product_name, qty:i.quantity, unit:Number(i.unit_price), base:b, vat:Math.round((g - b) * 100) / 100, gross:g };
    });
    gross = Math.round(gross * 100) / 100; base = Math.round(base * 100) / 100;
    return { lines:lines, priced:priced, gross:gross, base:base, vat:Math.round((gross - base) * 100) / 100 };
  }
  A.vatLines = vatLines;
  function docHtml(o, s){
    var c = s.company, rej = o.status === 'rejected', t = vatLines(o.order_items || [], s.vat);
    var buyer = o.customer_type === 'company'
      ? '<b>' + esc(o.company_name) + '</b><br>' + esc(o.street_address) + ', ' + esc(o.postal_code) + ' ' + esc(o.city) + '<br>OIB: ' + esc(o.oib) + '<br>Kontakt osoba: ' + esc(A.contact(o))
      : '<b>' + esc(A.name(o)) + '</b>';
    buyer += (o.phone ? '<br>Tel.: ' + esc(o.phone) : '') + (o.email ? '<br>E-mail: ' + esc(o.email) : '');
    var bottles = (o.order_items || []).reduce(function(a, i){ return a + i.quantity; }, 0);
    var title = rej ? 'Obavijest o odbijenoj narudžbi' : 'Potvrda narudžbe';
    return '<!DOCTYPE html><html lang="hr"><head><meta charset="utf-8"><title>' + esc(title + ' ' + o.order_number) + '</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">' +
      '<style>@page{size:A4;margin:16mm 15mm}*{box-sizing:border-box}body{font-family:"DM Sans",Arial,sans-serif;color:#1a1a1a;font-size:11pt;line-height:1.45;margin:0}' +
      '.bar{position:sticky;top:0;background:#000;color:#fff;padding:14px 20px;display:flex;gap:14px;align-items:center;justify-content:space-between;font-size:15px}.bar button{font:600 16px "DM Sans",Arial;padding:12px 22px;background:#fff;color:#000;border:0;cursor:pointer}' +
      '.doc{max-width:190mm;margin:0 auto;padding:24px 0}.head{display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #000;padding-bottom:14px}.head h1{font-size:20pt;margin:0 0 4px;font-weight:600;letter-spacing:.5px;text-transform:uppercase}' +
      '.seller{font-size:9.5pt;text-align:right;line-height:1.5}.meta{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:18px 0}.box{border:1px solid #cfcfcf;padding:12px 14px}.box h3{font-size:8.5pt;text-transform:uppercase;letter-spacing:1px;color:#666;margin:0 0 6px;font-weight:600}' +
      'table{width:100%;border-collapse:collapse;margin-top:6px}th{font-size:8.5pt;text-transform:uppercase;letter-spacing:.5px;color:#555;text-align:right;border-bottom:1.5px solid #000;padding:6px 4px;font-weight:600}th:first-child,td:first-child{text-align:left}td{padding:7px 4px;border-bottom:1px solid #e2e2e2;text-align:right;font-size:10pt}' +
      '.sum{margin-left:auto;width:62%;margin-top:12px}.sum td{border:0;padding:4px}.sum tr.tot td{border-top:2px solid #000;font-size:13pt;font-weight:700;padding-top:8px}.rej{border:2px solid #9b2a20;color:#9b2a20;padding:10px 14px;font-weight:600;margin:14px 0}' +
      '.note{margin-top:18px;font-size:9.5pt;color:#444}.msg{margin-top:14px;background:#f4f4f4;padding:10px 14px;white-space:pre-wrap}.sign{display:flex;justify-content:space-between;margin-top:42px;font-size:9.5pt}.sign div{width:42%;border-top:1px solid #000;padding-top:6px;text-align:center}' +
      '@media print{.bar{display:none}.doc{padding:0}}</style></head><body>' +
      '<div class="bar"><span>Pregled za ispis – ' + esc(o.order_number) + '</span><button onclick="window.print()">Ispiši / spremi kao PDF</button></div><div class="doc">' +
      '<div class="head"><div><h1>' + esc(title) + '</h1><div>Broj: <b>' + esc(o.order_number) + '</b></div></div>' +
        '<div class="seller"><b>' + esc(c.naziv) + '</b><br>' + esc(c.adresa) + (c.oib ? '<br>OIB: ' + esc(c.oib) : '') + (c.telefon ? '<br>Tel.: ' + esc(c.telefon) : '') + (c.email ? '<br>' + esc(c.email) : '') + (c.iban ? '<br>IBAN: ' + esc(c.iban) : '') + '</div></div>' +
      '<div class="meta"><div class="box"><h3>Kupac</h3>' + buyer + '</div><div class="box"><h3>Podaci o narudžbi</h3>' +
        'Datum narudžbe: ' + dOnly(o.created_at) + '<br>' + (rej ? 'Datum odbijanja: ' + dOnly(o.rejected_at) : 'Datum potvrde: ' + dOnly(o.confirmed_at)) + (o.fulfilled_at ? '<br>Izvršeno: ' + dOnly(o.fulfilled_at) : '') +
        '<br>Preuzimanje: ' + esc(o.pickup_method === 'delivery' ? 'dostava / po dogovoru' : 'osobno – FTRR, Požega') + '<br>Datum ispisa: ' + dOnly(new Date().toISOString()) + '</div></div>' +
      (rej ? '<div class="rej">Narudžba nije prihvaćena i neće biti realizirana. Iznosi ispod služe samo kao evidencija zatraženih vina.</div>' : '') +
      '<table><thead><tr><th>Vino</th><th>Količina</th><th>Cijena / boca<br>s PDV-om</th><th>Osnovica</th><th>PDV ' + String(s.vat).replace('.', ',') + ' %</th><th>Iznos<br>s PDV-om</th></tr></thead><tbody>' +
        t.lines.map(function(l){ return '<tr><td>' + esc(l.name) + '</td><td>' + l.qty + ' boca</td><td>' + (l.unit == null ? 'prema ponudi' : money(l.unit)) + '</td><td>' + (l.base == null ? '—' : money(l.base)) + '</td><td>' + (l.vat == null ? '—' : money(l.vat)) + '</td><td>' + (l.gross == null ? '—' : money(l.gross)) + '</td></tr>'; }).join('') +
      '</tbody></table>' +
      (t.priced ? '<table class="sum"><tr><td>Ukupno boca</td><td>' + bottles + '</td></tr><tr><td>Osnovica (bez PDV-a)</td><td>' + money(t.base) + '</td></tr><tr><td>PDV ' + String(s.vat).replace('.', ',') + ' %</td><td>' + money(t.vat) + '</td></tr><tr class="tot"><td>' + (rej ? 'Iznos (nije realizirano)' : 'Ukupno za platiti') + '</td><td>' + money(t.gross) + '</td></tr></table>'
                : '<p class="note">Ukupno boca: ' + bottles + '. Za dio vina cijena je prema ponudi, pa ukupni iznos nije prikazan.</p>') +
      (!rej && o.final_message ? '<div class="msg"><b>Poruka vinarije:</b> ' + esc(o.final_message) + '</div>' : '') +
      (rej && o.rejection_reason ? '<div class="msg"><b>Razlog:</b> ' + esc(o.rejection_reason) + '</div>' : '') +
      (o.customer_note ? '<div class="msg"><b>Napomena kupca:</b> ' + esc(o.customer_note) + '</div>' : '') +
      '<p class="note">' + esc(c.napomena || '') + '</p>' +
      (rej ? '' : '<div class="sign"><div>Za prodavatelja</div><div>Kupac</div></div>') +
      '</div></body></html>';
  }
  A.docHtml = docHtml;
  function printDoc(o){
    var w = window.open('', '_blank');
    if (!w){ toast('Preglednik je blokirao novi prozor. Dopustite skočne prozore za ovu stranicu.', true); return; }
    w.document.write('<p style="font:16px Arial;padding:20px">Pripremam potvrdu…</p>');
    settings().then(function(s){
      w.document.open(); w.document.write(docHtml(o, s)); w.document.close();
      setTimeout(function(){ try { w.focus(); w.print(); } catch(e){} }, 600);
    }).catch(function(e){ w.close(); toast('Ispis nije uspio: ' + (e.message || e), true); });
  }
})();
