'use strict';
/* ===== Konstanten ===== */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const SPECIES = {
  'Raubfische': ['Barsch', 'Zander', 'Hecht'],
  'Brandenburger Friedfische': ['Rotauge', 'Rotfeder', 'Brassen (Blei)', 'Güster', 'Schleie', 'Karpfen', 'Ukelei', 'Döbel', 'Aland'],
  'Ostsee': ['Dorsch', 'Meerforelle', 'Steinbutt', 'Flunder', 'Scholle', 'Hering', 'Hornhecht', 'Aal'],
  'Mittelmeer': ['Wolfsbarsch', 'Dorade', 'Makrele', 'Bonito/Thunfisch', 'Zahnbrasse', 'Meeräsche']
};
const DIRS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
const LIGHTS = ['Sonne', 'Leicht bewölkt', 'Bedeckt', 'Dämmerung', 'Nacht'];
const MOONS = ['Neumond', 'Zunehmende Sichel', 'Erstes Viertel', 'Zunehmender Mond', 'Vollmond', 'Abnehmender Mond', 'Letztes Viertel', 'Abnehmende Sichel'];
const LURES = ['Gummifisch', 'Wobbler', 'Blinker/Spinner', 'Jig/Rig', 'Naturköder', 'Pose/Grundmontage', 'Kunstköder sonstiges'];
const MOVES = ['Jiggen/Faulenzen', 'Gleichmäßig eingekurbelt', 'Getwitcht', 'Geschleppt', 'Statisch/Grund', 'Treibend'];
const PARTS = ['Morgen', 'Mittag', 'Nachmittag', 'Abend', 'Nacht'];
const COL = ['#3ddc97', '#f2b84b', '#4fc3f7', '#ef6f6c', '#b388ff', '#ffd54f', '#80cbc4', '#ff8a65', '#a5d6a7', '#f48fb1', '#90caf9', '#c5e1a5'];

