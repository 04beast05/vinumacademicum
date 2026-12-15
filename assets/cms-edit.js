/* Vinum Academicum – uređivanje izravno na stranici. Učitava se SAMO kad je stranica otvorena unutar
   uređivača u panelu (/admin/, isti izvor). Tekst se tipka izravno na stranici; panel ga sam sprema. */
(function(){
  var E = window.parent && window.parent.VA_EDITOR, C = window.VA_CMS;
  if (!E || !C || window.VA_EDIT) return;
  var TXT = '[data-va]:not(title),[data-vb]', IMG = '[data-va-img],[data-vb-img],[data-va-video]';
  var ANY = TXT + ',' + IMG + ',[data-va-href]';
  var css = document.createElement('style');
  css.textContent =
    '[data-va]:not(title),[data-vb]{cursor:text;outline:1px dashed transparent;outline-offset:3px;transition:outline-color .15s}' +
    '[data-va]:not(title):hover,[data-vb]:hover{outline-color:rgba(34,113,177,.7)}' +
    '[data-va]:focus,[data-vb]:focus{outline:2px solid #2271b1!important;outline-offset:3px;background:rgba(34,113,177,.06)}' +
    '.va-sel{outline:3px solid #2271b1!important;outline-offset:3px}' +
    '.va-hov{outline:2px dashed #2271b1!important;outline-offset:3px;cursor:pointer}' +
    '[data-vb]:empty::before{content:attr(data-vb-ph);opacity:.4;font-style:italic}' +
    '.vab-empty{min-height:220px;width:100%;background:#eee repeating-linear-gradient(45deg,#e6e6e6 0 12px,#efefef 12px 24px)!important;cursor:pointer}' +
    '.vab-gal .vab-empty{min-height:0}' +
    '.vab-video:empty::after{content:"Video – dodajte poveznicu ili datoteku u postavkama elementa";position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#aaa;font:15px DM Sans,sans-serif}' +
    '.vab-video iframe{pointer-events:none}' +
    '.va-edit-x{opacity:.35!important;outline:2px dashed #b32d2e!important}' +
    '[data-va-section].va-edit-off{opacity:.42}' +
    '.va-off-badge{position:absolute;z-index:60;left:50%;transform:translateX(-50%);margin-top:14px;background:#b32d2e;color:#fff;font:700 13px DM Sans,sans-serif;padding:8px 14px;letter-spacing:.04em;pointer-events:none}' +
    '#va-tb{position:fixed;z-index:2147483600;display:none;gap:4px;align-items:center;background:#1d2327;color:#fff;padding:5px;font:600 13px DM Sans,Arial,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.3);border-radius:4px}' +
    '#va-tb span{padding:0 10px 0 6px;white-space:nowrap;max-width:280px;overflow:hidden;text-overflow:ellipsis}' +
    '#va-tb button{height:34px;min-width:34px;padding:0 10px;border:0;border-radius:3px;background:#2c3338;color:#fff;font:600 13px DM Sans,Arial,sans-serif;cursor:pointer;white-space:nowrap}' +
    '#va-tb button:hover{background:#2271b1}#va-tb button.del:hover{background:#b32d2e}';
  document.head.appendChild(css);
  var plainOk = (function(){ var d = document.createElement('div'); try { d.contentEditable = 'plaintext-only'; return d.contentEditable === 'plaintext-only'; } catch(e){ return false; } })();

  /* ---------- tipkanje ---------- */
  // Stranica ima vlastito glatko pomicanje koje „krade” strelice, Home/End, razmak i PageUp/Down.
  // Dok se piše u tekstu, te tipke pripadaju tekstu (kursor), a ne pomicanju stranice.
  ['keydown', 'keyup', 'keypress'].forEach(function(t){
    window.addEventListener(t, function(e){
      var el = e.target;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))){
        e.stopImmediatePropagation();
        if (t === 'keydown' && e.key === 'Escape' && el.blur) el.blur();
        // Enter = novi red (<br>), koji se vidi i na stranici
        if (t === 'keydown' && e.key === 'Enter' && el.isContentEditable){ e.preventDefault(); document.execCommand('insertLineBreak'); }
      }
    }, true);
  });
  var timers = {};
  function keyOf(el){
    if (el.hasAttribute('data-vb')){ var p = el.getAttribute('data-vb').split(':'); return { type:'block', id:p[0], field:p[1] }; }
    return { type:'content', key:el.getAttribute('data-va'), rich:el.hasAttribute('data-va-rich') };
  }
  // Tekst točno kako je upisan (innerText bi vratio VELIKA slova kad ih stranica prikazuje stilom)
  function plainText(el){
    var out = '';
    (function walk(n){
      Array.prototype.forEach.call(n.childNodes, function(c){
        if (c.nodeType === 3) out += c.nodeValue.replace(/[\s\u00a0]+/g, ' ');   // razmaci i prijelomi iz HTML koda = jedan razmak
        else if (c.nodeName === 'BR') out += '\n';
        else if (c.nodeType === 1){ if (/^(DIV|P)$/.test(c.nodeName) && out && !/\n$/.test(out)) out += '\n'; walk(c); }
      });
    })(el);
    return out.replace(/ /g, ' ').replace(/[ \t]*\n[ \t]*/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/^\s+|\s+$/g, '');
  }
  function valueOf(el, k){
    if (k.rich) return el.innerHTML.trim();
    return plainText(el);
  }
  function onInput(el){
    var k = keyOf(el), id = k.type === 'block' ? k.id + ':' + k.field : k.key;
    clearTimeout(timers[id]);
    timers[id] = setTimeout(function(){
      var v = valueOf(el, k);
      if (k.type === 'content'){
        var d = C.data() || {}, row = Object.assign({}, (d.content || {})[k.key] || {}); row.v = v;
        var part = { content:{} }; part.content[k.key] = row; C.setLocal(part);
        // isti tekst na više mjesta (npr. logotip, podnožje) osvježi i drugdje
        Array.prototype.forEach.call(document.querySelectorAll('[data-va="' + k.key.replace(/"/g, '') + '"]'), function(o){
          if (o !== el){ if (k.rich) o.innerHTML = el.innerHTML; else o.innerHTML = v.replace(/[&<>]/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;' }[c]; }).replace(/\n/g, '<br>'); }
        });
        E.change({ type:'content', key:k.key, value:v });
      } else {
        var dd = C.data() || {}, blocks = (dd.blocks || []).map(function(b){ if (b.id !== k.id) return b; var nb = JSON.parse(JSON.stringify(b)); nb.data = nb.data || {}; nb.data[k.field] = v; return nb; });
        C.setLocal({ blocks:blocks });
        E.change({ type:'block', id:k.id, field:k.field, value:v });
      }
    }, 500);
  }
  function makeEditable(){
    Array.prototype.forEach.call(document.querySelectorAll(TXT), function(el){
      if (el.__vaEd) return; el.__vaEd = true;
      var rich = el.hasAttribute('data-va-rich');
      el.setAttribute('contenteditable', 'true');   // oblikovanje se pri spremanju običnog teksta ionako odbacuje
      el.setAttribute('spellcheck', 'true');
      el.addEventListener('input', function(){ onInput(el); });
      el.addEventListener('focus', function(){ select(el); });
      el.addEventListener('blur', function(){ var k = keyOf(el), id = k.type === 'block' ? k.id + ':' + k.field : k.key; if (timers[id]){ clearTimeout(timers[id]); timers[id] = null; onInputNow(el); } });
      el.addEventListener('paste', function(e){
        if (rich) return;
        e.preventDefault();
        var t = (e.clipboardData || window.clipboardData).getData('text/plain');
        document.execCommand('insertText', false, t);
      });
      el.addEventListener('keydown', function(e){ if (e.key === 'Escape'){ el.blur(); } });
    });
    markOff();
  }
  function onInputNow(el){ var k = keyOf(el), id = k.type === 'block' ? k.id + ':' + k.field : k.key; onInput(el); clearTimeout(timers[id]); var v = valueOf(el, k);
    if (k.type === 'content') E.change({ type:'content', key:k.key, value:v, now:true }); else E.change({ type:'block', id:k.id, field:k.field, value:v, now:true }); }

  /* ---------- odabir elementa ---------- */
  var selected = null;
  function infoOf(el){
    if (!el) return null;
    if (el.hasAttribute('data-vb-img')){ var p = el.getAttribute('data-vb-img').split(':'); return { kind:'block-img', id:p[0], field:p[1], index:p[2] != null ? +p[2] : null, src:el.getAttribute('src') || '' }; }
    if (el.hasAttribute('data-vb')){ var q = el.getAttribute('data-vb').split(':'); return { kind:'block-text', id:q[0], field:q[1] }; }
    if (el.hasAttribute('data-va-img')) return { kind:'img', key:el.getAttribute('data-va-img'), src:el.currentSrc || el.getAttribute('src') || '', alt:el.getAttribute('alt') || '' };
    if (el.hasAttribute('data-va-video')){ var s = el.querySelector('source'); return { kind:'video', key:el.getAttribute('data-va-video'), src:s ? s.getAttribute('src') : '' }; }
    if (el.hasAttribute('data-va-href')) return { kind:'href', key:el.getAttribute('data-va-href'), href:el.getAttribute('href') || '', label:el.getAttribute('aria-label') || 'Poveznica' };
    if (el.hasAttribute('data-va')) return { kind:el.hasAttribute('data-va-rich') ? 'rich' : 'text', key:el.getAttribute('data-va'), tag:el.tagName, link:el.hasAttribute('data-va-link') ? (el.getAttribute('href') || '') : null };
    return null;
  }
  function select(el){
    if (selected && selected !== el) selected.classList.remove('va-sel');
    selected = el;
    if (el && !el.isContentEditable) el.classList.add('va-sel');
    var sec = el && el.closest('[data-va-section]');
    E.select(infoOf(el), sec ? sec.getAttribute('data-va-section') : null);
  }
  function pick(e){
    var t = e.target.closest && e.target.closest(ANY);
    if (t) return t;
    var list = document.elementsFromPoint ? document.elementsFromPoint(e.clientX, e.clientY) : [];
    for (var i = 0; i < list.length; i++){ if (list[i].matches && list[i].matches(IMG + ',[data-va-href]')) return list[i]; }
    return null;
  }
  document.addEventListener('click', function(e){
    if (e.target.closest('#va-tb')) return;
    var card = e.target.closest('.wine-card');
    if (card){ e.preventDefault(); e.stopPropagation(); E.editWine(card.getAttribute('data-product-id')); return; }
    var a = e.target.closest('a,button,[type=submit],label');
    if (a){ e.preventDefault(); }
    var t = pick(e);
    if (t && !t.isContentEditable){ e.preventDefault(); e.stopPropagation(); select(t); return; }
    if (!t){ var sec = e.target.closest('[data-va-section]'); E.select(null, sec ? sec.getAttribute('data-va-section') : null); if (selected) selected.classList.remove('va-sel'); selected = null; }
    if (a) e.stopPropagation();
  }, true);
  document.addEventListener('dblclick', function(e){
    var t = pick(e); if (!t) return;
    var i = infoOf(t); if (i && /img|video/.test(i.kind)){ e.preventDefault(); E.pickImage(i); }
  }, true);
  document.addEventListener('submit', function(e){ e.preventDefault(); e.stopPropagation(); }, true);
  ['mousedown', 'pointerdown', 'touchstart'].forEach(function(ev){
    document.addEventListener(ev, function(e){ if (e.target.closest('.va-buy')) { e.stopPropagation(); } }, true);
  });

  /* ---------- traka iznad dijela stranice (gore / dolje / sakrij / postavke / obriši) ---------- */
  var tb = document.createElement('div'); tb.id = 'va-tb'; document.body.appendChild(tb);
  var tbSec = null, hov = null;
  function secName(k){ return (E.sectionName && E.sectionName(k)) || k; }
  function showTb(sec){
    if (!sec){ tb.style.display = 'none'; tbSec = null; return; }
    var k = sec.getAttribute('data-va-section'), isBlock = k.indexOf('block:') === 0, off = sec.classList.contains('va-edit-off');
    if (tbSec !== sec){
      tbSec = sec;
      tb.innerHTML = '<span>' + (E.esc ? E.esc(secName(k)) : secName(k)) + '</span>' +
        '<button type="button" data-a="up" title="Pomakni gore">↑</button><button type="button" data-a="down" title="Pomakni dolje">↓</button>' +
        '<button type="button" data-a="toggle">' + (off ? 'Prikaži' : 'Sakrij') + '</button>' +
        (isBlock ? '<button type="button" data-a="settings">Postavke</button><button type="button" class="del" data-a="delete">Obriši</button>' : '') +
        '<button type="button" data-a="add">+ Dodaj ispod</button>';
    }
    var r = sec.getBoundingClientRect();
    tb.style.display = 'flex'; tb.style.left = '12px'; tb.style.top = Math.max(8, Math.min(r.top + 8, window.innerHeight - 60)) + 'px';
    if (r.bottom < 50) tb.style.display = 'none';
  }
  tb.addEventListener('click', function(e){
    var b = e.target.closest('button'); if (!b || !tbSec) return;
    e.preventDefault(); e.stopPropagation();
    E.sectionAction(tbSec.getAttribute('data-va-section'), b.getAttribute('data-a'));
  });
  var raf = 0;
  document.addEventListener('mousemove', function(e){
    if (raf) return;
    raf = requestAnimationFrame(function(){
      raf = 0;
      if (e.target.closest && e.target.closest('#va-tb')) return;
      var under = document.elementsFromPoint ? document.elementsFromPoint(e.clientX, e.clientY) : [e.target];
      var sec = null, img = null;
      for (var i = 0; i < under.length; i++){
        if (!sec && under[i].closest) sec = under[i].closest('body > [data-va-section]');
        if (!img && under[i].matches && under[i].matches(IMG)) img = under[i];
      }
      showTb(sec);
      if (hov !== img){ if (hov) hov.classList.remove('va-hov'); hov = img; if (img) img.classList.add('va-hov'); }
    });
  });
  window.addEventListener('scroll', function(){ if (tbSec) showTb(tbSec); }, { passive:true });
  document.addEventListener('mouseleave', function(){ tb.style.display = 'none'; tbSec = null; });

  /* ---------- isključeni dijelovi (zatamnjeni, s oznakom) ---------- */
  function markOff(){
    var d = C.data() || {}, secs = d.sections || {};
    Array.prototype.forEach.call(document.querySelectorAll('.va-off-badge'), function(n){ n.remove(); });
    Array.prototype.forEach.call(document.querySelectorAll('body > [data-va-section]'), function(s){
      var k = s.getAttribute('data-va-section'), off = k.indexOf('block:') === 0 ? s.classList.contains('va-edit-off') : secs[k] === false;
      s.classList.toggle('va-edit-off', off);
      if (off){ var b = document.createElement('div'); b.className = 'va-off-badge'; b.textContent = 'SKRIVENO – posjetitelji ovo ne vide'; s.insertBefore(b, s.firstChild); if (getComputedStyle(s).position === 'static') s.style.position = 'relative'; }
    });
    tbSec = null;
  }
  function sections(){
    return Array.prototype.map.call(document.querySelectorAll('body > [data-va-section]'), function(s){
      var k = s.getAttribute('data-va-section');
      return { key:k, block:k.indexOf('block:') === 0, off:s.classList.contains('va-edit-off'), bg:s.hasAttribute('data-va-bg') ? s.getAttribute('data-va-bg') : null };
    });
  }
  function scrollToKey(k){
    var s = document.querySelector('[data-va-section="' + String(k).replace(/"/g, '') + '"]');
    if (s){ s.scrollIntoView({ behavior:'smooth', block:'start' }); }
  }
  function refresh(){ makeEditable(); E.ready(sections()); }
  document.addEventListener('va:cms', function(){ setTimeout(refresh, 0); });
  window.VA_EDIT = { refresh:refresh, sections:sections, scrollTo:scrollToKey, select:function(){ select(null); } };
  refresh();
})();
