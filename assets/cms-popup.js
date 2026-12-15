/* Vinum Academicum – skočni prozor (akcija, obavijest…). Učitava se samo kad postoji uključen skočni prozor.
   Koristi ga i panel za pregled. Sav tekst se prikazuje kao običan tekst (bez HTML-a). */
(function(){
  if (window.VA_POPUP) return;
  var CSS =
    '.vap-ov{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:20px;opacity:0;transition:opacity .3s}' +
    '.vap-ov.is-in{opacity:1}' +
    '.vap{position:relative;width:min(560px,100%);max-height:92vh;overflow:auto;background:#fff;color:#1a1a1a;font-family:"DM Sans",Arial,sans-serif;text-align:center;box-shadow:0 30px 80px rgba(0,0,0,.4);transform:translateY(16px) scale(.98);transition:transform .35s}' +
    '.vap-ov.is-in .vap{transform:none}' +
    '.vap.vap-tamna{background:#111;color:#fff}.vap.vap-bordo{background:#5e1622;color:#fff}' +
    '.vap.vap-sirok{width:min(880px,100%);display:grid;grid-template-columns:1fr 1fr;text-align:left}' +
    '.vap-img{display:block;width:100%;max-height:340px;object-fit:cover;background:#e5e5e5}' +
    '.vap.vap-sirok .vap-img{height:100%;max-height:none;min-height:360px}' +
    '.vap-body{padding:38px 36px 36px}' +
    '.vap-kicker{font-size:12px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;opacity:.75;margin:0 0 12px}' +
    '.vap-title{font-size:clamp(44px,9vw,76px);font-weight:700;line-height:1;letter-spacing:-.03em;text-transform:uppercase;margin:0}' +
    '.vap-sub{font-size:clamp(18px,3vw,24px);font-weight:500;line-height:1.3;margin:14px 0 0;text-transform:uppercase;letter-spacing:-.01em}' +
    '.vap-text{font-size:16px;line-height:1.65;font-weight:400;margin:16px 0 0;opacity:.85;white-space:pre-line}' +
    '.vap-btn{display:inline-block;margin-top:26px;padding:17px 34px;background:#000;color:#fff;font-size:14px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;text-decoration:none;border:1px solid #000}' +
    '.vap-tamna .vap-btn,.vap-bordo .vap-btn{background:#fff;color:#000;border-color:#fff}' +
    '.vap-x{position:absolute;top:10px;right:10px;width:48px;height:48px;border:0;border-radius:50%;background:rgba(255,255,255,.92);color:#000;font-size:28px;line-height:48px;cursor:pointer;z-index:2;box-shadow:0 2px 8px rgba(0,0,0,.2)}' +
    '.vap-close-txt{display:block;margin:18px auto 0;background:none;border:0;color:inherit;opacity:.7;font:500 14px "DM Sans",Arial,sans-serif;text-decoration:underline;cursor:pointer}' +
    '.vap-note{font-size:12px;opacity:.6;margin-top:14px}' +
    /* zaštita od stilova stranice i panela (h2, p…) */
    '.vap .vap-title,.vap .vap-sub,.vap .vap-text,.vap .vap-kicker,.vap .vap-note{color:inherit!important;font-family:"DM Sans",Arial,sans-serif!important;background:none;border:0;padding:0}' +
    '.vap .vap-title{font-size:clamp(44px,9vw,76px)!important;font-weight:700!important;line-height:1!important;letter-spacing:-.03em!important;text-transform:uppercase!important;margin:0!important}' +
    '@media (max-width:700px){.vap.vap-sirok{grid-template-columns:1fr;text-align:center}.vap.vap-sirok .vap-img{min-height:0;max-height:260px}.vap-body{padding:30px 22px 26px}}';
  function el(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function safeUrl(u){ u = String(u || '').trim(); return /^(javascript|data|vbscript):/i.test(u.replace(/\s+/g, '')) ? '' : u; }
  var open = null;
  function close(){
    if (!open) return;
    var o = open; open = null;
    o.ov.classList.remove('is-in'); document.removeEventListener('keydown', o.key);
    setTimeout(function(){ o.ov.remove(); }, 300);
    if (o.prev && o.prev.focus) try { o.prev.focus(); } catch(e){}
  }
  function show(d, opts){
    d = d || {}; opts = opts || {};
    close();
    if (!document.getElementById('vap-css')){ var st = el('style'); st.id = 'vap-css'; st.textContent = CSS; document.head.appendChild(st); }
    var ov = el('div', 'vap-ov'), box = el('div', 'vap' + ({ tamna:' vap-tamna', bordo:' vap-bordo' }[d.tema] || '') + (d.slika && d.raspored === 'sirok' ? ' vap-sirok' : ''));
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', d.naslov || d.podnaslov || 'Obavijest');
    var x = el('button', 'vap-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Zatvori'); x.onclick = close; box.appendChild(x);
    if (d.slika){ var im = el('img', 'vap-img'); im.src = safeUrl(d.slika); im.alt = d.opis_slike || ''; box.appendChild(im); }
    var body = el('div', 'vap-body');
    if (d.oznaka) body.appendChild(el('p', 'vap-kicker', d.oznaka));
    if (d.naslov) body.appendChild(el('h2', 'vap-title', d.naslov));
    if (d.podnaslov) body.appendChild(el('p', 'vap-sub', d.podnaslov));
    if (d.tekst) body.appendChild(el('p', 'vap-text', d.tekst));
    if (d.gumb_tekst){
      var a = el('a', 'vap-btn', d.gumb_tekst), u = safeUrl(d.gumb_link) || '#';
      a.href = u; if (/^https?:/i.test(u) && u.indexOf(location.host) === -1){ a.target = '_blank'; a.rel = 'noopener'; }
      a.addEventListener('click', function(){ if (u === '#' || u.charAt(0) === '#') close(); });
      body.appendChild(a);
    }
    if (d.napomena) body.appendChild(el('p', 'vap-note', d.napomena));
    var c2 = el('button', 'vap-close-txt', 'Zatvori'); c2.type = 'button'; c2.onclick = close; body.appendChild(c2);
    box.appendChild(body); ov.appendChild(box);
    ov.addEventListener('click', function(e){ if (e.target === ov) close(); });
    var key = function(e){ if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', key);
    document.body.appendChild(ov);
    open = { ov:ov, key:key, prev:document.activeElement };
    requestAnimationFrame(function(){ ov.classList.add('is-in'); try { x.focus({ preventScroll:true }); } catch(e){} });
  }
  window.VA_POPUP = { show:show, close:close };
})();
