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
  var editMode = params.has('va-edit') && window.parent !== window;   // stranica otvorena unutar uređivača u panelu
  var page = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index';
  if (params.has('va-preview') || editMode) { try { sessionStorage.setItem('va_punoljetan', '1'); } catch(e){} } // pregled iz panela preskače provjeru dobi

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
    /* novi elementi (blokovi) dodani u panelu */
    '.vab{position:relative;padding:110px 48px;background:#fff;color:#1a1a1a;font-family:"DM Sans",sans-serif}' +
    '.vab.vab-tamna{background:#111;color:#fff}.vab.vab-siva{background:#f4f2ee}' +
    '.vab-in{max-width:1364px;margin:0 auto}.vab-uski{max-width:820px}.vab-sredina{text-align:center;margin-left:auto;margin-right:auto}' +
    '.vab-label{display:block;margin-bottom:14px;font:500 12px/1.1 "DM Sans",sans-serif;text-transform:uppercase;letter-spacing:.04em;opacity:.65}' +
    '.vab-h2{margin:0;font:500 clamp(24px,2.8vw,38px)/1.2 "DM Sans",sans-serif;text-transform:uppercase;letter-spacing:-0.04em}' +
    '.vab-p{margin:22px 0 0;font:300 16px/1.75 "DM Sans",sans-serif;white-space:normal}.vab-tamna .vab-p{color:#d8d8d8}' +
    '.vab-btn{display:inline-block;margin-top:30px;padding:16px 30px;border:1px solid currentColor;font:600 13px "DM Sans",sans-serif;letter-spacing:.08em;text-transform:uppercase;text-decoration:none;color:inherit}' +
    '.vab-btn:hover{background:#1a1a1a;color:#fff}.vab-tamna .vab-btn:hover,.vab-banner .vab-btn:hover{background:#fff;color:#000}' +
    '.vab-grid{display:grid;grid-template-columns:1fr 1fr;gap:64px;align-items:center}.vab-desno .vab-media{order:2}' +
    '.vab-media{background:#e5e5e5;overflow:hidden;aspect-ratio:4/5}.vab-media img{width:100%;height:100%;object-fit:cover;display:block}' +
    '.vab-banner{min-height:72vh;display:flex;align-items:center;justify-content:center;text-align:center;color:#fff;overflow:hidden;background:#222}' +
    '.vab-banner .vab-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.vab-banner::after{content:"";position:absolute;inset:0;background:rgba(0,0,0,.45)}' +
    '.vab-banner .vab-in{position:relative;z-index:1;max-width:900px}.vab-banner .vab-p{color:#eee}' +
    '.vab-gal{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:40px}.vab-gal img{width:100%;aspect-ratio:1;object-fit:cover;display:block;background:#e5e5e5}' +
    '.vab-video{margin-top:36px;position:relative;aspect-ratio:16/9;background:#000}.vab-video video,.vab-video iframe{position:absolute;inset:0;width:100%;height:100%;border:0}' +
    '@media (max-width:900px){.vab{padding:70px 20px}.vab-grid{grid-template-columns:1fr;gap:30px}.vab-desno .vab-media{order:0}.vab-gal{grid-template-columns:1fr 1fr;gap:8px}.vab-banner{min-height:60vh}}' +
    /* traka s obavijesti (dno ekrana) */
    '#va-bar{position:fixed;left:0;right:0;bottom:0;z-index:850;display:flex;align-items:center;justify-content:center;gap:18px;padding:14px 56px 14px 20px;font:500 14px/1.4 "DM Sans",sans-serif;text-align:center;background:#111;color:#fff;box-shadow:0 -6px 24px rgba(0,0,0,.18)}' +
    '#va-bar.va-bar-svijetla{background:#f4f2ee;color:#1a1a1a}#va-bar.va-bar-bordo{background:#5e1622;color:#fff}' +
    '#va-bar a.va-bar-link{color:inherit;font-weight:700;text-decoration:underline;text-underline-offset:3px;white-space:nowrap}' +
    '#va-bar button{position:absolute;right:10px;top:50%;transform:translateY(-50%);width:40px;height:40px;border:0;background:none;color:inherit;font-size:24px;cursor:pointer}' +
    'html.va-has-bar .va-fab{bottom:calc(84px + env(safe-area-inset-bottom,0px))}' +
    /* vino koje nije na stanju */
    '.va-stock{margin-top:8px;font:600 11px/1.3 "DM Sans",sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#9b2a20;text-align:center}' +
    '.va-buy.is-out{opacity:.5;pointer-events:none}' +
    '.va-shop-closed{max-width:720px;margin:40px auto;padding:32px;border:1px solid #e3e3e3;font-family:"DM Sans",sans-serif;font-size:16px;line-height:1.6;color:#1a1a1a;text-align:center}';
  (document.head || document.documentElement).appendChild(baseStyle);
  (document.head || document.documentElement).appendChild(hideStyle);

  function cssStr(s){ return String(s).replace(/["\\]/g, '\\$&'); }
  function shopEnabled(d){ d = d || current; return !(d && d.settings && d.settings.shop_enabled === false); }
  function hideCss(d){
    var sel = [];
    var secs = (d && d.sections) || {};
    Object.keys(secs).forEach(function(k){
      if (secs[k] !== false || editMode) return;   // u uređivaču se isključeni dijelovi vide (zatamnjeni)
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
    if (editMode){ target.classList.toggle('va-edit-x', on); target.style.display = o.display; return; }
    target.style.display = on ? 'none' : o.display;
  }
  function each(attr, fn){ Array.prototype.forEach.call(document.querySelectorAll('[' + attr + ']'), function(el){ fn(el, el.getAttribute(attr)); }); }

  /* ---------- primjena ---------- */
  function apply(d){
    var c = (d && d.content) || {};

    each('data-va', function(el, k){
      var o = orig(el), r = c[k];
      // u uređivaču ne diraj tekst koji se upravo tipka (inače skače kursor)
      if (editMode && (el === document.activeElement || el.contains(document.activeElement))){ hideEl(el, !!(r && r.x)); return; }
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
    applyBlocks(d);
    applyOrder(d);
    applyBar(d);
    setHide(d);
    current = d;
  }

  /* ---------- novi elementi (blokovi) ---------- */
  function txt(v){ return esc(v == null ? '' : v).replace(/\r?\n/g, '<br>'); }
  function blockHtml(b){
    var d = b.data || {}, id = b.id;
    var f = function(field, tag, cls, ph){
      var v = d[field];
      if ((v == null || v === '') && !editMode) return '';
      return '<' + tag + ' class="' + cls + '" data-vb="' + id + ':' + field + '" data-vb-ph="' + esc(ph) + '">' + txt(v) + '</' + tag + '>';
    };
    var btn = (d.gumb_tekst || editMode) ? '<a class="vab-btn" href="' + esc(safeUrl(d.gumb_link) || '#') + '"' + (/^https?:/.test(d.gumb_link || '') ? ' target="_blank" rel="noopener"' : '') +
      ' data-vb="' + id + ':gumb_tekst" data-vb-ph="Tekst gumba (prazno = bez gumba)">' + txt(d.gumb_tekst) + '</a>' : '';
    var img = function(field, cls, idx){
      var key = id + ':' + field + (idx != null ? ':' + idx : ''), u = idx != null ? (d[field] || [])[idx] : d[field];
      if (!u && !editMode) return '';
      return u ? '<img class="' + (cls || '') + '" src="' + esc(safeUrl(u)) + '" alt="' + esc(d.opis_slike || d.naslov || '') + '" data-vb-img="' + key + '" loading="lazy">'
               : '<img class="' + (cls || '') + ' vab-empty" alt="" data-vb-img="' + key + '">';
    };
    var copy = f('oznaka', 'span', 'vab-label', 'Mala oznaka iznad naslova') + f('naslov', 'h2', 'vab-h2', 'Naslov') + f('tekst', 'p', 'vab-p', 'Tekst…') + btn;
    var bg = { tamna:' vab-tamna', siva:' vab-siva' }[d.pozadina] || '';
    if (b.type === 'slika_tekst')
      return '<div class="vab-in vab-grid' + (d.strana === 'desno' ? ' vab-desno' : '') + '"><div class="vab-media">' + img('slika') + '</div><div>' + copy + '</div></div>|' + bg;
    if (b.type === 'banner')
      return img('slika', 'vab-bg') + '<div class="vab-in">' + copy + '</div>| vab-banner';
    if (b.type === 'galerija'){
      var list = (d.slike || []).map(function(u, i){ return img('slike', '', i); }).join('');
      return '<div class="vab-in">' + f('oznaka', 'span', 'vab-label', 'Mala oznaka') + f('naslov', 'h2', 'vab-h2', 'Naslov galerije') + '<div class="vab-gal">' + list + '</div></div>|' + bg;
    }
    if (b.type === 'video'){
      var u = d.video || '', yt = /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{6,})/.exec(u), media = '';
      if (yt) media = '<iframe src="https://www.youtube-nocookie.com/embed/' + yt[1] + '" title="' + esc(d.naslov || 'Video') + '" allowfullscreen loading="lazy"></iframe>';
      else if (u) media = '<video src="' + esc(safeUrl(u)) + '" controls playsinline preload="metadata"></video>';
      return '<div class="vab-in vab-uski vab-sredina">' + copy + (media || editMode ? '<div class="vab-video">' + media + '</div>' : '') + '</div>|' + bg;
    }
    return '<div class="vab-in vab-uski' + (d.poravnanje === 'lijevo' ? '' : ' vab-sredina') + '">' + copy + '</div>|' + bg;
  }
  function footerAnchor(){
    var secs = document.querySelectorAll('body > [data-va-section]');
    var last = secs[secs.length - 1];
    return last ? last.nextSibling : (document.querySelector('footer') || null);
  }
  function applyBlocks(d){
    if (!document.body) return;
    Array.prototype.forEach.call(document.querySelectorAll('body > .vab[data-va-block]'), function(n){ n.remove(); });
    var list = (d && Array.isArray(d.blocks) ? d.blocks : []).filter(function(b){ return b.page === page && (b.enabled !== false || editMode); });
    var anchor = footerAnchor();
    list.forEach(function(b){
      var parts = blockHtml(b).split('|'), sec = document.createElement('section');
      sec.className = 'vab vab-' + b.type + (parts[1] || '') + (b.enabled === false ? ' va-edit-off' : '');
      sec.setAttribute('data-va-section', 'block:' + b.id);
      sec.setAttribute('data-va-block', b.id);
      sec.innerHTML = parts[0];
      document.body.insertBefore(sec, anchor);
    });
  }
  /* redoslijed dijelova stranice (povlačenje u uređivaču) */
  function applyOrder(d){
    var ord = d && d.settings && d.settings.section_order && d.settings.section_order[page];
    var secs = Array.prototype.slice.call(document.querySelectorAll('body > [data-va-section]'));
    if (!Array.isArray(ord) || !ord.length || secs.length < 2) return;
    var byKey = {}; secs.forEach(function(s){ byKey[s.getAttribute('data-va-section')] = s; });
    var out = [];
    ord.forEach(function(k){ if (byKey[k] && out.indexOf(byKey[k]) === -1) out.push(byKey[k]); });
    var extra = [];
    secs.forEach(function(s, i){                 // dijelovi kojih nema u popisu ostaju iza svog prethodnika; novi elementi idu na kraj
      if (out.indexOf(s) > -1) return;
      if ((s.getAttribute('data-va-section') || '').indexOf('block:') === 0){ extra.push(s); return; }
      var prev = null; for (var j = i - 1; j >= 0; j--){ if (out.indexOf(secs[j]) > -1){ prev = secs[j]; break; } }
      out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, s);
    });
    out = out.concat(extra);
    // velika fotografija na vrhu početne uvijek ostaje prva (navigacija leži preko nje)
    var hero = byKey['index.hero'];
    if (hero && out[0] !== hero){ out.splice(out.indexOf(hero), 1); out.unshift(hero); }
    if (out.every(function(s, i){ return s === secs[i]; })) return;
    var anchor = secs[secs.length - 1].nextSibling;
    out.forEach(function(s){ document.body.insertBefore(s, anchor); });
    Array.prototype.forEach.call(document.querySelectorAll('video[autoplay]'), function(v){ try { var p = v.play(); if (p && p.catch) p.catch(function(){}); } catch(e){} });
  }
  /* traka s obavijesti na dnu ekrana */
  function inDates(o){
    var t = new Date().toISOString().slice(0, 10);
    return !((o.start && t < o.start) || (o.end && t > o.end));
  }
  function applyBar(d){
    var a = d && d.settings && d.settings.announcement, old = document.getElementById('va-bar');
    var show = a && a.enabled && a.text && inDates(a);
    var sig = show ? 'b' + String(a.text + (a.link || '')).length + String(a.text).slice(0, 20) : '';
    try { if (!editMode && show && sessionStorage.getItem('va_bar_zatvoreno') === sig) show = false; } catch(e){}
    if (!show){ if (old) old.remove(); document.documentElement.classList.remove('va-has-bar'); return; }
    var bar = old || document.createElement('div');
    bar.id = 'va-bar'; bar.className = a.stil ? 'va-bar-' + a.stil : ''; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Obavijest');
    bar.innerHTML = '<span>' + txt(a.text) + '</span>' + (a.link ? '<a class="va-bar-link" href="' + esc(safeUrl(a.link)) + '">' + esc(a.link_label || 'Saznajte više') + '</a>' : '') +
      '<button type="button" aria-label="Zatvori obavijest">×</button>';
    bar.querySelector('button').onclick = function(){ bar.remove(); document.documentElement.classList.remove('va-has-bar'); try { sessionStorage.setItem('va_bar_zatvoreno', sig); } catch(e){} };
    if (!old) document.body.appendChild(bar);
    document.documentElement.classList.add('va-has-bar');
  }

  /* ---------- skočni prozori ---------- */
  function loadPopupLib(){
    if (window.VA_POPUP) return Promise.resolve(window.VA_POPUP);
    return new Promise(function(res, rej){
      var s = document.createElement('script'); s.src = 'assets/cms-popup.js'; s.async = true;
      s.onload = function(){ res(window.VA_POPUP); }; s.onerror = rej; document.head.appendChild(s);
    });
  }
  function popupSeen(p){
    var f = (p.data && p.data.ucestalost) || 'sesija', k = 'va_pop_' + p.id + '_' + (p.v || 0);
    try {
      if (f === 'uvijek') return false;
      if (f === 'sesija') return sessionStorage.getItem(k) === '1';
      if (f === 'dan') return localStorage.getItem(k) === new Date().toISOString().slice(0, 10);
      return localStorage.getItem(k) === '1';
    } catch(e){ return false; }
  }
  function popupMark(p){
    var f = (p.data && p.data.ucestalost) || 'sesija', k = 'va_pop_' + p.id + '_' + (p.v || 0);
    try {
      if (f === 'sesija') sessionStorage.setItem(k, '1');
      else if (f === 'dan') localStorage.setItem(k, new Date().toISOString().slice(0, 10));
      else if (f === 'jednom') localStorage.setItem(k, '1');
    } catch(e){}
  }
  var popupDone = false;
  function schedulePopup(d){
    if (popupDone || editMode || original || params.has('va-preview') || !d || !Array.isArray(d.popups)) return;
    var p = d.popups.filter(function(p){
      var x = p.data || {}, pages = x.stranice || 'sve';
      return (pages === 'sve' || (Array.isArray(pages) && pages.indexOf(page) > -1) || pages === page) && inDates({ start:x.od, end:x.do }) && !popupSeen(p);
    })[0];
    if (!p) return;
    popupDone = true;
    var tries = 0;
    (function wait(){
      var gate = document.getElementById('ageGate'), ok = false;
      try { ok = sessionStorage.getItem('va_punoljetan') === '1'; } catch(e){ ok = true; }
      if (!ok || (gate && gate.classList.contains('is-open'))){ if (tries++ < 600) setTimeout(wait, 1000); return; }
      setTimeout(function(){
        loadPopupLib().then(function(lib){ lib.show(p.data); popupMark(p); }).catch(function(){});
      }, (function(o){ o = Number(o); return isFinite(o) && o >= 0 ? Math.min(60, o) : 3; })((p.data || {}).odgoda) * 1000);
    })();
  }

  /* ---------- statistika posjeta: samo zbroj po danu, bez kolačića i bez osobnih podataka ---------- */
  function track(){
    if (editMode || original || params.has('va-preview') || params.has('va-highlight')) return;
    try {
      var w = window.innerWidth, ua = navigator.userAgent || '';
      var dev = /iPad|Tablet/i.test(ua) || (w >= 700 && w < 1100 && ('ontouchstart' in window)) ? 'tablet' : (w < 700 ? 'mobitel' : 'racunalo');
      var isNew = !sessionStorage.getItem('va_vis'), src = sessionStorage.getItem('va_src');
      if (isNew){
        var h = ''; try { h = document.referrer ? new URL(document.referrer).hostname : ''; } catch(e){}
        src = !h || h === location.hostname ? 'izravno' : /(^|\.)google\./.test(h) ? 'google' : /facebook\.|(^|\.)fb\./.test(h) ? 'facebook' : /instagram\./.test(h) ? 'instagram' : 'druge stranice';
        sessionStorage.setItem('va_vis', '1'); sessionStorage.setItem('va_src', src);
      }
      fetch(SUPABASE_URL + '/rest/v1/rpc/track_visit', {
        method: 'POST', keepalive: true,
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_path: page, p_device: dev, p_source: src || 'izravno', p_new: isNew })
      }).catch(function(){});
    } catch(e){}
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
    track();
    return ready.then(function(fresh){
      if (fresh && JSON.stringify(fresh) !== JSON.stringify(cached)) safeApply(fresh);
      else if (!fresh && !cached && editMode) safeApply({ content:{}, sections:{}, settings:{}, products:[], blocks:[], popups:[] });
      highlight();
      schedulePopup(fresh || cached);
      if (editMode){ var s = document.createElement('script'); s.src = 'assets/cms-edit.js'; document.head.appendChild(s); }
      return fresh || cached;
    });
  });

  function merge(part){
    var d = current ? JSON.parse(JSON.stringify(current)) : { content:{}, sections:{}, settings:{}, products:[], blocks:[], popups:[] };
    ['content', 'sections', 'settings'].forEach(function(k){
      if (!part[k]) return; d[k] = d[k] || {};
      Object.keys(part[k]).forEach(function(x){ if (part[k][x] === null) delete d[k][x]; else d[k][x] = part[k][x]; });
    });
    if (part.blocks) d.blocks = part.blocks;
    if (part.products) d.products = part.products;
    if (part.popups) d.popups = part.popups;
    return d;
  }

  window.VA_CMS = {
    ready: ready.then(function(f){ return f || cached; }),
    applied: applied,
    shopEnabled: function(){ return shopEnabled(current); },
    setting: function(k){ return current && current.settings ? current.settings[k] : undefined; },
    data: function(){ return current; },
    wineDetails: wineDetails,
    page: page,
    editMode: editMode,
    apply: function(d){ safeApply(d); },
    patch: function(part){ safeApply(merge(part)); },
    setLocal: function(part){ current = merge(part); },     // bez ponovnog crtanja (tipkanje u uređivaču)
    showPopup: function(data){ return loadPopupLib().then(function(lib){ lib.show(data, { preview:true }); }); }
  };
})();
