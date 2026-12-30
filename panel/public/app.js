// Infy Ajans Paneli — istemci (bağımlılıksız SPA)
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Bağlantılar yalnızca http(s), mailto, otpauth ya da panel içi yol olabilir (javascript: vb. engellenir)
const safeUrl = (u) => { const s = String(u ?? '').trim(); return /^(https?:|mailto:|otpauth:)/i.test(s) || /^\/(?!\/)/.test(s) || /^data:image\/(png|jpe?g|webp|gif);/i.test(s) ? s : '#'; };
// Satır içi olay işleyicisine veri: JSON + HTML kaçışı (tırnaklı değerler özniteliği bozamaz)
const jsAttr = (v) => esc(JSON.stringify(v));
const money = (n, c = 'TRY') => n == null ? '—' : new Intl.NumberFormat('tr-TR', { style: 'currency', currency: c, maximumFractionDigits: 2 }).format(n);
const numf = (n) => n == null || n === '' ? '—' : new Intl.NumberFormat('tr-TR').format(n);
const toast = (m, ms = 3000) => { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => (t.style.display = 'none'), ms); };
// Havuz listesi (/influencers, süzgeçsiz) birçok sayfada seçici olarak yüklenir: 60 sn bellekte tutulur, herhangi bir kayıt/silme isteğinde boşaltılır
const API_CACHE = new Map(); const API_CACHE_MS = 60000; const API_CACHEABLE = new Set(['/influencers']);
async function api(path, opts = {}) {
  const seq = RSEQ, isGet = !opts.method && !opts.body;
  if (!isGet) API_CACHE.clear();
  else if (API_CACHEABLE.has(path)) {
    const stale = () => seq !== RSEQ && !opts.keep; // bu arada başka sayfaya geçildiyse eski sayfa çizilmez
    let c = API_CACHE.get(path);
    if (!c || Date.now() - c.t >= API_CACHE_MS) { const p = (async () => { const r = await fetch('/api' + path); if (!r.ok) throw new Error('liste'); return r.json(); })(); c = { t: Date.now(), p }; API_CACHE.set(path, c); p.catch(() => API_CACHE.get(path) === c && API_CACHE.delete(path)); }
    try { const d = structuredClone(await c.p); return stale() ? new Promise(() => {}) : d; } catch { API_CACHE.delete(path); } // hata: aşağıdaki normal istek (oturum/hata mesajı) çalışır
  }
  const r = await fetch('/api' + path, { method: opts.method || (opts.body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/login') { renderLogin(); throw new Error('Oturum açın'); }
  if (r.status === 403 && d.must_change_pw) { renderPwChange(true); throw new Error(d.error); }
  if (r.status === 403 && d.must_setup_2fa) { renderTfaForce(); throw new Error(d.error); }
  // Bu arada başka sayfaya geçildiyse eski sayfanın okuma yanıtı bırakılır (eski sayfa yenisinin üstüne çizilmez)
  if (isGet && seq !== RSEQ && !opts.keep) return new Promise(() => {});
  if (!r.ok) { toast(d.error || 'Hata'); const e = new Error(d.error); e.data = d; e.status = r.status; throw e; }
  return d;
}
let RSEQ = 0;
const formData = (el) => Object.fromEntries(new FormData(el).entries());
const STAT = { taslak: 'Taslak', ic_kontrol: 'İç kontrol', marka_onayi: 'Marka onayı', revize: 'Revize', yayina_hazir: 'Yayına hazır', yayinda: 'Yayında' };
const ITEMS = { reels: 'Reels', story: 'Story', post: 'Post', tiktok: 'TikTok', youtube: 'YouTube', etkinlik: 'Etkinlik katılımı', collab: 'Collab paylaşım', reklam_hakki: 'Reklam kullanım hakkı', munhasirlik: 'Sektörel münhasırlık' };
const FIELD_TR = { name: 'Ad', platform: 'Platform', handle: 'Kullanıcı adı', url: 'Profil linki', followers: 'Takipçi', avg_views: 'Ortalama izlenme', er: 'Etkileşim oranı', nationality: 'Uyruk', gender: 'Cinsiyet', agency: 'Ajansı', list_budget: 'Bütçesi (alış / Barter)', list_budget_sell: 'Bütçesi (satış)', tax_status: 'Resmiyet durumu', city: 'Şehir', language: 'Dil', categories: 'Kategoriler', manager: 'Menajer', contact_email: 'E-posta', contact_phone: 'Telefon', reels_buy: 'Reels alış', reels_sell: 'Reels satış', story_buy: 'Story alış', story_sell: 'Story satış', tiktok_buy: 'TikTok alış', tiktok_sell: 'TikTok satış', youtube_buy: 'YouTube alış', youtube_sell: 'YouTube satış', currency: 'Para birimi', metric_source: 'Metrik kaynağı' };
// Kullanıcı adları her yerde profil bağlantısıdır (yeni sekmede açılır)
// Listelerde küçük profil fotoğrafı (yoksa baş harf); görseller tembel yüklenir
function avatar(i) { return i.photo_url ? `<img class="av" src="${esc(safeUrl(i.photo_url))}" alt="" loading="lazy" decoding="async">` : `<span class="av av0" aria-hidden="true">${esc(String(i.name || '?').replace(/^[^\p{L}\p{N}]+/u, '').charAt(0).toLocaleUpperCase('tr') || '?')}</span>`; }
// Kategori seçimi: havuzdaki kategorilerden işaretle + yeni kategori ekle; değer gizli input’ta virgülle (“Yemek, Seyahat”)
const catPicker = (name, cur) => `<div class="catpick" data-name="${name}" data-cur="${esc(cur || '')}"><input type="hidden" name="${name}" value="${esc(cur || '')}"><span class="muted">Kategoriler yükleniyor…</span></div>`;
async function mountCatPickers(root = document) {
  const boxes = [...root.querySelectorAll('.catpick:not([data-ready])')]; if (!boxes.length) return; boxes.forEach((b) => { b.dataset.ready = '1'; });
  let cats = []; try { cats = (await api('/influencer-categories', { keep: true })).map((c) => c.name); } catch {}
  for (const box of boxes) {
    const hid = box.querySelector('input[type=hidden]');
    const cur = String(box.dataset.cur || '').split(/[,;|/]+/).map((x) => x.trim()).filter(Boolean);
    const all = [...cats]; for (const c of cur) if (!all.some((x) => trNorm(x) === trNorm(c))) all.push(c);
    const sel = new Set(cur.map(trNorm));
    const chip = (c) => `<label class="cchip"><input type="checkbox" value="${esc(c)}" ${sel.has(trNorm(c)) ? 'checked' : ''}> ${esc(c)}</label>`;
    box.innerHTML = `<input type="hidden" name="${esc(box.dataset.name)}" value="${esc(hid.value)}"><div class="cchips">${all.map(chip).join('') || '<span class="muted">Henüz kategori yok</span>'}</div><div class="row" style="margin:6px 0 0;gap:6px"><input class="cnew" placeholder="Yeni kategori" aria-label="Yeni kategori" style="flex:1;min-width:120px"><button type="button" class="btn s">Ekle</button></div>`;
    const h = box.querySelector('input[type=hidden]'), chips = box.querySelector('.cchips');
    const sync = () => { h.value = [...chips.querySelectorAll('input:checked')].map((x) => x.value).join(', '); };
    chips.addEventListener('change', sync);
    const add = () => { const inp = box.querySelector('.cnew'); const v = inp.value.trim(); if (!v) return; const ex = [...chips.querySelectorAll('input')].find((x) => trNorm(x.value) === trNorm(v));
      if (ex) ex.checked = true; else { chips.querySelector('.muted')?.remove(); chips.insertAdjacentHTML('beforeend', `<label class="cchip"><input type="checkbox" value="${esc(v)}" checked> ${esc(v)}</label>`); } inp.value = ''; sync(); };
    box.querySelector('button').onclick = add; box.querySelector('.cnew').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  }
}
const profileUrl = (a) => { const h = String(a?.handle || '').replace(/^@+/, '').replace(/\/+$/, ''); if (!h) return ''; const p = a?.platform || 'instagram'; return p === 'tiktok' ? `https://www.tiktok.com/@${h}` : p === 'youtube' ? `https://www.youtube.com/@${h}` : p === 'instagram' ? `https://www.instagram.com/${h}/` : (a?.url || ''); };
const hlink = (a) => { const h = String(a?.handle || '').replace(/^@+/, '').replace(/\/+$/, ''); if (!h) return ''; const u = profileUrl(a); return u ? `<a class="hl" href="${esc(safeUrl(u))}" target="_blank" rel="noopener" title="${esc(a?.platform || 'instagram')} profilini aç">@${esc(h)}</a>` : '@' + esc(h); };
const blPill = (i) => i?.blacklisted ? `<span class="pill r" title="${esc(i.blacklist_reason || '')}">Kara liste</span>` : '';
// Seç ve sil: her liste kendi seçim kümesini tutar; silme sunucuda geçmişi bozan kayıtları atlar
const BSEL = {};
const bsSet = (k) => (BSEL[k] ||= new Set());
const bsBox = (k, id, label = '') => `<input type="checkbox" class="bsel" data-k="${k}" data-id="${esc(id)}" ${bsSet(k).has(String(id)) ? 'checked' : ''} onclick="event.stopPropagation()" onchange="A.bsToggle('${k}',this)" aria-label="${esc(label || 'Seç')}">`;
const bsAllBox = (k, ids) => `<input type="checkbox" class="bsall" data-k="${k}" ${ids.length && ids.every((i) => bsSet(k).has(String(i))) ? 'checked' : ''} onchange='A.bsAll("${k}",this,${jsAttr(ids.map(String))})' aria-label="Tümünü seç">`;
const bsBar = (k, noun) => `<div class="bsbar" data-k="${k}" ${bsSet(k).size ? '' : 'hidden'}><b><span class="bsn">${bsSet(k).size}</span> ${noun} seçili</b><button class="btn s" onclick="A.bsClear('${k}')">Seçimi temizle</button><button class="btn s danger" onclick="A.bsDel('${k}')">Seçilenleri sil</button></div>`;
let ME = null;
const can = (p) => ME?.user.perms.includes('*') || ME?.user.perms.includes(p);
window.A = {};
A.reload = () => route();
// Satır içi olay işleyicileri (onclick="…") modül kapsamını göremez; kullandıkları yardımcıları dışa aç
queueMicrotask(() => Object.assign(window, { $, renderProposalEditor, route }));

function renderLogin() {
  $('#app').innerHTML = `<form class="login card" id="lf"><img src="/infy-logo.png" alt="Infy" class="logo-img"><h1 style="margin:0 0 4px;font-size:18px;color:var(--m)">Ajans Paneli</h1>
  <input name="email" type="email" placeholder="E-posta" required autocomplete="username"><input name="password" type="password" placeholder="Şifre" required autocomplete="current-password">
  <input name="code" id="lcode" placeholder="Doğrulama kodu (6 hane)" inputmode="numeric" autocomplete="one-time-code" style="display:none">
  <button class="btn p">Giriş yap</button><div id="lerr" class="muted"></div></form>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault(); const f = formData(e.target); if (!f.code) delete f.code;
    const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) return boot();
    if (d.need_2fa) { $('#lcode').style.display = ''; $('#lcode').focus(); }
    $('#lerr').textContent = d.error || 'Giriş yapılamadı';
  };
}
// Yeni sürüm yayınlanınca açık sekmeye “Yenile” çubuğu (sekmeye dönünce ve 10 dakikada bir kontrol)
let UIV = null;
async function uiVersionCheck() {
  try { const r = await fetch('/api/version', { cache: 'no-store' }).then((x) => x.json()); if (!UIV) { UIV = r.ui; return; }
    if (r.ui && r.ui !== UIV && !document.getElementById('uiNew')) { const d = document.createElement('div'); d.id = 'uiNew'; d.className = 'uinew'; d.setAttribute('role', 'status');
      d.innerHTML = 'Panel güncellendi: yeni özellikler için sayfayı yenile. <button class="btn p s" onclick="location.reload()">Yenile</button>'; document.body.appendChild(d); } } catch { /* çevrimdışı */ }
}
uiVersionCheck(); setInterval(uiVersionCheck, 10 * 60e3); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') uiVersionCheck(); });
async function boot() { ME = await api('/me'); if (ME.user.must_change_pw) return renderPwChange(true); if (ME.user.must_setup_2fa) return renderTfaForce(); window.onhashchange = route; route(); }

function shell(active, html) {
  // İş akışına göre gruplanmış menü
  const G = [
    ['Günlük iş', [['today', 'Bugün'], ...(can('agents.use') ? [['office', 'Sanal Yönetim']] : [['ask', 'Infy’ye sor']]), ['tasks', 'Yapılacaklar'], ['calendar', 'İçerik takvimi'], ['mail', 'Mail']]],
    ['Satış', [['brands', 'Markalar'], ['influencers', 'Influencer havuzu'], ['shortlists', 'Kısa listeler'], ['quotes', 'Teklifler'], ['watch', 'Marka / profil inceleme'], ...(can('agents.use') ? [] : [['assistant', 'Infy Asistan']])]], // sahipte asistan işi Sanal Yönetim’de (Echo); brief/mailden teklif ekranı marka ve mail sayfalarından açılır
    ['Kampanya', [['campaigns', 'Kampanyalar'], ['shoots', 'Çekim takvimi'], ['posts', 'Paylaşım takvimi'], ['reports', 'Raporlar']]],
    ...(can('finance.r') || can('inf.cost') ? [['Finans', [...(can('finance.r') ? [['finance', 'Finans']] : []), ...(can('finance.r') ? [['cash', 'Kasa ve Bankalar'], ['receivables', 'Tahsilat takibi']] : []), ...(can('finance.r') && can('inf.cost') ? [['profit', 'Kârlılık']] : []), ...(can('finance.r') && can('inf.cost') ? [['ledger', 'Gelir / Gider']] : []), ...(can('inf.cost') ? [['payables', 'Influencer ödemeleri']] : [])]]] : []),
    ['Hukuk', [...(can('brand.w') || can('inf.w') ? [['legal', 'Sözleşmeler']] : []), ['rights', 'Kullanım hakları']]],
    ['Ayarlar', [['integrations', 'Entegrasyonlar'], ['claude', 'Claude bağlantısı'], ['security', 'Güvenlik'], ...(can('team.view') ? [['audit', 'İşlem geçmişi']] : []), ...(ME?.user?.role === 'owner' || ME?.role === 'owner' ? [['system', 'Sistem durumu']] : [])]],
  ];
  const flat = G.flatMap(([, items]) => items);
  const title = (flat.find(([k]) => k === active) || [, ''])[1];
  // Mobil: alt sekme çubuğu (en sık kullanılanlar) + soldan açılan tam menü
  const tabs = [['today', 'Bugün', 'home'], ['tasks', 'Yapılacaklar', 'check'], ['campaigns', 'Kampanyalar', 'flag'], ['quotes', 'Teklifler', 'doc']];
  const tabbar = `<div class="tabbar" role="navigation" aria-label="Kısayollar">${tabs.map(([k, t, i]) => `<a href="#/${k}" class="${active === k ? 'on' : ''}" ${active === k ? 'aria-current="page"' : ''}>${ICON[i]}<span>${t}</span></a>`).join('')}<button type="button" onclick="A.navOpen()" aria-label="Tüm menü" aria-controls="sidenav" class="${tabs.some(([k]) => k === active) ? '' : 'on'}">${ICON.menu}<span>Menü</span></button></div>`;
  const back = navBackTarget(); const par = navParent();
  const mbar = `<header class="mbar">${back ? `<button type="button" class="mback" onclick="A.back()" aria-label="Geri">${ICON.back}</button>` : ''}<button type="button" class="mmenu" onclick="A.navOpen()" aria-label="Menüyü aç" aria-controls="sidenav">${ICON.menu}</button><a class="mlogo" href="#/today"><img src="/infy-logo-white.png" alt="Infy"></a><span class="mtitle">${esc(title)}</span><button type="button" class="bell" onclick="A.notifOpen(this)" aria-label="Bildirimler" aria-haspopup="dialog">${ICON.bell}<span class="bdot" hidden></span></button></header>`;
  $('#app').innerHTML = `${mbar}<div class="layout"><div class="nscrim" onclick="A.navClose()"></div><nav id="sidenav" class="side" aria-label="Ana menü"><button type="button" class="nclose" onclick="A.navClose()" aria-label="Menüyü kapat">×</button><div class="navtop"><a class="logo" href="#/today"><img src="/infy-logo-white.png" alt="Infy"></a><button type="button" class="bell" onclick="A.notifOpen(this)" aria-label="Bildirimler" aria-haspopup="dialog">${ICON.bell}<span class="bdot" hidden></span></button></div>${G.map(([g, items]) => `<div class="grp">${g}</div>${items.map(([k, t]) => `<a href="#/${k}" class="${active === k ? 'on' : ''}" ${active === k ? 'aria-current="page"' : ''}>${t}</a>`).join('')}`).join('')}
  <div class="foot"><select aria-label="Çalışma alanı" onchange="A.ws(this.value)">${ME.workspaces.map((w) => `<option value="${w.id}" ${w.id === ME.ws.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select><div class="who">${esc(ME.user.name)}</div>${ME.user.name.toLocaleLowerCase('tr') !== ME.user.role_tr.toLocaleLowerCase('tr') ? `<div>${esc(ME.user.role_tr)}</div>` : ''}<a href="#" onclick="A.logout();return false">Çıkış yap</a></div></nav>
  <main><div class="hnav" role="navigation" aria-label="Sayfa gezinmesi"><button type="button" class="hb" onclick="A.back()" ${back ? '' : 'disabled'} aria-label="Geri" title="Geri (Alt+←)">${ICON.back}<span>Geri</span></button><button type="button" class="hb" onclick="A.fwd()" ${NAV_I < NAV.max ? '' : 'disabled'} aria-label="İleri" title="İleri (Alt+→)">${ICON.fwd}</button>${par ? `<a class="hcrumb" href="${par[0]}">${esc(par[1])}</a>` : ''}</div>${ME.ws.is_demo ? '<div class="warn">Demo çalışma alanındasın. Buradaki örnek veriler gerçek kayıtlardan ayrı tutulur.</div>' : ''}${html}</main></div>`;
  $('#app').insertAdjacentHTML('beforeend', tabbar);
  wrapTables($('main'));
  paintBell();
  if (document.querySelector('.cvst')) setTimeout(() => A.cvRefresh(), 0);
  if (FIN_LABEL[active] && (can('finance.r') || can('inf.cost'))) setTimeout(() => finSyncMount(active), 0); // tüm finans sekmelerinde Paraşüt’ten güncelle
  const tabOn = $('.tabs a.on'); if (tabOn) tabOn.parentElement.scrollLeft = tabOn.offsetLeft - 16;
  if (!ROUTING) window.scrollTo(0, 0); // gezinmede kaydırma konumunu route() ayarlar (geri gelince kalınan yer)
}
const ICON = {
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="m8 12.5 3 3 5.5-6"/></svg>',
  flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4m0 0h11l-2 4 2 4H5"/></svg>',
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M8.5 13h7M8.5 17h5"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  fwd: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/></svg>',
};
// Geniş tablolar dar ekranda sayfayı taşırmasın: kendi yatay kaydırma kutusuna alınır
function wrapTables(root) {
  if (!root) return;
  for (const t of root.querySelectorAll('table')) {
    const p = t.parentElement;
    if (p.classList.contains('scroll') || p.classList.contains('tw')) continue;
    const w = document.createElement('div'); w.className = 'tw'; p.insertBefore(w, t); w.appendChild(t);
  }
}
new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && (n.tagName === 'TABLE' || n.querySelector?.('table'))) wrapTables(n.tagName === 'TABLE' ? n.parentElement : n); })
  .observe(document.getElementById('app'), { childList: true, subtree: true });
new MutationObserver(() => { if (document.querySelector('.catpick:not([data-ready])')) mountCatPickers(); }).observe(document.body, { childList: true, subtree: true }); // kategori seçicileri
A.navOpen = () => { document.body.classList.add('navopen'); $('#sidenav')?.querySelector('a.on, a')?.focus({ preventScroll: true }); };
A.navClose = () => document.body.classList.remove('navopen');
addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('navopen')) A.navClose(); });
addEventListener('hashchange', () => A.navClose());
A.ws = async (id) => { await api('/workspace', { body: { ws: id } }); ME = await api('/me'); route(); };
A.logout = async () => { await api('/logout', { body: {} }); renderLogin(); };

// ---------- Sayfalar arası gezinme ----------
// Her geçmiş kaydına sıra no (history.state.navI) verilir: geri/ileri ile gelince kalınan kaydırma konumu geri yüklenir,
// aynı sayfanın yenilenmesi (kaydet, sürükle vb.) sayfayı başa atmaz, yeni sayfa baştan açılır.
const NAV = (() => { try { return { max: 0, scroll: {}, ...JSON.parse(sessionStorage.infyNav || '{}') }; } catch { return { max: 0, scroll: {} }; } })();
let NAV_I = 0, ROUTING = false, ROUTE_PAGE = { page: '', id: '' };
const navSave = () => { try { const k = Object.keys(NAV.scroll).map(Number).sort((a, b) => a - b); for (const x of k.slice(0, -80)) delete NAV.scroll[x]; sessionStorage.infyNav = JSON.stringify(NAV); } catch { /* gizli sekme */ } };
// Detay sayfalarının üst listesi: geçmiş yoksa (bağlantıyla doğrudan açıldıysa) Geri buraya döner
const NAV_PARENT = { import: ['#/influencers', 'Influencer havuzu'], quote: ['#/quotes', 'Teklifler'], proposal: ['#/quotes?tur=sunum', 'PDF sunumlar'], brand: ['#/brands', 'Markalar'], influencer: ['#/influencers', 'Influencer havuzu'], shortlist: ['#/shortlists', 'Kısa listeler'],
  campaign: ['#/campaigns', 'Kampanyalar'], report: ['#/reports', 'Raporlar'], 'report-new': ['#/reports', 'Raporlar'], 'shoot-plan': ['#/shoots', 'Çekim takvimi'], ledger: ['#/finance', 'Finans'] };
function navParent() {
  const { page, id } = ROUTE_PAGE;
  if ((page === 'brands' || page === 'influencers') && id) return [`#/${page}`, page === 'brands' ? 'Markalar' : 'Influencer havuzu'];
  if (page === 'watch' && id) return ['#/watch', 'Marka / profil inceleme'];
  if (page === 'office' && id) return ['#/office', 'Sanal Yönetim'];
  return NAV_PARENT[page] || null;
}
try { history.scrollRestoration = 'manual'; } catch { /* eski tarayıcı */ }
addEventListener('pagehide', () => { if (NAV_I) { NAV.scroll[NAV_I] = Math.round(scrollY); navSave(); } });
const navBackTarget = () => (NAV_I > 1 ? 'history' : navParent() ? 'parent' : null);
A.back = () => { if (NAV_I > 1) history.back(); else { const p = navParent(); location.hash = p ? p[0] : '#/today'; } };
A.fwd = () => { if (NAV_I < NAV.max) history.forward(); };
function routeBar(on) { let b = document.getElementById('rbar'); if (!b) { b = document.createElement('div'); b.id = 'rbar'; b.setAttribute('aria-hidden', 'true'); document.body.appendChild(b); } b.className = on ? 'on' : ''; }
// Aynı sayfanın menü/sekme bağlantısına yeniden dokununca sayfa başına kayar
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="#/"]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  if (a.getAttribute('href') === location.hash) { e.preventDefault(); A.navClose(); window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
});
// Ana ekrandan açılan uygulamada (tarayıcı düğmesi yok) kenardan kaydırma: soldan → geri, sağdan → ileri
(() => {
  const standalone = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  let sw = null;
  addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || !standalone() || document.body.classList.contains('navopen') || TDRAG) return;
    const t = e.touches[0]; const edge = t.clientX <= 24 ? 'l' : t.clientX >= innerWidth - 24 ? 'r' : null;
    if (!edge || (edge === 'l' ? !navBackTarget() : NAV_I >= NAV.max)) return;
    sw = { edge, x: t.clientX, y: t.clientY, el: null };
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (!sw) return; const t = e.touches[0]; const dx = (t.clientX - sw.x) * (sw.edge === 'l' ? 1 : -1), dy = Math.abs(t.clientY - sw.y);
    if (dy > 60 && dy > dx) { sw.el?.remove(); sw = null; return; }
    if (!sw.el && dx > 12) { sw.el = document.createElement('div'); sw.el.className = 'swipe ' + sw.edge; sw.el.innerHTML = sw.edge === 'l' ? ICON.back : ICON.fwd; document.body.appendChild(sw.el); }
    if (sw.el) { const k = Math.min(1, dx / 90); sw.el.style.setProperty('--k', k); sw.el.classList.toggle('go', dx >= 90); }
  }, { passive: true });
  const end = (e) => {
    if (!sw) return; const s = sw; sw = null; s.el?.remove();
    const t = e.changedTouches?.[0]; if (!t || e.type === 'touchcancel') return;
    const dx = (t.clientX - s.x) * (s.edge === 'l' ? 1 : -1);
    if (dx >= 90 && Math.abs(t.clientY - s.y) < 70) (s.edge === 'l' ? A.back : A.fwd)();
  };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
})();

async function route() {
  const [hashPath, hashQs] = location.hash.split('?');
  const [, page, id, sub] = hashPath.split('/');
  const qs = Object.fromEntries(new URLSearchParams(hashQs || ''));
  const seq = ++RSEQ; const prevI = NAV_I;
  let i = history.state?.navI;
  const fresh = typeof i !== 'number';
  if (fresh) { i = (prevI || 0) + 1; NAV.max = i; try { history.replaceState({ ...(history.state || {}), navI: i }, ''); } catch { /* */ } }
  if (prevI && prevI !== i) NAV.scroll[prevI] = Math.round(scrollY); // ayrılınan sayfanın konumu
  const keepY = prevI === i ? scrollY : null; // aynı sayfa yenileniyor
  NAV_I = i; ROUTE_PAGE = { page: page || 'today', id: id || '' }; navSave();
  const slow = setTimeout(() => seq === RSEQ && routeBar(true), 150);
  ROUTING = true;
  const P = PAGES();
  try { await (P[page] || today)(id, sub, qs); } catch (e) { console.error(e); }
  finally {
    clearTimeout(slow);
    if (seq === RSEQ) {
      ROUTING = false; routeBar(false);
      const y = keepY ?? (fresh ? 0 : NAV.scroll[i] || 0);
      window.scrollTo(0, y);
      // Uzun sayfa geç doluyorsa (görseller, ek veriler) bir kez daha dene
      if (y > 0 && Math.abs(scrollY - y) > 4) setTimeout(() => { if (seq === RSEQ) window.scrollTo(0, y); }, 300);
    }
  }
}
// Sayfa adı → çizim işlevi (işlevler aşağıda tanımlı; çağrı anında çözülür)
const PAGES = () => ({ today, watch: watchPage, tasks: tasksPage, proposals: (a, b, qs) => quotes(a, b, { ...qs, tur: 'sunum' }), proposal: proposalPage, assistant: assistantPage, mail, brands, brand, influencers, influencer, import: importPage, shortlists, shortlist, quotes, quote, campaigns, campaign, finance, integrations, audit, calendar: calendarPage, shoots: shootsPage, 'shoot-plan': shootPlanPage, legal: legalPage, posts: postsPage, rights: rightsPage, payables: payablesPage, cash: cashPage, receivables: receivablesPage, profit: profitPage, ledger: ledgerPage, security: securityPage, system: systemPage , reports, report, 'report-new': reportNew, claude: claudePage, ask: askPage, office: officePage});

const TSTAT_TR = { yapilacak: 'Yapılacak', yapiliyor: 'Yapılıyor', yapildi: 'Yapıldı' };
function archiveCountdown(completedAt) {
  if (!completedAt) return '7 gün sonra arşivlenir';
  const left = Math.max(0, Math.ceil((new Date(completedAt).getTime() + 7 * 864e5 - Date.now()) / 864e5));
  return left <= 0 ? 'Arşivlenmek üzere' : `${left} gün sonra arşivlenir`;
}
let EDIT_TASK_ID = null;
function renderTaskBoard(todo, inProgress, done, archived = null, opts = {}) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const cols = [['yapilacak', 'Yapılacak', todo], ['yapiliyor', 'Yapılıyor', inProgress], ['yapildi', 'Yapıldı', done]];
  const card = (t, st) => {
    const subs = t.subitems || [];
    const subDone = subs.filter((s) => s.done).length;
    if (EDIT_TASK_ID === t.id && can('task.w')) {
      return `<form class="card" onsubmit="A.taskSave(event,${t.id})" style="display:flex;flex-direction:column;gap:6px">
        <input name="title" value="${esc(t.title)}" required placeholder="Görev başlığı">
        <div class="row" style="margin:0"><select name="status" style="flex:1">${Object.entries(TSTAT_TR).map(([k, v]) => `<option value="${k}" ${k === st ? 'selected' : ''}>${v}</option>`).join('')}</select><input type="date" name="due_date" value="${esc(t.due_date || '')}"></div>
        <div class="row" style="margin:0"><button class="btn p s">Kaydet</button><button type="button" class="btn s" onclick="A.taskEdit(null)">Vazgeç</button></div>
      </form>`;
    }
    return `<div class="card tcard" data-id="${t.id}">
    <div style="font-weight:600;display:flex;align-items:center;gap:6px">${can('task.w') ? `<button type="button" class="dh" aria-label="Sürükleyerek taşı: ${esc(t.title)}" title="Sürükleyerek taşı (klavyede ok tuşları)"><svg viewBox="0 0 12 18" aria-hidden="true"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="15" r="1.6"/></svg></button>` : ''}<span class="grow">${t.campaign_id && !opts.hideCampaign ? `<a href="#/campaign/${t.campaign_id}/tasks">${esc(t.title)}</a>` : esc(t.title)}</span>${subs.length ? `<span class="pill ${subDone === subs.length ? 'g' : ''}">${subDone}/${subs.length}</span>` : ''}</div>
    <div class="muted" style="margin:4px 0">
      ${t.campaign && !opts.hideCampaign ? `<span class="pill">${esc(t.campaign)}</span> ` : ''}${t.deliverable_id ? `<span class="pill">içerik #${t.deliverable_id}</span> ` : ''}
      ${t.due_date ? `<span class="${st !== 'yapildi' && t.due_date < todayStr ? 'pill r' : ''}" style="white-space:nowrap">${esc(t.due_date)}</span>` : ''}
    </div>
    ${st === 'yapildi' ? `<div class="muted" style="margin-bottom:4px">⏱ ${archiveCountdown(t.completed_at)}</div>` : ''}
    <div class="sublist">
      ${subs.map((s) => `<div class="subitem ${s.done ? 'done' : ''}"><input type="checkbox" ${s.done ? 'checked' : ''} ${can('task.w') ? `onchange="A.subToggle(${s.id},this.checked)"` : 'disabled'}><span class="grow">${esc(s.title)}</span>${can('task.w') ? `<button type="button" class="btn s" style="padding:0 5px" title="Düzenle" onclick="A.subEdit(${s.id},${JSON.stringify(s.title)})">✎</button><button type="button" class="btn s" style="padding:0 5px" title="Sil" onclick="A.subDel(${s.id})">×</button>` : ''}</div>`).join('')}
      ${can('task.w') ? `<form class="subform" onsubmit="A.subAdd(event,${t.id})"><input name="title" placeholder="+ Alt madde ekle…" required><button class="btn s">+</button></form>` : ''}
    </div>
    ${can('task.w') ? `<div class="row" style="margin:4px 0 0"><select onchange="A.taskStatus(${t.id},this.value)" style="padding:3px 6px;font-size:12px">${Object.entries(TSTAT_TR).map(([k, v]) => `<option value="${k}" ${k === st ? 'selected' : ''}>${v}</option>`).join('')}</select><span class="grow"></span><button type="button" class="btn s" onclick="A.taskEdit(${t.id})">Düzenle</button><button type="button" class="btn s" onclick="A.taskDel(${t.id})">Sil</button></div>` : ''}
  </div>`;
  };
  const archOpen = sessionStorage.taskArch === '1';
  const archHtml = Array.isArray(archived) ? `<div id="tarch" class="tarch" ${archOpen ? '' : 'hidden'}><h3>Arşiv <span class="pill">${archived.length}</span></h3>
    ${archived.length ? `<table><tr><th>Görev</th><th>Tamamlandı</th><th>Arşivlendi</th><th></th></tr>
    ${archived.map((t) => `<tr><td>${esc(t.title)}${t.campaign && !opts.hideCampaign ? ` <span class="pill">${esc(t.campaign)}</span>` : ''}</td><td>${t.completed_at ? new Date(t.completed_at).toLocaleDateString('tr-TR') : ''}</td><td>${t.archived_at ? new Date(t.archived_at).toLocaleDateString('tr-TR') : ''}</td><td>${can('task.w') ? `<button class="btn s" onclick="A.taskRestore(${t.id})">Geri al</button> <button class="btn s" onclick="A.taskDel(${t.id})">Sil</button>` : ''}</td></tr>`).join('')}</table>` : '<div class="muted">Arşivde madde yok. Yapıldı bölümünde 7 günü dolan maddeler buraya taşınır.</div>'}</div>` : '';
  const more = taskMoreState();
  const colCards = (items, k) => {
    const open = more[k]; const extra = items.length - TASK_LIMIT;
    const html = items.map((t, i) => { const c = card(t, k); return i < TASK_LIMIT || open || EDIT_TASK_ID === t.id ? c : c.replace(/^<(div|form) class="card/, '<$1 hidden class="card'); }).join('');
    return html + (extra > 0 ? `<button type="button" class="tmore" onclick="A.taskMore('${k}',this)" aria-expanded="${open ? 'true' : 'false'}">${open ? 'Daha az göster' : `Devamını gör <b>${extra}</b> madde`}</button>` : '');
  };
  return `<div class="board3" data-dnd="1">${cols.map(([k, title, items]) => `<div class="col" data-status="${k}"><h3>${title} <span class="pill ${k === 'yapildi' ? 'g' : k === 'yapiliyor' ? 'w' : ''}">${items.length}</span></h3>${items.length ? colCards(items, k) : '<div class="muted empty">Madde yok</div>'}</div>`).join('')}</div>
  <div class="row"><span class="muted grow">Yapıldı bölümüne alınan maddeler 7 gün sonra otomatik olarak arşivlenir.${can('task.w') ? ' Sırayı ve bölümü değiştirmek için maddeyi ⠿ tutamacından sürükleyin.' : ''}</span>${Array.isArray(archived) ? `<button type="button" class="btn s" onclick="A.archToggle(this)" aria-expanded="${archOpen}" aria-controls="tarch">${archOpen ? 'Arşivi kapat' : `Arşiv (${archived.length})`}</button>` : ''}</div>${archHtml}`;
}
// Uzun bölümler kısaltılır: ilk TASK_LIMIT madde görünür, kalanı "Devamını gör" ile açılır (açık/kapalı sekme boyunca hatırlanır)
const TASK_LIMIT = 7;
const taskMoreState = () => { try { return JSON.parse(sessionStorage.taskMore || '{}'); } catch { return {}; } };
A.taskMore = (k, btn) => {
  const col = btn.closest('.col'); const m = taskMoreState(); const open = !m[k]; m[k] = open; try { sessionStorage.taskMore = JSON.stringify(m); } catch { /* */ }
  const cards = [...col.querySelectorAll(':scope > .card')];
  cards.forEach((c, i) => { c.hidden = !open && i >= TASK_LIMIT; });
  btn.setAttribute('aria-expanded', String(open));
  btn.innerHTML = open ? 'Daha az göster' : `Devamını gör <b>${cards.length - TASK_LIMIT}</b> madde`;
  if (open) cards[TASK_LIMIT]?.querySelector('button, input, a')?.focus({ preventScroll: true });
  else if (col.getBoundingClientRect().top < 0) col.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
};
A.archToggle = (btn) => {
  const box = $('#tarch'); if (!box) return;
  const open = box.hidden; box.hidden = !open; sessionStorage.taskArch = open ? '1' : '0';
  btn.setAttribute('aria-expanded', String(open)); btn.textContent = open ? 'Arşivi kapat' : `Arşiv (${box.querySelectorAll('tr').length ? box.querySelectorAll('tr').length - 1 : 0})`;
  if (open) box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
};

// ---------- Yapılacaklar: sürükle-bırak (fare + dokunmatik, Pointer Events) ----------
let TDRAG = null;
const taskCol = (el) => el?.closest?.('.board3[data-dnd] .col');
async function saveTaskOrder(col, movedFrom) {
  const status = col.dataset.status;
  const ids = [...col.querySelectorAll(':scope > .tcard')].map((c) => +c.dataset.id);
  col.querySelector(':scope > .empty')?.remove();
  try {
    await api('/tasks/reorder', { body: { status, ids } });
    if (movedFrom !== status) { toast(status === 'yapildi' ? 'Yapıldı — 7 gün sonra otomatik arşivlenecek' : `${TSTAT_TR[status]} bölümüne taşındı`); route(); }
  } catch { route(); }
}
document.addEventListener('pointerdown', (e) => {
  const h = e.target.closest?.('.board3[data-dnd] .dh');
  if (!h || e.button !== 0) return;
  e.preventDefault();
  const card = h.closest('.tcard'); const r = card.getBoundingClientRect();
  const ph = document.createElement('div'); ph.className = 'tph'; ph.style.height = r.height + 'px';
  card.after(ph);
  card.classList.add('dragging');
  Object.assign(card.style, { width: r.width + 'px', left: r.left + 'px', top: r.top + 'px' });
  TDRAG = { card, ph, dx: e.clientX - r.left, dy: e.clientY - r.top, from: taskCol(ph).dataset.status, h, pid: e.pointerId };
  try { h.setPointerCapture(e.pointerId); } catch { /* bazı tarayıcılar */ }
});
document.addEventListener('pointermove', (e) => {
  if (!TDRAG || e.pointerId !== TDRAG.pid) return;
  const { card, ph } = TDRAG;
  card.style.left = e.clientX - TDRAG.dx + 'px'; card.style.top = e.clientY - TDRAG.dy + 'px';
  const col = taskCol(document.elementFromPoint(e.clientX, e.clientY));
  if (col) {
    const cards = [...col.querySelectorAll(':scope > .tcard:not(.dragging):not([hidden])')];
    const before = cards.find((c) => { const b = c.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; })
      || col.querySelector(':scope > .tcard[hidden]:not(.dragging), :scope > .tmore');
    if (before) { if (ph.nextElementSibling !== before) col.insertBefore(ph, before); }
    else if (ph.parentElement !== col || ph !== col.lastElementChild) col.appendChild(ph);
  }
  // Kenara gelince sayfayı (mobilde) ve yatay panoyu kaydır
  const edge = 70;
  if (e.clientY < edge) scrollBy(0, -12); else if (e.clientY > innerHeight - edge - 60) scrollBy(0, 12);
});
const endTaskDrag = (e) => {
  if (!TDRAG || e.pointerId !== TDRAG.pid) return;
  const { card, ph, from } = TDRAG; TDRAG = null;
  card.classList.remove('dragging'); card.removeAttribute('style');
  ph.replaceWith(card);
  if (e.type === 'pointercancel') return route();
  saveTaskOrder(taskCol(card), from);
};
document.addEventListener('pointerup', endTaskDrag);
document.addEventListener('pointercancel', endTaskDrag);
// Klavye: ↑/↓ bölüm içinde, ←/→ komşu bölüme taşır
document.addEventListener('keydown', (e) => {
  const h = e.target.closest?.('.board3[data-dnd] .dh');
  if (!h || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  const card = h.closest('.tcard'); const col = taskCol(card); const from = col.dataset.status;
  if (e.key === 'ArrowUp') { const p = card.previousElementSibling; if (p?.classList.contains('tcard')) p.before(card); else return; }
  else if (e.key === 'ArrowDown') { const n = card.nextElementSibling; if (n?.classList.contains('tcard') && !n.hidden) n.after(card); else return; }
  else {
    const cols = [...col.parentElement.children]; const target = cols[cols.indexOf(col) + (e.key === 'ArrowLeft' ? -1 : 1)];
    if (!target) return; const first = target.querySelector(':scope > .tcard'); if (first) first.before(card); else target.appendChild(card);
  }
  h.focus(); saveTaskOrder(taskCol(card), from);
});

// ---------- Yapılacaklar ----------
async function tasksPage() {
  const [d, camps] = await Promise.all([api('/tasks?scope=team'), api('/campaigns')]);
  shell('tasks', `<div class="row"><h1 class="grow">Yapılacaklar</h1></div>
  ${can('task.w') ? `<form class="row card" id="ntg"><input name="title" placeholder="Yeni görev…" required class="grow"><select name="status">${Object.entries(TSTAT_TR).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><select name="campaign_id"><option value="">Kampanya (opsiyonel)</option>${camps.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select><input type="date" name="due_date"><button class="btn p">+ Ekle</button></form>` : ''}
  ${renderTaskBoard(d.todo, d.in_progress, d.done, d.archived)}`);
  $('#ntg') && ($('#ntg').onsubmit = async (e) => { e.preventDefault(); const f = formData(e.target); await api('/tasks', { body: { ...f, campaign_id: f.campaign_id ? +f.campaign_id : null } }); toast('Görev eklendi'); route(); });
}

// ---------- Bugün ----------
async function today() {
  const [d, brief] = await Promise.all([api('/today?scope=team'), api('/briefing').catch(() => null)]);
  const list = (title, items, fn, empty = 'Kayıt yok') => `<div class="card"><h3>${title} <span class="pill">${items?.length ?? 0}</span></h3>${items?.length ? items.map(fn).join('') : `<div class="muted">${empty}</div>`}</div>`;
  const task = (t) => `<div class="row"><select onchange="A.taskStatus(${t.id},this.value)" style="padding:2px 4px;font-size:11px">${Object.entries(TSTAT_TR).map(([k, v]) => `<option value="${k}" ${k === (t.status || 'yapilacak') ? 'selected' : ''}>${v}</option>`).join('')}</select><a href="${t.campaign_id ? '#/campaign/' + t.campaign_id + '/tasks' : '#/tasks'}" class="grow">${esc(t.title)}</a><span class="muted">${esc(t.due_date || '')}</span></div>`;
  const del = (x) => `<div><a href="#/campaign/${x.campaign_id}/deliv">${esc(x.influencer)} · ${ITEMS[x.type] || x.type}</a> <span class="pill">${STAT[x.status]}</span> <span class="muted">${esc(x.campaign)} ${esc(x.publish_date || x.usage_end || '')}</span></div>`;
  const fin = (f) => `<div><a href="#/campaign/${f.campaign_id}/finance">${esc(f.campaign || f.category)}</a> — ${money(f.amount, f.currency)} <span class="muted">vade ${esc(f.due_date)}</span></div>`;
  shell('today', `<div class="row"><h1 class="grow">Bugün · ${new Date().toLocaleDateString('tr-TR', { dateStyle: 'full' })}</h1>
  <a class="btn" href="#/tasks">Tüm yapılacaklar</a></div>
  ${brief ? briefCardHtml(brief) : ''}
  <h2>Yapılacaklar panosu</h2>
  ${renderTaskBoard(d.tasks_todo || [], d.tasks_in_progress || [], d.tasks_done || [])}
  <h2>Günlük özet</h2>
  <div class="cards">${list('Yaklaşan paylaşımlar (7 gün)', d.posts || [], (p) => `<div class="row" style="margin:4px 0"><span class="nw"><b>${esc(shootDay(p.date, true))}</b> ${esc(p.time || '')}</span><span class="grow">${esc(p.handle ? '@' + p.handle : p.influencer || p.title || '')} · ${esc(p.type_tr)}${p.brand ? ' · ' + esc(p.brand) : ''}</span></div>`, 'Önümüzdeki 7 günde planlı paylaşım yok')}${list('Yaklaşan çekimler (7 gün)', d.shoots, (s) => `<div class="row" style="margin:4px 0"><span class="nw"><b>${esc(shootDay(s.date, true))}</b> ${esc(s.start_time || '')}</span><span class="grow">${esc(s.handle ? '@' + s.handle : s.influencer || s.title || '')}${s.brand ? ' · ' + esc(s.brand) : ''}${s.location ? ` <span class="muted">${esc(s.location)}</span>` : ''}</span></div>`, 'Önümüzdeki 7 günde çekim yok')}${list('Bugün son gün', d.due_today, task)}${list('Geciken görevler', d.overdue, task)}
  <div class="card"><h3>Cevap bekleyen mailler</h3>${d.mail.connected ? `<p><span class="pill g">Bağlı</span> ${esc(d.mail.email)}</p><a class="btn p s" href="#/mail">Son 10 mail zincirini aç</a>` : `<div class="warn">${esc(d.mail.message)}</div><a href="#/integrations">Ayarlar › Entegrasyonlar</a>`}</div>
  ${list('Onay bekleyen içerikler', d.awaiting_approval, del)}${list('Yaklaşan yayınlar (7 gün)', d.upcoming_publish, del)}
  ${list('Kullanım hakkı bitiyor (14 gün)', d.rights_expiring, del)}${list('Geciken içerikler', d.late_deliverables, (x) => `<div><a href="#/campaign/${x.campaign_id}/deliv">${esc(x.influencer)} · ${ITEMS[x.type] || x.type}</a> <span class="pill r">${STAT[x.status]}</span> <span class="muted">${esc(x.campaign)} ${esc(x.due_date || x.publish_date || '')}</span></div>`, 'Geciken içerik yok')}
  ${d.payables_due ? list('Influencer ödemeleri (7 gün)', d.payables_due, (x) => `<div><a href="#/payables">${esc(x.influencer)}</a> — ${money(x.amount, x.currency)} <span class="muted">${esc(x.campaign)} · vade ${esc(x.due_date)}${x.doc_received ? '' : ' · belge yok'}</span></div>`) : ''}
  ${list('Takip edilecek markalar', d.follow_ups, (b) => `<div><a href="#/brand/${b.id}">${esc(b.name)}</a> — ${esc(b.next_step)} <span class="muted">${esc(b.follow_up)}</span></div>`)}
  ${d.collections ? list('Tahsilatlar (7 gün)', d.collections, fin) : ''}${d.payments ? list('Ödemeler (7 gün)', d.payments, fin) : ''}</div>`);
  if (brief?.ai_available && !brief.ai) A.briefAI(null, false); // günün ilk açılışında not kendiliğinden yazılır
}
A.task = async (id, done) => { await api('/tasks/' + id, { method: 'PUT', body: { done } }); toast('Görev güncellendi'); route(); };
A.taskStatus = async (id, status) => { await api('/tasks/' + id, { method: 'PUT', body: { status } }); toast(status === 'yapildi' ? 'Yapıldı — 7 gün sonra otomatik arşivlenecek' : 'Durum güncellendi'); route(); };
A.taskRestore = async (id) => { await api('/tasks/' + id, { method: 'PUT', body: { status: 'yapilacak', restore: true } }); toast('Arşivden geri alındı'); route(); };
A.taskEdit = (id) => { EDIT_TASK_ID = id; route(); };
A.taskSave = async (e, id) => { e.preventDefault(); const f = formData(e.target); await api('/tasks/' + id, { method: 'PUT', body: f }); EDIT_TASK_ID = null; toast('Görev güncellendi'); route(); };
A.taskDel = async (id) => { if (!confirm('Bu görevi ve alt maddelerini silmek istediğine emin misin?')) return; await api('/tasks/' + id, { method: 'DELETE' }); if (EDIT_TASK_ID === id) EDIT_TASK_ID = null; toast('Görev silindi'); route(); };
A.subAdd = async (e, taskId) => { e.preventDefault(); const f = formData(e.target); await api(`/tasks/${taskId}/subitems`, { body: { title: f.title } }); route(); };
A.subToggle = async (id, done) => { await api('/subitems/' + id, { method: 'PUT', body: { done } }); route(); };
A.subEdit = async (id, cur) => { const title = prompt('Alt maddeyi düzenle', cur); if (title && title.trim()) { await api('/subitems/' + id, { method: 'PUT', body: { title: title.trim() } }); route(); } };
A.subDel = async (id) => { await api('/subitems/' + id, { method: 'DELETE' }); route(); };

// ---------- Markalar ----------
// ---------- Çekim takvimi ----------
const SH_ST = { planlandi: ['Planlandı', ''], onaylandi: ['Onaylandı', 'g'], cekildi: ['Çekildi', 'g'], ertelendi: ['Ertelendi', 'w'], iptal: ['İptal', 'r'] };
const isoD = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseD = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addD = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return isoD(d); };
const shootDay = (iso, short) => parseD(iso).toLocaleDateString('tr-TR', short ? { day: 'numeric', month: 'short', weekday: 'short' } : { day: 'numeric', month: 'long', weekday: 'long' });
let SH_CTX = null;
async function shootsPage(_id, _sub, qs = {}) {
  const view = sessionStorage.sview || (innerWidth <= 900 ? 'liste' : 'hafta');
  const f = JSON.parse(sessionStorage.sf || '{}');
  if (qs.kampanya) { f.campaign_id = qs.kampanya; sessionStorage.sf = JSON.stringify(f); }
  const anchor = sessionStorage.sanchor || isoD(new Date());
  let from, to, label;
  if (view === 'ay') { const a = parseD(anchor); from = isoD(new Date(a.getFullYear(), a.getMonth(), 1)); to = isoD(new Date(a.getFullYear(), a.getMonth() + 1, 0)); label = a.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }); }
  else if (view === 'hafta') { const a = parseD(anchor); const dow = (a.getDay() + 6) % 7; from = addD(anchor, -dow); to = addD(from, 6); label = `${parseD(from).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} – ${parseD(to).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}`; }
  else { from = anchor; to = addD(anchor, 59); label = `${parseD(from).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} – ${parseD(to).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' })}`; }
  const qp = new URLSearchParams(Object.entries({ from, to, ...f }).filter(([, v]) => v)).toString();
  const W = can('campaign.w') || can('deliv.w');
  const [d, brandsL, camps, infs, team, ctpl, cdes, plans] = await Promise.all([api('/shoots?' + qp), api('/brands'), api('/campaigns'), api('/influencers'), api('/team'), W ? api('/shoots/canva/template').catch(() => null) : null, W ? api('/shoots/canva/designs').catch(() => []) : [], api('/shoot-plans')]);
  const undated = d.undated || [];
  SH_CTX = { rows: d.rows, undated, brandsL, camps, infs, team, from, to, f, plans };
  const opt = (list, sel, lab = (x) => x.name) => list.map((x) => `<option value="${x.id}" ${String(sel) === String(x.id) ? 'selected' : ''}>${esc(lab(x))}</option>`).join('');
  const handle = (s) => hlink(s);
  const place = (s) => s.location || s.address ? (s.maps_url ? `<a href="${esc(safeUrl(s.maps_url))}" target="_blank" rel="noopener">${esc(s.location || s.address)}</a>` : esc(s.location || s.address)) : '';
  const st = (s) => { const [t, c] = SH_ST[s.status] || [s.status, '']; return `<span class="pill ${c}">${t}</span>`; };
  const item = (s) => `<div class="shoot st-${esc(s.status)}" ${W ? `role="button" tabindex="0" onclick="if(!event.target.closest('a'))A.shootEdit(${s.id})" onkeydown="if(event.key==='Enter')A.shootEdit(${s.id})"` : ''}>
    <div class="row" style="margin:0">${W ? bsBox('shoots', s.id, 'Çekimi seç') : ''}<b class="grow">${esc(s.start_time || 'Saat yok')}${s.end_time ? '–' + esc(s.end_time) : ''}</b>${st(s)}</div>
    <div><b>${esc(s.influencer || s.title || '')}</b> ${handle(s)}</div>
    ${s.brand || s.campaign ? `<div class="muted">${esc([s.brand, s.campaign].filter(Boolean).join(' · '))}</div>` : ''}
    ${s.plan_id ? `<div><a href="#/shoot-plan/${s.plan_id}" class="muted">▤ ${esc(s.plan_title || 'Çekim planı')}</a></div>` : ''}
    ${place(s) ? `<div>📍 ${place(s)}</div>` : ''}${s.assignee ? `<div class="muted">Sorumlu: ${esc(s.assignee)}</div>` : ''}</div>`;
  const byDay = {}; for (const s of d.rows) (byDay[s.date] ||= []).push(s);
  const todayIso = isoD(new Date());
  let body = '';
  if (view === 'hafta') {
    body = `<div class="week">${Array.from({ length: 7 }, (_, i) => { const day = addD(from, i); return `<div class="wday ${day === todayIso ? 'today' : ''}"><h4>${esc(shootDay(day, true))}</h4>${(byDay[day] || []).map(item).join('') || '<div class="muted">—</div>'}${W ? `<button class="btn s wadd" onclick="A.shootNew('${day}')" aria-label="${esc(shootDay(day))} için çekim ekle">+</button>` : ''}</div>`; }).join('')}</div>`;
  } else if (view === 'ay') {
    const first = (parseD(from).getDay() + 6) % 7; const days = parseD(to).getDate();
    body = `<div class="cal">${['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((x) => `<b>${x}</b>`).join('')}${'<div></div>'.repeat(first)}${Array.from({ length: days }, (_, i) => { const day = addD(from, i); return `<div class="${day === todayIso ? 'today' : ''}"><b>${i + 1}</b>${(byDay[day] || []).map((s) => `<span class="pill ${SH_ST[s.status]?.[1] || ''}" ${W ? `role="button" tabindex="0" onclick="A.shootEdit(${s.id})"` : ''} title="${esc([s.start_time, s.influencer, s.brand, s.location].filter(Boolean).join(' · '))}">${esc(s.start_time || '')} ${esc(s.handle ? '@' + s.handle : s.influencer || s.title || '')}</span>`).join('')}</div>`; }).join('')}</div>`;
  } else {
    body = Object.keys(byDay).length ? Object.entries(byDay).map(([day, list]) => `<h3 class="dayh ${day === todayIso ? 'today' : ''}">${esc(shootDay(day))}</h3><div class="shootlist">${list.map(item).join('')}</div>`).join('') : '<div class="card muted">Bu aralıkta çekim yok.</div>';
  }
  const planReady = f.brand_id || f.campaign_id;
  const planQs = new URLSearchParams(Object.entries({ from, to, brand_id: f.brand_id, campaign_id: f.campaign_id }).filter(([, v]) => v)).toString();
  shell('shoots', `<div class="row"><h1 class="grow">Çekim takvimi</h1>${W ? '<button class="btn p" onclick="A.shootPlan()">Toplu planla</button><button class="btn" onclick="A.shootNew()">+ Tek çekim</button>' : ''}</div>
  <div id="sform"></div>
  ${plansCard(plans, f.brand_id)}
  <div class="row shbar"><div class="seg">${[['hafta', 'Hafta'], ['ay', 'Ay'], ['liste', 'Liste']].map(([k, t]) => `<button class="btn s ${view === k ? 'p' : ''}" onclick="sessionStorage.sview='${k}';route()">${t}</button>`).join('')}</div>
    <button class="btn s" onclick="A.shootNav(-1)" aria-label="Önceki">‹</button><button class="btn s" onclick="sessionStorage.sanchor='';route()">Bugün</button><button class="btn s" onclick="A.shootNav(1)" aria-label="Sonraki">›</button><b class="grow">${esc(label)}</b><span class="muted">${d.rows.length} çekim</span></div>
  <form class="row" id="shf" onchange="A.shootFilter(this)">
    <select name="brand_id"><option value="">Tüm markalar</option>${opt(brandsL, f.brand_id)}</select>
    <select name="campaign_id"><option value="">Tüm kampanyalar</option>${opt(camps, f.campaign_id)}</select>
    <select name="influencer_id"><option value="">Tüm influencerlar</option>${opt(infs, f.influencer_id)}</select>
    <select name="assignee_id"><option value="">Tüm sorumlular</option>${opt(team, f.assignee_id)}</select>
  </form>
  ${undatedCard(undated, W)}
  ${W && view !== 'ay' ? `<div class="row" style="margin:6px 0">${bsAllBox('shoots', d.rows.map((x) => x.id))}<span class="muted">Bu görünümdeki tüm çekimleri seç</span></div>${bsBar('shoots', 'çekim')}` : ''}
  ${body}
  <div class="card plancard"><h3>Çekim planı (Infy şablonu)</h3>
    <p class="muted">${planReady ? `Bu görünümdeki çekimlerden Canva'daki “Çekim Planı” düzeninde sunum hazırlanır: kapak (marka logosu), Çekim Tarihleri, takipçi · kullanıcı adı · tarih · saat tablosu, Teşekkürler. Fiyat ve iç not girmez.` : 'Çekim planı hazırlamak için yukarıdan bir marka ya da kampanya seçin.'}</p>
    ${planReady ? `<div class="row"><a class="btn" href="/api/shoots/plan?${planQs}" target="_blank" rel="noopener">Önizle</a><a class="btn p" href="/api/shoots/plan/pdf?${planQs}">PDF indir</a>${W ? `<button class="btn" onclick="A.shootCanva(this)">Canva'da düzenle</button>` : ''}<button class="btn" onclick="A.shootCopy()">Tabloyu kopyala</button></div>
    <p class="muted" style="margin:4px 0 0">“Canva'da düzenle”, sunumu Canva hesabınıza düzenlenebilir tasarım olarak aktarır; düzenleyip Canva'dan paylaşabilirsiniz (Canva bağlantısı gerekir). “Tabloyu kopyala” satırları Canva'daki mevcut tablonuza yapıştırmak içindir.</p>` : ''}</div>
  ${W ? shootCanvaTplCard(ctpl, cdes, planReady) : ''}`);
  ioAppend('shoots', { label: 'Tüm çekimler (plan, marka, tarih, saat, influencer, mekan, durum)', upload: W, note: 'Satırlar Marka + Plan adına göre gruplanır; plan varsa ona eklenir, yoksa yeni plan açılır. Tarih boşsa çekim “tarihi belirlenecek” olur.' });
}
// Tarihi henüz belirlenmemiş çekimler: plan kaydedilir, tarih/saat sonradan satırda girilir
function undatedCard(rows, W) {
  if (!rows.length) return '';
  return `<div class="card" id="undated" oninput="A.spDirty('undated')" onchange="A.spDirty('undated')"><div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">Tarihi belirlenecek çekimler <span class="pill w">${rows.length}</span></h3>
    ${W ? `<label class="row" style="margin:0;gap:6px"><input type="checkbox" id="udPost" checked> Tarih girilince paylaşım takvimine de ekle (çekimden 3 gün sonra, Reels)</label>` : ''}</div>
    <p class="muted" style="margin:4px 0 8px">Bu çekimler takvimde görünmez. Tarihi ve saati girip “Kaydet”e basınca ilgili güne yerleşir.</p>
    <table class="sptab"><tr><th>Influencer</th><th>Marka · kampanya</th><th>Mekan</th>${W ? '<th>Tarih</th><th>Başlangıç</th><th>Bitiş</th><th></th>' : ''}</tr>
    ${rows.map((s) => `<tr data-id="${s.id}"><td><div class="row" style="margin:0;gap:8px;flex-wrap:nowrap">${avatar({ name: s.influencer || s.title, photo_url: s.influencer_photo })}<div><b>${esc(s.influencer || s.title || '')}</b><div>${hlink(s)}</div></div></div></td>
      <td class="muted">${esc([s.brand, s.campaign].filter(Boolean).join(' · ') || '—')}</td><td class="muted">${esc(s.location || s.address || '—')}</td>
      ${W ? `<td><input type="date" data-f="date" data-o="" aria-label="${esc(s.influencer || s.title || '')} çekim tarihi"></td><td><input type="time" data-f="start_time" value="${esc(s.start_time || '')}" data-o="${esc(s.start_time || '')}" aria-label="Başlangıç saati"></td><td><input type="time" data-f="end_time" value="${esc(s.end_time || '')}" data-o="${esc(s.end_time || '')}" aria-label="Bitiş saati"></td>
      <td class="nw"><button class="btn s" onclick="A.udSave(${s.id},this)">Kaydet</button> <button class="btn s" onclick="A.shootEdit(${s.id})">Düzenle</button></td>` : ''}</tr>`).join('')}</table>
    ${W ? saveBar('undated') : ''}</div>`;
}
// Tablonun altında “Tümünü kaydet”: değişen tüm satırlar (tarih, saat, durum) tek seferde kaydedilir (/shoots/batch: önce hepsi doğrulanır)
const saveBar = (scope) => `<div class="row savebar" data-scope="${scope}"><button type="button" class="btn p" data-save disabled onclick="A.spSaveAll('${scope}',this)">Tümünü kaydet</button><span class="muted" data-dirty>Değişiklik yok. Tarih ve saatleri satırlarda gir, sonra buradan hepsini birden kaydet.</span></div>`;
const spRowDirty = (tr) => [...tr.querySelectorAll('[data-f]')].some((i) => i.value !== (i.dataset.o ?? ''));
A.spDirty = (scope) => {
  const box = document.getElementById(scope); if (!box) return;
  const rows = [...box.querySelectorAll('tr[data-id]')]; let n = 0;
  rows.forEach((tr) => { const d = spRowDirty(tr); tr.classList.toggle('dirty', d); if (d) n++; });
  const b = box.querySelector('[data-save]'), t = box.querySelector('[data-dirty]'); if (!b) return;
  b.disabled = !n; b.textContent = n ? `Tümünü kaydet (${n})` : 'Tümünü kaydet';
  t.textContent = n ? `${n} çekimde kaydedilmemiş değişiklik var.` : 'Değişiklik yok. Tarih ve saatleri satırlarda gir, sonra buradan hepsini birden kaydet.';
};
A.spSaveAll = async (scope, btn) => {
  const box = document.getElementById(scope); const rows = [...box.querySelectorAll('tr[data-id]')].filter(spRowDirty);
  if (!rows.length) return toast('Kaydedilecek değişiklik yok');
  const withPost = scope === 'undated' && $('#udPost')?.checked;
  const items = rows.map((tr) => { const id = +tr.dataset.id; const it = { id }; tr.querySelectorAll('[data-f]').forEach((i) => { it[i.dataset.f] = i.value; });
    if (withPost && it.date && !(SH_CTX.undated.find((x) => x.id === id)?.post_count)) it.post = { offset_days: 3, content_type: 'reels', platform: poPlatFor('reels') };
    return it; });
  btn.disabled = true; const t = btn.textContent; btn.textContent = 'Kaydediliyor…';
  try {
    const r = await api('/shoots/batch', { body: { items } });
    toast(`${r.saved} çekim kaydedildi${r.posts_created ? ` · ${r.posts_created} paylaşım takvime düştü` : ''}${r.posts_moved ? ` · ${r.posts_moved} bağlı paylaşım kaydırıldı` : ''}${r.posts_cancelled ? ` · ${r.posts_cancelled} paylaşım iptal edildi` : ''}`, 5000); route();
  } catch (e) { if (btn.isConnected) { btn.disabled = false; btn.textContent = t; } throw e; }
};
// Tek satır kaydedilince sayfa yeniden çizilir: diğer satırlardaki kaydedilmemiş değişiklikler korunur
async function routeKeepDirty(skipId) {
  const snap = {}; document.querySelectorAll('tr.dirty[data-id]').forEach((tr) => { if (+tr.dataset.id !== skipId) snap[tr.dataset.id] = Object.fromEntries([...tr.querySelectorAll('[data-f]')].map((i) => [i.dataset.f, i.value])); });
  await route();
  for (const [id, f] of Object.entries(snap)) { const tr = document.querySelector(`tr[data-id="${id}"]`); if (!tr) continue; for (const [k, v] of Object.entries(f)) { const i = tr.querySelector(`[data-f=${k}]`); if (i) i.value = v; } }
  ['planrows', 'undated'].forEach((sc) => A.spDirty(sc));
}
addEventListener('beforeunload', (e) => { if (document.querySelector('tr.dirty')) { e.preventDefault(); e.returnValue = ''; } });
A.udSave = async (id, btn) => {
  const tr = btn.closest('tr'); const g = (k) => tr.querySelector(`[data-f=${k}]`).value;
  if (!g('date')) { toast('Önce çekim tarihini seçin'); tr.querySelector('[data-f=date]').focus(); return; }
  const cur = SH_CTX.undated.find((x) => x.id === id) || {};
  const body = { date: g('date'), start_time: g('start_time'), end_time: g('end_time') };
  if ($('#udPost')?.checked && !cur.post_count) body.post = { offset_days: 3, content_type: 'reels', platform: poPlatFor('reels') };
  btn.disabled = true;
  try { const r = await api('/shoots/' + id, { method: 'PUT', body }); toast(`Çekim ${shootDay(body.date)} gününe yerleşti${r.post_id ? ' · paylaşım takvime düştü' : ''}`); await routeKeepDirty(id); } finally { if (btn.isConnected) btn.disabled = false; }
};
// Çekim planı · Canva marka şablonuyla (Autofill): şablon seç, alanları eşle, seçili marka/kampanyanın çekimleriyle doldur
function shootCanvaTplCard(ct, designs, planReady) {
  const t = ct?.template;
  const st = (x) => `<span class="pill ${x.status === 'success' ? 'g' : x.status === 'failed' ? 'r' : 'w'}">${x.status === 'success' ? 'Hazır' : x.status === 'failed' ? 'Başarısız' : 'Hazırlanıyor'}</span>`;
  return `<div class="card plancard"><div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">Çekim planı · Canva şablonuyla</h3>
    ${!ct?.connected ? '<a class="btn" href="#/integrations">Canva’yı bağla</a>' : `${t ? `<button class="btn p" ${planReady ? '' : 'disabled'} onclick="A.shootTplFill(this)">Canva şablonuyla oluştur</button>` : ''}<button class="btn" onclick="A.shootTplPick()">${t ? 'Şablonu değiştir' : 'Canva şablonu seç'}</button>`}</div>
    <p class="muted" style="margin:6px 0">${!ct?.connected ? 'Canva bağlandığında kendi Canva çekim planı şablonunu seçip panelden doldurabilirsin.'
      : t ? `Şablon: <b>${esc(t.title || t.id)}</b> · ${t.mapped} alan eşli · ${t.slots ? `sayfa başına ${t.slots} çekim (fazlası ayrı tasarım olur)` : 'yalnızca genel alanlar'}. ${planReady ? 'Yukarıda seçili marka/kampanya ve bu görünümdeki tarihlerin çekimleri doldurulur.' : 'Oluşturmak için yukarıdan marka ya da kampanya seç.'} Fiyat ve iç not gönderilmez.`
      : 'Canva’daki çekim planını <b>marka şablonu</b> olarak kaydet; metin ve görselleri veri alanı olarak adlandır: <code>marka</code>, <code>logo</code>, <code>donem</code>, <code>cekim1_kullanici</code>, <code>cekim1_takipci</code>, <code>cekim1_tarih</code>, <code>cekim1_saat</code>, <code>cekim1_mekan</code>, <code>cekim1_foto</code>, <code>cekim2_…</code>. Adlar böyleyse eşleme kendiliğinden olur.'}</p>
    <div id="shtpl"></div>
    ${designs?.length ? `<table><tr><th>Tasarım</th><th>Durum</th><th>Oluşturan</th><th></th></tr>${designs.map((x) => `<tr><td>${esc(x.title || 'Çekim planı')}${x.parts > 1 ? ` <span class="pill">${x.part}/${x.parts}</span>` : ''}</td><td>${st(x)}${x.error ? `<div class="muted">${esc(x.error)}</div>` : ''}</td><td class="muted">${esc(x.created_by_name || '')} · ${new Date(x.created_at).toLocaleString('tr-TR')}</td><td>${x.edit_url ? `<a class="btn s p" href="${esc(safeUrl(x.edit_url))}" target="_blank" rel="noopener">Canva’da aç</a>` : x.status === 'in_progress' ? '<button class="btn s" onclick="route()">Yenile</button>' : ''}</td></tr>`).join('')}</table>` : ''}</div>`;
}
A.shootTplPick = async (q = '') => {
  const el = $('#shtpl'); el.innerHTML = '<p class="muted">Canva marka şablonları yükleniyor…</p>';
  try {
    const r = await api('/canva/brand-templates' + (q ? '?query=' + encodeURIComponent(q) : ''));
    el.innerHTML = `<form class="row" onsubmit="event.preventDefault();A.shootTplPick(this.q.value)"><input name="q" placeholder="Şablon ara (ör. çekim planı)" value="${esc(q)}" class="grow"><button class="btn s">Ara</button><button type="button" class="btn s" onclick="$('#shtpl').innerHTML=''">Kapat</button></form>
      ${r.items.length ? `<div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr))">${r.items.map((t) => `<button type="button" class="card" style="text-align:left;cursor:pointer;padding:8px" onclick='A.shootTplMap(${jsAttr(t.id)},${jsAttr(t.title || '')})'>${t.thumbnail ? `<img src="${esc(safeUrl(t.thumbnail))}" alt="" style="width:100%;border-radius:8px;aspect-ratio:16/9;object-fit:cover">` : ''}<div style="font-weight:600;margin-top:4px">${esc(t.title || 'Adsız şablon')}</div></button>`).join('')}</div>`
        : '<div class="warn">Doldurulabilir alanı olan marka şablonu bulunamadı. Canva’da çekim planı tasarımını “Marka şablonu” olarak yayınlayıp metin/görselleri veri alanı olarak işaretle.</div>'}`;
  } catch { el.innerHTML = ''; }
};
A.shootTplMap = async (id, title) => {
  const el = $('#shtpl'); const d = await api(`/shoots/canva/templates/${encodeURIComponent(id)}/dataset`);
  const opts = (type, cur) => {
    const gen = d.general_keys.filter((k) => (k === 'logo') === (type === 'image')).map((k) => [k, d.labels[k]]);
    const sl = []; for (let n = 1; n <= 12; n++) for (const k of d.slot_keys) if ((k === 'foto') === (type === 'image')) sl.push([`cekim${n}.${k}`, `${n}. çekim · ${d.labels[k]}`]);
    return `<option value="">— Doldurma —</option>${[...gen, ...sl].map(([v, l]) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}`;
  };
  el.innerHTML = `<div class="row"><b class="grow">${esc(title || id)} · alan eşleme</b><button type="button" class="btn s" onclick="$('#shtpl').innerHTML=''">Vazgeç</button></div>
    <form id="shmapf"><table><tr><th>Canva alanı</th><th>Tür</th><th>Panel verisi</th></tr>${Object.entries(d.dataset).map(([f, def]) => `<tr><td><code>${esc(f)}</code></td><td>${def.type === 'image' ? 'Görsel' : def.type === 'text' ? 'Metin' : esc(def.type)}</td><td>${['text', 'image'].includes(def.type) ? `<select name="${esc(f)}">${opts(def.type, d.mapping[f])}</select>` : '<span class="muted">Desteklenmiyor</span>'}</td></tr>`).join('')}</table>
    <div class="row"><button class="btn p">Eşlemeyi kaydet</button></div></form>`;
  $('#shmapf').onsubmit = async (e) => { e.preventDefault(); const r = await api('/shoots/canva/template', { method: 'PUT', body: { brand_template_id: id, template_title: title, mapping: formData(e.target) } }); toast(`Çekim planı şablonu kaydedildi${r.slots ? ` · sayfa başına ${r.slots} çekim` : ''}`); route(); };
};
A.shootTplFill = async (btn) => {
  const f = SH_CTX.f; btn.disabled = true; btn.textContent = 'Canva’da hazırlanıyor…';
  try {
    const r = await api('/shoots/plan/canva-template', { body: { from: SH_CTX.from, to: SH_CTX.to, brand_id: f.brand_id, campaign_id: f.campaign_id } });
    const okd = r.designs.filter((x) => x.status === 'success');
    toast(`${r.rows} çekimle ${r.designs.length} tasarım ${okd.length === r.designs.length ? 'hazır' : 'oluşturuldu'}`);
    if (okd[0]?.edit_url) window.open(okd[0].edit_url, '_blank', 'noopener');
    route();
  } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Canva şablonuyla oluştur'; } }
};
A.shootNav = (dir) => {
  const view = sessionStorage.sview || (innerWidth <= 900 ? 'liste' : 'hafta'); const a = parseD(sessionStorage.sanchor || isoD(new Date()));
  if (view === 'ay') a.setMonth(a.getMonth() + dir); else a.setDate(a.getDate() + (view === 'hafta' ? 7 : 60) * dir);
  sessionStorage.sanchor = isoD(a); route();
};
A.shootFilter = (form) => { sessionStorage.sf = JSON.stringify(Object.fromEntries(Object.entries(formData(form)).filter(([, v]) => v))); route(); };
A.shootNew = (date) => { const P = SH_CTX?.plan; A.shootForm({ date: date ?? (P ? '' : isoD(new Date())), status: 'planlandi', brand_id: P?.brand_id ?? SH_CTX?.f.brand_id, campaign_id: P?.campaign_id ?? SH_CTX?.f.campaign_id, plan_id: P?.id, location: P?.location, address: P?.address, maps_url: P?.maps_url, assignee_id: P?.assignee_id || ME.user.id }); };
// Çekim planı seçenekleri (yalnızca seçili markanın planları; planlar markalar arasında karışmaz)
const planOpts = (brandId, sel, auto = true) => `${auto ? '<option value="">Otomatik (markanın son planı)</option>' : ''}${(SH_CTX?.plans || []).filter((p) => String(p.brand_id) === String(brandId || '')).map((p) => `<option value="${p.id}" ${String(sel ?? '') === String(p.id) ? 'selected' : ''}>${esc(p.title)}${p.n ? ` (${p.n})` : ''}</option>`).join('')}<option value="new" ${sel === 'new' ? 'selected' : ''}>+ Yeni plan aç</option>`;
A.shootEdit = (id) => A.shootForm(SH_CTX.rows.find((x) => x.id === id) || SH_CTX.undated.find((x) => x.id === id));
A.shootForm = (s) => {
  const { brandsL, camps, infs, team } = SH_CTX;
  const opt = (list, sel) => list.map((x) => `<option value="${x.id}" ${String(sel ?? '') === String(x.id) ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  $('#sform').innerHTML = `<form class="card form" id="shform"><h3 style="grid-column:1/-1;margin:0">${s.id ? 'Çekimi düzenle' : 'Yeni çekim'}</h3>
    <label>Tarih <span class="muted">(boş bırakılabilir)</span><input type="date" name="date" value="${esc(s.date || '')}"></label>
    <label>Başlangıç saati<input type="time" name="start_time" value="${esc(s.start_time || '')}"></label>
    <label>Bitiş saati<input type="time" name="end_time" value="${esc(s.end_time || '')}"></label>
    <label>Durum<select name="status">${Object.entries(SH_ST).map(([k, [t]]) => `<option value="${k}" ${s.status === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <div style="grid-column:1/-1"><label>Influencer <span id="shSel" class="muted"></span><input type="search" id="shQ" placeholder="Listeyi süzmek için ad, @kullanıcı adı ya da şehir yaz" aria-controls="shRes"></label><input type="hidden" name="influencer_id" id="shInf" value="${esc(s.influencer_id ?? '')}"><div id="shRes" class="spres inline" role="listbox" aria-label="Influencer listesi" style="max-height:240px"></div></div>
    <label>Marka<select name="brand_id" id="shBrand"><option value="">—</option>${opt(brandsL, s.brand_id)}</select></label>
    <label>Kampanya<select name="campaign_id"><option value="">—</option>${opt(camps, s.campaign_id)}</select></label>
    <label>Çekim planı<select name="plan_id" id="shPlan">${planOpts(s.brand_id, s.plan_id)}</select></label>
    <label>Ekipten sorumlu<select name="assignee_id"><option value="">—</option>${opt(team, s.assignee_id)}</select></label>
    <label>Mekan<input name="location" value="${esc(s.location || '')}" placeholder="ör. Maltepe Piazza şubesi"></label>
    <label>Adres<input name="address" value="${esc(s.address || '')}"></label>
    <label>Harita bağlantısı<input name="maps_url" value="${esc(s.maps_url || '')}" placeholder="https://maps.app.goo.gl/…"></label>
    <label>Mekanda iletişim<input name="contact" value="${esc(s.contact || '')}" placeholder="Ad, telefon"></label>
    <label>Başlık (influencer yoksa)<input name="title" value="${esc(s.title || '')}" placeholder="ör. Ürün çekimi"></label>
    <label style="grid-column:1/-1">Not<textarea name="notes" rows="2">${esc(s.notes || '')}</textarea></label>
    ${s.id && s.post_count ? '' : `<div class="sppost" style="grid-column:1/-1"><label class="row" style="margin:0;gap:6px"><input type="checkbox" name="post_on" value="1" ${s.id && s.date ? '' : 'checked'}> Paylaşım takvimine de ekle${s.date ? '' : ' (tarih girilince)'}</label><label class="row" style="margin:0;gap:6px">Paylaşım tarihi <input type="date" name="post_date"></label><label class="row" style="margin:0;gap:6px">İçerik <select name="post_type">${poTypeOpts('reels')}</select></label><span class="muted">Tarih boşsa çekimden 3 gün sonra</span></div>`}
    <div class="row" style="grid-column:1/-1;margin:0"><button class="btn p">Kaydet</button><button type="button" class="btn" onclick="$('#sform').innerHTML=''">Vazgeç</button>${s.id ? `<span class="grow"></span><button type="button" class="btn" onclick="A.shootDel(${s.id})">Sil</button>` : ''}</div></form>`;
  const shList = () => {
    const cur = +$('#shInf').value || null; const ci = infs.find((x) => x.id === cur);
    $('#shSel').innerHTML = ci ? `· seçili: <b>${esc(ci.name)}</b> ${hlink(ci.accounts?.[0])} <button type="button" class="btn s" id="shClr">Kaldır</button>` : '· seçilmedi';
    const hits = infPick(infs, trNorm($('#shQ').value.replace(/^@/, '')));
    $('#shRes').innerHTML = hits.length ? hits.map((i) => infPickRow(i, i.id === cur, 'Seç', '✓ Seçili')).join('') : '<div class="muted" style="padding:6px">Bulunamadı</div>';
    $('#shRes').querySelectorAll('[data-i]').forEach((b) => b.onclick = () => { $('#shInf').value = b.dataset.i; shList(); });
    const clr = $('#shClr'); if (clr) clr.onclick = () => { $('#shInf').value = ''; shList(); };
  };
  $('#shBrand').onchange = () => { $('#shPlan').innerHTML = planOpts($('#shBrand').value, ''); };
  $('#shQ').oninput = shList; $('#shQ').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); const b = $('#shRes [data-i]'); if (b) b.click(); } };
  shList();
  $('#shform').onsubmit = async (e) => {
    e.preventDefault(); const { post_on, post_date, post_type, ...b } = formData(e.target);
    if (post_on && (b.influencer_id || b.title) && !(s.id && s.post_count)) b.post = { date: post_date || null, offset_days: 3, content_type: post_type, platform: poPlatFor(post_type) };
    const r = s.id ? await api('/shoots/' + s.id, { method: 'PUT', body: b }) : await api('/shoots', { body: b });
    const nd = b.date ? '' : ' · tarihi belirlenecek listesinde';
    toast(s.id ? `Çekim güncellendi${nd}${r.posts_moved ? ` · bağlı ${r.posts_moved} paylaşım da kaydırıldı` : ''}${r.posts_cancelled ? ` · bağlı ${r.posts_cancelled} paylaşım iptal edildi` : ''}${r.post_id ? ' · paylaşım takvime düştü' : ''}` : `Çekim eklendi${nd}${r.post_id ? ' · paylaşım takvime düştü' : ''}`, 6000); if (b.date) sessionStorage.sanchor = b.date; route();
  };
  $('#sform').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
};
// Çekim formlarında influencer listesi: hep görünür, ad / @kullanıcı adı / şehir ile süzülür (ada göre sıralı)
const infPick = (infs, q) => { const qq = infQ(q); return (qq ? infs.filter((i) => infHit(i, qq)) : infs.slice()).sort((a, b) => String(a.name).localeCompare(String(b.name), 'tr')); };
const infPickRow = (i, on, addTxt, onTxt) => { const a = i.accounts?.[0]; return `<button type="button" class="spi ${on ? 'on' : ''}" role="option" aria-selected="${on}" data-i="${i.id}">${avatar(i)}<span class="grow"><b>${esc(i.name)}</b> ${a?.handle ? `<span class="muted">@${esc(a.handle)}</span>` : ''}${a?.followers != null ? ` <span class="muted">· ${numf(a.followers)}</span>` : ''}${i.city ? ` <span class="muted">· ${esc(i.city)}</span>` : ''}</span><span class="spadd">${on ? onTxt : addTxt}</span></button>`; };
// Toplu çekim planı (teklif ekranındaki gibi satır satır): influencer ara → ekle → tarih → saat. İsteğe bağlı paylaşım takvimine de düşer.
// Çekim planına influencer ekle: arama + influencer havuzu penceresi; seçilenler plana tarihsiz çekim olarak eklenir (tarih/saat satırda girilir)
A.planAddInf = () => {
  const P = SH_CTX.plan; if (!P) return;
  const inPlan = new Set(SH_CTX.rows.concat(SH_CTX.undated).filter((r) => r.influencer_id && r.status !== 'iptal').map((r) => r.influencer_id));
  const pool = [...SH_CTX.infs].filter((i) => !i.blacklisted || inPlan.has(i.id)).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const cats = [...new Set(pool.flatMap((i) => String(i.categories || '').split(',').map((x) => x.trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b, 'tr'));
  const sel = new Set();
  const ov = document.createElement('div'); ov.className = 'modal-ov';
  ov.innerHTML = `<div class="card modal pickmodal" role="dialog" aria-modal="true" aria-labelledby="pmT"><div class="row" style="margin:0"><h2 id="pmT" class="grow" style="margin:0">Plana influencer ekle</h2><button type="button" class="btn s" data-x aria-label="Kapat">×</button></div>
    <p class="muted" style="margin:0">${esc(P.title)} · ad, @kullanıcı adı, profil bağlantısı, şehir ya da kategoriyle ara; ya da havuzdan seç.</p>
    <div class="row" style="margin:0;gap:8px"><input type="search" class="grow" data-q placeholder="Ara: ad, @kullanıcı adı, şehir, kategori" aria-label="Influencer ara" autocomplete="off">${cats.length ? `<select data-c aria-label="Kategori" style="width:auto"><option value="">Tüm kategoriler</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select>` : ''}</div>
    <div class="muted" data-cnt></div>
    <div class="spres inline pmlist" role="listbox" aria-multiselectable="true" aria-label="Influencer havuzu"></div>
    <div class="row" style="margin:0;justify-content:flex-end"><span class="muted grow" data-n>Seçim yok</span><a class="btn" href="#/influencers" data-x>Havuza git</a><button type="button" class="btn" data-x>Vazgeç</button><button type="button" class="btn p" data-ok disabled>Plana ekle</button></div></div>`;
  document.body.appendChild(ov);
  const $$ = (q) => ov.querySelector(q); const res = $$('.pmlist'), inp = $$('[data-q]'), catSel = $$('[data-c]');
  const close = () => { ov.remove(); document.removeEventListener('keydown', esc_); };
  const esc_ = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc_);
  ov.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', close)); ov.onclick = (e) => { if (e.target === ov) close(); };
  const foot = () => { $$('[data-n]').textContent = sel.size ? `${sel.size} influencer seçildi` : 'Seçim yok'; $$('[data-ok]').disabled = !sel.size; $$('[data-ok]').textContent = sel.size ? `Plana ekle (${sel.size})` : 'Plana ekle'; };
  const draw = () => {
    const qq = infQ(inp.value), c = catSel?.value || '';
    const hits = pool.filter((i) => (!qq || infHit(i, qq)) && (!c || String(i.categories || '').split(',').map((x) => x.trim()).includes(c)));
    const shown = hits.slice(0, 300);
    $$('[data-cnt]').textContent = `${qq || c ? `${hits.length} eşleşme` : `Havuzda ${pool.length} influencer`} · planda ${inPlan.size}`;
    res.innerHTML = shown.length ? shown.map((i) => { const f = Math.max(0, ...(i.accounts || []).map((a) => a.followers || 0)); const on = inPlan.has(i.id), ch = sel.has(i.id);
      return `<button type="button" class="spi${on || ch ? ' on' : ''}" role="option" aria-selected="${on || ch}" data-i="${i.id}" ${on ? 'disabled' : ''}>${avatar(i)}<span class="grow"><b>${esc(i.name)}</b> ${i.accounts?.[0]?.handle ? `<span class="muted">@${esc(i.accounts[0].handle)}</span>` : ''}<span class="muted">${[i.city, f ? numf(f) + ' takipçi' : '', i.categories].filter(Boolean).map((x) => ' · ' + esc(x)).join('')}</span></span><span class="spadd">${on ? '✓ Planda' : ch ? '✓ Seçildi' : '+ Seç'}</span></button>`; }).join('')
      + (hits.length > shown.length ? `<div class="muted" style="padding:6px 10px">İlk ${shown.length} gösteriliyor; daraltmak için aramaya yaz.</div>` : '')
      : `<div class="muted" style="padding:10px">Bulunamadı. Havuzda yoksa “Havuza git” › “+ Hızlı ekle” ile ekleyip burada seçebilirsin.</div>`;
    res.querySelectorAll('[data-i]:not([disabled])').forEach((b) => b.onclick = () => { const id = +b.dataset.i; sel.has(id) ? sel.delete(id) : sel.add(id); const y = res.scrollTop; draw(); res.scrollTop = y; foot(); });
  };
  inp.oninput = draw; if (catSel) catSel.onchange = draw;
  inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); res.querySelector('[data-i]:not([disabled])')?.click(); } };
  $$('[data-ok]').onclick = async () => {
    const b = $$('[data-ok]'); b.disabled = true; b.textContent = 'Ekleniyor…';
    try {
      const r = await api('/shoots/bulk', { body: { plan_id: P.id, brand_id: P.brand_id, campaign_id: P.campaign_id || '', items: [...sel].map((id) => ({ influencer_id: id })), posts: { enabled: false } } });
      close(); toast(`${r.created ?? sel.size} influencer plana eklendi — tarih ve saatleri satırda gir`, 5000); route();
    } catch (e) { b.disabled = false; foot(); throw e; }
  };
  draw(); foot(); inp.focus();
};
A.shootPlan = (o = {}) => {
  const { brandsL, camps, team, f } = SH_CTX; const P = SH_CTX.plan;
  const opt = (list, sel) => list.map((x) => `<option value="${x.id}" ${String(sel ?? '') === String(x.id) ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  const SP = A._sp = { rows: [], seq: 0 };
  $('#sform').innerHTML = `<form class="card" id="spform" autocomplete="off"><h3 style="margin:0 0 8px">${P ? `${esc(P.title)} · influencer ekle` : 'Toplu çekim planı'}</h3>
    ${P ? `<p class="muted" style="margin:0 0 8px">Eklenen çekimler bu plana (${esc(P.brand || '')}) kaydedilir; mekan boş bırakılırsa planın mekanı kullanılır.</p>` : '<p class="muted" style="margin:0 0 8px">Bir markaya yönelik çekim listesi oluşturur; kaydedince “Mevcut çekim planları” listesine düşer ve oradan düzenlenir.</p>'}
    <div class="form" style="padding:0;border:0;box-shadow:none">
      ${P ? `<input type="hidden" name="brand_id" value="${P.brand_id}"><input type="hidden" name="plan_id" value="${P.id}">` : `<label>Marka<select name="brand_id" id="spBrand" required><option value="">—</option>${opt(brandsL, f.brand_id)}</select></label>
      <label>Çekim planı<select name="plan_id" id="spPlan">${planOpts(f.brand_id, 'new', false)}</select></label>
      <label id="spTitleL">Plan adı<input name="plan_title" placeholder="ör. Aralık çekimleri (boşsa “Marka Çekim Planı”)"></label>`}
      <label>Kampanya<select name="campaign_id" id="spCamp"><option value="">—</option>${opt(P ? camps.filter((c) => c.brand_id === P.brand_id) : camps, P ? P.campaign_id : f.campaign_id)}</select></label>
      <label>Ekipten sorumlu<select name="assignee_id"><option value="">—</option>${opt(team, P?.assignee_id || ME.user.id)}</select></label>
      <label>Mekan<input name="location" placeholder="${P?.location ? esc(P.location) : 'ör. Maltepe Piazza şubesi'}"></label>
      <label>Adres<input name="address" placeholder="${esc(P?.address || '')}"></label>
      <label>Harita bağlantısı<input name="maps_url" placeholder="${esc(P?.maps_url || 'https://maps.app.goo.gl/…')}"></label>
    </div>
    <div class="spsearch"><label>Influencer seç <span class="muted" id="spCnt"></span><input type="search" id="spQ" placeholder="Listeyi süzmek için ad, @kullanıcı adı ya da şehir yaz" aria-controls="spRes"></label>
      <div id="spRes" class="spres inline" role="listbox" aria-label="Influencer listesi"></div>
      <button type="button" class="btn s" id="spCampAdd" hidden>Kampanyadaki influencerları ekle</button></div>
    <div id="spRows"></div>
    <div class="row sphelp"><label class="row" style="margin:0;gap:6px">İlk gün <input type="date" id="spStart" value="${esc(isoD(new Date()))}"></label>
      <label class="row" style="margin:0;gap:6px">Aralık <select id="spGap"><option value="0">aynı gün</option><option value="1" selected>her gün</option><option value="2">2 günde bir</option><option value="7">haftada bir</option></select></label>
      <label class="row" style="margin:0;gap:6px">Saat <input type="time" id="spTime"></label>
      <button type="button" class="btn s" onclick="A.spSpread()">Tarih ve saatleri sırayla doldur</button></div>
    <div class="sppost"><label class="row" style="margin:0;gap:6px"><input type="checkbox" id="spPost" checked> Paylaşım takvimine de ekle</label>
      <label class="row" style="margin:0;gap:6px">Paylaşım: çekimden <select id="spOff">${[0, 1, 2, 3, 4, 5, 7, 10, 14].map((n) => `<option value="${n}" ${n === 3 ? 'selected' : ''}>${n}</option>`).join('')}</select> gün sonra</label>
      <label class="row" style="margin:0;gap:6px">İçerik <select id="spType">${poTypeOpts('reels')}</select></label></div>
    <div class="row" style="margin:10px 0 0"><button class="btn p">Planı kaydet</button><button type="button" class="btn" onclick="$('#sform').innerHTML=''">Vazgeç</button><span class="muted" id="spMsg" role="status"></span></div></form>`;
  const infById = (id) => SH_CTX.infs.find((x) => x.id === id);
  const postOn = () => $('#spPost').checked;
  const autoPost = (r) => { if (!r.postTouched) r.post_date = r.date ? addD(r.date, +$('#spOff').value) : ''; };
  const draw = (focus) => {
    const el = $('#spRows');
    el.innerHTML = SP.rows.length ? `<table class="sptab"><tr><th>#</th><th>Influencer</th><th>Çekim tarihi</th><th>Başlangıç</th><th>Bitiş</th>${postOn() ? '<th>Paylaşım tarihi</th>' : ''}<th></th></tr>${SP.rows.map((r, n) => { const i = infById(r.influencer_id) || {}; return `<tr data-k="${r.k}">
      <td class="muted">${n + 1}</td><td><div class="row" style="margin:0;gap:8px;flex-wrap:nowrap">${avatar(i)}<div><b>${esc(i.name || '')}</b><div>${hlink(i.accounts?.[0])}</div></div></div></td>
      <td><input type="date" data-f="date" value="${esc(r.date)}" aria-label="${esc(i.name || '')} çekim tarihi"></td>
      <td><input type="time" data-f="start_time" value="${esc(r.start_time)}" aria-label="Başlangıç saati"></td>
      <td><input type="time" data-f="end_time" value="${esc(r.end_time)}" aria-label="Bitiş saati"></td>
      ${postOn() ? `<td><input type="date" data-f="post_date" value="${esc(r.post_date)}" min="${esc(r.date)}" aria-label="Paylaşım tarihi"></td>` : ''}
      <td><button type="button" class="btn s" data-drop aria-label="${esc(i.name || '')} satırını çıkar">×</button></td></tr>`; }).join('')}</table>`
      : '<p class="muted">Yukarıdaki listeden influencer seçin (yazarak süzebilirsiniz). Tarih ve saat şimdi ya da sonra girilebilir; tarihsiz kaydedilenler “Tarihi belirlenecek çekimler” listesine düşer.</p>';
    el.querySelectorAll('[data-f]').forEach((inp) => inp.onchange = () => {
      const r = SP.rows.find((x) => String(x.k) === inp.closest('tr').dataset.k); const fk = inp.dataset.f; r[fk] = inp.value;
      if (fk === 'post_date') r.postTouched = true;
      if (fk === 'date') { autoPost(r); const pi = inp.closest('tr').querySelector('[data-f=post_date]'); if (pi) { pi.value = r.post_date; pi.min = r.date; } if (r.date) inp.closest('tr').querySelector('[data-f=start_time]').focus(); }
      if (fk === 'start_time' && r.start_time && !r.end_time) inp.closest('tr').querySelector('[data-f=end_time]').focus();
    });
    el.querySelectorAll('[data-drop]').forEach((b) => b.onclick = () => { const k = b.closest('tr').dataset.k; SP.rows = SP.rows.filter((x) => String(x.k) !== k); draw(); res(); });
    if (focus) { const d = el.querySelector(`tr[data-k="${focus}"] [data-f=date]`); if (d) { d.focus(); try { d.showPicker?.(); } catch { /* bazı tarayıcılar izin vermez */ } } }
  };
  A._spDraw = draw;
  const add = (id) => {
    if (SP.rows.some((r) => r.influencer_id === id)) return toast('Bu influencer zaten listede');
    const k = ++SP.seq; SP.rows.push({ k, influencer_id: id, date: '', start_time: $('#spTime').value || '', end_time: '', post_date: '', postTouched: false });
    res(); draw(k);
  };
  const res = () => {
    const q = $('#spQ').value; const box = $('#spRes');
    const taken = new Set(SP.rows.map((r) => r.influencer_id));
    const hits = infPick(SH_CTX.infs, q);
    $('#spCnt').textContent = `(${hits.length}${q ? ' / ' + SH_CTX.infs.length : ''} · ${taken.size} eklendi)`;
    box.innerHTML = hits.length ? hits.map((i) => infPickRow(i, taken.has(i.id), 'Ekle', '✓ Eklendi')).join('') : '<div class="muted" style="padding:6px">Bulunamadı</div>';
    box.querySelectorAll('[data-i]').forEach((b) => b.onclick = () => { const id = +b.dataset.i; if (taken.has(id)) { SP.rows = SP.rows.filter((x) => x.influencer_id !== id); draw(); res(); } else add(id); });
  };
  $('#spQ').oninput = res;
  $('#spQ').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); const b = $('#spRes [data-i]:not(.on)'); if (b) add(+b.dataset.i); } };
  const campBtn = () => { $('#spCampAdd').hidden = !$('#spCamp').value; };
  const planSel = () => { const ps = $('#spPlan'); if (!ps) return; $('#spTitleL').hidden = ps.value !== 'new'; };
  if ($('#spBrand')) $('#spBrand').onchange = () => { $('#spPlan').innerHTML = planOpts($('#spBrand').value, 'new', false); planSel(); };
  if ($('#spPlan')) $('#spPlan').onchange = planSel;
  $('#spCamp').onchange = () => { const c = camps.find((x) => String(x.id) === $('#spCamp').value); if (c?.brand_id && $('#spBrand') && $('#spBrand').value !== String(c.brand_id)) { $('#spBrand').value = c.brand_id; $('#spBrand').onchange(); } campBtn(); };
  $('#spCampAdd').onclick = async () => {
    const c = await api(`/campaigns/${$('#spCamp').value}/post-candidates`); let n = 0;
    for (const r of c.rows) if (r.influencer_id && !SP.rows.some((x) => x.influencer_id === r.influencer_id)) { SP.rows.push({ k: ++SP.seq, influencer_id: r.influencer_id, date: '', start_time: $('#spTime').value || '', end_time: '', post_date: '', postTouched: false }); n++; }
    draw(); res(); toast(n ? `${n} influencer eklendi` : 'Eklenecek yeni influencer yok');
  };
  $('#spPost').onchange = () => draw();
  $('#spOff').onchange = () => { SP.rows.forEach(autoPost); draw(); };
  $('#spform').onsubmit = async (e) => {
    e.preventDefault(); const msg = $('#spMsg');
    if (!SP.rows.length) { msg.textContent = 'En az bir influencer ekleyin'; $('#spQ').focus(); return; }
    const b = formData(e.target); const P = postOn();
    if (!b.brand_id) { msg.textContent = 'Çekim planı bir markaya yöneliktir: marka seçin'; $('#spBrand')?.focus(); return; }
    const r = await api('/shoots/bulk', { body: { brand_id: b.brand_id, plan_id: b.plan_id || 'new', plan_title: b.plan_title, campaign_id: b.campaign_id, assignee_id: b.assignee_id, location: b.location, address: b.address, maps_url: b.maps_url,
      posts: P ? { enabled: true, offset_days: +$('#spOff').value, content_type: $('#spType').value, platform: poPlatFor($('#spType').value) } : { enabled: false },
      items: SP.rows.map((x) => ({ influencer_id: x.influencer_id, date: x.date || null, start_time: x.start_time || null, end_time: x.end_time || null, post_date: P && x.date ? x.post_date || null : null })) } });
    toast(`${r.created} çekim kaydedildi${r.undated ? ` · ${r.undated} tanesinin tarihi belirlenecek` : ''}${r.posts ? ` · ${r.posts} paylaşım takvime düştü` : ''}`, 6000); const fd = SP.rows.map((x) => x.date).filter(Boolean).sort()[0]; if (fd) sessionStorage.sanchor = fd;
    if (r.plan_id && location.hash !== '#/shoot-plan/' + r.plan_id) location.hash = '#/shoot-plan/' + r.plan_id; else route();
  };
  campBtn(); planSel(); draw(); res();
  $('#sform').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  $('#spQ').focus({ preventScroll: true });
};
A.spSpread = () => {
  const start = $('#spStart').value; if (!start) return; const gap = +$('#spGap').value; const t = $('#spTime').value;
  A._sp.rows.forEach((r, i) => { r.date = addD(start, i * gap); if (t && !r.start_time) r.start_time = t; if (!r.postTouched) r.post_date = addD(r.date, +$('#spOff').value); });
  A._spDraw();
};
A.shootDel = async (id) => { if (!confirm('Çekim silinsin mi? Bu çekimden açılmış ve henüz paylaşılmamış paylaşım kaydı da silinir.')) return; const r = await api('/shoots/' + id, { method: 'DELETE' }); toast(`Çekim silindi${r.posts_removed ? ` · ${r.posts_removed} bağlı paylaşım da kaldırıldı` : ''}`); if (r.plan_removed && location.hash.startsWith('#/shoot-plan/')) location.hash = '#/shoots'; else route(); };
A.shootCopy = async () => {
  const rows = SH_CTX.rows.filter((s) => s.status !== 'iptal');
  const tsv = ['Takipçi sayısı\tKullanıcı adı\tTarih\tSaat', ...rows.map((s) => [s.followers != null ? numf(s.followers) : '', s.handle || s.influencer || s.title || '', shootDay(s.date), s.start_time || ''].join('\t'))].join('\n');
  try { await navigator.clipboard.writeText(tsv); toast(`${rows.length} satır kopyalandı — Canva'daki tabloya yapıştırabilirsiniz`); } catch { toast('Kopyalanamadı; tarayıcı izin vermedi'); }
};
A.shootCanva = async (btn) => {
  const f = SH_CTX.f; btn.disabled = true; btn.textContent = 'Canva’ya aktarılıyor…';
  try { const r = await api('/shoots/plan/canva', { body: { from: SH_CTX.from, to: SH_CTX.to, brand_id: f.brand_id, campaign_id: f.campaign_id } }); toast('Çekim planı Canva’da açılıyor'); if (r.edit_url) window.open(r.edit_url, '_blank', 'noopener'); }
  finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Canva’da düzenle'; } }
};

// ---------- Çekim planları: bir markaya yönelik çekim listeleri (markalar birbirine karışmaz) ----------
function plansCard(plans, brandId) {
  const list = (plans || []).filter((p) => !brandId || String(p.brand_id) === String(brandId));
  if (!list.length) return '';
  const open = sessionStorage.plansAll === '1'; const shown = open ? list : list.slice(0, 6);
  const range = (p) => p.first_date ? (p.first_date === p.last_date ? shootDay(p.first_date, true) : `${shootDay(p.first_date, true)} – ${shootDay(p.last_date, true)}`) : 'Tarih yok';
  return `<div class="card plans"><div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">Mevcut çekim planları <span class="pill">${list.length}</span></h3>${brandId ? '<span class="muted">Seçili markanın planları</span>' : ''}</div>
    <div class="planlist">${shown.map((p) => `<a class="planitem" href="#/shoot-plan/${p.id}">${brandLogo({ name: p.brand, logo_url: p.brand_logo }, 40)}<span class="grow"><b>${esc(p.title)}</b><span class="muted">${esc([p.brand, p.campaign].filter(Boolean).join(' · '))}</span><span class="muted">${p.n} çekim · ${esc(range(p))}${p.location ? ' · 📍 ' + esc(p.location) : ''}</span></span>${p.quote_id && p.undated ? '<span class="pill" title="Onaylanan tekliften açılan taslak plan">Taslak · tekliften</span>' : ''}${p.undated ? `<span class="pill w" title="Tarihi belirlenecek çekim">${p.undated} tarihsiz</span>` : ''}${p.done ? `<span class="pill g">${p.done} çekildi</span>` : ''}</a>`).join('')}</div>
    ${list.length > 6 ? `<button class="btn s" onclick="sessionStorage.plansAll='${open ? '0' : '1'}';route()">${open ? 'Daha az göster' : `Tümünü göster (${list.length})`}</button>` : ''}</div>`;
}

async function shootPlanPage(id) {
  const W = can('campaign.w') || can('deliv.w');
  const [d, brandsL, camps, infs, team, plans, shP, shI] = await Promise.all([api('/shoot-plans/' + id), api('/brands'), api('/campaigns'), api('/influencers'), api('/team'), api('/shoot-plans'), api(`/shares?kind=shoot_plan&ref_id=${id}`).catch(() => []), api(`/shares?kind=shoot_info&ref_id=${id}`).catch(() => [])]);
  const P = d.plan; const rows = d.rows;
  SH_CTX = { rows: rows.filter((r) => r.date), undated: rows.filter((r) => !r.date), brandsL, camps, infs, team, plans, plan: P, f: { brand_id: P.brand_id, campaign_id: P.campaign_id } };
  const opt = (list, sel) => list.map((x) => `<option value="${x.id}" ${String(sel ?? '') === String(x.id) ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  const active = rows.filter((r) => r.status !== 'iptal'); const dated = active.filter((r) => r.date).map((r) => r.date);
  const range = dated.length ? (dated[0] === dated.at(-1) ? shootDay(dated[0]) : `${shootDay(dated[0], true)} – ${shootDay(dated.at(-1), true)}`) : 'Tarih henüz yok';
  const info = P.info || {};
  const sendBtns = (kind, label) => `<button class="btn" onclick='A.docShare(${jsAttr(kind)},${P.id},{},${jsAttr(label)})' ${active.length ? '' : 'disabled title="Önce plana çekim ekleyin"'}>PDF olarak gönder</button>`;
  shell('shoots', `<div class="row phead"><a href="#/shoots" class="btn s" aria-label="Çekim takvimine dön">←</a>${brandLogo({ name: P.brand, logo_url: P.brand_logo }, 52)}
    <div class="grow"><h1 style="margin:0">${esc(P.title)}</h1><div class="muted">${esc([P.brand, P.campaign].filter(Boolean).join(' · '))} · ${active.length} çekim · ${esc(range)}${P.location ? ` · 📍 ${P.maps_url ? `<a href="${esc(safeUrl(P.maps_url))}" target="_blank" rel="noopener">${esc(P.location)}</a>` : esc(P.location)}` : ''}</div></div>
    ${sendBtns('shoot_plan', P.title)}<a class="btn p" onclick="A.cvSoon()" href="/api/shoot-plans/${P.id}/pdf" ${active.length ? '' : 'aria-disabled="true" onclick="event.preventDefault();toast(\'Önce plana çekim ekleyin\')"'}>İndir</a></div>
  <p class="muted" style="margin:4px 0 12px">“PDF olarak gönder” markaya yalnızca bu planı gösteren özel bir bağlantı oluşturur (Infy ve marka logosu, kampanya, konum, çekim tablosu; fiyat ve iç not yok). <a href="/api/shoot-plans/${P.id}/preview" target="_blank" rel="noopener">Önizle</a>${W ? ` · <button class="linkbtn" onclick="A.planCanva(${P.id},this)">Canva'da düzenle</button>` : ''}</p>
  <div class="cvst" data-kind="shoot_plan" data-ref="${P.id}"></div>
  <div id="sform"></div>
  <div class="card"><div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">Çekimler</h3>${P.quote_id && active.some((r) => !r.date) ? '<span class="pill" title="Onaylanan tekliften açıldı; tarih ve saatleri girip düzenleyin">Taslak · tekliften</span>' : ''}</div>
    ${rows.length ? `<div id="planrows" oninput="A.spDirty('planrows')" onchange="A.spDirty('planrows')"><table class="sptab plantab"><tr><th>Influencer</th><th>Tarih</th><th>Başlangıç</th><th>Bitiş</th><th>Durum</th><th>Mekan</th>${W ? '<th></th>' : ''}</tr>
    ${rows.map((s) => `<tr data-id="${s.id}" class="${s.status === 'iptal' ? 'off' : ''}"><td><div class="row" style="margin:0;gap:8px;flex-wrap:nowrap">${avatar({ name: s.influencer || s.title, photo_url: s.influencer_photo })}<div><b>${s.influencer_id ? `<a href="#/influencer/${s.influencer_id}/cekimler">${esc(s.influencer)}</a>` : esc(s.title || '')}</b><div>${hlink(s)}${s.followers != null ? ` <span class="muted">· ${numf(s.followers)}</span>` : ''}</div></div></div></td>
      ${W ? `<td><input type="date" data-f="date" value="${esc(s.date || '')}" data-o="${esc(s.date || '')}" aria-label="Çekim tarihi"></td><td><input type="time" data-f="start_time" value="${esc(s.start_time || '')}" data-o="${esc(s.start_time || '')}" aria-label="Başlangıç saati"></td><td><input type="time" data-f="end_time" value="${esc(s.end_time || '')}" data-o="${esc(s.end_time || '')}" aria-label="Bitiş saati"></td>
      <td><select data-f="status" data-o="${esc(s.status)}" aria-label="Durum">${Object.entries(SH_ST).map(([k, [t]]) => `<option value="${k}" ${s.status === k ? 'selected' : ''}>${t}</option>`).join('')}</select></td>`
      : `<td>${s.date ? esc(shootDay(s.date, true)) : '<span class="pill w">Belirlenecek</span>'}</td><td>${esc(s.start_time || '—')}</td><td>${esc(s.end_time || '—')}</td><td><span class="pill ${SH_ST[s.status]?.[1] || ''}">${esc(SH_ST[s.status]?.[0] || s.status)}</span></td>`}
      <td class="muted">${esc(s.location || '—')}</td>${W ? `<td class="nw"><button class="btn s" onclick="A.planRowSave(${s.id},this)">Kaydet</button> <button class="btn s" onclick="A.shootEdit(${s.id})">Düzenle</button> <button class="btn s" onclick="A.shootDel(${s.id})" aria-label="Çekimi sil">Sil</button></td>` : ''}</tr>`).join('')}</table>${W ? saveBar('planrows') : ''}</div>`
    : `<p class="muted">Bu planda henüz çekim yok.${W ? ' Aşağıdaki “+ Influencer ekle” ile havuzdan seçip tarih ve saatleri girin.' : ''}</p>`}
    ${W ? `<div class="row planadd"><button class="btn p" onclick="A.planAddInf()">+ Influencer ekle</button><button class="btn" onclick="A.shootNew('')">+ Tek çekim</button><span class="muted">Eklenen influencerlar tarihsiz gelir; tarih ve saatleri satırlarda girip “Tümünü kaydet”e bas.</span></div>` : ''}</div>
  ${W ? `<form class="card form" id="plf"><h3 style="grid-column:1/-1;margin:0">Plan bilgileri</h3>
    <label>Plan adı<input name="title" value="${esc(P.title)}" required></label>
    <label>Kampanya<select name="campaign_id"><option value="">—</option>${opt(camps.filter((c) => c.brand_id === P.brand_id), P.campaign_id)}</select></label>
    <label>Ekipten sorumlu<select name="assignee_id"><option value="">—</option>${opt(team, P.assignee_id)}</select></label>
    <label>Mekan<input name="location" value="${esc(P.location || '')}" placeholder="ör. Moda şubesi"></label>
    <label>Adres<input name="address" value="${esc(P.address || '')}"></label>
    <label>Harita bağlantısı<input name="maps_url" value="${esc(P.maps_url || '')}" placeholder="https://maps.app.goo.gl/…"></label>
    <label style="grid-column:1/-1">İç not <span class="muted">(yalnızca ekip görür; sunuma ve markaya gitmez)</span><textarea name="notes" rows="2">${esc(P.notes || '')}</textarea></label>
    <div class="row" style="grid-column:1/-1;margin:0"><button class="btn p">Kaydet</button><span class="muted">Mekan değişirse aynı mekanlı (ya da mekanı boş) çekimler de güncellenir.</span><span class="grow"></span><button type="button" class="btn" onclick="A.planDel(${P.id},${rows.length})">Planı sil</button></div></form>` : ''}
  <div class="card" id="infoCard"><div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">Çekim bilgisi</h3>
      <a class="btn" href="/api/shoot-plans/${P.id}/info/preview" target="_blank" rel="noopener">Önizle</a>${sendBtns('shoot_info', P.title + ' · Çekim bilgisi').replace(active.length ? '' : 'disabled title="Önce plana çekim ekleyin"', '')}<a class="btn p" onclick="A.cvSoon()" href="/api/shoot-plans/${P.id}/info/pdf">İndir</a>${W ? `<button class="btn" onclick="A.infoCanva(${P.id},this)">Canva'da aç</button>` : ''}</div>
    <div class="cvst" data-kind="shoot_info" data-ref="${P.id}"></div>
    <p class="muted" style="margin:6px 0 10px">Influencer'a gönderilecek dikey belge: kapak (marka logosu), mutabakat formu (içerik onay süreci, kullanım hakkı, taahhüt), çekim brief'i ve tıklanabilir çekim konumu (planın mekanı ve harita bağlantısı). Fiyat ve iç not girmez.</p>
    ${W ? `<form id="inff"><div class="form" style="padding:0;border:0;box-shadow:none">
      <label>Yeniden paylaşım izni (ay)<input type="number" name="repost_months" min="0" max="60" value="${esc(info.repost_months ?? 6)}"></label>
      <label>Reklam kullanım süresi (ay) <span class="muted">0 = reklam yok</span><input type="number" name="ad_months" min="0" max="60" value="${esc(info.ad_months ?? 6)}"></label>
      <label style="grid-column:1/-1">Brief açıklaması<input name="intro" value="${esc(info.intro || '')}" placeholder="Markanın bizden çekimde öncelik tanımamızı istediği maddeler."></label></div>
      <h4 style="margin:12px 0 6px">Brief maddeleri</h4><div id="briefItems"></div>
      <div class="row"><button type="button" class="btn s" id="biAdd">+ Madde ekle</button>${d.campaign_brief ? '<button type="button" class="btn s" id="biCamp">Kampanya brief’ini ekle</button>' : ''}</div>
      <label style="display:block;margin-top:10px">Ek notlar <span class="muted">(her satır bir madde)</span><textarea name="notes" rows="3">${esc(info.notes || '')}</textarea></label>
      <label class="row" style="margin:8px 0;gap:6px"><input type="checkbox" name="show_schedule" value="1" ${info.show_schedule ? 'checked' : ''}> Çekim takvimi sayfası ekle (influencer · tarih · saat)</label>
      <div class="row"><button class="btn p">Çekim bilgisini kaydet</button></div></form>` : ''}</div>
  ${shareList([...shP.map((x) => ({ ...x, kind: 'Çekim planı' })), ...shI.map((x) => ({ ...x, kind: 'Çekim bilgisi' }))], W)}`);
  if (W) {
    $('#plf').onsubmit = async (e) => { e.preventDefault(); const r = await api('/shoot-plans/' + P.id, { method: 'PUT', body: { ...formData(e.target), brand_id: P.brand_id } }); toast(`Plan kaydedildi${r.shoots_updated ? ` · ${r.shoots_updated} çekimin mekanı güncellendi` : ''}`); route(); };
    const items = (info.brief || []).map((x) => ({ ...x }));
    const drawItems = () => {
      $('#briefItems').innerHTML = items.length ? items.map((it, i) => `<div class="bitem" data-i="${i}"><div class="row" style="margin:0 0 4px"><b class="muted">${i + 1}.</b><input data-k="title" value="${esc(it.title)}" placeholder="Başlık (ör. İçerik, Şube çekimi, Ürün seçimi)" class="grow" aria-label="${i + 1}. madde başlığı">
        <button type="button" class="btn s" data-mv="-1" aria-label="Yukarı taşı" ${i ? '' : 'disabled'}>↑</button><button type="button" class="btn s" data-mv="1" aria-label="Aşağı taşı" ${i < items.length - 1 ? '' : 'disabled'}>↓</button><button type="button" class="btn s" data-rm aria-label="Maddeyi sil">×</button></div>
        <textarea data-k="text" rows="3" placeholder="Markanın bu konudaki isteği" aria-label="${i + 1}. madde metni">${esc(it.text)}</textarea></div>`).join('') : '<p class="muted">Henüz madde yok. Markanın çekimde öncelik verilmesini istediği konuları ekleyin (ör. İçerik, Şube çekimi, Ürün seçimi).</p>';
      $('#briefItems').querySelectorAll('[data-k]').forEach((el) => el.oninput = () => { items[+el.closest('[data-i]').dataset.i][el.dataset.k] = el.value; });
      $('#briefItems').querySelectorAll('[data-mv]').forEach((b) => b.onclick = () => { const i = +b.closest('[data-i]').dataset.i, j = i + +b.dataset.mv; [items[i], items[j]] = [items[j], items[i]]; drawItems(); });
      $('#briefItems').querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { items.splice(+b.closest('[data-i]').dataset.i, 1); drawItems(); });
    };
    drawItems();
    $('#biAdd').onclick = () => { items.push({ title: '', text: '' }); drawItems(); $('#briefItems [data-i]:last-child input')?.focus(); };
    if ($('#biCamp')) $('#biCamp').onclick = () => { items.push({ title: 'İçerik', text: d.campaign_brief }); drawItems(); };
    $('#inff').onsubmit = async (e) => {
      e.preventDefault(); const f = formData(e.target);
      await api('/shoot-plans/' + P.id, { method: 'PUT', body: { brand_id: P.brand_id, info: { intro: f.intro, brief: items, notes: f.notes, repost_months: +f.repost_months, ad_months: +f.ad_months, show_schedule: !!f.show_schedule } } });
      toast('Çekim bilgisi kaydedildi'); route();
    };
  }
}
A.planRowSave = async (id, btn) => {
  const tr = btn.closest('tr'); const g = (k) => tr.querySelector(`[data-f=${k}]`).value;
  btn.disabled = true;
  try { const r = await api('/shoots/' + id, { method: 'PUT', body: { date: g('date'), start_time: g('start_time'), end_time: g('end_time'), status: g('status') } }); toast(`Çekim kaydedildi${r.posts_moved ? ` · ${r.posts_moved} bağlı paylaşım kaydırıldı` : ''}${r.posts_cancelled ? ` · ${r.posts_cancelled} paylaşım iptal edildi` : ''}`); await routeKeepDirty(id); }
  finally { if (btn.isConnected) btn.disabled = false; }
};
A.planDel = async (id, n) => {
  if (!confirm(n ? `Plan ve içindeki ${n} çekim silinsin mi? Bu çekimlerden açılmış ve henüz paylaşılmamış paylaşımlar da silinir; markaya gönderilen bağlantılar çalışmaz.` : 'Boş plan silinsin mi?')) return;
  const r = await api('/shoot-plans/' + id, { method: 'DELETE' }); toast(`Plan silindi${r.shoots_removed ? ` · ${r.shoots_removed} çekim` : ''}`); location.hash = '#/shoots';
};
A.planCanva = async (id, btn) => {
  btn.disabled = true; const t = btn.textContent; btn.textContent = 'Canva’ya aktarılıyor…';
  try { const r = await api('/shares/canva', { body: { kind: 'shoot_plan', ref_id: id } }); toast(r.same ? 'Canva’daki kopya güncel; açılıyor' : 'Çekim planı Canva’ya kaydedildi; açılıyor'); if (r.edit_url) window.open(r.edit_url, '_blank', 'noopener'); A.cvRefresh(); }
  finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = t; } }
};
A.infoCanva = async (id, btn) => {
  btn.disabled = true; const t = btn.textContent; btn.textContent = 'Canva’ya aktarılıyor…';
  try { const r = await api('/shares/canva', { body: { kind: 'shoot_info', ref_id: id } }); toast(r.same ? 'Canva’daki kopya güncel; açılıyor' : 'Çekim bilgisi Canva’ya kaydedildi; açılıyor'); if (r.edit_url) window.open(r.edit_url, '_blank', 'noopener'); A.cvRefresh(); }
  finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = t; } }
};

// ---------- Markaya özel bağlantı (PDF olarak gönder) ----------
function shareList(list, W) {
  if (!list.length) return '';
  return `<div class="card"><h3 style="margin-top:0">Gönderilen bağlantılar</h3><table><tr><th>Belge</th><th>Oluşturma</th><th>Geçerlilik</th><th class="n">Açılma</th><th></th></tr>
    ${list.map((x) => `<tr><td>${esc(x.kind)}${x.opts?.mode ? ` <span class="muted">· ${esc(QL_MODES[x.opts.mode] || x.opts.mode)}</span>` : ''}</td><td class="muted">${esc(new Date(x.created_at).toLocaleDateString('tr-TR'))}</td><td class="muted">${esc(new Date(x.expires_at).toLocaleDateString('tr-TR'))}</td><td class="n"><button type="button" class="linkbtn" onclick='A.shareViews(${jsAttr(x.token)})' title="Açılma geçmişi">${x.views || 0}</button>${x.pdf_downloads ? `<div class="muted">${x.pdf_downloads} PDF indirme</div>` : ''}${x.last_viewed_at ? `<div class="muted">son: ${esc(new Date(x.last_viewed_at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</div>` : ''}</td>
    <td class="nw"><button class="btn s" onclick='A.copyLink(${jsAttr(x.url)})'>Kopyala</button> <a class="btn s" href="${esc(safeUrl(x.url + '?onizle=1'))}" target="_blank" rel="noopener" title="Önizleme olarak açılır; açılma sayısına eklenmez">Aç</a>${W ? ` <button class="btn s" onclick='A.shareRevoke(${jsAttr(x.token)})'>İptal et</button>` : ''}</td></tr>`).join('')}</table></div>`;
}
A.shareViews = async (token) => {
  const d = await api('/shares/' + encodeURIComponent(token) + '/views');
  document.querySelector('.dlgwrap')?.remove();
  const w = document.createElement('div'); w.className = 'dlgwrap';
  const when = (t) => new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const real = d.rows.filter((r) => !r.bot);
  w.innerHTML = `<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="svT" style="max-width:520px"><h3 id="svT" style="margin-top:0">Açılma geçmişi</h3>
    <div class="kpi"><div>Açılma<b>${d.views}</b></div><div>Farklı cihaz<b>${d.visitors}</b></div><div>PDF indirme<b>${d.pdf}</b></div></div>
    <p class="muted">Panelden “Aç” ile yapılan önizlemeler ve WhatsApp / e-posta bağlantı önizlemeleri sayılmaz${d.previews ? ` (${d.previews} önizleme ayrıldı)` : ''}. Bağlantı açıldığında zil simgesine bildirim düşer.</p>
    ${real.length ? `<div class="scroll" style="max-height:320px"><table><tr><th>Zaman</th><th>Ne</th><th>Cihaz</th><th>Ziyaretçi</th></tr>${real.map((r) => `<tr><td>${esc(when(r.at))}</td><td>${r.what === 'pdf' ? 'PDF indirdi' : 'Sayfayı açtı'}</td><td>${esc(r.device || '')}</td><td class="muted">#${esc(String(r.visitor || '').slice(0, 5))}</td></tr>`).join('')}</table></div>` : '<p class="muted">Henüz açılmadı.</p>'}
    <div class="row"><button class="btn" id="svClose">Kapat</button></div></div>`;
  document.body.appendChild(w); const close = () => w.remove(); w.onclick = (e) => { if (e.target === w) close(); }; w.querySelector('#svClose').onclick = close;
};
A.copyLink = async (url) => { try { await navigator.clipboard.writeText(url); toast('Bağlantı kopyalandı'); } catch { prompt('Bağlantıyı kopyalayın', url); } };
A.shareRevoke = async (token) => { if (!confirm('Bağlantı iptal edilsin mi? Markada açık olsa bile bir daha açılmaz.')) return; await api('/shares/' + token, { method: 'DELETE' }); toast('Bağlantı iptal edildi'); document.querySelector('.dlgwrap')?.remove(); route(); };
A.docShare = async (kind, refId, opts = {}, title = '') => {
  const r = await api('/shares', { body: { kind, ref_id: refId, opts } });
  document.querySelector('.dlgwrap')?.remove();
  const msg = `${title}: ${r.url}`;
  const w = document.createElement('div'); w.className = 'dlgwrap';
  w.innerHTML = `<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgT"><h3 id="dlgT" style="margin-top:0">Markaya özel bağlantı</h3>
    <p class="muted" style="margin-top:0">${esc(title)} — bağlantıyı açan kişi yalnızca bu belgeyi görür ve “PDF indir” ile indirebilir. ${esc(new Date(r.expires_at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }))} tarihine kadar geçerli; plan ya da teklif değişirse bağlantıda güncel hali görünür.${r.reused ? ' Bu belge için daha önce oluşturulan bağlantı kullanılıyor.' : ''}</p>
    <div class="row"><input readonly id="dlgUrl" class="grow" value="${esc(r.url)}" aria-label="Bağlantı"><button class="btn p" id="dlgCopy">Kopyala</button></div>
    <div class="row"><a class="btn s" href="${esc(safeUrl(r.url + '?onizle=1'))}" target="_blank" rel="noopener" title="Önizleme: açılma sayısına eklenmez">Aç</a><a class="btn s" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">WhatsApp’a aktar</a><a class="btn s" href="mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(msg)}">E-postaya aktar</a><span class="grow"></span><button class="btn s" id="dlgRev">Bağlantıyı iptal et</button><button class="btn s" id="dlgClose">Kapat</button></div></div>`;
  document.body.appendChild(w);
  const close = () => { w.remove(); document.removeEventListener('keydown', esc_); route(); };
  const esc_ = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc_);
  w.onclick = (e) => { if (e.target === w) close(); };
  $('#dlgClose').onclick = close;
  $('#dlgCopy').onclick = () => A.copyLink(r.url);
  $('#dlgRev').onclick = () => A.shareRevoke(r.token);
  $('#dlgUrl').select(); $('#dlgCopy').focus();
  try { await navigator.clipboard.writeText(r.url); toast('Bağlantı oluşturuldu ve kopyalandı'); } catch { /* izin yoksa kullanıcı kopyalar */ }
  A.cvSoon();
};
// Belgenin Canva kopyası: indirme/gönderme sonrası arka planda kaydedilir; durum satırı kendini yeniler
A.cvRefresh = async (tries = 0) => {
  let again = false;
  for (const el of document.querySelectorAll('.cvst')) {
    const mode = el.dataset.kind === 'quote_list' ? $('#qlMode')?.value : '';
    let d; try { d = await api(`/shares/canva?kind=${el.dataset.kind}&ref_id=${el.dataset.ref}${mode ? '&mode=' + mode : ''}`); } catch { continue; }
    const last = d.designs[0]; const ok = d.designs.find((x) => x.status === 'success');
    if (!d.connected) { el.innerHTML = `<span class="muted">Canva bağlı değil · <a href="#/integrations">bağlayınca</a> indirdiğin ve gönderdiğin belgeler Canva’ya da düzenlenebilir olarak kaydedilir.</span>`; continue; }
    if (last?.status === 'in_progress') again = true;
    el.innerHTML = `<span class="muted">Canva: </span>${last?.status === 'in_progress' ? '<span class="pill w">Canva’ya kaydediliyor…</span> ' : ''}${ok ? `<a href="${esc(safeUrl(ok.edit_url))}" target="_blank" rel="noopener">Canva’da düzenle ↗</a> <span class="muted">· ${esc(new Date(ok.created_at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}${ok.current ? ' · güncel' : ' · panelde sonradan değişiklik var (indirince ya da gönderince yeni kopya kaydedilir)'}</span>` : last?.status === 'failed' ? `<span class="pill r">Kaydedilemedi</span> <span class="muted">${esc(last.error || '')}</span>` : last ? '' : '<span class="muted">Henüz Canva kopyası yok; indirince ya da gönderince otomatik kaydedilir.</span>'}`;
  }
  clearTimeout(A._cvT); if (again && tries < 20) A._cvT = setTimeout(() => A.cvRefresh(tries + 1), 6000);
};
A.cvSoon = () => { clearTimeout(A._cvT); A._cvT = setTimeout(() => A.cvRefresh(), 4000); };

// ---------- Influencer profili › Geçmiş çekimler ----------
const infTabs = (id, on) => `<div class="seg inftabs" role="tablist">${[['', 'Profil'], ['meta', 'Meta verileri'], ['sonuclar', 'Rapor sonuçları'], ['cekimler', 'Geçmiş çekimler']].map(([k, t]) => `<a role="tab" aria-selected="${on === k}" class="btn s ${on === k ? 'p' : ''}" href="#/influencer/${id}${k ? '/' + k : ''}">${t}</a>`).join('')}</div>`;
// Influencer profili › Rapor sonuçları: hangi markada ne kadar verimli (rapor ortalamasına göre endeks)
const VERDICT = { guclu: ['Güçlü', 'g'], ortalama: ['Ortalama', ''], zayif: ['Zayıf', 'r'] };
const vPill = (k) => k ? `<span class="pill ${VERDICT[k][1]}">${VERDICT[k][0]}</span>` : '<span class="muted">—</span>';
const ixf = (n) => n == null ? '—' : `${n}`;
async function influencerResults(id) {
  const [i, d] = await Promise.all([api('/influencers/' + id), api(`/influencers/${id}/report-results`)]);
  const S = d.summary; const costOk = can('inf.cost');
  shell('influencers', `<div class="row">${i.photo_url ? `<img src="${esc(safeUrl(i.photo_url))}" alt="${esc(i.name)}" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:2px solid var(--t)">` : ''}<h1 class="grow" style="margin:0">${esc(i.name)} ${blPill(i)}</h1><span>${i.accounts.map(hlink).join(' ')}</span></div>
  ${infTabs(id, 'sonuclar')}
  ${d.rows.length ? `<div class="kpi" style="margin:12px 0"><div>Rapor<b>${S.works}</b></div><div>Marka<b>${S.brands}</b></div><div>Genel endeks<b>${ixf(S.index)}</b><span class="muted">100 = rapordaki ortalama üretici</span></div>${S.best ? `<div>En verimli<b>${esc(S.best.brand)}</b><span class="muted">endeks ${ixf(S.best.index)}</span></div>` : ''}${S.weakest && S.weakest.brand_id !== S.best?.brand_id ? `<div>En zayıf<b>${esc(S.weakest.brand)}</b><span class="muted">endeks ${ixf(S.weakest.index)}</span></div>` : ''}</div>
  <p class="muted" style="max-width:90ch">Endeks, bu üreticinin o rapordaki video başına izlenmesi ve etkileşim oranının, aynı rapordaki üreticilerin ortalamasına oranıdır (100 = ortalama). ${100 + d.band} ve üstü “Güçlü”, ${100 - d.band} ve altı “Zayıf”. İzlenme/takipçi, kitlesinin ne kadarına ulaştığını; kaydetme+gönderme oranı içeriğin ne kadar değer gördüğünü gösterir.</p>
  <div class="card"><h3 style="margin-top:0">Marka bazında</h3><table><tr><th>Marka</th><th class="n">Rapor</th><th class="n">Toplam izlenme</th><th class="n">Etkileşim</th><th class="n">Endeks</th><th>Sonuç</th></tr>
    ${d.brands.map((b) => `<tr><td>${brandLogo({ name: b.brand, logo_url: b.logo_url }, 28)} <a href="#/brand/${b.brand_id}">${esc(b.brand)}</a></td><td class="n">${b.works}</td><td class="n">${numf(b.views)}</td><td class="n">${pctf(b.er)}</td><td class="n"><b>${ixf(b.index)}</b></td><td>${vPill(b.verdict)}</td></tr>`).join('')}</table></div>
  <div class="card"><h3 style="margin-top:0">Rapor bazında</h3><div class="scroll"><table><tr><th>Rapor</th><th class="n">İzlenme</th><th class="n">Hikâye</th><th class="n">Beğeni</th><th class="n">Yorum</th><th class="n">Kaydetme</th><th class="n">Gönderme</th><th class="n">Etkileşim</th><th class="n">İzlenme / takipçi</th><th class="n">Kaydet+gönder</th><th class="n">Sıra</th><th class="n">Endeks</th>${costOk ? '<th class="n">1.000 izlenme maliyeti</th>' : ''}<th>Sonuç</th></tr>
    ${d.rows.map((x) => `<tr><td><a href="#/report/${x.report_id}"><b>${esc(x.brand)}</b></a><div class="muted">${esc(x.title)}${x.period ? ' · ' + esc(x.period) : ''}</div></td><td class="n">${numf(x.views)}${x.report_avg_views ? `<div class="muted">ort. ${numf(x.report_avg_views)}</div>` : ''}</td><td class="n">${numf(x.story_views)}${x.story_rate != null ? `<div class="muted">%${numf(x.story_rate)} takipçi</div>` : ''}</td><td class="n">${numf(x.likes)}</td><td class="n">${numf(x.comments)}</td><td class="n">${numf(x.saves)}</td><td class="n">${numf(x.shares)}</td>
      <td class="n">${pctf(x.er)}${x.report_er != null ? `<div class="muted">ort. ${pctf(x.report_er)}</div>` : ''}</td><td class="n">${x.view_rate != null ? '%' + numf(x.view_rate) : '—'}</td><td class="n">${x.save_share_rate != null ? '%' + numf(x.save_share_rate) : '—'}</td><td class="n">${x.rank ? `${x.rank}/${x.creators}` : '—'}</td><td class="n"><b>${ixf(x.index)}</b><div class="muted">izl. ${ixf(x.views_index)} · etk. ${ixf(x.er_index)}</div></td>
      ${costOk ? `<td class="n">${x.cost?.cpm != null ? money(x.cost.cpm, 'TRY') + `<div class="muted">${x.cost.same_brand ? 'bu markanın teklifi' : 'tahmini · ' + esc(x.cost.from_brand) + ' teklifi'}</div>` : '—'}</td>` : ''}<td>${vPill(x.verdict)}</td></tr>`).join('')}</table></div></div>`
  : `<div class="card muted" style="margin-top:12px">Bu üretici henüz bir sonuç raporunda yok. Raporlar › Yeni rapor ile video bağlantıları ya da elle girilen sonuçlar eklendiğinde marka bazında verimi burada görünür.</div>`}`);
}
async function influencerShoots(id) {
  const [i, d] = await Promise.all([api('/influencers/' + id), api(`/shoots?influencer_id=${id}&any_date=1&desc=1`)]);
  const today = isoD(new Date());
  const up = d.rows.filter((s) => (!s.date || s.date >= today) && s.status !== 'iptal').sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  const past = d.rows.filter((s) => s.date && s.date < today);
  const done = past.filter((s) => s.status === 'cekildi').length; const brands = new Set(d.rows.map((s) => s.brand).filter(Boolean));
  const tbl = (list) => `<table><tr><th>Tarih</th><th>Saat</th><th>Marka · plan</th><th>Kampanya</th><th>Mekan</th><th>Durum</th></tr>${list.map((s) => `<tr><td class="nw">${s.date ? esc(shootDay(s.date, true)) + ` <span class="muted">${esc(s.date.slice(0, 4))}</span>` : '<span class="pill w">Belirlenecek</span>'}</td><td>${esc(s.start_time ? s.start_time + (s.end_time ? '–' + s.end_time : '') : '—')}</td>
    <td>${s.brand ? `<b>${esc(s.brand)}</b>` : '—'}${s.plan_id ? `<div><a href="#/shoot-plan/${s.plan_id}">${esc(s.plan_title || 'Çekim planı')}</a></div>` : ''}</td><td>${s.campaign_id ? `<a href="#/campaign/${s.campaign_id}">${esc(s.campaign)}</a>` : '—'}</td>
    <td>${s.location ? (s.maps_url ? `<a href="${esc(safeUrl(s.maps_url))}" target="_blank" rel="noopener">${esc(s.location)}</a>` : esc(s.location)) : '—'}</td><td><span class="pill ${SH_ST[s.status]?.[1] || ''}">${esc(SH_ST[s.status]?.[0] || s.status)}</span></td></tr>`).join('')}</table>`;
  shell('influencers', `<div class="row">${i.photo_url ? `<img src="${esc(safeUrl(i.photo_url))}" alt="${esc(i.name)}" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:2px solid var(--t)">` : ''}<h1 class="grow" style="margin:0">${esc(i.name)} ${blPill(i)}</h1><span>${i.accounts.map(hlink).join(' ')}</span></div>
  ${infTabs(id, 'cekimler')}
  <div class="kpi" style="margin:12px 0"><div>Toplam çekim<b>${d.rows.length}</b></div><div>Geçmiş<b>${past.length}</b></div><div>Çekildi<b>${done}</b></div><div>Yaklaşan<b>${up.length}</b></div><div>Marka<b>${brands.size}</b></div></div>
  ${up.length ? `<div class="card"><h3 style="margin-top:0">Yaklaşan ve tarihi belirlenecek</h3>${tbl(up)}</div>` : ''}
  <div class="card"><h3 style="margin-top:0">Geçmiş çekimler</h3>${past.length ? tbl(past) : '<p class="muted">Bu influencer ile geçmiş tarihli çekim yok.</p>'}</div>`);
}

// ---------- Hukuk: sözleşme şablonları (Word ya da metin) → marka / influencer bilgisiyle doldurulmuş sözleşme ----------
const PARTY_TR = { marka: 'Marka', influencer: 'Influencer', ikisi: 'Marka + influencer' };
const hukukTabs = (on) => `<div class="tabs">${can('brand.w') || can('inf.w') ? `<a href="#/legal" class="${on === 'legal' ? 'on' : ''}">Sözleşmeler</a>` : ''}<a href="#/rights" class="${on === 'rights' ? 'on' : ''}">Kullanım hakları</a></div>`;
async function legalPage(_id, _sub, qs = {}) {
  const [tpls, contracts, F, brandsL, infs, camps] = await Promise.all([api('/legal/templates'), api('/legal/contracts'), api('/legal/fields'), api('/brands'), api('/influencers'), api('/campaigns')]);
  const opt = (list, sel, lab = (x) => x.name) => list.map((x) => `<option value="${x.id}" ${String(sel ?? '') === String(x.id) ? 'selected' : ''}>${esc(lab(x))}</option>`).join('');
  const sortTr = (l) => l.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'tr'));
  const tab = qs.sekme || (tpls.length ? 'olustur' : 'sablonlar');
  const tabs = `<div class="seg" role="tablist" style="margin:8px 0 14px">${[['olustur', 'Sözleşme oluştur'], ['sablonlar', `Şablonlar (${tpls.length})`], ['arsiv', `Oluşturulanlar (${contracts.length})`]].map(([k, t]) => `<a role="tab" aria-selected="${tab === k}" class="btn s ${tab === k ? 'p' : ''}" href="#/legal?sekme=${k}">${t}</a>`).join('')}</div>`;
  const fieldHelp = `<details class="fhelp"><summary>Şablonda kullanılabilen alanlar</summary><p class="muted">Word dosyasına ya da metne alanı süslü parantezle yazın, ör. <code>{{marka_unvani}}</code>. Bu listedekiler panelden otomatik dolar; listede olmayan her alan (ör. <code>{{tckn}}</code>, <code>{{iban}}</code>) sözleşme oluştururken elle girilir.</p>
    <div class="fchips">${F.fields.map((f) => `<button type="button" class="chip" data-ins="{{${esc(f.key)}}}" title="${esc(f.label)}"><code>{{${esc(f.key)}}}</code> <span>${esc(f.label)}${f.cost ? ' · yalnızca maliyet yetkisi' : ''}</span></button>`).join('')}</div></details>`;
  let body = '';
  if (tab === 'olustur') {
    body = tpls.length ? `<form class="card form" id="lgf"><label>Şablon<select name="template_id" id="lgT" required><option value="">— Şablon seç —</option>${tpls.map((t) => `<option value="${t.id}" data-party="${esc(t.party)}" ${String(qs.sablon) === String(t.id) ? 'selected' : ''}>${esc(t.name)} · ${t.format === 'docx' ? 'Word' : 'Metin'}</option>`).join('')}</select></label>
      <label>Marka<select name="brand_id" id="lgB"><option value="">—</option>${opt(sortTr(brandsL), qs.marka)}</select></label>
      <label>Influencer<select name="influencer_id" id="lgI"><option value="">—</option>${opt(sortTr(infs), qs.influencer, (i) => `${i.name}${i.accounts?.[0]?.handle ? ' (@' + i.accounts[0].handle + ')' : ''}`)}</select></label>
      <label>Kampanya <span class="muted">(içerikler, tarih, reklam süresi${can('inf.cost') ? ', ücret' : ''})</span><select name="campaign_id" id="lgC"><option value="">—</option>${opt(camps, qs.kampanya)}</select></label>
      <div class="row" style="grid-column:1/-1;margin:0"><button class="btn p">Bilgileri getir</button><span class="muted">Seçtiğin marka/influencer/kampanyadan alanlar doldurulur; sonra kontrol edip sözleşmeyi oluşturursun.</span></div></form>
      <div id="lgFill"></div>`
      : `<div class="card muted">Henüz sözleşme şablonu yok. “Şablonlar” sekmesinden Word dosyası yükleyin ya da metin şablonu yazın.</div>`;
  } else if (tab === 'sablonlar') {
    body = `<div class="card"><div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">Sözleşme şablonları</h3>${tpls.some((t) => t.preset) && tpls.filter((t) => t.preset).length >= 2 ? '' : '<button class="btn" onclick="A.lgPresets()">Hazır şablonları geri yükle</button>'}<button class="btn p" onclick="A.lgTplForm()">+ Şablon ekle</button></div>
      <p class="muted" style="margin:6px 0 0;max-width:80ch">Hazır şablonlar: Influencer İş Birliği Sözleşmesi (mutabakat formundaki içerik onayı, 6 ay paylaşım + reklam kullanım hakkı, taahhüt ve cezai şart) ve Marka Hizmet Sözleşmesi. Genel bir taslaktır; her iş için alanları kontrol et, imzadan önce avukatına okut.</p>
      <div id="lgTpl"></div>
      ${tpls.length ? `<table><tr><th>Şablon</th><th>Taraf</th><th>Biçim</th><th>Alanlar</th><th></th></tr>${tpls.map((t) => `<tr><td><b>${esc(t.name)}</b>${t.preset ? ' <span class="pill g" title="Infy’nin hazırladığı temel şablon; düzenleyebilirsin">Hazır</span>' : ''}${t.file_name ? `<div class="muted">${esc(t.file_name)}</div>` : ''}</td><td>${esc(PARTY_TR[t.party] || '')}</td><td>${t.format === 'docx' ? 'Word (.docx)' : 'Metin'}</td>
        <td>${t.fields.length ? t.fields.map((f) => `<span class="pill ${f.auto ? 'g' : 'w'}" title="${f.auto ? 'Panelden dolar' : 'Elle girilir'}">${esc(f.label)}</span>`).join(' ') : '<span class="muted">Alan yok</span>'}</td>
        <td class="nw"><a class="btn s p" href="#/legal?sekme=olustur&sablon=${t.id}">Kullan</a> ${t.format === 'docx' ? `<a class="btn s" href="/api/legal/templates/${t.id}/file">Word</a>` : ''} <button class="btn s" onclick="A.lgTplForm(${t.id})">Düzenle</button> <button class="btn s" onclick="A.lgTplDel(${t.id})">Sil</button></td></tr>`).join('')}</table>` : '<p class="muted">Henüz şablon yok. Sözleşme örneklerinizi Word dosyası olarak yükleyebilir ya da metin olarak yapıştırabilirsiniz.</p>'}</div>
      <div class="card">${fieldHelp}</div>`;
  } else {
    body = `<div class="card">${contracts.length ? `<table><tr><th>Sözleşme</th><th>Marka</th><th>Influencer</th><th>Kampanya</th><th>Oluşturma</th><th></th></tr>${contracts.map((c) => `<tr><td><b>${esc(c.title)}</b><div class="muted">${esc(c.template_name || '')} · ${c.format === 'docx' ? 'Word' : 'Metin'}${c.has_cost ? ' · ücret içerir' : ''}</div></td>
      <td>${c.brand_id ? `<a href="#/brand/${c.brand_id}">${esc(c.brand)}</a>` : '—'}</td><td>${c.influencer_id ? `<a href="#/influencer/${c.influencer_id}">${esc(c.influencer)}</a>` : '—'}</td><td>${c.campaign_id ? `<a href="#/campaign/${c.campaign_id}">${esc(c.campaign)}</a>` : '—'}</td>
      <td class="muted">${esc(new Date(c.created_at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}${c.created_by_name ? '<br>' + esc(c.created_by_name) : ''}</td>
      <td class="nw">${c.locked ? '<span class="muted">Ücret içerir · maliyet yetkisi gerekir</span>' : `<a class="btn s p" href="/api/legal/contracts/${c.id}/docx">Word</a>${c.format === 'text' ? ` <a class="btn s" href="/api/legal/contracts/${c.id}/pdf">PDF</a> <a class="btn s" href="/api/legal/contracts/${c.id}/preview" target="_blank" rel="noopener">Önizle</a>` : ''} <button class="btn s" onclick="A.lgDel(${c.id})">Sil</button>`}</td></tr>`).join('')}</table>` : '<p class="muted">Henüz oluşturulmuş sözleşme yok.</p>'}</div>`;
  }
  shell('legal', `<div class="row"><h1 class="grow">Hukuk</h1></div>${hukukTabs('legal')}<p class="muted" style="margin:0">Ajansın sözleşme taslakları. Hazır “Infy temel” influencer ve marka sözleşmeleri Türk mevzuatına (TBK, FSEK, KVKK, Ticari Reklam Yönetmeliği md. 23/A) göre hazırlanmıştır; imzadan önce avukatına kontrol ettirmeni öneririz. Şablondaki alanlar seçilen marka, influencer ve kampanyanın bilgileriyle doldurulur; Word şablonu Word olarak, metin şablonu Word ve PDF olarak iner. Influencer ücreti (alış) yalnızca maliyet yetkisi olan kullanıcılarda dolar; müşteri fiyatı ve marj sözleşmeye girmez.</p>${tabs}${body}`);
  if (tab === 'olustur' && tpls.length) {
    const hint = () => { const pt = $('#lgT').selectedOptions[0]?.dataset.party; $('#lgB').closest('label').style.opacity = pt === 'influencer' ? .6 : 1; $('#lgI').closest('label').style.opacity = pt === 'marka' ? .6 : 1; };
    $('#lgT').onchange = hint; hint();
    $('#lgC').onchange = () => { const c = camps.find((x) => String(x.id) === $('#lgC').value); if (c?.brand_id && !$('#lgB').value) $('#lgB').value = c.brand_id; };
    $('#lgf').onsubmit = async (e) => {
      e.preventDefault(); const f = formData(e.target); const r = await api('/legal/prefill', { body: f });
      const t = tpls.find((x) => String(x.id) === f.template_id);
      const names = [brandsL.find((b) => String(b.id) === f.brand_id)?.name, infs.find((i) => String(i.id) === f.influencer_id)?.name].filter(Boolean);
      $('#lgFill').innerHTML = `<form class="card form" id="lgv"><h3 style="grid-column:1/-1;margin:0">Alanlar <span class="muted" style="font-weight:400">· otomatik dolanları kontrol et, boş olanları doldur</span></h3>
        <label style="grid-column:1/-1">Sözleşme adı<input name="__title" value="${esc(`${t.name}${names.length ? ' — ' + names.join(' · ') : ''}`)}"></label>
        ${r.fields.length ? r.fields.map((x) => `<label class="${x.value ? '' : 'empty'}"><span>${esc(x.label)} ${x.auto ? '<span class="pill g">panelden</span>' : '<span class="pill w">elle</span>'}</span>${(x.value || '').length > 60 ? `<textarea name="${esc(x.key)}" rows="3" ${x.locked ? 'disabled' : ''}>${esc(x.value)}</textarea>` : `<input name="${esc(x.key)}" value="${esc(x.value)}" ${x.locked ? 'disabled placeholder="Maliyet yetkisi gerekir"' : ''}>`}</label>`).join('') : '<p class="muted" style="grid-column:1/-1">Bu şablonda doldurulacak alan yok; sözleşme olduğu gibi oluşturulur.</p>'}
        <div class="row" style="grid-column:1/-1;margin:0"><button class="btn p">Sözleşmeyi oluştur</button><span class="muted" id="lgMsg" role="status"></span></div></form>`;
      $('#lgv').onsubmit = async (ev) => {
        ev.preventDefault(); const { __title, ...values } = formData(ev.target);
        const c = await api('/legal/contracts', { body: { ...f, title: __title, values } });
        $('#lgMsg').innerHTML = `Oluşturuldu: <a class="btn s p" href="/api/legal/contracts/${c.id}/docx">Word indir</a>${c.format === 'text' ? ` <a class="btn s" href="/api/legal/contracts/${c.id}/pdf">PDF indir</a> <a class="btn s" href="/api/legal/contracts/${c.id}/preview" target="_blank" rel="noopener">Önizle</a>` : ''}${c.empty.length ? ` <span class="warn" style="display:inline-block;padding:4px 8px">Boş kalan: ${esc(c.empty.join(', '))}</span>` : ''}`;
        toast('Sözleşme oluşturuldu');
      };
      $('#lgFill').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    if (qs.sablon && (qs.marka || qs.influencer)) $('#lgf').requestSubmit();
  }
  document.querySelectorAll('[data-ins]').forEach((b) => b.onclick = () => { const ta = $('#lgBody'); if (!ta) { navigator.clipboard?.writeText(b.dataset.ins).then(() => toast(b.dataset.ins + ' kopyalandı')).catch(() => {}); return; } const p = ta.selectionStart ?? ta.value.length; ta.setRangeText(b.dataset.ins, p, ta.selectionEnd ?? p, 'end'); ta.focus(); });
  LG_CTX = { tpls, fieldHelp };
}
let LG_CTX = null;
A.lgPresets = async () => { await api('/legal/presets/restore', { body: {} }); toast('Hazır şablonlar eklendi'); route(); };
A.lgTplForm = (id) => {
  const t = id ? LG_CTX.tpls.find((x) => x.id === id) : null;
  $('#lgTpl').innerHTML = `<form class="card form" id="lgtf" style="margin:10px 0"><h3 style="grid-column:1/-1;margin:0">${t ? 'Şablonu düzenle' : 'Yeni şablon'}</h3>
    <label>Şablon adı<input name="name" value="${esc(t?.name || '')}" required placeholder="ör. Influencer İş Birliği Sözleşmesi"></label>
    <label>Taraf<select name="party">${Object.entries(PARTY_TR).map(([k, v]) => `<option value="${k}" ${(t?.party || 'ikisi') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    ${t?.format === 'text' ? '' : `<label style="grid-column:1/-1">Word dosyası (.docx)${t ? ' <span class="muted">— yeni dosya seçersen eskisinin yerine geçer</span>' : ''}<input type="file" name="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"></label>`}
    ${t?.format === 'docx' ? '' : `<label style="grid-column:1/-1">${t ? 'Metin' : 'ya da metin olarak yaz / yapıştır'}<textarea name="body" id="lgBody" rows="14" placeholder="İŞ BİRLİĞİ SÖZLEŞMESİ&#10;&#10;İşbu sözleşme {{ajans_unvani}} ile {{influencer_adi}} arasında {{tarih}} tarihinde…">${esc(t?.body || '')}</textarea></label>`}
    <div style="grid-column:1/-1">${LG_CTX.fieldHelp}</div>
    <div class="row" style="grid-column:1/-1;margin:0"><button class="btn p">Kaydet</button><button type="button" class="btn" onclick="$('#lgTpl').innerHTML=''">Vazgeç</button></div></form>`;
  document.querySelectorAll('#lgtf [data-ins]').forEach((b) => b.onclick = () => { const ta = $('#lgBody'); if (!ta) { navigator.clipboard?.writeText(b.dataset.ins).then(() => toast(b.dataset.ins + ' kopyalandı — Word dosyasına yapıştırın')).catch(() => {}); return; } const p = ta.selectionStart ?? ta.value.length; ta.setRangeText(b.dataset.ins, p, ta.selectionEnd ?? p, 'end'); ta.focus(); });
  $('#lgtf').onsubmit = async (e) => {
    e.preventDefault(); const fd = new FormData(e.target); const file = fd.get('file');
    const b = { name: fd.get('name'), party: fd.get('party') };
    if (file && file.size) { if (!/\.docx$/i.test(file.name)) return toast('Word dosyası .docx olmalı (eski .doc biçimini Word’de “Farklı kaydet › .docx” ile çevirin)'); b.data = await fileB64(file); b.filename = file.name; }
    else if (fd.get('body') !== null) b.body = fd.get('body');
    else if (!t) return toast('Word dosyası seçin ya da metin yazın');
    const r = t ? await api('/legal/templates/' + t.id, { method: 'PUT', body: b }) : await api('/legal/templates', { body: b });
    const manual = r.fields.filter((f) => !f.auto).map((f) => f.label);
    toast(`Şablon kaydedildi · ${r.fields.length} alan${manual.length ? ` (elle girilecek: ${manual.join(', ')})` : ''}`, 7000); route();
  };
  $('#lgtf input[name=name]').focus();
};
A.lgTplDel = async (id) => { if (!confirm('Şablon silinsin mi? Daha önce oluşturulan sözleşmeler silinmez.')) return; await api('/legal/templates/' + id, { method: 'DELETE' }); toast('Şablon silindi'); route(); };
A.lgDel = async (id) => { if (!confirm('Sözleşme silinsin mi?')) return; await api('/legal/contracts/' + id, { method: 'DELETE' }); toast('Sözleşme silindi'); route(); };

// ---------- Paylaşım takvimi: seçilen influencerların hangi gün, hangi platformda ne paylaşacağı ----------
const PO_ST = { planlandi: ['Planlandı', ''], onaylandi: ['Onaylandı', 'g'], paylasildi: ['Paylaşıldı', 'g'], ertelendi: ['Ertelendi', 'w'], iptal: ['İptal', 'r'] };
const PO_TYPES = { reels: 'Reels', story: 'Story', post: 'Gönderi', carousel: 'Kaydırmalı gönderi', collab: 'Collab paylaşım', tiktok: 'TikTok video', youtube: 'YouTube video', shorts: 'YouTube Shorts', diger: 'Diğer' };
const PO_PLAT = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', diger: 'Diğer' };
let PO_CTX = null;
async function postsPage(_id, _sub, qs = {}) {
  const view = sessionStorage.pview || (innerWidth <= 900 ? 'liste' : 'hafta');
  const f = JSON.parse(sessionStorage.pf || '{}');
  if (qs.kampanya) { f.campaign_id = qs.kampanya; sessionStorage.pf = JSON.stringify(f); }
  const anchor = sessionStorage.panchor || isoD(new Date());
  let from, to, label;
  if (view === 'ay') { const a = parseD(anchor); from = isoD(new Date(a.getFullYear(), a.getMonth(), 1)); to = isoD(new Date(a.getFullYear(), a.getMonth() + 1, 0)); label = a.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }); }
  else if (view === 'hafta') { const a = parseD(anchor); const dow = (a.getDay() + 6) % 7; from = addD(anchor, -dow); to = addD(from, 6); label = `${parseD(from).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} – ${parseD(to).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}`; }
  else { from = anchor; to = addD(anchor, 59); label = `${parseD(from).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} – ${parseD(to).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' })}`; }
  const qp = new URLSearchParams(Object.entries({ from, to, ...f }).filter(([, v]) => v)).toString();
  const [d, brandsL, camps, infs, team] = await Promise.all([api('/posts?' + qp), api('/brands'), api('/campaigns'), api('/influencers'), api('/team')]);
  PO_CTX = { rows: d.rows, brandsL, camps, infs, team, from, to, f };
  const W = can('campaign.w') || can('deliv.w');
  const opt = (list, sel) => list.map((x) => `<option value="${x.id}" ${String(sel) === String(x.id) ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  const st = (p) => { const [t, c] = PO_ST[p.status] || [p.status, '']; return `<span class="pill ${c}">${t}</span>`; };
  const item = (p) => `<div class="shoot post st-${esc(p.status)}" ${W ? `role="button" tabindex="0" onclick="if(!event.target.closest('a,button'))A.postEdit(${p.id})" onkeydown="if(event.key==='Enter'&&event.target===this)A.postEdit(${p.id})"` : ''}>
    <div class="row" style="margin:0"><b class="grow">${esc(p.time || 'Saat yok')}</b>${st(p)}</div>
    <div><b>${esc(p.influencer || p.title || '')}</b> ${hlink({ handle: p.handle, platform: p.handle_platform })}</div>
    <div>${esc(p.platform_tr)} · ${esc(p.type_tr)}</div>
    ${p.brand || p.campaign ? `<div class="muted">${esc([p.brand, p.campaign].filter(Boolean).join(' · '))}</div>` : ''}
    ${p.link ? `<div><a href="${esc(safeUrl(p.link))}" target="_blank" rel="noopener">Paylaşımı aç</a></div>` : ''}
    ${W && !['paylasildi', 'iptal'].includes(p.status) ? `<div><button type="button" class="btn s" onclick="A.postDone(${p.id})">✓ Paylaşıldı</button></div>` : ''}</div>`;
  const byDay = {}; for (const p of d.rows) (byDay[p.date] ||= []).push(p);
  const todayIso = isoD(new Date());
  let body = '';
  if (view === 'hafta') {
    body = `<div class="week">${Array.from({ length: 7 }, (_, i) => { const day = addD(from, i); return `<div class="wday ${day === todayIso ? 'today' : ''}"><h4>${esc(shootDay(day, true))}</h4>${(byDay[day] || []).map(item).join('') || '<div class="muted">—</div>'}${W ? `<button class="btn s wadd" onclick="A.postNew('${day}')" aria-label="${esc(shootDay(day))} için paylaşım ekle">+</button>` : ''}</div>`; }).join('')}</div>`;
  } else if (view === 'ay') {
    const first = (parseD(from).getDay() + 6) % 7; const days = parseD(to).getDate();
    body = `<div class="cal">${['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((x) => `<b>${x}</b>`).join('')}${'<div></div>'.repeat(first)}${Array.from({ length: days }, (_, i) => { const day = addD(from, i); return `<div class="${day === todayIso ? 'today' : ''}"><b>${i + 1}</b>${(byDay[day] || []).map((p) => `<span class="pill ${PO_ST[p.status]?.[1] || ''}" ${W ? `role="button" tabindex="0" onclick="A.postEdit(${p.id})"` : ''} title="${esc([p.time, p.influencer, p.type_tr, p.brand].filter(Boolean).join(' · '))}">${esc(p.time || '')} ${esc(p.handle ? '@' + p.handle : p.influencer || p.title || '')} · ${esc(p.type_tr)}</span>`).join('')}</div>`; }).join('')}</div>`;
  } else {
    body = Object.keys(byDay).length ? Object.entries(byDay).map(([day, list]) => `<h3 class="dayh ${day === todayIso ? 'today' : ''}">${esc(shootDay(day))}</h3><div class="shootlist">${list.map(item).join('')}</div>`).join('') : '<div class="card muted">Bu aralıkta paylaşım yok. “Toplu planla” ile seçtiğin influencerlara gün atayabilirsin.</div>';
  }
  shell('posts', `<div class="row"><h1 class="grow">Paylaşım takvimi</h1>${W ? '<button class="btn p" onclick="A.postPlan()">Toplu planla</button><button class="btn" onclick="A.postNew()">+ Paylaşım ekle</button>' : ''}</div>
  <p class="muted">Kim, hangi gün, hangi platformda ne paylaşacak. Kayıtlar <a href="#/calendar">İçerik takviminde</a> çekimlerle birlikte görünür.</p>
  <div id="pform"></div>
  <div class="row shbar"><div class="seg">${[['hafta', 'Hafta'], ['ay', 'Ay'], ['liste', 'Liste']].map(([k, t]) => `<button class="btn s ${view === k ? 'p' : ''}" onclick="sessionStorage.pview='${k}';route()">${t}</button>`).join('')}</div>
    <button class="btn s" onclick="A.postNav(-1)" aria-label="Önceki">‹</button><button class="btn s" onclick="sessionStorage.panchor='';route()">Bugün</button><button class="btn s" onclick="A.postNav(1)" aria-label="Sonraki">›</button><b class="grow">${esc(label)}</b><span class="muted">${d.rows.length} paylaşım</span></div>
  <form class="row" onchange="A.postFilter(this)">
    <select name="brand_id"><option value="">Tüm markalar</option>${opt(brandsL, f.brand_id)}</select>
    <select name="campaign_id"><option value="">Tüm kampanyalar</option>${opt(camps, f.campaign_id)}</select>
    <select name="influencer_id"><option value="">Tüm influencerlar</option>${opt(infs, f.influencer_id)}</select>
    <select name="platform"><option value="">Tüm platformlar</option>${Object.entries(PO_PLAT).map(([k, t]) => `<option value="${k}" ${f.platform === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
  </form>
  ${body}`);
}
A.postNav = (dir) => {
  const view = sessionStorage.pview || (innerWidth <= 900 ? 'liste' : 'hafta'); const a = parseD(sessionStorage.panchor || isoD(new Date()));
  if (view === 'ay') a.setMonth(a.getMonth() + dir); else a.setDate(a.getDate() + (view === 'hafta' ? 7 : 60) * dir);
  sessionStorage.panchor = isoD(a); route();
};
A.postFilter = (form) => { sessionStorage.pf = JSON.stringify(Object.fromEntries(Object.entries(formData(form)).filter(([, v]) => v))); route(); };
const poScroll = () => $('#pform').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
const poTypeOpts = (sel) => Object.entries(PO_TYPES).map(([k, t]) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${t}</option>`).join('');
const poPlatOpts = (sel) => Object.entries(PO_PLAT).map(([k, t]) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${t}</option>`).join('');
const poPlatFor = (type) => (type === 'tiktok' ? 'tiktok' : type === 'youtube' || type === 'shorts' ? 'youtube' : 'instagram');
A.poPlat = (sel) => { sel.form.platform.value = poPlatFor(sel.value); };
A.postNew = (date) => A.postForm({ date: date || isoD(new Date()), status: 'planlandi', content_type: 'reels', platform: 'instagram', brand_id: PO_CTX?.f.brand_id, campaign_id: PO_CTX?.f.campaign_id, assignee_id: ME.user.id });
A.postEdit = (id) => A.postForm(PO_CTX.rows.find((x) => x.id === id));
A.postForm = (p) => {
  const { brandsL, camps, infs, team } = PO_CTX;
  const opt = (list, sel) => list.map((x) => `<option value="${x.id}" ${String(sel ?? '') === String(x.id) ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  $('#pform').innerHTML = `<form class="card form" id="poform"><h3 style="grid-column:1/-1;margin:0">${p.id ? 'Paylaşımı düzenle' : 'Yeni paylaşım'}</h3>
    <label>Tarih*<input type="date" name="date" value="${esc(p.date || '')}" required></label>
    <label>Saat<input type="time" name="time" value="${esc(p.time || '')}"></label>
    <label>Durum<select name="status">${Object.entries(PO_ST).map(([k, [t]]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Influencer<select name="influencer_id"><option value="">Seçin…</option>${opt(infs, p.influencer_id)}</select></label>
    <label>İçerik türü<select name="content_type" onchange="A.poPlat(this)">${poTypeOpts(p.content_type)}</select></label>
    <label>Platform<select name="platform">${poPlatOpts(p.platform)}</select></label>
    <label>Marka<select name="brand_id"><option value="">—</option>${opt(brandsL, p.brand_id)}</select></label>
    <label>Kampanya<select name="campaign_id"><option value="">—</option>${opt(camps, p.campaign_id)}</select></label>
    <label>Ekipten sorumlu<select name="assignee_id"><option value="">—</option>${opt(team, p.assignee_id)}</select></label>
    <label>Paylaşım bağlantısı<input name="link" value="${esc(p.link || '')}" placeholder="https://www.instagram.com/reel/…"></label>
    <label>Başlık (influencer yoksa)<input name="title" value="${esc(p.title || '')}"></label>
    <label style="grid-column:1/-1">Not<textarea name="notes" rows="2">${esc(p.notes || '')}</textarea></label>
    ${p.deliverable_id ? `<input type="hidden" name="deliverable_id" value="${esc(p.deliverable_id)}"><p class="muted" style="grid-column:1/-1;margin:0">Kampanya içeriğine bağlı: ${esc(PO_TYPES[p.deliverable_type] || p.deliverable_type || '')}</p>` : ''}
    <div class="row" style="grid-column:1/-1;margin:0"><button class="btn p">Kaydet</button><button type="button" class="btn" onclick="$('#pform').innerHTML=''">Vazgeç</button>${p.id ? `<span class="grow"></span><button type="button" class="btn" onclick="A.postDel(${p.id})">Sil</button>` : ''}</div></form>`;
  $('#poform').onsubmit = async (e) => {
    e.preventDefault(); const b = formData(e.target);
    if (p.id) await api('/posts/' + p.id, { method: 'PUT', body: b }); else await api('/posts', { body: b });
    toast(p.id ? 'Paylaşım güncellendi' : 'Paylaşım eklendi'); sessionStorage.panchor = b.date; route();
  };
  poScroll();
};
A.postDel = async (id) => { if (!confirm('Paylaşım takvimden silinsin mi?')) return; await api('/posts/' + id, { method: 'DELETE' }); toast('Paylaşım silindi'); route(); };
A.postDone = async (id) => {
  const link = prompt('Paylaşım bağlantısı (isteğe bağlı)', '');
  if (link === null) return;
  await api('/posts/' + id, { method: 'PUT', body: { status: 'paylasildi', ...(link.trim() ? { link: link.trim() } : {}) } });
  toast('Paylaşıldı olarak işaretlendi'); route();
};
// Toplu planlama: marka/kampanya + ortak tür/platform; influencer seç, her birine gün (ve saat) ver
A.postPlan = async () => {
  const { brandsL, camps, infs, team, f } = PO_CTX;
  const opt = (list, sel) => list.map((x) => `<option value="${x.id}" ${String(sel ?? '') === String(x.id) ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  $('#pform').innerHTML = `<form class="card" id="ppform"><h3 style="margin:0 0 8px">Toplu paylaşım planı</h3>
    <div class="form" style="padding:0;border:0;box-shadow:none">
    <label>Marka<select name="brand_id"><option value="">—</option>${opt(brandsL, f.brand_id)}</select></label>
    <label>Kampanya<select name="campaign_id" id="ppCamp"><option value="">— (havuzdan seç)</option>${opt(camps, f.campaign_id)}</select></label>
    <label>İçerik türü<select name="content_type" id="ppType">${poTypeOpts('reels')}</select></label>
    <label>Platform<select name="platform" id="ppPlat">${poPlatOpts('instagram')}</select></label>
    <label>Ekipten sorumlu<select name="assignee_id"><option value="">—</option>${opt(team, ME.user.id)}</select></label>
    <label>Varsayılan saat<input type="time" id="ppTime"></label></div>
    <div id="ppPick" style="margin-top:10px"></div>
    <div class="row" style="margin:10px 0 4px"><label class="row" style="margin:0;gap:6px">İlk gün <input type="date" id="ppStart" value="${esc(isoD(new Date()))}"></label>
      <label class="row" style="margin:0;gap:6px">Aralık <select id="ppGap"><option value="0">aynı gün</option><option value="1" selected>her gün</option><option value="2">2 günde bir</option><option value="3">3 günde bir</option><option value="7">haftada bir</option></select></label>
      <button type="button" class="btn s" onclick="A.ppSpread()">Seçilenlere sırayla dağıt</button></div>
    <div id="ppRows"></div>
    <div class="row" style="margin:10px 0 0"><button class="btn p" id="ppSave">Planı kaydet</button><button type="button" class="btn" onclick="$('#pform').innerHTML=''">Vazgeç</button><span class="muted" id="ppMsg"></span></div></form>`;
  const PP = { sel: new Map(), cands: null };
  A._pp = PP;
  const rowsHtml = () => {
    const list = [...PP.sel.values()];
    $('#ppRows').innerHTML = list.length ? `<table><tr><th>Influencer</th><th>İçerik</th><th>Tarih*</th><th>Saat</th><th></th></tr>${list.map((r) => `<tr data-k="${esc(r.key)}"><td><b>${esc(r.influencer || '')}</b> ${r.handle ? '@' + esc(r.handle) : ''}</td>
      <td><select data-f="content_type">${poTypeOpts(r.content_type || $('#ppType').value)}</select></td>
      <td><input type="date" data-f="date" value="${esc(r.date || '')}" required></td><td><input type="time" data-f="time" value="${esc(r.time || '')}"></td>
      <td><button type="button" class="btn s" onclick="A.ppDrop('${esc(r.key)}')" aria-label="Çıkar">×</button></td></tr>`).join('')}</table>` : '<p class="muted">Yukarıdan influencer seçin; seçilenler burada gün ve saatleriyle listelenir.</p>';
    $('#ppRows').querySelectorAll('[data-f]').forEach((el) => el.onchange = () => { const r = PP.sel.get(el.closest('tr').dataset.k); r[el.dataset.f] = el.value; });
  };
  A._ppRows = rowsHtml;
  const pick = async () => {
    const cid = $('#ppCamp').value;
    if (cid) {
      const c = await api(`/campaigns/${cid}/post-candidates`);
      PP.cands = c.rows;
      $('#ppPick').innerHTML = c.rows.length ? `<b>Kampanya içerikleri</b> <span class="muted">— işaretlediklerine gün ver</span><div class="pplist">${c.rows.map((r) => `<label class="ppi"><input type="checkbox" data-d="${r.deliverable_id}" ${PP.sel.has('d' + r.deliverable_id) ? 'checked' : ''}> ${esc(r.influencer || '?')} ${r.handle ? '<span class="muted">@' + esc(r.handle) + '</span>' : ''} · ${esc(r.type_tr)}${r.planned ? ` <span class="pill">planlı ${esc(r.planned)}</span>` : ''}</label>`).join('')}</div>` : '<p class="muted">Bu kampanyada içerik yok; havuzdan seçmek için kampanyayı boş bırakın.</p>';
      $('#ppPick').querySelectorAll('input[data-d]').forEach((el) => el.onchange = () => {
        const r = PP.cands.find((x) => String(x.deliverable_id) === el.dataset.d); const key = 'd' + r.deliverable_id;
        if (el.checked) PP.sel.set(key, { key, deliverable_id: r.deliverable_id, influencer_id: r.influencer_id, influencer: r.influencer, handle: r.handle, content_type: r.content_type, date: r.publish_date || '', time: $('#ppTime').value }); else PP.sel.delete(key);
        rowsHtml();
      });
    } else {
      $('#ppPick').innerHTML = `<b>Influencer havuzu</b> <input type="search" id="ppQ" placeholder="Ad ile ara" style="margin-left:8px"><div class="pplist" id="ppInf"></div>`;
      const draw = () => { const qq = infQ($('#ppQ').value); $('#ppInf').innerHTML = infs.filter((i) => infHit(i, qq)).slice(0, 200).map((i) => `<label class="ppi"><input type="checkbox" data-i="${i.id}" ${PP.sel.has('i' + i.id) ? 'checked' : ''}> ${esc(i.name)}</label>`).join('') || '<span class="muted">Bulunamadı</span>';
        $('#ppInf').querySelectorAll('input[data-i]').forEach((el) => el.onchange = () => { const i = infs.find((x) => String(x.id) === el.dataset.i); const key = 'i' + i.id; if (el.checked) PP.sel.set(key, { key, influencer_id: i.id, influencer: i.name, content_type: $('#ppType').value, date: '', time: $('#ppTime').value }); else PP.sel.delete(key); rowsHtml(); }); };
      $('#ppQ').oninput = draw; draw();
    }
  };
  $('#ppCamp').onchange = () => { PP.sel.clear(); pick(); rowsHtml(); };
  $('#ppType').onchange = () => { $('#ppPlat').value = poPlatFor($('#ppType').value); };
  $('#ppform').onsubmit = async (e) => {
    e.preventDefault();
    const list = [...PP.sel.values()];
    if (!list.length) { $('#ppMsg').textContent = 'En az bir influencer seçin'; return; }
    if (list.some((r) => !r.date)) { $('#ppMsg').textContent = 'Her satıra tarih verin (ya da “sırayla dağıt”)'; return; }
    const b = formData(e.target);
    const r = await api('/posts/bulk', { body: { brand_id: b.brand_id, campaign_id: b.campaign_id, platform: b.platform, assignee_id: b.assignee_id, items: list.map((x) => ({ influencer_id: x.influencer_id, deliverable_id: x.deliverable_id, content_type: x.content_type, date: x.date, time: x.time || $('#ppTime').value || null })) } });
    toast(`${r.created} paylaşım takvime eklendi`); sessionStorage.panchor = list.map((x) => x.date).sort()[0]; route();
  };
  await pick(); rowsHtml(); poScroll();
};
A.ppDrop = (key) => { A._pp.sel.delete(key); const cb = document.querySelector(`#ppPick input[data-${key[0]}="${key.slice(1)}"]`); if (cb) cb.checked = false; A._ppRows(); };
A.ppSpread = () => {
  const start = $('#ppStart').value; if (!start) return; const gap = +$('#ppGap').value;
  [...A._pp.sel.values()].forEach((r, i) => { r.date = addD(start, i * gap); if (!r.time && $('#ppTime').value) r.time = $('#ppTime').value; });
  A._ppRows();
};

// ---------- Bildirimler (web sitesi başvuruları vb.) ----------
let NOTIF = { unread: 0, items: [] };
const timeAgo = (iso) => { const s = (Date.now() - Date.parse(iso)) / 1000; if (s < 60) return 'az önce'; if (s < 3600) return Math.floor(s / 60) + ' dk önce'; if (s < 86400) return Math.floor(s / 3600) + ' sa önce'; if (s < 7 * 86400) return Math.floor(s / 86400) + ' gün önce'; return new Date(iso).toLocaleDateString('tr-TR'); };
function paintBell() {
  document.querySelectorAll('.bell').forEach((b) => { const d = b.querySelector('.bdot'); d.hidden = !NOTIF.unread; d.textContent = NOTIF.unread > 9 ? '9+' : NOTIF.unread || ''; b.setAttribute('aria-label', NOTIF.unread ? `Bildirimler, ${NOTIF.unread} okunmamış` : 'Bildirimler'); });
  document.title = (NOTIF.unread ? `(${NOTIF.unread}) ` : '') + 'Infy Ajans Paneli';
}
async function pollNotif() {
  if (!ME || document.hidden) return;
  try { const r = await fetch('/api/notifications'); if (!r.ok) return; const d = await r.json(); const prev = NOTIF.unread; NOTIF = d; paintBell(); if (d.unread > prev && prev >= 0 && $('#npop')) renderNotifPop(); } catch { /* çevrimdışı */ }
}
setInterval(pollNotif, 45_000); document.addEventListener('visibilitychange', pollNotif); setTimeout(pollNotif, 800);
function renderNotifPop() {
  const pop = $('#npop'); if (!pop) return;
  pop.innerHTML = `<div class="nphead"><b>Bildirimler</b>${NOTIF.unread ? `<button type="button" class="btn s" onclick="A.notifReadAll()">Tümünü okundu say</button>` : ''}<button type="button" class="npx" onclick="A.notifClose()" aria-label="Kapat">×</button></div>
    <div class="nplist">${NOTIF.items.length ? NOTIF.items.map((n) => `<a href="${esc(/^#\/[\w/?=&-]*$/.test(n.link || '') ? n.link : '#/today')}" class="nitem ${n.read_at ? '' : 'unread'}" onclick="A.notifGo(${n.id})"><span class="nk ${esc(n.kind || '')}"></span><span><b>${esc(n.title)}</b>${n.body ? `<span class="muted">${esc(n.body)}</span>` : ''}<span class="muted">${timeAgo(n.created_at)}</span></span></a>`).join('') : '<div class="muted" style="padding:16px">Henüz bildirim yok. Web sitesinden marka ya da influencer başvurusu gelince burada görünür.</div>'}</div>`;
}
A.notifOpen = async (btn) => {
  if ($('#npop')) return A.notifClose();
  const pop = document.createElement('div'); pop.id = 'npop'; pop.className = 'npop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Bildirimler');
  const r = btn.getBoundingClientRect(); const mobile = innerWidth <= 900;
  if (!mobile) { pop.style.left = Math.max(8, r.left) + 'px'; pop.style.top = r.bottom + 8 + 'px'; }
  document.body.appendChild(pop); renderNotifPop();
  await pollNotif(); renderNotifPop();
  setTimeout(() => document.addEventListener('click', A._npOutside), 0);
};
A._npOutside = (e) => { if (!e.target.closest('#npop, .bell')) A.notifClose(); };
A.notifClose = () => { $('#npop')?.remove(); document.removeEventListener('click', A._npOutside); };
A.notifGo = async (id) => { A.notifClose(); await api('/notifications/read', { body: { ids: [id] } }).catch(() => {}); pollNotif(); };
A.notifReadAll = async () => { await api('/notifications/read', { body: { all: true } }); await pollNotif(); renderNotifPop(); };
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#npop')) A.notifClose(); });
addEventListener('hashchange', () => A.notifClose());

// ---------- Web sitesi başvuruları (Markalar ve Influencer havuzu içinde sekme) ----------
const APP_ST = { yeni: ['Yeni', 'w'], incelendi: ['İncelendi', ''], eklendi: ['Eklendi', 'g'], reddedildi: ['Reddedildi', 'r'] };
// ---- Bölüm altı Excel / CSV indir-yükle (çekim planı, raporlar, teklifler, influencer havuzu, finans) ----
function ioAppend(section, o = {}) { const m = $('main'); if (!m || m.querySelector('#io_card_' + section)) return; m.insertAdjacentHTML('beforeend', ioCard(section, o)); }
function ioCard(section, { label = '', query = '', upload = true, note = '', uploadHref = '' } = {}) {
  const q = query ? '&' + query : '';
  return `<section class="card iocard" id="io_card_${section}" style="margin-top:26px"><div class="row" style="margin:0"><h3 class="grow" style="margin:0">Excel / CSV</h3>
    <a class="btn s" href="/api/io/${section}/export?format=xlsx${q}" download>⬇ Excel indir</a><a class="btn s" href="/api/io/${section}/export?format=csv${q}" download>⬇ CSV indir</a></div>
    <p class="muted" style="margin:6px 0 0">${esc(label)}${label ? ' · ' : ''}Excel’de Türkçe karakterler ve sütunlar bozulmadan açılır.</p>
    ${upload ? `<div class="row"><span class="muted grow" style="max-width:70ch">${note}</span>${uploadHref ? `<a class="btn s" href="${uploadHref}">⬆ Dosyadan yükle</a>` : `<a class="btn s" href="/api/io/${section}/template?format=xlsx" download>Örnek şablon</a><label class="btn s">⬆ Dosyadan yükle<input type="file" accept=".xlsx,.csv" hidden onchange="A.ioUp('${section}',this)"></label>`}</div><div id="io_${section}" aria-live="polite"></div>` : ''}</section>`;
}
let IOF = null;
A.ioUp = async (sec, input) => {
  const f = input.files[0]; input.value = ''; if (!f) return; const box = $('#io_' + sec); if (!box) return;
  box.innerHTML = '<p class="muted">Dosya okunuyor…</p>';
  try {
    const data = String(await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); })).split(',')[1];
    IOF = { sec, filename: f.name, data };
    const d = await api(`/io/${sec}/import`, { body: { filename: f.name, data, dry: true } });
    box.innerHTML = `<div class="card" style="margin-top:10px;background:var(--surface,#fff)"><b>${esc(f.name)}</b> · ${d.rows} satır
      ${d.summary.length ? `<ul style="margin:8px 0">${d.summary.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${d.errors.length ? `<div class="warn"><b>${d.errors.length} satır yüklenemez:</b><ul style="margin:4px 0">${d.errors.slice(0, 12).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${d.errors.length > 12 ? '…' : ''}</div>` : ''}
      <div class="row">${d.groups ? `<button class="btn p" onclick="A.ioGo(this,${d.errors.length ? 1 : 0})">${d.errors.length ? 'Hatalıları atlayıp yükle' : 'Yükle'}</button>` : '<span class="muted">Yüklenecek satır yok.</span>'}<button class="btn" onclick="A.ioCancel('${sec}')">Vazgeç</button></div></div>`;
  } catch (e) { box.innerHTML = `<div class="warn">${esc(e.message || 'Dosya okunamadı')}</div>`; }
};
A.ioGo = async (btn, skip) => {
  if (!IOF) return; btn.disabled = true; btn.textContent = 'Yükleniyor…';
  try {
    const r = await api(`/io/${IOF.sec}/import`, { body: { filename: IOF.filename, data: IOF.data, skip_errors: !!skip } });
    toast(`${r.done} kayıt oluşturuldu${r.failed.length ? ` · ${r.failed.length} grup yüklenemedi` : ''}`);
    if (r.failed.length) { $('#io_' + IOF.sec).innerHTML = `<div class="warn">${r.failed.map((x) => `<div>${esc(x)}</div>`).join('')}</div>`; IOF = null; return; }
    IOF = null; route();
  } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Yükle'; } }
};
A.ioCancel = (sec) => { const b = $('#io_' + sec); if (b) b.innerHTML = ''; IOF = null; };
function appTabs(kind, on, newCount) {
  const base = kind === 'brand' ? 'brands' : 'influencers';
  return `<div class="tabs"><a href="#/${base}" class="${on ? '' : 'on'}">${kind === 'brand' ? 'Markalar' : 'Havuz'}</a>${kind === 'brand' ? '' : `<a href="#/influencers/blacklist" class="${on === 'bl' ? 'on' : ''}">Kara liste</a>`}<a href="#/${base}/applications" class="${on === true ? 'on' : ''}">${kind === 'brand' ? 'Marka başvuruları' : 'Influencer başvuruları'}${newCount ? ` <span class="pill w">${newCount} yeni</span>` : ''}</a></div>`;
}
async function applicationsView(kind, qs = {}) {
  const st = qs.durum || '';
  const d = await api(`/applications?kind=${kind}${st ? '&status=' + st : ''}`);
  const W = kind === 'brand' ? can('brand.w') : can('inf.w');
  const page = kind === 'brand' ? 'brands' : 'influencers';
  const total = Object.values(d.counts).reduce((a, b) => a + b, 0);
  const filt = `<div class="row">${[['', 'Tümü', total], ...Object.entries(APP_ST).map(([k, [t]]) => [k, t, d.counts[k] || 0])].map(([k, t, n]) => `<a class="btn s ${st === k ? 'p' : ''}" href="#/${page}/applications${k ? '?durum=' + k : ''}">${t} <span class="muted" style="color:inherit">${n}</span></a>`).join('')}<span class="grow"></span>${ME.user.role === 'owner' ? `<button class="btn s" onclick="A.appImport(this,'${kind}')">Eski site kayıtlarını aktar</button>` : ''}</div>`;
  const ext = (href, text) => `<a href="${esc(safeUrl(href))}" target="_blank" rel="noopener">${esc(text)}</a>`;
  const webLink = (w) => w ? ext(/^https?:/i.test(w) ? w : 'https://' + w.replace(/^\/+/, ''), w.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')) : '—';
  const socialLink = (v) => {
    const t = String(v || '').trim(); if (!t) return '—';
    if (/^https?:\/\//i.test(t) || /^(www\.)?(instagram|tiktok|youtube|youtu)\.(com|be)\//i.test(t)) {
      const href = /^https?:/i.test(t) ? t : 'https://' + t;
      let label = t; try { const u = new URL(href); const seg = u.pathname.split('/').filter(Boolean)[0] || ''; label = (/tiktok/.test(u.hostname) ? 'TikTok ' : /youtu/.test(u.hostname) ? 'YouTube ' : '') + (seg ? '@' + seg.replace(/^@/, '') : u.hostname); } catch { /* bağlantı değil */ }
      return ext(href, label);
    }
    const h = t.replace(/^@/, '').split(/[\s/]/)[0];
    return /^[\w.]{2,40}$/.test(h) ? ext('https://www.instagram.com/' + h + '/', '@' + h) : esc(t);
  };
  const contact = (a) => [a.email ? `<a href="mailto:${esc(a.email)}">${esc(a.email)}</a>` : '', a.phone ? `<a href="tel:${esc(a.phone.replace(/[^\d+]/g, ''))}">${esc(a.phone)}</a>` : ''].filter(Boolean).join('<br>') || '—';
  const msg = (m) => !m ? '' : m.length <= 90 ? esc(m) : `<details class="appmsg"><summary>${esc(m.slice(0, 80))}…</summary>${esc(m)}</details>`;
  const when = (iso) => `<span title="${esc(new Date(iso).toLocaleString('tr-TR'))}">${new Date(iso).toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', year: 'numeric' })}</span>`;
  const actions = (a) => {
    if (!W) return '';
    const link = a.brand_id ? `<a class="btn s" href="#/brand/${a.brand_id}">Markayı aç</a>` : a.influencer_id ? `<a class="btn s" href="#/influencer/${a.influencer_id}">Profili aç</a>` : '';
    return `<div class="appacts">${link || `<button class="btn p s" onclick="A.appConvert(${a.id},this)">${kind === 'brand' ? 'Markalara ekle' : 'Havuza ekle'}</button>`}${a.status === 'yeni' ? `<button class="btn s" onclick="A.appSet(${a.id},'incelendi')">İncelendi</button>` : ''}${a.status !== 'reddedildi' && !link ? `<button class="btn s" onclick="A.appSet(${a.id},'reddedildi')">Reddet</button>` : ''}${a.status === 'reddedildi' ? `<button class="btn s" onclick="A.appSet(${a.id},'yeni')">Geri al</button>` : ''}<button class="btn s" title="Kalıcı olarak sil" aria-label="Sil" onclick="A.appDel(${a.id})">Sil</button></div>`;
  };
  const st_ = (a) => { const [t, c] = APP_ST[a.status] || [a.status, '']; return `<span class="pill ${c}">${t}</span>`; };
  const head = kind === 'brand'
    ? '<tr><th>Tarih</th><th>Marka</th><th>Başvuran</th><th>İletişim</th><th>Web sitesi</th><th>Hedefler</th><th>Durum</th><th></th></tr>'
    : '<tr><th>Tarih</th><th>Ad soyad</th><th>Hesap</th><th class="n">Takipçi</th><th>Kategori</th><th>İletişim</th><th>Durum</th><th></th></tr>';
  const row = (a) => kind === 'brand'
    ? `<tr class="${a.status === 'yeni' ? 'isnew' : ''}"><td class="nw" data-l="Tarih">${when(a.created_at)}</td><td class="nw" data-l="Marka"><b>${esc(a.brand_name)}</b></td><td data-l="Başvuran">${esc(a.name)}${a.position ? `<div class="muted">${esc(a.position)}</div>` : ''}</td><td class="nw" data-l="İletişim">${contact(a)}</td><td class="nw" data-l="Web sitesi">${webLink(a.web)}</td><td class="appmsgcell" data-l="Hedefler">${msg(a.message)}</td><td data-l="Durum">${st_(a)}</td><td data-l="">${actions(a)}</td></tr>`
    : `<tr class="${a.status === 'yeni' ? 'isnew' : ''}"><td class="nw" data-l="Tarih">${when(a.created_at)}</td><td class="nw" data-l="Ad soyad"><b>${esc(a.name)}</b></td><td class="nw" data-l="Hesap">${socialLink(a.social)}</td><td class="n" data-l="Takipçi">${esc(a.followers || '—')}</td><td data-l="Kategori">${esc(a.category || '—')}</td><td class="nw" data-l="İletişim">${contact(a)}</td><td data-l="Durum">${st_(a)}</td><td data-l="">${actions(a)}</td></tr>`;
  return `${filt}${d.rows.length ? `<div class="scroll applist"><table>${head}${d.rows.map(row).join('')}</table></div>` : `<div class="card muted">${st ? 'Bu durumda başvuru yok.' : `Henüz başvuru yok. infy.com.tr'deki ${kind === 'brand' ? 'marka' : 'influencer'} başvuru formu doldurulunca burada görünür ve bildirim gelir.`}</div>`}`;
}
A.appSet = async (id, status) => { await api('/applications/' + id, { method: 'PUT', body: { status } }); route(); };
A.appDel = async (id) => { if (!confirm('Başvuru kalıcı olarak silinsin mi? (Kişisel bilgiler de silinir.)')) return; await api('/applications/' + id, { method: 'DELETE' }); toast('Başvuru silindi'); route(); };
A.appConvert = async (id, btn) => { btn.disabled = true; try { const r = await api(`/applications/${id}/convert`, { body: {} }); toast(r.kind === 'brand' ? 'Markalara eklendi' : 'Influencer havuzuna eklendi'); route(); } finally { btn.disabled = false; } };
A.appImport = async (btn, kind) => {
  if (!confirm('Eski site panelindeki (infy.com.tr/admin.html) marka ve influencer başvuruları bu panele aktarılsın mı? Daha önce aktarılanlar tekrar eklenmez.')) return;
  btn.disabled = true; btn.textContent = 'Aktarılıyor…';
  try { const r = await api('/applications/import-site', { body: {} }); toast(`Aktarıldı: ${r.brand} marka, ${r.influencer} influencer başvurusu${r.skipped ? ` (${r.skipped} zaten vardı / eksikti)` : ''}`, 8000); route(); }
  finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Eski site kayıtlarını aktar'; } }
};

async function brands(sub, _x, aqs = {}) {
  const ac = await api('/applications/counts').catch(() => ({ brand: 0 }));
  if (sub === 'applications') {
    const body = await applicationsView('brand', aqs);
    return shell('brands', `<div class="row"><h1 class="grow">Markalar ve satış fırsatları</h1></div>${appTabs('brand', true, ac.brand)}${body}`);
  }
  if (sub === 'parasut') return parasutBrandImport();
  if (sub === 'duplicates') return brandDuplicates();
  const q = sessionStorage.bq || ''; const [rows, dup] = await Promise.all([api('/brands?q=' + encodeURIComponent(q)), can('brand.w') ? api('/brand-duplicates').catch(() => ({ groups: [] })) : { groups: [] }]);
  const fin = can('finance.r');
  shell('brands', `<div class="row"><h1 class="grow">Markalar ve satış fırsatları</h1>${can('brand.w') && fin ? '<a class="btn" href="#/brands/parasut">Paraşüt’ten aktar</a> ' : ''}${can('brand.w') ? '<button class="btn p" onclick="A.newBrand()">+ Marka</button>' : ''}</div>
  ${appTabs('brand', false, ac.brand)}${dup.groups.length ? `<div class="warn"><b>${dup.groups.reduce((a, g) => a + g.items.length, 0)} marka, ${dup.groups.length} şirkete ait görünüyor</b> (aynı VKN ya da ticari unvan). <a href="#/brands/duplicates">Gözden geçir ve birleştir →</a></div>` : ''}<div id="nb"></div><input placeholder="Türkçe arama (ör. gastronomi, şef)" value="${esc(q)}" oninput="sessionStorage.bq=this.value;clearTimeout(window._t);window._t=setTimeout(route,300)">
  <table><tr><th>Marka</th><th>Sektör</th><th class="n">Tahmini bütçe</th>${fin ? '<th class="n">Faturalanan (KDV hariç)</th><th class="n">Kalan tahsilat</th>' : ''}<th>Sonraki adım</th><th>Takip</th></tr>
  ${rows.map((b) => `<tr><td><a href="#/brand/${b.id}" class="brandcell">${brandLogo(b, 32)}<span>${esc(b.name)}</span></a></td><td>${esc(b.sector)}</td><td class="n">${money(b.est_budget, b.currency)}</td>${fin ? `<td class="n">${b.billed?.length ? b.billed.map((t) => `${money(t.net, t.currency)} <span class="muted">· ${t.count} fatura</span>`).join('<br>') : '<span class="muted">—</span>'}</td><td class="n">${b.billed?.some((t) => t.remaining > 0) ? b.billed.filter((t) => t.remaining > 0).map((t) => money(t.remaining, t.currency)).join('<br>') : '<span class="muted">—</span>'}</td>` : ''}<td>${esc(b.next_step)}</td><td>${esc(b.follow_up || '')}</td></tr>`).join('')}</table>`);
}
// ---------- Aynı şirkete ait tekrar eden markalar ----------
async function brandDuplicates() {
  const d = await api('/brand-duplicates');
  const tag = (b) => [b.parasut && '<span class="pill g">Paraşüt carisi</span>', b.invoices && `<span class="pill">${b.invoices} fatura</span>`, b.usage && `<span class="pill">${b.usage} kayıt</span>`, !b.parasut && !b.invoices && !b.usage && '<span class="pill w">boş</span>'].filter(Boolean).join(' ');
  shell('brands', `<div class="row"><h1 class="grow">Aynı şirkete ait markalar</h1><a class="btn" href="#/brands">Markalara dön</a></div>
  <p class="muted">Aynı VKN/TCKN ya da aynı ticari unvanla kayıtlı markalar. Birleştirince seçtiğiniz markada kalınır; diğerinin fırsat, teklif, kampanya, kısa liste, çekim, rapor, Paraşüt carisi ve faturaları ona taşınır, boş alanları (logo, sektör, fatura bilgileri, kişiler) tamamlanır ve tekrar eden marka silinir. Kalan markanın adı değişmez. Bir şirketin gerçekten birden fazla markası varsa birleştirmeyin.</p>
  ${d.groups.length ? d.groups.map((g, gi) => `<div class="card dupg" data-g="${gi}"><div class="row" style="margin:0"><div class="grow"><b>${esc(g.legal_name || 'Ticari unvan yok')}</b> <span class="muted">${g.tax_number ? 'VKN/TCKN ' + esc(g.tax_number) : ''}</span></div></div>
    ${g.several_linked ? '<div class="warn" style="margin:8px 0">Bu şirketin birden fazla markası Paraşüt carisine bağlı; ayrı markalar olabilir, emin değilseniz birleştirmeyin.</div>' : ''}
    <table style="margin-top:8px"><tr><th>Kalacak</th><th>Marka</th><th>Durum</th><th>Eklenme</th></tr>${g.items.map((b) => `<tr><td><input type="radio" name="keep${gi}" value="${b.id}" ${b.id === g.keep ? 'checked' : ''}></td><td><a href="#/brand/${b.id}" class="brandcell">${brandLogo(b, 28)}<span>${esc(b.name)}</span></a></td><td>${tag(b)}</td><td class="nw muted">${b.created_at ? new Date(b.created_at).toLocaleString('tr-TR') : ''}</td></tr>`).join('')}</table>
    <div class="row" style="margin:8px 0 0"><button class="btn p" onclick="A.dupMerge(${gi})">Seçili markada birleştir</button></div></div>`).join('') : '<p class="muted">Aynı şirkete ait tekrar eden marka yok.</p>'}`);
  window._dup = d.groups;
}
A.dupMerge = async (gi) => {
  const g = window._dup[gi]; const keep = +document.querySelector(`input[name=keep${gi}]:checked`)?.value; if (!keep) return;
  const kept = g.items.find((b) => b.id === keep), others = g.items.filter((b) => b.id !== keep);
  if (!confirm(`${others.map((b) => '“' + b.name + '”').join(', ')} → “${kept.name}” markasına birleştirilecek ve silinecek. Kayıtları taşınır. Devam edilsin mi?`)) return;
  for (const b of others) await api(`/brands/${b.id}/merge`, { body: { into: keep } });
  toast(`${others.length} marka “${kept.name}” ile birleştirildi`); route();
};
A.brandMergeInto = async (id) => {
  const sel = $('#beMerge'); const src = +sel.value; if (!src) return toast('Birleştirilecek markayı seçin');
  const name = sel.options[sel.selectedIndex].text;
  if (!confirm(`“${name}” bu markaya birleştirilecek: kayıtları buraya taşınır ve “${name}” silinir. Devam edilsin mi?`)) return;
  await api(`/brands/${src}/merge`, { body: { into: id } }); toast(`“${name}” bu markayla birleştirildi`); route();
};
// ---------- Paraşüt carilerini markalara aktar ----------
const moneyList = (ts, k) => (ts || []).map((t) => money(t[k], t.currency)).join('<br>') || '—';
async function parasutBrandImport() {
  const d = await api('/parasut/brand-import');
  const cs = d.candidates;
  const opts = (c) => `<option value="new" ${c.suggestion.action === 'new' ? 'selected' : ''}>Yeni marka oluştur</option><option value="skip">Atla</option>
    <optgroup label="Mevcut markaya bağla">${d.brands.map((b) => `<option value="b${b.id}" ${c.suggestion.brand_id === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</optgroup>`;
  const nNew = cs.filter((c) => c.suggestion.action === 'new').length, nLink = cs.length - nNew;
  const lk = d.linked || [];
  const linkedHtml = lk.length ? `<div class="card"><div class="row" style="margin:0"><h2 class="grow" style="margin:0">Paneldeki markalar (${lk.length})</h2><button class="btn p" id="pbrBtn" onclick="A.pbRefresh()">↻ Paraşüt’ten güncelle</button></div>
    <p class="muted">Bu markaların Paraşüt carileri aktarıldı. “Paraşüt’ten güncelle” yalnızca bu markaların carilerini ve yeni faturalarını çeker; yeni marka açmaz, panelde verdiğiniz marka adı ve logo değişmez. Aynı VKN’li ya da aynı unvanlı yeni bir cari açılırsa o şirketin markasına kendiliğinden bağlanır.${d.connection?.last_sync_at ? ` Son eşitleme: ${new Date(d.connection.last_sync_at).toLocaleString('tr-TR')}.` : ''}</p>
    <div id="pbrMsg"></div>
    <div class="scroll"><table><tr><th>Marka</th><th>Paraşüt carisi (ticari unvan)</th><th class="n">Fatura</th><th>Son fatura</th></tr>
    ${lk.map((b) => `<tr><td>${brandLogo({ name: b.brand_name, logo_url: b.logo_url }, 28)} <a href="#/brand/${b.brand_id}"><b>${esc(b.brand_name)}</b></a></td><td class="muted">${b.contacts.map(esc).join('<br>')}</td><td class="n">${b.invoices}</td><td class="nw">${esc(b.last || '—')}</td></tr>`).join('')}</table></div></div>` : '';
  const newPart = (inner) => lk.length ? `<details class="card" ${cs.length && !lk.length ? 'open' : ''}><summary><b>Panelde olmayan yeni cariler (${cs.length})</b> <span class="muted">— yalnızca yeni bir müşteriyi markaya dönüştürmek isterseniz açın</span></summary>${inner}</details>` : inner;
  shell('brands', `<div class="row"><h1 class="grow">${lk.length ? 'Paraşüt markaları' : 'Paraşüt carilerini markalara aktar'}</h1><a class="btn" href="#/brands">Markalara dön</a></div>
  ${!d.connection ? '<div class="warn">Paraşüt bağlı değil. Ayarlar › Entegrasyonlar’dan bağlayıp Finans › “Tüm geçmişi çek” ile carileri çekin.</div>' : ''}
  ${d.auto_linked ? `<div class="ok">${d.auto_linked} cari, aynı VKN ya da unvanla paneldeki markasına bağlandı.</div>` : ''}
  ${linkedHtml}
  ${newPart(`<p class="muted">${cs.length} müşteri carisi bulundu (${nNew} yeni marka, ${nLink} mevcut markayla eşleşti). Ticari unvan ile marka adı çoğu zaman farklıdır: öneri önce fatura açıklamasından, yoksa unvandan gelir. Açıklamaya tıklarsanız marka adı kutusuna yazılır; kısaltıp düzeltin.
  Aynı markaya ait birden fazla cari (ör. iki ayrı şirket) aynı adı yazdığınızda tek markada birleşir. Bir şirketin birden fazla markası varsa faturaları sonra marka sayfasından tek tek başka markaya taşıyabilirsiniz.
  Carinin kampanyaya eşleşmemiş tüm faturaları markaya bağlanır ve marka sayfasında fatura geçmişi olarak görünür. Bu işlem finans kaydı (gelir) açmaz, kampanya brüt kârını değiştirmez. Sonradan Paraşüt’ten gelen yeni faturalar da aynı markaya otomatik bağlanır.
  ${d.connection?.last_sync_at ? `Son eşitleme: ${new Date(d.connection.last_sync_at).toLocaleString('tr-TR')}.` : ''}</p>
  ${cs.length ? `<form id="pbi"><div class="row card"><button type="button" class="btn s" onclick="A.pbiAll('new')">Tümü: yeni marka</button><button type="button" class="btn s" onclick="A.pbiAll('skip')">Tümünü atla</button><button type="button" class="btn s" onclick="A.pbiAll('reset')">Önerilere dön</button><span class="grow"></span><button class="btn p">Seçilenleri aktar</button></div>
  <div class="scroll"><table class="pbitab"><tr><th>Paraşüt carisi</th><th>Panelde</th><th class="n">Fatura</th><th class="n">KDV hariç toplam</th><th class="n">KDV dahil</th><th class="n">Kalan</th><th>İlk / son fatura</th></tr>
  ${cs.map((c) => `<tr data-id="${esc(c.external_id)}" data-sug="${c.suggestion.action === 'new' ? 'new' : 'b' + c.suggestion.brand_id}">
    <td><b>${esc(c.name)}</b><div class="muted">${[c.tax_number && 'VKN/TCKN ' + c.tax_number, c.city, c.email].filter(Boolean).map(esc).join(' · ')}</div>
      ${c.descriptions?.length ? `<div class="pbidesc"><span class="muted">Fatura açıklamaları:</span> ${c.descriptions.map((d) => `<button type="button" class="chip" title="Marka adı olarak kullan" onclick="A.pbiUse(this)">${esc(d)}</button>`).join(' ')}</div>` : ''}</td>
    <td><select name="act" onchange="A.pbiRow(this)">${opts(c)}</select>${c.suggestion.how ? ` <span class="pill ${c.suggestion.how === 'bağlı' ? 'g' : 'w'}">${esc(c.suggestion.how)}</span>` : c.suggestion.source ? ` <span class="pill ${c.suggestion.source === 'ticari unvan' ? 'w' : ''}" title="Önerilen adın kaynağı">${esc(c.suggestion.source)}</span>` : ''}
      <input name="nm" value="${esc(c.suggestion.name || '')}" placeholder="Marka adı" ${c.suggestion.action === 'new' ? '' : 'hidden'} style="margin-top:4px;width:100%"></td>
    <td class="n">${c.invoices}</td><td class="n">${moneyList(c.totals, 'net')}</td><td class="n">${moneyList(c.totals, 'gross')}</td><td class="n">${c.totals.some((t) => t.remaining > 0) ? moneyList(c.totals.filter((t) => t.remaining > 0), 'remaining') : '—'}</td>
    <td class="nw">${c.first ? esc(c.first) + (c.last && c.last !== c.first ? '<br>' + esc(c.last) : '') : '—'}</td></tr>`).join('')}
  </table></div></form>` : `<p class="muted">${lk.length ? 'Panelde olmayan yeni cari yok; Paraşüt’teki tüm müşteriler panelde bir markaya bağlı.' : 'Aktarılacak cari yok. Önce Finans › “Tüm geçmişi çek” ile Paraşüt’ten carileri çekin.'}</p>`}`)}`);
  const f = $('#pbi'); if (!f) return;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const items = [...f.querySelectorAll('tr[data-id]')].map((tr) => {
      const v = tr.querySelector('[name=act]').value, nm = tr.querySelector('[name=nm]').value.trim();
      return v === 'new' ? { external_id: tr.dataset.id, action: 'new', name: nm } : v === 'skip' ? { external_id: tr.dataset.id, action: 'skip' } : { external_id: tr.dataset.id, action: 'link', brand_id: +v.slice(1) };
    }).filter((x) => x.action !== 'skip');
    if (!items.length) return toast('Aktarılacak cari seçilmedi');
    if (items.some((x) => x.action === 'new' && !x.name)) return toast('Yeni markaların adını doldurun');
    const nn = items.filter((x) => x.action === 'new').length;
    if (!confirm(`${nn} yeni marka oluşturulacak, ${items.length - nn} cari mevcut markaya bağlanacak. Devam edilsin mi?`)) return;
    const btn = f.querySelector('.btn.p'); btn.disabled = true; btn.textContent = 'Aktarılıyor…';
    try {
      const r = await api('/parasut/brand-import', { body: { items } });
      toast(`${r.created} marka oluşturuldu, ${r.linked} cari bağlandı, ${r.invoices} fatura markalara işlendi`, 8000);
      location.hash = '#/brands';
    } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Seçilenleri aktar'; } }
  };
}
A.pbRefresh = async () => {
  const b = $('#pbrBtn'); b.disabled = true; b.textContent = 'Paraşüt’ten çekiliyor…';
  try {
    const r = await api('/parasut/brand-refresh', { body: {} });
    const n = r.changed.reduce((a, x) => a + x.new_invoices, 0);
    toast(n ? `${n} yeni fatura: ${r.changed.map((x) => `${x.brand_name} (${x.new_invoices})`).join(', ')}` : `${r.brands} marka güncel, yeni fatura yok`, 8000);
    if (r.new_contacts) toast(`Paraşüt’te panelde olmayan ${r.new_contacts} yeni cari var (aşağıda)`, 6000);
    route();
  } catch { b.disabled = false; b.textContent = '↻ Paraşüt’ten güncelle'; }
};
A.pbiUse = (btn) => {
  const tr = btn.closest('tr'), sel = tr.querySelector('[name=act]'), nm = tr.querySelector('[name=nm]');
  sel.value = 'new'; A.pbiRow(sel);
  nm.value = btn.textContent.split(/\s[-–—/|]\s|;/)[0].trim().slice(0, 120); nm.focus(); nm.select();
};
A.pbiRow = (sel) => { const nm = sel.closest('tr').querySelector('[name=nm]'); nm.hidden = sel.value !== 'new'; if (sel.value === 'new' && !nm.value) nm.focus(); };
A.pbiAll = (mode) => { document.querySelectorAll('#pbi tr[data-id]').forEach((tr) => { const s = tr.querySelector('[name=act]'); s.value = mode === 'reset' ? tr.dataset.sug : mode; A.pbiRow(s); }); };
A.bsToggle = (k, el) => { el.checked ? bsSet(k).add(el.dataset.id) : bsSet(k).delete(el.dataset.id); bsPaint(k); };
A.bsAll = (k, el, ids) => { ids.forEach((i) => (el.checked ? bsSet(k).add(i) : bsSet(k).delete(i))); document.querySelectorAll(`input.bsel[data-k="${k}"]`).forEach((b) => (b.checked = bsSet(k).has(b.dataset.id))); bsPaint(k); };
A.bsClear = (k) => { bsSet(k).clear(); document.querySelectorAll(`input.bsel[data-k="${k}"],input.bsall[data-k="${k}"]`).forEach((b) => (b.checked = false)); bsPaint(k); };
function bsPaint(k) { const n = bsSet(k).size; document.querySelectorAll(`.bsbar[data-k="${k}"]`).forEach((b) => { b.hidden = !n; b.querySelector('.bsn').textContent = n; }); }
// Seçim anahtarı "tür:id" (teklif sayfasında teklif ve PDF sunum karışık) ya da yalnızca id
const BS_KIND = { quotes: null, shoots: 'shoot', reports: 'report', influencers: 'influencer' };
A.bsDel = async (k) => {
  const ids = [...bsSet(k)]; if (!ids.length) return;
  const items = ids.map((x) => { const [a, b] = String(x).includes(':') ? String(x).split(':') : [BS_KIND[k], x]; return { kind: a, id: +b }; });
  if (!confirm(`${ids.length} kayıt kalıcı olarak silinecek. Bu işlem geri alınamaz.\n\nKampanyaya dönüşmüş teklifler ve teklif/kampanyada kullanılan influencerlar silinmez, atlanır.\n\nDevam edilsin mi?`)) return;
  const r = await api('/bulk-delete', { body: { items } });
  bsSet(k).clear(); if (k === 'influencers' && window.sel) { window.sel.clear(); window.saveSel?.(); }
  toast(`${r.total} kayıt silindi${r.skipped.length ? ` · ${r.skipped.length} atlandı` : ''}`, 6000);
  if (r.skipped.length) alert('Silinmeyenler:\n\n' + r.skipped.slice(0, 20).map((x) => `• ${x.name}: ${x.reason}`).join('\n') + (r.skipped.length > 20 ? `\n… ve ${r.skipped.length - 20} kayıt daha` : ''));
  route();
};
A.newBrand = () => {
  $('#nb').innerHTML = `<form class="card form" id="bf">${logoPicker('')}<label>Marka adı*<input name="name" required></label><label>Sektör<input name="sector"></label><label>Tahmini bütçe<input name="est_budget" type="number"></label>
  <label>Para birimi<select name="currency"><option>TRY</option><option>EUR</option><option>USD</option></select></label>
  <label>İlgili kişi<input name="c_name"></label><label>E-posta<input name="c_email"></label><label>Telefon<input name="c_phone"></label><label>Sonraki adım<input name="next_step"></label><label>Takip tarihi<input name="follow_up" type="date"></label><div><button class="btn p">Kaydet</button></div></form>`;
  bindLogoPicker($('#bf'));
  $('#bf').onsubmit = async (e) => { e.preventDefault(); if ($('#bf').dataset.busy) return toast('Logo yükleniyor, birazdan tekrar dene'); const f = formData(e.target); f.contacts = f.c_name ? [{ name: f.c_name, email: f.c_email, phone: f.c_phone }] : []; const r = await api('/brands', { body: f }); await api('/opportunities', { body: { brand_id: r.id } }); location.hash = '#/brand/' + r.id; };
};
// ---------- Marka logosu ----------
const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
function brandLogo(b, size = 40) {
  if (b?.logo_url) return `<img class="blogo" src="${esc(safeUrl(b.logo_url))}" alt="${esc(b.name || '')} logosu" style="width:${size}px;height:${size}px" loading="lazy">`;
  const ini = String(b?.name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toLocaleUpperCase('tr');
  return `<span class="blogo ph" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px" aria-hidden="true">${esc(ini)}</span>`;
}
// Bağlantıdan görsel: dış adres (görsel ya da web sayfası) sunucuda indirilir, /uploads adresi döner
async function fetchImageUrl(url) { return (await api('/media/fetch', { body: { url } })).url; }
const looksExternal = (v) => /^(https?:\/\/|www\.)/i.test(String(v || '').trim());
function checkLogoFile(f) {
  if (!LOGO_TYPES.includes(f.type)) { toast('Logo PNG, JPG, WEBP veya SVG olmalı'); return false; }
  if (f.size > 10e6) { toast('Logo 10 MB’tan küçük olmalı'); return false; }
  return true;
}
function logoPicker(url) {
  return `<div class="logopick" style="grid-column:1/-1"><label class="logobox" tabindex="0"><span class="lpprev">${url ? `<img src="${esc(safeUrl(url))}" alt="Logo önizleme">` : '<span class="muted">Logo<br>sürükle ya da seç</span>'}</span>
    <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></label>
    <div><b>Marka logosu</b><div class="muted">PNG, JPG, WEBP veya SVG · en fazla 10 MB. Şeffaf arka planlı PNG/SVG sunumlarda en iyi sonucu verir. Teklif sunumu, Influencer Teklifi PDF’i ve Canva şablonundaki <code>logo</code> alanında kullanılır.</div>
    <div class="row lpurl" style="margin:6px 0 0"><input type="url" class="grow" placeholder="ya da bağlantı yapıştırın: logo görseli veya markanın web sitesi" aria-label="Logo bağlantısı"><button type="button" class="btn s lpfetch">Getir</button></div>
    <button type="button" class="btn s lpclear" ${url ? '' : 'hidden'}>Kaldır</button></div><input type="hidden" name="logo_url" value="${esc(url || '')}"></div>`;
}
function bindLogoPicker(form) {
  const box = form.querySelector('.logobox'); const file = box.querySelector('input[type=file]'); const prev = box.querySelector('.lpprev');
  const hid = form.querySelector('input[name=logo_url]'); const clr = form.querySelector('.lpclear');
  const take = async (f) => {
    if (!f || !checkLogoFile(f)) return;
    form.dataset.busy = '1'; prev.innerHTML = '<span class="muted">Yükleniyor…</span>';
    try { hid.value = await uploadImageFile(f); prev.innerHTML = `<img src="${esc(safeUrl(hid.value))}" alt="Logo önizleme">`; clr.hidden = false; }
    catch { prev.innerHTML = '<span class="muted">Yüklenemedi, tekrar dene</span>'; }
    finally { delete form.dataset.busy; }
  };
  file.onchange = () => take(file.files[0]);
  box.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } };
  box.ondragover = (e) => { e.preventDefault(); box.classList.add('drag'); };
  box.ondragleave = () => box.classList.remove('drag');
  box.ondrop = (e) => { e.preventDefault(); box.classList.remove('drag'); take(e.dataTransfer.files[0]); };
  clr.onclick = () => { hid.value = ''; file.value = ''; prev.innerHTML = '<span class="muted">Logo<br>sürükle ya da seç</span>'; clr.hidden = true; };
  const uin = form.querySelector('.lpurl input'), ubtn = form.querySelector('.lpfetch');
  const fromUrl = async () => {
    const v = uin.value.trim(); if (!v) return;
    form.dataset.busy = '1'; ubtn.disabled = true; prev.innerHTML = '<span class="muted">Görsel indiriliyor…</span>';
    try { hid.value = await fetchImageUrl(v); prev.innerHTML = `<img src="${esc(safeUrl(hid.value))}" alt="Logo önizleme">`; clr.hidden = false; uin.value = ''; }
    catch { prev.innerHTML = hid.value ? `<img src="${esc(safeUrl(hid.value))}" alt="Logo önizleme">` : '<span class="muted">Alınamadı</span>'; }
    finally { delete form.dataset.busy; ubtn.disabled = false; }
  };
  ubtn.onclick = fromUrl; uin.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); fromUrl(); } };
  uin.onpaste = () => setTimeout(fromUrl, 0);
}
A.brandLogo = async (id, input) => {
  if (input) { const f = input.files[0]; if (!f || !checkLogoFile(f)) return; const url = await uploadImageFile(f); await api('/brands/' + id, { method: 'PUT', body: { logo_url: url } }); toast('Logo kaydedildi'); }
  else { if (!confirm('Marka logosu kaldırılsın mı?')) return; await api('/brands/' + id, { method: 'PUT', body: { logo_url: '' } }); toast('Logo kaldırıldı'); }
  route();
};
A.brandLogoUrl = async (id) => {
  const v = prompt('Logo görselinin ya da markanın web sitesinin bağlantısını yapıştırın'); if (!v || !v.trim()) return;
  const url = await fetchImageUrl(v.trim()); await api('/brands/' + id, { method: 'PUT', body: { logo_url: url } }); toast('Logo indirildi ve kaydedildi'); route();
};
async function brand(id) {
  const [b, digests, bInteg, bPlans] = await Promise.all([api('/brands/' + id), api(`/brands/${id}/digests`), api('/integrations'), api('/shoot-plans?brand_id=' + id).catch(() => [])]); window._digest = digests[0];
  shell('brands', `<div class="row"><div class="brandhead">${can('brand.w') ? `<label class="logobox lg" title="${b.logo_url ? 'Logoyu değiştir' : 'Logo yükle'}">${brandLogo(b, 72)}<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onchange="A.brandLogo(${b.id},this)" hidden><span class="logoedit">${b.logo_url ? 'Değiştir' : 'Logo yükle'}</span></label>` : brandLogo(b, 72)}</div><h1 class="grow">${esc(b.name)} <span class="pill">${esc(b.sector)}</span>${can('brand.w') ? ` <button class="btn s" onclick="A.brandLogoUrl(${b.id})">Bağlantıdan logo</button>` : ''}${b.logo_url && can('brand.w') ? ` <button class="btn s" onclick="A.brandLogo(${b.id},null)">Logoyu kaldır</button>` : ''}</h1>${can('brand.w') ? `<button class="btn" onclick="A.brandEdit(${b.id})">✎ Markayı düzenle</button>` : ''}${can('quote.w') ? `<a class="btn p" href="#/assistant/${b.id}">Mailden teklif hazırla</a>` : ''}</div><div id="bedit"></div>
  <div class="cards"><div class="card"><h3>İletişim</h3>${b.contacts.map((c) => `<div>${esc(c.name)} ${esc(c.title || '')}<br><a href="mailto:${esc(c.email)}">${esc(c.email)}</a> · <a href="tel:${esc(c.phone)}">${esc(c.phone)}</a></div>`).join('') || '<div class="muted">Kişi yok</div>'}</div>
  <div class="card"><h3>Satış</h3>Tahmini bütçe: <b>${money(b.est_budget, b.currency)}</b><br>Sonraki adım: ${esc(b.next_step)}<br>Takip: ${esc(b.follow_up || '-')}</div>
  <div class="card"><h3>Fırsatlar</h3>${b.opportunities.map((o) => `<div>${esc(o.title)} <span class="pill">${esc(o.stage)}</span></div>`).join('')}${can('brand.w') ? `<button class="btn s" onclick="A.opp(${b.id})">+ Fırsat</button>` : ''}</div>
  <div class="card"><h3>Çekim planları</h3>${bPlans.slice(0, 6).map((p) => `<div><a href="#/shoot-plan/${p.id}">${esc(p.title)}</a> <span class="muted">· ${p.n} çekim${p.first_date ? ' · ' + esc(shootDay(p.first_date, true)) : ''}</span></div>`).join('') || '<div class="muted">Henüz çekim planı yok</div>'}<div class="row" style="margin:6px 0 0"><a class="btn s" href="#/shoots" onclick="sessionStorage.sf=JSON.stringify({brand_id:'${b.id}'})">Çekim takvimi</a>${can('brand.w') || can('inf.w') ? `<a class="btn s" href="#/legal?sekme=olustur&marka=${b.id}">Sözleşme hazırla</a>` : ''}</div></div></div>
  ${brandBillingHtml(b)}
  ${digestCard(b.id, digests, bInteg.ai)}
  <h2>Görüşme geçmişi</h2><form class="row" id="ix"><input name="note" class="grow" placeholder="Görüşme notu"><input type="date" name="date"><button class="btn">Ekle</button></form>
  ${b.interactions.map((x) => `<div class="muted">${esc(x.date)} · ${esc(x.user)}: <span style="color:var(--t)">${esc(x.note)}</span></div>`).join('')}
  <h2>Kısa listeler</h2>${b.shortlists.map((s) => `<div><a href="#/shortlist/${s.id}">${esc(s.name)}</a></div>`).join('') || '<div class="muted">Influencer havuzundan filtreleyip kısa liste oluşturun.</div>'}<a class="btn" href="#/influencers">Influencer seç →</a>
  <h2>Teklifler</h2><table><tr><th>Paket</th><th>Durum</th><th>Onay tarihi</th></tr>${b.quotes.filter((q) => q.status !== 'revize edildi').map((q) => `<tr><td><a href="#/quote/${q.id}">${esc(q.package_name)}</a></td><td>${qStatusPill(q.status)}</td><td>${q.approved_at ? new Date(q.approved_at).toLocaleString('tr-TR') : ''}</td></tr>`).join('')}</table>
  <h2>Kampanyalar</h2>${b.campaigns.map((c) => `<div><a href="#/campaign/${c.id}">${esc(c.name)}</a> <span class="pill">${esc(c.status)}</span></div>`).join('') || '<div class="muted">-</div>'}`);
  $('#ix').onsubmit = async (e) => { e.preventDefault(); await api(`/brands/${id}/interactions`, { body: formData(e.target) }); route(); };
}
function brandBillingHtml(b) {
  const bl = b.billing; if (!bl) return '';
  const info = [b.legal_name && `<b>${esc(b.legal_name)}</b>`, b.tax_number && `VKN/TCKN ${esc(b.tax_number)}${b.tax_office ? ' · ' + esc(b.tax_office) + ' VD' : ''}`, b.billing_address && esc(b.billing_address)].filter(Boolean).join('<br>');
  const head = `<div class="cards"><div class="card"><h3>Fatura bilgileri</h3>${info || '<span class="muted">Girilmedi</span>'}${can('brand.w') ? `<div style="margin-top:6px"><button class="btn s" onclick="A.brandBillEdit(${b.id})">Marka adı / fatura bilgilerini düzenle</button></div><div id="bbedit"></div>` : ''}
    ${bl.contacts.length ? `<div class="muted" style="margin-top:6px">Paraşüt carisi: ${bl.contacts.map((c) => esc(c.name)).join(', ')}</div>` : ''}</div>
    ${bl.totals.map((t) => `<div class="card"><h3>Faturalanan (${esc(t.currency)})</h3><b style="font-size:1.3em">${money(t.net, t.currency)}</b> <span class="muted">KDV hariç</span><br>KDV dahil: ${money(t.gross, t.currency)}<br>Kalan tahsilat: <b>${money(t.remaining, t.currency)}</b><br><span class="muted">${t.count} fatura · ${esc(bl.first || '')}${bl.last && bl.last !== bl.first ? ' → ' + esc(bl.last) : ''}</span></div>`).join('')}</div>`;
  if (!bl.invoices.length) return head + (bl.contacts.length ? '' : `<p class="muted">Paraşüt fatura geçmişi yok.${can('brand.w') ? ' Paraşüt carisini bu markaya bağlamak için <a href="#/brands/parasut">Paraşüt’ten aktar</a>.' : ''}</p>`);
  return head + `<details class="card"><summary><b>Paraşüt fatura geçmişi (${bl.invoices.length})</b></summary><div class="scroll"><table style="margin-top:6px"><tr><th>Fatura No</th><th>Tarih</th><th>Açıklama</th><th class="n">KDV hariç</th><th class="n">KDV dahil</th><th class="n">Kalan</th><th>Kampanya / marka</th></tr>
    ${bl.invoices.map((i) => `<tr><td><b>${esc(i.invoice_no)}</b><div class="muted">${esc(i.contact_name || '')}</div></td><td class="nw">${esc(i.issue_date || '')}${i.due_date ? `<div class="muted">vade ${esc(i.due_date)}</div>` : ''}</td><td>${esc(i.description || '')}</td><td class="n">${money(i.net_total, i.currency)}</td><td class="n">${money(i.gross_total, i.currency)}</td><td class="n">${i.remaining > 0 ? money(i.remaining, i.currency) : '<span class="pill g">Tahsil edildi</span>'}</td><td>${i.campaign_id ? `<a href="#/campaign/${i.campaign_id}/finance">Kampanya #${i.campaign_id}</a>` : can('brand.w') ? `<select title="Bu faturayı başka markaya taşı" onchange="A.invBrand('${esc(i.external_id)}',this.value)">${bl.brands.map((x) => `<option value="${x.id}" ${x.id === b.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : '<span class="muted">—</span>'}</td></tr>`).join('')}
  </table></div></details>`;
}
A.invBrand = async (ext, bid) => { await api('/parasut/invoices/' + encodeURIComponent(ext) + '/brand', { method: 'PUT', body: { brand_id: +bid } }); toast('Fatura diğer markaya taşındı'); route(); };
// Marka profilini düzenle: ad, sektör, logo, satış ve fatura bilgileri (Paraşüt'ten gelen markalar dahil; sonraki Paraşüt güncellemesi bunları ezmez)
A.brandEdit = async (id) => {
  const host = $('#bedit'); if (!host) return;
  if (host.innerHTML) { host.innerHTML = ''; return; }
  const b = await api('/brands/' + id);
  const fin = can('finance.r') || can('finance.w');
  host.innerHTML = `<form class="card form" id="bef">
    <div class="row" style="grid-column:1/-1;margin:0;align-items:center;gap:12px"><span id="beLogo">${brandLogo(b, 56)}</span>
      <label class="btn s" style="cursor:pointer">Logo yükle<input type="file" id="beFile" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></label>
      <button type="button" class="btn s" id="beUrl">Bağlantıdan logo</button>${b.logo_url ? '<button type="button" class="btn s" id="beDel">Logoyu kaldır</button>' : ''}<input type="hidden" name="logo_url" value="${esc(b.logo_url || '')}"><span class="muted" id="beMsg"></span></div>
    <label>Marka adı<input name="name" value="${esc(b.name || '')}" required maxlength="120"></label>
    <label>Sektör<input name="sector" value="${esc(b.sector || '')}" placeholder="ör. Kafe, Restoran"></label>
    <label>Para birimi<select name="currency">${['TRY', 'USD', 'EUR', 'GBP'].map((c) => `<option ${b.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <label>Tahmini bütçe<input name="est_budget" type="number" step="any" value="${b.est_budget ?? ''}"></label>
    <label>Sonraki adım<input name="next_step" value="${esc(b.next_step || '')}"></label>
    <label>Takip tarihi<input name="follow_up" type="date" value="${esc(b.follow_up || '')}"></label>
    ${fin ? `<label>Ticari unvan<input name="legal_name" value="${esc(b.legal_name || '')}"></label><label>VKN / TCKN<input name="tax_number" value="${esc(b.tax_number || '')}" inputmode="numeric"></label><label>Vergi dairesi<input name="tax_office" value="${esc(b.tax_office || '')}"></label><label style="grid-column:1/-1">Fatura adresi<input name="billing_address" value="${esc(b.billing_address || '')}"></label>` : ''}
    <div class="row" style="grid-column:1/-1;margin:0"><button class="btn p">Kaydet</button><button type="button" class="btn" onclick="$('#bedit').innerHTML=''">Vazgeç</button></div></form>
    <div class="card" style="margin-top:8px"><b>Tekrar eden markayı buna kat</b><p class="muted" style="margin:4px 0">Aynı markanın panelde iki kaydı varsa diğerini seçin: teklif, kampanya, Paraşüt carisi ve faturaları bu markaya taşınır, o kayıt silinir.</p><div class="row" style="margin:0"><select id="beMerge"><option value="">Marka seçin…</option>${(await api('/brands')).filter((x) => x.id !== b.id).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><button type="button" class="btn" onclick="A.brandMergeInto(${b.id})">Bu markaya birleştir</button></div></div>`;
  const f = $('#bef'), lg = f.querySelector('[name=logo_url]');
  const show = (u) => { lg.value = u; $('#beLogo').innerHTML = brandLogo({ name: f.querySelector('[name=name]').value, logo_url: u }, 56); };
  $('#beFile').onchange = async (e) => { const x = e.target.files[0]; if (!x || !checkLogoFile(x)) return; $('#beMsg').textContent = 'Yükleniyor…'; show(await uploadImageFile(x)); $('#beMsg').textContent = 'Kaydet’e basın'; };
  $('#beUrl').onclick = async () => { const v = prompt('Logo görselinin ya da markanın web sitesinin bağlantısını yapıştırın'); if (!v || !v.trim()) return; $('#beMsg').textContent = 'İndiriliyor…'; try { show(await fetchImageUrl(v.trim())); $('#beMsg').textContent = 'Kaydet’e basın'; } catch { $('#beMsg').textContent = ''; } };
  if ($('#beDel')) $('#beDel').onclick = () => { show(''); $('#beMsg').textContent = 'Logo kaldırılacak — Kaydet’e basın'; };
  f.onsubmit = async (e) => { e.preventDefault(); const body = formData(f); if (!String(body.name || '').trim()) return toast('Marka adı boş olamaz'); await api('/brands/' + id, { method: 'PUT', body }); toast('Marka güncellendi'); route(); };
  f.querySelector('[name=name]').focus();
};
A.brandBillEdit = async (id) => {
  const b = await api('/brands/' + id);
  const host = $('#bbedit'); if (!host) return;
  host.innerHTML = `<form class="form" id="bbf" style="margin-top:8px"><label>Marka adı<input name="name" value="${esc(b.name || '')}" required></label><label>Ticari unvan<input name="legal_name" value="${esc(b.legal_name || '')}"></label><label>VKN / TCKN<input name="tax_number" value="${esc(b.tax_number || '')}" inputmode="numeric"></label><label>Vergi dairesi<input name="tax_office" value="${esc(b.tax_office || '')}"></label><label style="grid-column:1/-1">Fatura adresi<input name="billing_address" value="${esc(b.billing_address || '')}"></label><div><button class="btn p">Kaydet</button> <button type="button" class="btn" onclick="route()">Vazgeç</button></div></form>`;
  host.querySelector('form').onsubmit = async (e) => { e.preventDefault(); await api('/brands/' + id, { method: 'PUT', body: formData(e.target) }); toast('Fatura bilgileri kaydedildi'); route(); };
};
A.opp = async (bid) => { const t = prompt('Fırsat başlığı'); if (t) { await api('/opportunities', { body: { brand_id: bid, title: t } }); route(); } };

// ---------- Influencer havuzu ----------
const sel = new Set(JSON.parse(sessionStorage.sel || '[]'));
const saveSel = () => (sessionStorage.sel = JSON.stringify([...sel]));
async function influencers(sub, _x, aqs = {}) {
  const ac = can('inf.w') ? await api('/applications/counts').catch(() => ({ influencer: 0 })) : null;
  if (sub === 'docs' && can('inf.w') && canDocs()) return docsBulk();
  if (sub === 'meta' && can('inf.w')) return _x ? metaPreviewPage(decodeURIComponent(_x), ac) : metaSearchPage(ac);
  if (sub === 'sehir' && can('inf.w')) return citySearchPage(ac, aqs);
  if (sub === 'applications' && ac) {
    const body = await applicationsView('influencer', aqs);
    return shell('influencers', `<div class="row"><h1 class="grow">Influencer havuzu</h1></div>${appTabs('influencer', true, ac.influencer)}${body}`);
  }
  const BLV = sub === 'blacklist'; // Kara liste sekmesi: havuzun yalnız kara listedeki influencerları
  const f0 = JSON.parse(sessionStorage.if || '{}'); const f = BLV ? { ...f0, bl: 'sadece' } : (f0.bl === 'sadece' ? { ...f0, bl: '' } : f0);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const [rows0, filters, brandsL, perfR, metaS, CATS] = await Promise.all([api('/influencers?' + qs), api('/filters'), api('/brands'), api('/influencer-performance').catch(() => ({ rows: {} })), can('inf.w') ? api('/integrations/meta').catch(() => null) : null, api('/influencer-categories').catch(() => [])]);
  const PF = perfR.rows; const isort = sessionStorage.isort || 'ad'; const rows = perfSort(rows0, PF, isort);
  // Takipçi: yalnızca sayı; yetkisi olan tıklayıp elle düzeltir (Instagram dışındaki hesaplarda kısa platform etiketi)
  const PL = { tiktok: 'TikTok', youtube: 'YouTube' };
  const fol = (i) => i.accounts.map((a) => { const v = a.followers != null ? numf(a.followers) : ''; const lab = PL[a.platform] ? `<span class="muted">${PL[a.platform]}</span> ` : ''; return `<div class="fol">${lab}${can('inf.w') ? `<input class="fedit" inputmode="numeric" value="${esc(v)}" placeholder="—" aria-label="${esc((a.handle || i.name) + ' takipçi')}" title="Düzenlemek için tıklayın" onfocus="this.select()" onkeydown="if(event.key==='Enter')this.blur();if(event.key==='Escape'){this.value=this.defaultValue;this.blur()}" onchange="A.folSet(${a.id},this)">` : (v || '<span class="muted">—</span>')}</div>`; }).join('') || '<span class="muted">—</span>';
  const pr = (i, t) => { const p = i.prices.find((x) => x.item_type === t); return p ? money(p.sell_price, p.currency) + (p.buy_price != null ? `<div class="muted">alış ${money(p.buy_price, p.currency)}</div>` : '') : '—'; };
  shell('influencers', `<div class="row"><h1 class="grow">${BLV ? 'Kara liste' : 'Influencer havuzu'} <span class="pill">${rows.length}</span></h1>${can('inf.w') && !BLV ? '<button class="btn" onclick="A.newInf()">+ Hızlı ekle</button>' : ''}${can('inf.w') && canDocs() ? ' <a class="btn" href="#/influencers/docs">Toplu belge yükle</a>' : ''}${metaS?.ready ? ' <a class="btn" href="#/influencers/meta">Meta’da üretici bul</a><a class="btn" href="#/influencers/sehir" title="Kitlesi belirli bir şehirde yoğun olan üreticiler (Meta kitle verisi)">📍 Şehre göre bul</a> <button class="btn" onclick="A.metaBatch(this)" title="Takipçi, etkileşim, izlenme ve kitle demografisini Meta üretici pazar yerinden günceller">↻ Meta’dan güncelle</button>' : ''}</div>${appTabs('influencer', BLV ? 'bl' : false, ac?.influencer || 0)}${BLV ? '<p class="muted" style="max-width:80ch">Kara listedeki influencerlar teklif ve kısa listelere eklenirken uyarı verir. Bir influencerı kara listeye almak ya da çıkarmak için profilinde “Kara liste” alanını değiştir; Excel dosyasındaki “Kara Liste” sayfası da buraya işlenir.</p>' : ''}<div id="ni"></div>
  <form class="row" id="ff"><input name="q" placeholder="Ara: ad, @kullanıcı, kategori" value="${esc(f.q || '')}" class="grow"><input name="city" placeholder="Şehir" value="${esc(f.city || '')}" size="10"><select name="category" aria-label="Kategori"><option value="">Tüm kategoriler</option>${CATS.map((c) => `<option ${trNorm(c.name) === trNorm(f.category) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}${f.category && !CATS.some((c) => trNorm(c.name) === trNorm(f.category)) ? `<option selected>${esc(f.category)}</option>` : ''}</select>
  <select name="platform"><option value="">Platform</option>${['instagram', 'tiktok', 'youtube'].map((p) => `<option ${f.platform === p ? 'selected' : ''}>${p}</option>`)}</select><input name="min" type="number" placeholder="Min takipçi" value="${esc(f.min || '')}" size="8"><input name="max" type="number" placeholder="Max" value="${esc(f.max || '')}" size="8">
  <select name="gender" aria-label="Cinsiyet"><option value="">Cinsiyet</option>${['Kadın', 'Erkek', 'Çift', 'Anonim'].map((x) => `<option ${f.gender === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
  <select name="agency" aria-label="Ajans"><option value="">Ajans</option><option value="yok" ${f.agency === 'yok' ? 'selected' : ''}>Ajanssız</option><option value="var" ${f.agency === 'var' ? 'selected' : ''}>Ajanslı</option></select>
  ${BLV ? '' : `<select name="bl" aria-label="Kara liste"><option value="">Kara liste dahil</option><option value="gizle" ${f.bl === 'gizle' ? 'selected' : ''}>Kara listeyi gizle</option></select>`}<button class="btn">Filtrele</button><button type="button" class="btn" onclick="A.saveFilter()">Filtreyi kaydet</button><label class="row" style="margin:0;gap:6px">Sırala <select onchange="sessionStorage.isort=this.value;route()" aria-label="Sıralama">${Object.entries(PERF_SORT).map(([k, t]) => `<option value="${k}" ${isort === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label></form>
  <div class="row">${filters.filter((x) => x.page === 'inf').map((x) => `<a class="pill" href="#" onclick='sessionStorage.if=${jsAttr(x.query)};route();return false'>★ ${esc(x.name)}</a>`).join('')}</div>
  <div class="row card"><b>${sel.size} seçili</b><select id="slb"><option value="">Marka seçin…</option>${brandsL.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`)}</select><button class="btn p" onclick="A.mkShort()" ${sel.size ? '' : 'disabled'}>Kısa liste oluştur</button><button class="btn s" onclick="A.selAll(${jsAttr(rows.map((r) => r.id))})">Görünenleri seç</button><button class="btn s" onclick="sel.clear();saveSel();route()">Temizle</button>${can('inf.w') ? `<button class="btn s danger" onclick="A.infDel()" ${sel.size ? '' : 'disabled'}>Seçilenleri sil</button>` : ''}</div>
  <div class="scroll"><table><tr><th></th><th>Ad</th><th class="n">Takipçi</th><th class="n" title="${esc(perfR.note || '')}">Puan</th><th>Şehir</th><th class="hide-m">Kategoriler</th><th class="n">Reels</th><th class="n">Story</th><th class="n hide-m">TikTok</th></tr>
  ${rows.map((i) => `<tr><td><input type="checkbox" ${sel.has(i.id) ? 'checked' : ''} onchange="A.sel(${i.id},this.checked)"></td><td>${avatar(i)}<a href="#/influencer/${i.id}">${esc(i.name)}</a>${i.accounts[0] ? ` <a class="iglink" href="${esc(safeUrl(profileUrl(i.accounts[0])))}" target="_blank" rel="noopener" title="${esc(i.accounts[0].platform)} profilini aç" aria-label="${esc(i.accounts[0].platform)} profilini aç">↗</a>` : ''} ${blPill(i)}${[i.gender, i.agency === 'var' ? 'Ajanslı' : i.agency && i.agency !== 'yok' ? 'Ajans: ' + i.agency : '', can('inf.cost') ? (i.barter ? 'Barter' : i.list_budget ? 'Bütçe alış ' + money(i.list_budget, 'TRY') : '') : '', i.list_budget_sell ? 'Bütçe satış ' + money(i.list_budget_sell, 'TRY') : ''].filter(Boolean).length ? `<div class="muted">${esc([i.gender, i.agency === 'var' ? 'Ajanslı' : i.agency && i.agency !== 'yok' ? 'Ajans: ' + i.agency : '', can('inf.cost') ? (i.barter ? 'Barter' : i.list_budget ? 'Bütçe alış ' + money(i.list_budget, 'TRY') : '') : '', i.list_budget_sell ? 'Bütçe satış ' + money(i.list_budget_sell, 'TRY') : ''].filter(Boolean).join(' · '))}</div>` : ''}</td><td class="n">${fol(i)}</td><td class="n">${perfPill(PF[i.id])}</td><td>${esc(i.city)}</td><td class="hide-m">${esc(i.categories)}</td><td class="n">${pr(i, 'reels')}</td><td class="n">${pr(i, 'story')}</td><td class="n hide-m">${pr(i, 'tiktok')}</td></tr>`).join('')}</table></div>`);
  window.sel = sel; window.saveSel = saveSel;
  $('#ff').onsubmit = (e) => { e.preventDefault(); const d = formData(e.target); if (BLV) d.bl = f0.bl === 'sadece' ? '' : (f0.bl || ''); sessionStorage.if = JSON.stringify(d); route(); };
  { // yazdıkça ara (Filtrele’ye basmadan); yeniden çizimde arama kutusu odakta ve imleç sonda kalır
    const qi = $('#ff input[name=q]'); let tmo;
    qi.addEventListener('input', () => { clearTimeout(tmo); tmo = setTimeout(() => { sessionStorage.ifFocus = '1'; $('#ff').requestSubmit(); }, 350); });
    if (sessionStorage.ifFocus) { delete sessionStorage.ifFocus; qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length); }
  }
  ioAppend('influencers', { label: BLV ? 'Kara liste' : 'Influencer havuzu (filtredeki liste)', query: BLV ? 'bl=sadece' : (f.bl ? 'bl=' + f.bl : ''), upload: can('inf.w'), uploadHref: '#/import', note: 'Yeni influencerları ve güncel takipçi/fiyat bilgilerini Excel ya da CSV ile ekle; mükerrer hesaplar önizlemede gösterilir.' });
}
// Influencer profilinde Instagram'dan takipçi / profil fotoğrafı güncelle (Meta Business Discovery)
A.igRefresh = async (id, what) => {
  const msg = $('#igRefMsg'), btns = ['#igRefF', '#igRefP'].map((q) => $(q)).filter(Boolean);
  btns.forEach((b) => (b.disabled = true)); msg.textContent = what === 'photo' ? 'Profil fotoğrafı Instagram’dan alınıyor…' : 'Takipçi sayısı Instagram’dan alınıyor…';
  try {
    const r = await api(`/influencers/${id}/instagram-refresh`, { body: { what } });
    const f = r.accounts.map((a) => `@${a.handle}: ${numf(a.before)} → ${numf(a.followers)}`).join(', ');
    toast(what === 'photo' ? (r.errors.length ? r.errors[0] : 'Profil fotoğrafı güncellendi') : `Takipçi güncellendi${f ? ' — ' + f : ''}`);
    route();
  } catch (e) { msg.textContent = e.message || 'Güncellenemedi'; btns.forEach((b) => (b.disabled = false)); }
};
A.infDel = () => { bsSet('influencers').clear(); [...sel].forEach((i) => bsSet('influencers').add(String(i))); A.bsDel('influencers'); };
A.sel = (id, on) => { on ? sel.add(id) : sel.delete(id); saveSel(); route(); };
A.selAll = (ids) => { ids.forEach((i) => sel.add(i)); saveSel(); route(); };
A.saveFilter = async () => { const n = prompt('Filtre adı'); if (n) { await api('/filters', { body: { page: 'inf', name: n, query: JSON.stringify(formData($('#ff'))) } }); route(); } };
A.mkShort = async () => { const b = $('#slb').value; if (!b) return toast('Marka seçin'); const r = await api('/shortlists', { body: { brand_id: +b, influencer_ids: [...sel] } }); sel.clear(); saveSel(); location.hash = '#/shortlist/' + r.id; };
// Hızlı ekle: havuz listesindeki alanlar + profil bağlantısı (yapıştırınca kullanıcı adı, ad, takipçi ve profil fotoğrafı gelir)
A.newInf = () => {
  const cost = can('inf.cost'); const full = 'style="grid-column:1/-1"';
  const pr = (t, l) => `<label>${l} satış<input name="sell_${t}" inputmode="decimal" placeholder="₺"></label>${cost ? `<label>${l} alış<input name="buy_${t}" inputmode="decimal" placeholder="₺ (net)"></label>` : ''}`;
  $('#ni').innerHTML = `<form class="card form" id="inf" autocomplete="off">
  <div ${full}><label>Profil linki<input name="profile_url" id="qaLink" placeholder="instagram.com/kullaniciadi · tiktok.com/@kullaniciadi · youtube.com/@kanal ya da @kullaniciadi" autofocus></label><div id="qaPrev" class="muted" style="margin-top:6px">Bağlantıyı yapıştırın; kullanıcı adı, ad, takipçi ve profil fotoğrafı otomatik gelir.</div></div>
  <label>Ad*<input name="name" id="qaName"></label>
  <label>Platform<select name="platform" id="qaPlat"><option>instagram</option><option>tiktok</option><option>youtube</option></select></label>
  <label>Kullanıcı adı<input name="handle" id="qaHandle"></label>
  <label>Takipçi<input name="followers" id="qaFol" inputmode="numeric" placeholder="ör. 45K, 1,2M"></label>
  <label>Şehir<input name="city"></label>
  <div style="grid-column:1/-1"><span class="lbl">Kategoriler</span>${catPicker('categories', '')}</div>
  <label>Cinsiyet<select name="gender"><option value="">—</option>${['Kadın', 'Erkek', 'Çift', 'Anonim'].map((x) => `<option>${x}</option>`).join('')}</select></label>
  <label>Ajans<select name="agency_sel"><option value="">—</option><option value="yok">Ajanssız</option><option value="var">Ajanslı</option></select></label>
  <label>Ajans adı<input name="agency_name" placeholder="biliniyorsa"></label>
  ${pr('reels', 'Reels')}${pr('story', 'Story')}${pr('tiktok', 'TikTok')}
  ${cost ? `<label>Bütçe (alış)<input name="list_budget" inputmode="decimal" placeholder="₺"></label>` : ''}<label>Bütçe (satış)<input name="list_budget_sell" inputmode="decimal" placeholder="₺"></label>${cost ? `<label><span><input type="checkbox" name="barter" value="1"> Barter</span></label><label>Ödeme yöntemi<select name="payment_method"><option value="">—</option>${Object.entries(PAYM).map(([k, v]) => `<option value="${k}">${v.short}</option>`).join('')}</select></label>` : ''}
  <label>Menajer<input name="manager"></label><label>E-posta<input name="contact_email" type="email"></label><label>Telefon<input name="contact_phone" inputmode="tel"></label>
  <input type="hidden" name="photo_url" id="qaPhoto"><input type="hidden" name="metric_source" id="qaSrc">
  <div ${full} class="row"><button class="btn p" id="qaSave">Kaydet</button><button type="button" class="btn" onclick="$('#ni').innerHTML=''">Vazgeç</button></div></form>`;
  const link = $('#qaLink'); let last = '', t = null;
  const look = async () => {
    const v = link.value.trim(); if (!v || v === last) return; last = v;
    const box = $('#qaPrev'); box.innerHTML = 'Profil bilgileri alınıyor…';
    try {
      const r = await api('/influencer-link', { body: { profile: v } }); if (link.value.trim() !== v) return;
      $('#qaPlat').value = r.platform; $('#qaHandle').value = r.handle;
      if (r.existing) { box.innerHTML = `<span class="pill w">Zaten havuzda</span> <a href="#/influencer/${r.existing.id}">${esc(r.existing.name)}</a> ${hlink({ platform: r.platform, handle: r.existing.handle })}`; return; }
      if (r.name && !$('#qaName').value) $('#qaName').value = r.name;
      if (r.followers != null && !$('#qaFol').value) { $('#qaFol').value = r.followers; $('#qaSrc').value = r.metric_source || ''; }
      $('#qaPhoto').value = r.photo_url || '';
      box.innerHTML = `<div class="row" style="gap:10px;align-items:center">${r.photo_url ? `<img src="${esc(safeUrl(r.photo_url))}" alt="" style="width:56px;height:56px;border-radius:50%;object-fit:cover">` : '<span class="av av0" aria-hidden="true">?</span>'}<div><b>${hlink(r)}</b> <span class="muted">${esc(r.platform)}</span>${r.followers != null ? ` · ${numf(r.followers)} takipçi` : ''}${r.bio ? `<div class="muted" style="max-width:60ch">${esc(String(r.bio).slice(0, 140))}</div>` : ''}${r.warning ? `<div class="muted">⚠ ${esc(r.warning)}</div>` : ''}</div></div>`;
    } catch (e) { box.textContent = e.message || 'Bağlantı okunamadı'; last = ''; }
  };
  link.addEventListener('input', () => { clearTimeout(t); t = setTimeout(look, 450); });
  link.addEventListener('blur', look);
  $('#inf').onsubmit = async (e) => {
    e.preventDefault(); const b = formData(e.target);
    if (!b.name && !b.profile_url && !b.handle) return toast('Ad ya da profil linki girin');
    b.agency = (b.agency_name || '').trim() || b.agency_sel || ''; delete b.agency_name; delete b.agency_sel;
    if (!b.photo_url) delete b.photo_url; if (!b.metric_source) delete b.metric_source; b.dup_check = 1;
    const btn = $('#qaSave'); btn.disabled = true; btn.textContent = 'Kaydediliyor…';
    try { const r = await api('/influencers', { body: b }); if (r.warning) toast(r.warning, 6000); location.hash = '#/influencer/' + r.id; }
    catch (err) { btn.disabled = false; btn.textContent = 'Kaydet'; if (err.data?.existing_id && confirm(err.message + '. Profilini açayım mı?')) location.hash = '#/influencer/' + err.data.existing_id; }
  };
};
// ---- Influencer profili › Fiyat: ödeme yöntemi + istisna belgesi kısayolu ----
let CUR_INF = null;
function pmBox(i) {
  CUR_INF = i; const w = can('inf.w'); const ist = (i.files || []).find((f) => f.kind === 'istisna_belgesi');
  const docPart = !Array.isArray(i.files) ? '' : ist ? `<button type="button" class="btn s" onclick="A.docView(${ist.id})">📄 İstisna belgesini görüntüle</button>`
    : (i.payment_method === 'istisna' || !i.payment_method) && w ? `<label class="btn s" style="margin:0;cursor:pointer">⬆ İstisna belgesi yükle<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic" style="display:none" onchange="A.istUpload(${i.id},this)"></label>${i.payment_method === 'istisna' ? ' <span class="pill w">belge yok</span>' : ''}` : '';
  return `<div class="card row" id="pmbox" style="align-items:center;gap:10px"><label style="margin:0">Ödeme yöntemi ${w ? `<select onchange="A.infPm(${i.id},this.value)" aria-label="Ödeme yöntemi"><option value="">— seçilmedi —</option>${Object.entries(PAYM).map(([k, v]) => `<option value="${k}" ${i.payment_method === k ? 'selected' : ''}>${v.short}</option>`).join('')}</select>` : `<b>${esc(PAYM[i.payment_method]?.short || '—')}</b>`}</label>${docPart}<span class="muted grow">${i.payment_method ? esc(PAYM[i.payment_method].label) : 'Seçilince alış fiyatlarından influencer’a ödenecek tutar ve vergi hesaplanır.'}</span></div>`;
}
function priceTable(i, showCost) {
  const m = PAYM[i.payment_method];
  const pmCell = (p) => { if (!m || !(p.buy_price > 0)) return '—'; const b = payCalc(i.payment_method, p.buy_price); return m.kdv ? `influencer’a ${money(b.to_influencer, p.currency)}${b.tevkifat ? ` · tevkifat ${money(b.tevkifat, p.currency)}` : ''}` : `brüt ${money(b.gross, p.currency)} · stopaj ${money(b.stopaj, p.currency)}`; };
  return `<table><tr><th>Kalem</th>${showCost ? '<th class="n">Alış (net)</th><th>Ödeme yöntemine göre</th>' : ''}<th class="n">Satış</th><th>Para</th><th>Geçerlilik</th><th>Eklendi</th></tr>${i.prices.map((p) => `<tr><td>${ITEMS[p.item_type] || p.item_type}</td>${showCost ? `<td class="n">${money(p.buy_price, p.currency)}</td><td class="muted">${pmCell(p)}</td>` : ''}<td class="n">${money(p.sell_price, p.currency)}</td><td>${esc(p.currency)}</td><td>${esc(p.valid_until || '')}</td><td>${p.created_at.slice(0, 10)}</td></tr>`).join('')}</table>`;
}
A.infPm = async (id, v) => {
  const r = await api('/influencers/' + id, { method: 'PUT', body: { payment_method: v } }); void r;
  CUR_INF.payment_method = v || null; toast(v ? `Ödeme yöntemi: ${PAYM[v].short}` : 'Ödeme yöntemi kaldırıldı');
  const sel = $('#ipm'); if (sel) { sel.value = v; sel.dispatchEvent(new Event('change')); }
  $('#pmbox').outerHTML = pmBox(CUR_INF); $('#ptbl').innerHTML = priceTable(CUR_INF, can('inf.cost'));
};
A.istUpload = async (id, input) => {
  const file = input.files[0]; if (!file) return;
  const r = await api(`/influencers/${id}/files`, { body: { filename: file.name, data: await fileB64(file), kind: 'istisna_belgesi' } });
  toast(r.duplicate ? 'Bu belge zaten yüklü' : r.method_set ? 'İstisna belgesi yüklendi · ödeme yöntemi İstisna yapıldı' : r.method_conflict ? `Belge yüklendi · dikkat: ödeme yöntemi ${PAYM[r.method_conflict]?.short}` : 'İstisna belgesi yüklendi', 6000); route();
};
// Belgeyi yeni sekmede aç (e-imzalı PDF'in içindeki PDF sunucuda çıkarılır)
A.docView = async (id) => {
  const w = window.open('', '_blank'); if (w) w.document.title = 'Belge açılıyor…';
  try {
    const r = await fetch(`/api/influencer-files/${id}?view=1`); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Belge açılamadı');
    const url = URL.createObjectURL(await r.blob()); if (w) w.location = url; else location.href = url; setTimeout(() => URL.revokeObjectURL(url), 120000);
  } catch (e) { if (w) w.close(); toast(e.message); }
};
// ---- Influencer belgeleri (istisna belgesi vb.) — kişisel veri: yalnızca finans/alış yetkisi görür ----
const DOCK = { istisna_belgesi: 'İstisna belgesi', vergi_levhasi: 'Vergi levhası', diger: 'Diğer' };
const canDocs = () => can('finance.r') || can('inf.cost');
const fsize = (n) => n > 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
async function fileB64(file) { const buf = new Uint8Array(await file.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); return btoa(bin); }
function infDocsCard(i) {
  if (!Array.isArray(i.files)) return '';
  const w = can('inf.w');
  return `<h2>Belgeler <span class="muted" style="font-size:13px;font-weight:400">(kişisel veri — yalnızca finans/alış yetkisi görür)</span></h2><div class="card">${i.files.length ? `<table><tr><th>Tür</th><th>Dosya</th><th class="n">Boyut</th><th>Yüklendi</th><th></th></tr>${i.files.map((f) => `<tr><td>${f.kind === 'istisna_belgesi' ? '<span class="pill g">İstisna belgesi</span>' : esc(f.kind_tr)}</td><td>${esc(f.name)}</td><td class="n">${fsize(f.size)}</td><td>${esc(String(f.created_at || '').slice(0, 10))}</td><td><button class="btn s" onclick="A.docView(${f.id})">Görüntüle</button> <a class="btn s" href="/api/influencer-files/${f.id}">İndir</a>${w ? ` <button class="btn s" onclick="A.docDel(${f.id})">Sil</button>` : ''}</td></tr>`).join('')}</table>` : '<p class="muted" style="margin:0">Henüz belge yok.</p>'}
  ${w ? `<form class="row" id="idoc" style="margin-top:8px"><select name="kind">${Object.entries(DOCK).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><input type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic" required><button class="btn">Belge yükle</button></form>` : ''}</div>`;
}
A.docDel = async (id) => { if (!confirm('Belge kalıcı olarak silinsin mi?')) return; await api('/influencer-files/' + id, { method: 'DELETE' }); toast('Belge silindi'); route(); };
function bindInfDocs(id) {
  const f = $('#idoc'); if (!f) return;
  f.onsubmit = async (e) => { e.preventDefault(); const file = f.file.files[0]; if (!file) return; const b = f.querySelector('button'); b.disabled = true;
    try { const r = await api(`/influencers/${id}/files`, { body: { filename: file.name, data: await fileB64(file), kind: f.kind.value } }); toast(r.duplicate ? 'Bu belge zaten yüklü' : r.method_set ? 'Belge yüklendi · ödeme yöntemi İstisna yapıldı' : r.method_conflict ? `Belge yüklendi · dikkat: ödeme yöntemi ${PAYM[r.method_conflict]?.short || r.method_conflict}` : 'Belge yüklendi', 6000); route(); } finally { b.disabled = false; } };
}
// Toplu yükleme: dosya adındaki kullanıcı adı / ad-soyaddan influencer önerisi, onayla yükle
let BD = { files: [], m: [], infs: null };
async function docsBulk() {
  BD.infs ??= (await api('/influencers')).map((i) => ({ id: i.id, name: i.name, h: i.accounts.map((a) => a.handle) })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  shell('influencers', `<div class="row"><h1 class="grow">Toplu belge yükle</h1><a class="btn" href="#/influencers">← Havuz</a></div>
  <p class="muted" style="max-width:80ch">Dosyaları seç; dosya adındaki kullanıcı adı ya da ad-soyaddan influencer önerilir. Kesin eşleşmeler işaretli gelir, yakın olanları kontrol edip işaretle. Belgeler herkese açık değildir; yalnızca finans ya da alış yetkisi olanlar görür ve indirir. Aynı belge iki kez yüklenmez.</p>
  <div class="card row"><label style="margin:0">Belge türü <select id="bdKind">${Object.entries(DOCK).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label><input type="file" id="bdFiles" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.heic" aria-label="Belgeleri seç"><label style="margin:0"><input type="checkbox" id="bdSet" checked> İstisna belgesi gelenlerin ödeme yöntemi boşsa “İstisna” yap</label></div>
  <div id="bdTable"></div>`);
  $('#bdFiles').onchange = async (e) => { for (const f of e.target.files) if (!BD.files.some((x) => x.name === f.name && x.size === f.size)) BD.files.push(f); e.target.value = ''; await bdMatch(); };
  if (BD.files.length) await bdMatch(); else bdRender();
}
async function bdMatch() {
  const todo = BD.files.filter((f) => !BD.m.some((m) => m.file === f.name));
  if (todo.length) { const r = await api('/influencer-files/match', { body: { names: todo.map((f) => f.name) } }); for (const m of r.matches) BD.m.push({ ...m, pick: m.influencer_id || '', on: !!m.influencer_id && m.score >= 70, st: '' }); }
  bdRender();
}
function bdRender() {
  const el = $('#bdTable'); if (!el) return;
  if (!BD.m.length) { el.innerHTML = '<p class="muted">Henüz dosya seçilmedi.</p>'; return; }
  const sure = BD.m.filter((m) => m.on && m.pick).length;
  const optAll = BD.infs.map((i) => `<option value="${i.id}">${esc(i.name)}${i.h[0] && i.h[0] !== i.name ? ' · @' + esc(i.h[0]) : ''}</option>`).join('');
  el.innerHTML = `<div class="row"><b>${BD.m.length} dosya · ${sure} yüklenecek</b><button class="btn p" id="bdGo" onclick="A.bdUpload()" ${sure ? '' : 'disabled'}>İşaretlileri yükle</button><button class="btn s" onclick="BD.files=[];BD.m=[];bdRender()">Listeyi temizle</button></div>
  <div class="scroll"><table><tr><th></th><th>Dosya</th><th>Influencer</th><th>Eşleşme</th><th>Ödeme yöntemi</th><th>Durum</th></tr>${BD.m.map((m, k) => {
    const c = m.candidates.filter((x) => x.id); const cur = m.candidates.find((x) => x.id === +m.pick) || (m.influencer?.id === +m.pick ? m.influencer : null);
    return `<tr><td><input type="checkbox" ${m.on ? 'checked' : ''} ${m.st === 'ok' ? 'disabled' : ''} onchange="BD.m[${k}].on=this.checked;bdRender()" aria-label="Yükle"></td><td>${esc(m.file)}<div class="muted">${fsize(BD.files.find((f) => f.name === m.file)?.size || 0)}</div></td>
    <td><select onchange="BD.m[${k}].pick=this.value;BD.m[${k}].on=!!this.value;bdRender()" ${m.st === 'ok' ? 'disabled' : ''} style="max-width:260px"><option value="">— seçilmedi —</option>${c.length ? `<optgroup label="Öneriler">${c.map((x) => `<option value="${x.id}" ${+m.pick === x.id ? 'selected' : ''}>${esc(x.name)}${x.handles?.[0] ? ' · @' + esc(x.handles[0]) : ''} (${x.score})</option>`).join('')}</optgroup>` : ''}<optgroup label="Tüm havuz">${optAll.replace(`value="${m.pick}"`, `value="${m.pick}" ${c.some((x) => x.id === +m.pick) ? '' : 'selected'}`)}</optgroup></select>${cur?.files?.length ? `<div class="muted">zaten ${cur.files.length} belgesi var</div>` : ''}</td>
    <td>${m.score >= 90 ? `<span class="pill g">${esc(m.how)}</span>` : m.score >= 70 ? `<span class="pill">${esc(m.how)}</span>` : m.score ? `<span class="pill w">${esc(m.how)} — kontrol et</span>` : '<span class="pill r">bulunamadı</span>'}</td>
    <td>${cur ? (cur.payment_method ? esc(PAYM[cur.payment_method]?.short || cur.payment_method) : '<span class="muted">boş</span>') : ''}</td><td>${m.st === 'ok' ? `<span class="pill g">${esc(m.msg || 'yüklendi')}</span>` : m.st === 'err' ? `<span class="pill r">${esc(m.msg)}</span>` : m.st === 'run' ? '…' : ''}</td></tr>`;
  }).join('')}</table></div>`;
}
A.bdUpload = async () => {
  const kind = $('#bdKind').value; const setM = $('#bdSet').checked; $('#bdGo').disabled = true; let n = 0; const warn = [];
  for (const m of BD.m) {
    if (!m.on || !m.pick || m.st === 'ok') continue; const file = BD.files.find((f) => f.name === m.file); if (!file) continue;
    m.st = 'run'; bdRender();
    try {
      const r = await fetch(`/api/influencers/${m.pick}/files`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filename: file.name, data: await fileB64(file), kind, set_method: setM }) });
      const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Hata');
      m.st = 'ok'; m.on = false; n++; m.msg = d.duplicate ? 'zaten vardı' : d.method_set ? 'yüklendi · İstisna yapıldı' : d.method_conflict ? `yüklendi · yöntem: ${PAYM[d.method_conflict]?.short}` : 'yüklendi';
      if (d.method_conflict) warn.push(BD.infs.find((i) => i.id === +m.pick)?.name);
    } catch (e) { m.st = 'err'; m.msg = e.message; }
  }
  bdRender(); toast(`${n} belge yüklendi${warn.length ? ` · ödeme yöntemi “İstisna” olmayan: ${warn.join(', ')}` : ''}`, 9000);
};
async function uploadImageFile(file) {
  const buf = await file.arrayBuffer();
  let bin = ''; new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b)));
  return (await api('/uploads', { body: { filename: file.name, data: btoa(bin) } })).url;
}
async function influencer(id, sub) {
  if (sub === 'cekimler') return influencerShoots(id);
  if (sub === 'sonuclar') return influencerResults(id);
  if (sub === 'meta') return influencerMeta(id);
  const [i, sc, perfR, metaS] = await Promise.all([api('/influencers/' + id), api(`/influencers/${id}/scorecard`), api('/influencer-performance').catch(() => ({ rows: {} })), api('/integrations/meta').catch(() => null)]); const showCost = can('inf.cost');
  const demo = (() => { try { return i.demographics ? JSON.parse(i.demographics) : {}; } catch { return {}; } })();
  const g = demo.gender || {}; const ag = demo.age || {};
  shell('influencers', `<div class="row">${i.photo_url ? `<img src="${esc(safeUrl(i.photo_url))}" alt="${esc(i.name)}" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:2px solid var(--t)">` : ''}<h1 class="grow" style="margin:0">${esc(i.name)} ${blPill(i)}</h1><span>${i.accounts.map(hlink).join(' ')}</span></div>
  ${infTabs(i.id, '')}
  ${i.accounts.some((a) => a.platform === 'instagram') ? `<div class="card igref"><div class="grow">${i.accounts.filter((a) => a.platform === 'instagram').map((a) => `<div><b>@${esc(a.handle)}</b> · ${numf(a.followers)} takipçi${a.avg_views != null ? ` · ort. izlenme ${numf(a.avg_views)}${manOf(a).avg_views ? ' <span class="pill">elle</span>' : ''}` : ''}${a.er != null ? ` · ER %${String(a.er).replace('.', ',')}${manOf(a).er ? ' <span class="pill">elle</span>' : ''}` : ''}${a.metric_updated ? ` <span class="muted">· ${esc(a.metric_source || 'kaynak yok')} · ${esc(parseD(a.metric_updated).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }))}</span>` : ''}</div>`).join('')}<div class="muted" id="igRefMsg"></div></div>${can('inf.w') ? `<button class="btn s" id="igRefF" onclick="A.igRefresh(${i.id},'followers')">↻ Takipçiyi güncelle</button><button class="btn s" id="igRefP" onclick="A.igRefresh(${i.id},'photo')">↻ Fotoğrafı güncelle</button>` : ''}</div>` : ''}
  ${metaProfileCard(i, metaS)}
  ${can('inf.w') && i.accounts.some((a) => a.platform === 'instagram') ? `<div class="card" id="cmCard"><b>Creator Marketplace mesajı</b> <span class="muted">yükleniyor…</span></div>` : ''}
  ${i.blacklisted ? `<div class="warn"><b>Kara listede.</b> ${esc(i.blacklist_reason || '')} Teklif ve kısa listelere eklenirken uyarı verilir.</div>` : ''}
  <div class="cards" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">${scorecardCard(sc)}${perfCard(perfR.rows[i.id])}</div>
  <form class="card form" id="ie">${['name:Ad', 'city:Şehir', 'language:Dil', 'manager:Menajer', 'contact_email:E-posta', 'contact_phone:Telefon', 'portfolio:Portfolyo linki', 'availability:Müsaitlik', 'audience:Hedef kitle özeti', 'audience_source:Kitle verisi kaynağı'].map((s) => { const [k, t] = s.split(':'); return `<label>${t}<input name="${k}" value="${esc(i[k] || '')}"></label>`; }).join('')}
  <div style="grid-column:1/-1"><span class="lbl">Kategoriler</span>${catPicker('categories', i.categories)}</div>
  <label>Cinsiyet<select name="gender"><option value="">—</option>${['Kadın', 'Erkek', 'Çift', 'Anonim'].map((x) => `<option ${i.gender === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
  <label>Uyruk<input name="nationality" value="${esc(i.nationality || '')}"></label>
  <label>Ajansı<input name="agency" value="${esc(i.agency || '')}" placeholder="yok / var / ajans adı"></label>
  <label>Ödeme yöntemi<select name="payment_method" id="ipm"><option value="">— seçilmedi —</option>${Object.entries(PAYM).map(([k, v]) => `<option value="${k}" ${i.payment_method === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
  <label>Resmiyet notu<input name="tax_status" value="${esc(i.tax_status || '')}" placeholder="ör. ARTI %20 KDV"></label>
  ${showCost ? `<div class="card" style="grid-column:1/-1;margin:0"><b>Ödeme hesabı</b> <span class="muted">(iç — tutar influencer’ın istediği net)</span><div class="row" style="margin:6px 0 0"><label style="margin:0">Net tutar (TL)<input type="number" id="ipmNet" value="${esc(String(i.prices.find((x) => x.buy_price)?.buy_price ?? ''))}" style="max-width:160px"></label></div><div id="ipmCalc" style="margin-top:6px"></div>${i.prices.some((x) => x.buy_price) ? `<div class="muted" style="margin-top:6px">${i.prices.filter((x) => x.buy_price).slice(0, 4).map((x) => `${esc(ITEMS[x.item_type] || x.item_type)} alış ${money(x.buy_price, x.currency)}`).join(' · ')}</div>` : ''}</div>` : ''}
  ${showCost ? `<label>Liste bütçesi (alış, TL)<input name="list_budget" type="number" value="${i.list_budget ?? ''}"></label>` : ''}<label>Liste bütçesi (satış, TL)<input name="list_budget_sell" type="number" value="${i.list_budget_sell ?? ''}"></label>${showCost ? `<label>Barter<select name="barter"><option value="0">Hayır</option><option value="1" ${i.barter ? 'selected' : ''}>Evet</option></select></label>` : ''}
  <label>Kara liste<select name="blacklisted"><option value="0">Hayır</option><option value="1" ${i.blacklisted ? 'selected' : ''}>Evet</option></select></label>
  <label>Kara liste sebebi<input name="blacklist_reason" value="${esc(i.blacklist_reason || '')}"></label>
  <label>Profil fotoğrafı (bağlantı yapıştırın; görsel indirilip saklanır)<input name="photo_url" id="iphoto" value="${esc(i.photo_url || '')}" placeholder="Görsel bağlantısı ya da profil sayfası"></label>
  <label>Fotoğraf yükle (PNG/JPG)<input type="file" id="iphotoFile" accept="image/*"></label>
  <div class="row" style="grid-column:1/-1;margin:0;align-items:center"><span id="iphotoPrev">${i.photo_url ? `<img src="${esc(safeUrl(i.photo_url))}" alt="" class="avprev">` : ''}</span>${i.accounts[0] && can('inf.w') ? `<button type="button" class="btn s" onclick="A.photoFromProfile(${jsAttr(profileUrl(i.accounts[0]))})">Profil fotoğrafını ${esc(i.accounts[0].platform)}’dan al</button>` : ''}<span class="muted" id="iphotoMsg"></span></div>
  <label>Kadın %<input name="g_female" type="number" min="0" max="100" value="${g.female ?? ''}"></label>
  <label>Erkek %<input name="g_male" type="number" min="0" max="100" value="${g.male ?? ''}"></label>
  <label>Yaş -18 %<input name="a_u18" type="number" min="0" max="100" value="${ag.u18 ?? ''}"></label>
  <label>Yaş 18-24 %<input name="a_18_24" type="number" min="0" max="100" value="${ag['18_24'] ?? ''}"></label>
  <label>Yaş 25-34 %<input name="a_25_34" type="number" min="0" max="100" value="${ag['25_34'] ?? ''}"></label>
  <label>Yaş 35-44 %<input name="a_35_44" type="number" min="0" max="100" value="${ag['35_44'] ?? ''}"></label>
  <label>Yaş 45+ %<input name="a_45p" type="number" min="0" max="100" value="${ag['45p'] ?? ''}"></label>
  <label style="grid-column:1/-1">Ekip notları (iç — teklif/PDF’e girmez)<textarea name="notes">${esc(i.notes || '')}</textarea></label><div class="muted">Kitle verisi güncelleme: ${esc(i.audience_updated || '—')}</div>${can('inf.w') ? '<div><button class="btn p">Kaydet</button></div>' : ''}</form>
  ${infDocsCard(i)}
  <h2>Platform hesapları</h2><table><tr><th>Platform</th><th>Hesap</th><th class="n">Takipçi</th><th class="n">Ort. İzlenme</th><th class="n">Etkileşim %</th><th>Kaynak</th><th>Güncelleme</th></tr>${i.accounts.map((a) => `<tr><td>${esc(a.platform)}</td><td>${hlink(a)}</td><td class="n"><input type="number" value="${a.followers ?? ''}" size="8" style="width:90px" onchange="A.accUpd(${a.id},{followers:this.value})"></td><td class="n"><input type="number" value="${a.avg_views ?? ''}" style="width:90px" onchange="A.accUpd(${a.id},{avg_views:this.value})"></td><td class="n"><input type="number" step="0.01" value="${a.er ?? ''}" style="width:70px" onchange="A.accUpd(${a.id},{er:this.value})"></td><td>${esc(a.metric_source || '—')}</td><td>${esc(a.metric_updated || '—')}</td></tr>`).join('')}</table>
  ${can('inf.w') ? `<form class="row" id="ac"><select name="platform"><option>instagram</option><option>tiktok</option><option>youtube</option></select><input name="handle" placeholder="kullanıcı adı ya da profil linki" required><input name="followers" type="number" placeholder="takipçi"><input name="avg_views" type="number" placeholder="ort. izlenme"><input name="er" placeholder="ER %" size="5"><input name="metric_source" placeholder="kaynak"><button class="btn">Hesap ekle</button></form>` : ''}
  <h2>Fiyat geçmişi</h2><p class="muted">Yeni fiyat eklemek eski teklifleri değiştirmez; teklifler satır bazında fiyat kopyası tutar.</p>
  ${pmBox(i)}
  <div id="ptbl">${priceTable(i, showCost)}</div>
  ${can('inf.w') ? `<form class="row" id="pf"><select name="item_type">${Object.entries(ITEMS).map(([k, v]) => `<option value="${k}">${v}</option>`)}</select>${showCost ? '<input name="buy_price" type="number" placeholder="Alış">' : ''}<input name="sell_price" type="number" placeholder="Satış (isteğe bağlı)" title="Boş bırakılabilir: markaya toplu bütçe verildiğinde satış fiyatı teklifte “Satırlara dağıt” ile belirlenir"><select name="currency"><option>TRY</option><option>EUR</option><option>USD</option></select><input type="date" name="valid_until"><button class="btn">Fiyat ekle</button></form>` : ''}`);
  { const upd = () => { const c = $('#ipmCalc'); if (c) c.innerHTML = payCalcHtml($('#ipm').value, +$('#ipmNet').value || 0); }; $('#ipm') && ($('#ipm').onchange = upd); $('#ipmNet') && ($('#ipmNet').oninput = upd); upd(); }
  bindInfDocs(i.id);
  const showPh = (u) => { $('#iphotoPrev').innerHTML = u ? `<img src="${esc(safeUrl(u))}" alt="" class="avprev">` : ''; };
  $('#iphotoFile') && ($('#iphotoFile').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; const url = await uploadImageFile(f); $('#iphoto').value = url; showPh(url); toast('Fotoğraf yüklendi — Kaydet’e basın'); });
  const ph = $('#iphoto');
  if (ph) ph.onchange = async () => { const v = ph.value.trim(); if (!looksExternal(v)) { showPh(v); return; } $('#iphotoMsg').textContent = 'Görsel indiriliyor…'; try { ph.value = await fetchImageUrl(v); showPh(ph.value); $('#iphotoMsg').textContent = 'İndirildi — Kaydet’e basın'; } catch { $('#iphotoMsg').textContent = ''; } };
  A.photoFromProfile = async (u) => { $('#iphotoMsg').textContent = 'Profil fotoğrafı alınıyor…'; try { ph.value = await fetchImageUrl(u); showPh(ph.value); $('#iphotoMsg').textContent = 'Alındı — Kaydet’e basın'; } catch { $('#iphotoMsg').textContent = 'Profilden alınamadı; fotoğrafı indirip yükleyin ya da görsel bağlantısını yapıştırın.'; } };
  $('#ie').onsubmit = async (e) => {
    e.preventDefault(); const f = formData(e.target);
    const nOrNull = (v) => v === '' || v == null ? null : Number(v);
    const hasG = f.g_female !== '' || f.g_male !== '';
    const hasA = ['a_u18', 'a_18_24', 'a_25_34', 'a_35_44', 'a_45p'].some((k) => f[k] !== '');
    f.demographics = (hasG || hasA) ? {
      gender: hasG ? { female: nOrNull(f.g_female) || 0, male: nOrNull(f.g_male) || 0 } : null,
      age: hasA ? { u18: nOrNull(f.a_u18) || 0, '18_24': nOrNull(f.a_18_24) || 0, '25_34': nOrNull(f.a_25_34) || 0, '35_44': nOrNull(f.a_35_44) || 0, '45p': nOrNull(f.a_45p) || 0 } : null,
    } : null;
    await api('/influencers/' + id, { method: 'PUT', body: f }); toast('Kaydedildi'); route();
  };
  $('#ac') && ($('#ac').onsubmit = async (e) => { e.preventDefault(); await api(`/influencers/${id}/accounts`, { body: formData(e.target) }); route(); });
  $('#pf') && ($('#pf').onsubmit = async (e) => { e.preventDefault(); const f = formData(e.target); if (!(+f.sell_price > 0) && !(+f.buy_price > 0)) return toast(showCost ? 'Alış ya da satış fiyatından en az birini gir' : 'Satış fiyatını gir'); await api(`/influencers/${id}/prices`, { body: f }); route(); });
  if ($('#cmCard')) A.cmLoad(i.id);
}
// ---------- Creator Marketplace mesajı (Meta; tek tek, onaylı) ----------
const CM_TPL = (name) => `Merhaba ${name || ''}, ben Infy Influencer Agency’den Eşref. Yeme-içme ve yaşam markalarıyla iş birlikleri yürütüyoruz; içeriklerini çok beğendik. Önümüzdeki dönemdeki bir kampanyamız için seninle çalışmak isteriz. Uygunsan fiyat ve müsaitlik bilgini paylaşabilir misin?`.replace(/\s+,/, ',');
A.cmLoad = async (iid) => {
  const el = $('#cmCard'); if (!el) return;
  let d; try { d = await api(`/influencers/${iid}/cm-message`); } catch (e) { el.innerHTML = `<b>Creator Marketplace mesajı</b><p class="muted">${esc(e.message)}</p>`; return; }
  const when = (t) => new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const name = (document.querySelector('main h1')?.textContent || '').trim().split(/\s+/)[0];
  el.innerHTML = `<div class="row" style="margin:0"><b class="grow">Creator Marketplace mesajı</b>${d.handle ? `<span class="muted">@${esc(d.handle)}</span>` : ''}</div>
    <p class="muted" style="margin:6px 0">Mesaj içerik üreticisinin Instagram’daki <b>İş ortaklığı</b> klasörüne Infy hesabından gider. Yalnızca tek tek ve onayınla gönderilir; yanıt gelmeden aynı kişiye 30 günde en çok 2 mesaj (bu kişi: ${d.sent_30d}/2), günde en çok ${d.daily_cap} kişiye ilk mesaj (bugün ${d.today}).</p>
    ${d.hint ? `<div class="warn">${esc(d.hint)}</div>` : `<textarea id="cmText" rows="4" maxlength="1000" style="width:100%">${esc(CM_TPL(name))}</textarea>
    <div class="row"><button type="button" class="btn s" onclick="A.cmCheck(${iid},this)">Uygunluğu kontrol et</button><button type="button" class="btn s p" onclick="A.cmSend(${iid},this)" ${d.sent_30d >= 2 ? 'disabled title="30 günlük sınır doldu"' : ''}>Gönder…</button><button type="button" class="btn s" onclick="A.cmThread(${iid},this)">Yanıtları göster</button><span id="cmMsg" class="muted"></span></div><div id="cmThread"></div>`}
    ${d.history.length ? `<details style="margin-top:8px"><summary>Gönderilenler (${d.history.length})</summary><table><tr><th>Zaman</th><th>Mesaj</th><th>Durum</th><th>Gönderen</th></tr>${d.history.map((h) => `<tr><td class="nw">${esc(when(h.created_at))}</td><td>${esc(h.text)}</td><td>${h.status === 'gonderildi' ? '<span class="pill g">gönderildi</span>' : `<span class="pill r">hata</span><div class="muted">${esc(h.error || '')}</div>`}</td><td>${esc(h.sent_by_name || '')}</td></tr>`).join('')}</table></details>` : ''}`;
};
A.cmCheck = async (iid, b) => { b.disabled = true; try { const r = await api(`/influencers/${iid}/cm-message/check`, { body: {} }); $('#cmMsg').textContent = r.eligible ? `✓ @${r.handle} Creator Marketplace mesajı alabiliyor` : r.reason; } finally { b.disabled = false; } };
A.cmSend = async (iid, b) => {
  const text = ($('#cmText')?.value || '').trim(); if (text.length < 10) return toast('Mesaj çok kısa');
  if (!confirm(`Bu mesaj Instagram’da İş ortaklığı klasörüne gönderilecek:\n\n${text}\n\nGönderilsin mi?`)) return;
  b.disabled = true; try { await api(`/influencers/${iid}/cm-message`, { body: { text, confirm: true } }); toast('Mesaj gönderildi'); A.cmLoad(iid); } finally { b.disabled = false; }
};
A.cmThread = async (iid, b) => {
  b.disabled = true; try { const r = await api(`/influencers/${iid}/cm-thread`); const el = $('#cmThread'); if (!el) return;
    el.innerHTML = r.messages?.length ? `<div class="card" style="margin:8px 0 0;max-height:280px;overflow:auto">${r.messages.map((m) => `<div style="margin:4px 0;text-align:${m.from_me ? 'right' : 'left'}"><span class="pill ${m.from_me ? '' : 'g'}">${m.from_me ? 'Infy' : 'Üretici'}</span> ${esc(m.text)} <span class="muted">${esc(new Date(m.at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span></div>`).join('')}</div>` : `<p class="muted">${esc(r.hint || 'İş ortaklığı klasöründe bu kişiyle konuşma yok.')}</p>`;
  } finally { b.disabled = false; }
};
A.folSet = async (accId, el) => {
  const raw = el.value.trim(); const m = /^([\d.,]+)\s*([kKmM])?$/.exec(raw.replace(/\s/g, ''));
  let n = null;
  if (raw && m) { const base = m[2] ? Number(m[1].replace(',', '.')) : Number(m[1].replace(/[.,]/g, '')); n = Math.round(base * (/k/i.test(m[2] || '') ? 1e3 : /m/i.test(m[2] || '') ? 1e6 : 1)); }
  if (raw && (n == null || !Number.isFinite(n))) { toast('Takipçi sayı olmalı (ör. 100.000 ya da 100K)'); el.value = el.defaultValue; return; }
  try { await api('/accounts/' + accId, { method: 'PUT', body: { followers: n, metric_source: 'Manuel' } }); el.value = el.defaultValue = n != null ? numf(n) : ''; el.classList.add('saved'); setTimeout(() => el.classList.remove('saved'), 1200); }
  catch { el.value = el.defaultValue; }
};
A.accUpd = async (accId, patch) => { await api('/accounts/' + accId, { method: 'PUT', body: patch }); toast('Metrik güncellendi'); };

// ---------- İçe aktarma ----------
let IMP = null;
async function importPage() {
  shell('influencers', `<div class="row"><h1 class="grow">Influencer havuzuna Excel / CSV yükle</h1><a class="btn" href="#/influencers">← Havuza dön</a></div><p class="muted">Desteklenen: .xlsx, .csv (virgül veya noktalı virgül). Aynı kişinin farklı platform hesapları tek kartta birleştirilir. Kullanıcı adı hücresindeki bağlantı okunur; adres her zaman kanonik profil linkine çevrilir. “Kara Liste” adlı sayfa varsa o hesaplar işaretlenir. Kayıtlı hesaplar tekrar aktarılınca takipçi, izlenme ve etkileşim güncellenir.</p>
  <input type="file" id="file" accept=".xlsx,.csv"> <a href="/ornek-influencer.csv" download>Örnek CSV indir</a><div id="map"></div><div id="prev"></div>`);
  $('#file').onchange = async (e) => {
    const file = e.target.files[0]; const buf = await file.arrayBuffer(); let bin = ''; new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b)));
    IMP = await api('/import/parse', { body: { filename: file.name, data: btoa(bin) } });
    $('#map').innerHTML = `<h2>1. Sütun eşleştirme (${IMP.rows.length} satır${IMP.blacklist?.length ? `, kara listede ${IMP.blacklist.length} hesap` : ''})</h2><form class="form card" id="mf">${IMP.fields.filter((f) => can('inf.cost') || !/_buy$|list_budget/.test(f)).map((f) => `<label>${FIELD_TR[f] || f}<select name="${f}"><option value="">— yok —</option>${IMP.headers.map((h, i) => `<option value="${i}" ${IMP.guess[f] === i ? 'selected' : ''}>${esc(h)}</option>`)}</select></label>`).join('')}<div><button class="btn p">Önizle</button></div></form>`;
    $('#mf').onsubmit = async (ev) => {
      ev.preventDefault(); IMP.map = formData(ev.target); const pv = await api('/import/preview', { body: { rows: IMP.rows, map: IMP.map } });
      const c = (a) => pv.filter((x) => x.action === a).length;
      const bl = IMP.blacklist || [];
      $('#prev').innerHTML = `<h2>2. Önizleme ve mükerrer kontrolü</h2><div class="row"><span class="pill g">Yeni: ${c('yeni')}</span><span class="pill w">Birleştirilecek: ${c('birleştir')}</span><span class="pill">Güncellenecek: ${c('güncelle')}</span><span class="pill r">Mükerrer (atlanacak): ${c('mükerrer')}</span>${bl.length ? `<span class="pill r">Kara liste: ${bl.length}</span>` : ''}<button class="btn p" id="commit">İçe aktar</button></div>
      ${bl.length ? `<p class="muted">Kara listeye alınacaklar: ${bl.map((b) => hlink(b) + (b.reason ? ` (${esc(b.reason)})` : '')).join(', ')}</p>` : ''}
      <div class="scroll"><table><tr><th>Durum</th><th>Ad</th><th>Hesap</th><th class="n">Takipçi</th><th class="n">Ort. izlenme</th><th>Şehir</th><th>Alan</th><th>Not</th></tr>${pv.map((x) => `<tr><td><span class="pill ${x.action === 'yeni' ? 'g' : x.action === 'mükerrer' ? 'r' : 'w'}">${x.action}</span></td><td>${esc(x.name || '')}</td><td>${esc(x.platform)} ${hlink(x)}</td><td class="n">${esc(x.followers || '—')}</td><td class="n">${esc(x.avg_views || '—')}</td><td>${esc(x.city || '')}</td><td>${esc(x.categories || '')}</td><td class="muted">${esc(x.reason || '')}</td></tr>`).join('')}</table></div>`;
      $('#commit').onclick = async (ev2) => { ev2.target.disabled = true; ev2.target.textContent = 'Aktarılıyor…'; try { const r = await api('/import/commit', { body: { rows: IMP.rows, map: IMP.map, blacklist: bl } }); toast(`Aktarıldı: ${r.yeni} yeni, ${r.birleştir} birleştirildi, ${r.güncelle || 0} güncellendi, ${r.mükerrer} atlandı${r.kara_liste ? `, ${r.kara_liste} kara liste` : ''}`, 8000); location.hash = '#/influencers'; } finally { if (ev2.target.isConnected) { ev2.target.disabled = false; ev2.target.textContent = 'İçe aktar'; } } };
    };
  };
}

// ---------- Influencer Teklifi Oluştur (16:9 şablonlu sunum + PDF + sürümler) ----------
let PROP_STATE = null;
A.propLogoUrl = async (el) => { const v = el.value.trim(); if (!looksExternal(v)) return; try { PROP_STATE.brand_logo_url = el.value = await fetchImageUrl(v); toast('Logo indirildi'); renderProposalEditor?.(); } catch {} };
async function proposalsPage() {
  const rows = await api('/proposals');
  shell('proposals', `<div class="row"><h1 class="grow">Influencer Teklifi Oluştur</h1>${can('quote.w') ? '<a class="btn p" href="#/proposal/new">+ Yeni Teklif Sunumu</a>' : ''}</div>
  <p class="muted">Infy’nin 16:9 teklif sunumu şablonuyla her marka için kapak, influencer profil sayfaları, canlı yaş/cinsiyet grafikleri, fiyat özeti ve koşulları tek tıkla önizle ve PDF indir. Her revizyon ayrı sürüm olarak saklanır.</p>
  ${rows.length ? `<table><tr><th>Marka</th><th>Sunum başlığı</th><th>Sürüm</th><th>Kapsam</th><th class="n">Satış (KDV hariç)</th><th>Geçerlilik</th><th>İşlemler</th></tr>
  ${rows.map((p) => `<tr>
    <td><b>${esc(p.brand_name)}</b></td>
    <td><a href="#/proposal/${p.id}">${esc(p.title)}</a></td>
    <td><span class="pill">v${p.version}</span></td>
    <td>${p.unique_influencers} influencer · ${[p.counts.reels ? p.counts.reels + ' Reels' : '', p.counts.story ? p.counts.story + ' Story' : '', p.counts.tiktok ? p.counts.tiktok + ' TikTok' : ''].filter(Boolean).join(', ') || '—'}</td>
    <td class="n">${money(p.net_total, p.currency)}</td>
    <td>${esc(p.valid_until || '—')}</td>
    <td><a class="btn s" href="#/proposal/${p.id}">Aç / Revize</a> <a class="btn s" target="_blank" rel="noopener" href="/api/proposals/${p.id}/preview">Önizle</a> <a class="btn s p" href="/api/proposals/${p.id}/pdf">PDF İndir</a></td>
  </tr>`).join('')}</table>` : '<div class="card muted">Henüz teklif sunumu oluşturulmadı. “+ Yeni Teklif Sunumu” ile başlayabilirsin.</div>'}`);
}

async function proposalPage(id) {
  if (!can('quote.w')) return shell('quotes', '<h1>PDF sunum teklifi</h1><div class="warn">Teklif oluşturma yetkiniz yok.</div>');
  const [brandsL, infsL, existing] = await Promise.all([api('/brands'), api('/influencers'), id && id !== 'new' ? api('/proposals/' + id) : Promise.resolve(null)]);
  const defPay = 'İletilen fiyatlar peşin ödeme fiyatlarıdır. Vadeli ödemede toplam fiyata +%20 uygulanır.\nPeşin ödeme proje başlamadan temin edilmektedir.\nVadeli ödemede; ödemenin yarısı proje başlamadan, kalan kısmı ise proje ortasında.';
  PICK.prop = { q: '', scroll: 0 };
  PROP_STATE = {
    id: existing?.id || null,
    group_id: existing?.group_id || null,
    quote_id: existing?.quote_id || null,
    version: existing?.version || 1,
    versions: existing?.versions || [],
    brand_id: existing?.brand_id || '',
    brand_name: existing?.brand_name || '',
    brand_logo_url: existing?.brand_logo_url || '',
    title: existing?.title || '',
    subtitle: existing?.subtitle || 'Sunum Dosyası',
    currency: existing?.currency || 'TRY',
    vat_mode: existing?.vat_mode || 'excluded',
    vat_pct: existing?.vat_pct ?? 20,
    service_fee_pct: existing?.service_fee_pct ?? 0, // satış fiyatlarına ajans payı zaten dahil; ek hizmet bedeli yalnız elle girilirse
    service_fee_included: existing ? existing.service_fee_included : true,
    payment_terms: existing?.payment_terms ?? defPay,
    valid_until: existing?.valid_until || new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10),
    items: existing?.items || [],
    target_budget: existing?.target_budget ?? '',
    status: existing?.status || 'bekliyor', shoot_plan: existing?.shoot_plan || null, report: existing?.report || null,
    brandsL,
    infsL,
  };
  renderProposalEditor();
}

function renderProposalEditor() {
  const S = PROP_STATE; const sc = can('inf.cost');
  const infById = Object.fromEntries(S.infsL.map((i) => [i.id, i]));
  const uniq = new Set(S.items.map((x) => Number(x.influencer_id)).filter(Boolean)).size;
  const sumR = S.items.reduce((a, x) => a + (parseInt(x.reels, 10) || 0), 0);
  const sumS = S.items.reduce((a, x) => a + (parseInt(x.story, 10) || 0), 0);
  const sub = S.items.reduce((a, x) => a + (Number(x.sell_price) || 0), 0);
  const feeAdd = S.service_fee_included ? 0 : sub * (Number(S.service_fee_pct) || 0) / 100;
  const net = sub + feeAdd;
  const gross = net * (1 + (Number(S.vat_pct) || 0) / 100);
  const buy = S.items.reduce((a, x) => a + (Number(x.buy_price) || 0), 0);
  const profit = net - buy;
  const margin = net > 0 ? Math.round((profit / net) * 10000) / 100 : null;

  shell('quotes', `<div class="row">
    <h1 class="grow" style="margin:0">${S.id ? `PDF sunum teklifi · ${esc(S.brand_name)} v${S.version}` : 'Yeni PDF sunum teklifi'}</h1>
    ${S.id ? `<a class="btn" target="_blank" rel="noopener" href="/api/proposals/${S.id}/preview">Tam ekran önizle</a><a class="btn p" href="/api/proposals/${S.id}/pdf">PDF İndir</a>` : ''}
    ${S.quote_id ? `${can('quote.w') ? `<button type="button" class="btn p" onclick="A.qwShare(${S.quote_id})">Teklif linki gönder</button>` : ''}<a class="btn" href="#/quote/${S.quote_id}">Bağlı teklif</a>` : ''}<a class="btn" href="#/quotes">Tüm teklifler</a>
  </div>
  ${S.id && !S.quote_id ? `<div class="row" style="margin:6px 0">${pStatusSel(S.id, S.status === 'onaylandi' ? 'onaylandı' : S.status)}${S.shoot_plan ? `<a class="btn s" href="#/shoot-plan/${S.shoot_plan.id}">Çekim planı${S.shoot_plan.undated ? ` <span class="pill w">${S.shoot_plan.undated} tarihsiz</span>` : ''}</a>` : ''}${S.report ? `<a class="btn s" href="#/report/${S.report.id}">Rapor${S.report.status === 'gonderildi' ? '' : ' <span class="pill w">taslak</span>'}</a>` : ''}${S.status === 'onaylandi' && (!S.shoot_plan || !S.report) ? `<button class="btn s p" onclick="A.propDrafts(${S.id},this)">Çekim planı ve rapor taslağını oluştur</button>` : ''}</div>` : ''}
  ${S.versions.length ? `<div class="row muted">Sürümler: ${S.versions.map((v) => `<a class="pill ${v.id === S.id ? 'g' : ''}" href="#/proposal/${v.id}">v${v.version} · ${new Date(v.created_at).toLocaleDateString('tr-TR')}</a>`).join('')}</div>` : ''}

  <div class="card">
    <h3 style="margin-top:0">1. Marka ve Kapak</h3>
    <div class="form">
      <label>Kayıtlı marka seç<select onchange="A.propPickBrand(this.value)"><option value="">— Özel / manuel marka —</option>${S.brandsL.map((b) => `<option value="${b.id}" ${String(b.id) === String(S.brand_id) ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
      <label>Marka adı*<input value="${esc(S.brand_name)}" oninput="PROP_STATE.brand_name=this.value" placeholder="Örn: Nova Kozmetik"></label>
      <label>Sunum başlığı*<input value="${esc(S.title)}" oninput="PROP_STATE.title=this.value" placeholder="Örn: Nova Kozmetik Lansman"></label>
      <label>Alt başlık (pembe şerit)<input value="${esc(S.subtitle)}" oninput="PROP_STATE.subtitle=this.value"></label>
      <label>Marka logosu (bağlantı yapıştırın; indirilip saklanır)<input id="plogoUrl" value="${esc(S.brand_logo_url || '')}" oninput="PROP_STATE.brand_logo_url=this.value" onchange="A.propLogoUrl(this)" placeholder="Logo görseli ya da web sitesi"></label>
      <label>Marka logosu yükle (PNG/SVG/JPG)<input type="file" accept="image/*" onchange="A.propUploadLogo(this)"></label>
    </div>
    ${S.brand_logo_url ? `<div class="row" style="margin-top:6px"><img src="${esc(safeUrl(S.brand_logo_url))}" alt="Logo" style="height:44px;max-width:160px;object-fit:contain;border:1px solid var(--b);border-radius:6px;padding:4px"><span class="muted">Kapak logosu hazır</span></div>` : ''}
  </div>

  <div class="card" style="margin-top:12px">
    <div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">2. Influencer Seçimi ve Kişi Bazında Teslimatlar</h3>
    </div>
    ${infSearchBox('prop', 'Ara: ad, @kullanıcı adı, şehir ya da kategori — ya da aşağıdaki listeden seç')}
    <table>
      <tr><th>Influencer</th><th class="n">Reels</th><th class="n">Story</th><th class="n">TikTok</th><th class="n">YouTube</th><th class="n">Satış fiyatı (${esc(S.currency)})</th>${sc ? `<th class="n">Alış fiyatı (iç)</th>` : ''}<th></th></tr>
      ${S.items.length ? S.items.map((it, idx) => {
        const inf = infById[it.influencer_id];
        return `<tr>
          <td><b><a href="#/influencer/${it.influencer_id}" target="_blank" rel="noopener">${esc(inf?.name || '#' + it.influencer_id)}</a></b><div class="muted">${inf?.accounts?.[0]?.handle ? hlink(inf.accounts[0]) : 'Kullanıcı adı eksik'}</div></td>
          <td class="n"><input type="number" min="0" value="${it.reels || 0}" style="width:56px" onchange="A.propSetItem(${idx},'reels',this.value)"></td>
          <td class="n"><input type="number" min="0" value="${it.story || 0}" style="width:56px" onchange="A.propSetItem(${idx},'story',this.value)"></td>
          <td class="n"><input type="number" min="0" value="${it.tiktok || 0}" style="width:56px" onchange="A.propSetItem(${idx},'tiktok',this.value)"></td>
          <td class="n"><input type="number" min="0" value="${it.youtube || 0}" style="width:56px" onchange="A.propSetItem(${idx},'youtube',this.value)"></td>
          <td class="n"><input type="number" min="0" value="${it.sell_price || 0}" style="width:110px" onchange="A.propSetItem(${idx},'sell_price',this.value)"></td>
          ${sc ? `<td class="n"><input type="number" min="0" value="${it.buy_price || 0}" style="width:110px" onchange="A.propSetItem(${idx},'buy_price',this.value)"></td>` : ''}
          <td><button type="button" class="btn s" onclick="A.propDelItem(${idx})">×</button></td>
        </tr>`;
      }).join('') : '<tr><td colspan="8" class="muted">Yukarıdan influencer ekleyin — seçtiğiniz her benzersiz kişi için PDF’de bir profil sayfası üretilir.</td></tr>'}
    </table>
  </div>

  <div class="card" style="margin-top:12px">
    <h3 style="margin-top:0">3. Fiyatlandırma ve Teklif Koşulları</h3>
    <div class="form">
      <label>Para birimi<select onchange="PROP_STATE.currency=this.value;renderProposalEditor()">${['TRY', 'EUR', 'USD'].map((c) => `<option ${c === S.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label>KDV gösterimi<select onchange="PROP_STATE.vat_mode=this.value;renderProposalEditor()"><option value="excluded" ${S.vat_mode === 'excluded' ? 'selected' : ''}>+ KDV (KDV hariç)</option><option value="included" ${S.vat_mode === 'included' ? 'selected' : ''}>KDV Dahil</option></select></label>
      <label>KDV oranı %<input type="number" value="${S.vat_pct}" onchange="PROP_STATE.vat_pct=+this.value;renderProposalEditor()"></label>
      <label>Hizmet bedeli %<input type="number" value="${S.service_fee_pct}" onchange="PROP_STATE.service_fee_pct=+this.value;renderProposalEditor()"></label>
      <label>Teklif geçerlilik tarihi<input type="date" value="${esc(S.valid_until)}" onchange="PROP_STATE.valid_until=this.value"></label>
      <label style="justify-content:end"><span><input type="checkbox" ${S.service_fee_included ? 'checked' : ''} onchange="PROP_STATE.service_fee_included=this.checked;renderProposalEditor()"> Hizmet bedeli satış fiyatına dahil (ikinci kez ekleme)</span></label>
    </div>
    <div class="qcbud" style="margin:10px 0"><label for="pTB"><b>Toplu satış bütçesi</b> <span class="muted">(KDV hariç, markanın ödeyeceği toplam)</span></label>
      <div class="row" style="margin:4px 0 0"><input id="pTB" type="number" min="0" step="1000" value="${esc(S.target_budget ?? '')}" placeholder="ör. 250000" style="max-width:220px" onchange="PROP_STATE.target_budget=this.value;renderProposalEditor()"><button type="button" class="btn s" onclick="A.propFit()">Satırlara dağıt</button><span class="muted">${tbDiffHtml(net, +S.target_budget || 0, S.currency)}</span></div>
      <div class="muted" style="margin-top:4px">“Satırlara dağıt” influencer başına satış fiyatlarını bu toplama göre ayarlar (satış yoksa alışa, o da yoksa içerik adedine orantılı).</div></div>
    <label style="display:block;margin-top:8px"><span class="muted">Ödeme koşulları (her satır koşullar slaytında ayrı madde olur)</span>
      <textarea rows="3" oninput="PROP_STATE.payment_terms=this.value">${esc(S.payment_terms)}</textarea>
    </label>
  </div>

  <div class="kpi" style="margin-top:12px">
    <div>Benzersiz influencer<b>${uniq}</b></div>
    <div>Reels / Story<b>${sumR} Reels · ${sumS} Story</b></div>
    <div>Müşteri satış (KDV hariç)<b>${money(net, S.currency)}</b></div>
    <div>KDV dahil toplam<b>${money(gross, S.currency)}</b></div>
    ${sc ? `<div>Alış maliyeti (yalnızca panel)<b>${money(buy, S.currency)}</b></div><div>Beklenen brüt kâr (panel)<b>${money(profit, S.currency)} ${margin != null ? '(%' + margin + ')' : ''}</b></div>` : ''}
  </div>

  <div class="row card" style="margin-top:12px">
    <button type="button" class="btn" onclick="A.propLivePreview()">Canlı Önizle ve Eksik Veri Kontrolü</button>
    <button type="button" class="btn p" onclick="A.propSave()">${S.id ? `Yeni Revizyon Olarak Kaydet (v${S.version + 1})` : 'Kaydet (v1)'}</button>
    ${S.id ? `<a class="btn" target="_blank" rel="noopener" href="/api/proposals/${S.id}/preview">Tam Ekran Önizle</a><a class="btn p" href="/api/proposals/${S.id}/pdf">PDF İndir</a>` : ''}
  </div>
  <div id="propWarn"></div>
  <div id="propPreview"></div>`);
  window.PROP_STATE = PROP_STATE;
  bindInfSearch('prop', S.infsL, () => new Set(S.items.map((x) => Number(x.influencer_id))), (id) => { const y = window.scrollY; A.propAddInf(id); window.scrollTo(0, y); document.querySelector('.infpick[data-pick="prop"] input')?.focus({ preventScroll: true }); });
}
// Aranabilir influencer seçici: üstte arama, altında her zaman açık liste (yazdıkça süzülür). Tıkla/Enter → eklenir; eklenenler ✓ ile işaretli kalır.
const PICK = {}; // seçici başına arama metni ve kaydırma konumu (sayfa yeniden çizilince korunur)
function infSearchBox(key, placeholder) {
  return `<div class="infpick" data-pick="${esc(key)}"><div class="row" style="margin:0 0 6px;gap:8px;align-items:center"><input type="search" class="grow" placeholder="${esc(placeholder || 'Ad ya da @kullanıcı adı yaz')}" autocomplete="off" aria-label="Influencer ara"><span class="muted" data-cnt></span></div><div class="spres inline" role="listbox" aria-label="Influencer listesi"></div></div>`;
}
function bindInfSearch(key, infs, taken, onPick) {
  const box = document.querySelector(`.infpick[data-pick="${key}"]`); if (!box) return;
  const inp = box.querySelector('input'), res = box.querySelector('.spres'), cnt = box.querySelector('[data-cnt]');
  const st = (PICK[key] ||= { q: '', scroll: 0 }); inp.value = st.q;
  const sorted = [...infs].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const draw = (keepScroll) => {
    const qq = infQ(inp.value), q = qq ? 1 : 0; const tk = taken();
    const hits = qq ? sorted.filter((i) => infHit(i, qq)) : sorted;
    const shown = hits.slice(0, 300);
    cnt.textContent = `${q ? `${hits.length} eşleşme` : `${infs.length} influencer`} · ${tk.size} eklendi`;
    res.innerHTML = shown.length ? shown.map((i) => { const f = Math.max(0, ...(i.accounts || []).map((a) => a.followers || 0)); const on = tk.has(i.id);
      return `<button type="button" class="spi${on ? ' on' : ''}" role="option" aria-selected="${on}" data-i="${i.id}" ${on ? 'disabled' : ''}>${avatar(i)}<span class="grow"><b>${esc(i.name)}</b> ${i.accounts?.[0]?.handle ? `<span class="muted">@${esc(i.accounts[0].handle)}</span>` : ''}<span class="muted">${[i.city, f ? numf(f) + ' takipçi' : ''].filter(Boolean).map((x) => ' · ' + esc(x)).join('')}</span> ${blPill(i)}</span><span class="spadd">${on ? '✓ Eklendi' : '+ Ekle'}</span></button>`; }).join('')
      + (hits.length > shown.length ? `<div class="muted" style="padding:6px 10px">İlk ${shown.length} gösteriliyor; daraltmak için aramaya yaz.</div>` : '')
      : '<div class="muted" style="padding:8px 10px">Bulunamadı</div>';
    res.scrollTop = keepScroll ? st.scroll : 0;
    res.querySelectorAll('[data-i]:not([disabled])').forEach((b) => b.onclick = () => { st.scroll = res.scrollTop; onPick(+b.dataset.i); });
  };
  inp.oninput = () => { st.q = inp.value; st.scroll = 0; draw(); };
  res.onscroll = () => { st.scroll = res.scrollTop; };
  inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); const b = res.querySelector('[data-i]:not([disabled])'); if (b) b.click(); } else if (e.key === 'Escape') { inp.value = ''; st.q = ''; draw(); } };
  draw(true);
}
A.propAddInf = (id) => {
  if (!id) return toast('Önce bir influencer seçin');
  if (PROP_STATE.items.some((x) => Number(x.influencer_id) === +id)) return toast('Bu influencer zaten listede');
  const inf = PROP_STATE.infsL.find((x) => x.id === id);
  const prR = inf?.prices?.find((p) => p.item_type === 'reels');
  PROP_STATE.items.push({ influencer_id: id, reels: 1, story: 0, tiktok: 0, youtube: 0, sell_price: prR?.sell_price || 0, buy_price: prR?.buy_price || 0 });
  renderProposalEditor();
};
A.propDrafts = async (id, btn) => { btn.disabled = true; try { const r = await api(`/proposals/${id}/drafts`, { body: {} }); approvedToast({ ...r, campaign_created: false }); route(); } finally { if (btn.isConnected) btn.disabled = false; } };
A.propFit = () => {
  const S = PROP_STATE; const tb = +S.target_budget || 0; if (!tb) return toast('Önce toplu satış bütçesini yaz'); if (!S.items.length) return toast('Önce influencer ekle');
  const rows = S.items.map((x) => ({ x, qty: 1, unit_price: +x.sell_price || 0, unit_cost: +x.buy_price || 0 }));
  if (rows.every((r) => !r.unit_price && !r.unit_cost)) rows.forEach((r) => { r.unit_cost = ['reels', 'story', 'post', 'tiktok', 'youtube', 'collab', 'etkinlik'].reduce((a, k) => a + (+r.x[k] || 0), 0) || 1; }); // adede orantılı
  fitRows(rows, S.service_fee_included ? tb : tb / (1 + (+S.service_fee_pct || 0) / 100));
  rows.forEach((r) => { r.x.sell_price = r.unit_price; });
  const y = window.scrollY; renderProposalEditor(); window.scrollTo(0, y); toast('Toplu bütçe influencerlara dağıtıldı — kaydetmeyi unutma');
};
A.propSetItem = (idx, key, val) => { PROP_STATE.items[idx][key] = Number(val) || 0; renderProposalEditor(); };
A.propDelItem = (idx) => { PROP_STATE.items.splice(idx, 1); renderProposalEditor(); };
A.propLivePreview = async () => {
  const S = PROP_STATE;
  const r = await api('/proposals/preview', { body: { ...S, brandsL: undefined, infsL: undefined } });
  const w = r.summary.warnings || [];
  $('#propWarn').innerHTML = w.length
    ? `<div class="warn"><b>Eksik profil verileri tespit edildi (eski profilden değer taşınmaz — eksik alanlar boş/uyarılı görünür):</b><ul>${w.map((x) => `<li><a href="#/influencer/${x.influencer_id}" target="_blank" rel="noopener"><b>${esc(x.name)}</b></a>: ${esc(x.missing.join(', '))}</li>`).join('')}</ul></div>`
    : '<div class="card" style="background:#dff5e3;margin:8px 0">Tüm seçili influencer profillerinin fotoğraf, metrik ve yaş/cinsiyet grafikleri eksiksiz.</div>';
  $('#propPreview').innerHTML = `<h2>16:9 Sunum Önizlemesi (${r.summary.profiles.length + 6} sayfa · ${r.summary.profiles.length} profil sayfası)</h2><iframe id="propFrame" sandbox title="Sunum önizlemesi" style="width:100%;height:680px;border:1px solid var(--b);border-radius:12px;background:#1e1820"></iframe>`;
  $('#propFrame').srcdoc = r.html;
};
A.propSave = async () => {
  const S = PROP_STATE;
  const r = await api('/proposals', { body: { ...S, brandsL: undefined, infsL: undefined } });
  toast(`Teklif sunumu v${r.version} olarak kaydedildi`);
  location.hash = '#/proposal/' + r.id;
};

// ---------- Kısa listeler ----------
async function shortlists() {
  const rows = await api('/shortlists');
  shell('shortlists', `<h1>Kısa listeler</h1><p class="muted">Influencer havuzunda filtreleyip seçerek yeni liste oluşturun.</p>
  <div class="card" style="margin-bottom:12px"><h3>Bütçeye göre öneri</h3><form class="row" id="recf"><input name="budget" type="number" placeholder="Bütçe (TL, KDV ve hizmet bedeli hariç)" style="width:250px" required><select name="item_type">${['reels', 'story', 'tiktok', 'youtube'].map((k) => `<option value="${k}">${ITEMS[k]}</option>`).join('')}</select><input name="city" placeholder="Şehir"><input name="category" placeholder="Kategori (yemek, kahve…)"><input name="n" type="number" value="5" min="1" max="20" style="width:60px"><button class="btn p">Öner</button></form><div id="recr"></div></div>
  <table><tr><th>Liste</th><th>Marka</th><th class="n">Üretici</th></tr>${rows.map((s) => `<tr><td><a href="#/shortlist/${s.id}">${esc(s.name)}</a></td><td>${esc(s.brand)}</td><td class="n">${s.n}</td></tr>`).join('')}</table>`);
}
A.recSel = (ids) => { ids.forEach((i) => sel.add(i)); saveSel(); toast(`${ids.length} isim seçime eklendi — Influencer havuzundan kısa liste oluşturabilirsin`); };
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'recf') return; e.preventDefault();
  const q = new URLSearchParams(Object.entries(formData(e.target)).filter(([, v]) => v !== '')).toString(); const r = await api('/recommend?' + q);
  $('#recr').innerHTML = r.picked.length ? `<table><tr><th>Üretici</th><th>Şehir</th><th class="n">Takipçi</th><th class="n">Fiyat</th><th class="n">Beklenen etkileşim</th><th class="n">1.000 TL başına</th><th>Karne</th><th>Dayanak</th></tr>${r.picked.map((x) => `<tr><td><a href="#/influencer/${x.id}">${esc(x.name)}</a></td><td>${esc(x.city)}</td><td class="n">${numf(x.followers)}</td><td class="n">${money(x.price, x.currency)}</td><td class="n">${numf(x.expected_engagement)}</td><td class="n">${numf(x.engagement_per_1000)}</td><td>${x.score ?? '—'}</td><td class="muted"><span class="pill ${x.confidence === 'yüksek' ? 'g' : x.confidence === 'orta' ? '' : 'w'}">${esc(x.confidence)} güven</span> ${esc(x.basis)}</td></tr>`).join('')}</table>
    <div class="row"><b>Toplam ${money(r.total)}</b>${r.remaining != null ? `<span class="muted">Kalan ${money(r.remaining)}</span>` : ''}<span class="grow"></span><button class="btn p" onclick='A.recSel(${jsAttr(r.picked.map((x) => x.id))})'>Seçime ekle</button><a class="btn" href="#/influencers">Influencer havuzu</a></div><p class="muted">${esc(r.note)} ${r.considered} aday değerlendirildi.</p>` : `<div class="muted">Bu kriterlere uyan, fiyatı ve metriği girilmiş influencer bulunamadı (${r.considered} aday).</div>`;
});
async function shortlist(id) {
  const [s, slInteg, slDesigns] = await Promise.all([api('/shortlists/' + id), api('/integrations'), api(`/shortlists/${id}/canva/designs`)]);
  shell('shortlists', `<div class="row"><h1 class="grow">${esc(s.name)}</h1><button class="btn" id="slcopy" onclick="A.copyCanva('shortlist',${s.id},this)">Sunum metnini kopyala</button></div><p>Marka: <a href="#/brand/${s.brand.id}">${esc(s.brand.name)}</a></p>${canvaDesignsBlock('shortlist', s.id, slDesigns, slInteg.canva)}<div id="canvacopy"></div>
  <table><tr><th>Üretici</th><th class="n">Takipçi</th><th>Şehir</th><th></th></tr>${s.items.map((i) => `<tr><td>${avatar(i)}<a href="#/influencer/${i.id}">${esc(i.name)}</a>${i.accounts[0] ? ` <a class="iglink" href="${esc(safeUrl(profileUrl(i.accounts[0])))}" target="_blank" rel="noopener" aria-label="Profili aç">↗</a>` : ''} ${blPill(i)}</td><td class="n">${i.accounts.map((a) => `<div>${a.platform !== 'instagram' ? `<span class="muted">${esc(a.platform)}</span> ` : ''}${a.followers != null ? numf(a.followers) : '—'}</div>`).join('')}</td><td>${esc(i.city)}</td><td>${can('shortlist.w') ? `<button class="btn s" onclick="A.rmItem(${s.id},${i.id})">Çıkar</button>` : ''}</td></tr>`).join('')}</table>
  <h2>Teklif hazırla</h2>${can('quote.w') ? `<form class="row card" id="qf"><input name="package_name" value="Paket A" size="10"><span>İçerik kalemleri:</span>${Object.entries(ITEMS).map(([k, v]) => `<label><input type="checkbox" name="it_${k}" ${k === 'reels' ? 'checked' : ''}> ${v}</label>`).join(' ')}<button class="btn p">Teklif oluştur</button></form>` : '<div class="muted">Teklif yetkiniz yok</div>'}
  ${s.quotes.filter((q) => q.status !== 'revize edildi').map((q) => `<div><a href="#/quote/${q.id}">${esc(q.package_name)}</a> ${qStatusPill(q.status)}</div>`).join('')}`);
  $('#qf') && ($('#qf').onsubmit = async (e) => { e.preventDefault(); const f = formData(e.target); const types = Object.keys(f).filter((k) => k.startsWith('it_')).map((k) => k.slice(3)); const r = await api('/quotes', { body: { shortlist_id: +id, package_name: f.package_name, item_types: types } }); location.hash = '#/quote/' + r.id; });
}
A.rmItem = async (s, i) => { await api(`/shortlists/${s}/items/${i}`, { method: 'DELETE' }); route(); };

// ---------- Teklifler ----------
async function quotes(_id, _sub, qs = {}) {
  const [rows, props] = await Promise.all([api('/quotes'), api('/proposals')]);
  const tur = qs.tur || ''; const bid = qs.marka || '';
  // Listede markaya yönelik her teklif tek satır: aynı fırsat + paketin yalnızca son sürümü; tekliften üretilen PDF sunumlar ayrı satır olmaz
  // (teklif sayfasının sağ üstündeki “PDF teklif”ten açılır). Bağımsız PDF sunumlarda da grubun yalnızca son sürümü.
  const qKey = (q) => `${q.opportunity_id ?? 'q' + q.id}|${q.package_name || ''}`; const qGroups = new Map();
  for (const q of rows) { const k = qKey(q); const g = qGroups.get(k); if (!g) qGroups.set(k, { ...q, nver: 1, pdf: null }); else { g.nver++; if (q.version > g.version) qGroups.set(k, { ...q, nver: g.nver, pdf: g.pdf }); } }
  const latestQuotes = [...qGroups.values()];
  for (const p of props) { if (!p.quote_id) continue; const q = rows.find((x) => x.id === p.quote_id); const g = q && qGroups.get(qKey(q)); if (g && g.id === q.id && (!g.pdf || p.id > g.pdf.id)) g.pdf = { id: p.id, version: p.version }; }
  const pGroups = new Map(); for (const p of props) { if (p.quote_id && rows.some((x) => x.id === p.quote_id)) continue; const k = p.group_id || 'p' + p.id; const g = pGroups.get(k); if (!g || p.version > g.version) pGroups.set(k, { ...p, nver: (g?.nver || 0) + 1 }); else g.nver++; }
  const latestProps = [...pGroups.values()];
  const brandsSeen = new Map([...rows.map((q) => [q.brand_id, q.brand]), ...props.filter((p) => p.brand_id).map((p) => [p.brand_id, p.brand_name])]);
  const items = [
    ...latestQuotes.map((q) => ({ kind: 'teklif', id: q.id, brand_id: q.brand_id, brand: q.brand, name: q.package_name, version: q.version, nver: q.nver, status: q.status, approved_at: q.approved_at, net: q.net, target: q.target_budget, currency: q.currency, at: q.created_at, href: '#/quote/' + q.id, extra: (can('inf.w') ? `<button class="btn s" onclick="event.stopPropagation();A.qMeta(${q.id},this)" title="Teklifteki influencerların verisini Meta’dan güncelle">↻ Meta</button> ` : '') + (can('quote.w') ? `<button class="btn s p" onclick="event.stopPropagation();A.qwShare(${q.id})" title="Markanın tarayıcıda açacağı teklif linki">Teklif linki</button> ` : '') + (q.pdf ? `<a class="btn s" target="_blank" rel="noopener" href="/api/proposals/${q.pdf.id}/preview" title="Bu teklifin Infy PDF sunumu (son sürüm)" onclick="event.stopPropagation()">PDF teklif</a>` : ''), influencers: q.influencers })),
    ...latestProps.map((p) => ({ kind: 'sunum', id: p.id, brand_id: p.brand_id, brand: p.brand_name, name: p.title, version: p.version, status: p.quote_id && p.quote_status ? p.quote_status : p.status === 'onaylandi' ? 'onaylandı' : p.status === 'reddedildi' ? 'reddedildi' : 'bekliyor', pquote: p.quote_status ? p.quote_id : null, net: p.net_total, target: p.target_budget, currency: p.currency, at: p.created_at, href: '#/proposal/' + p.id, extra: `<a class="btn s" target="_blank" rel="noopener" href="/api/proposals/${p.id}/preview">Önizle</a> <a class="btn s" href="/api/proposals/${p.id}/pdf">PDF</a>${p.quote_id ? ` <a class="pill" href="#/quote/${p.quote_id}">teklif</a>` : ''}`, influencers: p.unique_influencers })),
  ].filter((x) => (!tur || (tur === 'sunum' ? x.kind === 'sunum' : x.kind === 'teklif')) && (!bid || +x.brand_id === +bid)).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  const go = (t, b) => { const q = [t ? 'tur=' + t : '', b ? 'marka=' + b : ''].filter(Boolean).join('&'); return '#/quotes' + (q ? '?' + q : ''); };
  const link = (t, label) => `<a href="${go(t, bid)}" class="${tur === t ? 'on' : ''}">${label}</a>`;
  shell('quotes', `<div class="row"><h1 class="grow" style="margin:0">Teklifler</h1>${can('quote.w') ? '<button class="btn p" onclick="A.qcOpen()">Yeni teklif oluştur</button><a class="btn" href="#/proposal/new">PDF sunum teklifi oluştur</a>' : ''}</div>
  <p class="muted" style="max-width:80ch">Markaya yönelik her teklif tek satır. Satıra tıklayınca teklif açılır; o teklifin Infy PDF sunumu teklif sayfasının sağ üstündeki “PDF teklif”te. “PDF sunumlar” sekmesinde yalnızca teklife bağlı olmayan sunumlar var.</p>
  <div id="qcomp" class="card" style="display:none;margin:14px 0"></div>
  <div class="row" style="align-items:flex-end"><div class="tabs" style="margin:0;flex:1">${link('', 'Tümü')}${link('teklif', 'Teklifler')}${link('sunum', 'PDF sunumlar')}</div>
    <select onchange="location.hash=this.dataset.base+(this.value?(this.dataset.base.includes('?')?'&':'?')+'marka='+this.value:'')" data-base="${go(tur, '')}" aria-label="Marka filtresi"><option value="">Tüm markalar</option>${[...brandsSeen].map(([id, n]) => `<option value="${id}" ${+bid === +id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
  ${can('quote.w') ? bsBar('quotes', 'teklif/sunum') : ''}
  ${items.length ? `<div class="scroll"><table><tr>${can('quote.w') ? `<th>${bsAllBox('quotes', items.map((x) => (x.kind === 'teklif' ? 'quote:' : 'proposal:') + x.id))}</th>` : ''}<th>Tür</th><th>Marka</th><th>Paket / başlık</th><th class="n">Üretici</th><th class="n">KDV hariç</th><th>Durum</th><th>Tarih</th><th></th></tr>
  ${items.map((x) => `<tr class="qrow" data-href="${x.href}" onclick="A.qRowOpen(event,this)">${can('quote.w') ? `<td>${bsBox('quotes', (x.kind === 'teklif' ? 'quote:' : 'proposal:') + x.id, x.name)}</td>` : ''}<td><span class="kind ${x.kind}">${x.kind === 'teklif' ? 'Teklif' : 'PDF sunum'}</span></td><td>${esc(x.brand || '—')}</td><td><a href="${x.href}">${esc(x.name)}</a></td><td class="n">${x.influencers ?? '—'}</td><td class="n">${money(x.net, x.currency)}${x.target ? `<div class="muted" title="Toplu satış bütçesi (KDV hariç)">bütçe ${money(x.target, x.currency)}</div>` : ''}</td><td>${x.kind === 'teklif' ? qStatusSel(x.id, x.status, x.approved_at ? 'onay ' + new Date(x.approved_at).toLocaleDateString('tr-TR') : x.status === 'gönderildi' ? 'gönderildi' : '') : x.pquote ? qStatusSel(x.pquote, x.status, `<a href="#/quote/${x.pquote}">teklifin durumu</a>`) : pStatusSel(x.id, x.status)}</td><td>${x.at ? new Date(x.at).toLocaleDateString('tr-TR') : ''}</td><td style="white-space:nowrap">${x.extra}</td></tr>`).join('')}</table></div>` : '<p class="muted">Bu filtrede teklif yok.</p>'}`);
  if (qs.yeni && can('quote.w')) A.qcOpen();
  ioAppend('quotes', { label: 'Tüm teklifler: satırlar (influencer · içerik · adet · fiyat) ve özet', upload: can('quote.w'), note: 'Her satır bir influencer içeriği: Marka, Paket, Kullanıcı adı, İçerik, Adet, Birim satış. Aynı marka + paket satırları tek teklif olur ve “Bekliyor” durumunda açılır.' });
}
// Satıra tıklayınca teklif (ya da bağımsız sunum) açılır; onay kutusu, durum seçimi ve bağlantılar kendi işini yapar
A.qRowOpen = (e, tr) => { if (e.target.closest('a,button,input,select,label,textarea')) return; location.hash = tr.dataset.href; };
// Teklif durumu: Bekliyor (taslak / gönderildi / fiyat teyidi) · Onaylandı · Reddedildi
const qst = (s) => s === 'onaylandı' ? 'onaylandi' : s === 'reddedildi' ? 'reddedildi' : s === 'revize edildi' ? 'revize' : 'bekliyor';
const QST_TR = { bekliyor: 'Bekliyor', onaylandi: 'Onaylandı', reddedildi: 'Reddedildi', revize: 'Revize edildi' };
const qStatusPill = (s) => `<span class="qst ${qst(s)}">${QST_TR[qst(s)]}</span>`;
function qStatusSel(id, s, sub = '') {
  const k = qst(s); const W = (can('quote.w') || can('quote.approve')) && k !== 'revize';
  if (!W) return qStatusPill(s) + (sub ? `<div class="muted">${sub}</div>` : '');
  return `<select class="qst ${k}" aria-label="Teklif durumu" data-old="${k}" onchange="A.qStatus(${id},this)">${Object.entries(QST_TR).filter(([v]) => v !== 'revize' && (v !== 'onaylandi' || can('quote.approve') || k === 'onaylandi')).map(([v, l]) => `<option value="${v}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}</select>${sub ? `<div class="muted">${sub}</div>` : ''}`;
}
A.qStatus = async (id, sel) => {
  const v = sel.value, old = sel.dataset.old;
  if (v === 'onaylandi' && !confirm('Teklif onaylansın mı?\n\nKampanya açılır, teklifteki influencer maliyetleri Finans › Influencer ödemelerine “bekliyor” olarak düşer; teklifteki influencerlarla taslak çekim planı (tarihler boş) ve taslak rapor (veriler boş) oluşur.\n\nBu paketin önceki bir sürümü onaylıysa bu sürüm onun yerine geçer: kampanya, ödemeler, çekim planı, rapor ve teklif linkleri güncellenir.')) { sel.value = old; return; }
  if (old === 'onaylandi' && !confirm('Onay geri alınsın mı? (Kampanya açıldıysa önce kampanyanın silinmesi gerekir.)')) { sel.value = old; return; }
  sel.disabled = true;
  try {
    const r = await api(`/quotes/${id}/status`, { body: { status: v === 'onaylandi' ? 'onaylandı' : v } });
    if (v === 'onaylandi') approvedToast(r); else toast(QST_TR[v]);
    route();
  } catch (e) { sel.value = old; sel.disabled = false; throw e; }
};
// Bağımsız PDF sunumun durumu (tekliften üretilen sunum teklifin durumunu gösterir)
function pStatusSel(id, s) {
  const k = qst(s); if (!can('quote.w')) return qStatusPill(s);
  return `<select class="qst ${k}" aria-label="Sunum durumu" data-old="${k}" onchange="A.pStatus(${id},this)">${Object.entries(QST_TR).map(([v, l]) => `<option value="${v}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
}
A.pStatus = async (id, sel) => {
  const v = sel.value, old = sel.dataset.old; sel.disabled = true;
  if (v === 'onaylandi' && !confirm('Sunum onaylansın mı?\n\nSunumdaki influencerlarla taslak çekim planı (tarihler boş) ve taslak rapor (veriler boş) oluşur. Bağımsız sunum kampanya açmaz.')) { sel.value = old; sel.disabled = false; return; }
  try { const r = await api(`/proposals/${id}/status`, { body: { status: v } }); if (v === 'onaylandi') approvedToast(r); else toast(QST_TR[v]); route(); } catch (e) { sel.value = old; sel.disabled = false; throw e; }
};
const Q_SORT = { '': 'Eklenme sırası', alpha: 'Alfabetik (A–Z)', alpha_desc: 'Alfabetik (Z–A)', followers: 'Takipçi: çoktan aza', followers_asc: 'Takipçi: azdan çoka', sales: 'Satış bütçesi: çoktan aza', sales_asc: 'Satış bütçesi: azdan çoka', views: 'Ort. izlenme: çoktan aza', views_asc: 'Ort. izlenme: azdan çoka', er: 'Etkileşim oranı: yüksekten düşüğe', er_asc: 'Etkileşim oranı: düşükten yükseğe' };
A.qSort = async (id, sel) => {
  if (window.QE_DIRTY && !confirm('Tabloda kaydedilmemiş değişiklik var; sıralama sayfayı yeniler ve bu değişiklikler kaybolur. Devam edilsin mi?')) { sel.value = sel.dataset.old ?? ''; return; }
  sel.disabled = true;
  try { const r = await api(`/quotes/${id}/sort`, { method: 'PUT', body: { mode: sel.value } }); window.QE_DIRTY = false; toast(r.mode ? `Influencerlar sıralandı: ${Q_SORT[r.mode]}` : 'Eklenme sırası'); route(); }
  finally { if (sel.isConnected) sel.disabled = false; }
};
const QL_MODES = { satir_toplam: 'Influencer başına fiyat + toplam', satir: 'Yalnızca influencer başına fiyat', toplam: 'Yalnızca toplam bütçe' };
async function quote(id) {
  const [q, qInteg, qDesigns, qShares, qWebShares] = await Promise.all([api('/quotes/' + id), api('/integrations'), api(`/quotes/${id}/canva/designs`), api(`/shares?kind=quote_list&ref_id=${id}`).catch(() => []), api(`/shares?kind=quote_web&ref_id=${id}`).catch(() => [])]); if (q.status === 'revize edildi' && q.revised_to) { location.replace('#/quote/' + q.revised_to); return; } // tek teklif: eski sürüm adresi güncel teklife gider
  const canRev = q.status === 'onaylandı' && can('quote.w') && can('quote.approve') && !q.versions.some((v) => v.version > q.version); const rev = canRev; const ed = (['taslak', 'Fiyat teyidi bekliyor'].includes(q.status) && can('quote.w')) || rev; const sc = can('inf.cost'); const T = q.totals; const c = q.currency;
  const dis = ed ? '' : 'disabled';
  shell('quotes', `<div class="row"><h1 class="grow">Teklif — <a href="#/brand/${q.brand.id}">${esc(q.brand.name)}</a> · ${esc(q.package_name)} ${qStatusSel(q.id, q.status)}</h1>
  ${q.proposals?.length ? `<a class="btn" href="/api/proposals/${q.proposals[0].id}/preview" target="_blank" rel="noopener" title="Bu teklifin Infy PDF sunumu (v${q.proposals[0].version}) yeni sekmede">PDF teklif ↗</a>` : can('quote.w') ? `<button class="btn" onclick="A.quoteToProposal(${q.id},this)" title="Bu tekliften Infy PDF sunumu oluşturur">PDF teklif oluştur</button>` : ''}${can('quote.w') ? `<button class="btn" onclick="A.openQuoteCheck(${q.id})">Teklifi kontrol et</button>${can('inf.w') ? `<button class="btn" onclick="A.qMeta(${q.id},this)" title="Bu teklifteki influencerların takipçi, izlenme, etkileşim ve yaş/cinsiyet verisini Meta’dan şimdi günceller; gönderilmiş teklif linkleri de güncel veriyi gösterir">↻ Meta’dan güncelle</button>` : ''}<button class="btn p" onclick="A.qwShare(${q.id})" title="Markanın tarayıcıda açacağı teklif sayfası: influencer istatistikleri, yaş/cinsiyet, fiyatlar ve koşullar">Teklif linki gönder</button><button class="btn" onclick="A.qlShare(${q.id})">PDF olarak gönder</button>` : ''}<button class="btn p" onclick="A.qlDown(${q.id})">İndir</button></div>
  <div id="qcheck"></div>
  <form class="card" id="qlf" style="margin:12px 0"><div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">Teklif sunum listesi</h3><a class="btn s" href="/api/quotes/${q.id}/list/preview" target="_blank" rel="noopener" id="qlPrev">Önizle</a><a class="btn s" target="_blank" rel="noopener" href="/api/quotes/${q.id}/export">Sade müşteri çıktısı</a></div>
    <p class="muted" style="margin:6px 0">Markaya gidecek 16:9 liste: Infy ve marka logosu, kampanya, konum, influencerlar (fotoğraf, hesap, takipçi, içerikler) ve seçtiğin fiyat görünümü. Alış fiyatı ve iç not hiçbir görünümde yer almaz. “PDF olarak gönder” markanın yalnızca bu teklifi göreceği özel bağlantı oluşturur; “İndir” PDF’i indirir.</p>
    <div class="form" style="padding:0;border:0;box-shadow:none">
      <label>Kampanya adı<input name="pres_campaign" value="${esc(q.pres_campaign || '')}" placeholder="${esc(q.package_name || '')}" ${can('quote.w') ? '' : 'disabled'}></label>
      <label>Konum<input name="pres_location" value="${esc(q.pres_location || '')}" placeholder="ör. Kadıköy şubesi" ${can('quote.w') ? '' : 'disabled'}></label>
      <label>Harita bağlantısı<input name="pres_maps_url" value="${esc(q.pres_maps_url || '')}" placeholder="https://maps.app.goo.gl/…" ${can('quote.w') ? '' : 'disabled'}></label>
      <label>Fiyat görünümü<select name="pres_price_mode" id="qlMode">${Object.entries(QL_MODES).map(([k, v]) => `<option value="${k}" ${(q.pres_price_mode || 'satir_toplam') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    </div><div class="cvst" data-kind="quote_list" data-ref="${q.id}"></div>${can('quote.w') ? `<div class="row"><button class="btn s">Kaydet</button><button type="button" class="btn s" onclick="A.qlCanva(${q.id},this)">Canva'da aç</button></div>` : ''}</form>
  ${shareList(qWebShares.map((x) => ({ ...x, kind: 'Teklif linki', opts: { ...x.opts, mode: x.opts?.mode === 'toplam' ? 'toplam' : 'satir' } })), can('quote.w'))}
  ${shareList(qShares.map((x) => ({ ...x, kind: 'Teklif sunum listesi' })), can('quote.w'))}
  <div class="card" style="margin:12px 0"><div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">Infy PDF sunum teklifi</h3>${can('quote.w') ? `<button class="btn p" onclick="A.quoteToProposal(${q.id},this)">${q.proposals?.length ? 'Güncel fiyatlarla yeni PDF sürümü' : 'PDF sunum oluştur'}</button>` : ''}</div>
    <p class="muted" style="margin:6px 0">16:9 Infy şablonu: kapak, her üretici için profil sayfası, yaş/cinsiyet grafikleri, fiyat özeti. Fiyatlar bu teklif sürümündeki satış fiyatlarıdır.</p>
    ${q.proposals?.length ? `<div class="row">${q.proposals.map((p) => `<a class="pill" href="#/proposal/${p.id}">v${p.version} · ${new Date(p.created_at).toLocaleDateString('tr-TR')}</a>`).join('')}<a class="btn s" target="_blank" rel="noopener" href="/api/proposals/${q.proposals[0].id}/preview">Son sürümü önizle</a><a class="btn s p" href="/api/proposals/${q.proposals[0].id}/pdf">PDF indir</a></div>` : ''}</div>
  ${canvaDesignsBlock('quote', q.id, qDesigns, qInteg.canva)}
  ${[...new Set(q.packages.map((p) => p.package_name))].length > 1 ? `<div class="row muted">Paketler: ${[...new Set(q.packages.map((p) => p.package_name))].map(esc).join(', ')}</div>` : ''}
  <form id="qe"><div class="form card"><label>Para birimi<select name="currency" ${dis}>${['TRY', 'EUR', 'USD'].map((x) => `<option ${x === c ? 'selected' : ''}>${x}</option>`)}</select></label>
  <label>Ajans hizmet bedeli %<input name="service_fee_pct" type="number" step="0.01" value="${q.service_fee_pct}" ${dis}></label><label>İndirim (tutar)<input name="discount" type="number" value="${q.discount}" ${dis}></label><label>KDV %<input name="vat_pct" type="number" value="${q.vat_pct}" ${dis}></label>
  <label>Vade<input name="payment_term" value="${esc(q.payment_term)}" ${dis}></label><label>Teklif geçerliliği<input type="date" name="valid_until" value="${esc(q.valid_until)}" ${dis}></label><label>Reklam kullanım süresi (ay)<input name="ad_usage_months" type="number" value="${q.ad_usage_months ?? ''}" ${dis}></label></div>
  <div class="qcbud" style="margin:10px 0"><label for="qTB"><b>Toplu satış bütçesi</b> <span class="muted">(KDV hariç, markanın ödeyeceği toplam)</span></label>
    <div class="row" style="margin:4px 0 0"><input id="qTB" name="target_budget" type="number" min="0" step="1000" value="${q.target_budget ?? ''}" placeholder="ör. 250000" style="max-width:220px" ${dis}>${ed ? `<button type="button" class="btn s" onclick="A.qFit()">Satırlara dağıt</button>` : ''}<span class="muted" id="qTBd">${tbDiffHtml(T.net, +q.target_budget || 0, c)}</span></div>
    ${ed ? '<div class="muted" style="margin-top:4px">“Satırlara dağıt” birim satış fiyatlarını bu toplama göre ayarlar (satış fiyatı yoksa alışa orantılı); sonra “Kaydet ve hesapla”.</div>' : ''}</div>
  <div class="row qsortbar" style="margin:8px 0 4px;align-items:center;gap:8px"><label for="qSort" style="margin:0"><b>Influencer sırası</b></label><select id="qSort" ${can('quote.w') ? '' : 'disabled'} onchange="A.qSort(${q.id},this)" style="width:auto">${Object.entries(Q_SORT).map(([k, v]) => `<option value="${k}" ${(q.inf_sort || '') === k ? 'selected' : ''}>${v}</option>`).join('')}</select><span class="muted">Teklif linki, sunum listesi, PDF sunum ve Canva da bu sırayla oluşur.</span></div>
  ${qMatrixHtml(q, ed, sc, c)}
  <div class="row"><label class="grow">Müşteri notu<textarea name="client_notes" ${dis}>${esc(q.client_notes || '')}</textarea></label><label class="grow">İç not (dışa aktarılmaz)<textarea name="internal_notes" ${dis}>${esc(q.internal_notes || '')}</textarea></label></div>
  ${rev ? `<div class="row"><button class="btn p">Kaydet</button><span class="muted">Onaylı teklif: kaydedince kampanya, influencer ödemeleri, çekim planı, rapor ve markaya gönderilen teklif linki de güncellenir.</span></div>` : ed ? '<button class="btn p">Kaydet ve hesapla</button>' : ''}</form>
  <div class="kpi" style="margin-top:12px"><div>Ara toplam<b>${money(T.subtotal, c)}</b></div><div>Hizmet bedeli<b>${money(T.fee, c)}</b></div><div>İndirim<b>${money(T.discount, c)}</b></div><div>KDV hariç toplam<b>${money(T.net, c)}</b></div><div>KDV<b>${money(T.vat, c)}</b></div><div>Genel toplam<b>${money(T.total, c)}</b></div>${sc ? `<div>Influencer maliyeti (iç)<b>${money(T.cost, c)}</b></div>${T.withholding ? `<div>Stopaj (iç)<b>${money(T.withholding, c)}</b><span class="muted">istisna/gider pusulası</span></div><div class="kcost">Toplam maliyet (iç)<b>${money((+T.cost || 0) + (+T.withholding || 0), c)}</b><span class="muted">influencer maliyeti + stopaj</span></div>` : ''}<div>Ajans marjı (iç)<b>${money(T.margin, c)}</b></div>` : ''}</div>
  <div class="row" style="margin-top:12px">${can('quote.w') ? `<button class="btn" onclick="A.qalt(${q.id})">Alternatif paket</button>` : ''}${q.status === 'taslak' && can('quote.w') ? `<button class="btn" onclick="A.qsend(${q.id})">Gönderildi işaretle</button>` : ''}
  ${q.status !== 'onaylandı' && can('quote.approve') ? `<button class="btn p" onclick="A.qok(${q.id})">Teklifi onayla</button>` : ''}${q.status !== 'onaylandı' && q.status !== 'reddedildi' && can('quote.w') ? `<button class="btn" onclick="A.qrej(${q.id})">Reddedildi</button>` : ''}
  ${q.status === 'onaylandı' ? (q.campaign ? `<a class="btn p" href="#/campaign/${q.campaign.id}">Kampanyaya git</a>` : can('campaign.w') ? `<button class="btn p" onclick="A.qconv(${q.id})">Kampanyaya dönüştür</button>` : '') : ''}
  ${q.shoot_plan ? `<a class="btn" href="#/shoot-plan/${q.shoot_plan.id}">Çekim planı${q.shoot_plan.undated ? ` <span class="pill w">${q.shoot_plan.undated} tarihsiz</span>` : ''}</a>` : ''}${q.report ? `<a class="btn" href="#/report/${q.report.id}">Rapor ${q.report.status === 'gonderildi' ? '' : '<span class="pill w">taslak</span>'}</a>` : ''}
  ${q.approved_at ? `<span class="muted">Onay tarihi: ${new Date(q.approved_at).toLocaleString('tr-TR')}</span>` : ''}</div>`);
  $('#qlf').onsubmit = async (e) => { e.preventDefault(); await qlSave(id); toast('Sunum ayarları kaydedildi'); };
  $('#qlMode').onchange = () => { $('#qlPrev').href = `/api/quotes/${id}/list/preview?mode=${$('#qlMode').value}`; A.cvRefresh(); };
  $('#qlPrev').href = `/api/quotes/${id}/list/preview?mode=${$('#qlMode').value}`;
  qMatrixTotals(c); window.QE_DIRTY = false; $('#qSort').dataset.old = q.inf_sort || ''; if (ed) $('#qe').oninput = (e) => { if (e.target.id === 'qSort') return; window.QE_DIRTY = true; qTbUpdate(c); };
  $('#qe').onsubmit = async (e) => {
    e.preventDefault();
    { const tb = +($('#qTB')?.value || 0), net = qPageNet(); if (ed && tb && Math.abs(net - tb) > 1 && confirm(`Toplu satış bütçesi ${money(tb, c)}, satırların KDV hariç toplamı ${money(net, c)}. Satış fiyatları toplu bütçeye göre dağıtılıp öyle kaydedilsin mi? (İptal: satır fiyatlarıyla kaydedilir)`)) A.qFit(true); }
    const f = formData(e.target);
    for (const k of Object.keys(f)) if (/^(qty|unit_price|unit_cost|row_note)$/.test(k)) delete f[k];
    f.lines = qCollectLines();
    if (rev) return A.qRevSave(q, f);
    await api('/quotes/' + id, { method: 'PUT', body: f }); toast('Teklif kaydedildi'); route();
  };
}
// Teklif satırları matris görünümü: influencer başına tek satır, içerik türleri sütun (her hücre adet × birim satış [+ alış]); kayıtta yine kalem kalem gönderilir
function qMatrixModel(lines) {
  const types = Object.keys(ITEMS).filter((k) => lines.some((l) => l.item_type === k)); if (!types.length) types.push('reels', 'story');
  const rows = [];
  for (const l of lines) { // aynı influencer + tür ikinci kez geçerse ayrı satır açılır (veri kaybolmasın)
    let r = rows.find((x) => x.inf === (l.influencer_id ?? null) && !x.cells[l.item_type]);
    if (!r) { r = { inf: l.influencer_id ?? null, name: l.influencer, photo: l.influencer_photo, handle: l.influencer_handle, pm: l.influencer_pm || '', cells: {}, notes: [] }; rows.push(r); }
    r.cells[l.item_type] = l; if (l.cost_incl_wh) r.wh = true; if (l.client_note && !r.notes.includes(l.client_note)) r.notes.push(l.client_note);
  }
  return { types, rows };
}
// Stopajlı ödeme yönteminde (istisna %15, gider pusulası %10) birim alışın ajansa gerçek maliyeti:
// brüt = net ÷ (1 − oran); maliyet = brüt, stopaj = brüt − net (20.000 → 23.529,41; stopaj 3.529,41)
// incl (“Stopaj dahil”): girilen tutar brüttür → temel maliyet (net) = brüt × (1 − oran), stopaj = brüt − net
const whSplit = (pm, cost, incl) => { const r = PAYM[pm]?.stopaj || 0; const c = +cost || 0; if (!r || !(c > 0)) return { net: c, stopaj: 0, gross: c }; if (incl) { const net = rr2(c * (1 - r)); return { net, stopaj: rr2(c - net), gross: c }; } const b = payCalc(pm, c); return { net: b.net, stopaj: b.stopaj, gross: b.cost }; };
function costNoteHtml(pm, cost, cur = 'TRY', incl = false) {
  const m = PAYM[pm]; const c = +cost || 0;
  if (!m?.stopaj || !(c > 0)) return '';
  if (incl) { const w = whSplit(pm, c, true); return `<div class="qcx" title="${esc(m.label)}: girilen tutar stopaj dahil (brüt)"><b>Temel maliyet ${money(w.net, cur)}</b><span class="muted">+ %${Math.round(m.stopaj * 100)} stopaj ${money(w.stopaj, cur)} = ${money(w.gross, cur)} (stopaj dahil)</span></div>`; }
  const b = payCalc(pm, c);
  return `<div class="qcx" title="${esc(m.label)}: influencer’a net alış ödenir, stopajla birlikte ajansa maliyet brüt tutardır"><b>Birim maliyet ${money(b.cost, cur)}</b><span class="muted">(alış ${money(b.net, cur)} + %${Math.round(m.stopaj * 100)} stopaj ${money(b.stopaj, cur)})</span></div>`;
}
A.qcxUpd = (inp) => { const td = inp.closest('td'); const box = td?.querySelector('.qcxbox'); if (box) box.innerHTML = costNoteHtml(box.dataset.pm, inp.value, box.dataset.cur, td.closest('tr')?.dataset.wh === '1'); qMatrixTotals(); };
// Satırdaki “Stopaj dahil”: o influencerın alış kutularındaki tutarlar stopaj dahil (brüt) sayılır
A.qWh = (cb) => { const tr = cb.closest('tr'); tr.dataset.wh = cb.checked ? '1' : ''; tr.querySelectorAll('[name=unit_cost]').forEach((i) => A.qcxUpd(i)); window.QE_DIRTY = true; qMatrixTotals(); };
function qCellHtml(type, l, ed, sc, c, pm, wh = false) {
  const shownCost = l && l.cost_incl_wh && PAYM[pm]?.stopaj ? rr2(l.unit_cost / (1 - PAYM[pm].stopaj)) : l?.unit_cost; // stopaj dahil girildiyse kutuda brüt görünür
  if (!ed) return `<td class="n qc" data-type="${type}" data-id="${l?.id || ''}">${l ? `<input type="hidden" name="qty" value="${l.qty}"><input type="hidden" name="unit_price" value="${l.unit_price}"><b>${numf(l.qty)}</b> <span class="muted">× ${money(l.unit_price, c)}</span>${sc && l.unit_cost ? `<div class="muted qcost">alış ${money(shownCost, c)}${l.cost_incl_wh ? ' (stopaj dahil)' : ''}</div>${costNoteHtml(pm, shownCost, c, !!l.cost_incl_wh)}` : ''}` : '<span class="muted">—</span>'}</td>`;
  return `<td class="n qc" data-type="${type}" data-id="${l?.id || ''}"><div class="qcin"><input name="qty" type="number" min="0" step="1" value="${l ? l.qty : ''}" placeholder="0" aria-label="${ITEMS[type]} adet" title="Adet"><span class="muted">×</span><input name="unit_price" type="number" min="0" value="${l ? l.unit_price : ''}" placeholder="Birim satış" aria-label="${ITEMS[type]} birim satış" title="Birim satış"></div>${sc ? `<label class="qcostl"><span class="muted">alış</span><input name="unit_cost" type="number" min="0" step="0.01" value="${l ? shownCost : ''}" placeholder="fiyat listesinden" class="qcost" aria-label="${ITEMS[type]} birim alış (iç)" title="Birim alış (iç, markaya gitmez)" oninput="A.qcxUpd(this)"></label><div class="qcxbox" data-pm="${esc(pm || '')}" data-cur="${c}">${costNoteHtml(pm, shownCost, c, wh)}</div>` : ''}</td>`;
}
const qWhBox = (pm, wh, ed, sc) => !sc || !PAYM[pm]?.stopaj ? '' : ed ? `<label class="ck qwh" title="Influencer fiyatı stopaj dahil verdiyse işaretle: yazdığın alıştan stopaj ayrılır, temel maliyet ve stopaj ayrı hesaplanır"><input type="checkbox" onchange="A.qWh(this)" ${wh ? 'checked' : ''}> Stopaj dahil</label>` : wh ? '<div class="muted" style="font-size:12px">Stopaj dahil fiyat</div>' : '';
function qMatrixHtml(q, ed, sc, c) {
  const { types, rows } = qMatrixModel(q.lines);
  const who = (r) => r.inf ? `<div class="row" style="margin:0;gap:8px;flex-wrap:nowrap">${avatar({ name: r.name, photo_url: r.photo })}<span><a href="#/influencer/${r.inf}">${esc(r.name || '—')}</a>${r.handle ? `<div>${hlink({ handle: r.handle, platform: 'instagram' })}</div>` : ''}</span></div>` : '<span class="muted">Üreticisiz kalem</span>';
  const addable = Object.keys(ITEMS).filter((k) => !types.includes(k));
  return `<div class="scroll"><table id="ql" class="qmx" data-cur="${c}"><thead><tr><th>Üretici</th>${types.map((t) => `<th class="n" data-type="${t}">${ITEMS[t]}<div class="muted qsub">adet × birim satış${sc ? ' · alış' : ''}</div></th>`).join('')}<th class="n">Toplam</th><th>Müşteri notu</th>${ed ? '<th></th>' : ''}</tr></thead><tbody>
  ${rows.map((r) => `<tr data-row="1" data-inf="${r.inf ?? ''}" data-pm="${esc(r.pm || '')}" data-wh="${r.wh ? '1' : ''}"><td>${who(r)}${sc && PAYM[r.pm] ? `<div class="muted" style="font-size:12px">${esc(PAYM[r.pm].short)}</div>` : ''}${qWhBox(r.pm, r.wh, ed, sc)}</td>${types.map((t) => qCellHtml(t, r.cells[t], ed, sc, c, r.pm, r.wh)).join('')}<td class="n qrt"></td><td>${ed ? `<input name="row_note" value="${esc(r.notes.join(' · '))}" aria-label="Müşteri notu">` : `<span class="muted">${esc(r.notes.join(' · ')) || '—'}</span>`}</td>${ed ? `<td><button type="button" class="btn s" onclick="A.qRowDel(this)" title="Bu üreticinin tüm kalemlerini kaldır">×</button></td>` : ''}</tr>`).join('')}
  </tbody><tfoot><tr class="sum"><td>Toplam</td>${types.map((t) => `<td class="n qft" data-type="${t}"></td>`).join('')}<td class="n qgt"></td><td></td>${ed ? '<td></td>' : ''}</tr></tfoot></table></div>
  ${ed ? `<div class="row" style="margin:6px 0 0"><button type="button" class="btn s" onclick="A.qAddInf()">+ Influencer ekle</button>${addable.length ? `<span id="qAddTypeW" class="row" style="margin:0;gap:6px"><select id="qAddType" aria-label="Eklenecek içerik türü">${addable.map((k) => `<option value="${k}">${ITEMS[k]}</option>`).join('')}</select><button type="button" class="btn s" onclick="A.qAddType()">+ İçerik türü sütunu</button></span>` : ''}</div>` : ''}`;
}
function qMatrixTotals(cur) {
  const t = $('#ql'); if (!t) return; cur = cur || t.dataset.cur; let grand = 0;
  let cNet = 0, cWh = 0; const sc = can('inf.cost');
  t.querySelectorAll('tbody tr[data-row]').forEach((tr) => {
    let s = 0, n = 0, w = 0; const incl = tr.dataset.wh === '1', pm = tr.dataset.pm;
    tr.querySelectorAll('td.qc').forEach((td) => { const r = qCellRead(td); s += r.qty * r.unit_price; if (sc && r.qty > 0 && r.unit_cost > 0) { const x = whSplit(pm, r.unit_cost, incl); n += r.qty * x.net; w += r.qty * x.stopaj; } });
    grand += s; cNet += n; cWh += w;
    tr.querySelector('.qrt').innerHTML = (s ? money(s, cur) : '—') + (sc && n ? `<div class="muted qrc">maliyet ${money(n, cur)}${w ? ` + stopaj ${money(w, cur)}<br><b>= ${money(n + w, cur)}</b>` : ''}</div>` : '');
  });
  t.querySelectorAll('tfoot td.qft').forEach((ft) => { let n = 0, a = 0; t.querySelectorAll(`tbody td.qc[data-type="${ft.dataset.type}"]`).forEach((td) => { const r = qCellRead(td); n += r.qty; a += r.qty * r.unit_price; }); ft.innerHTML = n ? `<b>${numf(n)}</b> ${ITEMS[ft.dataset.type]}<div class="muted">${money(a, cur)}</div>` : '<span class="muted">—</span>'; });
  t.querySelector('tfoot .qgt').innerHTML = `<b>${money(grand, cur)}</b><div class="muted">ara toplam</div>${sc && cNet ? `<div class="muted qrc">temel maliyet ${money(cNet, cur)}${cWh ? `<br>+ stopaj ${money(cWh, cur)}<br><b>toplam maliyet ${money(cNet + cWh, cur)}</b>` : ''}</div>` : ''}`;
}
function qCollectLines() {
  const out = [];
  document.querySelectorAll('#ql tbody tr[data-row]').forEach((tr) => {
    const note = tr.querySelector('[name=row_note]')?.value || '';
    tr.querySelectorAll('td.qc').forEach((td) => { const r = qCellRead(td); if (r.qty <= 0) return;
      const l = { id: td.dataset.id ? +td.dataset.id : undefined, influencer_id: tr.dataset.inf ? +tr.dataset.inf : null, item_type: td.dataset.type, qty: r.qty, unit_price: r.unit_price, client_note: note };
      const ce = td.querySelector('[name=unit_cost]'); if (ce && ce.value !== '') { l.unit_cost = r.unit_cost; l.cost_incl_wh = tr.dataset.wh === '1' ? 1 : 0; } out.push(l); }); // alış boşsa sunucu eski/fiyat listesindeki alışı kullanır
  });
  return out;
}
A.qRowDel = (b) => { const tr = b.closest('tr'); if (document.querySelectorAll('#ql tbody tr[data-row]').length <= 1) return toast('Teklifte en az bir üretici kalmalı'); tr.remove(); qTbUpdate(); };
// Teklif tablosuna influencer ekle (havuzdan arama + çoklu seçim); satırları boş gelir, adet ve fiyatı sen girersin
A.qAddInf = async () => {
  const tb = $('#ql'); if (!tb) return; const sc = can('inf.cost'); const cur = tb.dataset.cur;
  const inQ = new Set([...tb.querySelectorAll('tbody tr[data-row]')].map((tr) => +tr.dataset.inf).filter(Boolean));
  const pool = (await api('/influencers')).filter((i) => !i.blacklisted).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const sel = new Set();
  const ov = document.createElement('div'); ov.className = 'modal-ov';
  ov.innerHTML = `<div class="card modal pickmodal" role="dialog" aria-modal="true" aria-labelledby="qaiT"><div class="row" style="margin:0"><h2 id="qaiT" class="grow" style="margin:0">Teklife influencer ekle</h2><button type="button" class="btn s" data-x aria-label="Kapat">×</button></div>
    <input type="search" data-q placeholder="Ara: ad, @kullanıcı adı, şehir, kategori" aria-label="Influencer ara" autocomplete="off">
    <div class="spres inline pmlist" role="listbox" aria-multiselectable="true" aria-label="Influencer havuzu"></div>
    <div class="row" style="margin:0;justify-content:flex-end"><span class="muted grow" data-n>Seçim yok</span><button type="button" class="btn" data-x>Vazgeç</button><button type="button" class="btn p" data-ok disabled>Ekle</button></div></div>`;
  document.body.appendChild(ov);
  const $$ = (x) => ov.querySelector(x); const res = $$('.pmlist'), inp = $$('[data-q]');
  const close = () => { ov.remove(); document.removeEventListener('keydown', esc_); }; const esc_ = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc_); ov.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', close)); ov.onclick = (e) => { if (e.target === ov) close(); };
  const draw = () => {
    const qq = infQ(inp.value); const hits = pool.filter((i) => !qq || infHit(i, qq)).slice(0, 200);
    res.innerHTML = hits.length ? hits.map((i) => { const on = inQ.has(i.id), ch = sel.has(i.id); const f = Math.max(0, ...(i.accounts || []).map((a) => a.followers || 0));
      return `<button type="button" class="spi${on || ch ? ' on' : ''}" role="option" aria-selected="${on || ch}" data-i="${i.id}" ${on ? 'disabled' : ''}>${avatar(i)}<span class="grow"><b>${esc(i.name)}</b> ${i.accounts?.[0]?.handle ? `<span class="muted">@${esc(i.accounts[0].handle)}</span>` : ''}${f ? ` <span class="muted">· ${numf(f)}</span>` : ''}</span>${on ? '<span class="muted">Teklifte</span>' : ch ? '✓' : ''}</button>`; }).join('') : '<div class="muted" style="padding:10px">Bulunamadı.</div>';
    res.querySelectorAll('[data-i]:not([disabled])').forEach((b) => b.onclick = () => { const v = +b.dataset.i; sel.has(v) ? sel.delete(v) : sel.add(v); const y = res.scrollTop; draw(); res.scrollTop = y; $$('[data-n]').textContent = sel.size ? `${sel.size} seçildi` : 'Seçim yok'; $$('[data-ok]').disabled = !sel.size; });
  };
  inp.oninput = draw; draw(); inp.focus();
  $$('[data-ok]').onclick = () => {
    const types = [...tb.querySelectorAll('thead th[data-type]')].map((th) => th.dataset.type);
    for (const iid of sel) {
      const i = pool.find((x) => x.id === iid); const h = i.accounts?.find((a) => a.platform === 'instagram')?.handle || i.accounts?.[0]?.handle;
      const x = document.createElement('tbody');
      x.innerHTML = `<tr data-row="1" data-inf="${i.id}" data-pm="${esc(i.payment_method || '')}" data-wh=""><td><div class="row" style="margin:0;gap:8px;flex-wrap:nowrap">${avatar(i)}<span><a href="#/influencer/${i.id}">${esc(i.name)}</a>${h ? `<div>${hlink({ handle: h, platform: 'instagram' })}</div>` : ''}<div class="pill">yeni</div></span></div>${sc && PAYM[i.payment_method] ? `<div class="muted" style="font-size:12px">${esc(PAYM[i.payment_method].short)}</div>` : ''}${qWhBox(i.payment_method, false, true, sc)}</td>${types.map((t) => qCellHtml(t, null, true, sc, cur, i.payment_method)).join('')}<td class="n qrt"></td><td><input name="row_note" value="" aria-label="Müşteri notu"></td><td><button type="button" class="btn s" onclick="A.qRowDel(this)" title="Bu üreticinin tüm kalemlerini kaldır">×</button></td></tr>`;
      tb.querySelector('tbody').appendChild(x.querySelector('tr'));
    }
    close(); qTbUpdate(); toast(`${sel.size} influencer eklendi; adet ve birim satışı girip kaydet`);
  };
};
A.qRevSave = async (q, f) => {
  const net = qPageNet(); const cur = q.currency;
  if (!confirm(`Onaylı teklif güncellensin mi?\n\nKDV hariç toplam: ${money(net, cur)} (önce ${money(q.totals.net, cur)})\n\nKampanya içerikleri, bekleyen influencer ödemeleri, çekim planı, rapor ve markaya gönderilen teklif linki de güncellenir.`)) return;
  const r = await api(`/quotes/${q.id}/revise`, { body: f });
  const parts = ['Teklif güncellendi']; if (r.added?.length) parts.push(`eklenen: ${r.added.join(', ')}`); if (r.removed?.length) parts.push(`çıkarılan: ${r.removed.join(', ')}`);
  if (r.deliverables) parts.push(`içerik +${r.deliverables.added}/−${r.deliverables.removed}`); if (r.payables) parts.push(`ödeme: ${r.payables.created} yeni, ${r.payables.updated} güncellendi, ${r.payables.cancelled} iptal`);
  toast(parts.join(' · '), 12000);
  if (r.warnings?.length) setTimeout(() => alert('Dikkat:\n\n• ' + r.warnings.join('\n• ')), 300);
  location.hash = '#/quote/' + r.id;
};
A.qAddType = () => {
  const sel = $('#qAddType'); const t = sel?.value; if (!t) return; const sc = can('inf.cost'); const tb = $('#ql');
  const th = document.createElement('th'); th.className = 'n'; th.dataset.type = t; th.innerHTML = `${ITEMS[t]}<div class="muted qsub">adet × birim satış${sc ? ' · alış' : ''}</div>`;
  const last = [...tb.querySelectorAll('thead th[data-type]')].pop(); last.after(th);
  tb.querySelectorAll('tbody tr[data-row]').forEach((tr) => { const x = document.createElement('tbody'); x.innerHTML = `<tr>${qCellHtml(t, null, true, sc, tb.dataset.cur, tr.dataset.pm)}</tr>`; [...tr.querySelectorAll('td.qc')].pop().after(x.querySelector('td')); });
  const ft = document.createElement('td'); ft.className = 'n qft'; ft.dataset.type = t; [...tb.querySelectorAll('tfoot td.qft')].pop().after(ft);
  sel.querySelector(`option[value="${t}"]`).remove(); if (!sel.options.length) $('#qAddTypeW')?.remove(); qTbUpdate();
};
// Teklif sayfasında toplu satış bütçesi: satırları formdan okur, KDV hariç toplamı canlı hesaplar, “Satırlara dağıt” birim fiyatları ayarlar (kayıt “Kaydet ve hesapla” ile)
const qCellRead = (td) => ({ el: td, qty: +(td.querySelector('[name=qty]')?.value || 0), unit_price: +(td.querySelector('[name=unit_price]')?.value || 0), unit_cost: +(td.querySelector('[name=unit_cost]')?.value || 0) });
const qPageRows = () => [...document.querySelectorAll('#ql td.qc')].map(qCellRead).filter((r) => r.qty > 0);
function qPageNet() { const f = $('#qe'); const sub = qPageRows().reduce((a, r) => a + r.qty * r.unit_price, 0); return sub * (1 + (+f.service_fee_pct.value || 0) / 100) - (+f.discount.value || 0); }
function qTbUpdate(cur) { const d = $('#qTBd'); if (d) d.innerHTML = tbDiffHtml(qPageNet(), +($('#qTB')?.value || 0), cur); qMatrixTotals(cur); }
A.qFit = (silent) => {
  const f = $('#qe'); const tb = +($('#qTB')?.value || 0); if (!tb) return toast('Önce toplu satış bütçesini yaz');
  const rows = qPageRows(); if (!rows.length) return toast('Teklifte satır yok');
  if (!fitRows(rows, (tb + (+f.discount.value || 0)) / (1 + (+f.service_fee_pct.value || 0) / 100))) return toast('Dağıtılacak satır yok');
  rows.forEach((r) => { r.el.querySelector('[name=unit_price]').value = r.unit_price; });
  qTbUpdate(f.currency.value);
  if (!silent) toast('Toplu bütçe satırlara dağıtıldı — kontrol edip “Kaydet ve hesapla”ya bas', 5000);
};
// Teklif sunum listesi: ayarları kaydet → önizle / indir / markaya özel bağlantı
const qlSave = async (id) => { const f = formData($('#qlf')); if (can('quote.w')) await api(`/quotes/${id}/presentation`, { method: 'PUT', body: f }); return f.pres_price_mode || 'satir_toplam'; };
A.qlDown = async (id) => { const m = await qlSave(id); location.href = `/api/quotes/${id}/list/pdf?mode=${encodeURIComponent(m)}`; toast('PDF hazırlanıyor…'); A.cvSoon(); };
A.qlCanva = async (id, btn) => {
  const m = await qlSave(id); btn.disabled = true; const t = btn.textContent; btn.textContent = 'Canva’ya kaydediliyor…';
  try { const r = await api('/shares/canva', { body: { kind: 'quote_list', ref_id: id, opts: { mode: m } } }); toast(r.same ? 'Canva’daki kopya güncel; açılıyor' : 'Teklif sunumu Canva’ya kaydedildi; açılıyor'); if (r.edit_url) window.open(r.edit_url, '_blank', 'noopener'); A.cvRefresh(); }
  finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = t; } }
};
// Teklifteki influencerların Meta verisini anlık günceller (4'erli); teklif linki canlı olduğu için markadaki sayfa da güncellenir
A.qMeta = async (id, btn) => {
  const label = btn.textContent; btn.disabled = true; let after = 0, ok = 0; const failed = []; let stopped = null;
  try {
    for (let g = 0; g < 60; g++) {
      const r = await api('/meta/refresh-batch', { body: { quote_id: id, after_id: after } });
      ok += r.ok; failed.push(...r.failed); after = r.next_after; btn.textContent = `Güncelleniyor… ${ok}${r.remaining ? ` · ${r.remaining} kaldı` : ''}`;
      if (r.stopped) { stopped = r.stopped; break; } if (r.done) break;
    }
    toast(`${ok} influencer Meta’dan güncellendi${failed.length ? ` · ${failed.length} alınamadı: ${failed.slice(0, 3).map((f) => `${f.name} (${f.error})`).join(', ')}` : ''}${stopped ? ' · ' + stopped : ''}`, 12000);
  } catch (e) { toast(e.message, 10000); }
  finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = label; } }
  if (!document.querySelector('.dlgwrap')) route();
};
// Markaya teklif linki: web sayfası (başlık, son geçerlilik, fiyat görünümü, koşullar) → özel bağlantı
A.qwShare = async (id) => {
  const d = await api(`/quotes/${id}/web/defaults`);
  document.querySelector('.dlgwrap')?.remove();
  const w = document.createElement('div'); w.className = 'dlgwrap';
  w.innerHTML = `<form class="dlg qwdlg" role="dialog" aria-modal="true" aria-labelledby="qwT" style="max-width:640px"><h3 id="qwT" style="margin-top:0">Teklif linki gönder</h3>
    <p class="muted" style="margin-top:0">Marka bağlantıyı tarayıcıda açar: marka ve Infy logosu, başlık, son geçerlilik, her influencer için Instagram bağlantısı, takipçi, ort. Reels izlenme, etkileşim oranı, yaş/cinsiyet dağılımı ve fiyat, en altta koşullar. Alış fiyatı ve iç not yer almaz.</p>
    <label>Teklif başlığı<input name="title" value="${esc(d.title)}" maxlength="160" required></label>
    <div class="row"><label class="grow">Son teklif geçerlilik<input type="date" name="valid_until" value="${esc(d.valid_until)}" required></label>
    <label class="grow">Fiyat görünümü<select name="mode">${Object.entries(d.modes).map(([k, v]) => `<option value="${k}" ${d.mode === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label></div>
    <p class="muted" style="margin:0">“Yalnızca toplu bütçe”de influencer fiyatları gizlenir, altta toplu satış bütçesi (KDV hariç) görünür${d.mode === 'toplam' ? ' — bu teklifte toplu bütçe girili' : ''}.</p>
    <label>Koşullar (her satır bir madde)<textarea name="terms" rows="9">${esc(d.terms.join('\n'))}</textarea></label>
    ${can('inf.w') ? `<p class="muted" style="margin:8px 0 0">Takipçi, izlenme, etkileşim ya da yaş/cinsiyet eksik veya eskiyse: <button type="button" class="linkbtn" onclick="A.qMeta(${id},this)">↻ Teklifteki influencerları Meta’dan güncelle</button>. Gönderilmiş linkler de güncel veriyi gösterir.</p>` : ''}
    <div class="row"><button class="btn p">Linki oluştur</button><button type="button" class="btn" id="qwClose">Vazgeç</button></div></form>`;
  document.body.appendChild(w);
  const close = () => w.remove();
  w.onclick = (e) => { if (e.target === w) close(); };
  w.querySelector('#qwClose').onclick = close;
  w.querySelector('form').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    const opts = { title: f.get('title'), valid_until: f.get('valid_until'), mode: f.get('mode'), terms: String(f.get('terms') || '').split('\n') };
    await A.docShare('quote_web', id, opts, `${opts.title} · teklif linki`);
  };
  w.querySelector('input[name=title]').focus();
};
A.qlShare = async (id) => { const m = await qlSave(id); const t = document.querySelector('main h1')?.textContent.replace(/^Teklif — /, '').trim() || 'Teklif'; A.docShare('quote_list', id, { mode: m }, `${t} · ${QL_MODES[m]}`); };
A.dupLine = (b) => { const tr = b.closest('tr'); const n = tr.cloneNode(true); n.querySelectorAll('select').forEach((s, i) => (s.value = tr.querySelectorAll('select')[i].value)); tr.after(n); };
A.qv = async (id) => { const r = await api(`/quotes/${id}/version`, { body: {} }); location.hash = '#/quote/' + r.id; };
A.qalt = async (id) => { const n = prompt('Alternatif paket adı', 'Paket B'); if (n) { const r = await api(`/quotes/${id}/version`, { body: { package_name: n } }); location.hash = '#/quote/' + r.id; } };
A.qsend = async (id) => { await api(`/quotes/${id}/send`, { body: {} }); route(); };
A.qok = async (id) => { if (confirm('Bu teklif sürümü onaylanacak.\n\nKampanya açılır, teklifteki influencer maliyetleri Finans › Influencer ödemelerine düşer; teklifteki influencerlarla taslak çekim planı (tarihler boş) ve taslak rapor (veriler boş) oluşur. Bu paketin önceki bir sürümü onaylıysa bu sürüm onun yerine geçer: kampanya, ödemeler, çekim planı, rapor ve teklif linkleri bu sürüme göre güncellenir. Emin misiniz?')) { const r = await api(`/quotes/${id}/approve`, { body: {} }); approvedToast(r); route(); } };
// Onay sonucu: kampanya, influencer ödemeleri, taslak çekim planı ve taslak rapor
function approvedToast(r) {
  if (r.replaced) { toast(`Onaylandı · v${r.replaced.version} yerine geçti${r.added?.length ? ` · eklenen: ${r.added.join(', ')}` : ''}${r.removed?.length ? ` · çıkarılan: ${r.removed.join(', ')}` : ''}${r.payables ? ` · ödeme: ${r.payables.created} yeni, ${r.payables.updated} güncellendi, ${r.payables.cancelled} iptal` : ''}`, 12000); if (r.warnings?.length) setTimeout(() => alert('Dikkat:\n\n• ' + r.warnings.join('\n• ')), 300); return; }
  toast(`Onaylandı${r.campaign_created ? ' · kampanya açıldı' : ''}${r.payables?.created ? ` · ${r.payables.created} influencer ödemesi eklendi` : ''}${r.shoot_plan?.created ? ` · taslak çekim planı (${r.shoot_plan.n} influencer)` : ''}${r.report?.created ? ` · taslak rapor (${r.report.n} influencer)` : ''}`, 7000);
  if (r.draft_warnings?.length) toast('⚠ ' + r.draft_warnings.join(' · '), 10000);
}
A.qrej = async (id) => { if (confirm('Teklif “Reddedildi” olarak işaretlensin mi?')) { await api(`/quotes/${id}/status`, { body: { status: 'reddedildi' } }); toast('Reddedildi'); route(); } };
A.qconv = async (id) => { const r = await api(`/quotes/${id}/convert`, { body: {} }); approvedToast({ ...r, campaign_created: true }); location.hash = '#/campaign/' + r.id; };
let QCHECK_STATE = null;
A.openQuoteCheck = async (qid) => {
  const el = $('#qcheck'); if (!el) return;
  const integ = await api('/integrations');
  let threads = [];
  if (integ.gmail?.connected) { try { threads = (await api('/gmail/threads')).threads || []; } catch { threads = []; } }
  el.innerHTML = `<div class="card" style="margin:10px 0;background:var(--surf)">
    <div class="row"><h3 class="grow" style="margin:0">Teklifi kontrol et (Infy Asistan)</h3><button class="btn s" onclick="$('#qcheck').innerHTML=''">Kapat</button></div>
    <p class="muted">Seçtiğin marka brief’i veya mail zinciri bu paketin <b>son sürümüyle</b> 7 başlıkta karşılaştırılır.</p>
    <form id="qcf">
      ${integ.gmail?.connected ? `<label style="display:block;margin-bottom:6px"><span class="muted">Gmail yazışması (opsiyonel)</span><select name="thread_id" style="width:100%"><option value="">— Brief metni yapıştıracağım —</option>${threads.map((t) => `<option value="${esc(t.id)}">${esc(t.subject)} (${esc(t.from)})</option>`).join('')}</select></label>` : ''}
      <textarea name="brief_text" rows="4" placeholder="Markanın talebini / brief’ini buraya yapıştırın…"></textarea>
      <div class="row"><button class="btn p" id="qcgo">Karşılaştır</button><button type="button" class="btn s" onclick="document.querySelector('#qcf textarea').value='Merhaba, 5 Reels ve 6 aylık Meta reklam kullanım hakkı istiyoruz. Ödeme vadesi 30 gün.'">Örnek brief (6 ay Meta hakkı)</button></div>
    </form>
    <div id="qcerr"></div><div id="qcres"></div>
  </div>`;
  $('#qcf').onsubmit = async (e) => {
    e.preventDefault(); const f = formData(e.target); const btn = $('#qcgo'); btn.disabled = true; btn.textContent = 'Kontrol ediliyor…'; $('#qcerr').innerHTML = '';
    try {
      const r = await api(`/quotes/${qid}/check`, { body: { thread_id: f.thread_id || null, brief_text: f.brief_text } });
      QCHECK_STATE = { qid, ...r };
      const stCls = (s) => s === 'Uyumlu' ? 'g' : s === 'Teklifte eksik' ? 'r' : 'w';
      $('#qcres').innerHTML = `<div class="row" style="margin-top:10px"><b class="grow">Karşılaştırılan sürüm: ${esc(r.checked_quote.package_name)} v${r.checked_quote.version}</b><span class="pill">${engineLabel(r.engine, r.model, 'Yerel kontrol')}</span></div>
      <table><tr><th>Başlık</th><th>Markanın talebi</th><th>Teklifteki karşılığı</th><th>Sonuç</th><th>Önerilen düzeltme</th></tr>
      ${r.findings.map((x) => `<tr><td><b>${esc(x.label)}</b></td><td>${esc(x.brand_request)}</td><td>${esc(x.quote_value)}</td><td><span class="pill ${stCls(x.status)}">${esc(x.status)}</span></td><td>${esc(x.suggested_fix || '—')}</td></tr>`).join('')}</table>
      ${r.proposed_changes?.has_changes ? `<div class="card" style="margin-top:10px;background:#fff"><h3>Önerilen düzeltme (v${r.checked_quote.version + 1} yeni sürüm olarak uygulanır, v${r.checked_quote.version} korunur)</h3>
        <ul>${r.proposed_changes.summary.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
        <button class="btn p" onclick="A.applyQuoteCheckFix()">Onayla ve yeni sürümde uygula</button></div>` : '<div class="muted" style="margin-top:8px">Otomatik düzeltme gerektiren eksik veya çelişki bulunmadı.</div>'}`;
    } catch (err) {
      $('#qcerr').innerHTML = `<div class="warn" style="background:#ffe0e0;border-color:#f5a5a5"><b>Kontrol yapılamadı:</b> ${esc(err.message)}</div>`;
    } finally { btn.disabled = false; btn.textContent = 'Karşılaştır'; }
  };
};
A.applyQuoteCheckFix = async () => {
  if (!QCHECK_STATE) return;
  if (!confirm(`Önerilen düzeltmeler yeni sürüm (v${QCHECK_STATE.checked_quote.version + 1}) olarak uygulanacak, v${QCHECK_STATE.checked_quote.version} aynen korunacak. Onaylıyor musunuz?`)) return;
  const r = await api(`/quotes/${QCHECK_STATE.qid}/apply-check-fix`, { body: { proposed_changes: QCHECK_STATE.proposed_changes } });
  toast(`Yeni sürüm v${r.version} oluşturuldu (v${r.previous_version} korundu)`);
  QCHECK_STATE = null;
  location.hash = '#/quote/' + r.new_quote_id;
};

// ---------- Kampanyalar ----------
async function campaigns() {
  const rows = await api('/campaigns');
  shell('campaigns', `<h1>Kampanyalar</h1><table><tr><th>Kampanya</th><th>Marka</th><th>Durum</th><th class="n">Bütçe (KDV hariç)</th></tr>${rows.map((c) => `<tr><td><a href="#/campaign/${c.id}">${esc(c.name)}</a></td><td>${esc(c.brand)}</td><td>${esc(c.status)}</td><td class="n">${money(c.budget, c.currency)}</td></tr>`).join('')}</table>`);
}
async function campaign(id, tab = 'deliv') {
  const c = await api('/campaigns/' + id); const view = sessionStorage.dview || 'list';
  const T = (k, t) => `<a href="#/campaign/${id}/${k}" class="${tab === k ? 'on' : ''}">${t}</a>`;
  let body = '';
  if (tab === 'deliv') {
    const sw = `<div class="row">${['list:Liste', 'kanban:Kanban', 'cal:Takvim'].map((s) => { const [k, t] = s.split(':'); return `<button class="btn s ${view === k ? 'p' : ''}" onclick="sessionStorage.dview='${k}';route()">${t}</button>`; }).join('')}<span class="grow"></span>${can('deliv.w') ? `<form id="nd" class="row"><select name="influencer_id">${c.influencers.map((i) => `<option value="${i.id}">${esc(i.name)}</option>`)}</select><select name="type">${Object.entries(ITEMS).map(([k, v]) => `<option value="${k}">${v}</option>`)}</select><input type="date" name="publish_date"><button class="btn">+ İçerik</button></form>` : ''}</div>`;
    const stSel = (d) => `<select onchange="A.dset(${d.id},{status:this.value})" ${can('deliv.w') ? '' : 'disabled'}>${Object.entries(STAT).map(([k, v]) => `<option value="${k}" ${k === d.status ? 'selected' : ''}>${v}</option>`)}</select>`;
    if (view === 'kanban') body = sw + `<div class="kanban">${Object.entries(STAT).map(([k, v]) => `<div class="col"><h4>${v}</h4>${c.deliverables.filter((d) => d.status === k).map((d) => `<div class="card" style="margin-bottom:6px"><b>${esc(d.influencer)}</b><br>${ITEMS[d.type]} #${d.id}<br>${stSel(d)}</div>`).join('')}</div>`).join('')}</div>`;
    else if (view === 'cal') {
      const base = new Date(); const y = base.getFullYear(), m = base.getMonth(); const first = (new Date(y, m, 1).getDay() + 6) % 7; const days = new Date(y, m + 1, 0).getDate();
      body = sw + `<h2>${base.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })}</h2><div class="cal">${['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((d) => `<b>${d}</b>`).join('')}${'<div></div>'.repeat(first)}${Array.from({ length: days }, (_, i) => { const ds = `${y}-${String(m + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`; return `<div><b>${i + 1}</b>${c.deliverables.filter((d) => d.publish_date === ds).map((d) => `<div class="pill">${esc(d.influencer)} ${ITEMS[d.type]}</div>`).join('')}</div>`; }).join('')}</div>`;
    } else body = sw + `<div class="scroll"><table><tr><th>#</th><th>Üretici</th><th>İçerik</th><th>Aşama</th><th>Yayın tarihi</th><th>Dosya (sürüm)</th><th>Yayın linki</th><th>Kullanım hakları</th><th>Performans</th></tr>${c.deliverables.map((d) => { const mt = JSON.parse(d.metrics || '{}'); return `<tr><td>${d.id}</td><td>${esc(d.influencer)}</td><td>${ITEMS[d.type] || d.type}</td><td>${stSel(d)}</td><td><input type="date" value="${esc(d.publish_date || '')}" onchange="A.dset(${d.id},{publish_date:this.value},true)"><div class="muted">Teslim <input type="date" value="${esc(d.due_date || '')}" onchange="A.dset(${d.id},{due_date:this.value})" style="font-size:11px"></div></td>
      <td><input placeholder="dosya linki" value="${esc(d.file_url || '')}" onchange="A.dset(${d.id},{file_url:this.value})" size="12"> v${d.version}</td><td><input placeholder="https://" value="${esc(d.link || '')}" onchange="A.dset(${d.id},{link:this.value})" size="12"></td>
      <td><label><input type="checkbox" ${d.organic_usage ? 'checked' : ''} onchange="A.dset(${d.id},{organic_usage:this.checked})">Organik</label> <label><input type="checkbox" ${d.paid_ad_permission ? 'checked' : ''} onchange="A.dset(${d.id},{paid_ad_permission:this.checked})">Reklam izni</label><br><input type="number" min="0" placeholder="ay" title="Kullanım süresi (ay) — yayın tarihinden itibaren" value="${d.usage_months ?? ''}" style="width:52px" onchange="A.dset(${d.id},{usage_months:this.value},true)"> <input placeholder="platform" value="${esc(d.usage_platform || '')}" size="7" onchange="A.dset(${d.id},{usage_platform:this.value})"> <input type="date" value="${esc(d.usage_start || '')}" onchange="A.dset(${d.id},{usage_start:this.value})"> → <input type="date" value="${esc(d.usage_end || '')}" onchange="A.dset(${d.id},{usage_end:this.value})"></td>
      <td><button class="btn s" onclick="A.metrics(${d.id},'${esc(JSON.stringify(mt))}')">${Object.keys(mt).length ? Object.entries(mt).map(([k, v]) => `${k}:${v === null ? 'eksik' : numf(v)}`).join(' ') : 'Veri gir'}</button>${can('deliv.w') ? ` <button class="btn s" title="Ekran görüntüsünden oku" onclick="A.metricsShot(${d.id})">📷</button>` : ''}</td></tr>`; }).join('')}</table></div>
      <p class="muted">Not: İçeriklerin erişimleri toplanarak "tekil kampanya erişimi" olarak gösterilmez; yalnızca içerik bazında tutulur. Boş = veri yok, 0 = ölçülmüş sıfır.</p>`;
  } else if (tab === 'report') {
    body = reportTab(c, await api(`/campaigns/${id}/report`));
  } else if (tab === 'ideas') {
    const [ideas, integ] = await Promise.all([api(`/campaigns/${id}/ideas`), api('/integrations')]); window._ideas = ideas[0]?.data;
    body = ideasTab(c, ideas, integ.ai);
  } else if (tab === 'docs') {
    body = docsTab(c, await api(`/campaigns/${id}/docs`));
  } else if (tab === 'tasks') {
    const todo = c.tasks.filter((t) => (t.status || 'yapilacak') === 'yapilacak');
    const prog = c.tasks.filter((t) => t.status === 'yapiliyor');
    const done = c.tasks.filter((t) => t.status === 'yapildi');
    body = `${can('task.w') ? `<form class="row" id="nt"><input name="title" placeholder="Görev" required class="grow"><select name="status">${Object.entries(TSTAT_TR).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><select name="deliverable_id"><option value="">İçerik (opsiyonel)</option>${c.deliverables.map((d) => `<option value="${d.id}">#${d.id} ${esc(d.influencer)} ${ITEMS[d.type]}</option>`)}</select><input type="date" name="due_date"><button class="btn p">Görev ekle</button></form>` : ''}
    ${renderTaskBoard(todo, prog, done, c.archived_tasks || [], { hideCampaign: true })}`;
  } else if (tab === 'canva') {
    const CANVA_DOCS = [['presentation', 'Influencer sunumu'], ['quote', 'Fiyat teklifi'], ['report', 'Kampanya sonuç raporu']];
    const [cvInteg, cvDesigns] = await Promise.all([api('/integrations'), api(`/campaigns/${id}/canva/designs`)]);
    body = `${canvaDesignsBlock('campaign', c.id, cvDesigns, cvInteg.canva)}<div class="row"><h2 class="grow" style="margin:0">Elle eklenen Canva bağlantıları</h2><button class="btn" onclick="A.copyCanva('campaign',${c.id},this)">Sunum metnini kopyala</button></div>
    <p class="muted">Şablonu Canva’da açıp kampanyaya özel bir kopya oluştur, ardından kopyanın bağlantısını aşağıya yapıştırıp kaydet. Sonraki ziyaretinde doğrudan bu kampanyanın dosyası açılır.</p>
    <div id="canvacopy"></div>
    <div class="cards">${CANVA_DOCS.map(([k, label]) => {
      const saved = c.canva_files?.[k]?.url || '';
      const tmpl = c.canva_templates?.[k]?.url || '';
      return `<div class="card">
        <h3>${label} ${saved ? '<span class="pill g">Kaydedildi</span>' : '<span class="pill">Henüz yok</span>'}</h3>
        ${saved
          ? `<div class="row"><a class="btn p" href="${esc(safeUrl(saved))}" target="_blank" rel="noopener">Kampanya dosyasını Canva’da aç</a></div>
             <details style="margin-top:6px"><summary class="muted">Bağlantıyı düzenle veya kaldır</summary>
               <form class="row" onsubmit="A.saveCampCanva(event,${c.id},'${k}')" style="margin-top:6px"><input name="url" value="${esc(saved)}" placeholder="https://www.canva.com/design/..." class="grow"><button class="btn s p">Güncelle</button><button type="button" class="btn s" onclick="A.clearCampCanva(${c.id},'${k}')">Kaldır</button></form>
             </details>`
          : `<div class="row">${tmpl
              ? `<a class="btn p" href="${esc(safeUrl(tmpl))}" target="_blank" rel="noopener">Şablonu Canva’da aç</a>`
              : `<a class="btn" href="#/integrations">Ayarlar’da şablon bağlantısı ekle</a>`}</div>
             <form class="row" onsubmit="A.saveCampCanva(event,${c.id},'${k}')" style="margin-top:6px"><input name="url" placeholder="Kampanya kopyasının Canva bağlantısı…" class="grow" required><button class="btn">Kaydet</button></form>`}
      </div>`;
    }).join('')}</div>`;
  } else if (tab === 'finance') {
    const f = c.finance;
    const [metaInfo, payInfo, pInv] = f ? await Promise.all([api(`/campaigns/${id}/meta`), can('inf.cost') ? api('/payables?campaign_id=' + id) : null, can('finance.w') ? api(`/campaigns/${id}/parasut/invoice`).catch(() => null) : null]) : [null, null, null];
    body = !f ? '<div class="warn">Finans verilerini görme yetkiniz yok.</div>' : `<div class="kpi"><div>Teklif edilen (KDV hariç)<b>${money(f.offered, f.currency)}</b></div><div>Onaylanan gelir (KDV hariç)<b>${money(f.approved, f.currency)}</b></div><div>Faturalanan<b>${money(f.invoiced, f.currency)}</b></div><div>Tahsil edilen<b>${money(f.collected, f.currency)}</b></div><div>Doğrudan maliyet<b>${money(f.direct_costs, f.currency)}</b></div><div>Beklenen brüt kâr<b>${money(f.gross_profit, f.currency)}</b></div><div>Brüt marj<b>${f.gross_margin == null ? 'Hesaplanamaz' : '%' + f.gross_margin.toLocaleString('tr-TR')}</b></div><div>Fiilî ödenen<b>${money(f.paid_out, f.currency)}</b></div><div>Barter değeri (nakit dışı)<b>${money(f.barter_value, f.currency)}</b></div></div>
    <h2>Maliyet dağılımı</h2><table>${Object.entries(f.cost_breakdown).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${money(v, f.currency)}</td></tr>`).join('')}</table>
    ${can('finance.w') ? `<h2>Finans hareketi ekle</h2><form class="form card" id="fe"><label>Tür<select name="kind"><option value="cost">Doğrudan maliyet</option><option value="invoice">Fatura (markaya)</option><option value="collection">Tahsilat</option><option value="payment">Ödeme (fiilî)</option><option value="refund">İade</option></select></label>
    <label>Kategori<select name="category"><option>Influencer</option><option>Prodüksiyon</option><option>Ulaşım</option><option>Mekân</option><option>Meta reklam</option><option>Diğer</option></select></label><label>Tutar<input name="amount" type="number" step="0.01" required></label><label>Para birimi<select name="currency"><option>TRY</option><option>EUR</option><option>USD</option></select></label><label>Kur (→${f.currency})<input name="fx_rate" type="number" step="0.0001"></label><label>Kur tarihi<input type="date" name="fx_date"></label><label>İşlem tarihi<input type="date" name="date"></label><label>Vade<input type="date" name="due_date"></label><label>Üretici<select name="influencer_id"><option value=""></option>${c.influencers.map((i) => `<option value="${i.id}">${esc(i.name)}</option>`)}</select></label><label><span><input type="checkbox" name="is_barter"> Barter</span></label><label>Not<input name="note"></label><div><button class="btn p">Kaydet</button></div></form>` : ''}
    ${pInv ? parasutInvoiceCard(c, pInv) : ''}
    ${financeExtras(c, metaInfo, payInfo)}
    <h2>Hareketler</h2><table><tr><th>Tarih</th><th>Tür</th><th>Kategori</th><th class="n">Tutar</th><th>Kur</th><th>Durum</th><th></th></tr>${f.entries.map((e) => `<tr><td>${esc(e.date)}</td><td>${esc(e.kind)}${e.is_barter ? ' <span class="pill">barter</span>' : ''}</td><td>${esc(e.category)}</td><td class="n">${money(e.amount, e.currency)}</td><td>${e.fx_rate !== 1 ? e.fx_rate + ' (' + esc(e.fx_date) + ')' : ''}</td><td>${esc(e.status)}</td><td>${can('finance.w') && e.status !== 'iptal' ? `<button class="btn s" onclick="A.fst(${e.id},'iptal')">İptal</button>${e.status === 'bekliyor' ? `<button class="btn s" onclick="A.fst(${e.id},'gerçekleşti')">Gerçekleşti</button>` : ''}` : ''}</td></tr>`).join('')}</table>`;
  } else if (tab === 'brief') {
    body = `<form id="cb" class="form card"><input type="hidden" name="owner_id" value="${c.owner_id || ME.user.id}"><label>Ad<input name="name" value="${esc(c.name)}"></label><label>Durum<select name="status">${['planlama', 'yürütülüyor', 'raporlama', 'kapandı'].map((s) => `<option ${s === c.status ? 'selected' : ''}>${s}</option>`)}</select></label><label>Başlangıç<input type="date" name="start_date" value="${esc(c.start_date || '')}"></label><label>Bitiş<input type="date" name="end_date" value="${esc(c.end_date || '')}"></label><label style="grid-column:1/-1">Brief<textarea name="brief">${esc(c.brief || '')}</textarea></label><div><button class="btn p">Kaydet</button></div></form>
    <h2>Seçili üreticiler</h2>${c.influencers.map((i) => `<div>${esc(i.name)} · <a href="mailto:${esc(i.contact_email)}">${esc(i.contact_email)}</a> ${i.contact_phone ? `· <a href="tel:${esc(i.contact_phone)}">${esc(i.contact_phone)}</a>` : ''} <span class="muted">${esc(i.manager || '')}</span></div>`).join('')}
    <h2>Dosyalar</h2>${c.files.map((f) => `<div><a href="${esc(safeUrl(f.url))}" target="_blank" rel="noopener">${esc(f.name)}</a></div>`).join('')}<form class="row" id="cf"><input name="name" placeholder="Dosya adı" required><input name="url" placeholder="Link" required><button class="btn">Ekle</button></form>
    <h2>Müşteri onay bağlantısı</h2><p class="muted">Bağlantı yalnızca bu kampanyanın içeriklerine ve güncel dosya sürümüne erişir; maliyet ve diğer markalar görünmez.</p><button class="btn p" onclick="A.share(${c.id})">Bağlantı oluştur</button><div id="sl"></div>
    <h2>Onay geçmişi</h2>${c.approvals.map((a) => `<div>#${a.deliverable_id} ${ITEMS[a.type]} v${a.version}: <b>${esc(a.decision)}</b> — ${esc(a.comment)} <span class="muted">${new Date(a.at).toLocaleString('tr-TR')}</span></div>`).join('') || '<div class="muted">-</div>'}`;
  }
  shell('campaigns', `<div class="row"><h1 class="grow" style="margin:0">${esc(c.name)} <span class="pill">${esc(c.status)}</span></h1><button class="btn" onclick="A.copyCanva('campaign',${c.id},this)">Sunum metnini kopyala</button></div><div class="muted">Marka: <a href="#/brand/${c.brand.id}">${esc(c.brand.name)}</a> · Teklif: <a href="#/quote/${c.quote_id}">#${c.quote_id}</a> · Bütçe (KDV hariç): ${money(c.budget, c.currency)}</div>
  <div class="tabs">${T('deliv', 'İçerikler')}${T('tasks', 'Görevler')}${T('report', 'Sonuç raporu')}${T('ideas', 'İçerik fikirleri')}${T('docs', 'Brief & sözleşme')}${T('canva', 'Canva dosyaları')}${T('finance', 'Finans özeti')}${T('brief', 'Brief, dosyalar, onay')}</div>${tab !== 'canva' ? '<div id="canvacopy"></div>' : ''}${body}`);
  const on = (s, fn) => $(s) && ($(s).onsubmit = async (e) => { e.preventDefault(); await fn(formData(e.target)); route(); });
  on('#nd', (f) => api(`/campaigns/${id}/deliverables`, { body: f }));
  on('#nt', (f) => api(`/campaigns/${id}/tasks`, { body: f }));
  on('#fe', (f) => api('/finance', { body: { ...f, campaign_id: +id, is_barter: !!f.is_barter } }));
  if ($('#pinv')) $('#pinv').onsubmit = (e) => { e.preventDefault(); A.pinvCreate(+id, e.target); };
  on('#cb', (f) => api('/campaigns/' + id, { method: 'PUT', body: f }));
  on('#cf', (f) => api(`/campaigns/${id}/files`, { body: f }));
  on('#metaf', (f) => api(`/campaigns/${id}/meta`, { method: 'PUT', body: f }).then(() => toast('Meta bağlantısı kaydedildi')));
  on('#docf', async (f) => { const r = await api(`/campaigns/${id}/docs`, { body: f }); toast(`${f.kind === 'sozlesme' ? 'Sözleşme' : 'Brief'} v${r.version} oluşturuldu — listeden açabilirsin`); });
}
A.dset = async (id, patch, reload) => { const r = await api('/deliverables/' + id, { method: 'PUT', body: patch }); toast(r.usage_end && (patch.publish_date || patch.usage_months) ? `Güncellendi · kullanım hakkı ${r.usage_end} tarihinde bitiyor` : 'Güncellendi'); if (reload || patch.status || patch.file_url) route(); };
A.fst = async (id, status) => { await api('/finance/' + id, { method: 'PUT', body: { status } }); route(); };
A.share = async (id) => { const r = await api(`/campaigns/${id}/share`, { body: {} }); const u = location.origin + r.url; $('#sl').innerHTML = `<div class="row"><input value="${esc(u)}" size="70" readonly aria-label="Müşteri bağlantısı"><a class="btn" target="_blank" rel="noopener" href="${esc(safeUrl(u))}">Aç</a><button class="btn s" onclick="A.shareRevoke(${+id})">Tüm bağlantıları iptal et</button></div><p class="muted">Bağlantı ${r.expires_days} gün geçerli.</p>`; };
A.shareRevoke = async (id) => { if (!confirm('Bu kampanyanın tüm müşteri bağlantıları iptal edilsin mi? Müşteri eski bağlantıyla giremez.')) return; const r = await api(`/campaigns/${id}/share`, { method: 'DELETE' }); toast(`${r.revoked} bağlantı iptal edildi`); $('#sl').innerHTML = ''; };
A.saveCampCanva = async (e, cid, docType) => { e.preventDefault(); const f = formData(e.target); await api(`/campaigns/${cid}/canva`, { method: 'PUT', body: { doc_type: docType, url: f.url } }); toast('Canva bağlantısı kaydedildi'); route(); };
A.clearCampCanva = async (cid, docType) => { await api(`/campaigns/${cid}/canva`, { method: 'PUT', body: { doc_type: docType, url: '' } }); toast('Bağlantı kaldırıldı'); route(); };
A.copyCanva = async (kind, id, btn) => {
  const old = btn?.textContent; if (btn) { btn.disabled = true; btn.textContent = 'Hazırlanıyor…'; }
  try {
    const path = kind === 'shortlist' ? `/shortlists/${id}/canva-copy` : `/campaigns/${id}/canva-copy`;
    const r = await api(path, { body: {} });
    let copied = false;
    try { await navigator.clipboard.writeText(r.text); copied = true; } catch { /* clipboard fallback below */ }
    toast(copied ? `Sunum metni (${r.slide_count} slayt) panoya kopyalandı` : 'Sunum metni hazırlandı — aşağıdan kopyalayabilirsin');
    const box = $('#canvacopy');
    if (box) box.innerHTML = `<div class="card" style="margin:10px 0;background:var(--surf)"><div class="row"><b class="grow">Canva sunum metni (${r.slide_count} slayt · alış fiyatı ve iç notlar hariç)</b><button class="btn s p" onclick="navigator.clipboard.writeText(this.closest('.card').querySelector('textarea').value).then(()=>toast('Tekrar kopyalandı'))">Panoya kopyala</button><button class="btn s" onclick="$('#canvacopy').innerHTML=''">Kapat</button></div><textarea rows="12" readonly>${esc(r.text)}</textarea></div>`;
  } finally { if (btn) { btn.disabled = false; btn.textContent = old; } }
};
A.metrics = async (id, cur) => {
  const m = JSON.parse(cur || '{}'); const out = {};
  for (const k of ['izlenme', 'erişim', 'beğeni', 'yorum', 'kaydetme', 'gönderme', 'tıklama', 'dönüşüm']) { const v = prompt(`${k} (boş = veri yok, 0 = sıfır)`, m[k] ?? ''); if (v === null) return; out[k] = v === '' ? null : Number(v); }
  await api('/deliverables/' + id, { method: 'PUT', body: { metrics: out } }); route();
};

// ---------- Finans yorumu ----------
const FIN_LV = { risk: ['Risk', '▲', 'r'], dikkat: ['Dikkat', '!', 'w'], firsat: ['Fırsat', '◆', 'f'], iyi: ['İyi', '✓', 'g'], bilgi: ['Bilgi', 'i', 'i'] };
const tl = (n) => money(n, 'TRY');
const shortTL = (n) => { const a = Math.abs(n); return a >= 1e6 ? (n / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' Mn' : a >= 1e3 ? Math.round(n / 1e3).toLocaleString('tr-TR') + ' B' : Math.round(n).toLocaleString('tr-TR'); };
function finChart(ms) {
  const W = 720, H = 220, L = 52, R = 8, T = 12, Bt = 28, max = Math.max(1, ...ms.map((m) => m.revenue));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * 10 ** Math.floor(Math.log10(max / 3))).find((s) => max / s <= 4) || max / 3;
  const top = Math.ceil(max / step) * step, y = (v) => T + (H - T - Bt) * (1 - v / top), bw = (W - L - R) / ms.length, w = Math.min(34, bw * 0.62);
  const grid = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="1"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" class="fax">${shortTL(v)}</text>`).join('');
  const bars = ms.map((m, i) => {
    const x = L + i * bw + (bw - w) / 2, h = Math.max(0, y(0) - y(m.revenue)), r = Math.min(4, h);
    const path = h ? `M${x},${y(0)} V${y(m.revenue) + r} Q${x},${y(m.revenue)} ${x + r},${y(m.revenue)} H${x + w - r} Q${x + w},${y(m.revenue)} ${x + w},${y(m.revenue) + r} V${y(0)} Z` : '';
    return `<g class="fbar" tabindex="0" data-i="${i}" onmouseenter="A.finTip(this)" onfocus="A.finTip(this)" onmouseleave="A.finTip()" onblur="A.finTip()"><rect x="${L + i * bw}" y="${T}" width="${bw}" height="${H - T - Bt}" fill="transparent"/>${path ? `<path d="${path}" fill="var(--p)"/>` : ''}<text x="${L + i * bw + bw / 2}" y="${H - 9}" text-anchor="middle" class="fax">${esc(m.label)}</text></g>`;
  }).join('');
  return `<div class="fchart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Son 12 ay aylık faturalanan tutar (KDV hariç)">${grid}${bars}</svg><div class="ftip" hidden></div></div>`;
}
A.finTip = (g) => {
  const box = document.querySelector('.fchart'), tip = box?.querySelector('.ftip'); if (!tip) return;
  if (!g) { tip.hidden = true; return; }
  const m = window._finMonthly[+g.dataset.i], r = g.getBoundingClientRect(), b = box.getBoundingClientRect();
  tip.innerHTML = `<b>${esc(m.label)}</b><div>Faturalanan: <b>${tl(m.revenue)}</b> <span class="muted">KDV hariç</span></div><div>${m.count} fatura · tahsil edilen ${tl(m.collected)}</div>${m.overhead ? `<div>Genel gider: ${tl(m.overhead)}</div>` : ''}`;
  tip.hidden = false;
  tip.style.left = Math.min(Math.max(0, r.left - b.left + r.width / 2 - 110), b.width - 220) + 'px'; tip.style.top = Math.max(0, r.top - b.top - tip.offsetHeight + 30) + 'px';
};
function finInsightsHtml(d) {
  window._finMonthly = d.monthly;
  const k = d.kpi, n = d.period.months, ch = k.change_pct;
  const chg = ch == null ? '' : `<span class="fchg ${ch >= 0 ? 'up' : 'down'}">${ch >= 0 ? '▲' : '▼'} %${Math.abs(ch)} <span class="muted">önceki ${n} aya göre</span></span>`;
  const sel = `<select onchange="sessionStorage.fim=this.value;route()" aria-label="Dönem">${[3, 6, 12, 24].map((m) => `<option value="${m}" ${m === n ? 'selected' : ''}>Son ${m} ay</option>`).join('')}</select>`;
  const lv = (l) => { const [t, ic, c] = FIN_LV[l] || FIN_LV.bilgi; return `<span class="flv ${c}"><span aria-hidden="true">${ic}</span> ${t}</span>`; };
  const c = d.comment;
  const ai = c ? `<div class="faicard"><div class="row"><h3 class="grow" style="margin:0">Yönetici yorumu</h3><span class="muted">${esc(c.engine === 'claude' ? 'Claude' : c.engine === 'openai_responses' ? 'OpenAI' : c.engine || '')} · ${new Date(c.created_at).toLocaleString('tr-TR')}</span>${c.stale ? ' <span class="pill w">Veriler değişti</span>' : ''}<button class="btn s" onclick="A.finComment(this)">${c.stale ? 'Yeniden yorumla' : 'Yenile'}</button></div>
      <p class="fozet">${esc(c.ozet)}</p>
      <div class="fcols">${c.one_cikanlar?.length ? `<div><h4>Öne çıkanlar</h4><ul>${c.one_cikanlar.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}${c.riskler?.length ? `<div><h4>Riskler</h4><ul>${c.riskler.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</div>
      ${c.oneriler?.length ? `<h4>Önerilen adımlar</h4><ol class="fsteps">${c.oneriler.map((x) => `<li><b>${esc(x.baslik)}</b> — ${esc(x.detay)}</li>`).join('')}</ol>` : ''}
      ${c.sorular?.length ? `<details><summary class="muted">Karar için eksik bilgiler (${c.sorular.length})</summary><ul>${c.sorular.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}</div>`
    : d.ai ? `<div class="faicard empty"><div class="grow"><b>Yönetici yorumu</b><div class="muted">Aşağıdaki rakamları ve bulguları Claude yorumlasın: genel durum, riskler ve somut adımlar.</div></div><button class="btn p" onclick="A.finComment(this)">Yorum oluştur</button></div>`
    : `<div class="faicard empty"><div class="grow"><b>Yönetici yorumu</b><div class="muted">Bulgular kodla hesaplanıyor ve anahtarsız da çalışıyor. Sunucuya Claude anahtarı (ANTHROPIC_API_KEY) eklenince bu rakamları yorumlayan yönetici özeti ve serbest soru-cevap da açılır.</div></div></div>`;
  const tbl = (title, head, rows, empty) => `<div class="card"><h3>${title}</h3>${rows.length ? `<table class="ftbl"><tr>${head}</tr>${rows.join('')}</table>` : `<div class="muted">${empty}</div>`}</div>`;
  const nm = (x) => x.brand_id ? `<a href="#/brand/${x.brand_id}">${esc(x.name)}</a>` : esc(x.name);
  return `<div class="row"><h2 class="grow" style="margin-bottom:0">Finans yorumu</h2>${sel}</div>
  <p class="muted" style="margin:4px 0 12px">Paraşüt satış faturaları ve paneldeki fatura, gider ve kampanya kayıtlarından hesaplanır. Ciro KDV hariç, alacaklar KDV dahildir; TL dışı faturalar ayrı tutulur.</p>
  <div class="kpi fkpi">
    <div>Son ${n} ay ciro (KDV hariç)<b>${tl(k.revenue_period)}</b>${chg}</div>
    <div>Bu ay<b>${tl(k.mtd)}</b><span class="muted">Geçen ay ${tl(k.last_month)}</span></div>
    <div>Açık alacak<b>${tl(k.open_receivable)}</b><span class="muted">30 günde vadesi gelecek ${tl(k.expected_30d)}</span></div>
    <div>Vadesi geçmiş<b class="${k.overdue > 0 ? 'neg' : ''}">${tl(k.overdue)}</b><span class="muted">${k.overdue_count} fatura</span></div>
    <div>Tahsilat oranı (12 ay)<b>${k.collection_rate_pct == null ? '—' : '%' + k.collection_rate_pct}</b><span class="muted">Kesilen faturaların tahsil edilen payı</span></div>
    <div>Müşteri<b>${k.customers_period}</b><span class="muted">${k.customers_new == null ? 'veri bu dönemde başlıyor' : k.customers_new + ' yeni'} · ort. fatura ${k.avg_invoice ? tl(k.avg_invoice) : '—'}</span></div>
    ${d.payables ? `<div>Influencer ödemesi (30 gün)<b>${tl(d.payables.next30)}</b><span class="muted">${d.payables.overdue ? `Gecikmiş ${tl(d.payables.overdue)}` : `Toplam bekleyen ${tl(d.payables.open)}`}</span></div>` : ''}
    ${k.campaign_margin_pct != null ? `<div>Kampanya brüt marjı<b>%${k.campaign_margin_pct}</b><span class="muted">Brüt kâr ${tl(k.campaign_gross_profit)}</span></div>` : ''}
  </div>
  <div class="fgrid">
    <div class="card"><h3>Aylık faturalanan (KDV hariç) · son 12 ay</h3>${finChart(d.monthly)}
      <details><summary class="muted">Tablo olarak gör</summary><table class="ftbl"><tr><th>Ay</th><th class="n">Faturalanan</th><th class="n">Fatura</th><th class="n">Tahsil edilen (KDV dahil)</th><th class="n">Genel gider</th></tr>${d.monthly.map((m) => `<tr><td>${esc(m.label)}</td><td class="n">${tl(m.revenue)}</td><td class="n">${m.count}</td><td class="n">${tl(m.collected)}</td><td class="n">${m.overhead ? tl(m.overhead) : '—'}</td></tr>`).join('')}</table></details></div>
    <div class="card"><h3>Bulgular</h3><ul class="ffind">${d.findings.map((f) => `<li>${lv(f.level)}<div><b>${f.link ? `<a href="${esc(f.link)}">${esc(f.title)}</a>` : esc(f.title)}</b><div class="muted">${esc(f.detail)}</div></div></li>`).join('')}</ul></div>
  </div>
  ${ai}
  <div class="cards fcards">
    ${tbl('Alacak yaşlandırma', '<th>Gecikme</th><th class="n">Açık (KDV dahil)</th><th class="n">Fatura</th>', d.aging.filter((a) => a.count).map((a) => `<tr><td>${esc(a.bucket)}</td><td class="n">${tl(a.amount)}</td><td class="n">${a.count}</td></tr>`), 'Açık alacak yok.')}
    ${tbl('Tahsilat takibi', '<th>Müşteri</th><th class="n">Gecikmiş</th><th class="n">Gün</th>', d.debtors.map((x) => `<tr><td>${nm(x)}</td><td class="n">${x.overdue ? tl(x.overdue) : `<span class="muted">${tl(x.open)} açık</span>`}</td><td class="n">${x.max_days || '—'}</td></tr>`), 'Açık alacak yok.')}
    ${tbl(`En büyük müşteriler (son ${n} ay)`, '<th>Müşteri</th><th class="n">Ciro</th><th class="n">Pay</th>', d.top_customers.map((x) => `<tr><td>${nm(x)}</td><td class="n">${tl(x.revenue)}</td><td class="n">%${x.share_pct ?? 0}</td></tr>`), 'Bu dönemde fatura yok.')}
    ${tbl('90+ gündür fatura kesilmeyenler', '<th>Müşteri</th><th>Son fatura</th><th class="n">Toplam</th>', d.dormant.map((x) => `<tr><td>${nm(x)}</td><td class="nw">${esc(x.last)}</td><td class="n">${tl(x.total)}</td></tr>`), 'Yok — tüm düzenli müşterilere son 90 günde fatura kesilmiş.')}
  </div>`;
}
A.finComment = async (btn) => {
  btn.disabled = true; const t = btn.textContent; btn.textContent = 'Yorumlanıyor…';
  try { await api('/finance/insights/comment', { body: { months: +(sessionStorage.fim || 12) } }); toast('Finans yorumu hazır'); route(); }
  finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = t; } }
};
// ---------- Finans ----------
async function finance() {
  const [d, p, fi, cash] = await Promise.all([api('/finance'), api('/parasut/data'), api('/finance/insights?months=' + (sessionStorage.fim || 12)).catch(() => null), api('/cash').catch(() => null)]);
  const pc = p.connection;
  const pInv = p.invoices.filter((v) => !v.cancelled), pCan = p.invoices.filter((v) => v.cancelled); // Paraşüt'te iptal edilenler ayrı, kapalı listede
  const parasutHtml = `<h2>Paraşüt mutabakat ve fatura eşleştirme</h2>
  <div class="card">
    <div class="row">
      <div class="grow">
        ${pc
          ? `<span class="pill g">Bağlı</span> <b>${esc(pc.company_name || 'Firma #' + pc.company_id)}</b> <span class="pill">${esc(pc.env)}</span>
             <div class="muted">Son başarılı eşitleme: ${pc.last_sync_at ? new Date(pc.last_sync_at).toLocaleString('tr-TR') : 'Henüz eşitlenmedi'}</div>`
          : `<span class="pill r">Bağlı değil</span> <span class="muted">Cari ve satış faturalarını okumak için Ayarlar › Entegrasyonlar’dan Paraşüt’ü bağla.</span>`}
      </div>
      ${pc && can('finance.w') ? `<button class="btn" onclick="A.parasutSyncAll(this)">Tüm fatura geçmişini çek</button>` : `<a class="btn" href="#/integrations">Entegrasyon ayarları</a>`}
    </div>
    ${pc?.last_error ? `<div class="warn"><b>Bağlantı / eşitleme hatası:</b> ${esc(pc.last_error)}</div>` : ''}
    ${pInv.length ? `<div class="scroll" style="margin-top:8px"><table>
      <tr><th>Fatura No</th><th>Tarih</th><th>Cari</th><th class="n">KDV hariç</th><th class="n">Toplam</th><th>Durum</th><th>Marka / Kampanya eşleştirme</th></tr>
      ${pInv.map((inv) => `<tr>
        <td><b>${esc(inv.invoice_no)}</b><div class="muted">${esc(inv.description || '')}</div></td>
        <td>${esc(inv.issue_date || '')}<div class="muted">${inv.due_date ? 'vade ' + esc(inv.due_date) : ''}</div></td>
        <td>${esc(inv.contact_name || '—')}</td>
        <td class="n">${money(inv.net_total, inv.currency)}</td>
        <td class="n">${money(inv.gross_total, inv.currency)}</td>
        <td>${inv.finance_entry_id ? `<span class="pill g">Eşleşti #${inv.finance_entry_id}</span>` : '<span class="pill w">Eşleşmedi</span>'}</td>
        <td>${can('finance.w') ? `<form class="row" style="margin:0" onsubmit="A.parasutMatch(event,'${esc(inv.external_id)}')">
          <select name="brand_id" style="max-width:130px"><option value="">Marka…</option>${p.brands.map((b) => `<option value="${b.id}" ${b.id === inv.brand_id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>
          <select name="campaign_id" style="max-width:150px" required><option value="">Kampanya…</option>${p.campaigns.map((c) => `<option value="${c.id}" ${c.id === inv.campaign_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
          <button class="btn s p">${inv.finance_entry_id ? 'Güncelle' : 'Eşleştir'}</button>
        </form>` : esc(inv.campaign_name || '—')}</td>
      </tr>`).join('')}
    </table></div>` : pc ? '<p class="muted" style="margin-top:8px">Henüz eşitlenmiş satış faturası yok. “Paraşüt’ten eşitle” ile çekebilirsin.</p>' : ''}
    ${pCan.length ? `<details style="margin-top:8px"><summary class="muted">Paraşüt’te iptal edilen faturalar (${pCan.length}) — listelere ve toplamlara girmez</summary>
      <table style="margin-top:6px"><tr><th>Fatura No</th><th>Tarih</th><th>Cari</th><th class="n">KDV hariç</th></tr>
      ${pCan.map((inv) => `<tr class="muted"><td><s>${esc(inv.invoice_no)}</s> <span class="pill r">İptal</span></td><td>${esc(inv.issue_date || '')}</td><td>${esc(inv.contact_name || '—')}</td><td class="n"><s>${money(inv.net_total, inv.currency)}</s></td></tr>`).join('')}
      </table></details>` : ''}
    ${p.contacts.length ? `<details style="margin-top:8px"><summary class="muted">Paraşüt carileri (${p.contacts.length})</summary>
      <table style="margin-top:6px"><tr><th>Cari adı</th><th>E-posta</th><th>Vergi No</th><th>Tür</th></tr>
      ${p.contacts.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.email || '—')}</td><td>${esc(c.tax_number || '—')}</td><td>${esc(c.contact_type || '—')}</td></tr>`).join('')}
      </table></details>` : ''}
    <p class="muted" style="margin:8px 0 0">Aynı Paraşüt faturası tekrar eşitlendiğinde veya güncellendiğinde ikinci bir gelir/fatura kaydı oluşturulmaz.</p>
  </div>`;
  shell('finance', `<h1>Finans</h1>${cash?.accounts?.length ? `<a class="card row" href="#/cash" style="text-decoration:none;color:inherit;align-items:center"><b class="grow">Kasa ve bankalar</b>${Object.entries(cash.totals).map(([k, t]) => `<span>Toplam nakit <b>${money(t.toplam, k)}</b></span>`).join(' ')}${cash.unmatched ? ` <span class="pill w">${cash.unmatched} eşleşmemiş hareket</span>` : ''} <span class="btn s">Aç</span></a>` : ''}
  ${fi ? finInsightsHtml(fi) : ''}
  <h2>Kampanya bazında</h2><p class="muted">${esc(d.note)} Dönem: ${d.from} → ${d.to}</p><div class="scroll"><table><tr><th>Kampanya</th><th>Marka</th><th class="n">Teklif edilen</th><th class="n">Onaylanan</th><th class="n">Faturalanan</th><th class="n">Tahsil</th><th class="n">Doğrudan maliyet</th><th class="n">Brüt kâr</th><th class="n">Brüt marj</th></tr>
  ${d.campaigns.map((c) => `<tr><td><a href="#/campaign/${c.id}/finance">${esc(c.name)}</a></td><td>${esc(c.brand)}</td><td class="n">${money(c.offered, c.currency)}</td><td class="n">${money(c.approved, c.currency)}</td><td class="n">${money(c.invoiced, c.currency)}</td><td class="n">${money(c.collected, c.currency)}</td><td class="n">${money(c.direct_costs, c.currency)}</td><td class="n">${money(c.gross_profit, c.currency)}</td><td class="n">${c.gross_margin == null ? 'Hesaplanamaz' : '%' + c.gross_margin}</td></tr>`).join('')}</table></div>
  ${parasutHtml}
  <h2>Dönem sonucu</h2><div class="kpi">${Object.entries(d.by_currency).map(([k, v]) => `<div>Kampanya brüt kârı (${k})<b>${money(v.profit, k)}</b></div>`).join('')}<div>Genel ajans giderleri (TRY)<b>${money(d.overhead_total_try)}</b></div><div>Nakit giriş (tahsilat−iade)<b>${money((d.cash.collection || 0) - (d.cash.refund || 0))}</b></div><div>Nakit çıkış (ödeme+genel gider)<b>${money((d.cash.payment || 0) + (d.cash.overhead || 0))}</b></div></div>
  ${can('finance.w') ? `<h2>Genel gider ekle</h2><form class="row" id="oh"><input name="category" placeholder="Kalem (kira, maaş…)" required><input name="amount" type="number" placeholder="Tutar" required><select name="currency"><option>TRY</option><option>EUR</option><option>USD</option></select><input name="fx_rate" placeholder="Kur→TRY" size="7"><input type="date" name="date"><button class="btn">Ekle</button></form>` : ''}
  <table>${d.overheads.map((o) => `<tr><td>${esc(o.date)}</td><td>${esc(o.category)}</td><td class="n">${money(o.amount, o.currency)}</td><td>${o.fx_rate !== 1 ? 'kur ' + o.fx_rate : ''}</td></tr>`).join('')}</table>
  <h2>Finans asistanı</h2><p class="muted">${fi?.ai ? 'Serbest soru sorabilirsiniz; cevap yukarıdaki hesaplanmış özetten verilir.' : 'Anahtarsız hazır sorular çalışır; serbest soru için yapay zekâ anahtarı gerekir.'}</p><div class="row">${['Hangi marka ödemeyi geciktirdi?', 'Bu ay hangi kampanyaların marjı en yüksek?', 'Önümüzdeki 30 gün ne kadar influencer ödemem var?', ...(fi?.ai ? ['Cironun düşmesinin nedeni ne olabilir?', 'Hangi müşterilere yeniden teklif götürmeliyim?'] : [])].map((q) => `<button class="btn s" onclick="A.ask('${q}')">${q}</button>`).join('')}</div>
  <form class="row" id="as"><input name="q" class="grow" placeholder="Soru sorun"><button class="btn p">Sor</button></form><div id="ans"></div>`);
  $('#oh') && ($('#oh').onsubmit = async (e) => { e.preventDefault(); await api('/finance', { body: { ...formData(e.target), kind: 'overhead' } }); route(); });
  $('#as').onsubmit = (e) => { e.preventDefault(); A.ask(formData(e.target).q); };
  ioAppend('finance', { label: `Finans kayıtları (fatura, tahsilat, maliyet, ödeme, iade, genel gider)${can('inf.cost') ? '' : ' · influencer ödemeleri yetkin olmadığı için hariç'}`, upload: can('finance.w'), note: 'Sütunlar: Tarih, Tür (Fatura, Tahsilat, Maliyet, Ödeme, İade, Genel gider), Kategori, Kampanya, Tutar, Para birimi, Kur, Vade, Not.' });
}
// ---- Finans sekmelerinin hepsinde “↻ Paraşüt’ten güncelle”: tüm finans alanını günceller, bulunulan sekmenin verisini önce çeker ----
const FIN_LABEL = { finance: 'Finans', cash: 'Kasa ve Bankalar', receivables: 'Tahsilat takibi', profit: 'Kârlılık', ledger: 'Gelir / Gider', payables: 'Influencer ödemeleri' };
const agoTr = (iso) => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? 'az önce' : m < 60 ? `${m} dk önce` : m < 1440 ? `${Math.round(m / 60)} sa önce` : new Date(iso).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
async function finSyncMount(focus) {
  const m = $('main'); if (!m || m.querySelector('.finsync')) return;
  const h = m.querySelector('h1'); if (!h) return;
  const box = document.createElement('div'); box.className = 'finsync'; box.dataset.focus = focus;
  let host = h.parentElement; if (!host.classList.contains('row')) { const row = document.createElement('div'); row.className = 'row'; row.style.alignItems = 'center'; h.replaceWith(row); row.appendChild(h); h.classList.add('grow'); host = row; }
  host.appendChild(box);
  let st; try { st = await api('/finance/refresh', { keep: true }); } catch { box.remove(); return; }
  if (!box.isConnected) return;
  if (!st.connected) { box.innerHTML = can('integration.w') ? '<a class="btn s" href="#/integrations">Paraşüt’ü bağla</a>' : ''; return; }
  box.innerHTML = `<span class="muted fsl" title="${st.last_at ? esc(new Date(st.last_at).toLocaleString('tr-TR') + (st.by ? ' · ' + st.by : '')) : ''}">${st.last_at ? 'Son güncelleme ' + agoTr(st.last_at) : 'Henüz güncellenmedi'}</span>${st.can_run ? `<button class="btn p" onclick="A.finRefresh('${focus}',this)" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Güncelleniyor…' : '↻ Paraşüt’ten güncelle'}</button>` : ''}`;
}
A.finRefresh = async (focus, btn) => {
  btn.disabled = true; btn.textContent = 'Güncelleniyor…'; const lab = btn.parentElement.querySelector('.fsl'); if (lab) lab.textContent = `${FIN_LABEL[focus] || 'Finans'} önce, sonra tüm finans alanı güncelleniyor…`;
  try {
    const r = await api('/finance/refresh', { body: { focus } });
    const inv = r.steps.find((x) => x.key === 'invoices'), cash = r.steps.find((x) => x.key === 'cash');
    const parts = [inv?.ok ? `${inv.invoices} fatura, ${inv.contacts} cari${inv.cancelled ? `, ${inv.cancelled} iptal` : ''}` : null, cash?.ok ? `${cash.transactions} banka hareketi${cash.auto_paid ? `, ${cash.auto_paid} influencer ödemesi “Ödendi”` : ''}` : null].filter(Boolean);
    const errs = r.steps.filter((x) => !x.ok).map((x) => `${x.label}: ${x.error}`);
    toast(`Tüm finans güncellendi · ${parts.join(' · ')}${errs.length ? ' · Sorun: ' + errs.join('; ') : ''}`, errs.length ? 10000 : 6000);
    route();
  } catch (e) { if (btn.isConnected) { btn.disabled = false; btn.textContent = '↻ Paraşüt’ten güncelle'; if (lab) lab.textContent = 'Güncellenemedi'; } throw e; }
};
A.parasutSync = async () => { const r = await api('/parasut/sync', { body: {} }); toast(`Eşitlendi: ${r.contacts} cari, ${r.invoices} fatura${r.cancelled ? ` · ${r.cancelled} iptal edilmiş fatura ayrıldı` : ''}`, r.cancelled ? 8000 : undefined); route(); };
A.parasutSyncAll = async (btn) => {
  if (!confirm('Paraşüt’teki tüm cari ve satış faturası geçmişi çekilecek. Kayıt sayısına göre birkaç dakika sürebilir. Başlatılsın mı?')) return;
  if (btn) { btn.disabled = true; btn.textContent = 'Geçmiş çekiliyor…'; }
  try {
    const r = await api('/parasut/sync', { body: { full: true } });
    toast(`Tüm geçmiş çekildi: ${r.contacts} cari, ${r.invoices} fatura${r.oldest_invoice ? ` (en eski: ${new Date(r.oldest_invoice).toLocaleDateString('tr-TR')})` : ''}${r.truncated ? ' — sınıra ulaşıldı, tekrar çalıştırın' : ''}`, 8000);
    route();
  } finally { if (btn?.isConnected) { btn.disabled = false; btn.textContent = 'Tüm geçmişi çek'; } }
};
A.parasutMatch = async (e, extId) => { e.preventDefault(); const f = formData(e.target); await api('/parasut/invoices/' + encodeURIComponent(extId) + '/match', { body: { brand_id: f.brand_id ? +f.brand_id : null, campaign_id: +f.campaign_id } }); toast('Fatura eşleştirildi'); route(); };
A.ask = async (q) => { const r = await api('/assistant', { body: { question: q } }); $('#ans').innerHTML = `<div class="card"><b>${esc(r.answer)}</b><div class="muted">Tarih aralığı: ${esc(r.range || '-')} · Para birimi: ${esc(r.currency || '-')} · Kaynak: veritabanı hesaplaması</div><details><summary>Dayanak kayıtlar (${r.basis.length})</summary><pre>${esc(JSON.stringify(r.basis, null, 1))}</pre></details></div>`; };

// ---------- Mail (Gmail salt okunur) ----------
async function mail() {
  const integ = await api('/integrations');
  if (!integ.gmail.connected) {
    return shell('mail', `<h1>Mail</h1><div class="card"><h3>Gmail hesabı bağlı değil</h3><p class="muted">Son 10 mail zincirini görmek, yazışmalardan görev açmak ve yanıt taslaklarını saklamak için Gmail hesabını bağla.</p><a class="btn p" href="#/integrations">Ayarlar › Entegrasyonlar</a></div>`);
  }
  const [data, camps, tri] = await Promise.all([api('/gmail/threads'), api('/campaigns'), api('/gmail/triage').catch(() => ({}))]);
  const newIds = data.threads.filter((t) => !tri[t.id]).map((t) => t.id);
  const TONE = { marka: 'Marka tonu', menajer: 'Menajer tonu', uretici: 'İçerik üreticisi tonu' };
  shell('mail', `<div class="row"><h1 class="grow">Mail · ${esc(data.email)} <span class="pill g">gmail.readonly</span></h1>${integ.ai?.configured && data.threads.length ? `<button class="btn p" onclick='A.mailTriage(this, ${jsAttr(newIds)})' ${newIds.length ? '' : 'disabled'}>${newIds.length ? `Yeni ${newIds.length} maili Claude ile ayıkla` : 'Tüm mailler ayıklandı'}</button>` : ''}<button class="btn" onclick="A.reload()">Yenile</button><a class="btn" href="#/integrations">Entegrasyon ayarları</a></div>
  <p class="muted">Son 10 mail zinciri gösteriliyor. İlk sürümde yalnızca okuma izni (<code>gmail.readonly</code>) kullanılır; yanıt taslakları panelde saklanır, doğrudan mail gönderilmez.</p>
  ${data.threads.length ? data.threads.map((t) => `<div class="card" style="margin-bottom:10px">
    <div class="row"><b class="grow">${esc(t.subject)}</b><span class="pill">${t.message_count} mesaj</span><span class="muted">${esc(t.date)}</span>${can('quote.w') ? `<a class="btn s p" href="#/assistant?thread=${encodeURIComponent(t.id)}">Mailden teklif hazırla</a>` : ''}</div>
    <div class="muted">Gönderen: ${esc(t.from)}</div>
    ${tri[t.id] ? `<div class="triage"><span class="stb ${TRI_CLS[tri[t.id].tur] || 'yok'}">${esc(tri[t.id].tur)}</span> <span class="pill ${tri[t.id].aciliyet === 'yüksek' ? 'r' : ''}">aciliyet: ${esc(tri[t.id].aciliyet)}</span>${tri[t.id].brand_id ? ` <a class="pill" href="#/brand/${tri[t.id].brand_id}">${esc(tri[t.id].marka)}</a>` : tri[t.id].marka ? ` <span class="pill">${esc(tri[t.id].marka)} (panelde yok)</span>` : ''}<div style="margin-top:4px">${esc(tri[t.id].ozet)}</div></div>` : ''}
    <p style="margin:6px 0">${esc(t.snippet)}</p>
    <div class="row">${t.task
      ? `<span class="pill g">Görev açıldı #${t.task.id}: ${esc(t.task.title)}</span>${t.task.campaign_id ? `<a class="btn s" href="#/campaign/${t.task.campaign_id}/tasks">Kampanya görevlerine git</a>` : ''}`
      : can('task.w') ? `<form class="row" onsubmit="A.mailTask(event,'${esc(t.id)}')" style="margin:0"><input name="title" value="${esc(tri[t.id]?.onerilen_gorev || 'Mail: ' + t.subject).slice(0, 120)}" size="28" required>${tri[t.id]?.son_tarih ? `<input type="hidden" name="due_date" value="${esc(tri[t.id].son_tarih)}">` : ''}<select name="campaign_id"><option value="">Kampanya (opsiyonel)</option>${camps.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select><input type="date" name="due_date" value="${new Date().toISOString().slice(0, 10)}"><button class="btn p s">Görev oluştur</button></form>` : '<span class="muted">Görev oluşturma yetkiniz yok</span>'}</div>
    <details style="margin-top:8px"><summary>Yanıt taslakları (${t.drafts.length})</summary>
      ${t.drafts.map((dr) => `<div class="card" style="margin:6px 0;background:var(--surf)"><div class="row"><span class="pill">${esc(TONE[dr.tone] || dr.tone)}</span><span class="muted grow">${new Date(dr.updated_at).toLocaleString('tr-TR')}</span><button class="btn s" onclick="A.delDraft(${dr.id})">Sil</button></div><pre style="white-space:pre-wrap;margin:4px 0;font:inherit">${esc(dr.body)}</pre></div>`).join('')}
      <form onsubmit="A.saveDraft(event,'${esc(t.id)}')" style="margin-top:6px"><input type="hidden" name="subject" value="${esc(t.subject)}"><input type="hidden" name="to_email" value="${esc(t.from)}">
      <div class="row"><select name="tone"><option value="marka">Marka tonu</option><option value="menajer">Menajer tonu</option><option value="uretici">İçerik üreticisi tonu</option></select><span class="muted">Panel içi taslak (gönderilmez)</span></div>
      <textarea name="body" placeholder="Yanıt taslağını yazın…" required></textarea><button class="btn s p" style="margin-top:4px">Taslağı kaydet</button></form>
    </details>
  </div>`).join('') : '<div class="muted">Posta kutusunda mail zinciri bulunamadı.</div>'}`);
}
A.mailTask = async (e, tid) => { e.preventDefault(); const f = formData(e.target); await api('/gmail/threads/' + encodeURIComponent(tid) + '/task', { body: { ...f, campaign_id: f.campaign_id ? +f.campaign_id : null } }); toast('Görev oluşturuldu'); route(); };
A.saveDraft = async (e, tid) => { e.preventDefault(); const f = formData(e.target); await api('/gmail/drafts', { body: { ...f, thread_id: tid } }); toast('Yanıt taslağı kaydedildi'); route(); };
A.delDraft = async (id) => { await api('/gmail/drafts/' + id, { method: 'DELETE' }); toast('Taslak silindi'); route(); };

// ---------- Infy Asistan (Claude veya OpenAI) ----------
const engineLabel = (engine, model, fallback) => engine === 'claude' ? 'Claude · ' + esc(model || '') : engine === 'openai_responses' ? 'OpenAI · ' + esc(model || '') : fallback;
let AS_STATE = null;
let BRIEF_STATE = null;
let AS_TAB = 'brief';
async function assistantPage(brandId, _sub, qs = {}) {
  const tab = (brandId || qs.thread) ? 'quote' : (qs.tab || AS_TAB || 'brief');
  AS_TAB = tab;
  const [brandsL, integ] = await Promise.all([api('/brands'), api('/integrations')]);
  const ai = integ.ai || {};
  const aiStatus = ai.configured
    ? `<span class="pill g">${esc(ai.label || 'Yapay zekâ')} bağlı · ${esc(ai.model || '')}</span>`
    : `<span class="pill r">Yapay zekâ anahtarı tanımlı değil</span>`;

  const tabsHtml = `<div class="tabs">
    <a href="#/assistant?tab=brief" class="${tab === 'brief' ? 'on' : ''}">Brief analiz et</a>
    ${can('quote.w') ? `<a href="#/assistant?tab=quote" class="${tab === 'quote' ? 'on' : ''}">Mailden teklif hazırla</a>` : ''}
  </div>`;

  if (tab === 'brief') {
    shell('assistant', `<div class="row"><h1 class="grow">Infy Asistan</h1>${aiStatus}</div>${tabsHtml}
    ${!ai.configured ? '<div class="warn">Yapay zekâ anahtarı henüz sunucuda tanımlı değil. <code>.env.local</code> dosyasına <code>ANTHROPIC_API_KEY</code> (Claude) ekleyip paneli yeniden başlattığında <b>Brief analiz et</b> Claude ile çalışır.</div>' : ''}
    <form class="card" id="baf">
      <label style="display:block"><span class="muted">Marka maili veya brief metni</span>
        <textarea name="brief_text" rows="6" placeholder="Markadan gelen maili veya brief metnini buraya yapıştırın…" required>${esc(BRIEF_STATE?._input || '')}</textarea>
      </label>
      <div class="row" style="margin-top:8px">
        <button class="btn p" id="bago">Brief analiz et</button>
        <button type="button" class="btn s" onclick="document.querySelector('#baf textarea').value='Merhaba, yeni sezon kampanyamız için 5 Instagram Reels ve 3 Story talep ediyoruz. 6 aylık Meta reklam kullanım hakkı da olsun. Bütçemiz henüz net değil, önerinizi bekliyoruz.'">Örnek brief doldur</button>
      </div>
    </form>
    <div id="baerr"></div>
    <div id="bares"></div>`);
    if (BRIEF_STATE?.analysis) renderBriefAnalysis();
    $('#baf').onsubmit = async (e) => {
      e.preventDefault();
      const f = formData(e.target);
      const btn = $('#bago'); btn.disabled = true; btn.textContent = 'Analiz ediliyor…';
      $('#baerr').innerHTML = '';
      try {
        const r = await api('/assistant/analyze-brief', { body: { brief_text: f.brief_text } });
        BRIEF_STATE = { ...r, _input: f.brief_text };
        renderBriefAnalysis();
      } catch (err) {
        $('#baerr').innerHTML = `<div class="warn" style="background:#ffe0e0;border-color:#f5a5a5"><b>Analiz yapılamadı:</b> ${esc(err.message || 'Bağlantı veya servis hatası')}</div>`;
      } finally { btn.disabled = false; btn.textContent = 'Brief analiz et'; }
    };
    return;
  }

  if (!can('quote.w')) return shell('assistant', `<h1>Infy Asistan</h1>${tabsHtml}<div class="warn">Teklif hazırlama yetkiniz yok.</div>`);
  let threads = [];
  if (integ.gmail.connected) {
    try { threads = (await api('/gmail/threads')).threads || []; } catch { threads = []; }
  }
  const selBrand = brandId || AS_STATE?.brand?.id || brandsL[0]?.id || '';
  const selThread = qs.thread || '';

  shell('assistant', `<div class="row"><h1 class="grow">Infy Asistan</h1>${aiStatus}</div>${tabsHtml}
  <form class="card" id="asf">
    <div class="form">
      <label>Marka<select name="brand_id" required><option value="">Marka seçin…</option>${brandsL.map((b) => `<option value="${b.id}" ${String(b.id) === String(selBrand) ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
      ${integ.gmail.connected ? `<label>Gmail yazışması (opsiyonel)<select name="thread_id"><option value="">— Brief metni yapıştıracağım —</option>${threads.map((t) => `<option value="${esc(t.id)}" ${t.id === selThread ? 'selected' : ''}>${esc(t.subject)} (${esc(t.from)})</option>`).join('')}</select></label>` : `<div class="muted" style="align-self:end">Gmail bağlı değil — brief metnini aşağıya yapıştırarak aynı akışı kullanabilirsin.</div>`}
    </div>
    <label style="display:block;margin-top:8px"><span class="muted">Marka maili / brief metni (Gmail seçilmediyse)</span>
      <textarea name="brief_text" rows="5" placeholder="Örn: Merhaba, İstanbul'da gastronomi alanında 5 Reels ve 6 aylık Meta reklam kullanım hakkı istiyoruz. Collab paylaşım da olsun. Hedef kitle 25-40 yaş.">${esc(AS_STATE?._input_text || BRIEF_STATE?._input || '')}</textarea>
    </label>
    <div class="row" style="margin-top:8px">
      <button class="btn p" id="asgo">Analiz et ve teklif önerisi çıkar</button>
      <button type="button" class="btn s" onclick="document.querySelector('#asf textarea').value='Merhaba, yeni menü lansmanımız için İstanbul odaklı 5 Reels ve 6 aylık Meta reklam kullanım hakkı talep ediyoruz. Collab paylaşım da eklenebilir.'">Örnek brief doldur</button>
    </div>
  </form>
  <div id="aserr"></div>
  <div id="asres"></div>`);

  if (AS_STATE) renderAssistantResult();
  $('#asf').onsubmit = async (e) => {
    e.preventDefault();
    const f = formData(e.target);
    const btn = $('#asgo'); btn.disabled = true; btn.textContent = 'Analiz ediliyor…';
    $('#aserr').innerHTML = '';
    try {
      const r = await api('/assistant/mail-to-quote/analyze', { body: { brand_id: f.brand_id ? +f.brand_id : null, thread_id: f.thread_id || null, brief_text: f.brief_text } });
      AS_STATE = { ...r, _input_text: f.brief_text, _brand_id: f.brand_id ? +f.brand_id : null, _thread_id: f.thread_id || null };
      renderAssistantResult();
    } catch (err) {
      $('#aserr').innerHTML = `<div class="warn" style="background:#ffe0e0;border-color:#f5a5a5"><b>İşlem başarısız:</b> ${esc(err.message || 'Bağlantı veya servis hatası')}</div>`;
    } finally { btn.disabled = false; btn.textContent = 'Analiz et ve teklif önerisi çıkar'; }
  };
}

function renderBriefAnalysis() {
  const R = BRIEF_STATE; const el = $('#bares'); if (!R?.analysis || !el) return;
  const a = R.analysis;
  const val = (v) => esc(v && String(v).trim() ? v : 'Belirtilmedi');
  const contents = (a.requested_contents || []).length ? a.requested_contents : ['Belirtilmedi'];
  el.innerHTML = `<div class="row" style="margin-top:12px"><h2 class="grow" style="margin:0">Brief analizi</h2><span class="pill g">${engineLabel(R.engine, R.model, 'Yapay zekâ · ' + esc(R.model))}</span>${can('quote.w') ? `<a class="btn s" href="#/assistant?tab=quote">Bu brief ile teklif hazırla →</a>` : ''}</div>
  ${a.summary && a.summary !== 'Belirtilmedi' ? `<p class="muted">${esc(a.summary)}</p>` : ''}
  <div class="cards" style="margin-top:8px">
    <div class="card"><h3>Talep edilen içerikler</h3>${contents.map((c) => `<div><span class="pill">${esc(c)}</span></div>`).join('')}</div>
    <div class="card"><h3>Bütçe</h3><p><b>${val(a.budget)}</b></p></div>
    <div class="card"><h3>Teslim tarihi</h3><p><b>${val(a.deadline)}</b></p></div>
    <div class="card"><h3>Reklam kullanım hakları</h3><p><b>${val(a.ad_usage_rights)}</b></p></div>
  </div>
  <div class="card" style="margin-top:10px">
    <h3>Markaya sorulacak sorular <span class="pill">${(a.questions_for_brand || []).length}</span></h3>
    ${(a.questions_for_brand || []).length ? `<ol>${a.questions_for_brand.map((q) => `<li>${esc(q)}</li>`).join('')}</ol>` : '<div class="muted">Ek soru tespit edilmedi.</div>'}
  </div>`;
}

function renderAssistantResult() {
  const R = AS_STATE; const el = $('#asres'); if (!R || !el) return;
  const b = R.brief || {}; const T = R.totals; const c = T.currency || 'TRY'; const sc = can('inf.cost');
  const selSet = new Set(R.selected_ids || []);
  el.innerHTML = `
  <div class="row" style="margin-top:14px">
    <h2 class="grow" style="margin:0">Analiz sonucu</h2>
    <span class="pill ${R.quote_status === 'Fiyat teyidi bekliyor' ? 'w' : 'g'}">Durum: ${esc(R.quote_status)}</span>
    <span class="pill">${engineLabel(R.engine, R.model, 'Yerel ayrıştırıcı (yapay zekâ anahtarı tanımlı değil)')}</span>
  </div>

  <div class="cards" style="margin-top:8px">
    <div class="card">
      <h3>Çıkarılan brief</h3>
      <div><b>Marka:</b> ${esc(R.brand?.name || b.brand_name || 'Belirtilmedi')}</div>
      <div><b>Hedef kitle:</b> ${esc(b.target_audience || 'Belirtilmedi')}</div>
      <div><b>Şehir:</b> ${esc(b.city || 'Belirtilmedi')}</div>
      <div><b>Bütçe:</b> ${b.budget ? money(b.budget, b.currency) : 'Belirtilmedi'}</div>
      <div><b>Teslim tarihi:</b> ${esc(b.deadline || 'Belirtilmedi')}</div>
      <div><b>İçerikler:</b> ${(b.deliverables || []).map((d) => `<span class="pill">${d.qty} ${ITEMS[d.item_type] || d.item_type}</span>`).join(' ') || '—'}</div>
      <div><b>Collab:</b> ${b.collab_requested ? 'Evet' : 'Belirtilmedi'} · <b>Reklam kullanım hakkı:</b> ${b.ad_usage_requested ? `${b.ad_usage_months || '?'} ay ${esc(b.ad_usage_platform || '')}` : 'Hayır'}</div>
    </div>
    <div class="card">
      <h3>Markaya sorulacaklar <span class="pill">${(R.questions_for_brand || []).length}</span></h3>
      ${(R.questions_for_brand || []).length ? `<ul>${R.questions_for_brand.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>` : '<div class="muted">Belirsiz bir alan tespit edilmedi.</div>'}
    </div>
    <div class="card" style="${R.price_confirmations.length ? 'background:#fff7e6;border-color:#ffe2a8' : ''}">
      <h3>Fiyat teyidi listesi <span class="pill ${R.price_confirmations.length ? 'r' : 'g'}">${R.price_confirmations.length}</span></h3>
      ${R.price_confirmations.length ? `<ul>${R.price_confirmations.map((x) => `<li>${esc(x.reason)}</li>`).join('')}</ul>` : '<div class="muted">Seçili adayların tüm hizmet fiyatları güncel ve mevcut.</div>'}
    </div>
  </div>

  <h2>Uygun influencer adayları (seçimi değiştirebilirsin)</h2>
  <div class="scroll"><table>
    <tr><th>Seç</th><th>Üretici</th><th>Gerekçe</th><th>Hizmet fiyatları ve tarihleri</th></tr>
    ${R.candidates.map((cand) => `<tr>
      <td><input type="checkbox" ${selSet.has(cand.id) ? 'checked' : ''} onchange="A.asToggle(${cand.id},this.checked)"></td>
      <td><a href="#/influencer/${cand.id}">${esc(cand.name)}</a><div class="muted">${esc(cand.city)} · ${esc(cand.categories)}</div></td>
      <td>${esc(cand.reason)}</td>
      <td>${cand.services.map((s) => `<div><b>${esc(s.label)}:</b> ${s.missing ? '<span class="pill r">Eksik — teyit gerekir</span>' : `${money(s.sell_price, s.currency)}${s.buy_price != null ? ` <span class="muted">(alış ${money(s.buy_price, s.currency)})</span>` : ''} <span class="muted">· tarih ${esc(s.price_date)}${s.valid_until ? ', geçerlilik ' + esc(s.valid_until) : ''}</span>`}</div>`).join('')}</td>
    </tr>`).join('')}
  </table></div>

  <h2>Finans özeti (mevcut panel hesaplaması)</h2>
  <div class="kpi">
    <div>KDV hariç satış<b>${money(T.net, c)}</b></div>
    <div>KDV<b>${money(T.vat, c)}</b></div>
    <div>Genel toplam<b>${money(T.total, c)}</b></div>
    ${sc ? `<div>Influencer maliyeti (iç)<b>${money(T.cost, c)}</b></div><div>Beklenen brüt kâr (iç)<b>${money(T.gross_profit, c)}</b></div><div>Brüt marj (iç)<b>${T.gross_margin == null ? 'Hesaplanamaz' : '%' + T.gross_margin}</b></div>` : ''}
  </div>

  <h2>Teklif satırları önizlemesi</h2>
  <p class="muted">Müşteri çıktısında yalnızca satış fiyatı ve kapsam yer alır; alış fiyatı ve iç marj dışa aktarılmaz.</p>
  <table><tr><th>Üretici</th><th>Hizmet</th><th class="n">Adet</th><th class="n">Birim satış</th><th class="n">Tutar</th><th>Not</th></tr>
  ${R.lines.map((l) => `<tr><td>${esc(l.influencer)}</td><td>${ITEMS[l.item_type] || l.item_type}</td><td class="n">${l.qty}</td><td class="n">${l.missing_price ? '<span class="pill r">Teyit bekliyor</span>' : money(l.unit_price, c)}</td><td class="n">${money(l.qty * l.unit_price, c)}</td><td class="muted">${esc(l.client_note)}</td></tr>`).join('')}</table>

  <div class="row card" style="margin-top:12px">
    <button class="btn p" onclick="A.asSaveQuote()">Teklif taslağını kaydet</button>
    <button class="btn" onclick="A.asReplyDraft()">Yanıt taslağı hazırla</button>
    <button class="btn" onclick="A.asFollowupTask()">Takip görevi oluştur</button>
    <button class="btn" disabled title="${esc(R.presentation_module?.note || '')}">Sunuma aktar (şablon bekleniyor)</button>
  </div>
  <div id="asout"></div>`;
}
A.asToggle = async (infId, on) => {
  const s = new Set(AS_STATE.selected_ids || []);
  on ? s.add(infId) : s.delete(infId);
  const r = await api('/assistant/mail-to-quote/recalc', { body: { brand_id: AS_STATE._brand_id, brief: AS_STATE.brief, selected_influencer_ids: [...s] } });
  AS_STATE = { ...AS_STATE, ...r };
  renderAssistantResult();
};
A.asSaveQuote = async () => {
  const r = await api('/assistant/mail-to-quote/save-quote', { body: { brand_id: AS_STATE._brand_id, brief: AS_STATE.brief, selected_influencer_ids: AS_STATE.selected_ids } });
  toast(`Teklif kaydedildi (${r.status})`);
  location.hash = '#/quote/' + r.quote_id;
};
A.asReplyDraft = async () => {
  const r = await api('/assistant/mail-to-quote/reply-draft', { body: { brand_id: AS_STATE._brand_id, thread_id: AS_STATE._thread_id, brief: AS_STATE.brief, price_confirmations: AS_STATE.price_confirmations } });
  toast('Yanıt taslağı panelde kaydedildi');
  $('#asout').innerHTML = `<div class="card"><h3>Hazırlanan yanıt taslağı <span class="pill w">Gönderim kullanıcı onayı gerektirir</span></h3><textarea rows="8">${esc(r.body)}</textarea><p class="muted">${esc(r.note)}</p></div>`;
};
A.asFollowupTask = async () => {
  const r = await api('/assistant/mail-to-quote/followup-task', { body: { brand_id: AS_STATE._brand_id, price_confirmations: AS_STATE.price_confirmations, questions_for_brand: AS_STATE.questions_for_brand } });
  toast(`Takip görevi oluşturuldu (${r.subitems_created} alt madde)`);
  $('#asout').innerHTML = `<div class="card" style="background:#dff5e3">Takip görevi (#${r.task_id}) ve ${r.subitems_created} alt madde eklendi. <a class="btn s" href="#/tasks">Yapılacaklar panosunda aç</a></div>`;
};

async function integrations(_id, _sub, qs = {}) {
  const [d, ct] = await Promise.all([api('/integrations'), api('/canva/templates')]);
  const g = d.gmail; const p = d.parasut;
  const N = { meta: 'Meta Ads (Marketing API)', outlook: 'Outlook' };
  const CANVA_DOCS = [['presentation', 'Influencer sunumu şablonu'], ['quote', 'Fiyat teklifi şablonu'], ['report', 'Kampanya sonuç raporu şablonu']];
  const banners = [
    qs.gmail === 'connected' ? '<div class="card" style="background:#dff5e3;margin-bottom:10px"><b>Gmail hesabı bağlandı.</b> Artık Mail ekranından son 10 zinciri görebilirsin.</div>' : '',
    qs.gmail === 'error' ? `<div class="warn"><b>Gmail bağlantısı tamamlanamadı:</b> ${esc(qs.msg || 'Bilinmeyen hata')}</div>` : '',
    qs.parasut === 'connected' ? '<div class="card" style="background:#dff5e3;margin-bottom:10px"><b>Paraşüt firması bağlandı.</b> Finans ekranından cari ve satış faturalarını eşitleyebilirsin.</div>' : '',
    qs.parasut === 'error' ? `<div class="warn"><b>Paraşüt bağlantısı tamamlanamadı:</b> ${esc(qs.msg || 'Bilinmeyen hata')}</div>` : '',
    qs.canva === 'connected' ? '<div class="card" style="background:#e2f3e7;margin-bottom:10px"><b>Canva bağlandı.</b> Şimdi aşağıdaki Canva kartından teklif sunumunda kullanacağın marka şablonunu seç.</div>' : '',
    qs.canva === 'error' ? `<div class="warn"><b>Canva bağlantısı tamamlanamadı:</b> ${esc(qs.msg || 'Bilinmeyen hata')}</div>` : '',
    qs.meta === 'connected' ? '<div class="card" style="background:#e2f3e7;margin-bottom:10px"><b>Meta bağlandı.</b> Influencer havuzunda “Meta’da üretici bul” ve profillerde “↻ Meta’dan güncelle” artık çalışır.</div>' : '',
    qs.meta === 'nopage' ? '<div class="warn"><b>Meta bağlandı ama Instagram işletme hesabına bağlı bir Facebook sayfası bulunamadı.</b> Infy’ın Instagram hesabı işletme hesabı olmalı ve bir Facebook sayfasına bağlı olmalı; Facebook giriş ekranında o sayfayı seçip yeniden bağlanın.</div>' : '',
    qs.meta === 'error' ? `<div class="warn"><b>Meta bağlantısı tamamlanamadı:</b> ${esc(qs.msg || 'Bilinmeyen hata')}</div>` : '',
  ].join('');
  shell('integrations', `<h1>Ayarlar › Entegrasyonlar</h1>${banners}
  <h2>Canva şablonlarım</h2>
  <form class="card" id="ctf" style="margin-bottom:16px">
    <p class="muted" style="margin-top:0">Influencer sunumu, fiyat teklifi ve kampanya sonuç raporu için kullandığın Canva şablon bağlantılarını buraya bir kez kaydet. Kampanya içindeki “Canva dosyaları” alanından tek tıkla açılır.</p>
    <div class="form">
      ${CANVA_DOCS.map(([k, label]) => `<label>${label}<input name="${k}" type="url" placeholder="https://www.canva.com/design/..." value="${esc(ct[k]?.url || '')}">${ct[k]?.url ? `<a class="muted" href="${esc(safeUrl(ct[k].url))}" target="_blank" rel="noopener">Canva’da aç ↗</a>` : ''}</label>`).join('')}
    </div>
    <div class="row" style="margin-top:10px"><button class="btn p">Şablonları kaydet</button></div>
  </form>
  <h2>Entegrasyonlar</h2>
  <div id="canvatpl"></div>
  <div class="cards">
    ${d.ai ? aiCard(d.ai) : ''}
    ${d.canva ? canvaCard(d.canva) : ''}
    ${d.meta_creators ? metaCard(d.meta_creators) : ''}
    <div class="card">
      <h3>Gmail</h3>
      <span class="pill ${g.connected ? 'g' : g.configured ? 'w' : 'r'}">${esc(g.status)}</span>${g.connected ? ` <span class="pill ${g.can_send ? 'g' : 'w'}">${g.can_send ? 'Gönderme izni var' : 'Yalnız okuma'}</span>` : ''}
      ${g.connected && !g.can_send ? `<div class="warn" style="margin-top:8px">Gelir / Gider’den muhasebe e-postası göndermek için Gmail’i yeniden bağlayın; Google ekranında “e-posta gönderme” izni istenecek. <button class="btn s p" onclick="A.gmailConnect()">Gönderme izniyle yeniden bağla</button></div>` : ''}
      <p class="muted">İzin kapsamı: <code>gmail.readonly</code> + <code>gmail.send</code> (yalnızca panelden sizin onayınızla gönderilen muhasebe e-postaları) · Oturum açmış kullanıcı (${esc(ME.user.name)}) kendi posta kutusuyla eşleşir. Tokenlar sunucuda AES-256-GCM ile şifreli saklanır.</p>
      <p class="muted">Redirect URI: <code>${esc(g.redirect_uri)}</code></p>
      <div class="row">
        ${g.connected
          ? `<a class="btn p" href="#/mail">Mail zincirlerini aç</a><button class="btn" onclick="A.gmailDisconnect()">Bağlantıyı kes</button>`
          : `<button class="btn p" onclick="A.gmailConnect()">Gmail’i bağla</button>`}
      </div>
      ${!g.configured ? `<p class="muted">Gereken ortam değişkenleri: <code>${esc(g.need)}</code></p>` : ''}
    </div>
    <div class="card">
      <h3>Paraşüt <span class="pill">${esc(p.env)}</span></h3>
      <span class="pill ${p.connected ? 'g' : p.configured ? 'w' : 'r'}">${esc(p.status)}</span>
      ${p.connected ? `<div class="muted" style="margin-top:6px">Bağlı firma: <b>${esc(p.company_name || '#' + p.company_id)}</b><br>Son başarılı eşitleme: ${p.last_sync_at ? new Date(p.last_sync_at).toLocaleString('tr-TR') : 'Henüz eşitlenmedi'}</div>` : ''}
      ${p.last_error ? `<div class="warn" style="margin-top:6px">Hata: ${esc(p.last_error)}</div>` : ''}
      <p class="muted">Akış: OAuth 2.0 Authorization Code + PKCE (S256), <code>state</code> ve <code>offline_access</code>. Tokenlar sunucuda şifreli saklanır.</p>
      <p class="muted">Redirect URI: <code>${esc(p.redirect_uri)}</code></p>
      <div class="row">
        ${p.connected
          ? `${can('finance.w') ? `<button class="btn p" onclick="A.parasutSync()">Şimdi eşitle</button><button class="btn" onclick="A.parasutSyncAll(this)">Tüm geçmişi çek</button>` : ''}<a class="btn" href="#/finance">Finans’ta gör</a>${can('integration.w') ? `<button class="btn" onclick="A.parasutDisconnect()">Bağlantıyı kes</button>` : ''}`
          : can('integration.w') ? `<button class="btn p" onclick="A.parasutConnect()">Paraşüt’ü bağla</button>` : '<span class="muted">Bağlantı yetkisi: Ajans sahibi / Finans</span>'}
      </div>
      ${!p.configured ? `<p class="muted">Gereken ortam değişkenleri: <code>${esc(p.need)}</code></p>` : ''}
    </div>
    ${Object.entries(N).map(([k, title]) => `<div class="card"><h3>${title}</h3><span class="pill ${/bağlı değil|yüklenmedi/.test(d[k].status) ? 'r' : 'w'}">${esc(d[k].status)}</span><p class="muted">Gerekenler: ${esc(d[k].need)}</p></div>`).join('')}
  </div>
  <div class="warn">Gizli anahtarlar ve OAuth tokenları yalnızca sunucuda tutulur; tarayıcıya gönderilmez.</div>`);
  $('#ctf') && ($('#ctf').onsubmit = async (e) => { e.preventDefault(); await api('/canva/templates', { method: 'PUT', body: formData(e.target) }); toast('Canva şablonları kaydedildi'); route(); });
}
// Infy Asistan (Claude): ajans sahibi API anahtarını buradan girer; anahtar sunucuda şifreli saklanır, tarayıcıya geri gelmez
function aiCard(a) {
  const own = ME.user.role === 'owner';
  const src = a.key_source === 'sunucu' ? 'Sunucu ayarındaki anahtar kullanılıyor (panel.env).' : a.key_source === 'panel' ? `Panelden girilen anahtar kullanılıyor (…${esc(a.panel_key?.last4 || '')}, ${esc(new Date(a.panel_key?.updated_at).toLocaleDateString('tr-TR'))}).` : '';
  return `<div class="card" id="aicard"><h3>Infy Asistan (yapay zekâ)</h3>
  <span class="pill ${a.configured ? 'g' : 'r'}">${esc(a.status)}</span>
  ${src ? `<p class="muted" style="margin:8px 0 0">${src}</p>` : ''}
  ${a.forced_off ? '<div class="warn" style="margin-top:8px">Sunucuda <code>AI_PROVIDER=none</code> ayarlı; anahtar girilse de yapay zekâ kapalı kalır.</div>' : ''}
  <p class="muted">Sabah notu, Infy’ye sor, brief ve mail analizi, teklif kontrolü, rapor yorumları ve ekran görüntüsünden metrik okuma Claude ile çalışır. Claude’a alış fiyatı, marj ve iç notlar gönderilmez.</p>
  <div class="row">${a.configured ? '<button type="button" class="btn" onclick="A.aiTest(this)">Bağlantıyı test et</button>' : ''}${own && a.panel_key ? '<button type="button" class="btn" onclick="A.aiKeyDel()">Panel anahtarını kaldır</button>' : ''}</div>
  ${own ? `<details ${a.configured ? '' : 'open'} style="margin-top:10px"><summary>${a.panel_key ? 'Anahtarı değiştir' : 'Claude API anahtarını gir'}</summary>
    <form id="aikf" autocomplete="off" style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
      <p class="muted" style="margin:0">Claude Console › <b>API keys</b> › <b>Create key</b> ile oluşturduğun, <code>sk-ant-</code> ile başlayan anahtarı yapıştır. Kaydetmeden önce Claude’a küçük bir deneme isteği gönderilir; geçersiz anahtar kaydedilmez.</p>
      <label>API anahtarı<input type="password" name="key" required autocomplete="off" spellcheck="false" placeholder="sk-ant-…"></label>
      <label>Panel şifren (onay için)<input type="password" name="password" required autocomplete="current-password"></label>
      <div class="row" style="margin:0"><button class="btn p">Kaydet ve test et</button></div>
    </form></details>` : (a.configured ? '' : '<p class="muted">Anahtarı ajans sahibi bu karttan girer.</p>')}
  </div>`;
}
A.aiTest = async (btn) => {
  btn.disabled = true; const t = btn.textContent; btn.textContent = 'Test ediliyor…';
  try { const r = await api('/settings/ai-test', { body: {} }); toast(`✓ Claude yanıt verdi (${r.model}, ${(r.ms / 1000).toFixed(1)} sn)`, 6000); }
  catch { /* hata mesajı api() ile gösterildi */ } finally { btn.disabled = false; btn.textContent = t; }
};
A.aiKeyDel = async () => {
  if (!confirm('Panelden girilen Claude API anahtarı silinecek. Sunucu ayarında anahtar yoksa yapay zekâ özellikleri kapanır. Devam edilsin mi?')) return;
  await api('/settings/ai-key', { method: 'DELETE' }); toast('Anahtar kaldırıldı'); route();
};
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'aikf') return; e.preventDefault();
  const f = e.target; const btn = f.querySelector('button'); btn.disabled = true; btn.textContent = 'Claude’a bağlanılıyor…';
  try {
    const r = await api('/settings/ai-key', { method: 'PUT', body: { key: f.key.value.trim(), password: f.password.value } });
    f.reset();
    if (r.warning) toast('Anahtar kaydedildi, ancak deneme isteği başarısız: ' + r.warning, 12000);
    else toast(`✓ Anahtar kaydedildi; Claude yanıt verdi (${r.test.model})` + (r.active_source === 'sunucu' ? ' · Not: sunucu ayarındaki anahtar öncelikli' : ''), 8000);
    route();
  } catch { btn.disabled = false; btn.textContent = 'Kaydet ve test et'; f.password.value = ''; }
});
// Meta · Instagram üretici pazar yeri (lib/meta_creators.js)
function metaCard(m) {
  const W = can('integration.w');
  return `<div class="card"><h3>Meta · Instagram üretici pazar yeri</h3>
  <span class="pill ${m.ready ? 'g' : m.configured ? 'w' : 'r'}">${esc(m.status)}</span>
  ${m.connected ? `<div class="muted" style="margin-top:6px">Facebook hesabı: <b>${esc(m.user_name || '—')}</b>${m.last_ok_at ? ` · son başarılı sorgu ${esc(new Date(m.last_ok_at).toLocaleString('tr-TR'))}` : ''}</div>` : ''}
  ${m.connected && m.pages.length > 1 && W ? `<label style="margin-top:8px;display:block">Kullanılan Instagram işletme hesabı <select onchange="A.metaPage(this.value)">${m.pages.map((p) => `<option value="${esc(p.id)}" ${p.id === m.page_id ? 'selected' : ''}>${esc(p.name)} · @${esc(p.ig_username || '?')}</option>`).join('')}</select></label>` : ''}
  ${m.connected && !m.ready ? '<div class="warn" style="margin-top:8px">Facebook hesabında Instagram işletme hesabına bağlı bir sayfa bulunamadı. Infy’ın Instagram hesabını işletme hesabına çevirip bir Facebook sayfasına bağlayın, sonra yeniden bağlanın.</div>' : ''}
  ${m.missing?.length ? `<div class="warn" style="margin-top:8px">Girişte verilmeyen izin: ${m.missing.map((x) => `<code>${esc(x)}</code>`).join(', ')}. Yeniden bağlanırken Facebook ekranında tüm izinleri açık bırakın.</div>` : ''}
  ${m.last_error ? `<div class="warn" style="margin-top:8px">Son hata: ${esc(m.last_error)}</div>` : ''}
  <p class="muted">Üretici arama; takipçi, Reels etkileşim ve hook oranı, aylık izlenme/erişim, etkileşen kitlenin cinsiyet, yaş, ülke ve şehir dağılımı. Meta uygulaması <code>instagram_creator_marketplace_discovery</code> için Gelişmiş erişim (App Review) alana kadar Meta yalnızca <b>test verisi</b> döndürür. Tokenlar sunucuda şifreli saklanır.</p>
  <p class="muted">Geçerli OAuth yönlendirme adresi: <code>${esc(m.redirect_uri)}</code></p>
  <div class="row">${m.connected ? `${m.ready ? '<a class="btn p" href="#/influencers/meta">Üretici bul</a>' : ''}${m.ready && W ? '<button class="btn" onclick="A.metaTest(this)">Bağlantıyı test et</button>' : ''}${W ? '<button class="btn" onclick="A.metaConnect()">Yeniden bağlan</button><button class="btn" onclick="A.metaDisconnect()">Bağlantıyı kes</button>' : ''}` : W ? (m.configured ? '<button class="btn p" onclick="A.metaConnect()">Meta’ya bağlan</button>' : '') : '<span class="muted">Bağlantı yetkisi: Ajans sahibi / Finans</span>'}</div>
  ${!m.configured ? `<p class="muted">Gereken ortam değişkenleri: <code>${esc(m.need)}</code></p>` : ''}</div>`;
}
A.metaConnect = async () => { const r = await api('/integrations/meta/connect', { body: {} }); location.href = r.url; };
A.metaDisconnect = async () => { if (confirm('Meta bağlantısı kesilecek ve saklanan tokenlar silinecek. Profillerdeki Meta verileri kalır. Devam edilsin mi?')) { await api('/integrations/meta/disconnect', { body: {} }); toast('Meta bağlantısı kesildi'); route(); } };
A.metaTest = async (btn) => {
  btn.disabled = true; btn.textContent = 'Test ediliyor…';
  try { const r = await api('/integrations/meta/test', { body: {} }); toast(r.checks.map((c) => `${c.ok ? '✓' : '✗'} ${c.label}${c.ok ? '' : ': ' + c.detail}`).join(' · '), 12000); }
  catch (e) { toast(e.message, 9000); }
  btn.disabled = false; btn.textContent = 'Bağlantıyı test et';
};
A.metaPage = async (id) => { await api('/integrations/meta/page', { method: 'PUT', body: { page_id: id } }); toast('Instagram işletme hesabı değiştirildi'); route(); };
const META_AGE = { u18: '18 altı', '18_24': '18-24', '25_34': '25-34', '35_44': '35-44', '45p': '45+' };
const META_BADGE = { partnership_ads: 'Ortaklık reklamı', branded_content: 'Markalı içerik', strong_hooks: 'Güçlü giriş', engaging_reels: 'Etkileyici Reels', responsive: 'Hızlı yanıt' };
const badgeTxt = (b) => { const k = String(typeof b === 'string' ? b : b?.name || b?.type || b?.id || '').toLowerCase().replace(/[\s-]+/g, '_'); return META_BADGE[k] || (typeof b === 'string' ? b : b?.name || b?.type || ''); };
const pctTr = (v) => (v == null ? '—' : '%' + Number(v).toLocaleString('tr-TR', { maximumFractionDigits: 2 }));
// Elle girilen istatistikler (accounts.manual, demographics.manual) Meta görünümlerine de yansır; Meta'nın vermediği alanı doldurur, elle girilen Meta'nınkinin önüne geçer
const manOf = (a) => { try { return JSON.parse(a?.manual || '{}') || {}; } catch { return {}; } };
const demoOf = (i) => { try { return typeof i.demographics === 'string' ? JSON.parse(i.demographics || '{}') || {} : i.demographics || {}; } catch { return {}; } };
function withManual(d, a, demo) {
  const m = manOf(a), dm = demo?.manual || {}; const o = { ...d }; const el = [];
  if (m.er || (o.interaction_rate == null && a.er != null)) { o.interaction_rate = a.er; if (m.er) el.push('etkileşim oranı'); }
  if (m.avg_views || (o.avg_views == null && a.avg_views != null)) { o.avg_views = a.avg_views; if (m.avg_views) el.push('ort. izlenme'); }
  if (m.followers) { o.followers = a.followers; el.push('takipçi'); }
  if (dm.gender || (!o.gender && demo?.gender)) { o.gender = demo.gender; if (dm.gender) el.push('kitle cinsiyeti'); }
  if (dm.age || (!o.age && demo?.age)) { o.age = demo.age; if (dm.age) el.push('kitle yaşı'); }
  o._elle = el; return o;
}
const elleNote = (d) => d?._elle?.length ? `<div class="muted" style="margin:4px 0"><span class="pill">elle</span> Elle girilen: ${esc(d._elle.join(', '))} (Meta bu alanı verirse güncellenir)</div>` : '';
function metaProfileCard(i, ms) {
  const igs = i.accounts.filter((a) => a.platform === 'instagram'); if (!igs.length) return '';
  const dmo = demoOf(i); const md = igs.map((a) => { try { return a.meta_data ? withManual({ ...JSON.parse(a.meta_data), handle: a.handle }, a, dmo) : null; } catch { return null; } }).filter(Boolean);
  if (!md.length && !ms?.ready && !can('inf.w')) return '';
  const btn = (ms?.ready && can('inf.w') ? `<button class="btn s p" id="metaRefB" onclick="A.metaRefresh(${i.id})">↻ Meta’dan güncelle</button>` : '') + (can('inf.w') ? ` <button class="btn s" onclick="A.manualStats(${i.id})" title="Meta’nın vermediği takipçi, izlenme, etkileşim ve yaş/cinsiyet verisini elle gir">✎ Elle gir</button>` : '');
  if (!md.length) return `<div class="card row"><div class="grow"><b>Meta üretici pazar yeri</b><div class="muted" id="metaMsg">Takipçi, Reels etkileşim oranı, izlenme ve kitle demografisini Meta’dan çek.</div></div>${btn}</div>`;
  return md.map((d, n) => `<div class="card metac"><div class="row"><h3 class="grow" style="margin:0">Meta · @${esc(d.handle)} ${d.verified ? '<span class="pill g">Doğrulanmış</span>' : ''}</h3>${n === 0 ? btn : ''}</div>
    ${elleNote(d)}<div class="muted" ${n === 0 ? 'id="metaMsg"' : ''}>${esc(new Date(d.fetched_at).toLocaleString('tr-TR'))} tarihinde alındı${d.category ? ' · ' + esc(d.category) : ''}${d.country ? ' · ' + esc(d.country) : ''}</div>
    <div class="mstats">${[['Takipçi', numf(d.followers)], ['Reels etkileşim oranı (90 gün)', pctTr(d.interaction_rate)], ['Reels hook oranı (90 gün)', pctTr(d.hook_rate)], ['Ort. izlenme (son videolar)', numf(d.avg_views)], ['Bu ay izlenme', numf(d.views_month)], ['Bu ay erişim', numf(d.reach_month)], ['Bu ay etkileşen hesap', numf(d.engaged_month)]].map(([k, v]) => `<div><span class="muted">${k}</span><b>${v}</b></div>`).join('')}</div>
    ${d.gender || d.age || d.countries?.length || d.cities?.length ? `<p style="margin:10px 0 0"><b>Etkileşen kitle:</b> ${[d.gender ? `%${d.gender.female} kadın, %${d.gender.male} erkek` : '', d.age ? Object.entries(d.age).filter(([, v]) => v > 0).map(([k, v]) => `${META_AGE[k]} %${v}`).join(', ') : '', (d.countries || []).map((c) => `${c.name} %${c.pct}`).join(', '), (d.cities || []).map((c) => `${c.name} %${c.pct}`).join(', ')].filter(Boolean).map((x) => esc(x)).join(' · ')}</p>` : ''}
    ${d.badges?.length ? `<div class="row" style="margin-top:8px">${d.badges.map((b) => `<span class="pill">${esc(badgeTxt(b))}</span>`).join('')}</div>` : ''}
    ${d.partners?.length ? `<p class="muted" style="margin:8px 0 0">Ortaklık yaptığı markalar: ${d.partners.map((x) => esc(x)).join(', ')}</p>` : ''}
    <div class="row" style="margin-top:10px"><a class="btn s" href="#/influencer/${i.id}/meta">Tüm Meta verileri: Reels, dönemler, kırılımlar${(d.media || d.recent)?.length ? ` (${(d.media || d.recent).length} paylaşım)` : ''}</a></div>
  </div>`).join('');
}
// Influencer profili › Meta verileri: Meta üretici pazar yerinden çekilen tüm veriler (accounts.meta_data)
const MT_FOLLOW = { FOLLOWER: 'Takipçi', NON_FOLLOWER: 'Takipçi olmayan', FOLLOWER_COUNT: 'Takipçi', NON_FOLLOWER_COUNT: 'Takipçi olmayan', UNKNOWN: 'Bilinmiyor' };
const MT_MEDIA = { REEL_COUNT: 'Reels', STORY_COUNT: 'Story', POST_COUNT: 'Gönderi', CAROUSEL_COUNT: 'Karusel', LIVE_COUNT: 'Canlı yayın', AD_COUNT: 'Reklam', REEL: 'Reels', REELS: 'Reels', POST: 'Gönderi', FEED: 'Gönderi', STORY: 'Story', CAROUSEL_CONTAINER: 'Karusel', CAROUSEL_ALBUM: 'Karusel', IGTV: 'Video', VIDEO: 'Video', IMAGE: 'Fotoğraf', AD: 'Reklam', LIVE: 'Canlı yayın' };
const mtType = (t) => MT_MEDIA[String(t || '').toUpperCase()] || (t ? String(t) : '—');
const mtDate = (d) => (d ? new Date(d).toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', year: '2-digit' }) : '—');
const MT_PER = [['views', 'İzlenme'], ['reach', 'Erişim'], ['interactions', 'Etkileşim'], ['engaged', 'Etkileşen hesap']];
function mtBars(map, label, isPct) { // yüzde çubukları (yatay); isPct: değerler zaten yüzde (ilk 5 ülke/şehir gibi, toplam 100 olmayabilir)
  const e = Object.entries(map || {}).filter(([, v]) => v > 0); if (!e.length) return '';
  const tot = isPct ? 100 : e.reduce((a, [, v]) => a + v, 0);
  return `<div class="mtbars"><div class="muted mtbl">${esc(label)}</div>${e.sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="mtbar"><span>${esc(k)}</span><div class="mtb"><i style="width:${Math.max(1, (v / tot) * 100).toFixed(1)}%"></i></div><b>%${numf(Math.round((v / tot) * 1000) / 10)}</b><span class="muted">${isPct ? '' : numf(v)}</span></div>`).join('')}</div>`;
}
const mtMap = (m, dict) => (m ? Object.fromEntries(Object.entries(m).map(([k, v]) => [dict[String(k).toUpperCase()] || k, v])) : null);
function mtChart(d, key) { // günlük seri: tek dizi, ince çubuklar, üzerine gelince değer
  const pts = (d.daily?.[key] || []).slice(-14); if (pts.length < 2) return '<p class="muted">Meta bu ölçüm için günlük veri döndürmedi.</p>';
  const W = 640, H = 170, pl = 46, pb = 22, pt = 8, max = Math.max(...pts.map((p) => p.value), 1), bw = (W - pl) / pts.length;
  const y = (v) => pt + (H - pt - pb) * (1 - v / max); const ticks = [0, max / 2, max];
  return `<svg viewBox="0 0 ${W} ${H}" class="mtchart" role="img" aria-label="Son 14 gün günlük ${esc(MT_PER.find((x) => x[0] === key)?.[1] || '')}">
    ${ticks.map((t) => `<line x1="${pl}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${pl - 6}" y="${y(t) + 4}" text-anchor="end">${numf(Math.round(t))}</text>`).join('')}
    ${pts.map((p, n) => { const h = Math.max(1, H - pb - y(p.value)); const x = pl + n * bw + bw * 0.2; return `<g><rect x="${x}" y="${H - pb - h}" width="${bw * 0.6}" height="${h}" rx="3"/><rect x="${pl + n * bw}" y="${pt}" width="${bw}" height="${H - pt - pb}" class="hit"><title>${esc(mtDate(p.date))}: ${numf(p.value)}</title></rect>${n % 2 === 0 || pts.length < 8 ? `<text x="${x + bw * 0.3}" y="${H - 6}" text-anchor="middle">${esc(new Date(p.date).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' }))}</text>` : ''}</g>`; }).join('')}
  </svg>`;
}
// Açıklamasında #reklam, #işbirliği, #sponsor, #tanıtım, #ad, #paidpartnership … ya da “(reklam)” geçen içerik reklamdır (sunucudaki isAdCaption ile aynı)
const adTag = (c) => { if (!c) return false; const s = String(c).replace(/[İı]/g, 'i').toLowerCase(); return /(^|[\s(\[,.;:!?])#(reklam|reklamd[ıi]r|isbirligi|i[sş]birli[gğ]i|i[sş]_?birli[gğ]i|ortakl[ıi]k|sponsor|sponsorlu|sponsored|tanitim|tan[ıi]t[ıi]m|ad|ads|advert|advertisement|paidpartnership|partnership|collab|urunyerlestirme|[uü]r[uü]nyerle[sş]tirme)(?![\wçğıöşü])/.test(s) || /(^|[\s(\[])(reklam|i[sş]\s?birli[gğ]i|sponsorlu i[cç]erik|paid partnership)\s*[)\]]/.test(s); };
function mtMediaTable(list, opts = {}) {
  if (!list?.length) return '<p class="muted">Meta bu bölüm için paylaşım döndürmedi.</p>';
  const st = (() => { try { return JSON.parse(sessionStorage.mtsort || '{}'); } catch { return {}; } })(); const by = st.by || 'date', only = opts.noFilter ? 'all' : st.only || 'reels';
  let rows = list.filter((m) => only === 'all' || /reel|video/i.test(`${m.product_type || ''} ${m.media_type || ''} ${m.type || ''}`));
  rows = [...rows].sort((a, b) => (by === 'date' ? String(b.date || '').localeCompare(String(a.date || '')) : (b[by] ?? -1) - (a[by] ?? -1)));
  const avg = (k) => { const v = rows.map((r) => r[k]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  return `${opts.noFilter ? '' : `<div class="row" style="margin:0 0 8px"><div class="seg">${[['reels', 'Reels'], ['all', 'Tüm paylaşımlar']].map(([k, t]) => `<button class="btn s ${only === k ? 'p' : ''}" onclick="A.mtSort('only','${k}')">${t}</button>`).join('')}</div><span class="grow"></span><label class="muted">Sırala <select onchange="A.mtSort('by',this.value)">${[['date', 'Tarih (yeni)'], ['views', 'İzlenme'], ['er', 'Etkileşim oranı'], ['likes', 'Beğeni'], ['comments', 'Yorum'], ['shares', 'Paylaşım']].map(([k, t]) => `<option value="${k}" ${by === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>`}
  <div class="mtscroll"><table class="mtmedia"><tr><th></th><th>Tarih</th><th>Tür</th>${opts.brand ? '<th>Marka</th>' : ''}<th>Açıklama</th><th class="n">İzlenme</th><th class="n">Beğeni</th><th class="n">Yorum</th><th class="n">Paylaşım</th><th class="n">Etkileşim oranı</th><th></th></tr>
  ${rows.map((m) => `<tr><td>${m.thumb ? `<img src="${esc(safeUrl(m.thumb))}" alt="" loading="lazy" referrerpolicy="no-referrer" class="mtthumb" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'mtthumb ph'}))">` : '<span class="mtthumb ph"></span>'}</td><td>${esc(mtDate(m.date))}</td><td>${esc(mtType(m.product_type || m.type))}${m.ad || adTag(m.caption) ? ' <span class="pill w" title="Açıklamada #reklam / #işbirliği etiketi var">Reklam</span>' : ''}</td>${opts.brand ? `<td>${m.brand ? esc('@' + String(m.brand).replace(/^@/, '')) : '—'}</td>` : ''}<td><div class="mtcap" ${m.caption ? `title="${esc(m.caption)}"` : ''}>${m.caption ? esc(m.caption) : '<span class="muted">—</span>'}</div></td><td class="n"><b>${numf(m.views)}</b></td><td class="n">${numf(m.likes)}</td><td class="n">${numf(m.comments)}</td><td class="n">${numf(m.shares)}</td><td class="n">${m.er != null ? pctTr(m.er) : '—'}</td><td>${m.permalink ? `<a href="${esc(safeUrl(m.permalink))}" target="_blank" rel="noopener">Aç ↗</a>` : ''}</td></tr>`).join('')}
  ${rows.length > 1 && !opts.noAvg ? `<tr class="sum"><td></td><td colspan="${opts.brand ? 4 : 3}">Ortalama (${rows.length} paylaşım)</td>${['views', 'likes', 'comments', 'shares'].map((k, n) => { const a = avg(k); return `<td class="n">${a == null ? '—' : n ? numf(Math.round(a)) : `<b>${numf(Math.round(a))}</b>`}</td>`; }).join('')}<td class="n">${avg('er') != null ? pctTr(Math.round(avg('er') * 100) / 100) : '—'}</td><td></td></tr>` : ''}</table></div>`;
}
A.mtSort = (k, v) => { let st = {}; try { st = JSON.parse(sessionStorage.mtsort || '{}'); } catch {} st[k] = v; sessionStorage.mtsort = JSON.stringify(st); route(); };
A.mtChart = (k) => { sessionStorage.mtchart = k; route(); };
// Değerlendirme: kural tabanlı sinyaller + puan (her zaman) ve yapay zekâ yorumu (anahtar varsa)
const MT_VERDICT = { verimli: ['İş birliği için verimli', 'g'], dikkat: ['Dikkatli değerlendir', 'w'], riskli: ['Riskli', 'r'] };
const MT_LVL = { risk: ['Risk', 'r', '!'], dikkat: ['Dikkat', 'w', '•'], iyi: ['İyi', 'g', '✓'], bilgi: ['Bilgi', '', 'i'] };
const MT_3 = { dusuk: ['Düşük', 'g'], orta: ['Orta', 'w'], yuksek: ['Yüksek', 'r'] };
function mtEvalCard(infId, mi, e) {
  if (!e || e.score == null) return '';
  const v = MT_VERDICT[e.verdict] || ['—', '']; const a = e.ai; const busy = sessionStorage.mtAiBusy === String(infId);
  const aiBtn = mi?.ai && can('inf.w') ? `<button class="btn s ${a ? '' : 'p'}" onclick="A.mtAi(${infId}, ${e.account_id}, this)" ${busy ? 'disabled' : ''}>${busy ? 'Yorum hazırlanıyor…' : a ? '↻ Yeniden yorumla' : 'Yapay zekâ ile yorumla'}</button>` : '';
  return `<div class="card mteval"><div class="row" style="align-items:center;gap:14px">
    <div class="mtscore ${(MT_VERDICT[a?.karar || e.verdict] || v)[1]}" title="Kural tabanlı sinyal puanı (0–100); renk nihai karar"><b>${e.score}</b><span>sinyal puanı</span></div>
    <div class="grow"><h3 style="margin:0">${a ? esc(a.baslik) : 'Değerlendirme'}</h3><div style="margin-top:4px"><span class="pill ${(MT_VERDICT[a?.karar || e.verdict] || v)[1]}">${(MT_VERDICT[a?.karar || e.verdict] || v)[0]}</span>${a ? ` <span class="pill ${MT_3[a.bot_riski]?.[1] || ''}">Bot / satın alma riski: ${MT_3[a.bot_riski]?.[0] || '—'}</span> <span class="pill ${MT_3[a.reklam_yogunlugu]?.[1] || ''}">Reklam yoğunluğu: ${MT_3[a.reklam_yogunlugu]?.[0] || '—'}</span>` : ''}</div></div>${aiBtn}</div>
    ${a ? `<div class="mtai">${a.stale ? '<div class="warn" style="margin:8px 0">Meta verileri bu yorumdan sonra güncellendi; yeniden yorumlatabilirsin.</div>' : ''}
      <p><b>İş birliği:</b> ${esc(a.is_birligi)}</p>
      <p><b>Bot / satın alma:</b> ${esc(a.bot_gerekce)}</p>
      <p><b>Reklam yoğunluğu:</b> ${esc(a.reklam_gerekce)}</p>
      ${a.reklam_yorumu ? `<p class="mtreklam"><b>Reklam içerikleri:</b> ${esc(a.reklam_yorumu)}</p>` : ''}
      <div class="grid2" style="margin-top:6px">${a.guclu?.length ? `<div><b>Güçlü yönler</b><ul>${a.guclu.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}${a.riskler?.length ? `<div><b>Riskler</b><ul>${a.riskler.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</div>
      ${a.oneri ? `<p class="mtoneri"><b>Öneri:</b> ${esc(a.oneri)}</p>` : ''}
      <div class="muted" style="font-size:12px">Yapay zekâ yorumu · ${esc(new Date(a.created_at).toLocaleString('tr-TR'))}</div></div>` : mi?.preview ? '<p class="muted" style="margin:8px 0 0">Havuza eklediğinde yapay zekâ yorumu (bot/satın alma riski, reklam yoğunluğu, iş birliği uygunluğu) kendiliğinden hazırlanır.</p>' : mi?.ai ? '' : '<p class="muted" style="margin:8px 0 0">Yapay zekâ yorumu için Ayarlar › Entegrasyonlar › Infy Asistan kartına Claude API anahtarı girilmeli; aşağıdaki sinyaller anahtarsız da hesaplanır.</p>'}
    <details ${a ? '' : 'open'} style="margin-top:8px"><summary>Sinyaller (${e.signals.length})</summary><ul class="mtsig">${e.signals.map((x) => `<li class="${MT_LVL[x.level]?.[1] || ''}"><span class="mtic">${MT_LVL[x.level]?.[2] || '•'}</span><div><b>${esc(x.title)}</b><div class="muted">${esc(x.text)}</div></div></li>`).join('')}</ul></details>
    <p class="muted" style="font-size:12px;margin:6px 0 0">Meta “bot” ya da “satın alınmış takipçi” verisi vermez; değerlendirme takipçi erişimi, etkileşim, günlük sıçramalar, ülke dağılımı ve markalı içerik sıklığı gibi ölçülebilir sinyallere dayanan bir tahmindir.</p></div>`;
}
A.mtAi = async (infId, accId, btn) => {
  sessionStorage.mtAiBusy = String(infId); if (btn) { btn.disabled = true; btn.textContent = 'Yorum hazırlanıyor…'; }
  try { await api(`/influencers/${infId}/meta-insight`, { body: accId ? { account_id: accId } : {} }); toast('Yapay zekâ yorumu hazır'); }
  catch (e) { toast(e.message || 'Yorum alınamadı', 8000); }
  delete sessionStorage.mtAiBusy; if (location.hash.startsWith(`#/influencer/${infId}`)) route();
};
// ---------- Satış › Marka / profil inceleme ----------
const W_VERDICT = { guclu: ['Güçlü', 'g'], gelistirilmeli: ['Geliştirilmeli', 'w'], zayif: ['Zayıf', 'r'] };
const W_VERIM = { yuksek: ['Yüksek verim', 'g'], orta: ['Orta', 'w'], dusuk: ['Düşük verim', 'r'], belirsiz: ['Belirsiz', ''] };
const canWatch = () => can('brand.w') || can('inf.w');
const igLink = (h) => `<a class="hl" href="https://www.instagram.com/${encodeURIComponent(h)}/" target="_blank" rel="noopener">@${esc(h)}</a>`;
const wJobLine = (j) => (j?.state === 'running' ? `<span class="wjob"><span class="spin" aria-hidden="true"></span>${esc(j.step || 'Veri çekiliyor')}…</span>` : '');
async function watchPage(id) {
  if (id) return watchDetail(id);
  const r = await api('/watch-profiles');
  const running = r.profiles.some((p) => p.job?.state === 'running');
  shell('watch', `<div class="row"><h1 class="grow">Marka / profil inceleme</h1></div>
  <p class="muted" style="max-width:85ch;margin-top:-4px">Rakip, potansiyel müşteri ya da örnek aldığın marka ve profillerin Instagram hesaplarını ekle. “Verisini çek” son paylaşımları, etkileşimi ve markayı etiketleyen influencer içeriklerini çeker, puanlar${r.ai ? ' ve yapay zekâ ile yorumlar' : ''}.</p>
  ${!r.meta ? '<div class="warn" style="margin-bottom:12px">Veri çekmek için Meta bağlantısı gerekli: Ayarlar › Entegrasyonlar › “Meta’ya bağlan”.</div>' : ''}
  ${canWatch() ? `<form class="card wadd" onsubmit="A.wAdd(event)"><h3 style="margin:0 0 8px">Marka / profil ekle</h3><div class="row" style="gap:8px;flex-wrap:wrap"><input name="profile" placeholder="Instagram profil bağlantısı ya da @kullanıcı adı" required autocomplete="off" style="flex:1;min-width:240px"><select name="kind" aria-label="Tür"><option value="marka">Marka</option><option value="profil">Profil</option></select><button class="btn p">Ekle</button></div></form>` : ''}
  <div class="card"><table class="wlist"><tr><th>Marka / profil</th><th>Tür</th><th class="n">Takipçi</th><th class="n">Puan</th><th>Son veri</th><th></th></tr>
  ${r.profiles.map((p) => { const v = W_VERDICT[p.verdict]; return `<tr><td><div class="row" style="gap:10px;align-items:center;flex-wrap:nowrap">${avatar({ photo_url: p.photo_url, name: p.name || p.handle })}<div><a href="#/watch/${p.id}"><b>${esc(p.name || '@' + p.handle)}</b></a><div>${igLink(p.handle)}</div></div></div></td>
    <td>${p.kind === 'profil' ? 'Profil' : 'Marka'}</td><td class="n">${p.followers != null ? numf(p.followers) : '—'}</td>
    <td class="n">${p.score != null ? `<span class="pill ${v?.[1] || ''}" title="${esc(v?.[0] || '')}">${p.score}</span>` : '—'}</td>
    <td>${p.job?.state === 'running' ? wJobLine(p.job) : p.meta_at ? `${esc(new Date(p.meta_at).toLocaleDateString('tr-TR'))}${p.ai_at ? ' <span class="pill" title="Yapay zekâ yorumu var">AI</span>' : ''}${p.limited ? ' <span class="muted" title="İzlenme/kitle verisi yok (Business Discovery)">· temel veri</span>' : ''}` : p.last_error ? `<span class="muted" title="${esc(p.last_error)}">Hata</span>` : '<span class="muted">Henüz yok</span>'}</td>
    <td class="n" style="white-space:nowrap"><a class="btn s" href="#/watch/${p.id}">Gir</a>${canWatch() ? ` <button class="btn s p" onclick="A.wRefresh(${p.id},this)" ${p.job?.state === 'running' || !r.meta ? 'disabled' : ''}>Verisini çek</button> <button class="btn s" onclick="A.wDel(${p.id},${jsAttr(p.handle)})" aria-label="@${esc(p.handle)} sil">Sil</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="6" class="muted">Henüz marka ya da profil eklenmedi. Yukarıdan Instagram bağlantısı ya da @kullanıcı adı ile ekle.</td></tr>'}
  </table></div>`);
  if (running) setTimeout(() => { if (location.hash === '#/watch') route(); }, 4000);
}
A.wAdd = async (e) => {
  e.preventDefault(); const f = e.target; const d = formData(f); const b = f.querySelector('button'); b.disabled = true;
  try { const r = await api('/watch-profiles', { body: d }); toast(`@${r.handle} listeye eklendi`); f.reset(); route(); }
  catch (er) { toast(er.message, 7000); } finally { b.disabled = false; }
};
A.wRefresh = async (id, btn) => {
  if (btn) { btn.disabled = true; btn.textContent = 'Başlatılıyor…'; }
  try { await api(`/watch-profiles/${id}/refresh`, { body: {} }); toast('Veri çekiliyor: profil, paylaşımlar ve etiketlenen influencerlar taranıyor; bitince puan ve yorum hazırlanır'); }
  catch (er) { toast(er.message, 8000); }
  route();
};
A.wDel = async (id, h) => {
  if (!confirm(`@${h} inceleme listesinden silinsin mi? Çekilen veriler ve yapay zekâ yorumları da silinir.`)) return;
  try { await api(`/watch-profiles/${id}`, { method: 'DELETE' }); toast(`@${h} silindi`); location.hash = '#/watch'; route(); } catch (er) { toast(er.message, 7000); }
};
A.wAi = async (id, btn) => {
  if (btn) { btn.disabled = true; btn.textContent = 'Yorum hazırlanıyor… (30–60 sn)'; }
  try { await api(`/watch-profiles/${id}/insight`, { body: {} }); toast('Yapay zekâ yorumu hazır'); } catch (er) { toast(er.message, 8000); }
  if (location.hash === '#/watch/' + id) route();
};
A.wPhoto = async (id, inp) => { const f = inp.files?.[0]; if (!f) return; try { const url = await uploadImageFile(f); await api(`/watch-profiles/${id}`, { method: 'PUT', body: { photo_url: url } }); toast('Fotoğraf kaydedildi'); route(); } catch (er) { toast(er.message, 7000); } };
A.wPhotoUrl = async (id, url) => { if (!url) return; try { const r = await api(`/watch-profiles/${id}`, { method: 'PUT', body: { photo_url: url } }); toast(r.warning || 'Fotoğraf kaydedildi'); route(); } catch (er) { toast(er.message, 7000); } };
A.wSet = async (id, k, v) => { try { await api(`/watch-profiles/${id}`, { method: 'PUT', body: { [k]: v } }); toast('Kaydedildi'); } catch (er) { toast(er.message, 7000); } };
function wEvalCard(w) {
  const e = w.signals; if (!e) return ''; const a = w.ai; const v = W_VERDICT[a?.karar || e.verdict] || ['—', ''];
  const aiBtn = w.ai_ready && canWatch() ? `<button class="btn s ${a ? '' : 'p'}" onclick="A.wAi(${w.id},this)" ${w.job?.state === 'running' ? 'disabled' : ''}>${a ? '↻ Yeniden yorumla' : 'Yapay zekâ ile yorumla'}</button>` : '';
  const sec = (t, x) => (x ? `<div class="wsec"><h4>${t}</h4><p>${esc(x)}</p></div>` : '');
  return `<div class="card mteval"><div class="row" style="align-items:center;gap:14px">
    <div class="mtscore ${v[1]}" title="Kural tabanlı puan (0–100): paylaşım sıklığı, format, etkileşim, trend ve influencer iş birlikleri"><b>${e.score}</b><span>puan</span></div>
    <div class="grow"><h3 style="margin:0">${a ? esc(a.baslik) : 'Değerlendirme'}</h3><div style="margin-top:4px"><span class="pill ${v[1]}">${v[0]}</span>${a ? ` <span class="muted" style="font-size:12px">yapay zekâ · ${esc(new Date(a.created_at).toLocaleString('tr-TR'))}</span>` : ''}</div></div>${aiBtn}</div>
    ${a ? `<div class="mtai">${a.stale ? '<div class="warn" style="margin:8px 0">Veriler bu yorumdan sonra güncellendi; yeniden yorumlatabilirsin.</div>' : ''}
      ${sec('Sosyal medya içerikleri', a.icerik_yorumu)}${sec('Tasarım dili (son paylaşımların görselleri)', a.tasarim_yorumu)}${sec('Reklam stratejisi', a.reklam_stratejisi)}${sec('Takipçi ve etkileşim', a.takipci_etkilesim)}${sec('Etiketlenen influencerlar', a.etiketlenenler_yorumu)}
      <div class="grid2" style="margin-top:6px">${a.guclu?.length ? `<div><b>Güçlü yönler</b><ul>${a.guclu.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}${a.riskler?.length ? `<div><b>Riskler</b><ul>${a.riskler.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</div>
      ${a.oneriler?.length ? `<div class="mtoneri"><b>Infy’nin önerebilecekleri</b><ol>${a.oneriler.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>` : ''}</div>`
    : w.ai_ready ? '<p class="muted" style="margin:8px 0 0">“Yapay zekâ ile yorumla”: içerik ve tasarım (son paylaşımların görselleriyle), reklam stratejisi, takipçi/etkileşim ve etiketlenen influencerların verimliliği.</p>' : '<p class="muted" style="margin:8px 0 0">Yapay zekâ yorumu için Claude API anahtarı gerekli (Ayarlar › Entegrasyonlar › Infy Asistan). Puan ve sinyaller anahtarsız da hesaplanır.</p>'}
    <details ${a ? '' : 'open'} style="margin-top:8px"><summary>Sinyaller (${e.signals.length})</summary><ul class="mtsig">${e.signals.map((x) => `<li class="${MT_LVL[x.level]?.[1] || ''}"><span class="mtic">${MT_LVL[x.level]?.[2] || '•'}</span><div><b>${esc(x.title)}</b><div>${esc(x.text)}</div></div></li>`).join('')}</ul></details>
    <p class="muted" style="font-size:12px;margin:6px 0 0">Meta’nın Reklam Kütüphanesi API’si Türkiye’de gösterilen ticari reklamları vermez; reklam stratejisi #reklam/#işbirliği etiketli içerikler, markalı içerikler ve influencer iş birliklerinden yorumlanır.</p></div>`;
}
function wTaggedCard(w) {
  const T = w.meta_data?.tagged; if (!T) return '';
  const ai = Object.fromEntries((w.ai?.influencerlar || []).map((x) => [String(x.hesap).replace(/^@/, '').toLowerCase(), x]));
  const withPosts = T.influencers.filter((x) => x.posts?.length), none = T.influencers.filter((x) => !x.posts?.length);
  const who = (x) => `${x.influencer_id ? `<a href="#/influencer/${x.influencer_id}/meta"><b>${esc(x.name || '@' + x.handle)}</b></a> <span class="pill" title="Influencer havuzunda kayıtlı">Havuzda</span>` : `<b>${esc(x.name || '@' + x.handle)}</b>`}<div>${igLink(x.handle)}</div>`;
  return `<div class="card"><h3 style="margin:0">Etiketlenen influencerlar <span class="muted" style="font-weight:400">(${withPosts.length})</span></h3>
  <p class="muted" style="margin:4px 0 10px">Markanın paylaşımlarında bahsedilen hesaplar ve havuzdaki influencerların kayıtlı Meta verisi tarandı (${T.candidates || 0} hesap · ${esc(new Date(T.scanned_at).toLocaleDateString('tr-TR'))}); son paylaşımlarında markayı @etiketleyen ya da markalı içerik olarak işaretleyen içerikler listelenir. Pazar yerinde görünmeyen hesaplarda izlenme yoktur.</p>
  ${withPosts.length ? `<div class="mtscroll"><table class="wtag"><tr><th>Influencer</th><th class="n">Takipçi</th><th class="n">İçerik</th><th class="n">Ort. izlenme</th><th class="n">İzlenme / takipçi</th><th class="n">Ort. etkileşim</th><th class="n">Etkileşim / izlenme</th><th>Verim</th></tr>
    ${withPosts.map((x) => { const y = ai[x.handle]; const vv = W_VERIM[y?.verim]; return `<tr><td>${who(x)}</td><td class="n">${numf(x.followers)}</td><td class="n">${x.posts.length}</td><td class="n">${x.avg_views != null ? numf(x.avg_views) : '—'}${x.normal_avg_views ? `<div class="muted" title="Hesabın normal ortalama Reels izlenmesi">normal ${numf(x.normal_avg_views)}</div>` : ''}</td><td class="n">${x.views_per_follower != null ? pctTr(x.views_per_follower) : '—'}</td><td class="n">${x.avg_engagement != null ? numf(x.avg_engagement) : '—'}${x.er_follower != null ? `<div class="muted">takipçinin ${pctTr(x.er_follower)}</div>` : ''}</td><td class="n">${x.er_views != null ? pctTr(x.er_views) : '—'}</td>
      <td>${vv ? `<span class="pill ${vv[1]}">${vv[0]}</span>` : '<span class="muted">—</span>'}${y?.yorum ? `<div class="muted wvy">${esc(y.yorum)}</div>` : ''}</td></tr>
      <tr class="wposts"><td colspan="8"><details><summary>İçerikler (${x.posts.length})</summary><ul class="wpl">${x.posts.map((p) => `<li>${p.thumb ? `<img src="${esc(safeUrl(p.thumb))}" alt="" loading="lazy" referrerpolicy="no-referrer" class="mtthumb" onerror="this.remove()">` : ''}<span>${esc(mtDate(p.date))} · ${esc(p.type)}${p.ad ? ' <span class="pill w">Reklam</span>' : ''}</span><span class="muted">${p.views != null ? numf(p.views) + ' izlenme · ' : ''}${numf(p.likes)} beğeni · ${numf(p.comments)} yorum${p.shares != null ? ' · ' + numf(p.shares) + ' paylaşım' : ''}</span>${p.permalink ? `<a href="${esc(safeUrl(p.permalink))}" target="_blank" rel="noopener">Aç ↗</a>` : ''}</li>`).join('')}</ul></details></td></tr>`; }).join('')}</table></div>`
    : '<p class="muted">Markayı etiketleyen yakın tarihli influencer içeriği bulunamadı.</p>'}
  ${none.length ? `<details style="margin-top:8px"><summary>Markanın paylaşımlarında bahsedilen, etiketli içeriği bulunamayan hesaplar (${none.length})</summary><p class="muted" style="margin:6px 0">${none.map((x) => igLink(x.handle) + (x.brand_posts?.length ? ` <span class="muted">(${x.brand_posts.length} marka paylaşımında)</span>` : '')).join(' · ')}</p></details>` : ''}
  ${T.errors?.length ? `<details style="margin-top:6px"><summary>Taranamayan hesaplar (${T.errors.length})</summary><ul class="muted">${T.errors.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}</div>`;
}
// Çekilen verinin tüm istatistikleri (yorum dışı): genel göstergeler, zaman içinde etkileşim, format, gün/saat, en iyi/en zayıf paylaşımlar, hashtag ve bahsedilen hesaplar, aylık özet, takipçi geçmişi
const W_FMT = (m) => { const t = `${m.product_type || ''} ${m.type || ''} ${m.media_type || ''}`; return /reel|clips/i.test(t) ? 'Reels' : /carousel/i.test(t) ? 'Carousel' : /video/i.test(t) ? 'Video' : 'Gönderi'; };
const W_FCOL = { Reels: '#db0175', Carousel: '#7a4bd6', Gönderi: '#1f8a70', Video: '#c27c0e' };
const wEng = (m) => (m.likes == null && m.comments == null ? null : (m.likes || 0) + (m.comments || 0) + (m.shares || 0));
const wMed = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const wAvg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const wIst = (d) => { const x = new Date(new Date(d).toLocaleString('en-US', { timeZone: 'Europe/Istanbul' })); return { wd: (x.getDay() + 6) % 7, h: x.getHours(), ym: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}` }; };
const W_DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const W_SLOTS = [['Sabah (06–12)', 6, 12], ['Öğle (12–17)', 12, 17], ['Akşam (17–22)', 17, 22], ['Gece (22–06)', 22, 30]];
const wN = (v, d = 0) => (v == null || !Number.isFinite(v) ? '—' : Number(v).toLocaleString('tr-TR', { maximumFractionDigits: d }));
function wStatsHtml(md) {
  const M = (md.media || []).filter((m) => m.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!M.length) return '';
  const F = md.followers || null; const E = M.map(wEng).filter((x) => x != null); const L = M.map((m) => m.likes).filter((x) => x != null); const C = M.map((m) => m.comments).filter((x) => x != null);
  const V = M.map((m) => m.views).filter((x) => x != null); const now = Date.now(); const days = (d) => (now - new Date(d)) / 864e5;
  const gaps = M.slice(1).map((m, i) => (new Date(m.date) - new Date(M[i].date)) / 864e5);
  const span = Math.max(1, (new Date(M.at(-1).date) - new Date(M[0].date)) / 864e5);
  const tags = {}, ments = {}; let tagN = 0, capLen = [], cta = 0;
  for (const m of M) { const c = String(m.caption || ''); if (m.caption != null) capLen.push(c.length); const e = wEng(m);
    const ht = [...new Set((c.match(/#[\p{L}\p{N}_]+/gu) || []).map((x) => x.toLocaleLowerCase('tr')))]; tagN += ht.length;
    for (const h of ht) { (tags[h] ||= { n: 0, e: [] }).n++; if (e != null) tags[h].e.push(e); }
    for (const h of new Set((c.match(/@[A-Za-z0-9._]{2,30}/g) || []).map((x) => x.replace(/\.+$/, '').toLowerCase()))) { (ments[h] ||= { n: 0, e: [] }).n++; if (e != null) ments[h].e.push(e); }
    if (/link|bio|profil|dm|mesaj|rezervasyon|sipariş|siparis|adres|ara(yın|yin)?\b|kaydet|paylaş|yorum|etiketle|tıkla|tikla/i.test(c)) cta++; }
  const kpi = [
    ['Takipçi', wN(F)], ...(md.follows != null ? [['Takip edilen', wN(md.follows)]] : []), ...(md.media_count != null ? [['Toplam paylaşım', wN(md.media_count)]] : []),
    ['İncelenen paylaşım', `${M.length}`, `${mtDate(M[0].date)} – ${mtDate(M.at(-1).date)}`],
    ['Son 7 / 30 / 90 gün', `${M.filter((m) => days(m.date) <= 7).length} / ${M.filter((m) => days(m.date) <= 30).length} / ${M.filter((m) => days(m.date) <= 90).length}`, 'paylaşım'],
    ['Haftalık ort. paylaşım', wN((M.length / span) * 7, 1)], ['Paylaşımlar arası', gaps.length ? `${wN(wAvg(gaps), 1)} gün` : '—', gaps.length ? `en uzun ara ${wN(Math.max(...gaps), 0)} gün` : ''],
    ['Son paylaşımdan bu yana', `${wN(days(M.at(-1).date), 0)} gün`],
    ['Ort. beğeni', wN(wAvg(L)), `medyan ${wN(wMed(L))}`], ['Ort. yorum', wN(wAvg(C), 1), `medyan ${wN(wMed(C))}`],
    ['Yorum / beğeni', L.length && wAvg(L) ? pctTr(Math.round((wAvg(C) / wAvg(L)) * 10000) / 100) : '—', 'sohbet oranı'],
    ['Paylaşım başına etkileşim', wN(wAvg(E)), F && E.length ? `takipçinin ${pctTr(Math.round((wAvg(E) / F) * 10000) / 100)}’i` : ''],
    ...(V.length ? [['Ort. izlenme', wN(wAvg(V)), F ? `takipçinin ${pctTr(Math.round((wAvg(V) / F) * 1000) / 10)}’i` : '']] : []),
    ['Toplam beğeni / yorum', `${wN(L.reduce((a, b) => a + b, 0))} / ${wN(C.reduce((a, b) => a + b, 0))}`, `son ${M.length} paylaşım`],
    ['Reklam etiketli', `${M.filter((m) => m.ad || adTag(m.caption)).length}`, '#reklam / #işbirliği'],
    ['Ort. hashtag', wN(tagN / M.length, 1), 'paylaşım başına'], ['Ort. açıklama', capLen.length ? `${wN(wAvg(capLen))} karakter` : '—', `${cta} paylaşımda çağrı (CTA)`],
  ];
  // Zaman içinde paylaşım başına etkileşim (format renginde)
  const W = 860, H = 170, mx = Math.max(1, ...M.map((m) => wEng(m) || 0)), bw = Math.max(4, Math.min(22, (W - 40) / M.length - 3));
  const chart = `<svg viewBox="0 0 ${W} ${H + 24}" class="wchart" role="img" aria-label="Paylaşım başına etkileşim, eskiden yeniye">${[0.5, 1].map((r) => `<line x1="30" x2="${W}" y1="${H - r * (H - 10)}" y2="${H - r * (H - 10)}" stroke="#eee"/><text x="26" y="${H - r * (H - 10) + 4}" text-anchor="end" font-size="10" fill="#999">${wN(mx * r)}</text>`).join('')}
    ${M.map((m, i) => { const e = wEng(m) || 0, h = Math.max(1, (e / mx) * (H - 10)), x = 34 + i * ((W - 40) / M.length); return `<a href="${esc(safeUrl(m.permalink || '#'))}" target="_blank" rel="noopener"><rect x="${x}" y="${H - h}" width="${bw}" height="${h}" rx="2" fill="${W_FCOL[W_FMT(m)]}"><title>${esc(mtDate(m.date))} · ${W_FMT(m)} · ${wN(m.likes)} beğeni · ${wN(m.comments)} yorum${m.views != null ? ' · ' + wN(m.views) + ' izlenme' : ''}</title></rect></a>`; }).join('')}
    <line x1="30" x2="${W}" y1="${H}" y2="${H}" stroke="#ccc"/><text x="34" y="${H + 16}" font-size="10" fill="#999">${esc(mtDate(M[0].date))}</text><text x="${W}" y="${H + 16}" font-size="10" fill="#999" text-anchor="end">${esc(mtDate(M.at(-1).date))}</text></svg>
    <div class="wleg">${Object.entries(W_FCOL).filter(([k]) => M.some((m) => W_FMT(m) === k)).map(([k, c]) => `<span><i style="background:${c}"></i>${k}</span>`).join('')}<span class="muted">Çubuğa tıklayınca paylaşım açılır</span></div>`;
  // Format, gün, saat, ay
  const grp = (keyf) => { const g = {}; for (const m of M) { const k = keyf(m); const e = wEng(m); (g[k] ||= { n: 0, e: [], l: [], c: [], v: [] }).n++; if (e != null) g[k].e.push(e); if (m.likes != null) g[k].l.push(m.likes); if (m.comments != null) g[k].c.push(m.comments); if (m.views != null) g[k].v.push(m.views); } return g; };
  const best = (g) => { const k = Object.entries(g).filter(([, x]) => x.n >= 2 && x.e.length).sort((a, b) => wAvg(b[1].e) - wAvg(a[1].e))[0]; return k?.[0]; };
  const tbl = (title, g, order, showV) => { const b = best(g); return `<div><h4>${title}</h4><table class="wst"><tr><th></th><th class="n">Paylaşım</th><th class="n">Ort. beğeni</th><th class="n">Ort. yorum</th><th class="n">Ort. etkileşim</th>${showV ? '<th class="n">Ort. izlenme</th>' : ''}</tr>
    ${order.filter((k) => g[k]).map((k) => { const x = g[k]; return `<tr${k === b ? ' class="wbest"' : ''}><td>${esc(k)}${k === b ? ' <span class="pill g">en iyi</span>' : ''}</td><td class="n">${x.n}</td><td class="n">${wN(wAvg(x.l))}</td><td class="n">${wN(wAvg(x.c), 1)}</td><td class="n"><b>${wN(wAvg(x.e))}</b></td>${showV ? `<td class="n">${wN(wAvg(x.v))}</td>` : ''}</tr>`; }).join('')}</table></div>`; };
  const showV = V.length > 0;
  const gF = grp(W_FMT), gD = grp((m) => W_DAYS[wIst(m.date).wd]), gS = grp((m) => { const h = wIst(m.date).h; return (W_SLOTS.find(([, a, b]) => (h >= a && h < b) || (h + 24 >= a && h + 24 < b)) || W_SLOTS[3])[0]; }), gM = grp((m) => wIst(m.date).ym);
  const months = Object.keys(gM).sort().reverse().map((k) => [k, new Date(k + '-01T12:00:00').toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })]);
  const gMn = Object.fromEntries(months.map(([k, t]) => [t, gM[k]]));
  // En iyi / en zayıf paylaşımlar
  const ranked = M.filter((m) => wEng(m) != null).sort((a, b) => wEng(b) - wEng(a));
  const prow = (m) => `<li>${m.thumb ? `<img src="${esc(safeUrl(m.thumb))}" alt="" loading="lazy" referrerpolicy="no-referrer" class="mtthumb" onerror="this.remove()">` : '<span class="mtthumb ph"></span>'}<div class="grow"><div><b>${wN(wEng(m))}</b> etkileşim <span class="muted">· ${wN(m.likes)} beğeni · ${wN(m.comments)} yorum${m.views != null ? ' · ' + wN(m.views) + ' izlenme' : ''}</span></div><div class="muted">${esc(mtDate(m.date))} · ${W_FMT(m)}${m.ad || adTag(m.caption) ? ' · <span class="pill w">Reklam</span>' : ''}</div>${m.caption ? `<div class="wcap">${esc(String(m.caption).slice(0, 140))}</div>` : ''}</div>${m.permalink ? `<a href="${esc(safeUrl(m.permalink))}" target="_blank" rel="noopener">Aç ↗</a>` : ''}</li>`;
  const topTags = Object.entries(tags).sort((a, b) => b[1].n - a[1].n || wAvg(b[1].e) - wAvg(a[1].e)).slice(0, 15);
  const topM = Object.entries(ments).sort((a, b) => b[1].n - a[1].n).slice(0, 15);
  const H2 = (md.history || []).filter((x) => x.followers);
  return `<div class="card wstats"><h3 style="margin:0">İstatistikler <span class="muted" style="font-weight:400">(son ${M.length} paylaşımdan; yorum dışı tüm veri)</span></h3>
  <div class="kpi mtkpi" style="margin-top:10px">${kpi.map(([k, v, h]) => `<div>${k}<b>${v}</b>${h ? `<span class="muted">${h}</span>` : ''}</div>`).join('')}</div>
  <h4 style="margin:18px 0 6px">Paylaşım başına etkileşim (zaman içinde)</h4>${chart}
  <div class="grid2 wgrid">${tbl('Format', gF, ['Reels', 'Carousel', 'Gönderi', 'Video'], showV)}${tbl('Saat (İstanbul)', gS, W_SLOTS.map((x) => x[0]), showV)}${tbl('Gün', gD, W_DAYS, showV)}${tbl('Ay', gMn, months.map((x) => x[1]), showV)}</div>
  <div class="grid2 wgrid"><div><h4>En çok etkileşim alan 5 paylaşım</h4><ul class="wtop">${ranked.slice(0, 5).map(prow).join('')}</ul></div><div><h4>En az etkileşim alan 5 paylaşım</h4><ul class="wtop">${ranked.slice(-5).reverse().map(prow).join('')}</ul></div></div>
  <div class="grid2 wgrid"><div><h4>En çok kullanılan hashtagler</h4>${topTags.length ? `<table class="wst"><tr><th>Hashtag</th><th class="n">Paylaşım</th><th class="n">Ort. etkileşim</th></tr>${topTags.map(([h, x]) => `<tr><td>${esc(h)}${adTag(h) ? ' <span class="pill w">reklam</span>' : ''}</td><td class="n">${x.n}</td><td class="n">${wN(wAvg(x.e))}</td></tr>`).join('')}</table>` : '<p class="muted">Hashtag kullanılmamış.</p>'}</div>
    <div><h4>En çok bahsedilen hesaplar</h4>${topM.length ? `<table class="wst"><tr><th>Hesap</th><th class="n">Paylaşım</th><th class="n">Ort. etkileşim</th></tr>${topM.map(([h, x]) => `<tr><td>${igLink(h.slice(1))}</td><td class="n">${x.n}</td><td class="n">${wN(wAvg(x.e))}</td></tr>`).join('')}</table>` : '<p class="muted">Açıklamalarda @bahsetme yok.</p>'}</div></div>
  ${H2.length ? `<h4 style="margin:16px 0 6px">Takipçi geçmişi (her veri çekişinde kaydedilir)</h4><table class="wst"><tr><th>Tarih</th><th class="n">Takipçi</th><th class="n">Değişim</th></tr>${H2.map((x, i) => `<tr><td>${esc(new Date(x.date).toLocaleDateString('tr-TR'))}</td><td class="n">${wN(x.followers)}</td><td class="n">${i ? (x.followers - H2[i - 1].followers >= 0 ? '+' : '') + wN(x.followers - H2[i - 1].followers) : '—'}</td></tr>`).join('')}</table>${H2.length < 2 ? '<p class="muted" style="margin:4px 0 0">Büyüme, sonraki veri çekişlerinde görünür.</p>' : ''}` : ''}
  </div>`;
}
async function watchDetail(id) {
  const w = await api('/watch-profiles/' + id); const md = w.meta_data; const W = canWatch(); const run = w.job?.state === 'running';
  const head = `<div class="row" style="gap:16px;align-items:center;flex-wrap:wrap">
    <div class="wphoto">${w.photo_url ? `<img src="${esc(safeUrl(w.photo_url))}" alt="">` : `<span>${esc(String(w.name || w.handle).charAt(0).toUpperCase())}</span>`}</div>
    <div class="grow"><h1 style="margin:0">${esc(w.name || '@' + w.handle)}</h1><div class="row" style="gap:8px;align-items:center;margin-top:4px">${igLink(w.handle)}${W ? `<select onchange="A.wSet(${w.id},'kind',this.value)" aria-label="Tür"><option value="marka" ${w.kind !== 'profil' ? 'selected' : ''}>Marka</option><option value="profil" ${w.kind === 'profil' ? 'selected' : ''}>Profil</option></select>` : `<span class="pill">${w.kind === 'profil' ? 'Profil' : 'Marka'}</span>`}${md?.followers != null ? `<span class="muted">${numf(md.followers)} takipçi</span>` : ''}</div></div>
    ${W ? `<div class="row" style="gap:8px"><button class="btn p" onclick="A.wRefresh(${w.id},this)" ${run || !w.meta ? 'disabled' : ''}>${md ? '↻ Verisini çek' : 'Verisini çek'}</button><button class="btn" onclick="A.wDel(${w.id},${jsAttr(w.handle)})">Sil</button></div>` : ''}</div>
    ${W ? `<details class="wph" style="margin-top:10px"><summary>Profil fotoğrafı</summary><div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center"><label class="btn s">Fotoğraf yükle<input type="file" accept="image/png,image/jpeg,image/webp" hidden onchange="A.wPhoto(${w.id},this)"></label>
      <input id="wpu" placeholder="ya da görsel bağlantısı (https://…)" style="min-width:240px;flex:1"><button class="btn s" onclick="A.wPhotoUrl(${w.id},$('#wpu').value.trim())">Bağlantıdan al</button>${md?.picture ? `<button class="btn s" onclick="A.wPhotoUrl(${w.id},${jsAttr(md.picture)})">Instagram’daki fotoğrafı al</button>` : ''}${w.photo_url ? `<button class="btn s" onclick="A.wSet(${w.id},'photo_url','').then(route)">Kaldır</button>` : ''}</div></details>` : ''}`;
  const status = run ? `<div class="card wrun">${wJobLine(w.job)}<div class="muted" style="font-size:12px;margin-top:4px">Etiketlenen influencerlar tek tek tarandığı için 1–3 dakika sürebilir; sayfa kendiliğinden yenilenir.</div></div>`
    : w.job?.state === 'error' ? `<div class="warn">Veri çekilemedi: ${esc(w.job.error)}</div>` : w.last_error && !md ? `<div class="warn">Son deneme: ${esc(w.last_error)}</div>` : '';
  const warns = w.job?.state === 'done' && w.job.warnings?.length ? `<details class="muted" style="margin:6px 0"><summary>Uyarılar (${w.job.warnings.length})</summary><ul>${w.job.warnings.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : '';
  const body = md ? `${wEvalCard(w)}${wStatsHtml(md)}${wTaggedCard(w)}<h2 style="margin:22px 0 8px">Profil ve paylaşımlar</h2>${mtAccountHtml({ ...md, handle: w.handle }, { note: 'Veri · ' + esc(new Date(md.fetched_at).toLocaleString('tr-TR')) })}`
    : `<div class="card"><p style="margin:0">Henüz veri yok. ${W ? '“Verisini çek”e bas: profil, son 30 paylaşım, markayı etiketleyen influencer içerikleri çekilir; puan ve yapay zekâ yorumu hazırlanır.' : ''}</p>${!w.meta ? '<p class="warn" style="margin:8px 0 0">Meta bağlantısı gerekli: Ayarlar › Entegrasyonlar › “Meta’ya bağlan”.</p>' : ''}</div>`;
  shell('watch', `${head}${status}${warns}${body}`);
  if (run) setTimeout(() => { if (location.hash === '#/watch/' + id) route(); }, 3500);
}
// Bir Instagram hesabının Meta verisi gövdesi (profil sekmesi ve havuza eklemeden önizleme ortak)
function mtAccountHtml(d, o = {}) {
  const ck = sessionStorage.mtchart || 'views';
    const P = d.periods || { month: { views: d.views_month, reach: d.reach_month, interactions: d.interactions_month, engaged: d.engaged_month } };
    const B = d.breakdowns || {}; const H = d.history || [];
    const fol = [['İzlenme', B.views_follow], ['Erişim', B.reach_follow], ['Etkileşim', B.interactions_follow], ['Etkileşen hesap', B.engaged_follow]].filter(([, m]) => m);
    const med = [['İzlenme', B.views_media], ['Erişim', B.reach_media], ['Etkileşim', B.interactions_media]].filter(([, m]) => m);
    return `<div class="card mtprof"><div class="row" style="align-items:flex-start">
      ${d.picture ? `<img src="${esc(safeUrl(d.picture))}" alt="" referrerpolicy="no-referrer" class="mtpic" onerror="this.remove()">` : ''}
      <div class="grow"><h2 style="margin:0">@${esc(d.username || d.handle)} ${d.verified ? '<span class="pill g">Doğrulanmış</span>' : ''} ${d.onboarded ? `<span class="pill">${esc(d.onboarded === true || /onboard|true/i.test(String(d.onboarded)) ? 'Pazar yerinde' : d.onboarded)}</span>` : ''}</h2>
        <div class="muted">${[d.category, d.country, d.creator_gender ? ({ male: 'Erkek', female: 'Kadın' }[String(d.creator_gender).toLowerCase()] || d.creator_gender) : '', d.creator_age ? 'yaş ' + d.creator_age : ''].filter(Boolean).map((x) => esc(x)).join(' · ')}</div>
        ${d.biography ? `<p style="margin:8px 0 0;white-space:pre-line;max-width:80ch">${esc(d.biography)}</p>` : ''}
        <div class="row" style="margin-top:8px;gap:6px">${(d.badges || []).map((b) => `<span class="pill g">${esc(badgeTxt(b))}</span>`).join('')}${d.partnership ? '<span class="pill">Marka iş birliği deneyimi var</span>' : ''}${d.creator_follows_brand ? '<span class="pill">Infy’i takip ediyor</span>' : ''}${d.brand_follows_creator ? '<span class="pill">Infy takip ediyor</span>' : ''}</div>
        <div class="muted" style="margin-top:6px">${[d.email ? `E-posta: <a href="mailto:${esc(d.email)}">${esc(d.email)}</a>` : '', d.portfolio_url ? `<a href="${esc(safeUrl(d.portfolio_url))}" target="_blank" rel="noopener">Portföy ↗</a>` : ''].filter(Boolean).join(' · ')}</div></div>
      <div style="text-align:right">${o.btn || ''}<div class="muted" ${o.msgId ? 'id="metaMsg"' : ''} style="margin-top:6px">${o.note || esc(new Date(d.fetched_at).toLocaleString('tr-TR')) + ' tarihinde alındı'}</div></div></div></div>
    ${d.limited ? '<div class="warn" style="margin:10px 0">Bu hesap Meta üretici pazar yerinde Infy’e görünmüyor (hesap pazar yerinin aday havuzunda değil). Temel profil ve son paylaşımlar Instagram Business Discovery’den alındı; izlenme, erişim, hook oranı ve kitle dağılımı bu kaynakta yok. Hesap pazar yerine katıldığında yeniden veri çekmek tüm verileri getirir.</div>' : ''}
    ${o.evalHtml || ''}
    <div class="kpi mtkpi">${[['Takipçi', numf(d.followers)], ['Reels etkileşim oranı', pctTr(d.interaction_rate), 'son 90 gün'], ['Reels hook oranı', pctTr(d.hook_rate), 'son 90 gün · ilk saniyelerde kalan'], ['Ort. Reels izlenmesi', numf(d.avg_views), d.reels_count ? `son ${d.reels_count} Reels` : ''], ['Medyan izlenme', numf(d.median_views)], ['İzlenme / takipçi', d.views_per_follower != null ? pctTr(d.views_per_follower) : '—'], ...(d.follower_er != null ? [['Etkileşim / takipçi', pctTr(d.follower_er), '(ort. beğeni + yorum) ÷ takipçi']] : []), ...(d.media_count != null ? [['Toplam paylaşım', numf(d.media_count)]] : []), ['Ort. beğeni', numf(d.avg_likes)], ['Ort. yorum', numf(d.avg_comments)], ['Ort. paylaşım', numf(d.avg_shares)]].filter(([, v]) => !d.limited || (v && v !== '—')).map(([k, v, h]) => `<div>${k}<b>${v}</b>${h ? `<span class="muted">${esc(h)}</span>` : ''}</div>`).join('')}</div>
    ${d.limited ? '' : `<div class="grid2">
      <div class="card"><h3 style="margin-top:0">Dönem özetleri</h3><table><tr><th></th><th class="n">Bu hafta</th><th class="n">Son 14 gün</th><th class="n">Bu ay</th></tr>${MT_PER.map(([k, t]) => `<tr><td>${t}</td>${['week', 'd14', 'month'].map((r) => `<td class="n">${numf(P[r]?.[k])}</td>`).join('')}</tr>`).join('')}</table><p class="muted" style="margin:8px 0 0">Hesabın tüm paylaşımlarının toplamı (Meta hesap istatistiği).</p></div>
      <div class="card"><div class="row" style="margin:0 0 6px"><h3 class="grow" style="margin:0">Son 14 gün, günlük</h3><div class="seg">${MT_PER.map(([k, t]) => `<button class="btn s ${ck === k ? 'p' : ''}" onclick="A.mtChart('${k}')">${t}</button>`).join('')}</div></div>${mtChart(d, ck)}</div>
    </div>`}
    ${fol.length || med.length ? `<div class="grid2"><div class="card"><h3 style="margin-top:0">Takipçi / takipçi olmayan (bu ay)</h3>${fol.map(([t, m]) => mtBars(mtMap(m, MT_FOLLOW), t)).join('') || '<p class="muted">Veri yok</p>'}</div><div class="card"><h3 style="margin-top:0">İçerik türüne göre (bu ay)</h3>${med.map(([t, m]) => mtBars(mtMap(m, MT_MEDIA), t)).join('') || '<p class="muted">Veri yok</p>'}</div></div>` : ''}
    ${d.gender || d.age || d.countries?.length || d.cities?.length ? `<div class="card"><h3 style="margin-top:0">Etkileşen kitle (bu ay)</h3><div class="grid2">${[d.gender ? mtBars({ Kadın: d.gender.female, Erkek: d.gender.male }, 'Cinsiyet', true) : '', d.age ? mtBars(Object.fromEntries(Object.entries(d.age).map(([k, v]) => [META_AGE[k], v])), 'Yaş', true) : '', d.countries?.length ? mtBars(Object.fromEntries(d.countries.map((c) => [c.name, c.pct])), 'Ülke (ilk 5)', true) : '', d.cities?.length ? mtBars(Object.fromEntries(d.cities.map((c) => [c.name, c.pct])), 'Şehir (ilk 5)', true) : ''].filter(Boolean).join('')}</div></div>` : ''}
    <div class="card"><h3 style="margin-top:0">Son paylaşımlar ve Reels istatistikleri</h3>${mtMediaTable(d.media || d.recent)}<p class="muted" style="margin:8px 0 0">Etkileşim oranı = (beğeni + yorum + paylaşım) ÷ izlenme. Kaydetme sayısı Meta’nın bu API’sinde yok.</p></div>
    ${d.branded?.length ? `<div class="card"><h3 style="margin-top:0">Markalı içerikler (${d.branded.length})</h3>${mtMediaTable(d.branded, { brand: true, noFilter: true })}</div>` : ''}
    ${d.partnership_ads?.length ? `<div class="card"><h3 style="margin-top:0">Geçmiş iş birliği reklamları (${d.partnership_ads.length})</h3>${mtMediaTable(d.partnership_ads, { brand: true, noFilter: true, noAvg: true })}<p class="muted" style="margin:8px 0 0">Meta bu içerikler için istatistik vermiyor.</p></div>` : ''}
    ${d.partners?.length ? `<div class="card"><h3 style="margin-top:0">İş birliği yaptığı markalar</h3><div class="row" style="gap:6px">${d.partners.map((x) => `<span class="pill">${esc(x)}</span>`).join('')}</div></div>` : ''}
    ${H.length > 1 ? `<div class="card"><h3 style="margin-top:0">Güncelleme geçmişi</h3><table><tr><th>Tarih</th><th class="n">Takipçi</th><th class="n">Reels etkileşim</th><th class="n">Hook</th><th class="n">Ort. Reels izlenmesi</th><th class="n">Aylık izlenme</th></tr>${[...H].reverse().map((x) => `<tr><td>${esc(mtDate(x.date))}</td><td class="n">${numf(x.followers)}</td><td class="n">${pctTr(x.interaction_rate)}</td><td class="n">${pctTr(x.hook_rate)}</td><td class="n">${numf(x.avg_views)}</td><td class="n">${numf(x.views_month)}</td></tr>`).join('')}</table></div>` : ''}`;
}
async function influencerMeta(id) {
  const [i, ms, mi] = await Promise.all([api('/influencers/' + id), api('/integrations/meta').catch(() => null), api(`/influencers/${id}/meta-insight`).catch(() => null)]);
  const igs = i.accounts.filter((a) => a.platform === 'instagram');
  const dmo = demoOf(i); const md = igs.map((a) => { try { return a.meta_data ? withManual({ ...JSON.parse(a.meta_data), handle: a.handle, account_id: a.id }, a, dmo) : null; } catch { return null; } }).filter(Boolean);
  const btn = (ms?.ready && can('inf.w') && igs.length ? `<button class="btn p" id="metaRefB" onclick="A.metaRefresh(${i.id})">↻ Meta’dan güncelle</button>` : '') + (can('inf.w') && igs.length ? ` <button class="btn" onclick="A.manualStats(${i.id})" title="Meta’nın vermediği takipçi, izlenme, etkileşim ve yaş/cinsiyet verisini elle gir">✎ Elle gir</button>` : '');
  const head = `<div class="row">${i.photo_url ? `<img src="${esc(safeUrl(i.photo_url))}" alt="${esc(i.name)}" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:2px solid var(--t)">` : ''}<h1 class="grow" style="margin:0">${esc(i.name)} ${blPill(i)}</h1><span>${i.accounts.map(hlink).join(' ')}</span></div>${infTabs(id, 'meta')}`;
  if (!igs.length) return shell('influencers', `${head}<div class="card"><p class="muted">Bu profilde Instagram hesabı yok; Meta verisi yalnızca Instagram hesapları için çekilir.</p></div>`);
  if (!md.length) return shell('influencers', `${head}<div class="card row"><div class="grow"><b>Henüz Meta verisi yok</b><div class="muted" id="metaMsg">${ms?.ready ? '“Meta’dan güncelle” ile son 30 paylaşımı (Reels izlenme, beğeni, yorum, paylaşım), Reels etkileşim ve hook oranını, haftalık/aylık izlenme-erişim-etkileşimi, günlük seriyi, takipçi/takipçi olmayan ve içerik türü kırılımlarını, kitle demografisini, markalı içerikleri ve iş birliği geçmişini çek.' : 'Meta bağlantısı hazır değil: Ayarlar › Entegrasyonlar › Meta.'}</div></div>${btn}</div>`);
  const ck = sessionStorage.mtchart || 'views';
  shell('influencers', head + md.map((d, n) => elleNote(d) + mtAccountHtml(d, { btn: n === 0 ? btn : '', msgId: n === 0, evalHtml: mtEvalCard(i.id, mi, mi?.accounts?.find((x) => x.account_id === d.account_id)) })).join('<hr>'));
}
A.metaRefresh = async (id) => {
  const b = $('#metaRefB'), msg = $('#metaMsg'); if (b) b.disabled = true; if (msg) msg.textContent = 'Meta üretici pazar yerinden alınıyor…';
  try {
    const r = await api(`/influencers/${id}/meta-refresh`, { body: {} });
    const f = r.accounts.map((a) => `@${a.handle}: ${numf(a.before)} → ${numf(a.followers)}`).join(', ');
    toast(`Meta’dan güncellendi${f ? ' — ' + f : ''}${r.demographics ? ' · kitle demografisi yazıldı' : ''}${r.email ? ' · iletişim e-postası eklendi' : ''}${r.warnings.length ? ' · uyarı: ' + r.warnings[0] : ''}`, 9000);
    // Güncellemeden sonra yapay zekâ yorumu kendiliğinden hazırlanır (anahtar varsa); sayfa önce yeni verilerle çizilir
    const mi = await api(`/influencers/${id}/meta-insight`).catch(() => null);
    if (mi?.ai && mi.accounts?.length) { sessionStorage.mtAiBusy = String(id); route(); A.mtAi(id); } else route();
  } catch (e) { if (msg) msg.textContent = e.message || 'Güncellenemedi'; if (b) b.disabled = false; }
};
// Eksik istatistikleri elle gir; Meta sonra o alanı veremezse elle girilen korunur
A.manualStats = async (id) => {
  const i = await api('/influencers/' + id); const igs = i.accounts.filter((a) => a.platform === 'instagram'); const acc = igs[0] || i.accounts[0];
  let dm = {}; try { dm = typeof i.demographics === 'string' ? JSON.parse(i.demographics || '{}') : (i.demographics || {}); } catch { dm = {}; }
  let man = {}; try { man = JSON.parse(acc?.manual || '{}') || {}; } catch { man = {}; }
  const mk = (k, on) => on ? ' <span class="pill" title="Elle girildi">elle</span>' : '';
  const AG = [['u18', '18 altı'], ['18_24', '18-24'], ['25_34', '25-34'], ['35_44', '35-44'], ['45p', '45+']];
  document.querySelector('.dlgwrap')?.remove();
  const w = document.createElement('div'); w.className = 'dlgwrap';
  w.innerHTML = `<form class="dlg qwdlg" role="dialog" aria-modal="true" aria-labelledby="msT" style="max-width:600px"><h3 id="msT" style="margin-top:0">İstatistikleri elle gir — ${esc(i.name)}</h3>
    <p class="muted" style="margin-top:0">Boş bıraktığın alan değişmez. Elle girdiğin değer “elle” olarak işaretlenir; “Meta’dan güncelle” o veriyi Meta’dan alabilirse günceller, alamazsa senin girdiğini silmez.</p>
    ${i.accounts.length > 1 ? `<label>Hesap<select name="account_id">${i.accounts.map((a) => `<option value="${a.id}" ${a.id === acc?.id ? 'selected' : ''}>${esc(a.platform)} · @${esc(a.handle || '')}</option>`).join('')}</select></label>` : `<input type="hidden" name="account_id" value="${acc?.id || ''}">`}
    <div class="row"><label>Takipçi${mk('followers', man.followers)}<input name="followers" inputmode="numeric" placeholder="${acc?.followers != null ? numf(acc.followers) : 'ör. 120.000'}"></label>
    <label>Ort. Reels izlenme${mk('avg_views', man.avg_views)}<input name="avg_views" inputmode="numeric" placeholder="${acc?.avg_views != null ? numf(acc.avg_views) : 'ör. 85.000'}"></label>
    <label>Etkileşim oranı %${mk('er', man.er)}<input name="er" inputmode="decimal" placeholder="${acc?.er != null ? String(acc.er).replace('.', ',') : 'ör. 4,5'}"></label></div>
    <h4 style="margin:14px 0 0">Kitle cinsiyeti${mk('g', dm.manual?.gender)} <span class="muted" style="font-weight:400">${dm.gender ? `şu an %${dm.gender.female} kadın / %${dm.gender.male} erkek` : 'veri yok'}</span></h4>
    <div class="row"><label>Kadın %<input name="g_female" inputmode="decimal"></label><label>Erkek %<input name="g_male" inputmode="decimal"></label></div>
    <h4 style="margin:14px 0 0">Kitle yaşı (%)${mk('a', dm.manual?.age)} <span class="muted" style="font-weight:400">${dm.age ? 'şu an ' + AG.map(([k, l]) => `${l} %${dm.age[k] ?? 0}`).join(', ') : 'veri yok'}; toplam 100</span></h4>
    <div class="row">${AG.map(([k, l]) => `<label>${l}<input name="a_${k}" inputmode="decimal"></label>`).join('')}</div>
    <div class="row" style="margin-top:14px"><button class="btn p">Kaydet</button><button type="button" class="btn" data-x>Vazgeç</button></div></form>`;
  document.body.appendChild(w);
  const close = () => w.remove(); w.onclick = (e) => { if (e.target === w) close(); }; w.querySelector('[data-x]').onclick = close;
  w.querySelector('form').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    const body = { account_id: +f.account_id || null, followers: f.followers, avg_views: f.avg_views, er: f.er, gender: { female: f.g_female, male: f.g_male }, age: Object.fromEntries(AG.map(([k]) => [k, f['a_' + k]])) };
    await api(`/influencers/${id}/manual-stats`, { body }); close(); toast('İstatistikler kaydedildi'); route();
  };
  w.querySelector('input:not([type=hidden])')?.focus();
};
A.metaBatch = async (btn, force) => {
  if (!confirm('Instagram hesabı olan ve son 7 günde Meta’dan güncellenmemiş tüm profiller sırayla güncellenecek (takipçi, etkileşim, izlenme, kitle). Bu birkaç dakika sürebilir. Başlatılsın mı?')) return;
  btn.disabled = true; let after = 0, ok = 0; const failed = [];
  try {
    for (let guard = 0; guard < 500; guard++) {
      const r = await api('/meta/refresh-batch', { body: { after_id: after, force: !!force } });
      ok += r.ok; failed.push(...r.failed); after = r.next_after;
      btn.textContent = `Güncelleniyor… ${ok} tamam${r.remaining ? `, ${r.remaining} kaldı` : ''}`;
      if (r.stopped) { toast(r.stopped, 10000); break; }
      if (r.done) break;
    }
    toast(`${ok} profil Meta’dan güncellendi${failed.length ? ` · ${failed.length} alınamadı (${failed.slice(0, 3).map((f) => f.name).join(', ')}${failed.length > 3 ? '…' : ''})` : ''}`, 10000);
  } catch (e) { toast(e.message, 10000); }
  route();
};
const MC_REC = { '': 'Öneri türü', most_relevant_for_me: 'Bana en uygun', high_ad_performance: 'Reklamda yüksek performans', most_ads_experience: 'En çok reklam deneyimi', similar_brands: 'Benzer markalarla çalışanlar', similar_audience: 'Benzer kitle', interested_in_collaboration: 'İş birliğine açık' };
// Meta’nın kabul ettiği ilgi alanları (creator_interests); serbest metin reddedilir
const MC_INT = { TRAVEL_AND_LEISURE_ACTIVITIES: 'Seyahat ve gezi', FOOD_AND_DRINK: 'Yeme-içme', FASHION: 'Moda', BEAUTY: 'Güzellik', FITNESS_AND_WORKOUTS: 'Fitness', SPORTS: 'Spor', HOME_AND_GARDEN: 'Ev ve bahçe', ANIMALS_AND_PETS: 'Hayvanlar', BOOKS_AND_LITERATURE: 'Kitap ve edebiyat', BUSINESS_FINANCE_AND_ECONOMICS: 'İş ve finans', EDUCATION_AND_LEARNING: 'Eğitim', GAMES_PUZZLES_AND_PLAY: 'Oyun', HISTORY_AND_PHILOSOPHY: 'Tarih ve felsefe', HOLIDAYS_AND_CELEBRATIONS: 'Özel günler', MUSIC_AND_AUDIO: 'Müzik', PERFORMING_ARTS: 'Sahne sanatları', SCIENCE_AND_TECH: 'Bilim ve teknoloji', TV_AND_MOVIES: 'Dizi ve film', VEHICLES_AND_TRANSPORTATION: 'Otomobil ve ulaşım', VISUAL_ARTS_ARCHITECTURE_AND_CRAFTS: 'Sanat, mimari ve el işi' };
A.mcInt = (el) => { const on = [...document.querySelectorAll('#mcf input[name=interests]:checked')]; if (on.length > 5) { el.checked = false; return toast('En çok 5 kategori seçilebilir'); } el.parentElement.classList.toggle('on', el.checked); };
const MC_AGE = { '': 'Yaş', '18_to_24': '18-24', '25_to_34': '25-34', '35_to_44': '35-44', '45_to_54': '45-54', '55_to_64': '55-64', '65_and_above': '65+' };
const mcSel = (name, map, v, label) => `<select name="${name}" aria-label="${esc(label)}">${Object.entries(map).map(([k, t]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
// Şehre göre kitle: havuzda (kayıtlı Meta verisi) ve isteğe bağlı Meta pazar yerinde, etkileşen hesaplarının ilk 5 şehrinde o şehrin payı
async function citySearchPage(ac, qs = {}) {
  const city = String(qs.sehir || '').trim(); const meta = qs.meta === '1';
  const head = `<div class="row"><h1 class="grow">Şehre göre influencer bul</h1><a class="btn" href="#/influencers">← Havuza dön</a></div>${ac ? appTabs('influencer', false, ac.influencer) : ''}`;
  const form = `<form class="card row" id="csf" style="align-items:flex-end"><label class="grow">Şehir<input name="sehir" value="${esc(city)}" placeholder="ör. Mersin" required></label><label>Kitle ülkesi<input name="country" value="${esc(qs.country || 'TR')}" maxlength="2" style="width:70px"></label><label class="ck" style="margin-bottom:8px"><input type="checkbox" name="meta" ${meta ? 'checked' : ''}> Meta pazar yerinde yeni üretici de ara</label><button class="btn p">Bul</button></form>
    <p class="muted">Meta, üreticinin bu ayki <b>etkileşen hesaplarının</b> en çok 5 şehrini verir (tüm takipçilerin değil). “Şehir payı” o şehrin yüzdesi; ilk 5’te değilse boş kalır. Havuz sonucu kayıtlı Meta verisinden gelir (istek atmaz); pazar yeri araması aday başına Meta’ya sorar ve biraz sürer. Sanal Yönetim’de “Mersin’den influencer bul” dediğinde Mira aynı veriyle çalışır.</p>`;
  if (!city) { shell('influencers', head + form); return csBind(); }
  shell('influencers', head + form + '<p class="muted">Aranıyor…</p>'); csBind();
  const r = await api(`/meta/audience-city?city=${encodeURIComponent(city)}&country=${encodeURIComponent(qs.country || 'TR')}${meta ? '&meta=1' : ''}`);
  const pct = (v) => (v == null ? '<span class="muted">—</span>' : `<b>%${numf(v)}</b>`);
  const poolT = r.pool.rows.length ? `<div class="scroll"><table><tr><th>Üretici</th><th class="n">${esc(r.city)} payı</th><th class="n">Ülke payı</th><th class="n">Takipçi</th><th class="n">ER</th><th class="n">Ort. izlenme</th><th>Kendi şehri</th><th>İlk 5 şehir</th><th>Veri</th></tr>
    ${r.pool.rows.map((x) => `<tr><td><a href="#/influencer/${x.id}">${esc(x.ad)}</a> ${x.hesap ? hlink({ handle: x.hesap, platform: 'instagram' }) : ''}${x.kara_liste ? ' <span class="pill w">kara liste</span>' : ''}</td><td class="n">${pct(x.sehir_payi)}</td><td class="n">${pct(x.ulke_payi)}</td><td class="n">${numf(x.takipci)}</td><td class="n">${x.er != null ? '%' + numf(x.er) : '—'}</td><td class="n">${numf(x.ort_izlenme)}</td><td>${esc(x.kendi_sehri || '')}</td><td class="muted" style="font-size:12px">${esc(x.ilk_5_sehir || '')}</td><td class="muted">${esc(x.veri_tarihi || '')}</td></tr>`).join('')}</table></div>`
    : '<p class="muted">Havuzda bu şehirde kitlesi görünen ya da bu şehirde yaşayan üretici bulunamadı.</p>';
  const mk = r.market;
  const mkT = !mk ? '' : mk.rows.length ? `<div class="scroll"><table><tr><th>Üretici</th><th class="n">${esc(r.city)} payı</th><th class="n">Ülke payı</th><th class="n">Takipçi</th><th>Kategori</th><th>İlk 5 şehir</th><th></th></tr>
    ${mk.rows.map((x) => `<tr><td>${x.picture ? `<img src="${esc(safeUrl(x.picture))}" alt="" style="width:28px;height:28px;border-radius:50%;vertical-align:middle;object-fit:cover"> ` : ''}${hlink({ handle: x.username, platform: 'instagram' })}${x.ad ? ` <span class="muted">${esc(x.ad)}</span>` : ''}</td><td class="n">${pct(x.sehir_payi)}</td><td class="n">${pct(x.ulke_payi)}</td><td class="n">${numf(x.takipci)}</td><td>${esc(x.kategori || '')}</td><td class="muted" style="font-size:12px">${esc(x.ilk_5_sehir || (x.hata ? 'veri alınamadı' : ''))}</td><td class="nw">${x.in_pool ? `<a class="btn s" href="#/influencer/${x.in_pool}">Havuzda ›</a>` : `<a class="btn s" href="#/influencers/meta/${encodeURIComponent(x.username)}">İncele</a>`}</td></tr>`).join('')}</table></div>`
    : '<p class="muted">Meta pazar yerinde aday bulunamadı.</p>';
  shell('influencers', head + form + `<h2>Havuzda <span class="muted" style="font-weight:400;font-size:14px">${r.pool.rows.length} üretici${r.pool.meta_verisi_olmayan ? ` · ${r.pool.meta_verisi_olmayan} Instagram hesabında şehir verisi yok (Meta’dan güncellenince eklenir)` : ''}</span></h2>${poolT}${mk ? `<h2>Meta pazar yerinde <span class="muted" style="font-weight:400;font-size:14px">${mk.checked} aday kontrol edildi</span></h2>${mkT}` : ''}`);
  csBind();
}
function csBind() { const f = $('#csf'); if (f) f.onsubmit = (e) => { e.preventDefault(); const d = new FormData(f); location.hash = `#/influencers/sehir?sehir=${encodeURIComponent(d.get('sehir'))}&country=${encodeURIComponent(String(d.get('country') || 'TR').toUpperCase())}${d.get('meta') ? '&meta=1' : ''}`; }; }
async function metaSearchPage(ac) {
  const ms = await api('/integrations/meta').catch(() => null);
  const head = `<div class="row"><h1 class="grow">Influencer havuzu</h1><a class="btn" href="#/influencers">← Havuza dön</a></div>${ac ? appTabs('influencer', false, ac.influencer) : ''}`;
  if (!ms?.ready) return shell('influencers', `${head}<div class="card"><h3>Meta’da üretici bul</h3><p class="muted">Bu ekran için Meta (Instagram üretici pazar yeri) bağlantısı gerekir.</p><a class="btn p" href="#/integrations">Ayarlar › Entegrasyonlar</a></div>`);
  const f = JSON.parse(sessionStorage.mf || '{"country":"TR"}');
  shell('influencers', `${head}<h2 style="margin-top:4px">Meta’da üretici bul <span class="pill">@${esc(ms.ig_username || '')}</span></h2>
  <form class="card" id="mcf"><div class="row"><input name="q" class="grow" placeholder="Anahtar kelime (ör. yemek, makyaj, kahve)" value="${esc(f.q || '')}"><input name="username" placeholder="ya da kullanıcı adı" value="${esc(f.username || '')}" size="16"></div>
  <div class="row" style="margin-top:8px"><input name="country" placeholder="Ülke (TR)" value="${esc(f.country || '')}" size="6"><input name="min" inputmode="numeric" placeholder="En az takipçi" value="${esc(f.min || '')}" size="10"><input name="max" inputmode="numeric" placeholder="En çok takipçi" value="${esc(f.max || '')}" size="10">${mcSel('gender', { '': 'Üretici cinsiyeti', female: 'Kadın', male: 'Erkek' }, f.gender || '', 'Üretici cinsiyeti')}${mcSel('age', MC_AGE, f.age || '', 'Üretici yaşı')}</div>
  <div class="mcint" role="group" aria-label="Kategori (Meta ilgi alanı, en çok 5)"><b class="muted">Kategori:</b>${Object.entries(MC_INT).map(([k, t]) => `<label class="chip ${String(f.interests || '').split(',').includes(k) ? 'on' : ''}"><input type="checkbox" name="interests" value="${k}" ${String(f.interests || '').split(',').includes(k) ? 'checked' : ''} onchange="A.mcInt(this)"> ${esc(t)}</label>`).join('')}</div>
  <div class="row" style="margin-top:8px"><b class="muted">Kitlesi:</b>${mcSel('aud_gender', { '': 'Çoğunluk cinsiyet', female: 'Kadın', male: 'Erkek' }, f.aud_gender || '', 'Kitle cinsiyeti')}${mcSel('aud_age', MC_AGE, f.aud_age || '', 'Kitle yaşı')}<input name="aud_country" placeholder="Kitle ülkesi (TR)" value="${esc(f.aud_country || '')}" size="10">${mcSel('rec', MC_REC, f.rec || '', 'Öneri türü')}${mcSel('activity', { '': 'Son paylaşım', last_7_days: 'Son 7 gün', last_30_days: 'Son 30 gün', last_90_days: 'Son 90 gün' }, f.activity || '', 'Son paylaşım')}</div>
  <div class="row" style="margin-top:8px"><input name="similar" placeholder="Şu hesaplara benzer (virgülle, en çok 5)" value="${esc(f.similar || '')}" class="grow"><label class="row" style="margin:0;gap:4px"><input type="checkbox" name="verified" value="1" ${f.verified ? 'checked' : ''}> Doğrulanmış</label><label class="row" style="margin:0;gap:4px"><input type="checkbox" name="has_email" value="1" ${f.has_email ? 'checked' : ''}> Açık e-postası var</label><button class="btn p">Ara</button><button type="button" class="btn" onclick="sessionStorage.mf='{&quot;country&quot;:&quot;TR&quot;}';route()">Temizle</button></div></form>
  <div id="mcres"><p class="muted">Filtreleri seçip “Ara”ya bas. Kullanıcı adı yazarsan diğer filtreler kullanılmaz; anahtar kelime ile “benzer hesaplar” birlikte kullanılamaz.</p></div>`);
  $('#mcf').onsubmit = (e) => { e.preventDefault(); const d = formData(e.target); d.interests = new FormData(e.target).getAll('interests').join(','); sessionStorage.mf = JSON.stringify(Object.fromEntries(Object.entries(d).filter(([, v]) => v))); A.mcSearch(); };
  if (Object.keys(f).some((k) => k !== 'country' && f[k])) A.mcSearch();
}
A.mcSearch = async (after) => {
  const box = $('#mcres'); if (!box) return; const f = JSON.parse(sessionStorage.mf || '{}');
  const qs = new URLSearchParams(Object.entries({ ...f, ...(after ? { after } : {}) }).filter(([, v]) => v)).toString();
  if (!after) { box.innerHTML = '<p class="muted">Meta’da aranıyor…</p>'; window._mc = []; }
  let r; try { r = await api('/meta/creators?' + qs); } catch (e) { box.innerHTML = `<div class="warn">${esc(e.message)}</div>`; return; }
  window._mc = [...(window._mc || []), ...r.rows]; const rows = window._mc;
  box.innerHTML = (r.test_data ? '<div class="warn" style="margin-bottom:10px"><b>Meta şu an test verisi gösteriyor.</b> Uygulama incelemesi (App Review) onaylanana kadar sonuçlar örnek hesaplardır; havuza eklenmez ve profiller güncellenmez.</div>' : '') + (r.notice ? `<div class="warn" style="margin-bottom:10px">${esc(r.notice)}</div>` : '') + (rows.length ? `<div class="scroll"><table><tr><th>Üretici</th><th class="n">Takipçi</th><th>Kategori</th><th class="hide-m">Hakkında</th><th></th></tr>${rows.map((c, n) => `<tr><td><div class="row" style="gap:8px;flex-wrap:nowrap">${c.picture ? `<img class="av" src="${esc(safeUrl(c.picture))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="av av0" aria-hidden="true">@</span>'}<div>${c.username ? `<a href="#/influencers/meta/${encodeURIComponent(c.username)}" title="Meta verilerini gör"><b>@${esc(c.username)}</b></a> <a href="https://www.instagram.com/${encodeURIComponent(c.username)}/" target="_blank" rel="noopener" class="muted" title="Instagram’da aç">↗</a>` : esc(c.page_name || '—')} ${c.verified ? '<span class="pill g">✓</span>' : ''}${c.not_in_marketplace ? ' <span class="pill" title="Meta üretici pazar yerinde görünmüyor; temel profil Business Discovery’den">Pazar yerinde değil</span>' : ''}<div>${(c.badges || []).map((b) => `<span class="pill">${esc(badgeTxt(b))}</span>`).join(' ')}</div></div></div></td><td class="n">${numf(c.followers)}</td><td>${esc(c.category || '')}${c.country ? `<div class="muted">${esc(c.country)}</div>` : ''}</td><td class="hide-m"><span class="muted">${esc(c.biography || '')}</span></td><td style="white-space:nowrap">${c.username && !c.test ? `<a class="btn s" href="#/influencers/meta/${encodeURIComponent(c.username)}">Profili incele</a> ` : ''}${c.in_pool ? `<a class="btn s" href="#/influencer/${c.in_pool}/meta">Havuzda ›</a>` : c.test ? '<span class="pill">Test</span>' : c.username ? `<button class="btn s p" onclick="A.mcAdd(${n},this)">+ Havuza ekle</button>` : ''}</td></tr>`).join('')}</table></div>${r.after ? `<div class="row" style="margin-top:10px"><button class="btn" onclick="this.disabled=true;A.mcSearch(${jsAttr(r.after)})">Daha fazla göster</button></div>` : ''}` : '<p class="muted">Bu filtrelerle üretici bulunamadı.</p>');
};
// Havuza eklemeden Meta profili önizlemesi: tüm veriler + sinyaller, üstte “+ Havuza ekle”
async function metaPreviewPage(handle, ac) {
  const h = String(handle || '').replace(/^@/, '').toLowerCase();
  const head = `<div class="row"><h1 class="grow">@${esc(h)}</h1><a class="btn" href="#/influencers/meta">← Aramaya dön</a></div>`;
  shell('influencers', `${head}<div class="card"><p class="muted" id="mpv">Meta üretici pazar yerinden alınıyor… (Reels, kitle, dönemler; birkaç saniye sürer)</p></div>`);
  let r; try { r = await api('/meta/creators/preview?username=' + encodeURIComponent(h), { keep: true }); }
  catch (e) { const el = $('#mpv'); if (el) el.outerHTML = `<div class="warn">${esc(e.message)}</div>`; return; }
  if (!location.hash.startsWith('#/influencers/meta/')) return;
  const d = { ...r.data, handle: h };
  const btn = r.in_pool ? `<a class="btn p" href="#/influencer/${r.in_pool}/meta">Havuzda · profili aç ›</a>` : `<button class="btn p" id="mpvAdd" onclick="A.mpvAdd(${jsAttr(h)}, ${jsAttr(d.category || '')})">+ Havuza ekle</button>`;
  const ev = r.signals ? mtEvalCard(0, { ai: false, preview: true }, { ...r.signals, account_id: 0, ai: null }) : '';
  shell('influencers', `${head}<p class="muted" style="margin-top:-6px">Havuza eklemeden önizleme. Eklersen bu veriler Meta’ya yeniden gidilmeden profiline yazılır (yapay zekâ anahtarı varsa yorum da hazırlanır).</p>` + mtAccountHtml(d, { btn, msgId: true, evalHtml: ev, note: 'Önizleme · ' + esc(new Date(d.fetched_at).toLocaleString('tr-TR')) }));
}
A.mpvAdd = async (h, cat) => {
  const b = $('#mpvAdd'); if (b) { b.disabled = true; b.textContent = 'Ekleniyor…'; }
  try {
    const r = await api('/meta/creators/add', { body: { username: h, category: cat } });
    toast(r.existed ? `@${h} zaten havuzdaydı` : `@${h} havuza eklendi${r.warning ? ' · ' + r.warning : ''}`, 7000);
    location.hash = `#/influencer/${r.id}/meta`;
    if (!r.existed) { const mi = await api(`/influencers/${r.id}/meta-insight`).catch(() => null); if (mi?.ai && mi.accounts?.length) A.mtAi(r.id); }
  } catch (e) { if (b) { b.disabled = false; b.textContent = '+ Havuza ekle'; } toast(e.message, 8000); }
};
A.mcAdd = async (n, btn) => {
  const c = window._mc?.[n]; if (!c) return; btn.disabled = true; btn.textContent = 'Ekleniyor…';
  try {
    const r = await api('/meta/creators/add', { body: { username: c.username, category: c.category } });
    c.in_pool = r.id; btn.outerHTML = `<a class="btn s" href="#/influencer/${r.id}">Havuzda ›</a>`;
    toast(r.existed ? `@${c.username} zaten havuzdaydı` : `@${c.username} havuza eklendi${r.warning ? ' · ' + r.warning : ' · metrikler Meta’dan alındı'}`, 8000);
  } catch (e) { btn.disabled = false; btn.textContent = '+ Havuza ekle'; toast(e.message, 8000); }
};
A.gmailConnect = async () => { const r = await api('/integrations/gmail/connect', { body: {} }); location.href = r.url; };
A.gmailDisconnect = async () => { if (confirm('Gmail bağlantısı kesilecek ve saklanan tokenlar silinecek. Devam edilsin mi?')) { await api('/integrations/gmail/disconnect', { body: {} }); toast('Gmail bağlantısı kesildi'); route(); } };
A.parasutConnect = async () => { const r = await api('/integrations/parasut/connect', { body: {} }); location.href = r.url; };
A.parasutDisconnect = async () => { if (confirm('Paraşüt bağlantısı kesilecek ve saklanan tokenlar silinecek. Devam edilsin mi?')) { await api('/integrations/parasut/disconnect', { body: {} }); toast('Paraşüt bağlantısı kesildi'); route(); } };
async function audit(_id, _sub, qs = {}) {
  const q = new URLSearchParams(Object.entries(qs).filter(([, v]) => v)).toString();
  const [rows, ents] = await Promise.all([api('/audit' + (q ? '?' + q : '')), api('/audit/entities')]);
  shell('audit', `<h1>İşlem geçmişi</h1><p class="muted">Kayıtlar yalnızca eklenir; düzenlenemez veya silinemez. Fiyat, finans, içerik, kullanıcı ve giriş işlemleri tutulur.</p>
  <form class="row" id="auf"><select name="entity"><option value="">Tüm kayıt türleri</option>${ents.map((e) => `<option value="${esc(e.entity)}" ${qs.entity === e.entity ? 'selected' : ''}>${esc(e.entity)} (${e.n})</option>`).join('')}</select><select name="user_id"><option value="">Tüm kullanıcılar</option>${ME.users.map((x) => `<option value="${x.id}" ${+qs.user_id === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select><input type="date" name="from" value="${esc(qs.from || '')}"><input type="date" name="to" value="${esc(qs.to || '')}"><input name="q" placeholder="İşlem veya detay ara" value="${esc(qs.q || '')}"><button class="btn p">Filtrele</button><a class="btn" href="#/audit">Temizle</a></form>
  <table><tr><th>Zaman</th><th>Kullanıcı</th><th>İşlem</th><th>Kayıt</th><th>Detay</th></tr>${rows.map((a) => `<tr><td>${new Date(a.at).toLocaleString('tr-TR')}</td><td>${esc(a.user || 'Müşteri bağlantısı')}</td><td>${esc(a.action)}</td><td>${esc(a.entity)} #${a.entity_id ?? ''}</td><td class="muted" style="max-width:420px;word-break:break-word">${esc(a.detail)}</td></tr>`).join('')}</table>`);
  $('#auf').onsubmit = (e) => { e.preventDefault(); const p = new URLSearchParams(Object.entries(formData(e.target)).filter(([, v]) => v)).toString(); location.hash = '#/audit' + (p ? '?' + p : ''); };
}


// =====================================================================
// Kampanya sonrası özellikler: takvim, kullanım hakları, ödemeler, rapor,
// karne/öneri, Meta Ads, brief/sözleşme, güvenlik
// =====================================================================
const RSTATE = { aktif: ['Aktif', 'g'], bitiyor: ['Bitiyor', 'w'], bitti: ['Bitti', 'r'], yayin_bekleniyor: ['Yayın bekleniyor', ''], tanimsiz: ['Süre tanımsız', ''] };
const PDOC_TR = { fatura: 'Fatura', smm: 'Serbest meslek makbuzu', gider_pusulasi: 'Gider pusulası', yok: 'Belge gerekmiyor' };
const fileToDataUrl = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });

// ---------- İçerik takvimi (tüm kampanyalar) ----------
async function calendarPage(_id, _sub, qs = {}) {
  const f = JSON.parse(sessionStorage.calf || '{}');
  const show = JSON.parse(sessionStorage.calk || '{"pub":1,"due":1,"post":1,"shoot":1}');
  const qp = new URLSearchParams(Object.entries({ month: qs.m, ...f }).filter(([, v]) => v)).toString();
  const [d, brandsL, camps, infs] = await Promise.all([api('/calendar' + (qp ? '?' + qp : '')), api('/brands'), api('/campaigns'), api('/influencers')]);
  const [y, m] = d.month.split('-').map(Number);
  const mv = (k) => { const dt = new Date(Date.UTC(y, m - 1 + k, 1)); return dt.toISOString().slice(0, 7); };
  const first = (new Date(y, m - 1, 1).getDay() + 6) % 7; const days = new Date(y, m, 0).getDate(); const todayStr = d.today || isoD(new Date());
  const who = (x) => x.handle ? '@' + x.handle : x.influencer || x.title || '?';
  const dchip = (x, kind) => `<a href="#/campaign/${x.campaign_id}/deliv" class="pill ck-${kind} ${x.late_delivery || x.late_publish ? 'r' : x.status === 'yayinda' ? 'g' : ''}" title="${esc(x.brand)} · ${esc(x.campaign)} · ${esc(x.status_tr)}">${x.late_delivery || x.late_publish ? '⚠ ' : ''}${kind === 'due' ? '⏱ ' : '▶ '}${esc(x.influencer || '?')} · ${esc(x.type_tr)}</a>`;
  const schip = (x) => `<a href="#/shoots" class="pill ck-shoot ${x.status === 'iptal' ? 'r' : ''}" title="${esc(['Çekim', x.start_time, x.influencer, x.brand, x.location].filter(Boolean).join(' · '))}">🎬 ${esc(x.start_time || '')} ${esc(who(x))}${x.location ? ' · ' + esc(x.location) : ''}</a>`;
  const pchip = (x) => `<a href="#/posts" class="pill ck-post ${x.status === 'paylasildi' ? 'g' : ''}" title="${esc(['Paylaşım', x.time, x.influencer, x.platform_tr, x.type_tr, x.brand, x.status_tr].filter(Boolean).join(' · '))}">📣 ${esc(x.time || '')} ${esc(who(x))} · ${esc(x.type_tr)}</a>`;
  const opt = (list, sel) => list.map((x) => `<option value="${x.id}" ${String(sel) === String(x.id) ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  // Gündem cümlesi: "Bugün @ayse’nin Instagram Reels paylaşımı var", "Perşembe 14:00 @ali’nin Kadıköy’de çekimi var"
  const dayWord = (ds) => ds === todayStr ? 'Bugün' : ds === addD(todayStr, 1) ? 'Yarın' : shootDay(ds, true);
  const line = (x) => {
    const t = x.time ? ' ' + esc(x.time) : '';
    const name = `<b>${esc(who(x))}</b>`;
    if (x.kind === 'shoot') return `🎬 ${dayWord(x.date)}${t}: ${name} için ${x.location ? `<b>${esc(x.location)}</b>’da ` : ''}çekim${x.brand ? ` <span class="muted">· ${esc(x.brand)}</span>` : ''}${x.maps_url ? ` <a href="${esc(safeUrl(x.maps_url))}" target="_blank" rel="noopener">harita</a>` : ''}`;
    if (x.kind === 'post') return `📣 ${dayWord(x.date)}${t}: ${name} ${esc(x.platform_tr)} ${esc(x.type_tr)} paylaşımı${x.brand ? ` <span class="muted">· ${esc(x.brand)}</span>` : ''}`;
    if (x.kind === 'publish') return `▶ ${dayWord(x.date)}: ${name} ${esc(x.type_tr)} yayını <span class="muted">· ${esc(x.brand)} · ${esc(x.status_tr)}</span>`;
    return `⏱ ${dayWord(x.date)}: ${name} ${esc(x.type_tr)} taslağı teslim <span class="muted">· ${esc(x.brand)} · ${esc(x.status_tr)}</span>`;
  };
  const ag = d.agenda.filter((x) => show[x.kind === 'publish' ? 'pub' : x.kind]);
  const agToday = ag.filter((x) => x.date === todayStr); const agNext = ag.filter((x) => x.date !== todayStr);
  const tog = (k, t) => `<label class="ckt ck-${k}"><input type="checkbox" ${show[k] ? 'checked' : ''} onchange="A.calKind('${k}',this.checked)"> ${t}</label>`;
  shell('calendar', `<div class="row"><h1 class="grow" style="margin:0">İçerik takvimi</h1><a class="btn" href="#/calendar?m=${mv(-1)}">‹</a><b>${new Date(y, m - 1, 1).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })}</b><a class="btn" href="#/calendar?m=${mv(1)}">›</a><a class="btn s" href="#/calendar">Bu ay</a></div>
  <div class="card agenda"><div class="row" style="margin:0 0 6px"><h3 class="grow" style="margin:0">Bugün</h3><a class="btn s" href="#/posts">Paylaşım takvimi</a><a class="btn s" href="#/shoots">Çekim takvimi</a></div>
    ${agToday.length ? agToday.map((x) => `<div class="agl">${line(x)}</div>`).join('') : '<div class="muted">Bugün planlı çekim ya da paylaşım yok.</div>'}
    ${agNext.length ? `<h4 style="margin:12px 0 4px">Önümüzdeki 7 gün</h4>${agNext.map((x) => `<div class="agl">${line(x)}</div>`).join('')}` : ''}</div>
  <form class="row" onchange="A.calFilter(this)">
    <select name="brand_id"><option value="">Tüm markalar</option>${opt(brandsL, f.brand_id)}</select>
    <select name="campaign_id"><option value="">Tüm kampanyalar</option>${opt(camps, f.campaign_id)}</select>
    <select name="influencer_id"><option value="">Tüm influencerlar</option>${opt(infs, f.influencer_id)}</select>
  </form>
  <div class="row">${tog('shoot', '🎬 Çekim')}${tog('post', '📣 Paylaşım')}${tog('pub', '▶ Yayın tarihi')}${tog('due', '⏱ Taslak teslim')}<span class="muted"><span class="pill r">kırmızı</span> gecikmiş · <span class="pill g">yeşil</span> yayında/paylaşıldı</span></div>
  ${d.unscheduled ? `<p class="muted">${d.unscheduled} içeriğin henüz tarihi yok.</p>` : ''}
  ${d.late.length ? `<div class="warn"><b>Geciken içerikler (${d.late.length})</b>${d.late.map((x) => `<div><a href="#/campaign/${x.campaign_id}/deliv">${esc(x.influencer)} · ${esc(x.type_tr)}</a> <span class="muted">${esc(x.brand)} · ${esc(x.campaign)} · ${x.late_delivery ? 'teslim ' + esc(x.due_date) : 'yayın ' + esc(x.publish_date)} · ${esc(x.status_tr)}</span></div>`).join('')}</div>` : ''}
  <div class="cal">${['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((x) => `<b>${x}</b>`).join('')}${'<div></div>'.repeat(first)}${Array.from({ length: days }, (_, i) => {
    const ds = `${d.month}-${String(i + 1).padStart(2, '0')}`;
    return `<div class="${ds === todayStr ? 'today' : ''}"><b>${i + 1}</b>${show.shoot ? d.shoots.filter((x) => x.date === ds && x.status !== 'iptal').map(schip).join('') : ''}${show.post ? d.posts.filter((x) => x.date === ds).map(pchip).join('') : ''}${show.due ? d.items.filter((x) => x.due_date === ds).map((x) => dchip(x, 'due')).join('') : ''}${show.pub ? d.items.filter((x) => x.publish_date === ds && !x.publish_planned).map((x) => dchip(x, 'pub')).join('') : ''}</div>`;
  }).join('')}</div>`);
}
A.calFilter = (form) => { sessionStorage.calf = JSON.stringify(Object.fromEntries(Object.entries(formData(form)).filter(([, v]) => v))); route(); };
A.calKind = (k, on) => { const s = JSON.parse(sessionStorage.calk || '{"pub":1,"due":1,"post":1,"shoot":1}'); s[k] = on ? 1 : 0; sessionStorage.calk = JSON.stringify(s); route(); };

// ---------- Kullanım hakları ----------
async function rightsPage(_id, _sub, qs = {}) {
  const d = await api('/rights' + (qs.state ? '?state=' + qs.state : ''));
  const f = (k, t) => `<a class="btn s ${qs.state === k || (!qs.state && !k) ? 'p' : ''}" href="#/rights${k ? '?state=' + k : ''}">${t}${k && d.counts[k] ? ' (' + d.counts[k] + ')' : ''}</a>`;
  shell('rights', `<div class="row"><h1 class="grow">Hukuk</h1></div>${hukukTabs('rights')}<h2 style="margin-top:6px">Kullanım hakları</h2><p class="muted">Bitiş tarihi, yayın tarihi + kullanım süresi (ay) ile otomatik hesaplanır; elle girilen bitiş korunur. Bitişe ${d.warn_days} gün kala kampanya sorumlusuna “uzatma teklifi gönder” görevi düşer.</p>
  <div class="row">${f('', 'Tümü')}${f('bitiyor', 'Bitiyor')}${f('aktif', 'Aktif')}${f('bitti', 'Bitti')}${f('yayin_bekleniyor', 'Yayın bekleniyor')}</div>
  <div class="scroll"><table><tr><th>Üretici</th><th>Marka · Kampanya</th><th>İçerik</th><th>Hak</th><th>Başlangıç</th><th>Bitiş</th><th class="n">Kalan</th><th>Durum</th></tr>
  ${d.rows.map((r) => `<tr><td>${esc(r.influencer || '-')}</td><td><a href="#/campaign/${r.campaign_id}/deliv">${esc(r.brand)} · ${esc(r.campaign)}</a></td><td>${ITEMS[r.type] || r.type}</td><td>${r.paid_ad_permission ? 'Reklam' : ''}${r.paid_ad_permission && r.organic_usage ? ' + ' : ''}${r.organic_usage ? 'Organik' : ''}${r.usage_months ? ` · ${r.usage_months} ay` : ''}${r.usage_platform ? ` · ${esc(r.usage_platform)}` : ''}</td><td>${esc(r.usage_start || '—')}</td><td>${esc(r.usage_end || '—')}</td><td class="n">${r.days_left == null ? '—' : r.days_left < 0 ? Math.abs(r.days_left) + ' gün önce' : r.days_left + ' gün'}</td><td><span class="pill ${RSTATE[r.state][1]}">${RSTATE[r.state][0]}</span></td></tr>`).join('') || '<tr><td colspan="8" class="muted">Kayıt yok</td></tr>'}</table></div>`);
}

// ---------- Influencer ödemeleri ----------
// Influencer ödeme yöntemleri — sunucudaki lib/payment_methods.js ile aynı hesap. Tutar = influencer'ın istediği net (alış).
const PAYM = {
  fatura: { label: 'Fatura (+%20 KDV)', short: 'Fatura', kdv: 0.20 },
  tevkifatli: { label: 'Tevkifatlı fatura (625 Ticari reklam, 3/10)', short: 'Tevkifatlı fatura', kdv: 0.20, tevkifat: 0.3 },
  istisna: { label: 'İstisna ile ödeme (%15 stopaj)', short: 'İstisna', stopaj: 0.15 },
  gider_pusulasi: { label: 'Gider pusulası (%10 stopaj)', short: 'Gider pusulası', stopaj: 0.10 },
  elden: { label: 'Elden (nakit, belgesiz)', short: 'Elden', cash_hand: true },
};
const rr2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
function payCalc(method, net) {
  const n = rr2(net); const m = PAYM[method];
  const o = { net: n, kdv: 0, tevkifat: 0, stopaj: 0, gross: n, to_influencer: n, to_state: 0, bank_withholding: 0, bank_out: n, cost: n, cash: n };
  if (!m || !(n > 0)) return o;
  if (m.cash_hand) return o;
  if (m.kdv) { o.kdv = rr2(n * m.kdv); o.tevkifat = rr2(o.kdv * (m.tevkifat || 0)); o.to_influencer = rr2(n + o.kdv - o.tevkifat); o.bank_out = o.to_influencer; o.to_state = o.tevkifat; o.cash = rr2(n + o.kdv); o.gross = o.cash; }
  else { o.gross = rr2(n / (1 - m.stopaj)); o.stopaj = rr2(o.gross - n); o.cost = o.gross; o.cash = o.gross; if (method === 'istisna') { o.bank_out = o.gross; o.bank_withholding = o.stopaj; } else { o.bank_out = n; o.to_state = o.stopaj; } }
  return o;
}
function payCalcHtml(method, net, cur = 'TRY') {
  const m = PAYM[method]; if (!m) return '<span class="muted">Ödeme yöntemi seçilmedi.</span>'; const b = payCalc(method, net); if (!(b.net > 0)) return '';
  if (m.kdv) return `Net ${money(b.net, cur)} + KDV ${money(b.kdv, cur)}${b.tevkifat ? ` − tevkifat ${money(b.tevkifat, cur)}` : ''} → <b>influencer’a ${money(b.to_influencer, cur)}</b>${b.tevkifat ? ` · vergi dairesine ${money(b.tevkifat, cur)} (KDV tevkifatı)` : ''} <span class="muted">· KDV indirilir, gider ${money(b.cost, cur)}</span>`;
  if (m.cash_hand) return `Influencer’a <b>elden net ${money(b.net, cur)}</b> ödenir · KDV ve stopaj yok <span class="muted">· ajansa gider ${money(b.cost, cur)}</span>`;
  if (method === 'istisna') return `İstisna hesabına <b>brüt ${money(b.gross, cur)}</b> gönderilir → banka %15 stopajı (${money(b.stopaj, cur)}) keser → influencer’a net ${money(b.net, cur)} geçer <span class="muted">· ajansa gider ${money(b.cost, cur)}, ayrıca vergi ödemesi yok</span>`;
  return `Influencer’a <b>net ${money(b.net, cur)}</b> ödenir · %${m.stopaj * 100} stopaj ${money(b.stopaj, cur)} muhtasarla vergi dairesine <span class="muted">· ajansa toplam gider ${money(b.cost, cur)}</span>`;
}
const payExtra = (method, net) => { const b = payCalc(method, net); return rr2(b.cost - b.net); };
// ---- Gelir / Gider (e-tablonun panel karşılığı): aylık GİDER | GELİR | BEKLENEN + yıllık özet ----
const LKIND = ['İM', 'Genel', 'Vergi', 'Şahsi', 'Sponsorluk', 'Destek', 'Diğer'];
const LFORM = ['Fatura', 'Tevkifatlı', 'İstisna', 'Gider Pusulası', 'Elden', 'Şahsi', 'Yok'];
const LSRC = { excel: ['Excel', ''], parasut: ['Paraşüt', 'g'], manuel: ['Elle', 'w'] };
const ayAdi = (m) => new Date(m + '-15T12:00:00Z').toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
const ayKaydir = (m, d) => { const [y, mo] = m.split('-').map(Number); const t = new Date(Date.UTC(y, mo - 1 + d, 15)); return t.toISOString().slice(0, 7); };
const lnum = (n) => n == null || n === '' ? '' : Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
let LED = null;
async function ledgerPage(_a, _b, qs = {}) {
  const d = await api('/ledger' + (qs.ay ? '?month=' + qs.ay : '')); const y = await api('/ledger/year?year=' + d.month.slice(0, 4)); LED = d;
  const w = can('finance.w'); const G = d.rows.filter((r) => r.side === 'gider'), I = d.rows.filter((r) => r.side === 'gelir'), T = d.totals;
  shell('ledger', `<div class="row" style="align-items:center"><h1 class="grow">Gelir / Gider</h1>
    <a class="btn s" href="#/ledger?ay=${ayKaydir(d.month, -1)}" aria-label="Önceki ay">‹</a><select onchange="location.hash='#/ledger?ay='+this.value" aria-label="Ay">${[...new Set([d.month, ...d.months])].sort().reverse().map((m) => `<option value="${m}" ${m === d.month ? 'selected' : ''}>${ayAdi(m)}</option>`).join('')}</select><a class="btn s" href="#/ledger?ay=${ayKaydir(d.month, 1)}" aria-label="Sonraki ay">›</a>
    ${w ? `<label class="btn" style="margin:0;cursor:pointer">Excel’den içe aktar<input type="file" accept=".xlsx" style="display:none" onchange="A.ledImport(this)"></label>` : ''}</div>
  <p class="muted" style="max-width:90ch">${d.imported ? `E-tablodan aktarılan ${d.imported} satır ${d.cutoff ? esc(new Date(d.cutoff + 'T12:00:00Z').toLocaleDateString('tr-TR')) + ' tarihine kadar' : ''}; sonrası Paraşüt kasa/banka hareketlerinden kendiliğinden gelir (eşleşen influencer ödemesi varsa KDV, stopaj ve resmiyet doldurulur).` : 'Satırlar Paraşüt kasa/banka hareketlerinden gelir. Eski e-tablonu “Excel’den içe aktar” ile yükleyebilirsin.'} Elden/şahsi ödemeleri “+ Ekle” ile gir; ✎ ile düzelttiğin satır bir daha otomatik değişmez.</p>
  <div class="kpi"><div>Gelir (KDV hariç)<b>${money(T.gelir)}</b><span class="muted">KDV ${money(T.gelir_kdv)}</span></div><div>Gider<b>${money(T.gider)}</b><span class="muted">${Object.entries(T.gider_by_kind).map(([k, v]) => `${esc(k)} ${money(v)}`).join(' · ')}</span></div><div>Stopaj<b>${money(T.stopaj)}</b></div><div>Net<b style="color:${T.net >= 0 ? '#17633a' : '#b0162f'}">${money(T.net)}</b><span class="muted">gelir − gider − stopaj</span></div></div>
  <div class="ledgrid">
    <section><div class="row" style="align-items:center"><h2 class="grow" style="margin:0">Gider</h2>${w ? `<button class="btn s" onclick="A.ledAdd('gider')">+ Gider ekle</button>` : ''}</div>
      <div class="row ledf" style="gap:6px;margin:6px 0"><select id="lfForm" aria-label="Resmiyet" onchange="A.ledFilt('form',this.value)"><option value="">Tüm resmiyetler</option>${[...new Set([...LFORM, ...G.map((r) => r.formality).filter(Boolean)])].map((f) => `<option ${LEDF.form === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}<option value="(boş)" ${LEDF.form === '(boş)' ? 'selected' : ''}>(boş)</option></select>
        <select aria-label="Tür" onchange="A.ledFilt('kind',this.value)"><option value="">Tüm türler</option>${[...new Set(G.map((r) => r.kind).filter(Boolean))].map((k) => `<option ${LEDF.kind === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
        <input placeholder="Kalemde ara" value="${esc(LEDF.q)}" oninput="A.ledFilt('q',this.value,true)" style="flex:1;min-width:120px" aria-label="Kalemde ara"></div>
      ${w ? `<div class="row ledsel" style="gap:6px;margin:4px 0;align-items:center"><span id="ledSelN" class="muted">0 seçili</span><button class="btn s" onclick="A.ledSelAll()">Görünenleri seç</button><button class="btn s" onclick="LEDSEL.clear();ledApply()">Temizle</button><button class="btn s p" id="ledMailBtn" onclick="A.ledMail()" disabled>✉ Mail hazırla</button></div>` : ''}
      <div class="scroll"><table class="ledt" id="ledG"><tr>${w ? '<th></th>' : ''}<th>Tarih</th><th>Tür</th><th>Kalem</th><th class="n">Tutar</th><th class="n">KDV</th><th class="n">Stopaj</th><th>Resmiyet</th><th></th></tr>${G.map((r) => ledRow(r, w)).join('') || '<tr><td colspan="9" class="muted">Gider yok</td></tr>'}
      <tr class="tot" id="ledGtot"><td colspan="${w ? 4 : 3}">Toplam</td><td class="n">${lnum(T.gider)}</td><td class="n">${lnum(T.gider_kdv)}</td><td class="n">${lnum(T.stopaj)}</td><td colspan="2"></td></tr></table></div></section>
    <section><div class="row" style="align-items:center"><h2 class="grow" style="margin:0">Gelir</h2>${w ? `<button class="btn s" onclick="A.ledAdd('gelir')">+ Gelir ekle</button>` : ''}</div>
      <div class="scroll"><table class="ledt" id="ledI"><tr><th>Tarih</th><th>Tür</th><th>Kalem</th><th class="n">Tutar</th><th class="n">KDV</th><th>Resmiyet</th><th></th></tr>${I.map((r) => ledRow(r, w)).join('') || '<tr><td colspan="7" class="muted">Gelir yok</td></tr>'}
      <tr class="tot"><td colspan="3">Toplam</td><td class="n">${lnum(T.gelir)}</td><td class="n">${lnum(T.gelir_kdv)}</td><td colspan="2"></td></tr></table></div></section>
  </div>
  <h2>Beklenen</h2><div class="ledgrid">
    <div class="scroll"><table><tr><th>Beklenen tahsilat (açık fatura)</th><th class="n">Kalan</th><th>Vade</th></tr>${d.expected.gelir.map((x) => `<tr><td>${esc(x.item || '')} <span class="muted">${esc(x.detail || '')}</span></td><td class="n">${money(x.amount, x.currency)}</td><td>${esc(x.due || '')}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Açık fatura yok</td></tr>'}</table></div>
    <div class="scroll"><table><tr><th>Beklenen ödeme (influencer)</th><th class="n">Hesaptan çıkacak</th><th>Vade</th></tr>${d.expected.gider.map((x) => `<tr><td>${esc(x.item)} <span class="muted">${esc(x.detail)}</span></td><td class="n">${money(x.amount, x.currency)}</td><td>${esc(x.due || '')}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Bekleyen ödeme yok</td></tr>'}</table></div>
  </div>
  <h2>${y.year} yıllık özet</h2><div class="scroll"><table><tr><th>Ay</th><th class="n">Gelir</th><th class="n">İM gideri</th><th class="n">Genel</th><th class="n">Vergi</th><th class="n">Diğer</th><th class="n">Stopaj</th><th class="n">Net</th></tr>
  ${y.months.map((m) => `<tr${m.month === d.month ? ' class="sel"' : ''}><td><a href="#/ledger?ay=${m.month}">${esc(ayAdi(m.month))}</a></td><td class="n">${lnum(m.gelir)}</td><td class="n">${lnum(m.im)}</td><td class="n">${lnum(m.genel)}</td><td class="n">${lnum(m.vergi)}</td><td class="n">${lnum(m.diger)}</td><td class="n">${lnum(m.stopaj)}</td><td class="n" style="color:${m.net >= 0 ? '#17633a' : '#b0162f'}">${lnum(m.net)}</td></tr>`).join('')}
  ${(() => { const s = (k) => y.months.reduce((a, m) => a + (m[k] || 0), 0); return `<tr class="tot"><td>Toplam</td>${['gelir', 'im', 'genel', 'vergi', 'diger', 'stopaj', 'net'].map((k) => `<td class="n">${lnum(Math.round(s(k) * 100) / 100)}</td>`).join('')}</tr>`; })()}</table></div>`);
  ledApply();
}
// Gider tablosu süzgeci (resmiyet / tür / arama) ve seçim; süzgeç toplamı alt satırda
let LEDF = (() => { try { return JSON.parse(sessionStorage.ledf || '{}'); } catch { return {}; } })(); LEDF = { form: LEDF.form || '', kind: LEDF.kind || '', q: LEDF.q || '' };
const trNorm = (v) => String(v || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
// Influencer araması (sunucudaki havuz aramasıyla aynı kural): @kullanıcı, profil bağlantısı, birden çok kelime (hepsi geçmeli),
// boşluk/nokta/alt çizgi önemsiz ad karşılaştırması (“Sude Ilgın Şak” → sudeilginsak), Türkçe karakter ve harf büyüklüğü önemsiz.
function infQ(raw) {
  let q = String(raw || '').trim(); const m = q.match(/(?:instagram\.com|tiktok\.com|youtube\.com)\/@?([A-Za-z0-9._-]+)/i); if (m) q = m[1];
  q = trNorm(q).replace(/(^|\s)@+/g, '$1').trim(); return q ? { words: q.split(/\s+/), cq: q.replace(/[^a-z0-9]/g, '') } : null;
}
function infHit(i, qq) {
  if (!qq) return true;
  const hay = trNorm([i.name, i.city, i.categories, i.manager, i.agency, ...(i.accounts || []).flatMap((a) => [a.handle, a.url])].join(' ')).replace(/@/g, '');
  if (qq.words.every((w) => hay.includes(w))) return true;
  return qq.cq.length >= 3 && [i.name, ...(i.accounts || []).map((a) => a.handle)].some((x) => trNorm(x).replace(/[^a-z0-9]/g, '').includes(qq.cq));
}
const LEDSEL = new Set(); let LEDSEL_M = '';
const ledVisible = (r) => r.side === 'gider' && (!LEDF.form || (LEDF.form === '(boş)' ? !r.formality : r.formality === LEDF.form)) && (!LEDF.kind || r.kind === LEDF.kind) && (!LEDF.q || trNorm(r.item || '').includes(trNorm(LEDF.q)));
function ledApply() {
  if (!LED) return; if (LEDSEL_M !== LED.month) { LEDSEL.clear(); LEDSEL_M = LED.month; }
  const vis = LED.rows.filter(ledVisible); const ids = new Set(vis.map((r) => r.id));
  document.querySelectorAll('#ledG tr[data-id]').forEach((tr) => { tr.style.display = ids.has(+tr.dataset.id) ? '' : 'none'; });
  const filtered = LEDF.form || LEDF.kind || LEDF.q; const tot = $('#ledGtot');
  if (tot) { const sm = (k) => vis.reduce((a, r) => a + (r[k] || 0), 0); const c = tot.cells; c[0].textContent = filtered ? `Süzülen toplam (${vis.length})` : 'Toplam'; c[1].textContent = lnum(sm('amount')); c[2].textContent = lnum(sm('kdv')); c[3].textContent = lnum(sm('stopaj')); }
  for (const id of [...LEDSEL]) if (!LED.rows.some((r) => r.id === id)) LEDSEL.delete(id);
  const n = $('#ledSelN'); if (n) n.textContent = `${LEDSEL.size} seçili`; const b = $('#ledMailBtn'); if (b) b.disabled = !LEDSEL.size;
  document.querySelectorAll('#ledG .ledcb').forEach((cb) => { cb.checked = LEDSEL.has(+cb.closest('tr').dataset.id); });
}
A.ledFilt = (k, v, soft) => { LEDF[k] = v; sessionStorage.ledf = JSON.stringify(LEDF); ledApply(); };
A.ledSel = (id, on) => { if (on) LEDSEL.add(id); else LEDSEL.delete(id); ledApply(); };
A.ledSelAll = () => { for (const r of LED.rows.filter(ledVisible)) LEDSEL.add(r.id); ledApply(); };
// Muhasebe e-postası: istisna belgeleri otomatik, dekontlar kullanıcıdan; Gmail ile gönder ya da .eml indir
A.ledMail = async () => {
  const ids = [...LEDSEL]; if (!ids.length) return;
  const kind = LEDF.form === 'İstisna' ? 'istisna' : LEDF.form === 'Gider Pusulası' ? 'gider_pusulasi' : undefined;
  const p = await api('/ledger/mail/prepare', { body: { ids, month: LED.month, kind } });
  const ups = []; const ov = document.createElement('div'); ov.className = 'modal-ov';
  const kindTr = { istisna: 'İstisna', gider_pusulasi: 'Gider pusulası', diger: 'Karışık' }[p.kind];
  ov.innerHTML = `<form class="card modal" style="max-width:720px" role="dialog" aria-label="Muhasebe e-postası"><h2 style="margin-top:0">Muhasebe e-postası · ${esc(kindTr)}</h2>
    ${p.forms.length > 1 ? `<div class="warn">Seçimde farklı resmiyetler var (${esc(p.forms.join(', '))}). İstersen önce “Resmiyet” süzgecinden tek tür seç.</div>` : ''}
    ${p.sent.length ? `<div class="warn">Bu ay için bu türde daha önce gönderildi: ${p.sent.map((x) => `${esc(x.to_addr)} · ${esc(new Date(x.sent_at).toLocaleString('tr-TR'))}${x.via === 'eml' ? ' (.eml)' : ''}`).join(' / ')}</div>` : ''}
    <label>Kime<input name="to" type="text" list="ledTo" value="${esc(p.recent[0] || localStorage.ledTo || '')}" placeholder="malimusavir@ornek.com" required autocomplete="email"><datalist id="ledTo">${p.recent.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></label>
    <label>Bilgi (Cc, isteğe bağlı)<input name="cc" type="text" placeholder="virgülle ayırın"></label>
    <label>Konu<input name="subject" value="${esc(p.subject)}" required></label>
    <label>Mesaj<textarea name="body" rows="9">${esc(p.body)}</textarea></label>
    <div><b>Ekler</b>
      ${p.kind === 'istisna' ? `<div class="muted" style="margin:4px 0">İstisna belgeleri (profilden otomatik):</div>${p.docs.map((d) => `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="doc" value="${d.id}" checked> 📄 ${esc(d.influencer)} — ${esc(d.name)} <span class="muted">${fsize(d.size)}</span></label>`).join('') || '<div class="muted">Seçili kişilerin profilinde istisna belgesi yok.</div>'}
      ${p.missing.length ? `<div class="warn" style="margin-top:6px">Belgesi bulunamayan: ${esc(p.missing.join(', '))} — profilinden yükleyebilir ya da aşağıdan dosya olarak ekleyebilirsin.</div>` : ''}` : ''}
      <div class="muted" style="margin:8px 0 4px">Dekontlar${p.kind === 'istisna' ? ' ve eksik belgeler' : ''}:</div>
      <label class="btn s" style="cursor:pointer;display:inline-block">+ Dosya ekle (PDF/JPG/PNG)<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.heic" style="display:none" data-up></label>
      <div data-uplist></div><div class="muted" data-size></div></div>
    <div><b>İmza</b> <span data-sig>${p.signature.source === 'gmail' ? '<span class="muted">Gmail’deki imzan mesajın sonuna eklenecek:</span><iframe sandbox title="İmza önizleme" style="width:100%;height:120px;border:1px solid #eee;border-radius:8px;margin-top:4px" data-sigf></iframe>'
      : `<span class="muted">Gmail hesabında imza bulunamadı${p.gmail.connected ? '' : ' (Gmail bağlı değil)'}.</span> ${p.signature.img ? `<div style="margin:4px 0"><img src="${esc(safeUrl(p.signature.img))}" alt="İmza görseli" style="max-width:320px;max-height:120px"></div>` : ''}<label class="btn s" style="cursor:pointer;display:inline-block">${p.signature.img ? 'İmza görselini değiştir' : '⬆ İmza görseli yükle'}<input type="file" accept=".png,.jpg,.jpeg,.webp" style="display:none" data-sigup></label>${p.signature.img ? ' <button type="button" class="btn s" data-sigrm>Kaldır</button>' : ''}`}</span></div>
    <div class="muted">Gönderen: ${p.gmail.connected ? esc(p.gmail.email) : 'Gmail bağlı değil'}${p.gmail.connected && !p.gmail.can_send ? ' · <b>gönderme izni yok</b> — Ayarlar › Entegrasyonlar’dan Gmail’i yeniden bağla ya da .eml indir' : ''}</div>
    <div class="row" style="justify-content:flex-end;gap:6px"><button type="button" class="btn" data-x>Vazgeç</button><button type="button" class="btn" data-eml>.eml olarak indir</button><button class="btn p" ${p.gmail.can_send ? '' : 'disabled'}>Gmail ile gönder</button></div></form>`;
  document.body.appendChild(ov); const f = ov.querySelector('form'); const close = () => ov.remove();
  ov.querySelector('[data-x]').onclick = close; ov.onclick = (e) => { if (e.target === ov) close(); };
  const sf = ov.querySelector('[data-sigf]'); if (sf) sf.srcdoc = `<div style="font-family:Arial,sans-serif;font-size:13px">${p.signature.html}</div>`;
  const sup = ov.querySelector('[data-sigup]'); if (sup) sup.onchange = async (e) => { const file = e.target.files[0]; if (!file) return; const url = await uploadImageFile(file); await api('/me/mail-signature', { method: 'PUT', body: { url } }); toast('İmza görseli kaydedildi'); close(); A.ledMail(); };
  const srm = ov.querySelector('[data-sigrm]'); if (srm) srm.onclick = async () => { await api('/me/mail-signature', { method: 'PUT', body: { url: null } }); close(); A.ledMail(); };
  const docSize = () => [...f.querySelectorAll('[name=doc]:checked')].reduce((a, c) => a + (p.docs.find((d) => d.id === +c.value)?.size || 0), 0);
  const renderUps = () => { f.querySelector('[data-uplist]').innerHTML = ups.map((u, i) => `<div class="row" style="gap:6px;margin:2px 0;align-items:center">🧾 ${esc(u.file.name)} <span class="muted">${fsize(u.file.size)}</span><button type="button" class="btn s" data-rm="${i}">Kaldır</button></div>`).join('');
    f.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { ups.splice(+b.dataset.rm, 1); renderUps(); }));
    const tot = docSize() + ups.reduce((a, u) => a + u.file.size, 0); f.querySelector('[data-size]').textContent = `Ekler toplamı ${fsize(tot)}${tot > 24e6 ? ' — Gmail sınırını (25 MB) aşıyor' : ''}`; };
  f.querySelector('[data-up]').onchange = (e) => { for (const file of e.target.files) if (!ups.some((u) => u.file.name === file.name && u.file.size === file.size)) ups.push({ file }); e.target.value = ''; renderUps(); };
  f.querySelectorAll('[name=doc]').forEach((c) => (c.onchange = renderUps)); renderUps();
  const payload = async (mode) => ({ ids, month: p.month, kind: p.kind, mode, to: f.to.value, cc: f.cc.value, subject: f.subject.value, body: f.body.value, file_ids: [...f.querySelectorAll('[name=doc]:checked')].map((c) => +c.value), uploads: await Promise.all(ups.map(async (u) => ({ filename: u.file.name, data: await fileB64(u.file) }))) });
  f.querySelector('[data-eml]').onclick = async () => {
    if (!f.to.reportValidity()) return; const b = f.querySelector('[data-eml]'); b.disabled = true;
    try { const r = await fetch('/api/ledger/mail/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(await payload('eml')) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Hazırlanamadı');
      const url = URL.createObjectURL(await r.blob()); const a = document.createElement('a'); a.href = url; a.download = f.subject.value + '.eml'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast('.eml indirildi — Mail/Outlook ile açıp gönderebilirsin', 7000); } catch (e) { toast(e.message); } finally { b.disabled = false; }
  };
  f.onsubmit = async (e) => {
    e.preventDefault(); const n = f.querySelectorAll('[name=doc]:checked').length + ups.length;
    if (!confirm(`“${f.subject.value}” ${f.to.value} adresine ${n} ek ile gönderilsin mi?`)) return;
    const b = f.querySelector('button.p'); b.disabled = true; b.textContent = 'Gönderiliyor…';
    try { const r = await api('/ledger/mail/send', { body: await payload('gmail') }); localStorage.ledTo = f.to.value; close(); LEDSEL.clear(); toast(`Gönderildi: ${r.to.join(', ')} · ${r.attachments} ek`, 7000); route(); }
    catch { b.disabled = false; b.textContent = 'Gmail ile gönder'; }
  };
};
function ledRow(r, w) {
  const src = LSRC[r.source] || ['', '']; const dd = r.date ? r.date.slice(8, 10) + '.' + r.date.slice(5, 7) : '';
  const fp = { 'İstisna': 'g', 'Gider Pusulası': 'w', 'Fatura': '', 'Tevkifatlı': '', 'Elden': 'r', 'Şahsi': 'r' }[r.formality];
  return `<tr data-id="${r.id}">${w && r.side === 'gider' ? `<td><input type="checkbox" class="ledcb" ${LEDSEL.has(r.id) ? 'checked' : ''} onchange="A.ledSel(${r.id},this.checked)" aria-label="Seç"></td>` : ''}<td>${dd}</td><td>${esc(r.kind || '')}</td><td>${esc(r.item || '')}${r.influencer_id ? ` <a href="#/influencer/${r.influencer_id}" class="muted" title="${esc(r.influencer || '')} profili">↗</a>` : ''}${r.istisna_doc ? ' <span title="İstisna belgesi var">📄</span>' : r.formality === 'İstisna' && r.side === 'gider' ? ' <span class="pill w" title="Profilde istisna belgesi yok">belge yok</span>' : ''}${r.mailed_at ? ` <span class="pill g" title="Muhasebe e-postası">✉ ${esc(r.mailed_at.slice(8, 10) + '.' + r.mailed_at.slice(5, 7))}</span>` : ''}${r.note ? `<div class="muted">${esc(r.note)}</div>` : ''}</td><td class="n">${lnum(r.amount)}</td><td class="n">${lnum(r.kdv)}</td>${r.side === 'gider' ? `<td class="n">${lnum(r.stopaj)}</td>` : ''}<td>${r.formality ? `<span class="pill ${fp ?? ''}">${esc(r.formality)}</span>` : ''}</td>
    <td style="white-space:nowrap"><span class="pill ${src[1]}" title="${r.sheet ? esc(r.sheet) : ''}">${src[0]}${r.edited ? '·✎' : ''}</span>${w ? ` <button class="btn s" onclick="A.ledEdit(${r.id})" aria-label="Düzelt">✎</button>` : ''}</td></tr>`;
}
function ledForm(r) {
  const opt = (arr, v) => `<option value=""></option>${arr.map((x) => `<option ${x === v ? 'selected' : ''}>${x}</option>`).join('')}${v && !arr.includes(v) ? `<option selected>${esc(v)}</option>` : ''}`;
  return `${r.side === 'gider' && can('finance.w') ? '<td></td>' : ''}<td><input type="date" name="date" value="${esc(r.date || '')}" required style="width:130px"></td><td><select name="kind">${opt(LKIND, r.kind)}</select></td><td><input name="item" value="${esc(r.item || '')}" placeholder="Kalem" style="min-width:160px"></td>
    <td><input name="amount" type="number" step="0.01" value="${r.amount ?? ''}" required style="width:100px"></td><td><input name="kdv" type="number" step="0.01" value="${r.kdv ?? ''}" style="width:80px"></td>${r.side === 'gider' ? `<td><input name="stopaj" type="number" step="0.01" value="${r.stopaj ?? ''}" style="width:80px"></td>` : ''}
    <td><select name="formality">${opt(LFORM, r.formality)}</select></td><td style="white-space:nowrap"><button class="btn s p" data-save>Kaydet</button> <button class="btn s" data-cancel>Vazgeç</button>${r.id ? ` <button class="btn s" data-del title="Sil">🗑</button>` : ''}</td>`;
}
function ledBind(tr, r) {
  const val = (n) => tr.querySelector(`[name=${n}]`)?.value;
  tr.querySelector('[data-cancel]').onclick = () => route();
  tr.querySelector('[data-save]').onclick = async () => {
    const body = { side: r.side, date: val('date'), kind: val('kind'), item: val('item'), amount: val('amount'), kdv: val('kdv'), formality: val('formality'), ...(r.side === 'gider' ? { stopaj: val('stopaj') } : {}) };
    if (r.id) await api('/ledger/' + r.id, { method: 'PUT', body }); else await api('/ledger', { body });
    toast('Kaydedildi'); route();
  };
  const del = tr.querySelector('[data-del]'); if (del) del.onclick = async () => { if (!confirm(r.source === 'parasut' ? 'Bu satır defterden gizlensin mi? (Paraşüt’teki hareket silinmez)' : 'Satır silinsin mi?')) return; await api('/ledger/' + r.id, { method: 'DELETE' }); toast('Silindi'); route(); };
}
A.ledEdit = (id) => { const r = LED.rows.find((x) => x.id === id); const tr = document.querySelector(`tr[data-id="${id}"]`); if (!r || !tr) return; tr.innerHTML = ledForm(r); ledBind(tr, r); tr.querySelector('[name=item]').focus(); };
A.ledAdd = (side) => {
  const t = $(side === 'gider' ? '#ledG' : '#ledI'); const tr = document.createElement('tr'); const r = { side, date: LED.month === new Date().toISOString().slice(0, 7) ? new Date().toISOString().slice(0, 10) : LED.month + '-01', kind: side === 'gider' ? 'İM' : 'İM' };
  tr.innerHTML = ledForm(r); t.rows[0].after(tr); ledBind(tr, r); tr.querySelector('[name=item]').focus();
};
A.ledImport = async (input) => {
  const f = input.files[0]; if (!f) return;
  if (LED.imported && !confirm(`Önceki e-tablo aktarımı (${LED.imported} satır) silinip bu dosyayla yeniden yüklenecek. Excel satırlarında panelde yaptığın düzeltmeler de yenilenir. Devam edilsin mi?`)) { input.value = ''; return; }
  toast('E-tablo okunuyor…');
  const r = await api('/ledger/import', { body: { filename: f.name, data: await fileB64(f) } });
  toast(`${r.rows} satır aktarıldı (${r.sheets.length} sayfa) · ${new Date(r.cutoff + 'T12:00:00Z').toLocaleDateString('tr-TR')} sonrası Paraşüt’ten`, 8000); route();
};
// ---- Kasa ve Bankalar (Paraşüt › Nakit): bakiyeler, hareketler, eşleştirme. Paraşüt'e yazılmaz. ----
// ---------- Influencer performans puanı (izlenme oranı, ER, 1.000 izlenme başına fiyat; çalışma alanındaki diğerlerine göre) ----------
const perfPill = (p) => {
  if (!p || p.score == null) return '<span class="muted" title="Rapor/kampanya içeriği ya da profilde ortalama izlenme/ER yok">—</span>';
  const tip = [`Puan ${p.score}/100 · güven: ${p.confidence}`, p.source === 'profil' ? 'profildeki ortalama değerlerden (içerik verisi yok)' : `${p.contents} içerikten`, p.view_rate != null ? `izlenme oranı %${numf(p.view_rate)}` : '', p.er != null ? `ER %${numf(p.er)}` : '', p.cpm != null ? `1.000 izlenme ${money(p.cpm, 'TRY')}` : ''].filter(Boolean).join(' · ');
  return `<span class="perf ${p.score >= 70 ? 'hi' : p.score >= 40 ? 'mid' : 'lo'}${p.source === 'profil' ? ' est' : ''}" title="${esc(tip)}">${p.source === 'profil' ? '~' : ''}${p.score}</span>`;
};
function perfCard(p) {
  if (!p) return '';
  const m = (l, v) => `<div><span class="muted">${l}</span><b>${v}</b></div>`;
  return `<div class="card"><div class="row" style="margin-top:0;align-items:center"><h3 class="grow" style="margin:0">Performans puanı</h3>${perfPill(p)}</div>
    ${p.score == null ? '<p class="muted">Puan için rapor ya da kampanya içeriğinde izlenme verisi, ya da profilde ortalama izlenme ve etkileşim oranı gerekli.</p>' : `<p class="muted" style="margin:4px 0 8px">${p.source === 'profil' ? 'İçerik verisi yok; profildeki ortalama izlenme ve ER kullanıldı (düşük güven).' : `${p.contents} içerikten hesaplandı · güven: ${esc(p.confidence)}.`} Diğer üreticilere göre sıra: izlenme oranı %35, etkileşim %30, 1.000 izlenme başına fiyat %35.</p>`}
    <div class="kpi mini">${m('Ortalama izlenme', p.avg_views != null ? numf(p.avg_views) : '—')}${m('İzlenme oranı', p.view_rate != null ? '%' + numf(p.view_rate) : '—')}${m('Etkileşim oranı', p.er != null ? '%' + numf(p.er) : '—')}${m('1.000 izlenme (satış)', p.cpm != null ? money(p.cpm, 'TRY') : '—')}${p.cpm_cost !== undefined ? m('1.000 izlenme (alış)', p.cpm_cost != null ? money(p.cpm_cost, 'TRY') : '—') : ''}</div></div>`;
}
const PERF_SORT = { puan: 'Performans puanı', ad: 'Ad', takipci: 'Takipçi' };
const perfSort = (list, perf, how) => {
  const f = (i) => Math.max(0, ...(i.accounts || []).map((a) => a.followers || 0));
  const s = (i) => perf?.[i.id]?.score ?? -1;
  return [...list].sort(how === 'puan' ? (a, b) => s(b) - s(a) || f(b) - f(a) : how === 'takipci' ? (a, b) => f(b) - f(a) : (a, b) => a.name.localeCompare(b.name, 'tr'));
};

// ---------- Kârlılık: marka, ay, influencer ve kampanya bazında brüt kâr ----------
A.profitGo = (f) => { const d = formData(f); const sek = new URLSearchParams(location.hash.split('?')[1] || '').get('sekme') || ''; location.hash = '#/profit?' + new URLSearchParams(Object.entries({ baslangic: d.baslangic, bitis: d.bitis, marka: d.marka, sekme: sek }).filter(([, v]) => v)).toString(); };
async function profitPage(_a, _b, qs = {}) {
  const to = qs.bitis || isoD(new Date()).slice(0, 7);
  const [y, m] = to.split('-').map(Number); const back = (n) => isoD(new Date(y, m - 1 - n, 1)).slice(0, 7);
  const from = qs.baslangic || back(11);
  const brandsL = await api('/brands');
  const d = await api('/profit?' + new URLSearchParams(Object.entries({ from, to, brand_id: qs.marka || '' }).filter(([, v]) => v)).toString());
  const tab = qs.sekme || 'marka';
  const link = (o) => '#/profit?' + new URLSearchParams(Object.entries({ baslangic: from, bitis: to, marka: qs.marka || '', sekme: tab, ...o }).filter(([, v]) => v)).toString();
  const T = d.totals; const pc = (v) => (v == null ? '<span class="muted">—</span>' : `<span class="${v < 0 ? 'neg' : v < 20 ? 'warnc' : ''}">%${numf(v)}</span>`);
  const mx = Math.max(1, ...d.months.map((x) => Math.abs(x.profit)));
  const bar = (v) => `<div class="pbar" aria-hidden="true"><span style="width:${Math.round(Math.abs(v) / mx * 100)}%" class="${v < 0 ? 'neg' : ''}"></span></div>`;
  const tbl = {
    marka: () => `<table><tr><th>Marka</th><th class="n">Kampanya</th><th class="n">Gelir (KDV hariç)</th><th class="n">Influencer alışı</th><th class="n">Stopaj</th><th class="n">Diğer gider</th><th class="n">Brüt kâr</th><th class="n">Marj</th></tr>${d.brands.map((b) => `<tr><td>${b.brand_id ? `<a href="#/brand/${b.brand_id}">${esc(b.brand)}</a>` : esc(b.brand)}</td><td class="n">${b.campaigns}</td><td class="n">${money(b.revenue, 'TRY')}</td><td class="n">${money(b.influencer_cost, 'TRY')}</td><td class="n">${money(b.withholding, 'TRY')}</td><td class="n">${money(b.other_cost, 'TRY')}</td><td class="n"><b>${money(b.profit, 'TRY')}</b></td><td class="n">${pc(b.margin)}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">Bu aralıkta kampanya yok.</td></tr>'}</table>`,
    influencer: () => `<p class="muted" style="margin:4px 0">Teklif satırlarından: satış payı hizmet bedeli ve indirim orantılı dağıtılmış KDV hariç gelir; maliyet alış + ödeme yöntemine göre stopaj farkı. Kampanyanın diğer giderleri (reklam vb.) burada dağıtılmaz.${d.other_lines_revenue ? ` Influencera bağlı olmayan satırlar (reklam hakkı vb.): ${money(d.other_lines_revenue, 'TRY')}.` : ''}</p>
      <table><tr><th>Influencer</th><th class="n">Kampanya</th><th class="n">Satış payı</th><th class="n">Alış</th><th class="n">Stopaj</th><th class="n">Kâr</th><th class="n">Marj</th></tr>${d.influencers.map((i) => `<tr><td><a href="#/influencer/${i.id}">${esc(i.name)}</a> ${i.handle ? `<span class="muted">@${esc(i.handle)}</span>` : ''}${i.brands.length ? `<div class="muted">${esc(i.brands.join(', '))}</div>` : ''}</td><td class="n">${i.campaigns}</td><td class="n">${money(i.revenue, 'TRY')}</td><td class="n">${money(i.cost, 'TRY')}</td><td class="n">${money(i.withholding, 'TRY')}</td><td class="n"><b>${money(i.profit, 'TRY')}</b></td><td class="n">${pc(i.margin)}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Teklif satırı olan kampanya yok.</td></tr>'}</table>`,
    kampanya: () => `<table><tr><th>Kampanya</th><th>Ay</th><th class="n">Gelir</th><th class="n">Maliyet</th><th class="n">Brüt kâr</th><th class="n">Marj</th></tr>${d.campaigns.map((c) => `<tr><td><a href="#/campaign/${c.id}">${esc(c.name)}</a><div class="muted">${esc(c.brand || '')}</div></td><td>${esc(c.month)}</td><td class="n">${money(c.revenue, 'TRY')}</td><td class="n">${money(c.influencer_cost + c.withholding + c.other_cost, 'TRY')}</td><td class="n"><b>${money(c.profit, 'TRY')}</b></td><td class="n">${pc(c.margin)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Bu aralıkta kampanya yok.</td></tr>'}</table>`,
  };
  shell('profit', `<div class="row"><h1 class="grow">Kârlılık</h1></div>
  <form class="row" onsubmit="event.preventDefault();A.profitGo(this)">
    <label class="row" style="margin:0;gap:6px">Başlangıç <input type="month" name="baslangic" value="${esc(from)}"></label><label class="row" style="margin:0;gap:6px">Bitiş <input type="month" name="bitis" value="${esc(to)}"></label>
    <select name="marka" aria-label="Marka"><option value="">Tüm markalar</option>${brandsL.map((b) => `<option value="${b.id}" ${String(qs.marka) === String(b.id) ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select><button class="btn">Uygula</button>
    ${[[2, 'Son 3 ay'], [5, 'Son 6 ay'], [11, 'Son 12 ay']].map(([n, t]) => `<a class="btn s" href="${link({ baslangic: back(n), bitis: isoD(new Date()).slice(0, 7) })}">${t}</a>`).join('')}</form>
  <div class="kpi"><div>Gelir (KDV hariç)<b>${money(T.revenue, 'TRY')}</b><span class="muted">${T.campaigns} kampanya</span></div><div>Doğrudan maliyet<b>${money(T.influencer_cost + T.withholding + T.other_cost, 'TRY')}</b><span class="muted">alış ${money(T.influencer_cost, 'TRY')} · stopaj ${money(T.withholding, 'TRY')} · diğer ${money(T.other_cost, 'TRY')}</span></div><div>Brüt kâr<b>${money(T.profit, 'TRY')}</b><span class="muted">marj ${T.margin == null ? '—' : '%' + numf(T.margin)}</span></div></div>
  ${d.no_quote ? `<div class="warn">${d.no_quote} kampanyanın bağlı teklifi yok; geliri 0 sayıldı.</div>` : ''}${d.other_currency.length ? `<div class="warn">TL dışındaki ${d.other_currency.length} kampanya kur olmadan toplanmadı: ${d.other_currency.map((c) => `${esc(c.name)} (${money(c.profit, c.currency)} kâr)`).join(', ')}.</div>` : ''}
  <h2>Aylar</h2><div class="scroll"><table><tr><th>Ay</th><th class="n">Kampanya</th><th class="n">Gelir</th><th class="n">Maliyet</th><th class="n">Brüt kâr</th><th style="width:28%"></th><th class="n">Marj</th></tr>${d.months.map((x) => `<tr><td>${esc(x.label)}</td><td class="n">${x.campaigns || ''}</td><td class="n">${x.revenue ? money(x.revenue, 'TRY') : '—'}</td><td class="n">${x.revenue ? money(x.influencer_cost + x.withholding + x.other_cost, 'TRY') : ''}</td><td class="n"><b>${x.campaigns ? money(x.profit, 'TRY') : ''}</b></td><td>${x.campaigns ? bar(x.profit) : ''}</td><td class="n">${x.campaigns ? pc(x.margin) : ''}</td></tr>`).join('')}</table></div>
  <div class="row" style="margin-top:18px">${[['marka', 'Markalar'], ['influencer', 'Influencerlar'], ['kampanya', 'Kampanyalar']].map(([k, t]) => `<a class="btn s ${tab === k ? 'p' : ''}" href="${link({ sekme: k })}">${t}</a>`).join('')}</div>
  <div class="scroll">${tbl[tab]()}</div><p class="muted">${esc(d.note)}</p>`);
}

// ---------- Tahsilat takibi: vadesi geçmiş faturalar için hatırlatma e-postası ----------
async function receivablesPage() {
  const d = await api('/receivables/overdue'); const w = can('finance.w');
  const tot = {}; for (const g of d.rows) for (const [c, n] of Object.entries(g.total)) tot[c] = (tot[c] || 0) + n;
  shell('receivables', `<div class="row"><h1 class="grow">Tahsilat takibi</h1><a class="btn s" href="#/finance">Finans</a></div>
  <p class="muted" style="max-width:85ch">Paraşüt’teki vadesi geçmiş satış faturaları cari bazında. “Hatırlatma hazırla” düzenlenebilir bir e-posta taslağı açar; sen “Gönder”e basmadan hiçbir şey gönderilmez. Ödeme Paraşüt’e işlendikçe liste kendiliğinden kısalır (Finans › Paraşüt eşitlemesi).</p>
  ${d.rows.length ? `<div class="kpi"><div>Vadesi geçmiş alacak<b>${Object.entries(tot).map(([c, n]) => money(n, c)).join(' + ')}</b><span class="muted">KDV dahil · ${d.rows.reduce((a, g) => a + g.invoices.length, 0)} fatura</span></div><div>Cari<b>${d.rows.length}</b><span class="muted">${d.rows.filter((g) => !g.reminders).length} tanesine hiç hatırlatma gitmedi</span></div></div>` : ''}
  <div id="rvform"></div>
  ${d.rows.length ? `<div class="scroll"><table><tr><th>Cari / marka</th><th>Faturalar</th><th class="n">Kalan (KDV dahil)</th><th class="n">En eski gecikme</th><th>Son hatırlatma</th><th></th></tr>${d.rows.map((g) => `<tr>
    <td><b>${esc(g.brand || g.contact)}</b>${g.brand && g.contact !== g.brand ? `<div class="muted">${esc(g.contact)}</div>` : ''}${g.emails.length ? '' : '<div class="muted">e-posta adresi kayıtlı değil</div>'}</td>
    <td>${g.invoices.map((v) => `<div>${esc(v.no)} <span class="muted">· vade ${esc(fmtD(v.due_date))}</span></div>`).join('')}</td>
    <td class="n"><b>${Object.entries(g.total).map(([c, n]) => money(n, c)).join(' + ')}</b></td>
    <td class="n"><span class="pill ${g.max_days > 60 ? 'r' : g.max_days > 30 ? 'w' : ''}">${g.max_days} gün</span></td>
    <td>${g.last_reminder ? `${esc(new Date(g.last_reminder.sent_at).toLocaleDateString('tr-TR'))} <span class="muted">· ${esc({ gmail: 'Gmail', eml: '.eml', elle: 'elle' }[g.last_reminder.via] || g.last_reminder.via)}${g.reminders > 1 ? ` · toplam ${g.reminders}` : ''}</span>` : '<span class="muted">—</span>'}</td>
    <td><button class="btn s ${g.reminders ? '' : 'p'}" onclick="A.rvDraft(${jsAttr(g.contact_ext)})">${g.reminders ? 'Tekrar hatırlat' : 'Hatırlatma hazırla'}</button></td></tr>`).join('')}</table></div>`
    : '<div class="card">Vadesi geçmiş fatura yok. 🎉</div>'}`);
}
const fmtD = (iso) => (iso ? new Date(iso + 'T12:00:00').toLocaleDateString('tr-TR') : '');
A.rvDraft = async (k) => {
  const p = await api('/receivables/draft', { body: { contact_ext: k } }); const w = can('finance.w');
  const el = $('#rvform');
  el.innerHTML = `<form class="card" id="rvf"><div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">Hatırlatma · ${esc(p.brand || p.contact)}</h3><button type="button" class="btn s" onclick="$('#rvform').innerHTML=''">Kapat</button></div>
    ${p.history.length ? `<div class="warn">Bu cariye daha önce ${p.history.length} hatırlatma gitti: ${p.history.map((h) => `${esc(new Date(h.sent_at).toLocaleDateString('tr-TR'))} (${esc(h.via)})`).join(', ')}. Taslak buna göre daha net yazıldı.</div>` : ''}
    <div class="form" style="padding:0;border:0;box-shadow:none">
      <label>Kime*<input name="to" value="${esc(p.to)}" placeholder="muhasebe@marka.com" required></label>
      <label>Bilgi (CC)<input name="cc" placeholder="isteğe bağlı"></label>
      <label style="grid-column:1/-1">Konu<input name="subject" value="${esc(p.subject)}"></label>
      <label style="grid-column:1/-1">Mesaj<textarea name="body" rows="12">${esc(p.body)}</textarea></label></div>
    <p class="muted" style="margin:4px 0">${p.gmail.connected ? `Gönderen: ${esc(p.gmail.email)}${p.signature ? ' · Gmail imzan eklenir' : ''}${p.gmail.can_send ? '' : ' · Gmail bağlantısının gönderme izni yok; Entegrasyonlar’dan yeniden bağlayabilir ya da .eml indirebilirsin'}` : 'Gmail bağlı değil: e-posta uygulamanda açabilir ya da .eml indirebilirsin.'}</p>
    <div class="row">${w && p.gmail.can_send ? '<button class="btn p">Gmail ile gönder</button>' : ''}<a class="btn" id="rvMailto">E-posta uygulamasında aç</a>${w ? '<button type="button" class="btn" id="rvEml">.eml indir</button><button type="button" class="btn s" id="rvManual">Gönderdim olarak işaretle</button>' : ''}</div></form>`;
  const f = $('#rvf'); const pay = (mode) => ({ contact_ext: k, mode, to: f.to.value, cc: f.cc.value, subject: f.subject.value, body: f.body.value });
  const mt = () => { $('#rvMailto').href = `mailto:${encodeURIComponent(f.to.value).replace(/%2C/g, ',')}?${new URLSearchParams({ ...(f.cc.value ? { cc: f.cc.value } : {}), subject: f.subject.value, body: f.body.value }).toString().replace(/\+/g, '%20')}`; };
  f.oninput = mt; mt();
  if (w) {
    $('#rvManual').onclick = async () => { if (!confirm('Bu hatırlatmayı kendi e-posta uygulamandan gönderdiğini kaydedeyim mi?')) return; await api('/receivables/send', { body: pay('manual') }); toast('Hatırlatma kaydedildi'); route(); };
    $('#rvEml').onclick = async () => {
      if (!f.to.reportValidity()) return;
      const r = await fetch('/api/receivables/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pay('eml')) });
      if (!r.ok) return toast((await r.json().catch(() => ({}))).error || 'Hazırlanamadı');
      const url = URL.createObjectURL(await r.blob()); const a = document.createElement('a'); a.href = url; a.download = f.subject.value + '.eml'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast('.eml indirildi — Mail/Outlook ile açıp gönderebilirsin', 7000); route();
    };
    f.onsubmit = async (e) => { e.preventDefault(); if (!confirm(`“${f.subject.value}” ${f.to.value} adresine gönderilsin mi?`)) return; const r = await api('/receivables/send', { body: pay('gmail') }); toast(`Gönderildi: ${r.to.join(', ')}`, 6000); route(); };
  } else f.onsubmit = (e) => e.preventDefault();
  el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
};
let CASH_AUTO = null; // son eşitlemenin otomatik eşleştirme sonucu (bir kez gösterilir)
const CASH_TABS = [['oneri', 'Öneriler'], ['acik', 'Eşleşmemiş'], ['eslesti', 'Eşleşen'], ['oto', 'Otomatik işlenen'], ['yok', 'Yok sayılan'], ['', 'Tümü']];
async function cashPage(_a, _b, qs = {}) {
  const c = await api('/cash');
  const per = qs.donem || '90'; const since = per === 'tumu' ? '' : new Date(Date.now() - +per * 864e5).toISOString().slice(0, 10);
  const params = new URLSearchParams(Object.entries({ account: qs.hesap || '', dir: qs.yon || '', q: qs.q || '', since }).filter(([, v]) => v)).toString();
  const all = c.transactions ? (await api('/cash/transactions?' + params)).rows : [];
  const cnt = { oneri: all.filter((t) => !t.match_status && t.suggestions?.length).length, acik: all.filter((t) => !t.match_status && t.needs_match).length, eslesti: all.filter((t) => t.match_status === 'eslesti').length, oto: all.filter((t) => t.match_status === 'eslesti' && t.match_auto === 1).length, yok: all.filter((t) => t.match_status === 'yok').length, '': all.length };
  const st = qs.durum ?? (cnt.oneri ? 'oneri' : 'acik');
  const rows = all.filter((t) => st === 'oneri' ? !t.match_status && t.suggestions?.length : st === 'acik' ? !t.match_status && t.needs_match : st === 'oto' ? t.match_status === 'eslesti' && t.match_auto === 1 : st ? t.match_status === st : true);
  const ar = CASH_AUTO; CASH_AUTO = null; const wc = can('finance.w') && can('inf.cost');
  const w = can('finance.w'); const link = (o) => '#/cash?' + new URLSearchParams(Object.entries({ durum: st, hesap: qs.hesap || '', yon: qs.yon || '', donem: qs.donem || '', q: qs.q || '', ...o }).filter(([, v]) => v !== '' && v != null)).toString();
  shell('cash', `<div class="row"><h1 class="grow">Kasa ve Bankalar</h1>${c.connected && w ? `<button class="btn" onclick="A.cashSync(true,this)">Tüm geçmişi çek</button>` : ''}</div>
  <p class="muted" style="max-width:85ch">Paraşüt › Nakit › Kasa ve Bankalar’daki hesaplar ve hareketler. Panel Paraşüt’e hiçbir şey yazmaz. Girişler açık satış faturalarıyla, çıkışlar bekleyen influencer ödemeleriyle tutar ve açıklamadaki ada göre eşleştirilir; onayladığında tahsilat kampanyaya işlenir ya da influencer ödemesi “Ödendi” olur.${c.last_sync ? ` Son güncelleme: ${new Date(c.last_sync).toLocaleString('tr-TR')}.` : ''}</p>
  ${c.connected && wc ? `<div class="card row cashauto" style="align-items:center;gap:10px"><label class="row grow" style="margin:0;gap:8px;align-items:center"><input type="checkbox" ${c.auto_pay ? 'checked' : ''} onchange="A.cashAuto(this.checked)"> <span><b>Influencer ödemelerini otomatik “Ödendi” yap</b><br><span class="muted">Her güncellemede: çıkışın açıklamasında kullanıcı adı birebir geçiyor, tutar ödenecek tutarla ±1 TL tutuyor, tek bekleyen ödeme var ve belgesi tamamsa işlenir. Şüpheliler öneri olarak kalır; işlenenler “Geri al” ile geri alınır.</span></span></label>${c.auto_pay ? '<button class="btn s" onclick="A.cashAutoRun(this)">Şimdi işle</button>' : ''}</div>` : ''}
  ${ar ? cashAutoCard(ar) : ''}
  ${!c.connected ? '<div class="warn">Paraşüt bağlı değil. <a href="#/integrations">Entegrasyonlar</a>’dan bağlayın.</div>' : !c.accounts.length ? '<div class="card">Henüz hesap çekilmedi. “↻ Paraşüt’ten güncelle”ye basın.</div>' : ''}
  ${c.accounts.length ? `<div class="kpi">${Object.entries(c.totals).map(([k, t]) => `<div>Toplam nakit (${k})<b>${money(t.toplam, k)}</b><span class="muted">Banka ${money(t.banka, k)} · Kasa ${money(t.kasa, k)}</span></div>`).join('')}<div>Eşleşmemiş hareket<b>${c.unmatched}</b><span class="muted">son 90 gün · virman hariç</span></div></div>
  <div class="scroll"><table><tr><th>Hesap</th><th>Tür</th><th>Banka / IBAN</th><th class="n">Bakiye</th><th></th></tr>${c.accounts.map((a) => `<tr${a.archived ? ' class="muted"' : ''}><td><b>${esc(a.name)}</b>${a.archived ? ' <span class="pill">arşiv</span>' : ''}</td><td>${esc(a.type_tr || '')}</td><td>${esc([a.bank_name, a.iban].filter(Boolean).join(' · '))}</td><td class="n"><b>${money(a.balance, a.currency)}</b></td><td><a class="btn s ${qs.hesap === a.id ? 'p' : ''}" href="${link({ hesap: qs.hesap === a.id ? '' : a.id })}">Hareketler</a></td></tr>`).join('')}</table></div>` : ''}
  ${c.transactions ? `<h2>Hareketler</h2><div class="row">${CASH_TABS.map(([k, t]) => `<a class="btn s ${st === k ? 'p' : ''}" href="${link({ durum: k || 'tumu' }).replace('durum=tumu', 'durum=')}">${t} (${cnt[k]})</a>`).join('')}</div>
  <form class="row" onsubmit="event.preventDefault();location.hash=${jsAttr(link({ q: "" }))}+(this.q.value?'&q='+encodeURIComponent(this.q.value):'')"><select onchange="location.hash=this.value" aria-label="Dönem">${[['30', 'Son 30 gün'], ['90', 'Son 90 gün'], ['365', 'Son 1 yıl'], ['tumu', 'Tüm geçmiş']].map(([k, t]) => `<option value="${link({ donem: k })}" ${per === k ? 'selected' : ''}>${t}</option>`).join('')}</select><select onchange="location.hash=this.value" aria-label="Yön"><option value="${link({ yon: '' })}">Giriş + çıkış</option><option value="${link({ yon: 'in' })}" ${qs.yon === 'in' ? 'selected' : ''}>Yalnız girişler</option><option value="${link({ yon: 'out' })}" ${qs.yon === 'out' ? 'selected' : ''}>Yalnız çıkışlar</option></select><input name="q" value="${esc(qs.q || '')}" placeholder="Açıklamada ara" class="grow"><button class="btn">Ara</button>${qs.hesap ? `<a class="btn s" href="${link({ hesap: '' })}">Tüm hesaplar</a>` : ''}</form>
  <div class="scroll"><table><tr><th>Tarih</th><th>Hesap</th><th>Açıklama</th><th class="n">Tutar</th><th>Eşleşme</th></tr>${rows.map((t) => cashRow(t, w)).join('') || '<tr><td colspan="5" class="muted">Bu filtrede hareket yok.</td></tr>'}</table></div>` : ''}`);
}
function cashRow(t, w) {
  const amt = `<b style="color:${t.amount > 0 ? '#17633a' : '#b0162f'}">${t.amount > 0 ? '+' : ''}${money(t.amount, t.currency)}</b>`;
  let m;
  if (t.match_status === 'eslesti') m = `<span class="pill g">✓ ${esc(t.match_label || 'Eşleşti')}</span>${t.match_auto === 1 ? ' <span class="pill w" title="Kullanıcı adı ve tutar tuttuğu için güncellemede otomatik işlendi">Otomatik</span>' : ''}${w && (t.match_kind === 'invoice' || (t.match_kind === 'payable' && can('inf.cost'))) ? ` <button class="btn s" onclick="A.cashUnmatch(${t.id},'${t.match_kind}')">Geri al</button>` : ''}`;
  else if (t.match_status === 'yok') m = `<span class="pill">Yok sayıldı${t.match_label ? ': ' + esc(t.match_label) : ''}</span>${w ? ` <button class="btn s" onclick="A.cashIgnore(${t.id},true)">Geri al</button>` : ''}`;
  else if (!t.needs_match) m = '<span class="muted">Eşleşme gerekmez</span>';
  else m = `${(t.suggestions || []).map((s) => `<div class="row" style="margin:2px 0;gap:6px;align-items:center"><span class="pill ${s.score >= 80 ? 'g' : ''}">${s.kind === 'invoice' ? 'Fatura' : 'Influencer ödemesi'}</span> ${esc(s.label)} <span class="muted">${money(s.amount, s.currency)} · ${esc(s.why)}</span>${w ? ` <button class="btn s p" onclick="A.cashMatch(${t.id},'${s.kind}',${jsAttr(s.id)},${s.doc_missing ? 1 : 0})">Onayla</button>` : ''}</div>`).join('') || '<span class="muted">Öneri yok</span>'}
    ${w ? `<div class="row" style="margin:2px 0;gap:6px"><button class="btn s" onclick="A.cashManual(${t.id},${t.amount > 0 ? 1 : 0},this)">Elle eşle</button><button class="btn s" onclick="A.cashIgnore(${t.id})">Yok say</button></div>` : ''}`;
  return `<tr><td>${esc(t.date || '')}</td><td>${esc(t.account || '')}</td><td>${esc(t.description || '—')}${t.tx_type_tr ? `<div class="muted">${esc(t.tx_type_tr)}</div>` : ''}</td><td class="n">${amt}</td><td>${m}</td></tr>`;
}
A.cashSync = async (full, btn) => { btn.disabled = true; const old = btn.textContent; btn.textContent = full ? 'Tüm geçmiş çekiliyor…' : 'Güncelleniyor…';
  try { const r = await api('/cash/sync', { body: { full } }); CASH_AUTO = r.auto?.done || r.auto?.skipped?.length ? r.auto : null; toast(`${r.accounts} hesap, ${r.transactions} hareket güncellendi${r.auto?.done ? ` · ${r.auto.done} influencer ödemesi otomatik “Ödendi”` : ''}${r.errors?.length ? ' · ' + r.errors.join('; ') : ''}`, 7000); route(); } finally { btn.disabled = false; btn.textContent = old; } };
A.cashMatch = async (id, kind, target, docMissing) => {
  if (kind === 'payable' && !confirm(docMissing ? 'Bu influencer’ın faturası/belgesi henüz gelmedi. Yine de ödeme “Ödendi” olarak işaretlensin mi?' : 'Influencer ödemesi bu banka hareketiyle “Ödendi” olarak işaretlenecek. Devam edilsin mi?')) return;
  const r = await api(`/cash/transactions/${id}/match`, { body: { kind, target_id: target, confirm_no_doc: !!docMissing } });
  toast(kind === 'invoice' ? (r.campaign_id ? 'Tahsilat kampanyaya işlendi' : r.note || 'Eşleştirildi') : 'Influencer ödemesi “Ödendi” yapıldı', 6000); route();
};
A.cashUnmatch = async (id, kind) => {
  if (!confirm(kind === 'payable' ? 'Eşleşme geri alınsın mı? Influencer ödemesi yeniden “Bekliyor” olur, panelde yazılan ödeme (ve stopaj/tevkifat) kayıtları iptal edilir. Bu hareket bir daha otomatik eşlenmez. Paraşüt’teki hareket değişmez.' : 'Eşleşme kaldırılsın mı? Kampanyaya işlenen tahsilat iptal edilir.')) return;
  await api(`/cash/transactions/${id}/unmatch`, { body: {} }); toast(kind === 'payable' ? 'Geri alındı · ödeme yeniden “Bekliyor”' : 'Eşleşme kaldırıldı'); route();
};
function cashAutoCard(a) {
  const li = (x) => `<li>${esc(x.date || '')} · <b>${esc(x.influencer || '')}</b>${x.brand ? ` · ${esc(x.brand)}` : ''} · ${money(Math.abs(x.amount), 'TRY')} <span class="muted">${esc(x.description || '')}</span>${x.reason ? ` — <span class="muted">${esc(x.reason)}</span>` : ''}</li>`;
  return `<div class="card" style="border-left:4px solid #db0175"><div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">Otomatik eşleştirme sonucu</h3><button class="btn s" onclick="this.closest('.card').remove()">Kapat</button></div>
    ${a.note ? `<p class="muted">${esc(a.note)}</p>` : ''}
    ${a.items?.length ? `<p><b>${a.items.length} ödeme “Ödendi” yapıldı</b> (geri almak için hareketin yanındaki “Geri al”):</p><ul>${a.items.map(li).join('')}</ul>` : ''}
    ${a.skipped?.length ? `<p><b>${a.skipped.length} hareket işlenmedi</b>, kontrol etmen gerekiyor:</p><ul>${a.skipped.map(li).join('')}</ul>` : ''}</div>`;
}
A.cashAuto = async (on) => { await api('/cash/settings', { method: 'PUT', body: { auto_pay: on } }); toast(on ? 'Otomatik ödeme eşleştirmesi açık' : 'Otomatik ödeme eşleştirmesi kapalı'); route(); };
A.cashAutoRun = async (btn) => { btn.disabled = true; try { const r = await api('/cash/auto-match', { body: {} }); CASH_AUTO = r; toast(r.done ? `${r.done} influencer ödemesi “Ödendi” yapıldı` : 'Kesin eşleşen yeni ödeme yok'); route(); } finally { if (btn.isConnected) btn.disabled = false; } };
A.cashIgnore = async (id, undo) => { const reason = undo ? '' : prompt('Neden eşleşme gerekmiyor? (ör. banka masrafı, virman, maaş)', ''); if (reason === null) return; await api(`/cash/transactions/${id}/ignore`, { body: undo ? { undo: true } : { reason } }); route(); };
A.cashManual = async (id, incoming, btn) => {
  const box = document.createElement('div'); box.className = 'row'; box.style.gap = '6px'; btn.parentElement.after(box);
  if (incoming) {
    const d = await api('/parasut/data'); const open = (d.invoices || []).filter((v) => !v.cancelled && (v.remaining == null || v.remaining > 0.5));
    box.innerHTML = `<select style="max-width:340px"><option value="">Açık fatura seçin…</option>${open.map((v) => `<option value="${esc(v.external_id)}">${esc((v.invoice_no || '') + ' · ' + (v.contact_name || '') + ' · ' + money(v.remaining ?? v.gross_total, v.currency === 'TRL' ? 'TRY' : v.currency || 'TRY'))}</option>`).join('')}</select><button class="btn s p">Eşle</button>`;
    box.querySelector('button').onclick = () => { const v = box.querySelector('select').value; if (v) A.cashMatch(id, 'invoice', v, 0); };
  } else if (can('inf.cost')) {
    const d = await api('/payables?status=bekliyor');
    box.innerHTML = `<select style="max-width:340px"><option value="">Bekleyen influencer ödemesi seçin…</option>${d.rows.map((p) => `<option value="${p.id}" data-doc="${p.doc_missing ? 1 : 0}">${esc(p.influencer + ' · ' + p.brand + ' · ' + money(p.breakdown?.to_influencer ?? p.amount, p.currency))}</option>`).join('')}</select><button class="btn s p">Eşle</button>`;
    box.querySelector('button').onclick = () => { const s = box.querySelector('select'); if (s.value) A.cashMatch(id, 'payable', s.value, +s.selectedOptions[0].dataset.doc); };
  } else box.innerHTML = '<span class="muted">Çıkışları influencer ödemeleriyle eşlemek için alış yetkisi gerekir.</span>';
  btn.disabled = true;
};
const PAYROWS = {};
function payablesTable(rows, { showCampaign = true } = {}) {
  const w = can('finance.w'); for (const r of rows) PAYROWS[r.id] = r;
  return `<div class="scroll"><table><tr><th>Üretici</th>${showCampaign ? '<th>Kampanya</th>' : ''}<th class="n">Tutar (net)</th><th>Ödeme yöntemi</th><th>Vade</th><th>Belge</th><th>Durum</th><th></th></tr>
  ${rows.map((p) => `<tr><td>${esc(p.influencer)}${p.status === 'bekliyor' && (p.pm_missing || p.doc_missing) ? `<div>${p.pm_missing ? '<span class="pill r">ödeme yöntemi yok</span> ' : ''}${p.doc_missing ? '<span class="pill w">belge eksik</span>' : ''}</div>` : ''}</td>${showCampaign ? `<td><a href="#/campaign/${p.campaign_id}/finance">${esc(p.brand)} · ${esc(p.campaign)}</a></td>` : ''}<td class="n">${money(p.amount, p.currency)}${p.breakdown && p.breakdown.bank_out !== p.amount ? `<div class="muted">hesaptan çıkacak ${money(p.breakdown.bank_out, p.currency)}</div>` : ''}${p.breakdown?.bank_withholding ? `<div class="muted">stopajı banka keser ${money(p.breakdown.bank_withholding, p.currency)}</div>` : ''}${p.breakdown?.to_state ? `<div class="muted">muhtasar/KDV ile ${money(p.breakdown.to_state, p.currency)}</div>` : ''}${p.parasut_tx_ext ? '<div><span class="pill g">Paraşüt’te</span></div>' : ''}</td>
  <td>${w && p.status === 'bekliyor' ? `<select onchange="A.payUpd(${p.id},{payment_method:this.value},true)" aria-label="Ödeme yöntemi"><option value="">— yöntem —</option>${Object.entries(PAYM).map(([k, v]) => `<option value="${k}" ${k === p.payment_method ? 'selected' : ''}>${v.short}</option>`).join('')}</select>` : esc(PAYM[p.payment_method]?.short || '—')}</td>
  <td>${w && p.status === 'bekliyor' ? `<input type="date" value="${esc(p.due_date || '')}" onchange="A.payUpd(${p.id},{due_date:this.value})">` : esc(p.due_date || '—')}${p.overdue ? ' <span class="pill r">gecikti</span>' : ''}</td>
  <td>${w && p.status === 'bekliyor' ? `<select onchange="A.payUpd(${p.id},{doc_type:this.value})">${Object.entries(PDOC_TR).map(([k, v]) => `<option value="${k}" ${k === p.doc_type ? 'selected' : ''}>${v}</option>`).join('')}</select> <label><input type="checkbox" ${p.doc_received ? 'checked' : ''} onchange="A.payUpd(${p.id},{doc_received:this.checked})"> geldi</label> <input placeholder="belge no" size="9" value="${esc(p.doc_no || '')}" onchange="A.payUpd(${p.id},{doc_no:this.value})">` : `${PDOC_TR[p.doc_type]}${p.doc_no ? ' · ' + esc(p.doc_no) : ''}`}${p.doc_missing ? ' <span class="pill w">belge yok</span>' : ''}</td>
  <td><span class="pill ${p.status === 'odendi' ? 'g' : p.status === 'iptal' ? '' : 'w'}">${p.status === 'odendi' ? 'Ödendi ' + esc(p.paid_at || '') : p.status === 'iptal' ? 'İptal' : 'Bekliyor'}</span></td>
  <td>${w && p.status === 'bekliyor' ? `<button class="btn s p" onclick="A.payDo(${p.id},${p.doc_missing ? 1 : 0})">Ödendi</button><button class="btn s" onclick="A.payUpd(${p.id},{status:'iptal'},true)">İptal</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="8" class="muted">Kayıt yok</td></tr>`}</table></div>`;
}
async function payablesPage(_id, _sub, qs = {}) {
  if (qs.view === 'hafta') return payablesWeekPage();
  const d = await api('/payables' + (qs.status || qs.warn ? '?' + new URLSearchParams({ ...(qs.status ? { status: qs.status } : {}), ...(qs.warn ? { warn: qs.warn } : {}) }) : ''));
  const f = (k, t) => `<a class="btn s ${!qs.warn && (qs.status === k || (!qs.status && !k)) ? 'p' : ''}" href="#/payables${k ? '?status=' + k : ''}">${t}</a>`;
  const fw = (k, t) => `<a class="btn s ${qs.warn === k ? 'p' : ''}" href="#/payables?warn=${k}">${t}</a>`;
  shell('payables', `<h1>Influencer ödemeleri</h1><p class="muted">Teklif “Onaylandı” yapılınca teklifteki influencer alışları buraya “bekliyor” olarak kendiliğinden düşer (eski kampanyalar için Finans sekmesindeki “Tekliften ödenecekleri oluştur”). Kasa ve Bankalar eşitlenince, Paraşüt’te o influencerın kullanıcı adı ya da ad soyadıyla aynı tutarda bir ödeme çıkışı varsa kayıt “Ödendi” olur; belgesi gelmemişse “belge eksik” uyarısı kalır. Ödeme yapıldığında influencer’a giden tutar ve vergi dairesine ödenecek stopaj/tevkifat ayrı fiilî ödeme kayıtları olarak finansa işlenir; beklenen brüt kâr değişmez. Tutar influencer’ın istediği net tutardır; ödeme yöntemi influencer profilinden gelir.</p>
  <div class="kpi">${Object.entries(d.totals).map(([c, t]) => `<div>Bekleyen (${c})<b>${money(t.bekliyor, c)}</b></div><div>Geciken (${c})<b>${money(t.geciken, c)}</b></div><div>Ödenen (${c})<b>${money(t.odendi, c)}</b></div>${t.vergi_bekliyor ? `<div>Bekleyen stopaj/tevkifat (${c})<b>${money(t.vergi_bekliyor, c)}</b><span class="muted">vergi dairesine</span></div>` : ''}`).join('') || '<div>Kayıt yok<b>—</b></div>'}<div>Belgesi gelmeyen<b>${d.doc_missing}</b></div></div>
  <div class="row"><a class="btn s" href="#/payables?view=hafta">Haftalık liste</a>${f('', 'Tümü')}${f('bekliyor', 'Bekleyen')}${f('odendi', 'Ödenen')}${f('iptal', 'İptal')}${fw('belge', 'Belgesi eksik')}${fw('yontem', 'Ödeme yöntemi yok')}</div>${payablesTable(d.rows)}`);
}
// Haftalık ödeme listesi: vadeye göre gruplar, her grupta hesaptan çıkacak toplam ve uyarı sayıları
async function payablesWeekPage() {
  const d = await api('/payables/weekly');
  const dt = (x) => new Date(x + 'T00:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  const tot = (t) => Object.entries(t).map(([c, v]) => money(v, c)).join(' + ') || '—';
  shell('payables', `<h1>Haftalık ödeme listesi</h1><p class="muted">Bu hafta: ${esc(dt(d.week.start))} – ${esc(dt(d.week.end))}. Bekleyen ${d.pending} ödeme vadeye göre gruplandı; tutarlar hesaptan çıkacak tutardır (stopaj/tevkifat düşülmüş). Her pazartesi sabah bu liste zil simgesine bildirim olarak da düşer.</p>
  <div class="kpi">${d.groups.slice(0, 3).map((g) => `<div>${esc(g.label)} (${g.rows.length})<b>${tot(g.totals)}</b></div>`).join('')}<div>Belgesi eksik<b>${d.doc_missing}</b><a class="muted" href="#/payables?warn=belge">listele</a></div><div>Ödeme yöntemi yok<b>${d.pm_missing}</b><a class="muted" href="#/payables?warn=yontem">listele</a></div></div>
  <div class="row"><a class="btn s p" href="#/payables?view=hafta">Haftalık liste</a><a class="btn s" href="#/payables">Tümü</a><a class="btn s" href="#/payables?warn=belge">Belgesi eksik</a><a class="btn s" href="#/payables?warn=yontem">Ödeme yöntemi yok</a></div>
  ${d.groups.filter((g) => g.rows.length).map((g) => `<h2>${esc(g.label)} <span class="muted" style="font-size:14px;font-weight:500">${g.rows.length} ödeme · ${tot(g.totals)}${g.doc_missing ? ` · ${g.doc_missing} belge eksik` : ''}${g.pm_missing ? ` · ${g.pm_missing} yöntem yok` : ''}</span></h2>${payablesTable(g.rows)}`).join('') || '<p class="muted">Bekleyen ödeme yok.</p>'}`);
}
A.payUpd = async (id, patch, reload) => { await api('/payables/' + id, { method: 'PUT', body: patch }); toast('Güncellendi'); if (reload || patch.doc_received !== undefined || patch.doc_type) route(); };
// "Ödendi": tarih, Paraşüt hesabı ve açıklama sorulur; istenirse ödeme Paraşüt'e para çıkışı olarak işlenir
A.payDo = async (id, docMissing) => {
  const p = PAYROWS[id]; if (!p) return;
  const cash = await api('/cash').catch(() => null); const accs = (cash?.accounts || []).filter((a) => !a.archived);
  const bd = p.breakdown || { bank_out: p.amount }; const inf = await api('/influencers/' + p.influencer_id).catch(() => null);
  const handle = inf?.accounts?.find((a) => a.platform === 'instagram')?.handle || inf?.accounts?.[0]?.handle || p.influencer;
  const last = localStorage.getItem('payAcc') || ''; const today = new Date().toISOString().slice(0, 10);
  const ov = document.createElement('div'); ov.className = 'modal-ov';
  ov.innerHTML = `<form class="card modal" role="dialog" aria-label="Ödemeyi kaydet"><h2 style="margin-top:0">Ödendi olarak kaydet</h2>
    <p><b>${esc(p.influencer)}</b> · ${esc(p.brand || '')}${p.campaign ? ' / ' + esc(p.campaign) : ''}<br>${esc(PAYM[p.payment_method]?.label || 'Ödeme yöntemi seçilmemiş')}</p>
    <div class="kpi"><div>Hesaptan çıkan<b>${money(bd.bank_out, p.currency)}</b></div>${bd.bank_withholding ? `<div>Banka stopajı<b>${money(bd.bank_withholding, p.currency)}</b><span class="muted">influencer’a net ${money(bd.net, p.currency)}</span></div>` : ''}${bd.to_state ? `<div>Ayrıca beyan<b>${money(bd.to_state, p.currency)}</b><span class="muted">${bd.stopaj ? 'stopaj (muhtasar)' : 'KDV tevkifatı'}</span></div>` : ''}</div>
    <label>Ödeme tarihi<input type="date" name="date" value="${today}" required></label>
    ${accs.length ? `<label><input type="checkbox" name="ps" checked> Paraşüt’e para çıkışı olarak işle</label>
    <label>Paraşüt hesabı<select name="acc">${accs.map((a) => `<option value="${esc(a.id)}" ${a.id === last ? 'selected' : ''}>${esc(a.name)} · ${money(a.balance, a.currency)}</option>`).join('')}</select></label>
    <label>Paraşüt açıklaması<input name="desc" value="${esc(handle + ' - ' + (p.brand || ''))}" maxlength="200"></label>
    <p class="muted" style="margin:0">Aynı hesapta aynı tutarda (±7 gün) elle girilmiş bir çıkış varsa yeni kayıt açılmaz, ona bağlanır.</p>` : '<p class="muted">Paraşüt kasa/banka hesapları çekilmemiş; ödeme yalnızca panelde kaydedilir.</p>'}
    ${docMissing ? '<label><input type="checkbox" name="nodoc" required> Fatura/belge henüz gelmedi, yine de ödendi olarak kaydet</label>' : ''}
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-x>Vazgeç</button><button class="btn p">Ödendi olarak kaydet</button></div></form>`;
  document.body.appendChild(ov); const f = ov.querySelector('form'); const close = () => ov.remove();
  ov.querySelector('[data-x]').onclick = close; ov.onclick = (e) => { if (e.target === ov) close(); }; f.date.focus();
  f.onsubmit = async (e) => {
    e.preventDefault(); const b = f.querySelector('button.p'); b.disabled = true; b.textContent = 'Kaydediliyor…';
    const body = { date: f.date.value, confirm_no_doc: !!docMissing };
    if (f.ps?.checked) { body.parasut = { account_id: f.acc.value, description: f.desc.value }; localStorage.setItem('payAcc', f.acc.value); }
    try { const r = await api(`/payables/${id}/pay`, { body }); close(); toast(r.parasut ? (r.parasut.linked ? 'Ödendi · Paraşüt’teki mevcut çıkışa bağlandı' : 'Ödendi · Paraşüt’e para çıkışı işlendi') : 'Ödeme kaydedildi', 6000); route(); }
    catch { b.disabled = false; b.textContent = 'Ödendi olarak kaydet'; }
  };
};
A.payGen = async (cid) => { const r = await api(`/campaigns/${cid}/payables/generate`, { body: { due_days: 30 } }); toast(`${r.created} ödeme kaydı oluşturuldu${r.skipped ? `, ${r.skipped} zaten vardı` : ''} · vade ${r.due_date}`); route(); };

// ---------- Kampanya: sonuç raporu sekmesi ----------
function reportTab(c, rep) {
  const cur = rep.campaign.currency; const T = rep.totals;
  return `<div class="row"><h2 class="grow" style="margin:0">Kampanya sonuç raporu</h2><a class="btn p" target="_blank" rel="noopener" href="/api/campaigns/${c.id}/report/export">Müşteri raporunu aç</a><a class="btn" href="/api/campaigns/${c.id}/report/pdf">PDF indir</a></div>
  <p class="muted">Müşteri raporunda alış fiyatı, marj ve iç notlar yer almaz. Aynı rapor müşteri onay bağlantısında da görünür. Performans verilerini İçerikler sekmesinden elle ya da ekran görüntüsünden okuyarak gir.</p>
  <div class="kpi"><div>Toplam yatırım (KDV hariç)<b>${money(T.investment, cur)}</b></div><div>Toplam izlenme<b>${numf(T.views)}</b></div><div>Toplam etkileşim<b>${numf(T.engagement)}</b></div><div>Ort. etkileşim oranı<b>${T.avg_er == null ? '—' : '%' + T.avg_er.toLocaleString('tr-TR')}</b></div><div>CPM<b>${money(T.cpm, cur)}</b></div><div>Etkileşim başı maliyet<b>${money(T.cpe, cur)}</b></div>${T.cost_cpe !== undefined ? `<div>Etkileşim başı (alış, iç)<b>${money(T.cost_cpe, cur)}</b></div>` : ''}<div>Veri olan içerik<b>${T.contents_with_data} / ${T.contents}</b></div></div>
  ${rep.meta_ads ? `<h2>Meta reklam</h2><div class="kpi"><div>Gösterim<b>${numf(rep.meta_ads.impressions)}</b></div><div>Erişim<b>${numf(rep.meta_ads.reach)}</b></div><div>Tıklama<b>${numf(rep.meta_ads.clicks)}</b></div><div>Harcama<b>${money(rep.meta_ads.spend, rep.meta_ads.currency || cur)}</b></div></div>` : ''}
  <h2>İçerik bazında</h2><div class="scroll"><table><tr><th>Üretici</th><th>İçerik</th><th>Yayın</th><th class="n">Yatırım</th><th class="n">İzlenme</th><th class="n">Erişim</th><th class="n">Etkileşim</th><th class="n">ER</th><th class="n">CPM</th><th class="n">Etk. başı</th>${T.cost_cpe !== undefined ? '<th class="n">Etk. başı (alış)</th>' : ''}</tr>
  ${rep.deliverables.map((d) => `<tr><td>${esc(d.influencer)}</td><td>${esc(d.type_tr)}${d.link ? ` <a href="${esc(safeUrl(d.link))}" target="_blank" rel="noopener">↗</a>` : ''}</td><td>${esc(d.publish_date || '—')}</td><td class="n">${money(d.spend, cur)}</td><td class="n">${numf(d.metrics.izlenme)}</td><td class="n">${numf(d.metrics['erişim'])}</td><td class="n">${numf(d.engagement)}</td><td class="n">${d.er == null ? '—' : '%' + d.er.toLocaleString('tr-TR')}</td><td class="n">${money(d.cpm, cur)}</td><td class="n">${money(d.cpe, cur)}</td>${T.cost_cpe !== undefined ? `<td class="n">${money(d.cost_cpe, cur)}</td>` : ''}</tr>`).join('')}</table></div>
  ${rep.notes.map((n) => `<p class="muted">${esc(n)}</p>`).join('')}`;
}
A.metricsShot = (id) => {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return; toast('Ekran görüntüsü okunuyor…');
    const r = await api(`/deliverables/${id}/metrics/read`, { body: { image: await fileToDataUrl(f) } });
    const lines = Object.entries(r.proposed).map(([k, v]) => `${k}: ${v === null ? '(okunamadı — mevcut değer korunur)' : v.toLocaleString('tr-TR')}`).join('\n');
    if (!confirm(`Okunan değerler:\n\n${lines}\n\n${r.notes || ''}\n\nKaydedilsin mi?`)) return;
    const merged = { ...r.current }; for (const [k, v] of Object.entries(r.proposed)) if (v !== null) merged[k] = v;
    await api('/deliverables/' + id, { method: 'PUT', body: { metrics: merged } }); toast('Performans verisi kaydedildi'); route();
  };
  inp.click();
};

// ---------- Kampanya: brief & sözleşme sekmesi ----------
function docsTab(c, docs) {
  const canC = can('inf.cost');
  return `<h2>Brief ve sözleşme üret</h2><p class="muted">Her üretim yeni sürüm (v+1) olarak saklanır; eski sürümler değişmez. Sözleşmede influencer’a ödenecek ücret yer alır; müşteriye satış fiyatı, hizmet bedeli ve marj hiçbir belgeye girmez.</p>
  <form class="form card" id="docf"><label>Üretici<select name="influencer_id" required>${c.influencers.map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join('')}</select></label>
  <label>Belge<select name="kind" onchange="document.querySelectorAll('.docC').forEach(e=>e.style.display=this.value==='sozlesme'?'':'none');document.querySelectorAll('.docB').forEach(e=>e.style.display=this.value==='brief'?'':'none')"><option value="brief">İçerik brief’i</option>${canC ? '<option value="sozlesme">Sözleşme</option>' : ''}</select></label>
  <label class="docB" style="grid-column:1/-1">Ana mesajlar (her satır bir madde)<textarea name="key_messages"></textarea></label>
  <label class="docB">Yapılacaklar<textarea name="dos"></textarea></label><label class="docB">Kaçınılacaklar<textarea name="donts"></textarea></label><label class="docB">Etiket / hashtag<input name="hashtags" placeholder="@marka #reklam"></label>
  ${canC ? `<label class="docC" style="display:none">Ücret (boş = ödeme kaydı/teklif alışı)<input name="fee" type="number" step="0.01"></label><label class="docC" style="display:none">Ödeme süresi (gün)<input name="payment_days" type="number" value="30"></label><label class="docC" style="display:none">Üreticinin yasal adı / unvanı<input name="influencer_legal_name"></label><label class="docC" style="display:none">Ajans unvanı<input name="agency_name" value="Infy"></label><label class="docC" style="display:none;grid-column:1/-1">Münhasırlık (opsiyonel)<input name="exclusivity" placeholder="Örn. yayın tarihinden itibaren 30 gün rakip kafe markasıyla iş birliği yapılmaz"></label><label class="docC" style="display:none;grid-column:1/-1">Ek hükümler (opsiyonel)<textarea name="extra_terms"></textarea></label>` : ''}
  <div><button class="btn p">Yeni sürüm oluştur</button></div></form>
  <h2>Belgeler</h2><table><tr><th>Üretici</th><th>Belge</th><th>Sürüm</th><th>Oluşturan</th><th>Tarih</th><th></th></tr>${docs.map((d) => `<tr><td>${esc(d.influencer)}</td><td>${d.kind === 'sozlesme' ? 'Sözleşme' : 'Brief'}</td><td>v${d.version}</td><td>${esc(d.created_by || '')}</td><td>${new Date(d.created_at).toLocaleString('tr-TR')}</td><td><a class="btn s" target="_blank" rel="noopener" href="/api/docs/${d.id}/html">Aç</a><a class="btn s" href="/api/docs/${d.id}/pdf">PDF</a></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Henüz belge yok</td></tr>'}</table>`;
}

// ---------- Kampanya: finans sekmesi ekleri (ödemeler + Meta) ----------
// Paraşüt'te taslak satış faturası: kalemler onaylı teklifin satış fiyatlarından gelir, resmileştirme Paraşüt'te yapılır
function parasutInvoiceCard(c, pi) {
  const head = '<h2>Paraşüt faturası</h2>';
  if (!pi.connected) return `${head}<div class="card"><span class="muted">Paraşüt bağlı değil.</span> <a class="btn s" href="#/integrations">Paraşüt’ü bağla</a></div>`;
  const drafts = pi.drafts.length ? `<div style="margin-bottom:8px">${pi.drafts.map((d) => `<div><span class="pill g">Oluşturuldu</span> ${money(d.net_total, d.currency)} (KDV hariç) · ${new Date(d.created_at).toLocaleString('tr-TR')} · ${esc(d.created_by || '')}</div>`).join('')}
    <a class="btn s" href="https://uygulama.parasut.com/${encodeURIComponent(pi.company_id)}/satislar" target="_blank" rel="noopener">Paraşüt’te aç ve resmileştir</a></div>` : '';
  if (!pi.plan) return `${head}<div class="card">${drafts}<div class="warn">${esc(pi.plan_error || 'Faturalanacak teklif yok')}</div></div>`;
  const P = pi.plan, cur = P.currency;
  const today = new Date().toISOString().slice(0, 10);
  return `${head}<div class="card">${drafts}
    <p class="muted">Onaylı teklifin (v${P.quote.version}) satış fiyatlarıyla Paraşüt’te <b>resmileşmemiş</b> bir satış faturası açılır. Kontrol edip e-Fatura / e-Arşiv olarak Paraşüt’te kesersiniz; tevkifat gerekiyorsa orada eklenir. Alış fiyatı ve iç notlar faturaya girmez.</p>
    <table><tr><th>Kalem</th><th class="n">Adet</th><th class="n">Birim fiyat</th><th class="n">Tutar</th></tr>
      ${P.items.map((it) => `<tr><td>${esc(it.description)}</td><td class="n">${it.quantity}</td><td class="n">${money(it.unit_price, cur)}</td><td class="n">${money(it.quantity * it.unit_price, cur)}</td></tr>`).join('')}
      ${P.discount ? `<tr><td colspan="3">İndirim (kalemlere %${P.discount_pct} olarak dağıtılır)</td><td class="n">−${money(P.discount, cur)}</td></tr>` : ''}
      <tr><td colspan="3"><b>KDV hariç</b></td><td class="n"><b>${money(P.net, cur)}</b></td></tr>
      <tr><td colspan="3">KDV %${P.vat_rate}</td><td class="n">${money(P.vat, cur)}</td></tr>
      <tr><td colspan="3"><b>Genel toplam</b></td><td class="n"><b>${money(P.total, cur)}</b></td></tr></table>
    ${!P.parasut_currency ? `<div class="warn">Paraşüt ${esc(cur)} para birimini desteklemiyor.</div>` : `<form class="form" id="pinv" style="margin-top:8px">
      <label style="grid-column:span 2">Paraşüt carisi<select name="contact_external_id" required><option value="">Seçin…</option>${pi.contacts.map((x) => `<option value="${esc(x.external_id)}" ${x.external_id === pi.suggested_contact ? 'selected' : ''}>${esc(x.name)}${x.tax_number ? ' · ' + esc(x.tax_number) : ''}</option>`).join('')}</select></label>
      <label>Fatura tarihi<input type="date" name="issue_date" value="${today}" required></label>
      <label>Vade<input type="date" name="due_date"></label>
      <label style="grid-column:span 2">Açıklama<input name="description" maxlength="250" value="${esc(c.name + (P.quote.package_name ? ' – ' + P.quote.package_name : ''))}"></label>
      <div style="grid-column:span 2"><button class="btn p">Paraşüt’te taslak fatura oluştur</button> <span class="muted">Cari listede yoksa önce Paraşüt’te açıp Finans › “Paraşüt’ten eşitle” deyin.</span></div></form>`}</div>`;
}
A.pinvCreate = async (cid, form, force = false) => {
  const btn = form.querySelector('button'); btn.disabled = true; btn.textContent = 'Oluşturuluyor…';
  try {
    const r = await fetch(`/api/campaigns/${cid}/parasut/invoice`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...formData(form), force }) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 409 && d.duplicate) { if (confirm(d.error)) return A.pinvCreate(cid, form, true); return; }
    if (!r.ok) { toast(d.error || 'Hata'); return; }
    toast(`Paraşüt’te taslak fatura oluşturuldu (KDV hariç ${money(d.net_total)}). Paraşüt › Satışlar’dan resmileştirebilirsiniz.${d.warning ? ' ' + d.warning : ''}`, 9000);
    route();
  } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Paraşüt’te taslak fatura oluştur'; } }
};
function financeExtras(c, meta, pay) {
  const m = meta?.link; const lm = m?.last_metrics;
  return `${pay ? `<h2>Influencer ödemeleri</h2><div class="row">${can('finance.w') ? `<button class="btn p" onclick="A.payGen(${c.id})">Tekliften ödenecekleri oluştur</button>` : ''}<a class="btn" href="#/payables">Tüm ödemeler</a></div>${payablesTable(pay.rows, { showCampaign: false })}` : ''}
  ${meta ? `<h2>Meta reklam harcaması</h2><div class="card">${!meta.configured ? `<div class="warn">Sunucuda <code>META_ACCESS_TOKEN</code> tanımlı değil. Business Manager › Sistem kullanıcıları’ndan <code>ads_read</code> izinli belirteç oluşturup <code>.env.local</code> dosyasına ekleyin. O zamana kadar reklam harcamasını “Doğrudan maliyet · Meta reklam” olarak elle girebilirsiniz.</div>` : ''}
  ${can('finance.w') ? `<form class="form" id="metaf"><label style="grid-column:span 2">Meta kampanya kimlik(ler)i<input name="meta_campaign_ids" value="${esc(m?.meta_campaign_ids || '')}" placeholder="120211234567890123, 1202…"></label><label>Reklam hesabı (opsiyonel)<input name="ad_account_id" value="${esc(m?.ad_account_id || '')}" placeholder="act_…"></label><label>Bütçeyi kim ödüyor?<select name="billing"><option value="ajans" ${m?.billing !== 'musteri' ? 'selected' : ''}>Ajans (maliyete yazılır)</option><option value="musteri" ${m?.billing === 'musteri' ? 'selected' : ''}>Müşteri (yalnızca rapor)</option></select></label><label>Kur (hesap para birimi → ${esc(c.currency)})<input name="fx_rate" type="number" step="0.0001" value="${m?.fx_rate || ''}"></label><div class="row"><button class="btn">Kaydet</button>${m && meta.configured ? `<button type="button" class="btn p" onclick="A.metaSync(${c.id})">Meta’dan eşitle</button>` : ''}</div></form>` : ''}
  ${lm ? `<div class="kpi" style="margin-top:8px"><div>Harcama<b>${money(lm.spend, lm.currency || c.currency)}</b></div><div>Gösterim<b>${numf(lm.impressions)}</b></div><div>Erişim<b>${numf(lm.reach)}</b></div><div>Tıklama<b>${numf(lm.clicks)}</b></div></div><p class="muted">Son eşitleme: ${new Date(m.last_sync_at).toLocaleString('tr-TR')} · Marketing API ${esc(meta.api_version)}</p>` : ''}
  ${m?.last_error ? `<div class="warn">Son hata: ${esc(m.last_error)}</div>` : ''}</div>` : ''}`;
}
A.metaSync = async (cid) => { const r = await api(`/campaigns/${cid}/meta/sync`, { body: {} }); toast(`Meta: ${r.totals.spend.toLocaleString('tr-TR')} ${r.totals.currency} harcama eşitlendi`); route(); };

// ---------- Influencer karnesi ----------
function scorecardCard(sc) {
  const v = (x, suf = '') => x == null ? '—' : x.toLocaleString('tr-TR') + suf;
  return `<div class="card" style="margin:10px 0"><div class="row" style="margin:0"><h3 class="grow" style="margin:0">Influencer karnesi</h3>${sc.score == null ? '<span class="pill">Puan için veri az</span>' : `<span class="pill ${sc.score >= 70 ? 'g' : sc.score >= 45 ? 'w' : 'r'}" style="font-size:14px">${sc.score} / 100</span>`}</div>
  <div class="kpi" style="margin-top:8px"><div>Kampanya<b>${sc.campaigns}</b></div><div>İçerik (yayında)<b>${sc.deliverables} (${sc.published})</b></div><div>Zamanında teslim<b>${sc.on_time.rate == null ? '—' : '%' + v(sc.on_time.rate)}</b><span class="muted">${sc.on_time.on_time}/${sc.on_time.measured} ölçülen</span></div><div>Revizyon / içerik<b>${v(sc.revisions_per_content)}</b></div><div>Ort. etkileşim oranı<b>${sc.avg_er == null ? '—' : '%' + v(sc.avg_er)}</b></div><div>Etkileşim başı (satış)<b>${money(sc.cpe_client)}</b></div>${'cpe_cost' in sc ? `<div>Etkileşim başı (alış)<b>${money(sc.cpe_cost)}</b></div>` : ''}</div><p class="muted" style="margin:6px 0 0">${esc(sc.score_note)}</p></div>`;
}

// ---------- Güvenlik ----------
// İki adımlı doğrulama zorunluyken kurulum ekranı (panelin geri kalanı açılmaz)
async function renderTfaForce() {
  $('#app').innerHTML = `<div class="login card" style="max-width:460px"><img src="/infy-logo.png" alt="Infy" class="logo-img"><h1 style="margin:0 0 4px;font-size:18px;color:var(--m)">İki adımlı doğrulamayı aç</h1>
  <p class="muted">Ajans sahibi panel için iki adımlı doğrulamayı zorunlu yaptı. Google Authenticator, Microsoft Authenticator ya da 1Password gibi bir uygulamayla kurup devam et.</p><div id="tfs"><button class="btn p" onclick="A.tfaSetup()">Kurulumu başlat</button></div><a href="#" class="muted" onclick="A.logout()">Çıkış</a></div>`;
}
function renderPwChange(forced) {
  $('#app').innerHTML = `<form class="login card" id="pwf"><img src="/infy-logo.png" alt="Infy" class="logo-img"><h1 style="margin:0 0 4px;font-size:18px;color:var(--m)">Şifreni değiştir</h1>
  <p class="muted">${forced ? 'Hesabın varsayılan ya da geçici bir şifre kullanıyor. Devam etmek için yeni bir şifre belirle.' : ''} En az 10 karakter, en az bir harf ve bir rakam.</p>
  <input name="current" type="password" placeholder="Mevcut şifre" required autocomplete="current-password"><input name="new" type="password" placeholder="Yeni şifre" required minlength="10" autocomplete="new-password"><input name="new2" type="password" placeholder="Yeni şifre (tekrar)" required autocomplete="new-password">
  <button class="btn p">Şifreyi kaydet</button><a href="#" class="muted" onclick="A.logout()">Çıkış</a></form>`;
  $('#pwf').onsubmit = async (e) => { e.preventDefault(); const f = formData(e.target); if (f.new !== f.new2) return toast('Yeni şifreler eşleşmiyor'); await api('/me/password', { body: { current: f.current, new: f.new } }); toast('Şifre güncellendi'); boot(); };
}
// Ayarlar › Sistem durumu (yalnız sahip): entegrasyonlar, arka plan işleri, son hatalar (kayıt no ile)
async function systemPage() {
  const [d, integ] = await Promise.all([api('/admin/system'), api('/integrations')]);
  const when = (x) => (x ? `${ago(x)} · ${new Date(x).toLocaleString('tr-TR')}` : '—');
  const ok = (b) => `<span class="pill ${b ? '' : 'w'}">${b ? 'Çalışıyor' : 'Sorun var'}</span>`;
  const INT = { ai: 'Yapay zekâ', meta_creators: 'Meta (Instagram)', meta: 'Meta Ads (reklam harcaması)', parasut: 'Paraşüt', gmail: 'Gmail', canva: 'Canva' };
  const ints = Object.entries(INT).filter(([k]) => integ[k]).map(([k, l]) => { const x = integ[k]; const good = x.connected || (k === 'ai' && x.configured); return `<tr><td>${l}</td><td>${good ? '<span class="pill">Bağlı</span>' : '<span class="pill wait">Bağlı değil</span>'}</td><td class="muted">${esc(x.status || '')}${x.last_error ? ` · <span style="color:#b0162f">${esc(x.last_error)}</span>` : ''}</td></tr>`; }).join('');
  shell('system', `<div class="row"><h1 class="grow">Sistem durumu</h1><button class="btn" onclick="route()">↻ Yenile</button></div>
  <div class="grid3"><div class="card kpi"><div class="muted">Son 24 saatte hata</div><b>${d.counts.errors_24h}</b></div><div class="card kpi"><div class="muted">Son 7 günde hata</div><b>${d.counts.errors_7d}</b></div><div class="card kpi"><div class="muted">Arka plan işleri</div><b>${d.jobs.filter((j) => j.ok).length}/${d.jobs.length}</b><span class="muted">sorunsuz</span></div></div>
  <div class="card"><h2>Entegrasyonlar</h2><div class="scroll"><table>${ints}</table></div></div>
  <div class="card"><h2>Arka plan işleri</h2><div class="scroll"><table><tr><th>İş</th><th>Durum</th><th>Son çalışma</th><th>Not</th></tr>${d.jobs.map((j) => `<tr><td>${esc(j.name)}</td><td>${ok(j.ok)}</td><td class="muted">${when(j.last)}</td><td class="muted">${esc(j.note || '')}</td></tr>`).join('')}</table></div></div>
  <div class="card"><div class="row"><h2 class="grow">Son hatalar</h2>${d.errors.length ? '<button class="btn s" onclick="A.sysClear()">Listeyi temizle</button>' : ''}</div>
  <p class="muted" style="margin-top:0">Beklenmeyen hatalar ve arka plan işlerinin hataları burada saklanır (son 500). Ekranda “kayıt no” gördüğünde buradan ayrıntısına bakabilirsin. Gizli anahtarlar kayda yazılmaz.</p>
  ${d.errors.length ? `<div class="scroll"><table><tr><th>Zaman</th><th>Kaynak</th><th>Kayıt no</th><th>Nerede</th><th>Hata</th></tr>${d.errors.map((e) => `<tr><td class="nw muted">${new Date(e.at).toLocaleString('tr-TR')}</td><td>${esc(e.source)}</td><td><code>${esc(e.ref || '')}</code></td><td class="muted">${esc(e.path || '')}${e.user ? ` · ${esc(e.user)}` : ''}</td><td>${esc(e.message)}${e.stack ? `<details><summary class="muted">ayrıntı</summary><pre style="white-space:pre-wrap;font-size:11px">${esc(e.stack)}</pre></details>` : ''}</td></tr>`).join('')}</table></div>` : '<p class="muted">Kayıtlı hata yok. 🎉</p>'}</div>`);
}
A.sysClear = async () => { if (!confirm('Hata listesi temizlensin mi?')) return; await api('/admin/system/errors', { method: 'DELETE' }); toast('Temizlendi'); route(); };
async function securityPage() {
  const owner = ME.user.role === 'owner';
  const [users, bk, sec] = owner ? await Promise.all([api('/users'), api('/admin/backups'), api('/admin/security')]) : [null, null, null];
  const fmtB = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB';
  shell('security', `<h1>Güvenlik</h1><div class="cards">
  <form class="card" id="pwc"><h3>Şifre değiştir</h3><input name="current" type="password" placeholder="Mevcut şifre" required style="width:100%;margin:3px 0"><input name="new" type="password" placeholder="Yeni şifre (en az 10 karakter, harf + rakam)" required style="width:100%;margin:3px 0"><button class="btn p">Kaydet</button><p class="muted">Şifre değişince diğer cihazlardaki oturumların kapanır.</p></form>
  <div class="card"><h3>İki adımlı doğrulama ${ME.user.totp_enabled ? '<span class="pill g">Açık</span>' : '<span class="pill w">Kapalı</span>'}</h3>
  ${ME.user.totp_enabled ? `<p class="muted">Girişte şifreye ek olarak doğrulama uygulamasındaki 6 haneli kod istenir.</p><form id="tfd" class="row"><input name="password" type="password" placeholder="Şifre" required><input name="code" placeholder="6 haneli kod" required size="8" inputmode="numeric"><button class="btn">Kapat</button></form>`
    : `<p class="muted">Google Authenticator, Microsoft Authenticator veya 1Password gibi bir uygulamayla çalışır.</p><button class="btn p" onclick="A.tfaSetup()">Kurulumu başlat</button><div id="tfs"></div>`}</div>
  ${owner ? `<div class="card"><h3>Herkes için zorunlu ${sec.require_2fa ? '<span class="pill g">Açık</span>' : '<span class="pill w">Kapalı</span>'}</h3><p class="muted">Açıkken iki adımlı doğrulaması olmayan kullanıcı girişten sonra yalnızca kurulum ekranını görür; kurmadan panele giremez.${sec.users_without_2fa.length ? ` Şu an kapalı olanlar: ${sec.users_without_2fa.map((x) => esc(x.name)).join(', ')}.` : ' Tüm etkin kullanıcılarda açık.'}</p>
    <button class="btn ${sec.require_2fa ? '' : 'p'}" onclick="A.tfaRequire(${sec.require_2fa ? 0 : 1})" ${!sec.require_2fa && !ME.user.totp_enabled ? 'disabled title="Önce kendi hesabında aç"' : ''}>${sec.require_2fa ? 'Zorunluluğu kaldır' : 'Herkes için zorunlu yap'}</button></div>` : ''}
  ${owner ? `<div class="card"><h3>Veritabanı yedekleri</h3><p class="muted">Her gün otomatik yedek alınır, son ${bk.keep} kopya saklanır (<code>${esc(bk.dir)}</code>). Yedekler aynı diskte durur; düzenli olarak bilgisayarına ya da bulut depolamaya indir. Gmail/Paraşüt tokenlarını çözmek için aynı <code>TOKEN_ENCRYPTION_KEY</code> gerekir.</p><button class="btn p" onclick="A.backupNow()">Şimdi yedekle</button>
  <table style="margin-top:8px">${bk.backups.map((b) => `<tr><td><a href="/api/admin/backups/${encodeURIComponent(b.name)}">${esc(b.name)}</a></td><td class="muted">${new Date(b.created_at).toLocaleString('tr-TR')}</td><td class="n muted">${fmtB(b.bytes)}</td></tr>`).join('') || '<tr><td class="muted">Henüz yedek yok</td></tr>'}</table></div>` : ''}
  </div>
  ${owner ? `<h2>Kullanıcılar</h2>
  <form class="card form" id="uadd" style="margin-bottom:10px"><label>Ad soyad<input name="name" required maxlength="80"></label><label>E-posta<input name="email" type="email" required></label>
    <label>Rol<select name="role">${Object.entries(ROLE_LABEL).map(([k, v]) => `<option value="${k}" ${k === 'pm' ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label><div><button class="btn p">Kullanıcı ekle</button></div></form>
  <div id="rst"></div>
  <div class="scroll"><table><tr><th>Ad</th><th>E-posta</th><th>Rol</th><th>Şifre</th><th>İki adımlı</th><th>Durum</th><th></th></tr>${users.map((x) => `<tr class="${x.disabled ? 'muted' : ''}">
    <td><input value="${esc(x.name)}" data-f="name" data-u="${+x.id}" style="width:150px" aria-label="Ad"></td><td><input value="${esc(x.email)}" type="email" data-f="email" data-u="${+x.id}" style="width:210px" aria-label="E-posta"></td>
    <td><select data-f="role" data-u="${+x.id}" ${x.id === ME.user.id ? 'disabled' : ''} aria-label="Rol">${Object.entries(ROLE_LABEL).map(([k, v]) => `<option value="${k}" ${k === x.role ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></td>
    <td>${x.must_change_pw ? '<span class="pill w">Değiştirmesi gerekiyor</span>' : `<span class="muted">${x.pw_changed_at ? new Date(x.pw_changed_at).toLocaleDateString('tr-TR') : '—'}</span>`}</td><td>${x.totp_enabled ? '<span class="pill g">Açık</span>' : '<span class="pill">Kapalı</span>'}</td>
    <td>${x.disabled ? '<span class="pill r">Kapalı</span>' : '<span class="pill g">Etkin</span>'}</td>
    <td style="white-space:nowrap"><button class="btn s" onclick="A.userSave(${+x.id})">Kaydet</button>${x.id !== ME.user.id ? ` <button class="btn s" onclick="A.userReset(${+x.id},${jsAttr(x.name)})">Şifre sıfırla</button> <button class="btn s" onclick="A.userToggle(${+x.id},${x.disabled ? 0 : 1})">${x.disabled ? 'Erişimi aç' : 'Erişimi kapat'}</button>` : ''}</td></tr>`).join('')}</table></div>
  <h2>Taşıma</h2><div class="cards">
    <div class="card"><h3>Taşıma paketi indir</h3><p class="muted">Tüm kayıtları ve yüklenen görselleri tek dosyada indirir. Bilgisayarındaki panelden alıp canlı paneldeki “Taşıma paketini yükle” ile aktarırsın. Dosyada müşteri ve finans verileri var; kimseyle paylaşma, aktarımdan sonra sil.</p><a class="btn p" href="/api/admin/export">Paketi indir</a></div>
    <div class="card"><h3>Taşıma paketini yükle</h3><p class="muted">Bu paneldeki <b>tüm kayıtları</b> paketteki verilerle değiştirir (önce otomatik yedek alınır). Gmail, Paraşüt, Canva bağlantıları ve iki adımlı doğrulama yeniden kurulur; herkesin oturumu kapanır.</p>
      <form id="imp" class="row" style="flex-wrap:wrap"><input type="file" name="pkg" accept=".infy" required aria-label="Taşıma paketi"><input type="password" name="password" placeholder="Şifren" required autocomplete="current-password"><button class="btn">Yükle ve aktar</button></form><div id="impr"></div></div>
  </div>` : ''}`);
  $('#uadd')?.addEventListener('submit', async (e) => { e.preventDefault(); const r = await api('/users', { body: formData(e.target) }); e.target.reset(); await route(); $('#rst').innerHTML = `<div class="warn">Kullanıcı eklendi. Geçici şifre: <code style="user-select:all">${esc(r.temp_password)}</code><br><span class="muted">${esc(r.note)} Bu şifreyi güvenli bir kanaldan ilet.</span></div>`; });
  $('#imp')?.addEventListener('submit', (e) => A.importPkg(e));
  $('#pwc').onsubmit = async (e) => { e.preventDefault(); await api('/me/password', { body: formData(e.target) }); toast('Şifre güncellendi'); e.target.reset(); };
  $('#tfd') && ($('#tfd').onsubmit = async (e) => { e.preventDefault(); await api('/me/2fa/disable', { body: formData(e.target) }); ME = await api('/me'); toast('İki adımlı doğrulama kapatıldı'); route(); });
}
A.tfaSetup = async () => {
  const r = await api('/me/2fa/setup', { body: {} });
  $('#tfs').innerHTML = `<ol class="muted" style="padding-left:18px"><li>Uygulamada “Kurulum anahtarı gir” seç ve şu anahtarı yaz:<br><code style="font-size:14px;user-select:all">${esc(r.secret.replace(/(.{4})/g, '$1 ').trim())}</code></li><li>Ya da telefondan bu bağlantıyı aç: <a href="${esc(safeUrl(r.otpauth))}">otpauth bağlantısı</a></li><li>Uygulamanın gösterdiği 6 haneli kodu gir:</li></ol><form class="row" id="tfe"><input name="code" placeholder="123456" required size="8" inputmode="numeric" autocomplete="one-time-code"><button class="btn p">Doğrula ve aç</button></form>`;
  $('#tfe').onsubmit = async (e) => { e.preventDefault(); await api('/me/2fa/enable', { body: formData(e.target) }); toast('İki adımlı doğrulama açıldı'); if (!document.querySelector('main')) return boot(); ME = await api('/me'); route(); };
};
A.tfaRequire = async (on) => { if (on && !confirm('İki adımlı doğrulama tüm kullanıcılar için zorunlu olsun mu? Kurmamış olanlar bir sonraki işlemde kurulum ekranına yönlendirilir.')) return; await api('/admin/security', { method: 'PUT', body: { require_2fa: !!on } }); toast(on ? 'Zorunlu yapıldı' : 'Zorunluluk kaldırıldı'); route(); };
const ROLE_LABEL = { owner: 'Ajans sahibi', pm: 'Proje yöneticisi', ir: 'Influencer ilişkileri', finance: 'Finans' };
A.userSave = async (id) => {
  const v = (f) => document.querySelector(`[data-u="${id}"][data-f="${f}"]`)?.value;
  await api('/users/' + id, { method: 'PUT', body: { name: v('name'), email: v('email'), role: v('role') } }); toast('Kullanıcı kaydedildi'); route();
};
A.userToggle = async (id, disabled) => {
  if (disabled && !confirm('Bu kullanıcının erişimi kapatılsın mı? Açık oturumları ve Claude bağlantısı anahtarları iptal edilir.')) return;
  await api('/users/' + id, { method: 'PUT', body: { disabled: !!disabled } }); toast(disabled ? 'Erişim kapatıldı' : 'Erişim açıldı'); route();
};
A.importPkg = async (e) => {
  e.preventDefault(); const f = e.target.pkg.files[0]; if (!f) return;
  if (!confirm('Bu paneldeki TÜM kayıtlar paketteki verilerle değiştirilecek (önce yedek alınır). Devam edilsin mi?')) return;
  const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Aktarılıyor…';
  try {
    const r = await fetch('/api/admin/import', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Infy-Password': encodeURIComponent(e.target.password.value), 'X-Infy-Confirm': 'TASI' }, body: f });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { toast(d.error || 'Aktarım başarısız', 6000); return; }
    $('#impr').innerHTML = `<div class="card" style="background:#dff5e3;margin-top:8px"><b>Aktarım tamamlandı.</b> ${Object.entries(d.counts).filter(([, n]) => n).map(([t, n]) => `${esc(t)}: ${+n}`).slice(0, 8).join(' · ')} · ${+d.uploads} görsel<br>${esc(d.note)}<br><a class="btn p" href="/" style="margin-top:8px">Yeniden giriş yap</a></div>`;
  } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Yükle ve aktar'; } }
};
A.backupNow = async () => { const r = await api('/admin/backups', { body: {} }); toast('Yedek alındı: ' + r.name); route(); };
A.userReset = async (id, name) => {
  name = String(name);
  if (!confirm(`${name} için geçici şifre oluşturulacak; açık oturumları ve iki adımlı doğrulaması kapanacak. Devam edilsin mi?`)) return;
  const r = await api(`/users/${id}/reset`, { body: {} });
  $('#rst').innerHTML = `<div class="warn"><b>${esc(name)}</b> için geçici şifre: <code style="user-select:all">${esc(r.temp_password)}</code><br><span class="muted">${esc(r.note)} Bu şifreyi güvenli bir kanaldan ilet.</span></div>`;
};


// ---------- Canva Connect: bağlantı, şablon eşleme, otomatik sunum ----------
function canvaCard(cv) {
  return `<div class="card">
    <h3>Canva <span class="pill">Connect API</span></h3>
    <span class="pill ${cv.connected ? 'g' : cv.configured ? 'w' : 'r'}">${esc(cv.status)}</span>
    ${cv.last_error ? `<div class="warn" style="margin-top:6px">Son hata: ${esc(cv.last_error)}</div>` : ''}
    <p class="muted">Marka şablonunu panel verileriyle doldurup Canva’da yeni sunum oluşturur; bitmiş tasarımı PDF/PPTX olarak kampanya dosyalarına alır. Alış fiyatı, marj ve iç notlar Canva’ya gönderilmez.</p>
    <p class="muted">Yönlendirme adresi (Canva Developer Portal’a birebir ekle): <code style="user-select:all">${esc(cv.redirect_uri)}</code></p>
    ${cv.connected ? [['toplu', 'Toplu bütçe şablonu', cv.template], ['tekli', 'Tekli bütçe şablonu', cv.template_tekli]].map(([k, l, t]) => `<p class="muted">${l}: ${t ? `<b>${esc(t.title || t.id)}</b> · ${t.mapped} alan eşli · ${t.slots ? t.slots + ' influencer/sunum' : 'yalnızca genel alanlar'}` : 'seçilmedi'}</p>`).join('') : ''}
    <div class="row">${cv.connected
      ? `${can('integration.w') ? `<button class="btn p" onclick="A.canvaPickTemplate('','toplu')">${cv.template ? 'Toplu şablonu değiştir / eşle' : 'Toplu bütçe şablonu seç'}</button><button class="btn" onclick="A.canvaPickTemplate('','tekli')">${cv.template_tekli ? 'Tekli şablonu değiştir / eşle' : 'Tekli bütçe şablonu seç'}</button><button class="btn" onclick="A.canvaDisconnect()">Bağlantıyı kes</button>` : ''}`
      : can('integration.w') ? (cv.configured ? `<button class="btn p" onclick="A.canvaConnect()">Canva’ya bağlan</button>` : '') : '<span class="muted">Bağlantı yetkisi: Ajans sahibi</span>'}</div>
    ${!cv.configured ? `<p class="muted">Gereken ortam değişkenleri: <code>${esc(cv.need)}</code></p>` : ''}
  </div>`;
}
A.canvaConnect = async () => { const r = await api('/integrations/canva/connect', { body: {} }); location.href = r.url; };
A.canvaDisconnect = async () => { if (confirm('Canva bağlantısı kesilecek ve saklanan tokenlar silinecek. Oluşturulan tasarımlar Canva’da kalır. Devam edilsin mi?')) { await api('/integrations/canva/disconnect', { body: {} }); toast('Canva bağlantısı kesildi'); route(); } };
A.canvaPickTemplate = async (q = '', kind = 'toplu') => {
  const el = $('#canvatpl'); el.className = 'card'; el.style.marginBottom = '14px'; el.innerHTML = '<p class="muted">Şablonlar yükleniyor…</p>';
  const r = await api('/canva/brand-templates' + (q ? '?query=' + encodeURIComponent(q) : ''));
  el.innerHTML = `<div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">${kind === 'tekli' ? 'Tekli bütçe' : 'Toplu bütçe'} için Canva marka şablonu seç</h3><button type="button" class="btn s" onclick="A.reload()">Kapat</button></div><form class="row" onsubmit="event.preventDefault();A.canvaPickTemplate(this.q.value,'${kind === 'tekli' ? 'tekli' : 'toplu'}')"><input name="q" placeholder="Şablon ara" value="${esc(q)}" class="grow"><button class="btn s">Ara</button></form>
    ${r.items.length ? `<div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr))">${r.items.map((t) => `<button type="button" class="card" style="text-align:left;cursor:pointer;padding:8px" onclick='A.canvaMap(${jsAttr(t.id)},${jsAttr(t.title || '')},${jsAttr(kind)})'>${t.thumbnail ? `<img src="${esc(safeUrl(t.thumbnail))}" alt="" style="width:100%;border-radius:8px;aspect-ratio:16/9;object-fit:cover">` : ''}<div style="font-weight:600;margin-top:4px">${esc(t.title || 'Adsız şablon')}</div></button>`).join('')}</div>`
      : '<div class="warn">Doldurulabilir alanı olan marka şablonu bulunamadı. Canva’da sunumu marka şablonu olarak kaydedip metin ve görselleri veri alanı olarak işaretle.</div>'}`;
};
A.canvaMap = async (id, title, kind = 'toplu') => {
  const el = $('#canvatpl'); const d = await api(`/canva/brand-templates/${encodeURIComponent(id)}/dataset?kind=${kind === 'tekli' ? 'tekli' : 'toplu'}`);
  const opts = (type, cur) => {
    const gen = d.general_keys.filter((k) => (k === 'logo') === (type === 'image')).map((k) => [k, d.labels[k]]);
    const slots = []; for (let n = 1; n <= 10; n++) for (const k of d.slot_keys) if ((k === 'foto') === (type === 'image')) slots.push([`inf${n}.${k}`, `${n}. influencer · ${d.labels[k]}`]);
    return `<option value="">— Doldurma —</option>${[...gen, ...slots].map(([v, l]) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}`;
  };
  el.innerHTML = `<div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">${esc(title || id)} · alan eşleme</h3><button type="button" class="btn s" onclick="A.reload()">Vazgeç</button></div>
    <p class="muted">Alan adları <code>marka</code>, <code>kampanya</code>, <code>inf1_ad</code>, <code>inf1_takipci</code>, <code>inf1_foto</code>, <code>logo</code> gibi verilirse otomatik eşlenir. Şablonda kaç influencer alanı varsa sunum o sayıya göre parçalara bölünür.</p>
    <form id="cmapf"><table><tr><th>Canva alanı</th><th>Tür</th><th>Panel verisi</th></tr>${Object.entries(d.dataset).map(([f, def]) => `<tr><td><code>${esc(f)}</code></td><td>${def.type === 'image' ? 'Görsel' : def.type === 'text' ? 'Metin' : esc(def.type)}</td><td>${['text', 'image'].includes(def.type) ? `<select name="${esc(f)}">${opts(def.type, d.mapping[f])}</select>` : '<span class="muted">Desteklenmiyor</span>'}</td></tr>`).join('')}</table>
    <div class="row"><button class="btn p">Eşlemeyi kaydet</button></div></form>`;
  $('#cmapf').onsubmit = async (e) => { e.preventDefault(); const mapping = formData(e.target); const r = await api('/canva/settings', { method: 'PUT', body: { brand_template_id: id, template_title: title, mapping, kind } }); toast(`${kind === 'tekli' ? 'Tekli' : 'Toplu'} şablon kaydedildi${r.slots ? ` · ${r.slots} influencer alanı` : ''}`); route(); };
};
function canvaDesignsBlock(kind, id, designs, cv) {
  const canMake = cv?.connected && (cv?.template || cv?.template_tekli);
  const tplBtns = [['toplu', 'Toplu bütçe sunumu', cv?.template], ['tekli', 'Tekli bütçe sunumu', cv?.template_tekli]].filter((x) => x[2]);
  return `<div class="card" style="margin-bottom:14px"><div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">Canva’da otomatik sunum</h3>
    ${canMake ? tplBtns.map(([t, l], i) => `<button class="btn ${i ? '' : 'p'}" title="${esc(cv[t === 'tekli' ? 'template_tekli' : 'template'].title || '')}" onclick="A.canvaFill('${kind}',${id},this,'${t}')">${tplBtns.length > 1 ? l : 'Canva’da sunum oluştur'}</button>`).join('') : cv?.connected ? '<a class="btn" href="#/integrations">Önce marka şablonu seç</a>' : '<a class="btn" href="#/integrations">Canva’yı bağla</a>'}</div>
    <p class="muted" style="margin:6px 0">${canMake ? `${tplBtns.length > 1 ? 'Toplu bütçe: tek toplam fiyat sayfası · Tekli bütçe: her influencerın kendi bedeli (hizmet bedeli dahil, KDV hariç)' : `Şablon: <b>${esc(tplBtns[0][2].title || '')}</b>`}. Influencer adı, hesap, takipçi, ER, fotoğraf, tanıtım ve içerik fikri doldurulur${kind === 'campaign' ? '; fiyatlar teklifteki satış fiyatıdır' : kind === 'quote' ? '; fiyatlar bu teklif sürümündeki satış fiyatlarıdır. Bütçeyi değiştirdiysen kaydedip sunumu yeniden oluştur' : ''}.` : 'Bağlantıyı ve şablonu Ayarlar › Entegrasyonlar ekranından kur.'}</p>
    ${designs.length ? `<table><tr><th>Tasarım</th><th>Durum</th><th>Oluşturan</th><th></th></tr>${designs.map((x) => `<tr><td>${esc(x.title || 'Canva tasarımı')}${x.parts > 1 ? ` <span class="pill">${x.part}/${x.parts}</span>` : ''}</td><td><span class="pill ${x.status === 'success' ? 'g' : x.status === 'failed' ? 'r' : 'w'}">${x.status === 'success' ? 'Hazır' : x.status === 'failed' ? 'Başarısız' : 'Hazırlanıyor'}</span>${x.error ? `<div class="muted">${esc(x.error)}</div>` : ''}</td><td class="muted">${esc(x.created_by_name || '')} · ${new Date(x.created_at).toLocaleString('tr-TR')}</td><td><div class="row" style="margin:0;gap:6px;justify-content:flex-end">${x.status === 'success' ? `${x.edit_url ? `<a class="btn s p" href="${esc(safeUrl(x.edit_url))}" target="_blank" rel="noopener">Canva’da düzenle</a>` : ''}<button class="btn s" onclick="A.canvaExport(${x.id},'pdf',this)">PDF’i panele al</button><button class="btn s" onclick="A.canvaExport(${x.id},'pptx',this)">PPTX</button>` : x.status === 'in_progress' ? `<button class="btn s" onclick="A.reload()">Yenile</button>` : ''}</div></td></tr>`).join('')}</table>` : ''}
    <div id="canvaexp"></div></div>`;
}
A.canvaFill = async (kind, id, btn, tpl = 'toplu') => {
  btn.disabled = true; const old = btn.textContent; btn.textContent = 'Canva’da hazırlanıyor…';
  try { const r = await api(`/${{ campaign: 'campaigns', shortlist: 'shortlists', quote: 'quotes' }[kind]}/${id}/canva/autofill`, { body: { tpl } }); const ok = r.designs.filter((d) => d.status === 'success'); toast(ok.length ? `${ok.length} Canva tasarımı oluşturuldu` : 'Canva tasarımı hazırlanıyor; birazdan Yenile’ye bas'); if (r.warnings?.length) setTimeout(() => toast('⚠ ' + r.warnings.join(' '), 10000), 600); if (ok.length === 1 && ok[0].edit_url) window.open(ok[0].edit_url, '_blank', 'noopener'); route(); }
  finally { btn.disabled = false; btn.textContent = old; }
};
A.canvaExport = async (id, format, btn) => {
  btn.disabled = true; const old = btn.textContent; btn.textContent = 'Aktarılıyor…';
  try { const r = await api(`/canva/designs/${id}/export`, { body: { format } }); $('#canvaexp').innerHTML = `<div class="card" style="background:#e2f3e7;margin-top:8px"><b>${r.attached_to_campaign ? 'Kampanya dosyalarına eklendi' : 'Dosya hazır'}:</b> ${r.files.map((f) => `<a href="${esc(safeUrl(f.url))}" target="_blank" rel="noopener">${esc(f.name)}</a>`).join(', ')}</div>`; toast(format.toUpperCase() + ' panele alındı'); }
  finally { btn.disabled = false; btn.textContent = old; }
};


// ---------- Teklifler: tek adımda teklif oluşturma (marka + üreticiler + düzenlenebilir bütçe + Canva) ----------
let QC = null; // oluşturucu durumu
const qcTotals = () => {
  const sub = QC.lines.reduce((a, l) => a + (+l.qty || 0) * (+l.unit_price || 0), 0);
  const fee = sub * (+QC.service_fee_pct || 0) / 100; const net = sub + fee - (+QC.discount || 0); const vat = net * (+QC.vat_pct || 0) / 100;
  let cost = QC.showCost ? QC.lines.reduce((a, l) => a + (+l.qty || 0) * qcNet(l), 0) : null;
  let wh = 0; if (QC.showCost) { const per = {}; for (const l of QC.lines) if (l.influencer_id) per[l.influencer_id] = (per[l.influencer_id] || 0) + (+l.qty || 0) * qcNet(l); for (const [id, a] of Object.entries(per)) wh += payExtra(QC.infs.find((x) => x.id === +id)?.payment_method, a); cost += wh; }
  return { sub, fee, net, vat, total: net + vat, cost, wh };
};
const qcPrice = (inf, type, field) => inf?.prices?.find((p) => p.item_type === type && (!field || +p[field] > 0)) || null; // field: o alanı dolu en yeni satır (satışsız/alışsız fiyat satırı olabilir)
// Üreticinin seçili içerikler için maliyeti (alış): fiyat listesi → son teklifteki alış → (Reels için) liste bütçesi (alış)
const qcCostOf = (inf, type) => {
  const p = qcPrice(inf, type, 'buy_price'); if (p?.buy_price) return { v: +p.buy_price, src: 'fiyat listesi' };
  const q = QC.lastQ?.[inf.id]?.[type]; if (q?.cost) return { v: +q.cost, src: `son teklif · ${q.brand}` };
  if (type === 'reels' && inf.list_budget) return { v: +inf.list_budget, src: 'liste bütçesi' };
  return null;
};
const qcSaleOf = (inf, type) => {
  const p = qcPrice(inf, type, 'sell_price'); if (p?.sell_price) return { v: +p.sell_price, src: 'fiyat listesi' };
  const q = QC.lastQ?.[inf.id]?.[type]; if (q?.sale) return { v: +q.sale, src: `son teklif · ${q.sale_brand || q.brand}` };
  if (type === 'reels' && inf.list_budget_sell) return { v: +inf.list_budget_sell, src: 'satış bütçesi' };
  return null;
};
// Seçili içerik adetlerine göre üretici başına toplam maliyet/satış
const qcInfBudget = (inf) => {
  let cost = 0, sale = 0, miss = [], srcs = new Set();
  for (const [k, n] of Object.entries(QC.types)) { if (!n) continue; const c = qcCostOf(inf, k), s = qcSaleOf(inf, k); if (c) { cost += c.v * n; srcs.add(c.src); } else miss.push(ITEMS[k]); if (s) sale += s.v * n; }
  return { cost, sale, miss, src: [...srcs].join(', '), extra: QC.showCost ? payExtra(inf.payment_method, cost) : 0 };
};
async function quoteComposer() {
  const [brands, infs, integ, perfR, lastQ] = await Promise.all([api('/brands'), api('/influencers'), api('/integrations'), api('/influencer-performance').catch(() => ({ rows: {} })), api('/influencer-quote-prices').catch(() => ({}))]);
  QC = { lastQ, perf: perfR.rows, sort: 'puan', brands, infs, canva: integ.canva, step: 1, brand_id: '', selected: new Set(), types: { reels: 1, story: 0, post: 0, tiktok: 0, youtube: 0 }, q: '', lines: [], service_fee_pct: 0, discount: 0, vat_pct: 20, currency: 'TRY', package_name: 'Paket A', payment_term: '30 gün', ad_usage_months: 3, target: '', client_notes: '', showCost: can('inf.cost'), makePdf: true, makeCanva: !!(integ.canva?.connected && (integ.canva?.template || integ.canva?.template_tekli)), canvaTpl: integ.canva?.template ? 'toplu' : 'tekli' };
  renderComposer();
}
function renderComposer() {
  const el = $('#qcomp'); if (!el || !QC) return;
  const b = QC.brands.find((x) => x.id === +QC.brand_id);
  const qq = infQ(QC.q);
  const list = QC.infs.filter((i) => infHit(i, qq));
  const T = qcTotals(); const cur = QC.currency;
  el.innerHTML = `
  <div class="row" style="margin-top:0"><h2 class="grow" style="margin:0">Yeni teklif</h2><button class="btn s" onclick="A.qcClose()">Kapat</button></div>
  <div class="form" style="margin-top:10px">
    <label>Marka<select onchange="A.qcBrand(this.value)"><option value="">Marka seç…</option>${QC.brands.map((x) => `<option value="${x.id}" ${+QC.brand_id === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <label>Paket adı<input value="${esc(QC.package_name)}" oninput="A.qcF('package_name',this.value)"></label>
    <label>Para birimi<select onchange="A.qcF('currency',this.value,'r')">${['TRY', 'EUR', 'USD'].map((x) => `<option ${x === cur ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
  </div>
  ${b ? `<p class="muted">${b.est_budget ? `Markanın tahmini bütçesi: <b>${money(b.est_budget, b.currency || cur)}</b>. ` : ''}<a href="#/brand/${b.id}">Marka kartı</a></p>${qcLogoHtml(b)}` : '<p class="muted">Listede yoksa önce <a href="#/brands">Markalar</a> ekranından ekle.</p>'}

  <h3 style="margin-top:16px">İçerik üreticileri <span class="pill">${QC.selected.size} seçili</span></h3>
  <div class="row"><input placeholder="Ad, şehir, kategori veya @hesap ara" value="${esc(QC.q)}" oninput="A.qcF('q',this.value);A.qcList()" class="grow" id="qcq"><label class="row" style="margin:0;gap:6px">Sırala <select onchange="A.qcF('sort',this.value);A.qcList()" aria-label="Sıralama">${Object.entries(PERF_SORT).map(([k, t]) => `<option value="${k}" ${QC.sort === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
  <div class="qcsel" aria-live="polite">${qcSelHtml()}</div>
  <div id="qclist" class="scroll" style="max-height:300px">${qcListHtml(list)}</div>

  <h3 style="margin-top:16px">İçerikler (üretici başına adet)</h3>
  <div class="row">${['reels', 'story', 'post', 'tiktok', 'youtube'].map((k) => `<label style="display:flex;align-items:center;gap:6px">${ITEMS[k]} <input type="number" min="0" max="20" value="${QC.types[k]}" style="width:64px" oninput="A.qcType('${k}',this.value)"></label>`).join('')}
    <button class="btn p" onclick="A.qcBuild()" ${!QC.brand_id || !QC.selected.size ? 'disabled' : ''}>${QC.lines.length ? 'Bütçeyi seçimlere göre yeniden hazırla' : 'Bütçeyi hazırla'}</button></div>

  ${QC.lines.length ? `
  <h3 style="margin-top:16px">Bütçe <span class="muted" style="font-weight:400">— tüm alanlar düzenlenebilir</span></h3>
  <div class="scroll"><table><tr><th>Üretici</th><th>Kalem</th><th class="n">Adet</th><th class="n">Birim satış</th>${QC.showCost ? '<th class="n">Birim alış (iç)</th>' : ''}<th class="n">Tutar</th><th></th></tr>
  ${QC.lines.map((l, i) => `<tr><td>${l.influencer_id ? esc(QC.infs.find((x) => x.id === l.influencer_id)?.name || '') : '<span class="muted">Genel</span>'}</td>
    <td><select onchange="A.qcL(${i},'item_type',this.value)">${Object.entries(ITEMS).map(([k, v]) => `<option value="${k}" ${k === l.item_type ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
    <td class="n"><input type="number" min="1" value="${l.qty}" style="width:64px" oninput="A.qcL(${i},'qty',+this.value)"></td>
    <td class="n"><input type="number" min="0" step="100" value="${l.unit_price}" style="width:120px;${!+l.unit_price ? 'border-color:#e0a1ac' : ''}" oninput="A.qcL(${i},'unit_price',+this.value)">${!+l.unit_price ? '<div class="muted" style="color:#b0162f">fiyat listesinde yok</div>' : l.sale_src ? `<div class="muted">${esc(l.sale_src)}</div>` : ''}</td>
    ${QC.showCost ? `<td class="n"><input type="number" min="0" step="100" value="${l.unit_cost ?? ''}" style="width:110px" oninput="A.qcL(${i},'unit_cost',+this.value)">${l.cost_src && l.cost_src !== 'fiyat listesi' ? `<div class="muted">${esc(l.cost_src)}</div>` : ''}${PAYM[qcPm(l)]?.stopaj ? `<label class="ck qwh" title="Influencer fiyatı stopaj dahil verdiyse işaretle: yazdığın alıştan stopaj ayrılır"><input type="checkbox" ${l.cost_incl_wh ? 'checked' : ''} onchange="A.qcWh(${i},this.checked)"> Stopaj dahil</label>` : ''}<div id="qcx${i}">${costNoteHtml(qcPm(l), l.unit_cost, cur, !!l.cost_incl_wh)}</div></td>` : ''}
    <td class="n" id="qclt${i}">${money((+l.qty || 0) * (+l.unit_price || 0), cur)}</td>
    <td><button class="btn s" title="Satırı sil" onclick="A.qcDel(${i})">Sil</button></td></tr>`).join('')}</table></div>
  <div class="row"><button class="btn s" onclick="A.qcAddLine()">Satır ekle (ör. reklam kullanım hakkı)</button></div>
  <div class="form" style="margin-top:8px">
    <label>Ajans hizmet bedeli %<input type="number" step="0.5" value="${QC.service_fee_pct}" oninput="A.qcF('service_fee_pct',+this.value,'t')"></label>
    <label>İndirim (tutar)<input type="number" step="100" value="${QC.discount}" oninput="A.qcF('discount',+this.value,'t')"></label>
    <label>KDV %<input type="number" value="${QC.vat_pct}" oninput="A.qcF('vat_pct',+this.value,'t')"></label>
    <label>Vade<input value="${esc(QC.payment_term)}" oninput="A.qcF('payment_term',this.value)"></label>
    <label>Reklam kullanım süresi (ay)<input type="number" min="0" value="${QC.ad_usage_months}" oninput="A.qcF('ad_usage_months',+this.value)"></label>
  </div>
  <div class="qcbud"><label for="qcTB"><b>Toplu satış bütçesi</b> <span class="muted">(KDV hariç, markanın ödeyeceği toplam; teklifle birlikte kaydedilir)</span></label>
    <div class="row" style="margin:4px 0 0"><input id="qcTB" type="number" min="0" step="1000" value="${QC.target}" placeholder="${b?.est_budget ? 'Markanın tahmini bütçesi: ' + b.est_budget : 'ör. 120000'}" oninput="A.qcF('target',this.value,'t')" style="max-width:220px"><button type="button" class="btn s" onclick="A.qcFit()">Satırlara dağıt</button><span class="muted">Kâr bu tutardan tüm maliyetler düşülerek hesaplanır. “Satırlara dağıt” birim satış fiyatlarını bu toplama göre ayarlar (teklif bu fiyatlarla kaydedilir).</span></div></div>
  <div class="kpi" id="qctot" style="margin-top:10px">${qcTotHtml(T, cur, b)}</div>
  ${QC.showCost ? `<div id="qccost">${qcCostHtml(T, cur)}</div>` : ''}
  <label style="display:block;margin-top:10px">Müşteri notu (sunuma ve teklife yansır)<textarea oninput="A.qcF('client_notes',this.value)">${esc(QC.client_notes)}</textarea></label>
  <div class="row" style="margin-top:12px">
    <label style="display:flex;align-items:center;gap:6px" title="${QC.canva?.connected ? (QC.canva.template || QC.canva.template_tekli ? '' : 'Önce Entegrasyonlar’da Canva şablonu seç') : 'Canva bağlı değil'}"><input type="checkbox" ${QC.makeCanva ? 'checked' : ''} ${QC.canva?.connected && (QC.canva?.template || QC.canva?.template_tekli) ? '' : 'disabled'} onchange="A.qcF('makeCanva',this.checked)"> Kaydedince Canva’da sunum oluştur</label>${QC.canva?.template && QC.canva?.template_tekli ? `<select onchange="A.qcF('canvaTpl',this.value)" style="width:auto"><option value="toplu" ${QC.canvaTpl === 'toplu' ? 'selected' : ''}>Toplu bütçe</option><option value="tekli" ${QC.canvaTpl === 'tekli' ? 'selected' : ''}>Tekli bütçe</option></select>` : ''}
    <label style="display:flex;align-items:center;gap:6px"><input type="checkbox" ${QC.makePdf ? 'checked' : ''} onchange="A.qcF('makePdf',this.checked)"> Infy PDF sunumunu da hazırla</label>
    <span class="grow"></span><button class="btn p" id="qcsave" onclick="A.qcSave(this)">Teklifi oluştur</button></div>` : ''}`;
}
const trLower = (s) => String(s || '').toLocaleLowerCase('tr');
// Seçilen üreticiler: listenin üstünde her zaman görünen şerit (× ile çıkarılır)
function qcSelHtml() {
  if (!QC.selected.size) return '<span class="muted">Henüz seçim yok: aşağıdaki listeden işaretle ya da arayıp seç.</span>';
  let tc = 0, tx = 0, ts = 0; const missing = [];
  const chips = [...QC.selected].map((id) => { const i = QC.infs.find((x) => x.id === id); if (!i) return '';
    const B = qcInfBudget(i); tc += B.cost; tx += B.extra; ts += B.sale; if (QC.showCost && B.miss.length) missing.push(`${i.name} (${B.miss.join(', ')})`);
    const cost = QC.showCost ? `<span class="qcc" title="${esc(B.src || 'alış bilgisi yok')}">${B.cost ? 'Alış ' + money(B.cost, 'TRY') : '<span style="color:#b0162f">alış yok</span>'}${B.extra ? ` <span class="muted">+${money(B.extra, 'TRY')} stopaj</span>` : ''}</span>` : '';
    return `<span class="qchip">${avatar(i)}<span><b>${esc(i.name)}</b>${i.accounts?.[0]?.handle ? ` <span class="muted">@${esc(i.accounts[0].handle)}</span>` : ''}${cost}</span><button type="button" onclick="A.qcSel(${i.id},false)" aria-label="${esc(i.name)} seçimini kaldır" title="Seçimden çıkar">×</button></span>`; }).join('');
  const per = Object.entries(QC.types).filter(([, n]) => n).map(([k, n]) => `${n} ${ITEMS[k]}`).join(' + ') || 'içerik seçilmedi';
  const sum = QC.showCost ? `<div class="qcsum"><b>Seçilenlerin maliyet bütçesi:</b> ${money(tc, 'TRY')}${tx ? ` + stopaj ${money(tx, 'TRY')} = <b>${money(tc + tx, 'TRY')}</b>` : ''}${ts ? ` · <span class="muted">satış (liste/son teklif) ${money(ts, 'TRY')}${tc ? ` · fark %${((ts - tc - tx) / ts * 100).toFixed(1).replace('.', ',')}` : ''}</span>` : ''} <span class="muted">· üretici başına ${esc(per)}</span>${missing.length ? `<div style="color:#b0162f">Alışı bilinmeyen içerik: ${esc(missing.join(' · '))}</div>` : ''}</div>` : '';
  return chips + sum;
}
function qcListHtml(list) {
  if (!list.length) return '<p class="muted">Eşleşen üretici yok.</p>';
  list = perfSort(list, QC.perf, QC.sort);
  list = [...list.filter((i) => QC.selected.has(i.id)), ...list.filter((i) => !QC.selected.has(i.id))]; // seçilenler en üstte
  return `<table><tr><th></th><th>Üretici</th><th>Şehir</th><th class="n">Takipçi</th><th class="n" title="Performans puanı: izlenme oranı, etkileşim ve 1.000 izlenme başına fiyat">Puan</th>${['reels', 'story'].map((k) => `<th class="n">${ITEMS[k]}</th>`).join('')}${QC.showCost ? '<th class="n" title="Seçili içerik adetlerine göre alış: fiyat listesi, yoksa son teklif, yoksa liste bütçesi">Maliyet (alış)</th>' : ''}</tr>${list.map((i) => {
    const f = Math.max(0, ...i.accounts.map((a) => a.followers || 0));
    return `<tr${QC.selected.has(i.id) ? ' class="sel"' : ''}><td><input type="checkbox" ${QC.selected.has(i.id) ? 'checked' : ''} onchange="A.qcSel(${i.id},this.checked)" aria-label="${esc(i.name)} seç"></td><td>${esc(i.name)} ${blPill(i)}<div class="muted">${i.accounts.map(hlink).join(' ')}</div></td><td>${esc(i.city || '')}</td><td class="n">${f ? numf(f) : '—'}</td><td class="n">${perfPill(QC.perf?.[i.id])}</td>${['reels', 'story'].map((k) => { const s = qcSaleOf(i, k); return `<td class="n">${s ? money(s.v, 'TRY') + (s.src !== 'fiyat listesi' ? `<div class="muted">${esc(s.src)}</div>` : '') : '—'}</td>`; }).join('')}${QC.showCost ? (() => { const B = qcInfBudget(i); return `<td class="n">${B.cost ? money(B.cost, 'TRY') + `<div class="muted">${esc(B.src)}${B.extra ? ` · +${money(B.extra, 'TRY')} stopaj` : ''}</div>` : '<span class="muted">—</span>'}</td>`; })() : ''}</tr>`;
  }).join('')}</table>`;
}
// Maliyet kırılımı (inf.cost): temel maliyet (influencer'a net alış), gider pusulası ve istisna stopajları, toplu maliyet, toplu bütçeden kâr
function qcCostBreak() {
  const per = {}; let general = 0;
  for (const l of QC.lines) { const a = (+l.qty || 0) * qcNet(l); if (l.influencer_id) per[l.influencer_id] = (per[l.influencer_id] || 0) + a; else general += a; }
  const R = { base: general, gp: 0, gpN: 0, ist: 0, istN: 0, fat: 0, fatN: 0, eld: 0, eldN: 0, unk: [], noCost: [] };
  for (const [id, a] of Object.entries(per)) {
    const inf = QC.infs.find((x) => x.id === +id); const m = inf?.payment_method; R.base += a;
    if (!a) { R.noCost.push(inf?.name || '?'); continue; }
    const ex = payExtra(m, a);
    if (m === 'gider_pusulasi') { R.gp += ex; R.gpN++; } else if (m === 'istisna') { R.ist += ex; R.istN++; } else if (m === 'fatura' || m === 'tevkifatli') { R.fat += a; R.fatN++; } else if (m === 'elden') { R.eld += a; R.eldN++; } else R.unk.push(inf?.name || '?');
  }
  R.total = R.base + R.gp + R.ist; return R;
}
function qcCostHtml(T, cur) {
  const C = qcCostBreak(); const tb = +QC.target || 0; const rev = tb || T.net; const profit = rev - C.total; const mg = rev ? profit / rev * 100 : null;
  const row = (t, v, note = '', cls = '') => `<tr class="${cls}"><td>${t}${note ? `<div class="muted">${note}</div>` : ''}</td><td class="n">${money(v, cur)}</td></tr>`;
  return `<div class="qccost"><div><h4>Maliyet</h4><table>
    ${row('Temel maliyet', C.base, 'influencerlara ödenecek net alış toplamı')}
    ${C.gpN ? row('Gider pusulası maliyeti', C.gp, `${C.gpN} kişi · %10 stopaj (muhtasarla vergi dairesine)`) : ''}
    ${C.istN ? row('İstisna maliyeti', C.ist, `${C.istN} kişi · %15 stopaj (banka keser, brüt gönderilir)`) : ''}
    ${C.fatN ? row('Faturalı / tevkifatlı', 0, `${C.fatN} kişi · KDV indirilebildiği için ek maliyet yok`) : ''}
    ${C.eldN ? row('Elden', 0, `${C.eldN} kişi · nakit, belgesiz · KDV/stopaj yok`) : ''}
    ${row('<b>Toplu maliyet</b>', C.total, '', 'tot')}</table>
    ${C.unk.length ? `<div class="warn" style="margin-top:6px">Ödeme yöntemi seçilmemiş: ${esc(C.unk.join(', '))} — stopaj maliyeti hesaba katılmadı.</div>` : ''}
    ${C.noCost.length ? `<div class="warn" style="margin-top:6px">Alışı girilmemiş: ${esc(C.noCost.join(', '))}</div>` : ''}</div>
  <div><h4>Kâr</h4><table>
    ${row(tb ? 'Toplu bütçe (KDV hariç)' : 'Satış (KDV hariç)', rev, tb && Math.abs(T.net - tb) > 1 ? `satırların toplamı ${money(T.net, cur)} — teklife yansıtmak için “Satırlara dağıt”` : tb ? 'satırlarla aynı' : 'toplu bütçe yazılmadı; satır fiyatlarının toplamı')}
    <tr><td>Toplu maliyet</td><td class="n">−${money(C.total, cur)}</td></tr>
    <tr class="tot ${profit < 0 ? 'neg' : 'pos'}"><td><b>Tüm maliyetler sonrası kâr</b>${mg != null ? `<div class="muted">marj %${mg.toFixed(1).replace('.', ',')}</div>` : ''}</td><td class="n"><b>${money(profit, cur)}</b></td></tr></table>
    <div class="muted" style="margin-top:6px">Yalnızca ekip görür; teklife, sunuma ve markaya giden bağlantılara girmez.</div></div></div>`;
}
function qcTotHtml(T, cur, b) {
  const target = +QC.target || 0;
  return `<div>Ara toplam<b>${money(T.sub, cur)}</b></div><div>Hizmet bedeli<b>${money(T.fee, cur)}</b></div><div>KDV hariç toplam<b>${money(T.net, cur)}</b></div><div>Genel toplam (KDV dahil)<b>${money(T.total, cur)}</b></div>${target ? `<div>Toplu bütçeye göre<b style="color:${Math.abs(T.net - target) < 0.5 ? '#17633a' : T.net > target ? '#b0162f' : '#17633a'}">${Math.abs(T.net - target) < 0.5 ? 'Eşit' : (T.net > target ? '+' : '') + money(T.net - target, cur)}</b></div>` : ''}`;
}
// Canva kapağındaki marka logosu: yoksa burada yüklenir/bağlantıdan alınır (marka kartına kaydedilir)
function qcLogoHtml(b) {
  if (!QC.canva?.connected) return '';
  if (b.logo_url) return `<div class="row qclogo"><img src="${esc(safeUrl(b.logo_url))}" alt="${esc(b.name)} logosu"><span class="muted">Bu logo Canva sunumunun kapağına konacak.</span>${can('brand.w') ? `<label class="btn s">Değiştir<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onchange="A.qcLogo(this)"></label>` : ''}</div>`;
  return `<div class="warn qclogo">Bu markanın panelde logosu yok; Canva sunumunun kapağında logo boş kalır.${can('brand.w') ? ` <label class="btn s">Logo yükle<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onchange="A.qcLogo(this)"></label> <button type="button" class="btn s" onclick="A.qcLogoUrl()">Bağlantıdan al</button>` : ''}</div>`;
}
const qcSetLogo = async (url) => { await api('/brands/' + QC.brand_id, { method: 'PUT', body: { logo_url: url } }); const b = QC.brands.find((x) => x.id === +QC.brand_id); if (b) b.logo_url = (await api('/brands/' + QC.brand_id)).logo_url || url; toast('Logo marka kartına kaydedildi'); const y = window.scrollY; renderComposer(); window.scrollTo(0, y); };
A.qcLogo = async (input) => { const f = input.files[0]; if (!f || !checkLogoFile(f)) return; await qcSetLogo(await uploadImageFile(f)); };
A.qcLogoUrl = async () => { const v = prompt('Logo görselinin ya da markanın web sitesinin bağlantısını yapıştırın'); if (!v || !v.trim()) return; await qcSetLogo(await fetchImageUrl(v.trim())); };
A.qcF = (k, v, mode) => { QC[k] = v; if (mode === 'r') renderComposer(); else if (mode === 't') A.qcTot(); };
A.qcType = (k, v) => { QC.types[k] = Math.max(0, +v || 0); const s = document.querySelector('.qcsel'); if (s) s.innerHTML = qcSelHtml(); A.qcList(); };
const qcPm = (l) => l.influencer_id ? QC.infs.find((x) => x.id === l.influencer_id)?.payment_method : null;
// Teklif oluşturucuda net alış: “Stopaj dahil” işaretli satırda girilen tutar brüttür
const qcNet = (l) => l.cost_incl_wh ? whSplit(qcPm(l), l.unit_cost, true).net : (+l.unit_cost || 0);
A.qcL = (i, k, v) => { QC.lines[i][k] = v; if (k === 'unit_cost') { const x = $('#qcx' + i); if (x) x.innerHTML = costNoteHtml(qcPm(QC.lines[i]), v, QC.currency, !!QC.lines[i].cost_incl_wh); } A.qcTot(); };
A.qcWh = (i, on) => { QC.lines[i].cost_incl_wh = on ? 1 : 0; const x = $('#qcx' + i); if (x) x.innerHTML = costNoteHtml(qcPm(QC.lines[i]), QC.lines[i].unit_cost, QC.currency, on); A.qcTot(); };
A.qcDel = (i) => { QC.lines.splice(i, 1); renderComposer(); };
A.quoteToProposal = async (id, btn) => {
  btn.disabled = true; btn.textContent = 'Hazırlanıyor…';
  try { const r = await api(`/quotes/${id}/proposal`, { body: {} }); toast(`PDF sunum v${r.version} hazır` + (r.warnings.length ? ' · ' + r.warnings[0] : ''), 6000); location.hash = '#/proposal/' + r.id; }
  finally { if (btn.isConnected) btn.disabled = false; }
};
A.qcOpen = () => { $('#qcomp').style.display = ''; quoteComposer(); };
A.qcClose = () => { QC = null; $('#qcomp').style.display = 'none'; $('#qcomp').innerHTML = ''; };
A.qcBrand = (v) => { QC.brand_id = v; const b = QC.brands.find((x) => x.id === +QC.brand_id); if (b?.currency) QC.currency = b.currency; if (b?.est_budget && !QC.target) QC.target = b.est_budget; renderComposer(); };
A.qcList = () => { const qq = infQ(QC.q); $('#qclist').innerHTML = qcListHtml(QC.infs.filter((i) => infHit(i, qq))); };
A.qcSel = (id, on) => { const bi = on && QC.infs.find((x) => x.id === id && x.blacklisted); if (bi && !confirm(`${bi.name} kara listede (${bi.blacklist_reason || 'sebep yok'}). Yine de eklensin mi?`)) { renderComposer(); return; } on ? QC.selected.add(id) : QC.selected.delete(id); const keep = $('#qcq')?.value; const y = window.scrollY; renderComposer(); const q = $('#qcq'); if (q) { q.value = keep; } window.scrollTo(0, y); };
A.qcBuild = () => {
  const old = new Map(QC.lines.filter((l) => l.influencer_id).map((l) => [l.influencer_id + ':' + l.item_type, l]));
  const general = QC.lines.filter((l) => !l.influencer_id);
  const lines = [];
  for (const id of QC.selected) {
    const inf = QC.infs.find((x) => x.id === id);
    for (const [k, n] of Object.entries(QC.types)) {
      if (!n) continue;
      const prev = old.get(id + ':' + k);
      const c = QC.showCost ? qcCostOf(inf, k) : null; const s = qcSaleOf(inf, k);
      lines.push(prev ? { ...prev, qty: n } : { influencer_id: id, item_type: k, qty: n, unit_price: s?.v || 0, unit_cost: QC.showCost ? (c?.v ?? '') : undefined, cost_src: c?.src === 'fiyat listesi' ? null : c?.src, sale_src: s?.src === 'fiyat listesi' ? null : s?.src });
    }
  }
  if (!lines.length) return toast('En az bir içerik türüne adet gir');
  QC.lines = [...lines, ...general]; renderComposer();
};
A.qcAddLine = () => { QC.lines.push({ influencer_id: null, item_type: 'reklam_hakki', qty: 1, unit_price: 0 }); renderComposer(); };
A.qcTot = () => { const T = qcTotals(); QC.lines.forEach((l, i) => { const c = $('#qclt' + i); if (c) c.textContent = money((+l.qty || 0) * (+l.unit_price || 0), QC.currency); }); $('#qctot').innerHTML = qcTotHtml(T, QC.currency, QC.brands.find((x) => x.id === +QC.brand_id)); const cc = $('#qccost'); if (cc) cc.innerHTML = qcCostHtml(T, QC.currency); };
// Toplu satış bütçesini satırlara dağıt (teklif oluşturucu, teklif sayfası, PDF sunum ortak): satış fiyatı varsa ona, yoksa alışa, o da yoksa adede orantılı;
// 100'e yuvarlanır, kalan fark en büyük satıra yazılır, ara toplam wantSub'a tam eşit olur. rows: [{ qty, unit_price, unit_cost }] → yerinde değişir
function fitRows(rows, wantSub) {
  const w = (l) => (+l.qty || 0) * (+l.unit_price || 0);
  const wc = (l) => (+l.qty || 0) * (+l.unit_cost || 0);
  const basis = rows.some((l) => w(l) > 0) ? w : rows.some((l) => wc(l) > 0) ? wc : (l) => +l.qty || 0;
  const tot = rows.reduce((a, l) => a + basis(l), 0); if (!tot) return false;
  rows.forEach((l) => { if (basis(l) > 0 && +l.qty) l.unit_price = Math.max(0, Math.round(wantSub * basis(l) / tot / l.qty / 100) * 100); });
  const sub = rows.reduce((a, l) => a + w(l), 0); const big = rows.filter((l) => +l.qty && basis(l) > 0).sort((a, c) => w(c) - w(a))[0];
  if (big && Math.abs(wantSub - sub) >= 0.01) big.unit_price = Math.round((+big.unit_price + (wantSub - sub) / big.qty) * 100) / 100;
  return true;
}
const tbDiffHtml = (net, target, cur) => !target ? '' : Math.abs(net - target) < 0.5 ? `<span style="color:#17633a">Satırların KDV hariç toplamı toplu bütçeye eşit</span>` : `Satırların KDV hariç toplamı ${money(net, cur)} · fark <b style="color:${net > target ? '#b0162f' : '#17633a'}">${net > target ? '+' : ''}${money(net - target, cur)}</b>`;
A.qcFit = () => {
  const target = +QC.target; if (!target) return toast('Önce toplu bütçeyi yaz');
  if (!QC.lines.length) return toast('Bütçede satır yok');
  if (!fitRows(QC.lines, (target + (+QC.discount || 0)) / (1 + (+QC.service_fee_pct || 0) / 100))) return toast('Dağıtılacak satır yok');
  renderComposer(); toast('Toplu bütçe satırlara dağıtıldı — gerekirse satır satır düzelt');
};
A.qcSave = async (btn) => {
  { const T = qcTotals(); const tb = +QC.target; if (tb && Math.abs(T.net - tb) > 1 && confirm(`Toplu bütçe ${money(tb, QC.currency)}, satırların toplamı ${money(T.net, QC.currency)}. Satış fiyatları toplu bütçeye göre dağıtılıp öyle kaydedilsin mi? (İptal: satır fiyatlarıyla kaydedilir)`)) A.qcFit(); btn = $('#qcsave') || btn; }
  btn.disabled = true; btn.textContent = 'Kaydediliyor…';
  try {
    const r = await api('/quotes/compose', { body: { brand_id: +QC.brand_id, influencer_ids: [...QC.selected], lines: QC.lines, target_budget: QC.target || null, package_name: QC.package_name, currency: QC.currency, service_fee_pct: QC.service_fee_pct, discount: QC.discount, vat_pct: QC.vat_pct, payment_term: QC.payment_term, ad_usage_months: QC.ad_usage_months, client_notes: QC.client_notes } });
    toast('Teklif oluşturuldu' + (r.warnings.length ? ' · ' + r.warnings[0] : ''));
    if (QC.makeCanva) {
      btn.textContent = 'Canva’da sunum hazırlanıyor…';
      try { const c = await api(`/quotes/${r.id}/canva/autofill`, { body: { tpl: QC.canvaTpl || 'toplu' } }); const ok = c.designs.filter((d) => d.status === 'success'); toast(ok.length ? `${ok.length} Canva sunumu oluşturuldu` : 'Canva sunumu hazırlanıyor'); if (c.warnings?.length) toast('⚠ ' + c.warnings.join(' '), 10000); }
      catch { /* hata mesajı api() tarafından gösterildi; teklif kaydedildi */ }
    }
    if (QC.makePdf) { try { const pr = await api(`/quotes/${r.id}/proposal`, { body: {} }); toast(`PDF sunum v${pr.version} hazır`); } catch { /* teklif kaydedildi */ } }
    QC = null; location.hash = '#/quote/' + r.id;
  } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Teklifi oluştur'; } }
};


// ---------- Raporlar: Instagram video sonuçları, sıralamalar, geçmiş analizi, yapay zekâ yorumu ----------
const RM = ['views', 'likes', 'comments', 'saves', 'shares', 'story_views'];
const repStatus = (r) => r.status === 'gonderildi' ? `<span class="qst onaylandi" title="${r.sent_at ? 'Gönderildi: ' + new Date(r.sent_at).toLocaleString('tr-TR') : ''}">Markaya gönderildi</span>` : '<span class="qst bekliyor">Taslak</span>';
const RM_TR = { views: 'İzlenme', likes: 'Beğeni', comments: 'Yorum', saves: 'Kaydetme', shares: 'Gönderme', story_views: 'Hikâye görüntülenme' };
const pctf = (n) => n == null ? '—' : '%' + numf(n);
const dchip = (n) => n == null ? '<span class="muted">—</span>' : `<span class="dchip ${n >= 15 ? 'up' : n <= -15 ? 'down' : 'flat'}">${n > 0 ? '+' : ''}%${numf(n)}</span>`;
const stBadge = (s) => s ? `<span class="stb ${s.key}">${esc(s.label)}</span>` : '';
const ST_SHORT = { ustunde: 'Üstünde', ortalama: 'Aynı seviyede', altinda: 'Altında', yok: 'Geçmiş yok' };
const stMini = (s) => s ? `<span class="stb ${s.key}" title="${esc(s.label)}${s.delta != null ? ' (' + (s.delta > 0 ? '+' : '') + '%' + numf(s.delta) + ')' : ''}">${ST_SHORT[s.key] || esc(s.label)}</span>` : '';
const SRC_TR = { instagram: 'Instagram', elle: 'elle', gizli: 'gizli', ekran: 'ekran görüntüsü' };
const igParse = (raw) => {
  try { const u = new URL(String(raw).trim()); if (!/(^|\.)instagram\.com$|^instagr\.am$/i.test(u.hostname)) return null;
    const p = u.pathname.split('/').filter(Boolean); const i = p.findIndex((x) => ['reel', 'reels', 'p', 'tv'].includes(x.toLowerCase()));
    return i < 0 ? { code: null, handle: null } : { code: p[i + 1] || null, handle: i > 0 ? p[i - 1].toLowerCase() : null }; } catch { return null; }
};
const infByHandle = (infs, h) => h ? infs.find((i) => i.accounts.some((a) => a.platform === 'instagram' && String(a.handle || '').replace(/^@/, '').toLowerCase() === h)) : null;

async function reports(_id, _sub, qs = {}) {
  const bid = qs.marka || '';
  const [list, brandsL, ov] = await Promise.all([api('/reports' + (bid ? '?brand_id=' + bid : '')), api('/brands'), api('/insights' + (bid ? '?brand_id=' + bid : ''))]);
  const T = ov.totals; const ins = ov.insight; const canW = can('deliv.w');
  shell('reports', `<div class="row"><h1 class="grow" style="margin:0">Raporlar</h1>${canW ? `<a class="btn p" href="#/report-new${bid ? '?marka=' + bid : ''}">Rapor al</a>` : ''}</div>
  <p class="muted" style="max-width:76ch">Markalar için yapılan işlerin sonuçları. Rapor videoları ve kampanya içeriklerine girilen performans birlikte değerlendirilir.</p>
  <div class="row"><label style="display:flex;gap:8px;align-items:center">Marka <select onchange="location.hash='#/reports'+(this.value?'?marka='+this.value:'')"><option value="">Tüm markalar</option>${brandsL.map((b) => `<option value="${b.id}" ${+bid === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label></div>
  ${(() => { const dr = list.filter((r) => r.status !== 'gonderildi'); return dr.length ? `<div class="card drafts" style="margin:14px 0"><div class="row" style="margin-top:0"><h2 class="grow" style="margin:0">Taslak raporlar <span class="pill w">${dr.length}</span></h2><span class="muted">Henüz markaya gönderilmedi; video bağlantılarını ve sonuçları girip “Markaya gönder”.</span></div>
    <div class="planlist">${dr.map((r) => `<a class="planitem" href="#/report/${r.id}">${brandLogo({ name: r.brand, logo_url: r.logo_url }, 40)}<span class="grow"><b>${esc(r.title)}</b><span class="muted">${esc([r.brand, r.campaign].filter(Boolean).join(' · '))}</span><span class="muted">${r.creators} üretici · ${r.posts} satır${r.views ? ' · ' + numf(r.views) + ' izlenme' : ' · veri girilmedi'} · ${new Date(r.created_at).toLocaleDateString('tr-TR')}</span></span>${r.quote_id || r.proposal_group ? '<span class="pill" title="Onaylanan tekliften açıldı">Tekliften</span>' : ''}<span class="qst bekliyor">Taslak</span></a>`).join('')}</div></div>` : ''; })()}
  <div class="kpi" style="margin:14px 0">${[['İş (rapor + kampanya)', numf(T.works)], ['Video', numf(T.posts)], ['Üretici', numf(T.creators)], ['Toplam izlenme', numf(T.views)], ['Video başına izlenme', numf(T.avg_views)], ['Etkileşim oranı', pctf(T.er)]].map(([l, v]) => `<div>${l}<b>${v}</b></div>`).join('')}</div>

  <div class="card aicard" style="margin-bottom:18px"><div class="row" style="margin:0"><h2 class="grow" style="margin:0">Üretici yorumu</h2>${canW && ov.influencers.length ? `<button class="btn p" onclick="A.insightAI(this,'${bid}')">${ins ? 'Yorumu yenile' : 'Geçmişi yapay zekâ ile yorumla'}</button>` : ''}</div>
    ${ins ? insightHtml(ins) : `<p class="muted">${ov.influencers.length ? 'Geçmiş iş birliklerine bakıp her üretici için kısa değerlendirme, öncelik önerisi ve uyarılar hazırlar.' : 'Henüz yorumlanacak veri yok. İlk raporu oluşturduğunda burada üretici değerlendirmesi yapılabilir.'}</p>`}</div>

  <h2>Üreticilerin geçmiş performansı</h2>
  ${ov.influencers.length ? `<div class="scroll"><table><tr><th>Üretici</th><th class="n">İş</th><th class="n">Marka</th><th class="n">Video</th><th class="n">Ort. izlenme</th><th class="n">Ort. beğeni</th><th class="n">Ort. yorum</th><th class="n">Ort. kaydetme</th><th class="n">Ort. gönderme</th><th class="n">Etkileşim</th><th class="n" title="Son 3 videonun ortalama izlenmesi, öncekilere göre">Eğilim</th><th>En iyi video</th></tr>
  ${ov.influencers.map((x) => `<tr><td><a href="#/influencer/${x.influencer_id}">${esc(x.name)}</a></td><td class="n">${x.works}</td><td class="n">${x.brands}</td><td class="n">${x.posts}</td><td class="n">${numf(x.avg_views)}</td><td class="n">${numf(x.avg_likes)}</td><td class="n">${numf(x.avg_comments)}</td><td class="n">${numf(x.avg_saves)}</td><td class="n">${numf(x.avg_shares)}</td><td class="n">${pctf(x.er)}</td><td class="n">${dchip(x.trend)}</td><td>${x.best?.url ? `<a href="${esc(safeUrl(x.best.url))}" target="_blank" rel="noopener">${numf(x.best.views)} izlenme</a>` : '—'}</td></tr>`).join('')}</table></div>` : '<p class="muted">Veri yok.</p>'}

  ${!bid && ov.brands.length ? `<h2>Marka sonuçları</h2><div class="scroll"><table><tr><th>Marka</th><th class="n">İş</th><th class="n">Video</th><th class="n">Üretici</th><th class="n">Toplam izlenme</th><th class="n">Video başına</th><th class="n">Etkileşim</th></tr>
  ${ov.brands.map((b) => `<tr><td><a class="brandcell" href="#/reports?marka=${b.brand_id}">${brandLogo({ name: b.name, logo_url: b.logo_url }, 28)}<span>${esc(b.name)}</span></a></td><td class="n">${b.works}</td><td class="n">${b.posts}</td><td class="n">${b.creators}</td><td class="n">${numf(b.views)}</td><td class="n">${numf(b.avg_views)}</td><td class="n">${pctf(b.er)}</td></tr>`).join('')}</table></div>` : ''}

  <h2>Raporlar</h2>
  ${canW ? bsBar('reports', 'rapor') : ''}
  ${list.length ? `<table><tr>${canW ? `<th>${bsAllBox('reports', list.map((r) => r.id))}</th>` : ''}<th>Rapor</th><th>Marka / çalışma</th><th>Durum</th><th>Dönem</th><th class="n">Video</th><th class="n">Üretici</th><th class="n">İzlenme</th><th>Son veri</th></tr>${list.map((r) => `<tr>${canW ? `<td>${bsBox('reports', r.id, r.title)}</td>` : ''}<td><a href="#/report/${r.id}">${esc(r.title)}</a>${r.quote_id || r.proposal_group ? ' <span class="pill" title="Onaylanan tekliften açıldı; video bağlantılarını ve sonuçları gir">Tekliften</span>' : ''}</td><td>${esc(r.brand)}${r.campaign ? `<div class="muted">${esc(r.campaign)}</div>` : ''}</td><td>${repStatus(r)}</td><td>${esc([r.period_start, r.period_end].filter(Boolean).join(' → ') || r.created_at.slice(0, 10))}</td><td class="n">${r.posts}</td><td class="n">${r.creators}</td><td class="n">${numf(r.views)}</td><td class="muted">${r.fetched_at ? new Date(r.fetched_at).toLocaleDateString('tr-TR') : '—'}</td></tr>`).join('')}</table>` : `<div class="card"><p style="margin:0">Henüz rapor yok.${canW ? ` <a href="#/report-new${bid ? '?marka=' + bid : ''}">Rapor al</a>: marka ve çalışmayı seç, video bağlantılarını yapıştır.` : ''}</p></div>`}`);
  ioAppend('reports', { label: `Rapor videoları ve sonuçlar${bid ? ' (seçili marka)' : ''}`, query: bid ? 'brand_id=' + bid : '', upload: canW, note: 'Her satır bir video: Marka, Rapor, Kampanya, Video bağlantısı (ya da kullanıcı adı) ve istersen İzlenme, Beğeni, Yorum, Kaydetme, Gönderme. Aynı marka + rapor adı tek taslak rapor olur.' });
}
function insightHtml(ins) {
  const TAG = { 'öne çıkan': 'ustunde', 'yükselişte': 'ustunde', 'istikrarlı': 'ortalama', 'düşüşte': 'altinda', 'zayıf': 'altinda', 'veri yetersiz': 'yok' };
  return `<p style="max-width:80ch">${esc(ins.genel)}</p>
  ${ins.influencerlar?.length ? `<table><tr><th>Üretici</th><th>Durum</th><th>Yorum</th></tr>${ins.influencerlar.map((x) => `<tr><td>${esc(x.ad)}</td><td><span class="stb ${TAG[x.etiket] || 'yok'}">${esc(x.etiket)}</span></td><td>${esc(x.yorum)}</td></tr>`).join('')}</table>` : ''}
  <div class="cards" style="margin-top:12px">${ins.firsatlar?.length ? `<div><h3>Fırsatlar</h3><ul>${ins.firsatlar.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}${ins.uyarilar?.length ? `<div><h3>Dikkat</h3><ul>${ins.uyarilar.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</div>
  <p class="muted">${engineLabel(ins.engine, ins.model, 'Yapay zekâ')} · ${new Date(ins.at).toLocaleString('tr-TR')} · Yorum yalnızca panele girilen sonuçlara dayanır.</p>`;
}
A.insightAI = async (btn, bid) => {
  btn.disabled = true; const t = btn.textContent; btn.textContent = 'Yorumlanıyor…';
  try { await api('/insights/ai', { body: { brand_id: bid ? +bid : null } }); route(); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = t; } }
};

// ---- Yeni rapor ----
let RN = null;
async function reportNew(_id, _sub, qs = {}) {
  const [brandsL, infs, camps] = await Promise.all([api('/brands'), api('/influencers'), api('/campaigns')]);
  RN = { brandsL, infs, camps, brand_id: qs.marka || '', campaign_id: '', title: '', period_start: '', period_end: '', rows: [{ url: '', influencer_id: '', handle: '' }] };
  shell('reports', `<div class="row"><h1 class="grow" style="margin:0">Rapor al</h1><a class="btn" href="#/reports">Raporlara dön</a></div><div id="rnf"></div>`);
  renderRN();
}
function renderRN() {
  const el = $('#rnf'); if (!el || !RN) return;
  const camps = RN.camps.filter((c) => +c.brand_id === +RN.brand_id);
  el.innerHTML = `<div class="card">
  <div class="form">
    <label>Marka*<select onchange="A.rnF('brand_id',this.value,true)"><option value="">Marka seç…</option>${RN.brandsL.map((b) => `<option value="${b.id}" ${+RN.brand_id === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
    <label>Çalışma / kampanya<select onchange="A.rnF('campaign_id',this.value,true)" ${RN.brand_id ? '' : 'disabled'}><option value="">—</option>${camps.map((c) => `<option value="${c.id}" ${+RN.campaign_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <label>Rapor adı<input value="${esc(RN.title)}" placeholder="ör. Kasım lansmanı sonuçları" oninput="A.rnF('title',this.value)"></label>
    <label>Dönem başlangıcı<input type="date" value="${esc(RN.period_start)}" onchange="A.rnF('period_start',this.value)"></label>
    <label>Dönem bitişi<input type="date" value="${esc(RN.period_end)}" onchange="A.rnF('period_end',this.value)"></label>
  </div></div>
  <div class="card" style="margin-top:14px">
  <div class="row" style="margin-top:0"><h2 class="grow" style="margin:0">Video bağlantıları</h2>${RN.campaign_id ? '<button class="btn s" onclick="A.rnFromCampaign()">Kampanyadaki yayın linklerini ekle</button>' : ''}</div>
  <p class="muted" style="max-width:80ch">Videoların Instagram bağlantısını yapıştırman yeter (her satıra bir bağlantı). Videoyu paylaşan hesabı panel bulur: bağlantıda kullanıcı adı varsa oradan, yoksa kaydederken markanın ve çalışmanın influencerlarının son paylaşımları arasında arar.</p>
  <textarea id="rnBulk" rows="3" placeholder="Bağlantıları buraya yapıştır…&#10;https://www.instagram.com/reel/…&#10;https://www.instagram.com/reel/…" aria-label="Video bağlantılarını toplu yapıştır" style="width:100%;margin-bottom:8px"></textarea>
  <div class="row" style="margin:0 0 10px"><button class="btn s" onclick="A.rnBulk()">Bağlantıları listeye ekle</button></div>
  <table class="rnt"><colgroup><col style="width:34px"><col><col style="width:240px"><col style="width:64px"></colgroup><tr><th>#</th><th>Video bağlantısı</th><th>Hesap</th><th></th></tr>
  ${RN.rows.map((r, i) => { const pr = r.url ? igParse(r.url) : undefined; const bad = r.url && (!pr || !pr.code);
    const inf = r.influencer_id ? RN.infs.find((x) => x.id === +r.influencer_id) : null; const h = String(r.handle || '').replace(/^@/, '');
    const who = !r.url || bad ? '' : h ? `${inf ? esc(inf.name) + ' ' : ''}${hlink({ platform: 'instagram', handle: h })}` : inf ? esc(inf.name) : '<span class="muted">Kaydedince bulunur</span>';
    return `<tr><td class="muted">${i + 1}</td><td><input type="url" value="${esc(r.url)}" placeholder="https://www.instagram.com/reel/…" oninput="A.rnUrl(${i},this.value)" onpaste="A.rnPaste(event,${i})" aria-label="${i + 1}. video bağlantısı" ${bad ? 'aria-invalid="true" style="border-color:#e0a1ac"' : ''}>${bad ? `<div class="muted" style="color:#b0162f">${pr ? 'Bağlantıda video kodu yok: profil değil, videonun bağlantısını yapıştır' : 'Instagram video bağlantısı değil'}</div>` : ''}</td>
    <td class="rnwho">${who}</td>
    <td>${RN.rows.length > 1 ? `<button class="btn s" onclick="A.rnDel(${i})" title="Satırı sil">Sil</button>` : ''}</td></tr>`; }).join('')}
  </table>
  <div class="row"><button class="btn" onclick="A.rnAdd()">+ Video linki ekle</button><span class="grow"></span><span class="muted">${RN.rows.filter((r) => r.url).length} video</span></div>
  </div>
  <div class="row" style="margin-top:14px"><span class="grow muted" style="max-width:70ch">Taslak olarak kaydedip sonra listeye dönebilirsin. “Güncel verileri çek” izlenme, beğeni ve yorumu Instagram’dan anlık alır. Kaydetme ve gönderme sayıları Instagram’da yalnızca hesap sahibine görünür; üreticinin istatistik ekran görüntüsünden ya da elle girilir.</span><button class="btn" onclick="A.rnSave(this,false)" ${RN.brand_id ? '' : 'disabled'}>Taslak olarak kaydet</button><button class="btn p" id="rnsave" onclick="A.rnSave(this,true)" ${RN.brand_id ? '' : 'disabled'}>Kaydet ve güncel verileri çek</button></div>`;
}
A.rnF = (k, v, re) => { RN[k] = v; if (k === 'brand_id') RN.campaign_id = ''; if (re) renderRN(); };
A.rnRow = (i, k, v) => { RN.rows[i][k] = v; };
A.rnAdd = () => { RN.rows.push({ url: '', influencer_id: '', handle: '' }); renderRN(); const ins = document.querySelectorAll('.rnt input[type=url]'); ins[ins.length - 1]?.focus(); };
A.rnDel = (i) => { RN.rows.splice(i, 1); renderRN(); };
const rnFill = (row) => { const p = igParse(row.url); if (p?.handle && !row.handle) row.handle = '@' + p.handle; if (!row.influencer_id) { const f = infByHandle(RN.infs, p?.handle); if (f) row.influencer_id = f.id; } };
A.rnUrl = (i, v) => { const row = RN.rows[i]; const before = row.influencer_id + row.handle; if (row.url !== v.trim() && !row.fromCampaign) { row.influencer_id = ''; row.handle = ''; } row.url = v.trim(); rnFill(row); clearTimeout(window._rnT); window._rnT = setTimeout(() => { if (row.influencer_id + row.handle !== before || !igParse(row.url)?.code) { const pos = document.activeElement; renderRN(); const el = document.querySelectorAll('.rnt input[type=url]')[i]; if (el && pos?.type === 'url') { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } } }, 450); };
A.rnPaste = (e, i) => {
  const t = (e.clipboardData || window.clipboardData)?.getData('text') || ''; const urls = t.match(/https?:\/\/\S+/g) || [];
  if (urls.length < 2) return; e.preventDefault();
  const rows = urls.map((u) => ({ url: u.replace(/[),.;]+$/, ''), influencer_id: '', handle: '' })); rows.forEach(rnFill);
  RN.rows.splice(i, RN.rows[i].url ? 0 : 1, ...rows); renderRN(); toast(`${rows.length} bağlantı eklendi`);
};
A.rnFromCampaign = async () => {
  const c = await api('/campaigns/' + RN.campaign_id); const have = new Set(RN.rows.map((r) => r.url));
  const add = c.deliverables.filter((d) => d.link && igParse(d.link)?.code && !have.has(d.link)).map((d) => { const r = { url: d.link, influencer_id: d.influencer_id || '', handle: '', fromCampaign: true }; rnFill(r); return r; });
  if (!add.length) return toast('Kampanyada eklenmemiş Instagram yayın linki yok');
  RN.rows = [...RN.rows.filter((r) => r.url), ...add]; renderRN(); toast(`${add.length} yayın linki eklendi`);
};
A.rnBulk = () => {
  const t = $('#rnBulk')?.value || ''; const urls = (t.match(/https?:\/\/\S+/g) || []).map((u) => u.replace(/[),.;]+$/, ''));
  if (!urls.length) return toast('Yapıştırılan metinde bağlantı yok');
  const have = new Set(RN.rows.map((r) => r.url)); const rows = urls.filter((u) => !have.has(u)).map((u) => ({ url: u, influencer_id: '', handle: '' })); rows.forEach(rnFill);
  RN.rows = [...RN.rows.filter((r) => r.url), ...rows]; if (!RN.rows.length) RN.rows = [{ url: '', influencer_id: '', handle: '' }];
  renderRN(); toast(`${rows.length} bağlantı eklendi${urls.length > rows.length ? ` · ${urls.length - rows.length} zaten listede` : ''}`);
};
A.rnSave = async (btn, fetch) => {
  const bad = RN.rows.findIndex((r) => { const pr = r.url ? igParse(r.url) : undefined; return pr && !pr.code; });
  if (bad >= 0) return toast(`${bad + 1}. satır: profil bağlantısı değil, videonun bağlantısını yapıştır`);
  const posts = RN.rows.filter((r) => r.url).map((r) => ({ url: r.url, influencer_id: r.influencer_id ? +r.influencer_id : null, handle: r.handle }));
  if (!posts.length) return toast('En az bir video bağlantısı ekle');
  const label = btn.textContent; btn.disabled = true; btn.textContent = fetch ? 'Kaydediliyor, veriler çekiliyor…' : 'Kaydediliyor…';
  try {
    const r = await api('/reports', { body: { brand_id: +RN.brand_id, campaign_id: RN.campaign_id ? +RN.campaign_id : null, title: RN.title, period_start: RN.period_start || null, period_end: RN.period_end || null, posts, fetch } });
    const f = r.fetch;
    toast(!fetch ? `Taslak rapor kaydedildi${f?.resolved ? ` · ${f.resolved} videonun hesabı bulundu` : ''}${f?.unresolved ? ` · ${f.unresolved} videonun hesabı bulunamadı` : ''}` : !f?.configured ? 'Taslak kaydedildi. Instagram bağlantısı yok: değerleri Videolar sekmesinde gir.' : `Taslak kaydedildi · ${f.updated} videonun verisi çekildi${f.resolved ? ` · ${f.resolved} videonun hesabı bulundu` : ''}${f.errors.length ? ` · ${f.errors.length} sorun` : ''}`);
    RN = null; location.hash = `#/report/${r.id}/${f?.configured && f.updated && !f.errors.length ? 'siralama' : 'videolar'}`;
  } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = label; } }
};

// ---- Rapor sayfası ----
let RV = null;
async function report(id, sub) {
  const tab = sub || 'siralama';
  const [v, integ, infs] = await Promise.all([api('/reports/' + id), api('/integrations'), tab === 'videolar' ? api('/influencers') : null]);
  RV = v; RV._infs = infs || []; const canW = can('deliv.w');
  const Tb = (k, l) => `<a href="#/report/${id}/${k}" class="${tab === k ? 'on' : ''}">${l}</a>`;
  const g = v.gaps; const warn = [];
  if (!v.ig.configured) warn.push(`Instagram verisi otomatik çekilemiyor: ${esc(v.ig.label)}. ${esc(v.ig.help || '')}`);
  if (g.fetch_errors) warn.push(`${g.fetch_errors} videoda veri alma sorunu var; ayrıntı Videolar sekmesinde.`);
  if (g.no_saves_shares) warn.push(`${g.no_saves_shares} videoda kaydetme ya da gönderme girilmemiş. Instagram bunları herkese açık vermez; üreticiden istatistik ekran görüntüsünü isteyip Videolar sekmesinde “Görselden oku” ile ekleyebilirsin.`);
  if (g.unmatched) warn.push(`${g.unmatched} video bir üreticiyle eşleşmedi; geçmiş karşılaştırmasına katılmaz.`);
  let body = '';
  if (tab === 'siralama') body = rankingsHtml(v);
  else if (tab === 'toplu') body = totalsHtml(v);
  else if (tab === 'karsilastirma') body = compareHtml(v);
  else if (tab === 'yorum') body = aiHtml(v, integ.ai, canW);
  else body = postsHtml(v, canW);
  shell('reports', `<div class="row"><div class="brandhead">${brandLogo(v.brand, 56)}</div><div class="grow"><h1 style="margin:0">${esc(v.title)}</h1><div class="muted"><a href="#/brand/${v.brand.id}">${esc(v.brand.name)}</a>${v.campaign ? ` · <a href="#/campaign/${v.campaign.id}">${esc(v.campaign.name)}</a>` : ''}${v.period_start ? ' · ' + esc(v.period_start) + (v.period_end ? ' → ' + esc(v.period_end) : '') : ''} · ${v.totals.posts} video · ${v.people.length} üretici</div>
    <div class="row" style="margin:8px 0 0;gap:8px">${repStatus(v)}<span class="muted">${v.fetched_at ? 'Son veri: ' + new Date(v.fetched_at).toLocaleString('tr-TR') : 'Veri henüz çekilmedi'}</span></div></div>
    ${canW ? `<button class="btn" onclick="A.rFetch(this)" ${v.ig.configured ? '' : `title="${esc(v.ig.label)}"`}>↻ Güncel verileri çek</button>` : ''}<a class="btn" target="_blank" rel="noopener" href="/api/reports/${id}/export">Önizle</a>${canW ? `<button class="btn p" onclick="A.rSend()">Markaya gönder</button>` : `<a class="btn p" href="/api/reports/${id}/pdf">PDF indir</a>`}</div>
  ${warn.length ? `<div class="warn" style="margin-top:12px">${warn.map((w) => `<div>${w}</div>`).join('')}</div>` : ''}
  <div class="tabs">${Tb('siralama', 'Sıralamalar')}${Tb('toplu', 'Toplu sonuçlar')}${Tb('karsilastirma', 'Geçmişle karşılaştırma')}${Tb('yorum', 'Yapay zekâ yorumu')}${Tb('videolar', 'Videolar ve veriler')}</div>${body}`);
  ioAppend('reports', { label: 'Bu raporun videoları ve sonuçları', query: 'report_id=' + id, upload: false });
}
function rankingsHtml(v) {
  return `<div class="rkgrid">${RM.map((k) => { const rows = v.rankings[k]; const max = rows.find((x) => x.value != null)?.value || 1; const has = rows.some((x) => x.value != null);
    return `<section class="card rk"><h3>${RM_TR[k]} <span class="muted" style="font-weight:400">· toplam ${numf(v.totals[k])}</span></h3>
    ${has ? `<ol>${rows.map((x) => `<li class="${x.value == null ? 'nodata' : x.rank === 1 ? 'top' : ''}"><span class="rkn">${x.rank ?? '–'}</span><span class="rkname" title="${esc(x.name)}">${x.influencer_id ? `<a href="#/influencer/${x.influencer_id}">${esc(x.name)}</a>` : esc(x.name)}${x.posts > 1 ? ` <span class="muted">(${x.posts} video)</span>` : ''}</span><span class="rkbar"><i style="width:${x.value == null ? 0 : Math.max(2, x.value / max * 100)}%"></i></span><span class="rkv">${x.value == null ? 'veri yok' : numf(x.value)}</span></li>`).join('')}</ol>`
      : `<p class="muted">${k === 'saves' || k === 'shares' ? 'Henüz girilmedi. Instagram bu veriyi herkese açık vermez; Videolar sekmesinden ekran görüntüsüyle ya da elle ekle.' : 'Veri yok.'}</p>`}</section>`; }).join('')}</div>`;
}
function totalsHtml(v) {
  const T = v.totals;
  return `<div class="kpi">${[['Video', numf(T.posts)], ['Üretici', numf(v.people.length)], ['Toplam izlenme', numf(T.views)], ['Toplam beğeni', numf(T.likes)], ['Toplam yorum', numf(T.comments)], ['Toplam kaydetme', numf(T.saves)], ['Toplam gönderme', numf(T.shares)], ['Toplam etkileşim', numf(T.engagement)], ['Video başına izlenme', numf(T.avg_views)], ['Etkileşim oranı', pctf(T.er)], ['Tam etkileşim oranı', pctf(T.er_full)]].map(([l, x]) => `<div>${l}<b>${x}</b></div>`).join('')}</div>
  <h2>Üretici bazında</h2><div class="scroll"><table><tr><th>Üretici</th><th class="n">Video</th>${RM.map((k) => `<th class="n">${RM_TR[k]}</th>`).join('')}<th class="n">Video başına izlenme</th><th class="n">Etkileşim</th></tr>
  ${[...v.people].sort((a, b) => (b.views ?? -1) - (a.views ?? -1)).map((x) => `<tr><td>${esc(x.name)}</td><td class="n">${x.posts}</td>${RM.map((k) => `<td class="n">${numf(x[k])}</td>`).join('')}<td class="n">${numf(x.avg_views)}</td><td class="n">${pctf(x.er)}</td></tr>`).join('')}
  <tr class="sum"><td>Toplam</td><td class="n">${T.posts}</td>${RM.map((k) => `<td class="n">${numf(T[k])}</td>`).join('')}<td class="n">${numf(T.avg_views)}</td><td class="n">${pctf(T.er)}</td></tr></table></div>
  <h2>Video bazında</h2><div class="scroll"><table><tr><th>Üretici</th><th>Video</th><th>Yayın</th>${RM.map((k) => `<th class="n">${RM_TR[k]}</th>`).join('')}<th class="n">Etkileşim</th></tr>
  ${v.posts.map((p) => `<tr><td>${esc(p.influencer || '')}${p.handle ? ' ' + hlink({ platform: 'instagram', handle: p.handle }) : p.influencer ? '' : '—'}</td><td><a href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener">${esc(p.shortcode || (p.url && !p.shortcode ? 'profil · elle girildi' : 'bağlantı'))}</a></td><td>${esc(p.posted_at || '—')}</td>${RM.map((k) => `<td class="n">${numf(p[k])}</td>`).join('')}<td class="n">${pctf(p.er)}</td></tr>`).join('')}</table></div>
  ${v.notes_method.map((n) => `<p class="muted">${esc(n)}</p>`).join('')}`;
}
function compareHtml(v) {
  const b = v.brand_comparison;
  return `<div class="card"><div class="row" style="margin-top:0"><h2 class="grow" style="margin:0">${esc(v.brand.name)}: önceki işlere göre</h2>${stBadge(b.status)}</div>
  ${b.past_posts ? `<div class="kpi" style="margin-top:12px"><div>Önceki iş / video<b>${b.past_works} / ${b.past_posts}</b></div><div>Video başına izlenme<b>${numf(b.current_avg_views)}</b>önceki ort. ${numf(b.avg_views)} ${dchip(b.delta_views)}</div><div>Etkileşim oranı<b>${pctf(b.current_er)}</b>önceki ort. ${pctf(b.avg_er ?? b.er)} ${dchip(b.delta_er)}</div></div>`
    : '<p class="muted">Bu markayla daha önce sonuç verisi girilmiş bir iş yok; bu rapor ilk referans olacak.</p>'}</div>
  <h2>Üreticiler: geçmiş iş birliklerine göre</h2>
  ${v.comparison.length ? `<div class="scroll"><table><tr><th rowspan="2">Üretici</th><th colspan="2" class="c">Bu rapor</th><th colspan="4" class="c">Tüm geçmiş işleri</th><th colspan="3" class="c">Bu markayla önceki işler</th></tr>
  <tr><th class="n">Ort. izlenme</th><th class="n">Etkileşim</th><th class="n" title="Video / marka sayısı">Video · marka</th><th class="n">Ort. izlenme</th><th class="n">İzlenme · etkileşim farkı</th><th>Durum</th><th class="n">Video</th><th class="n">İzlenme farkı</th><th>Durum</th></tr>
  ${v.comparison.map((c) => `<tr><td><a href="#/influencer/${c.influencer_id}">${esc(c.name)}</a></td><td class="n">${numf(c.current.avg_views)}</td><td class="n">${pctf(c.current.er)}</td><td class="n">${c.history.posts} · ${c.history.brands}</td><td class="n">${numf(c.history.avg_views)}</td><td class="n" style="white-space:nowrap">${dchip(c.history.delta_views)} ${dchip(c.history.delta_er)}</td><td>${stMini(c.status)}</td><td class="n">${c.same_brand.posts}</td><td class="n">${dchip(c.same_brand.delta_views)}</td><td>${stMini(c.same_brand.status)}</td></tr>`).join('')}</table></div>` : '<p class="muted">Üreticiyle eşleşen video yok.</p>'}
  <p class="muted">Durum, video başına izlenme ve etkileşim oranının geçmiş ortalamasına göre farkıdır (iki farkın ortalaması; ±%15 aynı seviyede sayılır). “Tüm işlerine göre” üreticinin bütün markalardaki işlerini, “Bu markaya göre” yalnızca bu markayla önceki işlerini kapsar. Geçmiş: önceki raporlar ve kampanya içeriklerine girilen performans.</p>`;
}
function aiHtml(v, ai, canW) {
  const a = v.ai; const REC = { 'tekrar çalışılmalı': 'ustunde', 'koşullu devam': 'ortalama', 'öncelik verilmemeli': 'altinda', 'veri yetersiz': 'yok' };
  const btn = canW ? `<button class="btn p" onclick="A.rAI(this)" ${ai?.configured ? '' : 'disabled title="Sunucuda ANTHROPIC_API_KEY ya da OPENAI_API_KEY tanımlı değil"'}>${a ? 'Yorumu yenile' : `${ai?.label || 'Yapay zekâ'} ile yorumla`}</button>` : '';
  if (!a) return `<div class="card aicard"><p style="margin-top:0">${ai?.label || 'Yapay zekâ'}, bu rapordaki sonuçları ve üreticilerin geçmiş iş birliklerini birlikte okuyup genel değerlendirme, öne çıkanlar ve bir sonraki iş birliği için öneri yazar. Fiyat ve maliyet bilgisi gönderilmez.</p>${btn}${ai?.configured ? '' : '<p class="muted">Sunucuda ANTHROPIC_API_KEY (Claude) ya da OPENAI_API_KEY tanımlı olmalı.</p>'}</div>`;
  return `<div class="card aicard"><div class="row" style="margin-top:0"><h2 class="grow" style="margin:0">Genel değerlendirme</h2>${btn}</div><p style="max-width:80ch">${esc(a.ozet)}</p>
  ${a.one_cikanlar?.length ? `<h3>Öne çıkanlar</h3><ul>${a.one_cikanlar.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
  ${a.influencerlar?.length ? `<h3>Üreticiler</h3><table><tr><th>Üretici</th><th>Öneri</th><th>Değerlendirme</th></tr>${a.influencerlar.map((x) => `<tr><td>${esc(x.ad)}</td><td><span class="stb ${REC[x.oneri] || 'yok'}">${esc(x.oneri)}</span></td><td>${esc(x.degerlendirme)}</td></tr>`).join('')}</table>` : ''}
  <div class="cards" style="margin-top:12px">${a.riskler?.length ? `<div><h3>Dikkat edilecekler</h3><ul>${a.riskler.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}${a.sonraki_adimlar?.length ? `<div><h3>Sonraki adımlar</h3><ul>${a.sonraki_adimlar.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</div>
  <p class="muted">${engineLabel(v.ai_engine, v.ai_model, 'Yapay zekâ')} · ${new Date(v.ai_at).toLocaleString('tr-TR')} · İç kullanım içindir; müşteri raporuna eklenmez.</p></div>`;
}
// Üretici hücresi: hesap bağlantıdan / tekliften gelir, elle seçilmez. Bulunamayan videoda yalnızca @kullanıcı adı kutusu açılır.
function rpWho(p, canW) {
  const h = p.handle ? String(p.handle).replace(/^@/, '') : '';
  const hid = `<input type="hidden" name="influencer_id" value="${p.influencer_id || ''}">`;
  if (h) return `${hid}<input type="hidden" name="handle" value="@${esc(h)}"><div class="rpwho">${p.influencer_id ? `<a href="#/influencer/${p.influencer_id}">${esc(p.influencer || h)}</a>` : ''}<div>${hlink({ platform: 'instagram', handle: h })}</div></div>`;
  if (p.influencer_id) return `${hid}<input type="hidden" name="handle" value=""><div class="rpwho"><a href="#/influencer/${p.influencer_id}">${esc(p.influencer || '')}</a></div>`;
  const lost = p.shortcode && !p.fresh; return `${hid}<div class="muted" style="font-size:12px">${lost ? 'Hesap bulunamadı' : 'Hesap videodan bulunur'}</div>${lost ? `<input name="handle" value="" placeholder="@hesap" style="margin-top:4px" ${canW ? '' : 'disabled'} aria-label="Videoyu paylaşan hesap">` : '<input type="hidden" name="handle" value="">'}`;
}
function rpRow(p, i, canW) {
  const dis = canW ? '' : 'disabled'; const manual = !p.shortcode && p.platform !== 'diger';
  const src = (k) => p.sources?.[k] ? `<span class="src ${p.sources[k]}">${SRC_TR[p.sources[k]] || esc(p.sources[k])}</span>` : '';
  return `<tr data-id="${p.id || ''}"${p.fresh ? ' data-new="1"' : ''}><td class="muted">${i + 1}</td><td>${rpWho(p, canW)}</td>
    <td><input name="url" type="url" value="${manual ? '' : esc(p.url || '')}" placeholder="Video bağlantısını yapıştır" ${dis} oninput="A.rUrlChk(this)" data-manual="${manual || p.fresh ? 1 : 0}" aria-label="${i + 1}. video bağlantısı"${manual && canW ? ' class="needlink"' : ''}><div class="muted rphint">${manual ? 'Video bağlantısı bekleniyor' : ''}${p.posted_at ? 'Yayın ' + esc(p.posted_at) : ''}${p.fetched_at ? ` · çekildi ${new Date(p.fetched_at).toLocaleString('tr-TR')}` : ''}</div>${p.fetch_error ? `<div class="muted" style="color:#b0162f">${esc(p.fetch_error)}</div>` : ''}</td>
    ${RM.map((k) => `<td class="n"><input name="${k}" type="number" min="0" step="1" value="${p[k] ?? ''}" style="width:96px" ${dis} aria-label="${RM_TR[k]}">${src(k)}</td>`).join('')}
    <td>${canW ? `<div class="rbtns">${p.id ? `<label class="btn s" title="Üreticinin gönderdiği istatistik ekran görüntüsünden kaydetme, gönderme ve diğer değerleri oku">Görselden oku<input type="file" accept="image/png,image/jpeg,image/webp" hidden onchange="A.rShot(${p.id},this)"></label>` : ''}${p.influencer_id || p.handle ? `<button class="btn s" onclick="A.rAddFor(this)" title="Bu üreticinin bir videosunu daha ekle">+ Video</button>` : ''}<button class="btn s" onclick="A.rDelRow(this)">Sil</button></div>` : ''}</td></tr>`;
}
function postsHtml(v, canW) {
  const waiting = v.posts.filter((p) => !p.shortcode && p.platform !== 'diger').length;
  return `<p class="muted" style="max-width:84ch">Üreticinin yanındaki kutuya videonun Instagram bağlantısını yapıştır, Kaydet’e bas: hesap bağlantıdan bulunur, izlenme, beğeni ve yorum Instagram’dan çekilir (rozet: Instagram). Kaydetme ve gönderme yalnızca hesap sahibinin istatistiklerinde görünür: üreticiden istatistik ekran görüntüsünü iste, “Görselden oku” ile doldur, kontrol edip kaydet. Elle değiştirdiğin değerlerin rozeti “elle” olur.</p>
  ${waiting && canW ? `<div class="warn" style="margin:8px 0">${waiting} üreticinin video bağlantısı bekleniyor.</div>` : ''}
  <div class="scroll"><table class="rpt"><tr><th>#</th><th>Üretici</th><th>Video bağlantısı</th>${RM.map((k) => `<th class="n">${RM_TR[k]}</th>`).join('')}<th></th></tr>
  ${v.posts.map((p, i) => rpRow(p, i, canW)).join('')}</table></div>
  ${canW ? `<div class="row"><button class="btn" onclick="A.rAddRow()">+ Video linki ekle</button><span class="grow"></span><button class="btn p" onclick="A.rSave(this)">Kaydet</button></div>` : ''}`;
}
const rpRenum = () => document.querySelectorAll('.rpt tr[data-id]').forEach((tr, i) => { tr.firstElementChild.textContent = i + 1; });
A.rAddRow = () => {
  const tb = $('.rpt tbody') || $('.rpt'); const n = document.querySelectorAll('.rpt tr[data-id]').length;
  const t = document.createElement('tbody'); t.innerHTML = rpRow({ shortcode: 'yeni', fresh: true, platform: 'instagram' }, n, true);
  const tr = t.firstElementChild; tr.querySelector('[name=url]').value = ''; tb.appendChild(tr); tr.querySelector('[name=url]').focus();
};
A.rAddFor = (btn) => {
  const src = btn.closest('tr'); const g = (n) => src.querySelector(`[name="${n}"]`)?.value || '';
  const infs = RV._infs || []; const iid = g('influencer_id'); const inf = infs.find((x) => x.id === +iid);
  const t = document.createElement('tbody'); t.innerHTML = rpRow({ shortcode: 'yeni', fresh: true, platform: 'instagram', influencer_id: iid ? +iid : null, influencer: inf?.name || src.querySelector('.rpwho a')?.textContent, handle: g('handle') }, 0, true);
  const tr = t.firstElementChild; tr.querySelector('[name=url]').value = ''; src.after(tr); rpRenum(); tr.querySelector('[name=url]').focus();
};
A.rUrlChk = (el) => { const v = el.value.trim(); const pr = v ? igParse(v) : undefined; const bad = pr && !pr.code; const manual = el.dataset.manual === '1';
  el.classList.toggle('needlink', manual && !v); el.setAttribute('aria-invalid', bad ? 'true' : 'false'); el.style.borderColor = bad ? '#e0a1ac' : '';
  const hint = el.parentElement.querySelector('.rphint'); if (!hint) return; if (!hint.dataset.o) hint.dataset.o = hint.textContent;
  hint.style.color = bad ? '#b0162f' : ''; hint.textContent = bad ? 'Profil değil, videonun bağlantısını yapıştır' : v ? (manual ? 'Kaydet’e basınca video bağlanır ve veriler çekilir' : '') : hint.dataset.o; };
A.rDelRow = (b) => { const tr = b.closest('tr'); if (document.querySelectorAll('.rpt tr[data-id]').length <= 1) return toast('Raporda en az bir video kalmalı'); tr.remove(); rpRenum(); };
const rCollect = () => [...document.querySelectorAll('.rpt tr[data-id]')].map((tr) => {
  const g = (n) => tr.querySelector(`[name="${n}"]`)?.value ?? '';
  return { id: tr.dataset.id ? +tr.dataset.id : undefined, fresh: !!tr.dataset.new, url: g('url').trim(), influencer_id: g('influencer_id') ? +g('influencer_id') : null, handle: g('handle'), ...Object.fromEntries(RM.map((k) => [k, g(k) === '' ? null : +g(k)])) };
}).filter((x) => x.url || (!x.fresh && (x.influencer_id || x.handle))).map(({ fresh, ...x }) => x); // yeni eklenip bağlantısı girilmeyen satır kaydedilmez
A.rSave = async (btn) => {
  const bad = [...document.querySelectorAll('.rpt tr[data-id]')].findIndex((tr) => { const v = tr.querySelector('[name=url]')?.value.trim(); const pr = v ? igParse(v) : undefined; return pr && !pr.code; });
  if (bad >= 0) return toast(`${bad + 1}. satır: profil bağlantısı değil, videonun bağlantısını yapıştır`);
  btn.disabled = true;
  try { const before = new Set(RV.posts.map((p) => p.shortcode)); const acc0 = new Map(RV.posts.map((p) => [p.id, `${p.handle || ''}|${p.influencer_id || ''}`])); const v = await api('/reports/' + RV.id, { method: 'PUT', body: { posts: rCollect() } }); toast('Kaydedildi');
    // yeni video ya da hesabı değiştirilen (ör. “hesap bulunamadı” satırında üretici seçildi) video: verisi hemen çekilir
    const fresh = v.posts.filter((p) => p.shortcode && (!before.has(p.shortcode) || (acc0.has(p.id) && acc0.get(p.id) !== `${p.handle || ''}|${p.influencer_id || ''}`))).map((p) => p.id);
    if (fresh.length && v.ig.configured) { const f = await api(`/reports/${RV.id}/fetch`, { body: { post_ids: fresh } }); toast(`${f.updated} videonun verisi çekildi${f.errors?.length ? ` · ${f.errors.length} hata` : ''}`); }
    route();
  } finally { if (btn.isConnected) btn.disabled = false; }
};
A.rFetch = async (btn) => {
  if (!RV.ig.configured) return toast(`Instagram verisi çekilemiyor: ${RV.ig.label}. ${RV.ig.help || ''}`);
  btn.disabled = true; btn.textContent = 'Güncel veriler çekiliyor…';
  try { const f = await api(`/reports/${RV.id}/fetch`, { body: {} }); toast(`${f.updated} videonun verisi güncellendi${f.resolved ? ` · ${f.resolved} videonun hesabı bulundu` : ''}${f.errors.length ? ` · ${f.errors.length} sorun` : ''}`); route(); }
  finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = '↻ Güncel verileri çek'; } }
};
// Markaya gönder: PDF ya da web bağlantısı (ikisi de raporu "Markaya gönderildi" yapar)
A.rSend = () => {
  document.querySelector('.dlgwrap')?.remove(); const id = RV.id;
  const w = document.createElement('div'); w.className = 'dlgwrap';
  w.innerHTML = `<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="rsT"><h3 id="rsT" style="margin-top:0">Markaya gönder</h3>
    <p class="muted" style="margin-top:0">${esc(RV.brand.name)} · ${esc(RV.title)}. Markaya giden raporda iç notlar, yapay zekâ yorumu, fiyat/maliyet ve üreticilerin diğer markalardaki geçmişi yer almaz.${RV.status === 'gonderildi' ? '' : ' Gönderince rapor “Markaya gönderildi” olarak işaretlenir.'}</p>
    <div class="cards" style="grid-template-columns:1fr 1fr;gap:10px">
      <a class="card" style="text-decoration:none" href="/api/reports/${id}/pdf?gonder=1" onclick="setTimeout(()=>{document.querySelector('.dlgwrap')?.remove();route()},1500)"><b>PDF olarak indir</b><div class="muted">Dosyayı e-posta ya da WhatsApp ile kendin gönderirsin.</div></a>
      <a class="card" style="text-decoration:none" href="#" onclick="A.docShare('report',${id},{},${jsAttr(RV.brand.name + ' · ' + RV.title)});return false"><b>Web bağlantısı</b><div class="muted">Markaya özel, güncel kalan bağlantı; açan kişi PDF de indirebilir.</div></a>
    </div>
    <div class="row">${RV.status === 'gonderildi' ? '<button class="btn s" onclick="A.rStatus(\'taslak\')">Taslağa geri al</button>' : '<button class="btn s" onclick="A.rStatus(\'gonderildi\')">Gönderildi olarak işaretle</button>'}<span class="grow"></span><button class="btn" id="rsClose">Kapat</button></div></div>`;
  document.body.appendChild(w);
  const close = () => { w.remove(); document.removeEventListener('keydown', k); };
  const k = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', k); w.onclick = (e) => { if (e.target === w) close(); }; $('#rsClose').onclick = close;
};
A.rStatus = async (st) => { await api(`/reports/${RV.id}/status`, { body: { status: st } }); document.querySelector('.dlgwrap')?.remove(); toast(st === 'gonderildi' ? 'Markaya gönderildi olarak işaretlendi' : 'Taslağa alındı'); route(); };
A.rShot = async (postId, input) => {
  const f = input.files[0]; if (!f) return; const lab = input.closest('label'); const old = lab.firstChild.textContent; lab.firstChild.textContent = 'Okunuyor…';
  try {
    const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
    const res = await api(`/report-posts/${postId}/read`, { body: { image: data } });
    const tr = document.querySelector(`.rpt tr[data-id="${postId}"]`); let n = 0;
    for (const k of RM) if (res.proposed[k] != null) { const el = tr.querySelector(`[name="${k}"]`); el.value = res.proposed[k]; el.classList.add('filled'); n++; }
    toast(n ? `${n} değer okundu — kontrol edip Kaydet’e bas` : 'Görselde okunabilir sayı bulunamadı' + (res.notes ? ': ' + res.notes : ''));
  } finally { input.value = ''; lab.firstChild.textContent = old; }
};
A.rAI = async (btn) => {
  btn.disabled = true; btn.textContent = 'Yorumlanıyor…';
  try { await api(`/reports/${RV.id}/ai`, { body: {} }); toast('Yorum hazır'); route(); } finally { if (btn.isConnected) btn.disabled = false; }
};


// ---------- Claude masaüstü bağlantısı (MCP) ----------
async function claudePage() {
  const d = await api('/me/tokens');
  shell('claude', `<h1>Claude bağlantısı</h1>
  <p style="max-width:78ch">Claude masaüstü uygulamasını panele bağlarsan Claude sohbetinde panel verisini sorabilirsin. Bu bağlantı Claude aboneliğinle (Max) çalışır, ayrıca API ücreti doğurmaz. Claude yalnızca okur; tek yazma işlemi, sen istediğinde görev eklemektir. Gördüğü veriler senin rolünün görebildikleridir.</p>
  <div class="cards">
    <div class="card"><h3>Neler sorabilirsin?</h3><ul class="muted" style="padding-left:18px;margin:6px 0">
      <li>Bugün neye yetişmem gerekiyor?</li><li>Lezzet Durağı’nın son raporunu önceki işlerle karşılaştır, müşteriye 5 maddelik özet yaz.</li>
      <li>150.000 TL bütçeyle İstanbul’da kafe içerikleri için 5 üretici öner, nedenleriyle.</li><li>Bu ay vadesi gelen influencer ödemeleri neler?</li>
      <li>Deniz Şef’in geçmiş iş birliklerinde performansı nasıl, kime daha çok yakışıyor?</li><li>Yarın için “brief’i gönder” görevi ekle.</li></ul></div>
    <div class="card"><h3>Kurulum (bir kez)</h3><ol style="padding-left:18px;margin:6px 0;line-height:1.55">
      <li>Aşağıdan <b>Anahtar oluştur</b>’a bas; çıkan ayar metnini kopyala.</li>
      <li>Claude masaüstü uygulamasında <b>Ayarlar › Geliştirici › Yapılandırmayı düzenle</b>’yi aç. Açılan <code>claude_desktop_config.json</code> dosyasına metni yapıştır. Dosyada başka sunucular varsa yalnızca <code>"infy-panel"</code> bloğunu <code>mcpServers</code> içine ekle.</li>
      <li>Claude uygulamasını kapatıp yeniden aç. Sohbette araçlar arasında <b>infy-panel</b> görünür.</li>
      <li>Panel açık olmalı (Paneli Başlat.command).</li></ol></div>
  </div>
  <div class="card" style="margin-top:14px"><div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">Anahtarlar</h3>
    <input id="tkname" placeholder="Ad (ör. MacBook Claude)" style="max-width:240px"><button class="btn p" onclick="A.tokenNew()">Anahtar oluştur</button></div>
    <div id="tknew"></div>
    ${d.tokens.length ? `<table style="margin-top:10px"><tr><th>Ad</th><th>Anahtar</th><th>Oluşturma</th><th>Son kullanım</th><th></th></tr>${d.tokens.map((t) => `<tr><td>${esc(t.name)}</td><td><code>${esc(t.prefix)}…</code></td><td>${new Date(t.created_at).toLocaleString('tr-TR')}</td><td>${t.last_used_at ? new Date(t.last_used_at).toLocaleString('tr-TR') : '<span class="muted">henüz yok</span>'}</td><td><button class="btn s" onclick="A.tokenDel(${t.id})">İptal et</button></td></tr>`).join('')}</table>` : '<p class="muted">Etkin anahtar yok.</p>'}
    <p class="muted">Anahtar yalnızca oluşturulduğu anda bir kez gösterilir; kaybolursa iptal edip yenisini oluştur. Bilgisayarın el değiştirirse anahtarı buradan iptal et. Bağlantı dosyası: <code>${esc(d.mcp.script)}</code></p></div>`);
}
A.tokenNew = async () => {
  const r = await api('/me/tokens', { body: { name: $('#tkname').value } });
  if (r.remote) {
    // Canlı panel: bağlantı dosyası kullanıcının bilgisayarında; yolları burada doldurur
    const folder = (localStorage.infyFolder || '/Users/KULLANICI/infy-panel').replace(/\/$/, ''); const node = localStorage.infyNode || '/usr/local/bin/node';
    window._tkBase = r.config; window._tkPaths = { folder, node };
    $('#tknew').innerHTML = `<div class="warn" style="margin-top:10px"><b>Bu metni şimdi kopyala; anahtar bir daha gösterilmeyecek.</b>
      <div class="form" style="margin-top:8px"><label>Bilgisayarındaki infy-panel klasörü<input id="tkfolder" value="${esc(folder)}" oninput="A.tokenPaths()"></label><label>Node yolu (Terminal’de <code>which node</code>)<input id="tknode" value="${esc(node)}" oninput="A.tokenPaths()"></label></div>
      <pre id="tkcfg" style="white-space:pre-wrap;overflow-wrap:anywhere;background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px;margin:8px 0;font-size:12px;user-select:all"></pre>
      <button class="btn p" onclick="A.tokenCopy()">Kopyala</button></div>`;
    return A.tokenPaths();
  }
  const cfg = JSON.stringify(r.config, null, 2);
  $('#tknew').innerHTML = `<div class="warn" style="margin-top:10px"><b>Bu metni şimdi kopyala; anahtar bir daha gösterilmeyecek.</b>
    <pre id="tkcfg" style="white-space:pre-wrap;overflow-wrap:anywhere;background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px;margin:8px 0;font-size:12px;user-select:all">${esc(cfg)}</pre>
    <button class="btn p" onclick="A.tokenCopy()">Kopyala</button></div>`;
  window._tkcfg = cfg;
};
A.tokenPaths = () => {
  const folder = ($('#tkfolder')?.value || '').trim().replace(/\/$/, ''); const node = ($('#tknode')?.value || 'node').trim();
  try { localStorage.infyFolder = folder; localStorage.infyNode = node; } catch { /* tarayıcı depolaması kapalı */ }
  const c = JSON.parse(JSON.stringify(window._tkBase)); const s = c.mcpServers['infy-panel']; s.command = node; s.args = [folder + '/mcp/infy-mcp.mjs'];
  window._tkcfg = JSON.stringify(c, null, 2); $('#tkcfg').textContent = window._tkcfg;
};
A.tokenCopy = async () => { try { await navigator.clipboard.writeText(window._tkcfg); toast('Kopyalandı — Claude ayar dosyasına yapıştır'); } catch { toast('Kopyalanamadı; metni seçip elle kopyala'); } };
A.tokenDel = async (id) => { if (!confirm('Bu anahtar iptal edilsin mi? Onu kullanan Claude bağlantısı çalışmayı bırakır.')) return; await api('/me/tokens/' + id, { method: 'DELETE' }); toast('İptal edildi'); route(); };


// ---------- Infy Asistan: sabah notu, panelde sor, içerik fikirleri, haftalık özet, mail ayıklama ----------
const nl2br = (s) => esc(s).replace(/\n/g, '<br>');
const mdLite = (s) => { const lines = String(s || '').split('\n'); let html = '', inList = false;
  for (const l of lines) { const m = /^\s*[-•*]\s+(.*)$/.exec(l); if (m) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${esc(m[1])}</li>`; } else { if (inList) { html += '</ul>'; inList = false; } if (l.trim()) html += `<p>${esc(l)}</p>`; } }
  return html + (inList ? '</ul>' : ''); };
function briefCardHtml(b) {
  const cnt = b.sayilar || {}; const total = Object.values(cnt).reduce((a, x) => a + x, 0);
  const ai = b.ai;
  return `<div class="card aicard brief" id="briefcard"><div class="row" style="margin-top:0"><h2 class="grow" style="margin:0">${ai ? esc(ai.baslik) : 'Sabah notu'}</h2>${b.ai_available ? `<button class="btn s" onclick="A.briefAI(this,true)">${ai ? 'Yenile' : 'Notu yaz'}</button>` : ''}</div>
  ${ai ? `<ol class="prio">${ai.oncelikler.map((x) => `<li><b>${esc(x.is)}</b><span class="muted"> — ${esc(x.neden)}</span></li>`).join('')}</ol>${ai.notlar?.length ? `<ul class="muted" style="margin:6px 0 0;padding-left:18px">${ai.notlar.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}<p class="muted" style="margin:8px 0 0">${engineLabel(ai.engine, ai.model, 'Yapay zekâ')} · ${new Date(ai.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</p>`
    : b.ai_available ? '<p class="muted">Not hazırlanıyor…</p>' : `<p class="muted">${total ? `Bugün dikkat isteyen ${total} kayıt var; ayrıntılar aşağıda.` : 'Bugün sakin görünüyor.'} Claude’un sabah notu yazması için sunucuda ANTHROPIC_API_KEY tanımlı olmalı.</p>`}
  <form class="row asknow" onsubmit="A.askFromToday(event)" style="margin-top:12px"><input name="q" class="grow" placeholder="${can('agents.use') ? 'Sanal Yönetim’e ilet: ör. Bu hafta kimin ödemesi var?' : 'Infy’ye sor: ör. Bu hafta kimin ödemesi var?'}" aria-label="Infy’ye soru"><button class="btn">${can('agents.use') ? 'İlet' : 'Sor'}</button></form></div>`;
}
A.briefAI = async (btn, force) => {
  if (btn) { btn.disabled = true; btn.textContent = 'Yazılıyor…'; }
  try { await api('/briefing/ai', { body: { force: !!force } }); const b = await api('/briefing'); const el = $('#briefcard'); if (el) el.outerHTML = briefCardHtml(b); }
  catch { const el = $('#briefcard p.muted'); if (el && el.textContent.includes('hazırlanıyor')) el.textContent = 'Not yazılamadı; “Notu yaz” ile tekrar dene.'; }
  finally { if (btn?.isConnected) { btn.disabled = false; btn.textContent = 'Yenile'; } }
};
A.askFromToday = (e) => { e.preventDefault(); const q = e.target.q.value.trim(); if (!q) return; if (can('agents.use')) { sessionStorage.officeq = q; location.hash = '#/office'; return; } sessionStorage.askq = q; location.hash = '#/ask'; };

let ASK = [];
async function askPage() {
  const integ = await api('/integrations');
  const ok = integ.ai?.configured;
  shell('ask', `<div class="row"><h1 class="grow" style="margin:0">Infy’ye sor</h1>${ASK.length ? '<button class="btn" onclick="A.askClear()">Yeni konuşma</button>' : ''}</div>
  <p class="muted" style="max-width:78ch">Panel verisine dayanarak cevap verir: markalar, üreticiler, kampanyalar, teklifler, raporlar, görevler${can('inf.cost') ? ', ödemeler' : ''}. Gördüğü veri senin rolünün görebildikleridir. ${ok ? engineLabel(integ.ai.provider === 'anthropic' ? 'claude' : 'openai_responses', integ.ai.model, '') : ''}</p>
  ${ok ? '' : '<div class="warn">Sunucuda ANTHROPIC_API_KEY (Claude) ya da OPENAI_API_KEY tanımlı değil. Aynı soruları Claude masaüstü uygulamasından, <a href="#/claude">Claude bağlantısı</a> üzerinden de sorabilirsin.</div>'}
  <div id="asklog" class="asklog">${ASK.map(askMsg).join('') || `<div class="muted askhint">Örnekler: <a href="#" onclick="A.askEx(this);return false">Bu ay en çok izlenen 5 üretici kim?</a> · <a href="#" onclick="A.askEx(this);return false">Cevap bekleyen tekliflerimi listele</a> · <a href="#" onclick="A.askEx(this);return false">İstanbul’da 100 bin altı takipçili kafe üreticilerinden kime öncelik vermeliyim?</a></div>`}</div>
  <form class="row" id="askf" style="margin-top:10px"><textarea name="q" class="grow" rows="2" placeholder="Sorunu yaz… (Enter gönderir, Shift+Enter yeni satır)" ${ok ? '' : 'disabled'} aria-label="Soru"></textarea><button class="btn p" ${ok ? '' : 'disabled'}>Sor</button></form>`);
  const f = $('#askf'); const ta = f.q;
  ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } };
  f.onsubmit = async (e) => { e.preventDefault(); const q = ta.value.trim(); if (!q) return; ta.value = ''; await A.askSend(q); };
  if (sessionStorage.askq && ok) { const q = sessionStorage.askq; delete sessionStorage.askq; A.askSend(q); } else ta?.focus();
}
const LINK = { marka: 'brand', influencer: 'influencer', kampanya: 'campaign', teklif: 'quote', rapor: 'report' };
function askMsg(m) {
  if (m.rol === 'kullanici') return `<div class="amsg me">${nl2br(m.metin)}</div>`;
  return `<div class="amsg bot">${m.bekliyor ? '<span class="muted">Düşünüyor…</span>' : mdLite(m.metin)}${m.baglantilar?.length ? `<div class="row" style="margin-top:6px">${m.baglantilar.map((b) => `<a class="pill" href="#/${LINK[b.tur]}/${b.id}">${esc(b.ad)}</a>`).join('')}</div>` : ''}</div>`;
}
A.askSend = async (q) => {
  const gecmis = ASK.filter((m) => !m.bekliyor).map((m) => ({ rol: m.rol, metin: m.metin }));
  ASK.push({ rol: 'kullanici', metin: q }, { rol: 'asistan', bekliyor: true });
  const draw = () => { const el = $('#asklog'); if (el) { el.innerHTML = ASK.map(askMsg).join(''); el.scrollTop = el.scrollHeight; } };
  draw();
  try { const r = await api('/ask', { body: { soru: q, gecmis } }); ASK[ASK.length - 1] = { rol: 'asistan', metin: r.cevap, baglantilar: r.baglantilar }; }
  catch (e) { ASK[ASK.length - 1] = { rol: 'asistan', metin: 'Cevap alınamadı: ' + (e.message || 'hata') }; }
  draw();
};
A.askEx = (a) => { const t = $('#askf textarea'); t.value = a.textContent; $('#askf').requestSubmit(); };
A.askClear = () => { ASK = []; route(); };

// İçerik fikirleri (kampanya sekmesi)
function ideasTab(c, list, ai) {
  const last = list[0];
  return `<div class="card aicard"><div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">İçerik fikirleri</h3></div>
  <p class="muted" style="margin:6px 0">Brief, marka ve her üreticinin tarzına göre Reels/Story fikri: kanca cümlesi, akış, mekânda çekim listesi, CTA ve hashtag. Üretilen fikirler kaydedilir; brief’e ya da üreticiye gönderilecek mesaja kopyalayabilirsin.</p>
  ${can('deliv.w') ? `<form class="row" onsubmit="A.ideaGen(event,${c.id})"><input name="not" class="grow" placeholder="Ek yönlendirme (isteğe bağlı): ör. yeni kış menüsü, sıcak içecekler öne çıksın"><button class="btn p" ${ai?.configured ? '' : 'disabled title="Sunucuda ANTHROPIC_API_KEY tanımlı değil"'}>${last ? 'Yeni fikirler üret' : 'Fikir üret'}</button></form>` : ''}</div>
  ${last ? `<p><b>Genel tema:</b> ${esc(last.data.genel_tema)}</p><div class="ideas">${last.data.fikirler.map((f, i) => `<article class="card idea"><div class="muted">${esc(f.uretici)} · ${esc(f.icerik_turu)}</div><h3>${esc(f.baslik)}</h3>
    <p><b>Kanca:</b> “${esc(f.kanca)}”</p><b>Akış</b><ol>${f.akis.map((x) => `<li>${esc(x)}</li>`).join('')}</ol><b>Çekim listesi</b><ul>${f.cekim_listesi.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    <p><b>CTA:</b> ${esc(f.cta)}</p>${f.hashtagler?.length ? `<p class="muted">${f.hashtagler.map((h) => esc(h.startsWith('#') ? h : '#' + h)).join(' ')}</p>` : ''}
    <button class="btn s" onclick="A.ideaCopy(${i})">Kopyala</button></article>`).join('')}</div>
    <p class="muted">${engineLabel(last.engine, last.model, 'Yapay zekâ')} · ${new Date(last.created_at).toLocaleString('tr-TR')}${list.length > 1 ? ` · önceki ${list.length - 1} üretim saklı` : ''}</p>` : ''}`;
}
A.ideaGen = async (e, id) => { e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Üretiliyor…'; try { await api(`/campaigns/${id}/ideas`, { body: { not: e.target.not.value } }); toast('Fikirler hazır'); route(); } finally { if (b.isConnected) b.disabled = false; } };
A.ideaCopy = async (i) => {
  const f = window._ideas?.fikirler?.[i]; if (!f) return;
  const t = `${f.baslik} (${f.uretici} · ${f.icerik_turu})\nKanca: ${f.kanca}\nAkış:\n${f.akis.map((x, k) => `${k + 1}. ${x}`).join('\n')}\nÇekim listesi:\n${f.cekim_listesi.map((x) => '- ' + x).join('\n')}\nCTA: ${f.cta}\n${(f.hashtagler || []).join(' ')}`;
  try { await navigator.clipboard.writeText(t); toast('Kopyalandı'); } catch { toast('Kopyalanamadı'); }
};

// Haftalık marka özeti (marka sayfası)
function digestCard(bid, list, ai) {
  const d = list[0];
  return `<div class="card aicard" style="margin-top:14px"><div class="row" style="margin-top:0"><h3 class="grow" style="margin:0">Haftalık özet taslağı</h3>${can('brand.w') ? `<button class="btn s" onclick="A.digestGen(${bid},this)" ${ai?.configured ? '' : 'disabled title="Sunucuda ANTHROPIC_API_KEY tanımlı değil"'}>${d ? 'Yeniden yaz' : 'Bu haftanın özetini yaz'}</button>` : ''}</div>
  ${d ? `<p style="margin:8px 0 4px"><b>Konu:</b> ${esc(d.subject)}</p><div class="digest">${nl2br(d.body)}</div>
    <div class="row"><button class="btn s p" onclick="A.digestCopy()">Metni kopyala</button><span class="muted">${engineLabel(d.engine, d.model, 'Yapay zekâ')} · ${new Date(d.created_at).toLocaleString('tr-TR')} · göndermeden önce kontrol et</span></div>`
    : '<p class="muted" style="margin:6px 0 0">Son 7 günde yayınlanan içerikler, rapor sonuçları ve önümüzdeki haftanın planından markaya gönderilecek kısa bir e-posta taslağı hazırlar. Maliyet ve diğer markaların bilgisi eklenmez. Pazartesi sabahları hareketi olan markalar için kendiliğinden hazırlanır ve görev düşer.</p>'}</div>`;
}
A.digestGen = async (bid, btn) => { btn.disabled = true; btn.textContent = 'Yazılıyor…'; try { await api(`/brands/${bid}/digests`, { body: {} }); toast('Taslak hazır'); route(); } finally { if (btn.isConnected) btn.disabled = false; } };
A.digestCopy = async () => { const d = window._digest; if (!d) return; try { await navigator.clipboard.writeText(`Konu: ${d.subject}\n\n${d.body}`); toast('Kopyalandı'); } catch { toast('Kopyalanamadı'); } };

// Mail ayıklama
const TRI_CLS = { 'teklif talebi': 'ustunde', 'revize / geri bildirim': 'ortalama', onay: 'ortalama', 'ödeme / fatura': 'altinda' };
A.mailTriage = async (btn, ids) => { btn.disabled = true; btn.textContent = 'Ayıklanıyor…'; try { const r = await api('/gmail/triage', { body: { thread_ids: ids } }); toast(r.processed ? `${r.processed} mail ayıklandı` : 'Yeni mail yok'); route(); } finally { if (btn.isConnected) btn.disabled = false; } };

// ---------- Sanal Yönetim: toplantı masası, komut (yazı/ses), mevcut durum, onaylar, fatura sihirbazı, ajan profili ----------
const canOffice = () => can('agents.use');
const AG_ST = { musait: ['Müsait', 'ok'], calisiyor: ['Çalışıyor', 'run'], onay: ['Onayını bekliyor', 'wait'], bilgi: ['Senden bilgi bekliyor', 'ask'], sorun: ['Sorunla karşılaştı', 'err'] };
const TASK_ST = { sirada: 'Sırada', calisiyor: 'Çalışıyor', bilgi_bekliyor: 'Bilgi bekliyor', onay_bekliyor: 'Onay bekliyor', tamam: 'Tamamlandı', hata: 'Hata', reddedildi: 'Reddedildi' };
const CMD_ST = { analiz: 'CEO analiz ediyor', calisiyor: 'Ajanlar çalışıyor', denetim: 'CEO denetliyor', tamam: 'Tamamlandı', hata: 'Hata' };
const AG_KAPSAM = { ozet: 'Genel özet', markalar: 'Markalar', finans: 'Finans özeti ve açık faturalar', odemeler: 'Influencer ödemeleri', teklifler: 'Teklifler', reddedilen: 'Reddedilen teklifler', kampanyalar: 'Kampanyalar', icerikler: 'Kampanya içerikleri', haklar: 'Kullanım hakları', influencerlar: 'Influencer havuzu', raporlar: 'Raporlar', gorevler: 'Yapılacaklar', cekimler: 'Çekim takvimi', sozlesmeler: 'Sözleşmeler', basvurular: 'Başvurular', izleme: 'Marka / profil inceleme', mailler: 'Ayıklanan mailler', sistem: 'Entegrasyon durumu ve işlem geçmişi', ajanlar: 'Ajan kullanım istatistikleri' };
const TASLAK_TR = { mail: 'Mail', mesaj: 'Mesaj', metin: 'Metin', brief: 'Brief', senaryo: 'Senaryo', sozlesme: 'Sözleşme', diger: 'Taslak' };
const usd = (n) => (n == null ? '—' : '$' + Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 3 : 2 }));
const tok = (n) => (n == null ? '—' : n >= 1e6 ? (n / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' milyon' : n >= 1e3 ? (n / 1e3).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' bin' : String(n));
const ago = (iso) => { if (!iso) return ''; const s = (Date.now() - Date.parse(iso)) / 1000; return s < 60 ? 'az önce' : s < 3600 ? Math.round(s / 60) + ' dk önce' : s < 86400 ? Math.round(s / 3600) + ' sa önce' : new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }); };
let OF = null; // son /agents yanıtı
const agOf = (k) => OF?.agents.find((a) => a.key === k) || { key: k, ad: k, unvan: '', emoji: '•' };
const agChip = (k, st) => { const a = agOf(k); return `<a class="agchip ${st ? 'st-' + st : ''}" href="#/office/${esc(k)}" title="${esc(a.unvan)}"><span aria-hidden="true">${a.emoji}</span>${esc(a.ad)}</a>`; };

function seatHtml(a) {
  const [lbl, cls] = AG_ST[a.status] || AG_ST.musait;
  return `<a class="seat st-${cls} ${a.key === 'ceo' ? 'ceo' : ''}" href="#/office/${esc(a.key)}" aria-label="${esc(a.ad)}, ${esc(a.unvan)}: ${lbl}">
    <span class="sav" aria-hidden="true">${a.emoji}<i class="sdot"></i></span><span class="sname"><b>${esc(a.ad)}</b><small>${esc(a.unvan)}</small><em>${lbl}</em></span></a>`;
}
function tableTopHtml(r) {
  const live = r.commands.find((c) => ['analiz', 'calisiyor', 'denetim'].includes(c.status));
  const c = live || r.commands[0];
  const budget = `<div class="tbudget">Bu ay ${usd(r.budget.month_usd)} / ${usd(r.budget.cap_usd)} yapay zekâ bütçesi</div>`;
  if (!c) return `<div class="tidle"><b>Masa hazır.</b><span>Ne yapılacağını yaz ya da söyle; CEO ilgili ajana yönlendirsin.</span></div>${budget}`;
  const tasks = c.tasks.filter((t) => t.agent !== 'ceo');
  return `<div class="tagenda"><span class="tlbl">${live ? 'Gündemde' : 'Son komut'} · ${esc(CMD_ST[c.status] || c.status)}${live ? ' <i class="spin" aria-hidden="true"></i>' : ''}</span>
    <p class="tcmd">“${esc(c.text.length > 160 ? c.text.slice(0, 157) + '…' : c.text)}”</p>
    ${c.plan?.yanit ? `<p class="tceo">👑 ${esc(c.plan.yanit)}</p>` : ''}
    ${tasks.length ? `<div class="tchips">${tasks.map((t) => agChip(t.agent, t.status === 'calisiyor' || t.status === 'sirada' ? 'run' : t.status === 'hata' ? 'err' : t.status === 'onay_bekliyor' || t.status === 'bilgi_bekliyor' ? 'wait' : 'ok')).join('')}</div>` : ''}
    ${c.status === 'hata' && c.error ? `<p class="terr">${esc(c.error)}</p>` : ''}</div>${budget}`;
}
function tableHtml(r) {
  const by = (p) => r.agents.filter((a) => a.seat.startsWith(p)).sort((a, b) => +a.seat.split('-')[1] - +b.seat.split('-')[1]);
  const ceo = r.agents.find((a) => a.seat === 'bas');
  return `<div class="otable">
    <div class="ohead">${seatHtml(ceo)}</div>
    <div class="oside l" aria-label="Masanın solu">${by('sol').map(seatHtml).join('')}</div>
    <div class="oboard" id="oftop">${tableTopHtml(r)}</div>
    <div class="oside r" aria-label="Masanın sağı">${by('sag').map(seatHtml).join('')}</div>
    <div class="ofoot">${by('ayak').map(seatHtml).join('')}</div></div>`;
}

// Ajan çıktısı
function agOutHtml(o) {
  if (!o) return '';
  const list = (t, xs) => (xs?.length ? `<b class="osub">${t}</b><ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  return `${o.yanit ? `<div class="oyanit">${mdLite(o.yanit)}</div>` : ''}${list('Bulgular', o.bulgular)}${list('Öneriler', o.oneriler)}
    ${o.hedefler?.length ? `<b class="osub">Hedefler</b><table class="otbl"><tbody>${o.hedefler.map((h) => `<tr><td>${esc(h.baslik)}</td><td><b>${esc(h.deger)}</b></td></tr>`).join('')}</tbody></table>` : ''}
    ${o.eksik_bilgi?.length ? `<p class="muted" style="margin:6px 0"><b>Eksik bilgi:</b> ${o.eksik_bilgi.map(esc).join(' · ')}</p>` : ''}
    ${o.baglantilar?.length ? `<div class="row" style="margin-top:6px">${o.baglantilar.map((b) => `<a class="pill" href="#/${LINK[b.tur]}/${+b.id}">${esc(b.ad)}</a>`).join('')}</div>` : ''}
    ${o.oz_degerlendirme ? `<p class="muted oself">Öz değerlendirme: ✓ ${esc(o.oz_degerlendirme.guclu)}${o.oz_degerlendirme.eksik ? ` · △ ${esc(o.oz_degerlendirme.eksik)}` : ''}</p>` : ''}`;
}
function auditHtml(d) {
  if (!d) return '';
  const list = (t, xs, cls) => (xs?.length ? `<div class="${cls}"><b>${t}</b><ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '');
  return `<div class="oaudit"><div class="row" style="margin:0"><b class="grow">👑 CEO denetimi</b></div><p style="margin:4px 0 8px">${esc(d.genel)}</p>
    ${list('Hatalar', d.hatalar, 'aerr')}${list('Tutarsızlıklar', d.tutarsizliklar, 'awarn')}
    ${d.strateji ? `<b class="osub">Ortak strateji</b><div>${mdLite(d.strateji)}</div>` : ''}${list('Sonraki adımlar', d.sonraki_adimlar, '')}
    ${d.ajan_notlari?.length ? `<div class="ascores">${d.ajan_notlari.map((n) => `<span title="${esc(n.not)}">${agChip(n.ajan)} <b>${n.puan}</b></span>`).join('')}</div>` : ''}</div>`;
}
function cmdRowHtml(c) {
  const tasks = c.tasks.filter((t) => t.kind !== 'yonlendirme' && t.kind !== 'denetim');
  const cost = c.tasks.reduce((s, t) => s + (t.cost_usd || 0), 0);
  const live = ['analiz', 'calisiyor', 'denetim'].includes(c.status);
  return `<details class="ocmd ${live ? 'live' : ''} ${c.status === 'hata' ? 'bad' : ''}" data-id="${c.id}" ontoggle="A.ofCmdOpen(this)">
    <summary><span class="ocmdt">${c.source === 'ses' ? '🎤 ' : ''}${esc(c.text.length > 120 ? c.text.slice(0, 117) + '…' : c.text)}</span>
      <span class="ocmdm">${tasks.map((t) => agChip(t.agent, t.status === 'calisiyor' || t.status === 'sirada' ? 'run' : t.status === 'hata' ? 'err' : t.status === 'tamam' ? 'ok' : t.status === 'reddedildi' ? '' : 'wait')).join('')}
      <span class="muted">${esc(CMD_ST[c.status] || c.status)}${live ? ' <i class="spin" aria-hidden="true"></i>' : ''} · ${ago(c.created_at)}${cost ? ' · ' + usd(cost) : ''}</span></span></summary>
    <div class="ocmdb">${c.review ? auditHtml(c.review) : c.error ? `<p class="terr">${esc(c.error)}</p>` : ''}<div class="ocmdx muted">Ayrıntılar yükleniyor…</div></div></details>`;
}
A.ofCmdOpen = async (el) => {
  if (!el.open || el.dataset.loaded) return;
  const d = await api('/agents/commands/' + el.dataset.id, { keep: true }); el.dataset.loaded = 1;
  const box = el.querySelector('.ocmdx'); box.classList.remove('muted');
  box.innerHTML = d.tasks.filter((t) => t.kind === 'is' || t.kind === 'fatura').map((t) => `<div class="otask"><div class="row" style="margin:0">${agChip(t.agent)}<b class="grow">${esc(t.title || '')}</b><span class="pill ${t.status === 'hata' ? 'bad' : ''}">${esc(TASK_ST[t.status] || t.status)}</span>${t.score != null ? `<span class="pill" title="${esc(t.ceo_note || '')}">CEO ${t.score}/100</span>` : ''}<span class="muted">${t.tokens ? tok(t.tokens) + ' token · ' + usd(t.cost_usd) : ''}</span></div>
    ${t.kind === 'is' && typeof t.instruction === 'string' ? `<p class="muted" style="margin:4px 0">Talimat: ${esc(t.instruction)}</p>` : ''}
    ${t.error ? `<p class="terr">${esc(t.error)} <button class="btn s" onclick="A.ofRetry(${t.id})">Tekrar dene</button></p>` : ''}${t.kind === 'is' ? agOutHtml(t.output) : t.output?.ozet ? `<p>${esc(t.output.ozet)}</p>` : ''}
    ${t.ceo_note ? `<p class="oceonote">👑 ${esc(t.ceo_note)}</p>` : ''}</div>`).join('') || '<p class="muted">Ajan işi yok.</p>';
};
A.ofRetry = async (id) => { await api(`/agents/tasks/${id}/retry`, { body: {} }); toast('Yeniden çalışıyor'); ofPoll(true); };

// Onay kartları
function apprHtml(x) {
  const p = x.payload || {}; const who = agChip(x.agent);
  const btns = (extra = '') => `<div class="row oabtn">${extra}<button class="btn s" onclick="A.ofReject(${x.id},this)">Reddet</button></div>`;
  if (x.kind === 'fatura') {
    const pl = p.plan || {};
    return `<article class="oappr inv" data-k="a${x.id}"><div class="row" style="margin:0">${who}<b class="grow">${esc(x.title)}</b><span class="pill">Fatura taslağı</span></div>
      <table class="otbl"><tbody><tr><td>Paraşüt carisi</td><td>${esc(p.contact_name)}</td></tr><tr><td>Açıklama</td><td>${esc(p.description)}</td></tr><tr><td>Tarih / vade</td><td>${esc(p.issue_date)}${p.due_date ? ' → ' + esc(p.due_date) : ''}</td></tr>
      <tr><td>KDV hariç</td><td>${money(pl.net, pl.currency)}</td></tr><tr><td>KDV %${pl.vat_rate}</td><td>${money(pl.vat, pl.currency)}</td></tr>
      ${pl.withholding_rate ? `<tr><td>Tevkifat 3/10 (625 Ticari reklam)</td><td>−${money(pl.vat_withheld, pl.currency)}</td></tr>` : '<tr><td>Tevkifat</td><td>Yok</td></tr>'}
      <tr class="tot"><td>Tahsil edilecek</td><td>${money(pl.payable, pl.currency)}</td></tr></tbody></table>
      <details><summary class="muted">Kalemler (${(pl.items || []).length})</summary><table class="otbl"><tbody>${(pl.items || []).map((i) => `<tr><td>${esc(i.description)}</td><td>${i.quantity} × ${money(i.unit_price, pl.currency)}</td></tr>`).join('')}</tbody></table></details>
      ${btns(`<button class="btn p s" onclick="A.ofApprove(${x.id},this)">Onayla ve Paraşüt’te kes</button>`)}</article>`;
  }
  if (x.kind === 'ig_cevap' || x.kind === 'ig_yorum') return `<article class="oappr ask" data-k="a${x.id}"><div class="row" style="margin:0">${who}<b class="grow">${esc(x.title)}</b><span class="pill">${x.kind === 'ig_yorum' ? 'Yorum → DM' : 'Instagram'}</span>${p.tur ? `<span class="pill">${esc(IG_TUR[p.tur] || p.tur)}</span>` : ''}</div>
    <p class="muted" style="margin:6px 0">“${esc(x.kind === 'ig_yorum' ? p.yorum : p.son_mesaj)}”${p.insan_gerekli ? ' — <b class="terr">kendin bakmalısın</b>' : ''}</p>
    <textarea id="igt${x.id}" rows="3" maxlength="1000">${esc(p.cevap || '')}</textarea>
    ${btns(`${x.kind === 'ig_cevap' ? `<a class="btn s" href="#/office/inbox/${+p.thread_id}">Konuşma</a>` : ''}<button class="btn p s" onclick="A.ofApprove(${x.id},this)">Gönder</button>`)}</article>`;
  if (x.kind === 'gorev') return `<article class="oappr" data-k="a${x.id}"><div class="row" style="margin:0">${who}<span class="pill">Görev önerisi</span></div><p style="margin:6px 0"><b>${esc(p.baslik || x.title)}</b></p>
    ${btns(`<label class="muted" style="display:flex;gap:6px;align-items:center">Son tarih <input type="date" id="gd${x.id}" value="${esc(/^\d{4}-\d{2}-\d{2}$/.test(p.son_tarih || '') ? p.son_tarih : '')}"></label><button class="btn p s" onclick="A.ofApprove(${x.id},this)">Yapılacaklar’a ekle</button>`)}</article>`;
  if (x.kind === 'soru') return `<article class="oappr ask" data-k="a${x.id}"><div class="row" style="margin:0">${who}<span class="pill">Soru</span></div><p style="margin:6px 0"><b>${esc(p.soru || x.title)}</b>${p.teklif_id ? ` <a href="#/quote/${+p.teklif_id}" class="muted">teklif #${+p.teklif_id}</a>` : ''}</p>
    <form class="row" onsubmit="A.ofAnswer(event,${x.id})"><textarea name="a" class="grow" rows="2" placeholder="Cevabın…" required></textarea><button class="btn p s">Cevapla</button></form></article>`;
  return `<article class="oappr" data-k="a${x.id}"><div class="row" style="margin:0">${who}<b class="grow">${esc(x.title)}</b><span class="pill">${esc(TASLAK_TR[p.tur] || 'Taslak')}</span></div>
    ${p.alici ? `<p class="muted" style="margin:4px 0">Alıcı: ${esc(p.alici)}</p>` : ''}<details class="odraft"><summary>Metni göster</summary><pre>${esc(p.icerik)}</pre></details>
    ${btns(`<button class="btn s" onclick="A.ofCopy(${x.id})">Kopyala</button><button class="btn p s" onclick="A.ofApprove(${x.id},this)">Onayla</button>`)}</article>`;
}
A.ofCopy = async (id) => { const x = [...(OF?.approvals || []), ...(window._agp?.approvals || [])].find((a) => a.id === id); try { await navigator.clipboard.writeText([x.payload.baslik, x.payload.icerik].filter(Boolean).join('\n\n')); toast('Kopyalandı — göndermeden önce kontrol et'); } catch { toast('Kopyalanamadı'); } };
A.ofApprove = async (id, btn, force) => {
  btn.disabled = true;
  const body = { force: !!force }; const d = $('#gd' + id); if (d) body.due_date = d.value;
  const igt = $('#igt' + id); if (igt) { body.text = igt.value.trim(); if (!confirm(`Instagram’dan şu mesaj gidecek:\n\n${body.text}\n\nGönderilsin mi?`)) { btn.disabled = false; return; } }
  try { const r = await api(`/agents/approvals/${id}/approve`, { body }); toast(r.result?.invoice_no ? `Paraşüt’te fatura kesildi: ${r.result.invoice_no}` : r.result?.task_id ? 'Yapılacaklar’a eklendi' : igt ? 'Instagram’dan gönderildi' : 'Onaylandı'); if (r.result?.warning) toast(r.result.warning, 6000); ofReload(); }
  catch (e) { btn.disabled = false; if (e.data?.duplicate && confirm(e.message)) return A.ofApprove(id, btn, true); }
};
A.ofReject = async (id, btn) => { const reason = prompt('Neden reddediyorsun? (ajan bundan ders çıkarır; boş bırakabilirsin)'); if (reason === null) return; btn.disabled = true; await api(`/agents/approvals/${id}/reject`, { body: { reason } }); toast('Reddedildi'); ofReload(); };
A.ofAnswer = async (e, id) => { e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; try { const r = await api(`/agents/approvals/${id}/answer`, { body: { answer: e.target.a.value } }); toast(r.follow_task ? 'Cevaplandı; ajan devam ediyor' : 'Cevaplandı'); ofReload(); } catch { b.disabled = false; } };

// Finans Direktörü: fatura sihirbazı (marka → teklif → açıklama, tevkifat, cari → onaya sun)
const INV = {};
function invWizHtml(t) {
  return `<article class="oappr inv wiz" data-k="w${t.id}" id="iw${t.id}"><div class="row" style="margin:0">${agChip('felix')}<b class="grow">Fatura kesmek için bilgi bekliyor</b><button class="btn s" onclick="A.invCancel(${t.id})">Vazgeç</button></div>
    <div class="iwb muted">Teklifler yükleniyor…</div></article>`;
}
async function invLoad(taskId, q, brandId) {
  const el = $(`#iw${taskId} .iwb`); if (!el) return;
  const s = (INV[taskId] ||= {});
  const r = await api(`/agents/invoice/${taskId}/options?` + new URLSearchParams({ ...(q != null ? { q } : {}), ...(brandId ? { brand_id: brandId } : {}) }), { keep: true });
  s.opt = r; el.classList.remove('muted');
  el.innerHTML = `<p style="margin:6px 0">Hangi firmaya, hangi teklife göre keselim?</p>
    <form class="row" onsubmit="event.preventDefault();A.invSearch(${taskId},this.q.value)"><input name="q" class="grow" value="${esc(q ?? r.marka_arama)}" placeholder="Marka adı"><button class="btn s">Ara</button></form>
    ${r.brands.length > 1 || (!r.brand_id && r.brands.length) ? `<div class="row">${r.brands.map((b) => `<button class="btn s ${b.id === r.brand_id ? 'p' : ''}" onclick="A.invBrand(${taskId},${b.id})">${esc(b.name)}</button>`).join('')}</div>` : ''}
    ${!r.brands.length ? `<label class="muted">Marka bulunamadı; listeden seç <select onchange="A.invBrand(${taskId},this.value)"><option value="">Seç…</option>${r.all_brands.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join('')}</select></label>` : ''}
    ${r.brand ? `<b class="osub">${esc(r.brand.name)} teklifleri</b>${r.quotes.length ? `<div class="iwq">${r.quotes.map((x) => `<label class="iwqr ${x.hata ? 'dis' : ''}"><input type="radio" name="iwq${taskId}" value="${x.id}" ${x.hata ? 'disabled' : ''} onchange="A.invQuote(${taskId},${x.id})">
      <span class="grow"><b>${esc(x.paket || 'Teklif')}</b> v${x.surum}${x.son_surum ? '' : ' <span class="muted">(eski sürüm)</span>'} · <span class="muted">${esc(x.durum)} · ${esc(x.tarih)}</span>${x.faturali ? ` <span class="pill bad">Faturası kesilmiş</span>` : ''}${x.hata ? `<br><small class="muted">${esc(x.hata)}</small>` : ''}</span><b>${x.net != null ? money(x.net, x.para) : ''}</b></label>`).join('')}</div>` : '<p class="muted">Bu markanın teklifi yok.</p>'}` : ''}
    <div class="iwp" id="iwp${taskId}"></div>`;
}
A.invSearch = (t, q) => invLoad(t, q);
A.invBrand = (t, id) => id && invLoad(t, INV[t]?.opt?.marka_arama, +id);
A.invQuote = async (t, qid) => { const s = INV[t]; s.quote = qid; s.wh = undefined; await invPreview(t); };
async function invPreview(t) {
  const s = INV[t]; const box = $('#iwp' + t); if (!box) return;
  const vat = s.vat ?? '';
  const r = await api(`/agents/invoice/${t}/preview?` + new URLSearchParams({ quote_id: s.quote, withholding: s.wh ? '30' : '0', vat_rate: vat }), { keep: true });
  s.pv = r; const pl = r.plan; s.vat = pl.vat_rate;
  const keep = (id, d) => $('#' + id)?.value ?? d;
  box.innerHTML = `<table class="otbl"><tbody>${pl.items.map((i) => `<tr><td>${esc(i.description)}</td><td>${i.quantity} × ${money(i.unit_price, pl.currency)}</td></tr>`).join('')}
    ${pl.discount ? `<tr><td>İndirim</td><td>−${money(pl.discount, pl.currency)}</td></tr>` : ''}</tbody></table>
    ${r.previous.length ? `<div class="warn" style="margin:8px 0">Bu teklif için ${r.previous.length} fatura kesilmiş (son: ${new Date(r.previous[0].created_at).toLocaleDateString('tr-TR')}). Yeniden keseceksen onayda ayrıca sorulur.</div>` : ''}
    <div class="form iwf">
      <label>Fatura açıklaması<input id="iwd${t}" value="${esc(keep('iwd' + t, r.description))}" maxlength="250"></label>
      <fieldset class="iwwh"><legend>Tevkifat var mı?</legend>
        <label><input type="radio" name="iwh${t}" ${s.wh === true ? 'checked' : ''} onchange="A.invWh(${t},true)"> Var — 3/10, 625 Ticari reklam hizmetleri</label>
        <label><input type="radio" name="iwh${t}" ${s.wh === false ? 'checked' : ''} onchange="A.invWh(${t},false)"> Yok</label></fieldset>
      <label>KDV<select id="iwv${t}" onchange="A.invVat(${t},this.value)">${[20, 10, 1, 0].map((v) => `<option value="${v}" ${v === pl.vat_rate ? 'selected' : ''}>%${v}</option>`).join('')}</select></label>
      <label>Fatura tarihi<input type="date" id="iwi${t}" value="${esc(keep('iwi' + t, new Date().toISOString().slice(0, 10)))}"></label>
      <label>Vade<input type="date" id="iwu${t}" value="${esc(keep('iwu' + t, ''))}"></label>
      <label>Paraşüt carisi${r.parasut.connected ? `<select id="iwc${t}"><option value="">Seç…</option>${r.parasut.contacts.map((c) => `<option value="${esc(c.external_id)}" ${c.external_id === (keep('iwc' + t, r.parasut.suggested_contact)) ? 'selected' : ''}>${esc(c.name)}${c.tax_number ? ' · ' + esc(c.tax_number) : ''}</option>`).join('')}</select>` : '<span class="warn" style="display:block">Paraşüt bağlı değil (Ayarlar › Entegrasyonlar).</span>'}</label>
    </div>
    <table class="otbl tots"><tbody><tr><td>KDV hariç</td><td>${money(pl.net, pl.currency)}</td></tr><tr><td>KDV %${pl.vat_rate}</td><td>${money(pl.vat, pl.currency)}</td></tr>
      ${pl.withholding_rate ? `<tr><td>Tevkifat 3/10 (625)</td><td>−${money(pl.vat_withheld, pl.currency)}</td></tr>` : ''}<tr class="tot"><td>${pl.withholding_rate ? 'Tahsil edilecek' : 'Genel toplam'}</td><td>${money(pl.payable, pl.currency)}</td></tr></tbody></table>
    <div class="row"><button class="btn p" onclick="A.invDraft(${t},this)">Taslağı onaya sun</button><span class="muted">Onaylamadan Paraşüt’e hiçbir şey gitmez.</span></div>`;
}
A.invWh = (t, v) => { INV[t].wh = v; invPreview(t); };
A.invVat = (t, v) => { INV[t].vat = v; invPreview(t); };
A.invDraft = async (t, btn) => {
  const s = INV[t];
  if (s.wh === undefined) return toast('Tevkifat var mı, yok mu seç');
  btn.disabled = true;
  try { await api(`/agents/invoice/${t}/draft`, { body: { quote_id: s.quote, description: $('#iwd' + t).value, withholding: s.wh, vat_rate: s.vat, issue_date: $('#iwi' + t).value, due_date: $('#iwu' + t).value, contact_external_id: $('#iwc' + t)?.value } }); toast('Taslak onayına sunuldu'); delete INV[t]; ofReload(); }
  catch { btn.disabled = false; }
};
A.invCancel = async (t) => { if (!confirm('Bu fatura işi iptal edilsin mi?')) return; await api(`/agents/invoice/${t}/cancel`, { body: {} }); delete INV[t]; ofReload(); };
A.invStart = async (marka) => { const r = await api('/agents/invoice/start', { body: { marka: marka || '' } }); location.hash = '#/office'; if (ROUTE_PAGE.page === 'office' && !ROUTE_PAGE.id) ofReload(); return r; };

function pendingHtml(r) {
  const n = r.approvals.length + r.waiting.length;
  return `<h2 class="osec">Onay bekleyenler <span class="pill">${n}</span></h2>${n ? '' : '<p class="muted">Şu an onayını bekleyen bir şey yok.</p>'}
    ${r.waiting.filter((t) => t.kind === 'fatura').map(invWizHtml).join('')}${r.approvals.map(apprHtml).join('')}`;
}
const pendSig = (r) => JSON.stringify([r.approvals.map((a) => a.id), r.waiting.map((w) => w.id)]);
function recentHtml(r) {
  return `<h2 class="osec">Son işlemler</h2>${r.commands.length ? r.commands.map(cmdRowHtml).join('') : '<p class="muted">Henüz komut yok.</p>'}
    ${r.recent_decisions.length ? `<details class="odec"><summary class="muted">Son kararların (${r.recent_decisions.length})</summary><ul>${r.recent_decisions.map((d) => `<li>${agChip(d.agent)} ${esc(d.title)} — <b>${d.status === 'onaylandi' ? 'onaylandı' : 'reddedildi'}</b>${d.reason ? ` <span class="muted">(${esc(d.reason)})</span>` : ''} <span class="muted">${ago(d.decided_at)}</span></li>`).join('')}</ul></details>` : ''}`;
}

async function officePage(key, sub, qs) {
  if (!canOffice()) return askPage();
  if (key === 'inbox') return inboxPage(sub);
  if (key === 'prospects') return prospectsPage(null, null, qs);
  if (key === 'linkedin') return linkedinPage();
  if (key) return agentProfile(key);
  const [r] = await Promise.all([api('/agents'), ofCounts()]); OF = r;
  shell('office', `<div class="row"><h1 class="grow" style="margin:0">Sanal Yönetim</h1><a class="btn s" href="#/ask">Hızlı soru</a></div>${officeTabs('')}
  ${r.ai.configured ? '' : '<div class="warn" style="margin:8px 0">Yapay zekâ anahtarı tanımlı değil: ajanlar çalışmaz, yalnızca Finans Direktörü’nün fatura akışı kullanılabilir (Ayarlar › Entegrasyonlar › Infy Asistan).</div>'}
  <form id="ofcmd" class="ofcmd" autocomplete="off"><label class="sr" for="ofq">Komut</label>
    <textarea id="ofq" name="q" rows="2" placeholder="Ne yapılmasını istiyorsun? Örn. “Roastory’ye yeni sezon için kampanya stratejisi kur” ya da “Dufy’ye fatura keselim”"></textarea>
    <button type="button" class="ofmic" id="ofmic" onclick="A.ofMic()" aria-label="Sesle anlat" title="Sesle anlat"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-6a3.5 3.5 0 1 0-7 0v6A3.5 3.5 0 0 0 12 15Zm6-3.5a1 1 0 1 0-2 0 4 4 0 0 1-8 0 1 1 0 1 0-2 0 6 6 0 0 0 5 5.91V20H8.5a1 1 0 1 0 0 2h7a1 1 0 1 0 0-2H13v-2.59a6 6 0 0 0 5-5.91Z"/></svg></button>
    <button class="btn p">Masaya ilet</button></form>
  <p class="muted ofhint" id="ofhint">CEO komutunu analiz edip ilgili ajana verir, işler bitince denetler. Taslaklar, görevler ve faturalar onayına düşer; hiçbir şey sen onaylamadan gönderilmez.</p>
  <div id="oftable">${tableHtml(r)}</div>
  <div class="ostatus"><section id="ofpend" data-sig="${esc(pendSig(r))}">${pendingHtml(r)}</section><section id="ofrecent">${recentHtml(r)}</section></div>`);
  const f = $('#ofcmd'), ta = f.q;
  ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } };
  f.onsubmit = async (e) => { e.preventDefault(); const q = ta.value.trim(); if (!q) return; const btn = f.querySelector('.btn.p'); btn.disabled = true;
    try { if (OFMIC.on) A.ofMic(); await api('/agents/commands', { body: { text: q, source: OFMIC.used ? 'ses' : 'yazi' } }); ta.value = ''; OFMIC.used = false; toast('CEO’ya iletildi'); ofReload(); } finally { btn.disabled = false; } };
  for (const t of r.waiting.filter((w) => w.kind === 'fatura')) invLoad(t.id);
  if (sessionStorage.officeq) { ta.value = sessionStorage.officeq; delete sessionStorage.officeq; f.requestSubmit(); }
  ofPoll();
}
// Yalnızca değişen bölümleri yeniler (yazılan komut ve açık fatura formu korunur)
async function ofReload() {
  if (ROUTE_PAGE.page !== 'office') return;
  if (ROUTE_PAGE.id) return route();
  const r = await api('/agents', { keep: true }); if (ROUTE_PAGE.page !== 'office' || ROUTE_PAGE.id) return; OF = r;
  const tb = $('#oftable'); if (tb) tb.innerHTML = tableHtml(r);
  const rc = $('#ofrecent'); if (rc) { const open = [...rc.querySelectorAll('details.ocmd[open]')].map((d) => d.dataset.id); rc.innerHTML = recentHtml(r); for (const id of open) { const d = rc.querySelector(`details.ocmd[data-id="${id}"]`); if (d) d.open = true; } }
  const pd = $('#ofpend'); const sig = pendSig(r);
  if (pd && pd.dataset.sig !== sig) { pd.dataset.sig = sig; pd.innerHTML = pendingHtml(r); for (const t of r.waiting.filter((w) => w.kind === 'fatura')) invLoad(t.id); }
  ofPoll();
}
let OFT = null;
function ofPoll(soon) {
  clearTimeout(OFT);
  const busy = OF?.commands.some((c) => ['analiz', 'calisiyor', 'denetim'].includes(c.status)) || OF?.agents.some((a) => a.status === 'calisiyor');
  if (busy || soon) OFT = setTimeout(() => (ROUTE_PAGE.page === 'office' ? ofReload() : null), soon ? 800 : 3000);
}

// Mikrofon: tarayıcının konuşma tanıma özelliği; yoksa (ya da ağ hatasında) kayıt → sunucuda yazıya çevirme
const OFMIC = { on: false, used: false, rec: null, mr: null };
A.ofMic = async () => {
  const btn = $('#ofmic'), ta = $('#ofq'); if (!btn) return;
  const set = (on, msg) => { OFMIC.on = on; btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on ? 'true' : 'false'); const h = $('#ofhint'); if (h && msg) h.textContent = msg; };
  if (OFMIC.on) { OFMIC.rec?.stop(); if (OFMIC.mr?.state === 'recording') OFMIC.mr.stop(); return set(false, 'Dinleme durdu. Metni kontrol edip “Masaya ilet”e bas.'); }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const viaServer = async () => {
    if (!OF?.stt_server || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('Bu tarayıcı sesle yazdırmayı desteklemiyor. Chrome ya da Safari’de dene (ya da klavyedeki mikrofonu kullan).', 6000);
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return toast('Mikrofon izni verilmedi'); }
    const chunks = []; const mr = new MediaRecorder(stream); OFMIC.mr = mr;
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = async () => { stream.getTracks().forEach((t) => t.stop()); set(false, 'Yazıya çevriliyor…');
      const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
      const audio = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(blob); });
      try { const r = await api('/agents/transcribe', { body: { audio } }); ta.value = (ta.value ? ta.value.trimEnd() + ' ' : '') + r.text; OFMIC.used = true; set(false, 'Metni kontrol edip “Masaya ilet”e bas.'); ta.focus(); } catch { set(false, 'Ses yazıya çevrilemedi.'); } };
    mr.start(); set(true, 'Kaydediyorum… bitince mikrofona tekrar bas.');
  };
  if (!SR) return viaServer();
  const rec = new SR(); OFMIC.rec = rec; rec.lang = 'tr-TR'; rec.continuous = true; rec.interimResults = true;
  const base = ta.value ? ta.value.trimEnd() + ' ' : ''; let finalTxt = '';
  rec.onresult = (e) => { let interim = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) finalTxt += t + ' '; else interim += t; } ta.value = base + finalTxt + interim; OFMIC.used = true; };
  rec.onerror = (e) => { set(false); if (e.error === 'not-allowed') toast('Mikrofon izni verilmedi'); else if (['network', 'service-not-allowed', 'language-not-supported'].includes(e.error)) viaServer(); };
  rec.onend = () => { if (OFMIC.on) set(false, 'Dinleme bitti. Metni kontrol edip “Masaya ilet”e bas.'); };
  try { rec.start(); set(true, 'Dinliyorum… konuşman yazıya dökülüyor. Bitince mikrofona tekrar bas.'); } catch { viaServer(); }
};

// ---------- Ajan profili ----------
async function agentProfile(key) {
  const r = await api('/agents/' + encodeURIComponent(key)); window._agp = r;
  if (!OF) OF = await api('/agents', { keep: true });
  const a = r.agent, s = r.stats; const [lbl, cls] = AG_ST[a.status] || AG_ST.musait;
  const side = a.seat === 'bas' ? 'Masanın başı' : a.seat.startsWith('sag') ? `Masanın sağı, ${a.seat.split('-')[1]}. sıra` : a.seat.startsWith('sol') ? `Masanın solu, ${a.seat.split('-')[1]}. sıra` : 'Masanın ayak tarafı';
  const rate = s.approved + s.rejected ? Math.round(s.approved / (s.approved + s.rejected) * 100) : null;
  const trend = s.score_recent != null && s.score_before != null ? (s.score_recent > s.score_before + 2 ? ` <span class="up" title="Önceki işlerine göre">▲ ${s.score_recent - s.score_before}</span>` : s.score_recent < s.score_before - 2 ? ` <span class="down" title="Önceki işlerine göre">▼ ${s.score_before - s.score_recent}</span>` : '') : '';
  const kv = (k, v, sub) => `<div><span>${k}</span><b>${v}</b>${sub ? `<small class="muted">${sub}</small>` : ''}</div>`;
  const items = (xs, empty) => (xs.length ? `<ul class="agl">${xs.map((x) => `<li>${esc(x.text)} <small class="muted">${esc(x.kaynak)} · ${ago(x.at)}</small></li>`).join('')}</ul>` : `<p class="muted">${empty}</p>`);
  shell('office', `<div class="aghead st-${cls}"><span class="agav" aria-hidden="true">${a.emoji}<i class="sdot"></i></span><div class="grow"><h1>${esc(a.ad)} <small>${esc(a.unvan)}</small></h1><p class="muted">${esc(a.dept)} · ${side} · <b class="agst">${lbl}</b> · ${a.model === 'fast' ? 'Hızlı model' : 'Ana model'}</p></div>
    ${a.key === 'felix' && can('finance.w') ? `<button class="btn" onclick="A.invStart('')">Fatura kes</button>` : ''}</div>
  <div class="kpi mtkpi agkpi">${kv('Tamamlanan iş', numf(s.tasks), s.errors ? s.errors + ' hata' : '')}${kv('CEO puanı', s.avg_score != null ? s.avg_score + '/100' + trend : '—', s.score_recent != null ? 'son 5 iş: ' + s.score_recent : '')}${kv('Onay oranı', rate != null ? '%' + rate : '—', `${s.approved} onay · ${s.rejected} ret${s.pending ? ' · ' + s.pending + ' bekliyor' : ''}`)}
    ${kv('Bu ay token', tok(s.month_tokens), s.month_tasks + ' iş')}${kv('Bu ay maliyet', usd(s.month_cost_usd), 'tahmini')}${kv('Toplam', tok(s.tokens_in + s.tokens_out) + ' token', usd(s.cost_usd))}</div>
  ${a.key !== 'ceo' ? `<form class="ofcmd" onsubmit="A.agGive(event,'${esc(a.key)}')"><textarea name="q" rows="2" placeholder="${esc(a.ad)}’a doğrudan görev ver…" ${r.ai ? '' : 'disabled'}></textarea><button class="btn p" ${r.ai ? '' : 'disabled'}>Görevi ver</button></form>` : ''}
  <div class="agcols">
    <section><h2 class="osec">Mevcut işleri</h2>${r.current.length ? r.current.map((t) => `<div class="otask"><b>${esc(t.title || '')}</b> <span class="pill">${esc(TASK_ST[t.status] || t.status)}</span> <span class="muted">${ago(t.created_at)}</span>${t.status === 'bilgi_bekliyor' ? ' · <a href="#/office">Masada tamamla</a>' : ''}</div>`).join('') : '<p class="muted">Şu an üzerinde iş yok.</p>'}
      ${r.approvals.length ? `<h2 class="osec">Onayını bekleyenler</h2>${r.approvals.map(apprHtml).join('')}` : ''}
      <h2 class="osec">Geçmiş işleri</h2>${r.history.length ? r.history.map((t) => `<details class="ocmd" ontoggle="A.agTask(this,${t.id})"><summary><span class="ocmdt">${esc(t.title || '')}</span><span class="ocmdm"><span class="pill ${t.status === 'hata' ? 'bad' : ''}">${esc(TASK_ST[t.status] || t.status)}</span>${t.score != null ? `<span class="pill">CEO ${t.score}</span>` : ''}<span class="muted">${ago(t.created_at)}${t.tokens ? ' · ' + tok(t.tokens) + ' token · ' + usd(t.cost_usd) : ''}</span></span></summary><div class="ocmdb muted">Yükleniyor…</div></details>`).join('') : '<p class="muted">Henüz iş yapmadı.</p>'}
      ${r.audits?.length ? `<h2 class="osec">Son denetimleri</h2>${r.audits.map((d) => `<details class="ocmd"><summary><span class="ocmdt">${esc(d.komut || '')}</span><span class="ocmdm muted">${ago(d.at)}</span></summary><div class="ocmdb">${auditHtml(d)}</div></details>`).join('')}` : ''}
    </section>
    <section>
      <h2 class="osec">Geliştiği alanlar</h2>${items(r.guclu, 'İş yaptıkça burada görünür.')}
      <h2 class="osec">Eksik kaldığı alanlar</h2>${items(r.eksik, 'CEO denetimi ve senin retlerinden çıkar.')}
      <h2 class="osec">Öğrendiği kurallar</h2><p class="muted" style="margin-top:-4px">Her işte uygular. CEO denetimden, sen retlerinden ve buradan ekleyebilirsin.</p>
      ${r.lessons.length ? `<ul class="agl">${r.lessons.map((l) => `<li>${esc(l.text)} <small class="muted">${l.source === 'ceo' ? 'CEO' : 'sen'}</small> <button class="btn s ghost" onclick="A.agLessonDel(${l.id})" aria-label="Kuralı sil">×</button></li>`).join('')}</ul>` : ''}
      <form class="row" onsubmit="A.agLesson(event,'${esc(a.key)}')"><input name="t" class="grow" placeholder="Yeni kural: örn. Mail taslaklarını “Merhaba” ile başlat" maxlength="300"><button class="btn s">Ekle</button></form>
      <h2 class="osec">Sorumlulukları</h2><ul class="agl">${a.sorumluluk.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      ${a.devraldi.length ? `<p class="muted"><b>Devraldığı işler:</b> ${a.devraldi.map(esc).join(' · ')}</p>` : ''}
      <h2 class="osec">Erişebildiği veriler</h2><div class="row">${a.kapsam.map((k) => `<span class="pill">${esc(AG_KAPSAM[k] || k)}</span>`).join('')}${a.maliyet ? '<span class="pill">Alış ve maliyet</span>' : ''}</div>
      <p class="muted" style="margin-top:8px"><b>Yetki:</b> analiz, liste, taslak ve rapor kendiliğinden; mail, mesaj, görev ve fatura senin onayınla; ödeme, imza, silme ve yetki değişikliği yalnızca sende.</p>
    </section></div>`);
  if (r.current.some((t) => t.status === 'calisiyor' || t.status === 'sirada')) { clearTimeout(OFT); OFT = setTimeout(() => ROUTE_PAGE.page === 'office' && ROUTE_PAGE.id === key && route(), 3500); }
}
A.agTask = async (el, id) => { if (!el.open || el.dataset.loaded) return; const t = await api('/agents/tasks/' + id, { keep: true }); el.dataset.loaded = 1; const b = el.querySelector('.ocmdb'); b.classList.remove('muted');
  b.innerHTML = `${t.command ? `<p class="muted" style="margin:0 0 6px">Komut: “${esc(t.command.text)}”</p>` : ''}${t.kind === 'is' && typeof t.instruction === 'string' ? `<p class="muted">Talimat: ${esc(t.instruction)}</p>` : ''}${t.error ? `<p class="terr">${esc(t.error)}</p>` : ''}
    ${t.kind === 'denetim' ? auditHtml(t.output) : t.kind === 'yonlendirme' ? `<p>${esc(t.output?.anlasilan || '')}</p><div class="row">${(t.output?.gorevler || []).map((g) => agChip(g.ajan)).join('')}</div>` : t.kind === 'is' ? agOutHtml(t.output) : `<p>${esc(t.output?.ozet || '')}</p>`}
    ${t.ceo_note ? `<p class="oceonote">👑 ${esc(t.ceo_note)}</p>` : ''}${t.approvals.length ? `<p class="muted">${t.approvals.map((x) => `${esc(x.title)}: ${x.status === 'bekliyor' ? 'bekliyor' : x.status === 'onaylandi' ? 'onaylandı' : 'reddedildi'}`).join(' · ')}</p>` : ''}`; };
A.agGive = async (e, key) => { e.preventDefault(); const q = e.target.q.value.trim(); if (!q) return; const b = e.target.querySelector('button'); b.disabled = true; try { await api('/agents/commands', { body: { text: q, agent: key } }); toast('Görev verildi'); route(); } finally { b.disabled = false; } };
A.agLesson = async (e, key) => { e.preventDefault(); const t = e.target.t.value.trim(); if (!t) return; await api(`/agents/${key}/lessons`, { body: { text: t } }); toast('Kural eklendi'); route(); };
A.agLessonDel = async (id) => { await api('/agents/lessons/' + id, { method: 'DELETE' }); route(); };

// ---------- Sanal Yönetim sekmeleri: Gelen kutusu (Instagram), Müşteri bulma (Aras), LinkedIn (Mia) ----------
const OF_TABS = [['', 'Masa'], ['inbox', 'Gelen kutusu'], ['prospects', 'Müşteri bulma'], ['linkedin', 'LinkedIn planı']];
let OFC = null; // sayaçlar
function officeTabs(cur) {
  const badge = (k) => (k === 'inbox' && OFC?.unread ? ` <span class="pill">${OFC.unread}</span>` : k === 'prospects' && OFC?.prospects_reply ? ` <span class="pill">${OFC.prospects_reply}</span>` : '');
  return `<div class="tabs oftabs" role="navigation" aria-label="Sanal Yönetim">${OF_TABS.map(([k, l]) => `<a href="#/office${k ? '/' + k : ''}" class="${k === cur ? 'on' : ''}" ${k === cur ? 'aria-current="page"' : ''}>${l}${badge(k)}</a>`).join('')}</div>`;
}
const ofCounts = async () => { try { OFC = await api('/social/counts', { keep: true }); } catch { OFC = null; } };
const hhmm = (min) => (min >= 60 ? `${Math.floor(min / 60)} sa ${min % 60} dk` : `${min} dk`);
function winHtml(w) {
  if (!w) return '<span class="muted">Kişi henüz yazmadı: Instagram ilk mesaja izin vermez</span>';
  if (w.std_left_min > 0) return `<span class="win ok">Cevap süresi: ${hhmm(w.std_left_min)} kaldı</span>`;
  if (w.tag_left_h > 0) return `<span class="win wait" title="24 saat geçti; Meta’nın insan temsilci etiketiyle 7 güne kadar cevap verilebilir">24 saat geçti · ${w.tag_left_h} sa içinde insan temsilci etiketiyle</span>`;
  return '<span class="win err">Süre doldu: Instagram uygulamasından yaz</span>';
}
const IG_TUR = { marka_talebi: 'Marka talebi', influencer_basvurusu: 'Influencer başvurusu', musteri: 'Müşteri', is_birligi: 'İş birliği', soru: 'Soru', spam: 'Spam', diger: 'Diğer' };

async function inboxPage(threadId) {
  const [r] = await Promise.all([api('/social/inbox'), ofCounts()]);
  const th = threadId ? await api('/social/inbox/' + threadId) : null;
  const setup = !r.connected ? '<div class="warn">Meta bağlı değil: Ayarlar › Entegrasyonlar › “Meta’ya bağlan”.</div>'
    : r.missing.length ? `<div class="warn"><b>Instagram mesajları için Meta izni gerekiyor.</b> Uygulamaya ${r.missing.map((x) => `<code>${esc(x)}</code>`).join(' ve ')} eklenmeli ve Meta incelemesinden (App Review) geçmeli; sonra Entegrasyonlar’dan “Yeniden bağlan” ve Instagram’da Ayarlar › Mesajlar › Bağlı araçlar açık olmalı. O zamana kadar eşitleme izin hatası verir.</div>` : '';
  shell('office', `<div class="row"><h1 class="grow" style="margin:0">Sanal Yönetim</h1></div>${officeTabs('inbox')}${setup}
  <div class="row ibar"><span class="muted grow">${r.ig_username ? '@' + esc(r.ig_username) + ' · ' : ''}Son eşitleme: ${r.settings.last_sync_at ? ago(r.settings.last_sync_at) : 'hiç'}${r.settings.last_error ? ` · <span class="terr">${esc(r.settings.last_error)}</span>` : ''}</span>
    <label class="muted ck"><input type="checkbox" ${r.settings.auto_draft ? 'checked' : ''} onchange="A.ibAuto(this.checked)"> Ece gelen mesajlara cevap taslağı hazırlasın</label>
    <button class="btn s" onclick="A.ibSync(this)" ${r.connected ? '' : 'disabled'}>↻ Eşitle</button></div>
  <p class="muted" style="margin:0 0 12px">Instagram yalnızca sana yazan kişiye cevap verdirir: son mesajından sonraki 24 saat içinde, insan temsilci etiketiyle 7 güne kadar. Taslakları sen onaylamadan hiçbir mesaj gitmez${r.settings.auto_reply_inf ? '; yalnız aşağıdaki influencer başvurusu cevabı kendiliğinden gider' : ''}.</p>
  <details class="card iauto" ${r.settings.auto_reply_inf ? '' : 'open'} style="margin:0 0 12px"><summary><b>Influencer başvurularına otomatik cevap</b> · ${r.settings.auto_reply_inf ? `<span class="pill">Açık${r.settings.auto_reply_since ? ' · ' + esc(new Date(r.settings.auto_reply_since).toLocaleDateString('tr-TR')) + '’den beri' : ''}</span>` : '<span class="pill wait">Kapalı</span>'}${r.settings.auto_replied ? ` <span class="muted">${r.settings.auto_replied} kişiye gönderildi</span>` : ''}</summary>
    <p class="muted" style="margin:6px 0">Açıkken, sana <b>ilk kez</b> yazan ve mesajı influencer başvurusu olan kişiye (${r.ai ? 'Ece mesajı okuyup sınıflar; emin değilse göndermez' : 'yapay zekâ anahtarı yok: “influencer, içerik üreticisi, iş birliği yapmak istiyorum” gibi kelimelerle tanınır'}) aşağıdaki mesaj kişi başına bir kez, kendiliğinden gider. Açtığın andan önceki konuşmalara, havuzdaki influencerlara, müşteri adaylarına, markalara ve senin daha önce yazdığın konuşmalara gitmez. Diğer mesajlarda Ece yine yalnız taslak hazırlar.</p>
    <textarea id="iaText" rows="4" maxlength="1000" style="width:100%">${esc(r.settings.auto_reply_text)}</textarea>
    <div class="row" style="margin:6px 0 0"><button class="btn s" onclick="A.iaSave(this)">Metni kaydet</button><span class="grow"></span>${r.settings.auto_reply_inf ? '<button class="btn s" onclick="A.iaToggle(false,this)">Kapat</button>' : `<button class="btn p s" onclick="A.iaToggle(true,this)" ${r.connected && !r.missing.length ? '' : 'disabled'}>Aç</button>`}</div></details>
  <div class="ibox"><aside class="ilist" aria-label="Konuşmalar">${r.threads.length ? r.threads.map((t) => `<a href="#/office/inbox/${t.id}" class="ithr ${t.unread ? 'unread' : ''} ${th?.thread.id === t.id ? 'on' : ''}">
      <b>@${esc(t.username || 'kişi')}</b>${t.label ? `<span class="pill">${esc(IG_TUR[t.label] || t.label)}</span>` : ''}${t.pending ? '<span class="pill wait">Taslak hazır</span>' : ''}${t.auto_replied_at ? '<span class="pill" title="Başvuru formu otomatik gönderildi">Oto. cevap</span>' : ''}${t.prospect_id ? '<span class="pill">Aday</span>' : ''}
      <small>${t.last_from_me ? 'Sen: ' : ''}${esc(t.last_text || '')}</small><small class="muted">${ago(t.last_at)}</small></a>`).join('') : '<p class="muted">Henüz konuşma yok.</p>'}</aside>
    <section class="iview">${th ? threadHtml(th) : '<p class="muted">Soldan bir konuşma seç.</p>'}</section></div>
  <h2 class="osec">Yorumlar <span class="muted" style="font-weight:400;font-size:13px">son paylaşımlarına gelen; iş/fiyat soranlar üstte</span></h2>
  ${r.comments.length ? `<div class="icoms">${r.comments.map(commentHtml).join('')}</div>` : '<p class="muted">Yorum yok ya da yorumlar için izin henüz verilmedi.</p>'}`);
  if (th) { const box = $('.imsgs'); if (box) box.scrollTop = box.scrollHeight; }
}
function threadHtml(d) {
  const t = d.thread;
  return `<div class="row" style="margin:0 0 6px"><b class="grow">@${esc(t.username || 'kişi')}${t.name ? ' · ' + esc(t.name) : ''}</b>${d.prospect ? `<a class="pill" href="#/office/prospects">Müşteri adayı: ${esc(d.prospect.status)}</a>` : ''}${t.influencer_id ? `<a class="pill" href="#/influencer/${t.influencer_id}">Havuzda</a>` : ''}
    <a class="btn s" href="https://ig.me/m/${encodeURIComponent(t.username || '')}" target="_blank" rel="noopener">Instagram’da aç ↗</a></div>
  ${t.summary ? `<p class="muted" style="margin:0 0 6px">Ece: ${esc(t.summary)}</p>` : ''}
  <div class="imsgs">${d.messages.map((m) => `<div class="imsg ${m.from_me ? 'me' : ''}"><p>${esc(m.text || '')}${m.attachments?.length ? `${m.text ? '<br>' : ''}${m.attachments.map((a) => a.url ? `<a href="${safeUrl(a.url)}" target="_blank" rel="noopener">[${esc(a.type)}]</a>` : `[${esc(a.type)}]`).join(' ')}` : ''}</p><small>${new Date(m.created_at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></div>`).join('')}</div>
  <div class="iwin">${winHtml(t.window)}</div>
  <form class="icomp" onsubmit="A.ibSend(event,${t.id},${d.pending ? d.pending.id : 0})">
    ${d.pending ? `<p class="muted" style="margin:0 0 4px">Ece’nin taslağı${d.pending.payload.insan_gerekli ? ' — <b class="terr">dikkat: kendin bakmalısın</b>' : ''}. Düzenleyip gönderebilirsin.</p>` : ''}
    <textarea name="t" rows="3" maxlength="1000" placeholder="Cevabını yaz…">${esc(d.pending?.payload.cevap || '')}</textarea>
    <div class="row" style="justify-content:flex-end;margin:6px 0 0">${d.pending ? `<button type="button" class="btn s" onclick="A.ofReject(${d.pending.id},this)">Taslağı reddet</button>` : `<button type="button" class="btn s" onclick="A.ibDraft(${t.id},this)">Ece taslak yazsın</button>`}<button class="btn p">Gönder</button></div></form>`;
}
function commentHtml(k) {
  return `<article class="oappr ${k.lead ? 'ask' : ''}"><div class="row" style="margin:0"><b class="grow">@${esc(k.username || '')}</b>${k.lead ? '<span class="pill wait">İş/fiyat soruyor</span>' : ''}${k.replied_at ? '<span class="pill">Cevaplandı</span>' : ''}<span class="muted">${ago(k.created_at)}</span>${k.permalink ? `<a class="muted" href="${safeUrl(k.permalink)}" target="_blank" rel="noopener">paylaşım ↗</a>` : ''}</div>
    <p style="margin:6px 0">“${esc(k.text || '')}”</p>${k.replied_at ? `<p class="muted">Özel cevap: ${esc(k.reply_text || '')}</p>` : k.can_reply ? `<form class="row" onsubmit="A.ibComment(event,${k.id},${k.pending || 0})"><textarea name="t" class="grow" rows="2" maxlength="1000" placeholder="Özel mesajla cevap…">${esc(k.pending_text || '')}</textarea><button class="btn p s">DM ile cevapla</button></form>` : '<p class="muted">7 gün geçti; özel cevap verilemez.</p>'}</article>`;
}
A.iaSave = async (b) => { b.disabled = true; try { await api('/social/settings', { method: 'PUT', body: { auto_reply_text: $('#iaText').value } }); toast('Otomatik cevap metni kaydedildi'); } finally { b.disabled = false; } };
A.iaToggle = async (on, b) => {
  const text = $('#iaText').value.trim();
  if (on && !confirm(`Bundan sonra sana ilk kez yazan influencerlara Instagram’dan kendiliğinden şu mesaj gidecek:\n\n${text}\n\nAçılsın mı?`)) return;
  b.disabled = true; try { await api('/social/settings', { method: 'PUT', body: on ? { auto_reply_text: text, auto_reply_inf: true } : { auto_reply_inf: false } }); toast(on ? 'Otomatik influencer cevabı açık' : 'Otomatik influencer cevabı kapalı'); route(); } finally { b.disabled = false; }
};
A.ibAuto = async (v) => { await api('/social/settings', { method: 'PUT', body: { auto_draft: v } }); toast(v ? 'Ece taslak hazırlayacak' : 'Otomatik taslak kapalı'); };
A.ibSync = async (b) => { b.disabled = true; try { const r = await api('/social/inbox/sync', { body: {} }); toast(r.busy ? 'Eşitleme sürüyor' : `${r.new_messages} yeni mesaj, ${r.comments} yeni yorum${r.auto_replied ? `, ${r.auto_replied} otomatik başvuru cevabı` : ''}${r.drafted ? `, ${r.drafted} taslak` : ''}`); if (r.warnings?.length) toast(r.warnings[0], 7000); route(); } finally { b.disabled = false; } };
A.ibDraft = async (id, b) => { b.disabled = true; try { await api(`/social/inbox/${id}/draft`, { body: {} }); toast('Ece taslağı hazırladı'); route(); } finally { b.disabled = false; } };
A.ibSend = async (e, id, apprId) => {
  e.preventDefault(); const text = e.target.t.value.trim(); if (!text) return; const b = e.target.querySelector('.btn.p');
  if (!confirm(`@ hesabına Instagram’dan şu mesaj gidecek:\n\n${text}\n\nGönderilsin mi?`)) return;
  b.disabled = true;
  try { if (apprId) await api(`/agents/approvals/${apprId}/approve`, { body: { text } }); else await api(`/social/inbox/${id}/send`, { body: { text } }); toast('Gönderildi'); route(); } finally { b.disabled = false; }
};
A.ibComment = async (e, rowId, apprId) => {
  e.preventDefault(); const text = e.target.t.value.trim(); if (!text) return; if (!confirm(`Bu yoruma Instagram’dan özel mesajla şu cevap gidecek:\n\n${text}\n\nGönderilsin mi?`)) return;
  const b = e.target.querySelector('button'); b.disabled = true;
  try { if (apprId) await api(`/agents/approvals/${apprId}/approve`, { body: { text } }); else await api(`/social/comments/${rowId}/reply`, { body: { text } }); toast('Gönderildi'); route(); } finally { b.disabled = false; }
};

// Müşteri bulma
const PR_ST = { yeni: 'Aday', hazir: 'Mesaj hazır', gonderildi: 'Gönderildi', cevap: 'Cevap geldi', olumlu: 'Olumlu', olumsuz: 'Olumsuz', istemiyor: 'İletişim istemiyor', markaya_eklendi: 'Markaya eklendi' };
const PR_SRC = { havuz: 'Influencer iş birlikleri', izleme: 'İzlenen profiller', elle: 'Elle', web: 'Web araması' };
async function prospectsPage(_x, _y, qs) {
  const st = new URLSearchParams(qs || '').get('durum') || '';
  const [r] = await Promise.all([api('/social/prospects' + (st ? '?status=' + encodeURIComponent(st) : '')), ofCounts()]); window._pr = r;
  const chip = (k, l) => `<a href="#/office/prospects${k ? '?durum=' + k : ''}" class="pill ${st === k ? 'on' : ''}">${l}${k && r.counts[k] ? ' ' + r.counts[k] : ''}</a>`;
  shell('office', `<div class="row"><h1 class="grow" style="margin:0">Sanal Yönetim</h1></div>${officeTabs('prospects')}
  <p class="muted" style="margin:0 0 10px">Aras aday markaları bulur, puanlar ve her birine özel ilk mesajı yazar. Instagram ilk mesajın panelden atılmasına izin vermediği için DM’i sen gönderirsin (kopyala → Instagram’da aç); e-postayı tek tek onaylayıp Gmail’den yollarsın. Toplu/otomatik gönderim yok: spam sayılır ve hesabı riske atar.</p>
  <div class="prfind">
    <div class="card"><b>Panelden bul</b><p class="muted">Havuzdaki influencerların iş birliği yaptığı markalar ve izlediğin profiller (müşterin olmayanlar).</p>
      <div class="row"><button class="btn s" onclick="A.prDisc('havuz',this)">Influencer iş birliklerinden</button><button class="btn s" onclick="A.prDisc('izleme',this)">İzlenen profillerden</button></div></div>
    <div class="card"><b>Web’de ara${r.web ? '' : ' <span class="muted">(Claude bağlantısı gerekir)</span>'}</b><form onsubmit="A.prWeb(event)" class="row"><input name="q" class="grow" placeholder="Örn. Kadıköy’de son 3 ayda açılan kafe ve restoranlar" ${r.web ? '' : 'disabled'}><select name="n" aria-label="Aday sayısı">${[5, 10, 15].map((n) => `<option ${n === 10 ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="btn s" ${r.web ? '' : 'disabled'}>Ara</button></form><p class="muted" style="margin:4px 0 0">Bir arama yaklaşık $0,10–0,20.</p></div>
    <div class="card"><b>Elle ekle</b><form onsubmit="A.prAdd(event)"><textarea name="t" rows="2" placeholder="@kullanici, instagram.com/marka ya da “Marka Adı https://site.com info@site.com” — her satıra bir tane"></textarea><button class="btn s">Ekle</button></form></div>
  </div>
  <div class="row prbar"><div class="grow row" style="margin:0;gap:6px">${chip('', 'Aktif')}${['yeni', 'hazir', 'gonderildi', 'cevap', 'olumlu', 'olumsuz', 'istemiyor', 'markaya_eklendi'].map((k) => chip(k, PR_ST[k])).join('')}</div>
    <button class="btn s" onclick="A.prMsgSel(this)" ${r.ai ? '' : 'disabled'}>Seçilenlere mesaj yaz</button><button class="btn s" onclick="A.prReplies(this)">Cevapları kontrol et</button></div>
  <p class="muted" style="margin:4px 0 10px">Gmail: ${r.gmail?.connected ? `${esc(r.gmail.email)}${r.gmail.can_send ? '' : ' (gönderme izni yok)'}` : 'bağlı değil'} · Bugün gönderilen ilk iletişim e-postası: ${r.mail_today}/${r.mail_cap}</p>
  ${r.rows.length ? r.rows.map(prHtml).join('') : '<p class="muted">Bu filtrede aday yok.</p>'}`);
}
function prHtml(p) {
  const ig = p.ig_handle ? `<a href="https://www.instagram.com/${encodeURIComponent(p.ig_handle)}/" target="_blank" rel="noopener">@${esc(p.ig_handle)}</a>` : '';
  const sc = p.score ?? 0;
  return `<details class="prc" ${p.status === 'cevap' || p.follow_due ? 'open' : ''}><summary><input type="checkbox" class="prsel" value="${p.id}" onclick="event.stopPropagation()" aria-label="Seç">
    <span class="prs ${sc >= 70 ? 'hi' : sc >= 50 ? 'mid' : ''}" title="${esc(p.score_notes || '')}">${sc}</span>
    <span class="grow"><b>${esc(p.name || p.ig_handle)}</b> ${ig} <span class="pill">${esc(PR_ST[p.status] || p.status)}</span>${p.follow_due ? ' <span class="pill wait">Takip zamanı</span>' : ''}
      <br><small class="muted">${esc(PR_SRC[p.source] || p.source || '')}${p.source_note ? ' · ' + esc(p.source_note) : ''}${p.followers != null ? ` · ${numf(p.followers)} takipçi` : ''}${p.posts_30d != null ? ` · 30 günde ${p.posts_30d} paylaşım` : ''}${p.enrich_error ? ` · <span title="${esc(p.enrich_error)}">Instagram verisi alınamadı</span>` : ''}</small></span></summary>
  <div class="prb">
    ${p.bio ? `<p class="muted">${esc(p.bio)}</p>` : ''}${p.reason ? `<p><b>Neden:</b> ${esc(p.reason)}</p>` : ''}${p.idea ? `<p><b>Fikir:</b> ${esc(p.idea)}</p>` : ''}
    <div class="row" style="margin:6px 0">${p.website ? `<a href="${safeUrl(p.website)}" target="_blank" rel="noopener">${esc(p.website.replace(/^https?:\/\//, '').slice(0, 40))} ↗</a>` : ''}
      <label class="muted">Durum <select onchange="A.prSet(${p.id},{status:this.value})">${Object.entries(PR_ST).map(([k, l]) => `<option value="${k}" ${k === p.status ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <button class="btn s" onclick="A.prMsg(${p.id},this,${p.follow_due ? 'true' : 'false'})">${p.dm_text ? (p.follow_due ? 'Takip mesajı yaz' : 'Mesajı yeniden yaz') : 'Aras mesaj yazsın'}</button>
      ${p.ig_handle ? `<button class="btn s" onclick="A.prEnrich(${p.id},this)">↻ Instagram verisi</button>` : ''}
      ${p.brand_id ? `<a class="btn s" href="#/brand/${p.brand_id}">Marka ›</a>` : `<button class="btn s" onclick="A.prBrand(${p.id})">Markalara ekle</button>`}<button class="btn s ghost" onclick="A.prDel(${p.id})" aria-label="Adayı sil">Sil</button></div>
    ${p.dm_text || p.mail_body ? `<div class="prmsg">
      ${p.ig_handle ? `<div><b>Instagram mesajı</b><textarea id="prdm${p.id}" rows="4" maxlength="1000">${esc(p.dm_text || '')}</textarea>
        <div class="row" style="justify-content:flex-end;margin:4px 0 0"><button class="btn s" onclick="A.prSave(${p.id})">Kaydet</button><button class="btn p s" onclick="A.prIg(${p.id},'${esc(p.ig_handle)}')">Kopyala ve Instagram’da aç</button><button class="btn s" onclick="A.prSent(${p.id},this)">Gönderdim</button></div></div>` : ''}
      <div><b>E-posta</b><input id="prto${p.id}" type="email" placeholder="alici@marka.com" value="${esc(p.email || '')}" aria-label="Alıcı"><input id="prsu${p.id}" value="${esc(p.mail_subject || '')}" aria-label="Konu" placeholder="Konu"><textarea id="prmb${p.id}" rows="8">${esc(p.mail_body || '')}</textarea>
        <div class="row" style="justify-content:flex-end;margin:4px 0 0"><button class="btn s" onclick="A.prSave(${p.id})">Kaydet</button><button class="btn p s" onclick="A.prMail(${p.id},this,${p.follow_due ? 'true' : 'false'})">Gmail ile gönder</button></div></div></div>` : ''}
    ${p.events.length ? `<p class="muted" style="font-size:12px;margin:6px 0 0">${p.events.map((e) => `${ago(e.at)}: ${esc(e.detail || e.kind)}`).join(' · ')}</p>` : ''}
  </div></details>`;
}
A.prDisc = async (src, b) => { b.disabled = true; try { const r = await api('/social/prospects/discover', { body: { source: src } }); toast(`${r.added} yeni aday${r.enriched ? `, ${r.enriched} tanesinin Instagram verisi çekildi` : ''}`); route(); } finally { b.disabled = false; } };
A.prWeb = async (e) => { e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; toast('Aras web’de arıyor; bir dakika sürebilir…'); try { const r = await api('/social/prospects/web', { body: { query: e.target.q.value, count: +e.target.n.value } }); toast(`${r.found} işletme bulundu, ${r.added} yeni aday eklendi`); route(); } finally { b.disabled = false; } };
A.prAdd = async (e) => { e.preventDefault(); const r = await api('/social/prospects', { body: { items: e.target.t.value } }); toast(`${r.added} eklendi${r.skipped ? `, ${r.skipped} zaten var/müşteri` : ''}`); route(); };
A.prMsg = async (id, b, fu) => { b.disabled = true; try { await api(`/social/prospects/${id}/message`, { body: { follow_up: fu } }); toast('Aras mesajı yazdı'); route(); } finally { b.disabled = false; } };
A.prMsgSel = async (b) => { const ids = [...document.querySelectorAll('.prsel:checked')].map((x) => +x.value); if (!ids.length) return toast('Önce aday seç'); if (ids.length > 8) return toast('En çok 8 aday seç'); b.disabled = true; toast('Aras yazıyor…'); try { const r = await api('/social/prospects/messages', { body: { ids } }); toast(`${r.ok} mesaj hazır${r.errors.length ? ' · ' + r.errors[0] : ''}`); route(); } finally { b.disabled = false; } };
A.prEnrich = async (id, b) => { b.disabled = true; try { await api(`/social/prospects/${id}/enrich`, { body: {} }); route(); } finally { b.disabled = false; } };
A.prSet = async (id, f) => { await api('/social/prospects/' + id, { method: 'PUT', body: f }); toast('Kaydedildi'); route(); };
A.prSave = async (id) => { const f = {}; if ($('#prdm' + id)) f.dm_text = $('#prdm' + id).value; if ($('#prmb' + id)) { f.mail_body = $('#prmb' + id).value; f.mail_subject = $('#prsu' + id).value; f.email = $('#prto' + id).value.trim(); } await api('/social/prospects/' + id, { method: 'PUT', body: f }); toast('Kaydedildi'); };
A.prIg = async (id, h) => { const t = $('#prdm' + id).value; try { await navigator.clipboard.writeText(t); toast('Mesaj kopyalandı; Instagram’da yapıştırıp gönder, sonra “Gönderdim”e bas', 6000); } catch { toast('Kopyalanamadı; metni elle kopyala'); } window.open('https://ig.me/m/' + encodeURIComponent(h), '_blank', 'noopener'); };
A.prSent = async (id, b) => { b.disabled = true; await api(`/social/prospects/${id}/sent`, { body: {} }); toast('Gönderildi olarak işaretlendi'); route(); };
A.prMail = async (id, b, fu) => {
  const to = $('#prto' + id).value.trim(), subject = $('#prsu' + id).value, body = $('#prmb' + id).value;
  if (!confirm(`Gmail’den şu adrese e-posta gidecek: ${to}\nKonu: ${subject}\n\nGönderilsin mi?`)) return;
  b.disabled = true; try { await api(`/social/prospects/${id}/mail`, { body: { to, subject, body, follow_up: fu } }); toast('E-posta gönderildi'); route(); } finally { b.disabled = false; }
};
A.prReplies = async (b) => { b.disabled = true; try { const r = await api('/social/prospects/check-replies', { body: {} }); toast(`${r.checked} e-posta kontrol edildi, ${r.found} cevap`); route(); } finally { b.disabled = false; } };
A.prBrand = async (id) => { const r = await api(`/social/prospects/${id}/to-brand`, { body: {} }); toast('Markalara eklendi'); location.hash = '#/brand/' + r.brand_id; };
A.prDel = async (id) => { if (!confirm('Aday listeden silinsin mi?')) return; await api('/social/prospects/' + id, { method: 'DELETE' }); route(); };

// LinkedIn planı
const LI_TUR = { vaka: 'Vaka', ipucu: 'İpucu', sektor: 'Sektör', ekip: 'Ekip', duyuru: 'Duyuru', davet: 'Davet' };
const LI_ST = { taslak: 'Taslak', onaylandi: 'Onaylandı', paylasildi: 'Paylaşıldı' };
async function linkedinPage() {
  const [r] = await Promise.all([api('/social/linkedin'), ofCounts()]);
  shell('office', `<div class="row"><h1 class="grow" style="margin:0">Sanal Yönetim</h1></div>${officeTabs('linkedin')}
  <p class="muted" style="margin:0 0 10px">Mia, panel verisinden (gönderilmiş raporlar, kampanyalar) LinkedIn paylaşım takvimi hazırlar. LinkedIn panelden paylaşıma izin vermediği için metni kopyalayıp LinkedIn’de paylaşırsın. Müşteri adı geçen vakalarda önce markanın iznini al.</p>
  <form class="row card" onsubmit="A.liGen(event)" style="padding:12px"><label>Paylaşım sayısı <select name="n">${[4, 6, 8, 12].map((n) => `<option ${n === 6 ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Başlangıç <input type="date" name="s" value="${new Date(Date.now() + 864e5).toISOString().slice(0, 10)}"></label><button class="btn p" ${r.ai ? '' : 'disabled'}>Mia plan hazırlasın</button></form>
  ${r.posts.length ? r.posts.map((p) => `<article class="oappr lip ${p.status === 'paylasildi' ? 'done' : ''}"><div class="row" style="margin:0"><input type="date" id="lid${p.id}" value="${esc(p.planned_date || '')}" aria-label="Tarih"><span class="pill">${esc(LI_TUR[p.kind] || p.kind || '')}</span><input id="lit${p.id}" class="grow" value="${esc(p.title || '')}" aria-label="Başlık">
      <select onchange="A.liSet(${p.id},{status:this.value})" aria-label="Durum">${Object.entries(LI_ST).map(([k, l]) => `<option value="${k}" ${k === p.status ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <textarea id="lib${p.id}" rows="7">${esc(p.body || '')}</textarea>
    ${p.note ? `<p class="warn" style="margin:6px 0">${esc(p.note)}</p>` : ''}${p.basis ? `<p class="muted" style="margin:4px 0">Dayanak: ${esc(p.basis)}</p>` : ''}${p.url ? `<p style="margin:4px 0"><a href="${safeUrl(p.url)}" target="_blank" rel="noopener">Paylaşım ↗</a></p>` : ''}
    <div class="row" style="justify-content:flex-end;margin:6px 0 0"><button class="btn s ghost" onclick="A.liDel(${p.id})">Sil</button><button class="btn s" onclick="A.liSave(${p.id})">Kaydet</button><button class="btn s" onclick="A.liShare(${p.id})">Kopyala ve LinkedIn’de aç</button><button class="btn p s" onclick="A.liDone(${p.id})">Paylaşıldı</button></div></article>`).join('') : '<p class="muted">Henüz plan yok.</p>'}`);
}
A.liGen = async (e) => { e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; toast('Mia yazıyor…'); try { const r = await api('/social/linkedin/generate', { body: { count: +e.target.n.value, start: e.target.s.value } }); toast(`${r.added} paylaşım eklendi`); route(); } finally { b.disabled = false; } };
A.liSave = async (id) => { await api('/social/linkedin/' + id, { method: 'PUT', body: { title: $('#lit' + id).value, body: $('#lib' + id).value, planned_date: $('#lid' + id).value } }); toast('Kaydedildi'); };
A.liSet = async (id, f) => { await api('/social/linkedin/' + id, { method: 'PUT', body: f }); route(); };
A.liShare = async (id) => { const t = $('#lib' + id).value; try { await navigator.clipboard.writeText(t); toast('Metin kopyalandı; LinkedIn’de yapıştır', 5000); } catch { toast('Kopyalanamadı'); } window.open('https://www.linkedin.com/feed/?shareActive=true&text=' + encodeURIComponent(t.slice(0, 2800)), '_blank', 'noopener'); };
A.liDone = async (id) => { const url = prompt('Paylaşımın bağlantısı (isteğe bağlı):', ''); if (url === null) return; await api('/social/linkedin/' + id, { method: 'PUT', body: { status: 'paylasildi', url: url.trim() } }); route(); };
A.liDel = async (id) => { if (!confirm('Paylaşım silinsin mi?')) return; await api('/social/linkedin/' + id, { method: 'DELETE' }); route(); };

boot().catch(() => {});
