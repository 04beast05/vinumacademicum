/* Vinum Academicum – sadržaj stranice iz administracije.
   Svaki tekst, slika, video i dio stranice označen je atributom (data-va, data-va-img, data-va-video,
   data-va-bg, data-va-href, data-va-ph, data-va-section). Skripta iz Supabasea učita izmjene napravljene
   u panelu i zamijeni SAMO ono što je promijenjeno. Ako baza ne odgovori, stranica ostaje točno kakva je u HTML-u.
   Učitava se u <head>, da se isključeni dijelovi sakriju prije prikaza. */
(function(){
  var SUPABASE_URL = 'https://aewezoonconyljfavnly.supabase.co';
  var SUPABASE_ANON_KEY = 'sb_publishable_geSXFDGLpUGuqcdWtlX6Rg_3UFtTLEh';
  var CACHE_KEY = 'va_cms_v1', TIMEOUT_MS = 5000;

  var params; try { params = new URLSearchParams(location.search); } catch(e){ params = { has:function(){ return false; }, get:function(){ return null; } }; }
  var original = params.has('va-original');            // panel: „prikaži izvornu stranicu”
  if (params.has('va-preview')) { try { sessionStorage.setItem('va_punoljetan', '1'); } catch(e){} } // pregled iz panela preskače provjeru dobi

  var current = null, appliedOnce = false;
  function readCache(){ try { var d = JSON.parse(localStorage.getItem(CACHE_KEY)); return d && d.content ? d : null; } catch(e){ return null; } }
  function writeCache(d){ try { localStorage.setItem(CACHE_KEY, JSON.stringify(d)); } catch(e){} }

  /* ---------- skrivanje (isključeni dijelovi, trgovina) – CSS se postavlja odmah ---------- */
  var hideStyle = document.createElement('style'); hideStyle.id = 'va-cms-hide';
  var baseStyle = document.createElement('style'); baseStyle.id = 'va-cms-base';
  baseStyle.textContent =
    '[data-va-bg-on]::before{background-image:var(--va-bg)!important}' +
    '.va-hl{outline:3px dashed #c0392b!important;outline-offset:4px!important;animation:vaHl 1.2s ease-in-out 3}' +
    '@keyframes vaHl{50%{outline-color:transparent}}' +
    '.va-shop-closed{max-width:720px;margin:40px auto;padding:32px;border:1px solid #e3e3e3;font-family:"DM Sans",sans-serif;font-size:16px;line-height:1.6;color:#1a1a1a;text-align:center}';
  (document.head || document.documentElement).appendChild(baseStyle);
  (document.head || document.documentElement).appendChild(hideStyle);

  function cssStr(s){ return String(s).replace(/["\\]/g, '\\$&'); }
  function shopEnabled(d){ d = d || current; return !(d && d.settings && d.settings.shop_enabled === false); }
  function hideCss(d){
    var sel = [];
    var secs = (d && d.sections) || {};
    Object.keys(secs).forEach(function(k){
      if (secs[k] !== false) return;
      sel.push('[data-va-section="' + cssStr(k) + '"]');
      var id = k.split('.').slice(1).join('.');
      if (id && /^[a-z0-9-]+$/i.test(id)){
        sel.push('a[href$="#' + id + '"]', 'li:has(> a[href$="#' + id + '"])');
      }
    });
    if (!shopEnabled(d)){
      sel.push('.va-buy', '.va-fab', '.va-nav-cart', '.wines-cta', 'a[href="kosarica.html"]', 'li:has(> a[href="kosarica.html"])');
    }
    return sel.length ? sel.join(',') + '{display:none!important}' : '';
  }
  function setHide(d){
    // :has nije podržan u starim preglednicima – tada bi cijelo pravilo palo, pa ga dijelimo na dva
    var css = hideCss(d);
    if (!css){ hideStyle.textContent = ''; return; }
    var parts = css.replace('{display:none!important}', '').split(',');
    var plain = parts.filter(function(s){ return s.indexOf(':has(') === -1; });
    var has = parts.filter(function(s){ return s.indexOf(':has(') !== -1; });
    hideStyle.textContent = (plain.length ? plain.join(',') + '{display:none!important}' : '') +
                            (has.length ? '\n' + has.join(',') + '{display:none!important}' : '');
  }

  var cached = original ? null : readCache();
  if (cached){ current = cached; setHide(cached); }

  /* ---------- dohvat svježih podataka ---------- */
  var ready = original ? Promise.resolve(null) : new Promise(function(resolve){
    var done = false, finish = function(v){ if (!done){ done = true; resolve(v); } };
    setTimeout(function(){ finish(null); }, TIMEOUT_MS);
    try {
      fetch(SUPABASE_URL + '/rest/v1/rpc/public_site_data', {
        method: 'POST',
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: '{}'
      }).then(function(r){ return r.ok ? r.json() : null; })
        .then(function(d){ if (d && typeof d === 'object' && d.content){ writeCache(d); finish(d); } else finish(null); })
        .catch(function(){ finish(null); });
    } catch(e){ finish(null); }
  });

  /* ---------- pomoćne ---------- */
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function safeUrl(u){
    u = String(u || '').trim();
    if (/^(javascript|data|vbscript):/i.test(u.replace(/\s+/g, ''))) return '';
    return u;
  }
  var ALLOWED = { A:1, B:1, STRONG:1, I:1, EM:1, U:1, BR:1, SPAN:1, SMALL:1, SUP:1, SUB:1 };
  function sanitize(html){
    var t = document.createElement('template'); t.innerHTML = String(html || '');
    (function clean(node){
      Array.prototype.slice.call(node.childNodes).forEach(function(ch){
        if (ch.nodeType === 3) return;
        if (ch.nodeType !== 1 || !ALLOWED[ch.tagName]){
          if (ch.nodeType === 1 && !/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED)$/.test(ch.tagName)){
            clean(ch); while (ch.firstChild) node.insertBefore(ch.firstChild, ch);
          }
          node.removeChild(ch); return;
        }
        Array.prototype.slice.call(ch.attributes).forEach(function(a){
          var n = a.name.toLowerCase();
          var ok = n === 'class' || (ch.tagName === 'A' && (n === 'href' || n === 'target' || n === 'rel'));
          if (!ok) ch.removeAttribute(a.name);
          else if (n === 'href'){ var v = safeUrl(a.value); if (!v) ch.removeAttribute('href'); else ch.setAttribute('href', v); }
        });
        clean(ch);
      });
    })(t.content);
    return t.innerHTML;
  }
  function orig(el){
    if (!el.__vaOrig){
      var src = el.querySelector && el.tagName === 'VIDEO' ? el.querySelector('source') : null;
      el.__vaOrig = { html: el.innerHTML, src: el.getAttribute('src'), srcset: el.getAttribute('srcset'), alt: el.getAttribute('alt'),
                      href: el.getAttribute('href'), ph: el.getAttribute('placeholder'), display: el.style.display,
                      vsrc: src ? src.getAttribute('src') : null };
    }
    return el.__vaOrig;
  }
  function hideEl(el, on){
    // slika unutar „kartice” (npr. logotip partnera) sakriva cijelu karticu
    var target = el;
    if (el.tagName === 'IMG' && el.parentElement && el.parentElement.children.length === 1 && !el.parentElement.hasAttribute('data-va-section')) target = el.parentElement;
    var o = orig(target);
    target.style.display = on ? 'none' : o.display;
  }
  function each(attr, fn){ Array.prototype.forEach.call(document.querySelectorAll('[' + attr + ']'), function(el){ fn(el, el.getAttribute(attr)); }); }

  /* ---------- primjena ---------- */
  function apply(d){
    var c = (d && d.content) || {};

    each('data-va', function(el, k){
      var o = orig(el), r = c[k];
      if (r && r.v != null){
        if (el.hasAttribute('data-va-rich')) el.innerHTML = sanitize(r.v);
        else el.innerHTML = esc(r.v).replace(/\r?\n/g, '<br>');
        if (el.tagName === 'TITLE') document.title = r.v;
      } else if (el.innerHTML !== o.html) el.innerHTML = o.html;
      if (el.hasAttribute('data-va-link')){
        var h = r && r.h ? safeUrl(r.h) : '';
        el.setAttribute('href', h || o.href || '#');
      }
      hideEl(el, !!(r && r.x));
    });
    each('data-va-href', function(el, k){
      var o = orig(el), r = c[k], h = r && r.h ? safeUrl(r.h) : '';
      el.setAttribute('href', h || o.href || '#');
      hideEl(el, !!(r && r.x));
    });
    each('data-va-img', function(el, k){
      var o = orig(el), r = c[k];
      var v = r && r.v ? safeUrl(r.v) : '';
      if (v){ if (el.getAttribute('src') !== v){ el.removeAttribute('srcset'); el.setAttribute('src', v); } }
      else if (el.getAttribute('src') !== o.src){ el.setAttribute('src', o.src); if (o.srcset) el.setAttribute('srcset', o.srcset); }
      if (r && r.a != null) el.setAttribute('alt', r.a); else if (o.alt != null) el.setAttribute('alt', o.alt);
      hideEl(el, !!(r && r.x));
    });
    each('data-va-video', function(el, k){
      var o = orig(el), r = c[k], s = el.querySelector('source');
      var v = r && r.v ? safeUrl(r.v) : '';
      var want = v || o.vsrc;
      if (s && want && s.getAttribute('src') !== want){
        s.setAttribute('src', want);
        if (/\.webm(\?|$)/i.test(want)) s.setAttribute('type', 'video/webm'); else s.setAttribute('type', 'video/mp4');
        try { el.load(); if (el.autoplay){ var p = el.play(); if (p && p.catch) p.catch(function(){}); } } catch(e){}
      }
      hideEl(el, !!(r && r.x));
    });
    each('data-va-bg', function(el, k){
      var r = c[k], v = r && r.v ? safeUrl(r.v) : '';
      if (v){ el.style.setProperty('--va-bg', 'url("' + v.replace(/"/g, '%22') + '")'); el.setAttribute('data-va-bg-on', ''); }
      else { el.style.removeProperty('--va-bg'); el.removeAttribute('data-va-bg-on'); }
    });
    each('data-va-ph', function(el, k){
      var o = orig(el), r = c[k];
      el.setAttribute('placeholder', r && r.v != null ? r.v : (o.ph || ''));
    });
    each('data-va-setting', function(el, k){
      var o = orig(el), v = d && d.settings ? d.settings[k] : null;
      if (typeof v === 'string' && v.trim()){ el.textContent = v; el.style.display = o.display; }
      else if (v === '') el.style.display = 'none';
      else { el.innerHTML = o.html; el.style.display = o.display; }
    });
    applyLists(c);
    applyWines(d);
    setHide(d);
    current = d;
  }

  /* dodatne slike u popisima (logotipi partnera, rudinske glave): ključ <popis>.x1, .x2 … */
  function applyLists(c){
    each('data-va-list', function(list, key){
      Array.prototype.forEach.call(list.querySelectorAll('.va-extra'), function(n){ n.remove(); });
      var tpl = null;
      for (var i = 0; i < list.children.length; i++){ if (list.children[i].querySelector('[data-va-img]')){ tpl = list.children[i]; break; } }
      if (!tpl) return;
      var extras = Object.keys(c).filter(function(k){ return k.indexOf(key + '.x') === 0 && c[k].v; })
        .sort(function(a, b){ return parseInt(a.split('.x').pop(), 10) - parseInt(b.split('.x').pop(), 10); });
      extras.forEach(function(k){
        if (c[k].x) return;
        var n = tpl.cloneNode(true); n.classList.add('va-extra'); n.removeAttribute('aria-hidden'); n.style.display = '';
        var img = n.querySelector('[data-va-img]');
        img.setAttribute('data-va-img', k); img.setAttribute('src', safeUrl(c[k].v)); img.removeAttribute('srcset');
        img.setAttribute('alt', c[k].a || '');
        list.appendChild(n);
      });
    });
  }

  /* ---------- vina (kartice na početnoj) ---------- */
  var productsById = {};
  function applyWines(d){
    var row = document.getElementById('winesRow');
    if (!row || !d || !Array.isArray(d.products) || !d.products.length) return;
    productsById = {};
    d.products.forEach(function(p){ productsById[p.id] = p; });
    Array.prototype.forEach.call(row.querySelectorAll('.wine-card.va-new-card'), function(n){ n.remove(); });
    var cards = Array.prototype.slice.call(row.querySelectorAll('.wine-card'));
    var byId = {};
    cards.forEach(function(card){ if (card.dataset.productId) byId[card.dataset.productId] = card; });
    var tpl = cards[0];
    if (!tpl) return;
    // kartice vina kojih više nema (ili su sakrivena) se skrivaju
    cards.forEach(function(card){
      var o = orig(card);
      card.style.display = productsById[card.dataset.productId] ? o.display : 'none';
    });
    d.products.slice().sort(function(a, b){ return (a.sort_order || 0) - (b.sort_order || 0); }).forEach(function(p){
      var card = byId[p.id];
      if (!card){
        card = tpl.cloneNode(true);
        card.classList.add('va-new-card');
        card.__vaOrig = null; card.style.display = '';
        Array.prototype.forEach.call(card.querySelectorAll('.va-buy'), function(n){ n.remove(); });
        card.dataset.productId = p.id;
        var im0 = card.querySelector('.wine-img-box img'); if (im0){ im0.className = ''; im0.__vaOrig = null; }
      }
      var nm = card.querySelector('.wine-name'); if (nm && p.name) nm.textContent = p.name;
      var img = card.querySelector('.wine-img-box img');
      if (img){
        if (p.image_url && img.getAttribute('src') !== p.image_url) img.setAttribute('src', safeUrl(p.image_url));
        img.setAttribute('alt', p.name || '');
        if (p.img_class != null && img.className !== p.img_class) img.className = p.img_class;
      }
      card.style.cursor = 'pointer';
      row.appendChild(card);           // poredak prema sort_order (premještanje zadržava sve događaje)
    });
    // sakrivene kartice idu na kraj, da ne smetaju poretku
    cards.forEach(function(card){ if (card.style.display === 'none') row.appendChild(card); });
  }
  function wineDetails(card){
    var p = card && productsById[card.dataset.productId];
    if (!p || !(p.opis || p.vrsta || p.gastro)) return null;
    return {
      vrsta: p.vrsta || '', godina: p.godina || '', vol: p.vol || '', kolicina: p.kolicina || '', tip: p.tip || '', opis: p.opis || '',
      blokovi: [['Gastro preporuka', p.gastro || ''], ['Temperatura i posluživanje', p.posluzivanje || ''], ['Uvjeti čuvanja', p.cuvanje || '']]
        .filter(function(b){ return b[1]; })
    };
  }

  /* ---------- isticanje elementa (gumb „Prikaži na stranici” u panelu) ---------- */
  function highlight(){
    var k = params.get('va-highlight'); if (!k) return;
    var sel = ['data-va', 'data-va-img', 'data-va-video', 'data-va-bg', 'data-va-href', 'data-va-ph', 'data-va-section', 'data-va-list', 'data-va-setting']
      .map(function(a){ return '[' + a + '="' + cssStr(k) + '"]'; }).join(',');
    var el = document.querySelector(sel);
    if (!el && k === 'wines') el = document.getElementById('kolekcija-vina');
    if (!el) return;
    setTimeout(function(){
      try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch(e){ el.scrollIntoView(); }
      el.classList.add('va-hl'); setTimeout(function(){ el.classList.remove('va-hl'); }, 6000);
    }, 600);
  }

  function emit(d){
    var ev; try { ev = new CustomEvent('va:cms', { detail: d }); } catch(e){ ev = document.createEvent('CustomEvent'); ev.initCustomEvent('va:cms', false, false, d); }
    document.dispatchEvent(ev);
  }
  function safeApply(d){ try { apply(d); appliedOnce = true; emit(d); } catch(e){ if (window.console) console.error('VA cms:', e); } }

  var domReady = new Promise(function(res){
    if (document.readyState !== 'loading') res(); else document.addEventListener('DOMContentLoaded', function(){ res(); });
  });
  var applied = domReady.then(function(){
    if (cached) safeApply(cached);
    return ready.then(function(fresh){
      if (fresh && JSON.stringify(fresh) !== JSON.stringify(cached)) safeApply(fresh);
      highlight();
      return fresh || cached;
    });
  });

  window.VA_CMS = {
    ready: ready.then(function(f){ return f || cached; }),
    applied: applied,
    shopEnabled: function(){ return shopEnabled(current); },
    setting: function(k){ return current && current.settings ? current.settings[k] : undefined; },
    data: function(){ return current; },
    wineDetails: wineDetails
  };
})();