/* ===== Helfer ===== */
const pad = n => String(n).padStart(2, '0');
const toLocal = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const fmtD = iso => new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const ym = iso => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const ymd = iso => { const d = new Date(iso); return `${ym(iso)}-${pad(d.getDate())}`; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const bft = kmh => [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118].filter(t => kmh >= t).length;
const u = (v, s) => v == null ? '' : `${v} ${s}`;
let tt; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2800); };
const fill = (el, arr, ph) => { el.innerHTML = (ph != null ? `<option value="">${esc(ph)}</option>` : '') + arr.map(o => Array.isArray(o) ? `<option value="${esc(o[0])}">${esc(o[1])}</option>` : `<option>${esc(o)}</option>`).join(''); };
function moonIdx(d) { const syn = 29.530588853, days = (d.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5; return Math.floor((((days % syn) + syn) % syn) / syn * 8 + .5) % 8; }
const windBft = c => c.windVal == null ? null : (c.windUnit === 'km/h' ? bft(c.windVal) : c.windVal);

/* ===== IndexedDB ===== */
let db, catches = [], favs = [];
const openDB = () => new Promise((res, rej) => {
  const r = indexedDB.open('catchafish', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('catches', { keyPath: 'id' }); r.result.createObjectStore('favs', { keyPath: 'id' }); };
  r.onsuccess = () => { db = r.result; res(); }; r.onerror = () => rej(r.error);
});
const tx = (s, m, f) => new Promise((res, rej) => { const t = db.transaction(s, m); const rq = f(t.objectStore(s)); t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
const dbAll = s => tx(s, 'readonly', st => st.getAll());
const dbPut = (s, o) => tx(s, 'readwrite', st => st.put(o));
const dbDel = (s, id) => tx(s, 'readwrite', st => st.delete(id));
const dbPutMany = (s, arr) => tx(s, 'readwrite', st => { arr.forEach(o => st.put(o)); });
async function reload() { catches = (await dbAll('catches')).sort((a, b) => new Date(b.dt) - new Date(a.dt)); favs = await dbAll('favs'); }

/* ===== Navigation ===== */
function show(v) {
  $$('.view').forEach(s => s.classList.toggle('active', s.id === 'v-' + v));
  $$('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if (v === 'new') refreshPlaces();
  if (v === 'list') renderList();
  if (v === 'stats') { buildFilters(readF()); renderFavs(); render(); }
  window.scrollTo(0, 0);
}
$$('nav button').forEach(b => b.onclick = () => show(b.dataset.v));

/* ===== Erfassung ===== */
const FIELDS = { place: 'place', wind: 'windVal', wunit: 'windUnit', wdir: 'windDir', airT: 'airT', waterT: 'waterT', light: 'light', moon: 'moon', size: 'size', depth: 'depth', lureCat: 'lureCat', lureSize: 'lureSize', lureWeight: 'lureWeight', lureMove: 'lureMove', lureNotes: 'lureNotes', notes: 'notes', lat: 'lat', lng: 'lng' };
const NUMK = new Set(['windVal', 'airT', 'waterT', 'size', 'depth', 'lureSize', 'lureWeight', 'lat', 'lng']);
const setHint = a => { $('#exifhint').textContent = a.join(' · '); };
let editing = null, photo = null, thumb = null, moonManual = false;

function initForm() {
  fill($('#wdir'), DIRS, '–'); fill($('#light'), LIGHTS, '–'); fill($('#moon'), MOONS);
  fill($('#lureCat'), LURES, '–'); fill($('#lureMove'), MOVES, '–');
  $('#species').innerHTML = '<option value="">– Fischart wählen –</option>' + Object.entries(SPECIES).map(([g, a]) => `<optgroup label="${esc(g)}">${a.map(s => `<option>${esc(s)}</option>`).join('')}</optgroup>`).join('');
  resetForm();
}
function setMoon() { const v = $('#dt').value; if (v) $('#moon').value = MOONS[moonIdx(new Date(v))]; }
function refreshPlaces() { $('#places').innerHTML = [...new Set(catches.map(c => c.place))].sort((a, b) => a.localeCompare(b, 'de')).map(p => `<option value="${esc(p)}">`).join(''); }
function showPrev() { $('#prev').hidden = !photo; if (photo) $('#pimg').src = photo; }
function resetForm() {
  $('#f').reset(); editing = null; photo = thumb = null; moonManual = false;
  $('#dt').value = toLocal(new Date()); setMoon(); showPrev();
  $('#ftitle').textContent = 'Neuer Fang'; $('#cancel').hidden = true; setHint([]);
}
function loadForm(c) {
  resetForm(); editing = c.id; photo = c.photo || null; thumb = c.thumb || null; moonManual = !!c.moonManual;
  for (const [id, k] of Object.entries(FIELDS)) $('#' + id).value = c[k] ?? '';
  if (!c.windUnit) $('#wunit').value = 'Bft';
  $('#dt').value = toLocal(new Date(c.dt));
  const known = Object.values(SPECIES).flat().includes(c.species);
  $('#species').value = known ? c.species : ''; $('#spfree').value = known ? '' : c.species;
  showPrev(); $('#ftitle').textContent = 'Fang bearbeiten'; $('#cancel').hidden = false;
}
function shrink(file, max, q) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas');
      cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); res(cv.toDataURL('image/jpeg', q));
    };
    img.onerror = rej; img.src = url;
  });
}
async function readExif(f) {
  // MUSS vor der Canvas-Komprimierung laufen, da Canvas alle Metadaten entfernt
  if (!window.exifr) return null;
  try {
    const ex = await exifr.parse(f) || {};
    if (typeof ex.latitude !== 'number' || typeof ex.longitude !== 'number') {
      const g = await exifr.gps(f).catch(() => null); if (g) { ex.latitude = g.latitude; ex.longitude = g.longitude; }
    }
    return ex;
  } catch { return null; }
}
async function pickPhoto(inp) {
  const f = inp.files[0]; if (!f) return;
  const ex = await readExif(f), hints = [];
  try { photo = await shrink(f, 1280, .72); thumb = await shrink(f, 260, .6); showPrev(); } catch { toast('Foto konnte nicht geladen werden'); inp.value = ''; return; }
  const d = ex && (ex.DateTimeOriginal || ex.CreateDate);
  if (d instanceof Date && !isNaN(d)) {
    $('#dt').value = toLocal(d); if (!moonManual) setMoon();
    hints.push('Datum/Uhrzeit aus Foto übernommen');
  }
  if (ex && typeof ex.latitude === 'number' && typeof ex.longitude === 'number' && isFinite(ex.latitude) && isFinite(ex.longitude)) {
    $('#lat').value = +ex.latitude.toFixed(6); $('#lng').value = +ex.longitude.toFixed(6);
    hints.push('GPS aus Foto übernommen');
  }
  setHint(hints); inp.value = '';
}
$('#gpsget').onclick = () => {
  if (!navigator.geolocation) { toast('Standortabfrage wird nicht unterstützt'); return; }
  toast('Standort wird ermittelt …');
  navigator.geolocation.getCurrentPosition(p => {
    $('#lat').value = +p.coords.latitude.toFixed(6); $('#lng').value = +p.coords.longitude.toFixed(6);
    setHint(['Aktueller GPS-Standort übernommen']); toast('Standort übernommen ✔');
  }, () => toast('Standort nicht verfügbar (Berechtigung/GPS prüfen)'), { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
};
$('#gpsdel').onclick = () => { $('#lat').value = ''; $('#lng').value = ''; setHint([]); toast('GPS-Daten entfernt'); };
$('#cam').onclick = () => $('#fcam').click(); $('#gal').onclick = () => $('#fgal').click();
$('#fcam').onchange = e => pickPhoto(e.target); $('#fgal').onchange = e => pickPhoto(e.target);
$('#pdel').onclick = () => { photo = thumb = null; showPrev(); };
$('#dt').onchange = () => { if (!moonManual) setMoon(); };
$('#moon').onchange = () => { moonManual = true; };
$('#moonauto').onclick = () => { moonManual = false; setMoon(); toast('Mondphase automatisch berechnet'); };
$('#cancel').onclick = () => { resetForm(); show('list'); };
$('#f').onsubmit = async e => {
  e.preventDefault();
  const sp = $('#spfree').value.trim() || $('#species').value;
  if (!sp) { toast('Bitte eine Fischart wählen'); return; }
  const old = editing ? catches.find(c => c.id === editing) : null;
  const c = { id: editing || uid(), created: old ? old.created : Date.now(), dt: new Date($('#dt').value).toISOString(), photo, thumb, species: sp, moonManual };
  for (const [id, k] of Object.entries(FIELDS)) {
    let v = $('#' + id).value; if (typeof v === 'string') v = v.trim();
    c[k] = NUMK.has(k) ? (v === '' || isNaN(parseFloat(v)) ? null : parseFloat(v)) : v;
  }
  if ((c.lat == null) !== (c.lng == null) || (c.lat != null && (Math.abs(c.lat) > 90 || Math.abs(c.lng) > 180))) { toast('GPS: Bitte lat (−90…90) und lng (−180…180) angeben oder beide leeren'); return; }
  try { await dbPut('catches', c); await reload(); toast('Fang gespeichert ✔'); resetForm(); show('list'); }
  catch { toast('Speichern fehlgeschlagen (Speicher voll?)'); }
};

/* ===== Fangliste ===== */
const uniq = k => [...new Set(catches.map(c => V[k].get(c)).filter(x => x != null))].sort((a, b) => String(a).localeCompare(String(b), 'de'));
function renderList() {
  const fl = (id, k, ph) => { const el = $(id), v = el.value, a = uniq(k); fill(el, a, ph); el.value = a.includes(v) ? v : ''; };
  fl('#lsp', 'species', 'Alle Arten'); fl('#lpl', 'place', 'Alle Orte'); fl('#llu', 'lureCat', 'Alle Köder');
  const q = $('#q').value.trim().toLowerCase(), sp = $('#lsp').value, pl = $('#lpl').value, lu = $('#llu').value;
  const from = $('#lfrom').value ? new Date($('#lfrom').value + 'T00:00:00') : null, to = $('#lto').value ? new Date($('#lto').value + 'T23:59:59') : null;
  const list = catches.filter(c => {
    const t = new Date(c.dt);
    if (sp && c.species !== sp) return false; if (pl && c.place !== pl) return false; if (lu && c.lureCat !== lu) return false;
    if (from && t < from) return false; if (to && t > to) return false;
    if (q && ![c.species, c.place, c.lureCat, c.lureMove, c.lureNotes, c.notes, c.light, c.moon, c.windDir].join(' ').toLowerCase().includes(q)) return false;
    return true;
  });
  $('#lcount').textContent = `${list.length} von ${catches.length} Fängen`;
  $('#items').innerHTML = list.length ? list.map(c => `<button class="item" data-id="${c.id}">
    ${c.thumb ? `<img class="thumb" src="${c.thumb}" alt="" loading="lazy">` : '<div class="thumb">🐟</div>'}
    <div><b>${esc(c.species)}${c.size != null ? ' · ' + c.size + ' cm' : ''}</b><small>📍 ${esc(c.place)}</small><small>🕒 ${fmtD(c.dt)}</small>
    <small>🎣 ${esc([c.lureCat, u(c.lureSize, 'cm')].filter(Boolean).join(' ') || '–')}</small></div></button>`).join('') : '<p class="mu">Keine Fänge gefunden.</p>';
}
['#q', '#lsp', '#lpl', '#llu', '#lfrom', '#lto'].forEach(s => $(s).addEventListener('input', renderList));
$('#items').onclick = e => { const b = e.target.closest('.item'); if (b) detail(b.dataset.id); };

function closeSheet() { $('#sheet').classList.remove('open'); $('#sheet').innerHTML = ''; }
function detail(id) {
  const c = catches.find(x => x.id === id); if (!c) return;
  const kv = [['Ort', c.place], ['Zeit', fmtD(c.dt)], ['Größe', u(c.size, 'cm')], ['Tiefe', u(c.depth, 'm')],
    ['Wind', [c.windVal != null ? `${c.windVal} ${c.windUnit}` : '', c.windDir].filter(Boolean).join(' · ')],
    ['Lufttemp.', u(c.airT, '°C')], ['Wassertemp.', u(c.waterT, '°C')], ['Helligkeit', c.light], ['Mond', c.moon],
    ['Köder', [c.lureCat, u(c.lureSize, 'cm'), u(c.lureWeight, 'g')].filter(Boolean).join(' · ')], ['Führung', c.lureMove],
    ['Köder-Notizen', c.lureNotes], ['Notizen', c.notes]].filter(r => r[1]);
  $('#sheet').innerHTML = `<div class="sh">${c.photo ? `<img src="${c.photo}" alt="">` : ''}<h2>${esc(c.species)}</h2>
    <dl>${kv.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${c.lat != null && c.lng != null ? `<p>📍 GPS: ${c.lat}, ${c.lng}<br><a href="geo:${c.lat},${c.lng}?q=${c.lat},${c.lng}">In Karten-App öffnen</a> · <a href="https://www.google.com/maps?q=${c.lat},${c.lng}" target="_blank" rel="noopener">Google Maps (online)</a></p>` : ''}
    <div class="row"><button class="btn" id="d-edit">✏️ Bearbeiten</button><button class="btn danger" id="d-del">🗑 Löschen</button></div>
    <button class="btn" id="d-close" style="width:100%">Schließen</button></div>`;
  $('#sheet').classList.add('open');
  $('#d-close').onclick = closeSheet;
  $('#d-edit').onclick = () => { closeSheet(); loadForm(c); show('new'); };
  $('#d-del').onclick = async () => { if (confirm('Diesen Fang wirklich löschen?')) { await dbDel('catches', c.id); await reload(); closeSheet(); renderList(); toast('Gelöscht'); } };
}
$('#sheet').onclick = e => { if (e.target.id === 'sheet') closeSheet(); };

/* ===== Export / Import ===== */
$('#exp').onclick = () => {
  const blob = new Blob([JSON.stringify({ app: 'catch-a-fish', version: 1, exported: new Date().toISOString(), catches, favs })], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `catch-a-fish-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast('Backup exportiert');
};
$('#imp').onclick = () => $('#impf').click();
$('#impf').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text()), cs = Array.isArray(d) ? d : d.catches;
    if (!Array.isArray(cs) || cs.some(c => !c.id || !c.dt || !c.species)) throw 0;
    if (!confirm(`${cs.length} Fänge importieren? Bestehende Einträge mit gleicher ID werden überschrieben, alle anderen bleiben erhalten.`)) return;
    await dbPutMany('catches', cs); if (Array.isArray(d.favs)) await dbPutMany('favs', d.favs);
    await reload(); renderList(); toast(`${cs.length} Fänge importiert ✔`);
  } catch { toast('Ungültige Backup-Datei'); }
};

/* ===== Statistik: Variablen ===== */
const V = {};
const addV = (k, label, num, fn) => V[k] = { label, num, get: c => { const x = fn(c); return x === '' || x == null || Number.isNaN(x) ? null : x; } };
addV('species', 'Fischart', 0, c => c.species);
addV('size', 'Fischgröße (cm)', 1, c => c.size);
addV('depth', 'Fangtiefe (m)', 1, c => c.depth);
addV('lureCat', 'Köderkategorie', 0, c => c.lureCat);
addV('lureSize', 'Ködergröße (cm)', 1, c => c.lureSize);
addV('lureWeight', 'Ködergewicht (g)', 1, c => c.lureWeight);
addV('lureMove', 'Köderführung', 0, c => c.lureMove);
addV('wind', 'Windstärke (Bft)', 1, windBft);
addV('windDir', 'Windrichtung', 0, c => c.windDir);
addV('airT', 'Lufttemperatur (°C)', 1, c => c.airT);
addV('waterT', 'Wassertemperatur (°C)', 1, c => c.waterT);
addV('light', 'Helligkeit', 0, c => c.light);
addV('moon', 'Mondphase', 0, c => c.moon);
addV('place', 'Fangort', 0, c => c.place);
addV('hour', 'Tageszeit (Stunde)', 1, c => new Date(c.dt).getHours());
addV('daypart', 'Tageszeit (Abschnitt)', 0, c => { const h = new Date(c.dt).getHours(); return h < 5 || h >= 22 ? 'Nacht' : h < 10 ? 'Morgen' : h < 15 ? 'Mittag' : h < 19 ? 'Nachmittag' : 'Abend'; });
addV('month', 'Monat', 0, c => ym(c.dt));
addV('day', 'Datum (Tag)', 0, c => ymd(c.dt));
const ORD = { windDir: DIRS, light: LIGHTS, moon: MOONS, lureCat: LURES, lureMove: MOVES, daypart: PARTS };
const catOrder = (k, labels) => {
  if (ORD[k]) { const i = x => { const n = ORD[k].indexOf(x); return n < 0 ? 99 : n; }; return [...labels].sort((a, b) => i(a) - i(b) || a.localeCompare(b, 'de')); }
  return [...labels].sort((a, b) => a.localeCompare(b, 'de'));
};
const nice = r => { if (r <= 0) return 1; const p = 10 ** Math.floor(Math.log10(r)), f = r / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
function axisOf(key, rows) {
  const v = V[key], vals = rows.map(v.get).filter(x => x != null);
  if (!v.num) return { f: v.get, labels: catOrder(key, [...new Set(vals)]) };
  if (!vals.length) return { f: () => null, labels: [] };
  const un = [...new Set(vals)].sort((a, b) => a - b);
  if (un.length <= 10 && un.every(Number.isInteger)) return { f: c => { const x = v.get(c); return x == null ? null : String(x); }, labels: un.map(String) };
  const mn = Math.min(...vals), mx = Math.max(...vals), st = nice((mx - mn) / 7), s0 = Math.floor(mn / st) * st, n = Math.floor((mx - s0) / st) + 1;
  const lab = i => { const a = +(s0 + i * st).toFixed(3); return a + '–' + +(a + st).toFixed(3); };
  return { f: c => { const x = v.get(c); return x == null ? null : lab(Math.min(n - 1, Math.floor((x - s0) / st))); }, labels: [...Array(n)].map((_, i) => lab(i)) };
}
const AGG = { count: xs => xs.length, avg: xs => xs.reduce((a, b) => a + b, 0) / xs.length, max: xs => Math.max(...xs), min: xs => Math.min(...xs), sum: xs => xs.reduce((a, b) => a + b, 0) };
const AGGN = { avg: 'Ø', max: 'Maximum', min: 'Minimum', sum: 'Summe' };
const TYPES = [['scatter', 'Streudiagramm'], ['bar', 'Balken (vertikal)'], ['hbar', 'Balken (horizontal)'], ['line', 'Linie'], ['pie', 'Kreis'], ['doughnut', 'Ring'], ['stacked', 'Gestapelte Balken']];

/* ===== Filter ===== */
const MULTI = { species: 'Fischart', place: 'Fangort', lureCat: 'Köderkategorie', windDir: 'Windrichtung', moon: 'Mondphase', light: 'Helligkeit' };
const RNG = { size: 'Fischgröße (cm)', depth: 'Fangtiefe (m)', waterT: 'Wassertemp. (°C)', airT: 'Lufttemp. (°C)', lureSize: 'Ködergröße (cm)', lureWeight: 'Ködergewicht (g)', wind: 'Wind (Bft)' };
const emptyF = () => ({ multi: {}, rng: {}, from: '', to: '' });
function buildFilters(f) {
  let h = '';
  for (const [k, l] of Object.entries(MULTI)) {
    const vals = catOrder(k, uniq(k));
    h += `<details ${f.multi[k]?.length ? 'open' : ''}><summary>${l} <span class="mu" data-badge="${k}"></span></summary><div class="chips">${vals.map(v => `<label class="chip"><input type="checkbox" data-k="${k}" value="${esc(v)}" ${f.multi[k]?.includes(v) ? 'checked' : ''}>${esc(v)}</label>`).join('') || '<span class="mu">Keine Daten</span>'}</div></details>`;
  }
  h += '<h3 style="margin-top:14px">Wertebereiche</h3>';
  for (const [k, l] of Object.entries(RNG)) h += `<div class="rng"><span>${l}</span><input type="number" step="any" inputmode="decimal" placeholder="min" data-r="${k}" data-m="min" value="${f.rng[k]?.[0] ?? ''}"><input type="number" step="any" inputmode="decimal" placeholder="max" data-r="${k}" data-m="max" value="${f.rng[k]?.[1] ?? ''}"></div>`;
  h += `<h3 style="margin-top:14px">Zeitraum</h3><div class="grid"><label>Von<input type="date" id="sfrom" value="${f.from || ''}"></label><label>Bis<input type="date" id="sto" value="${f.to || ''}"></label></div>`;
  $('#filters').innerHTML = h; badges();
}
function readF() {
  const f = emptyF();
  $$('#filters input[data-k]:checked').forEach(i => (f.multi[i.dataset.k] ??= []).push(i.value));
  $$('#filters input[data-r]').forEach(i => { if (i.value === '' || isNaN(parseFloat(i.value))) return; (f.rng[i.dataset.r] ??= [null, null])[i.dataset.m === 'min' ? 0 : 1] = parseFloat(i.value); });
  f.from = $('#sfrom')?.value || ''; f.to = $('#sto')?.value || ''; return f;
}
function badges() { $$('[data-badge]').forEach(s => { const n = $$(`#filters input[data-k="${s.dataset.badge}"]:checked`).length; s.textContent = n ? `(${n})` : ''; }); }
function applyF(f) {
  return catches.filter(c => {
    for (const k in f.multi) if (f.multi[k].length && !f.multi[k].includes(V[k].get(c))) return false;
    for (const k in f.rng) { const [a, b] = f.rng[k], x = V[k].get(c); if (x == null) return false; if (a != null && x < a) return false; if (b != null && x > b) return false; }
    const t = new Date(c.dt).getTime();
    if (f.from && t < new Date(f.from + 'T00:00:00').getTime()) return false;
    if (f.to && t > new Date(f.to + 'T23:59:59').getTime()) return false;
    return true;
  });
}

/* ===== Diagramm-Steuerung ===== */
const D = { type: 'bar', x: 'species', y: 'count', agg: 'avg', group: 'none', trend: false };
function initStats() {
  fill($('#ctype'), TYPES);
  fill($('#cx'), Object.entries(V).map(([k, v]) => [k, v.label]));
  fill($('#cy'), [['count', 'Anzahl der Fänge'], ...Object.entries(V).filter(([, v]) => v.num).map(([k, v]) => [k, v.label])]);
  fill($('#cagg'), [['avg', 'Durchschnitt (Ø)'], ['max', 'Maximum (Rekord)'], ['min', 'Minimum'], ['sum', 'Summe']]);
  fill($('#cgroup'), [['none', '– keine –'], ...Object.entries(V).map(([k, v]) => [k, v.label])]);
  setUI({ ...D, f: emptyF() });
  $('#presets').innerHTML = PRESETS.map((p, i) => `<button class="chip" data-p="${i}">${esc(p.n)}</button>`).join('');
}
const PRESETS = [
  { n: 'Ködergröße vs. Fischgröße', c: { type: 'scatter', x: 'lureSize', y: 'size', group: 'lureCat', trend: true } },
  { n: 'Fänge nach Mondphase', c: { type: 'bar', x: 'moon', y: 'count' } },
  { n: 'Erfolgreichste Köderkategorie', c: { type: 'doughnut', x: 'lureCat', y: 'count' } },
  { n: 'Fischarten-Verteilung', c: { type: 'pie', x: 'species', y: 'count' } },
  { n: 'Fänge nach Tageszeit & Art', c: { type: 'stacked', x: 'daypart', y: 'count', group: 'species' } },
  { n: 'Ø Fischgröße je Wassertemp.', c: { type: 'line', x: 'waterT', y: 'size', agg: 'avg' } },
  { n: 'Fänge pro Monat', c: { type: 'bar', x: 'month', y: 'count' } },
  { n: 'Windrichtung nach Art', c: { type: 'stacked', x: 'windDir', y: 'count', group: 'species' } }
];
function setUI(c) {
  c = { ...D, ...c }; $('#ctype').value = c.type; $('#cx').value = c.x; $('#cy').value = c.y; $('#cagg').value = c.agg; $('#cgroup').value = c.group; $('#ctrend').checked = !!c.trend;
  buildFilters(c.f || emptyF()); syncUI();
}
function readUI() { return { type: $('#ctype').value, x: $('#cx').value, y: $('#cy').value, agg: $('#cagg').value, group: $('#cgroup').value, trend: $('#ctrend').checked, f: readF() }; }
function syncUI() {
  const t = $('#ctype').value, circ = t === 'pie' || t === 'doughnut';
  $('#cagg').disabled = $('#cy').value === 'count'; $('#cgroup').disabled = circ;
  $('#trendw').style.display = t === 'scatter' ? 'flex' : 'none';
}
let dbt; const later = () => { clearTimeout(dbt); dbt = setTimeout(render, 150); };
['#ctype', '#cx', '#cy', '#cagg', '#cgroup', '#ctrend'].forEach(s => $(s).addEventListener('change', () => { syncUI(); render(); }));
$('#filters').addEventListener('input', () => { badges(); later(); });
$('#fclear').onclick = () => { buildFilters(emptyF()); render(); };
$('#presets').onclick = e => { const b = e.target.closest('[data-p]'); if (b) { setUI({ ...D, ...PRESETS[b.dataset.p].c, f: emptyF() }); render(); } };

/* Favoriten */
function renderFavs() { $('#favs').innerHTML = favs.length ? favs.map(f => `<span class="chip fav"><b data-l="${f.id}" style="font-weight:500">★ ${esc(f.name)}</b><i data-d="${f.id}">✕</i></span>`).join('') : '<span class="mu">Noch keine Favoriten gespeichert.</span>'; }
$('#favs').onclick = async e => {
  const l = e.target.closest('[data-l]'), d = e.target.closest('[data-d]');
  if (l) { const f = favs.find(x => x.id === l.dataset.l); if (f) { setUI(f.cfg); render(); } }
  if (d && confirm('Favorit löschen?')) { await dbDel('favs', d.dataset.d); await reload(); renderFavs(); }
};
$('#favsave').onclick = async () => {
  const name = $('#favname').value.trim(); if (!name) { toast('Bitte einen Namen eingeben'); return; }
  await dbPut('favs', { id: uid(), name, cfg: readUI() }); $('#favname').value = ''; await reload(); renderFavs(); toast('Favorit gespeichert ★');
};

/* ===== Rendering ===== */
let chart;
Chart.defaults.color = '#cfe3dc'; Chart.defaults.borderColor = 'rgba(255,255,255,.1)'; Chart.defaults.font.size = 13;
function baseOpts(xt, yt, o = {}) {
  return {
    responsive: true, maintainAspectRatio: false, interaction: { mode: 'nearest', intersect: true },
    scales: { x: { title: { display: true, text: xt }, stacked: !!o.st, ticks: { autoSkip: true, maxRotation: 60 } }, y: { title: { display: true, text: yt }, stacked: !!o.st, beginAtZero: !!o.zero } },
    plugins: { legend: { display: !!o.legend, labels: { boxWidth: 14 } }, tooltip: { padding: 12, callbacks: o.cb || {} } }
  };
}
function render() {
  const cfg = readUI(), rows = applyF(cfg.f);
  $('#cinfo').textContent = `${rows.length} von ${catches.length} Fängen im Filter`;
  if (chart) { chart.destroy(); chart = null; }
  if (!catches.length) { $('#cinfo').textContent = 'Noch keine Fänge erfasst.'; return; }
  if (!rows.length) { $('#cinfo').textContent += ' – keine Daten für diese Filter.'; return; }
  const conf = cfg.type === 'scatter' ? scatterConf(cfg, rows) : aggConf(cfg, rows);
  if (conf) chart = new Chart($('#cv'), conf);
}
function scatterConf(cfg, rows) {
  if (cfg.y === 'count') { toast('Streudiagramm: Y-Achse braucht einen Zahlenwert'); return; }
  const X = V[cfg.x], Y = V[cfg.y];
  const xl = X.num ? null : catOrder(cfg.x, [...new Set(rows.map(X.get).filter(v => v != null))]);
  const ga = cfg.group !== 'none' ? axisOf(cfg.group, rows) : null, sets = {}, all = [];
  rows.forEach(c => {
    let x = X.get(c); const y = Y.get(c); if (x == null || y == null) return;
    const g = ga ? ga.f(c) : 'Fänge'; if (g == null) return;
    const p = { x: xl ? xl.indexOf(x) : x, y, c, xv: x }; all.push(p); (sets[g] ??= []).push(p);
  });
  if (!all.length) { toast('Keine Datenpunkte mit beiden Werten'); return; }
  const names = ga ? ga.labels.filter(l => sets[l]) : ['Fänge'];
  const ds = names.map((n, i) => ({ label: n, data: sets[n], backgroundColor: COL[i % COL.length], pointRadius: 6, pointHoverRadius: 10, hitRadius: 16 }));
  if (cfg.trend && !xl && all.length > 1) {
    const n = all.length; let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
    all.forEach(p => { sx += p.x; sy += p.y; sxx += p.x * p.x; sxy += p.x * p.y; syy += p.y * p.y; });
    const den = n * sxx - sx * sx;
    if (den > 0) {
      const m = (n * sxy - sx * sy) / den, b = (sy - m * sx) / n, dy = n * syy - sy * sy, r2 = dy > 0 ? (n * sxy - sx * sy) ** 2 / (den * dy) : 0;
      const xs = all.map(p => p.x), x0 = Math.min(...xs), x1 = Math.max(...xs);
      ds.push({ type: 'line', label: `Trend (R²=${r2.toFixed(2)})`, data: [{ x: x0, y: m * x0 + b }, { x: x1, y: m * x1 + b }], borderColor: '#ffffff', borderDash: [6, 4], borderWidth: 2, pointRadius: 0, pointHitRadius: 0, fill: false });
    }
  }
  const o = baseOpts(X.label, Y.label, { legend: ds.length > 1, cb: {
    label: ctx => { const p = ctx.raw, c = p.c; if (!c) return ctx.dataset.label; return [`${c.species}${c.size != null ? ' · ' + c.size + ' cm' : ''}`, `📍 ${c.place} · ${fmtD(c.dt)}`, `🎣 ${[c.lureCat, u(c.lureSize, 'cm')].filter(Boolean).join(' ') || '–'}`, `${X.label}: ${p.xv} | ${Y.label}: ${p.y}`]; }
  } });
  if (xl) o.scales.x.ticks = { stepSize: 1, callback: v => xl[v] ?? '' };
  return { type: 'scatter', data: { datasets: ds }, options: o };
}
function aggConf(cfg, rows) {
  const t = cfg.type, circ = t === 'pie' || t === 'doughnut', xa = axisOf(cfg.x, rows), yv = cfg.y === 'count' ? null : V[cfg.y];
  const ga = !circ && cfg.group !== 'none' ? axisOf(cfg.group, rows) : null, cell = {};
  rows.forEach(c => { const x = xa.f(c), g = ga ? ga.f(c) : 'Alle'; if (x == null || g == null) return; cell[g] ??= {}; (cell[g][x] ??= []).push(c); });
  const val = a => {
    if (!a) return cfg.y === 'count' ? 0 : null;
    if (!yv) return a.length;
    const xs = a.map(yv.get).filter(v => v != null); return xs.length ? Math.round(AGG[cfg.agg](xs) * 100) / 100 : null;
  };
  const yt = cfg.y === 'count' ? 'Anzahl Fänge' : `${AGGN[cfg.agg]} ${V[cfg.y].label}`, xt = V[cfg.x].label;
  const gl = ga ? ga.labels.filter(l => cell[l]) : ['Alle'];
  if (!gl.length) { toast('Keine Daten'); return; }
  const lbl = xa.labels.filter(x => circ ? cell.Alle?.[x] : true);
  const cb = { label: ctx => {
    const d = ctx.dataset, n = d.n?.[ctx.dataIndex], v = ctx.raw; let s = `${d.label || ctx.label}: ${v}`;
    if (n != null) s += ` (${n} Fänge)`;
    if (circ && cfg.y === 'count') { const tot = d.data.reduce((a, b) => a + b, 0); s += ` · ${(v / tot * 100).toFixed(1)} %`; }
    return s;
  } };
  if (circ) {
    const cells = lbl.map(x => cell.Alle[x]);
    return { type: t, data: { labels: lbl, datasets: [{ data: cells.map(val), n: cells.map(a => a.length), backgroundColor: lbl.map((_, i) => COL[i % COL.length]), borderColor: '#16272e', borderWidth: 2 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: true, position: 'bottom', labels: { boxWidth: 14 } }, tooltip: { padding: 12, callbacks: cb } } } };
  }
  const ds = gl.map((g, i) => ({
    label: ga ? g : yt, data: lbl.map(x => val(cell[g]?.[x])), n: lbl.map(x => cell[g]?.[x]?.length || 0),
    backgroundColor: COL[i % COL.length], borderColor: COL[i % COL.length], borderWidth: t === 'line' ? 3 : 0, tension: .25, pointRadius: 5, pointHitRadius: 16, spanGaps: true, fill: false
  }));
  const h = t === 'hbar', o = baseOpts(h ? yt : xt, h ? xt : yt, { st: t === 'stacked', zero: t !== 'line', legend: !!ga, cb });
  if (h) { o.indexAxis = 'y'; o.scales.x.title.text = yt; o.scales.y.title.text = xt; }
  return { type: t === 'line' ? 'line' : 'bar', data: { labels: lbl, datasets: ds }, options: o };
}

/* ===== Start ===== */
(async function () {
  try { await openDB(); await reload(); } catch { toast('Datenbank nicht verfügbar'); }
  navigator.storage?.persist?.();
  initForm(); initStats();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
})();
