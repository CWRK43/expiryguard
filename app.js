'use strict';
/* ExpiryGuard — FEFO expiry queue. Vanilla JS, localStorage only, no third-party requests. */

/* ---------- Pure logic (also tested in Node) ---------- */
function parseDateOnly(str) {
  if (typeof str !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  // Date.UTC maps years 0-99 onto 1900-1999; set the real year before validating.
  dt.setUTCFullYear(y);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}
function dateOnlyString(date) {
  const y = date.getFullYear(), mo = String(date.getMonth() + 1).padStart(2, '0'), d = String(date.getDate()).padStart(2, '0');
  return y + '-' + mo + '-' + d;
}
function daysLeft(expiry, today) {
  const e = parseDateOnly(expiry);
  const t = parseDateOnly(typeof today === 'string' ? today : dateOnlyString(today || new Date()));
  if (!e || !t) return null;
  return Math.round((e - t) / 86400000);
}
/* Returns null for an unknown/invalid day count: an unreadable expiry date
   must never be silently reported as "OK". */
function statusBand(days) {
  if (days === null || days === undefined || !Number.isFinite(days)) return null;
  if (days < 0) return 'expired';
  if (days === 0) return 'today';
  if (days <= 3) return 'soon3';
  if (days <= 7) return 'soon7';
  return 'ok';
}
const BANDS = ['expired', 'today', 'soon3', 'soon7', 'ok'];
/* Bands are disjoint ranges, and the labels say so: soon3 is 1-3 days out
   (today has its own band), soon7 is 4-7 days out. */
const BAND_LABELS = { expired: 'Expired', today: 'Expires today', soon3: '1–3 days', soon7: '4–7 days', ok: 'OK (> 7 days)' };
function bandLabel(band) { return BAND_LABELS[band] || 'No expiry date'; }
function fefoSort(batches) {
  return [...(batches || [])].sort((a, b) =>
    String((a && a.expiry) || '').localeCompare(String((b && b.expiry) || '')) ||
    // Same expiry: earliest received first; an unknown received date goes last.
    ((a && a.received) ? 0 : 1) - ((b && b.received) ? 0 : 1) ||
    String((a && a.received) || '').localeCompare(String((b && b.received) || '')) ||
    String((a && a.product) || '').localeCompare(String((b && b.product) || '')));
}
function batchValue(b) {
  if (!b) return 0;
  const q = Number(b.qty), c = Number(b.cost);
  return (Number.isFinite(q) && Number.isFinite(c) && q > 0 && c > 0) ? q * c : 0;
}
function valueAtRisk(batches, today) {
  const perBand = {};
  for (const band of BANDS) perBand[band] = { count: 0, qty: 0, value: 0 };
  for (const b of batches || []) {
    if (!b) continue;
    const band = statusBand(daysLeft(b.expiry, today));
    if (!band) continue; // unreadable expiry: excluded, never counted as OK
    perBand[band].count += 1;
    const q = Number(b.qty);
    perBand[band].qty += (Number.isFinite(q) && q > 0) ? q : 0;
    perBand[band].value += batchValue(b);
  }
  // "At risk" = everything expiring within 7 days, plus already expired.
  const atRisk = ['expired', 'today', 'soon3', 'soon7'].reduce((s, k) => s + perBand[k].value, 0);
  const total = BANDS.reduce((s, k) => s + perBand[k].value, 0);
  return { perBand, atRisk, total };
}
const DEFAULT_DISCOUNTS = { today: 50, soon3: 30, soon7: 15 };
function discountSuggestion(days, settings) {
  const cfg = Object.assign({}, DEFAULT_DISCOUNTS, settings || {});
  const band = statusBand(days);
  if (band === 'expired') return { percent: 0, band, note: 'Expired — do not sell; remove and record as waste.' };
  if (band === 'ok' || band === null) return { percent: 0, band, note: '' };
  const raw = Number(cfg[band]);
  const percent = Number.isFinite(raw) ? Math.min(95, Math.max(0, Math.round(raw))) : DEFAULT_DISCOUNTS[band];
  return { percent, band, note: percent > 0 ? 'Suggestion only: consider ' + percent + '% off.' : '' };
}
function wasteThisMonth(log, monthPrefix) {
  const prefix = monthPrefix || dateOnlyString(new Date()).slice(0, 7);
  return (log || []).reduce((s, w) => {
    if (!w || !parseDateOnly(w.date) || !String(w.date).startsWith(prefix)) return s;
    const v = Number(w.value);
    return s + ((Number.isFinite(v) && v > 0) ? v : 0);
  }, 0);
}
/* Display helpers: quantities are trimmed (0.1 + 0.2 shows "0.3", not
   "0.30000000000000004") and money rounds half-up to the cent. */
function formatQty(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  const r = Math.round(v * 1000) / 1000;
  return String(Object.is(r, -0) ? 0 : r);
}
function roundMoney(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 100 + (v >= 0 ? 1e-6 : -1e-6)) / 100;
}
function formatMoney(n, currency) {
  const cur = (typeof currency === 'string' && currency.trim()) ? currency.trim() : '$';
  const v = roundMoney(n).toFixed(2);
  return /^[A-Za-z]{2,}$/.test(cur) ? cur + ' ' + v : cur + v;
}
function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
/* CSV cells: quote everything, coerce numeric fields to real numbers, and
   neutralise spreadsheet formula injection in text cells (a product named
   "=2+5" or "+SUM(...)" must open as text, not as a formula). */
function csvCell(v) {
  let s;
  if (typeof v === 'number') s = Number.isFinite(v) ? String(v) : '';
  else {
    s = String(v === undefined || v === null ? '' : v);
    if (/^[\t\r ]*[=+\-@|]/.test(s) || /^[\t\r]/.test(s)) s = "'" + s;
  }
  return '"' + s.replace(/"/g, '""') + '"';
}
function csvNumber(v) {
  if (v === undefined || v === null || v === '') return '';
  const n = Number(v);
  return Number.isFinite(n) ? n : '';
}
function toCsv(batches, today) {
  const rows = [['product', 'qty', 'unit_cost', 'selling_price', 'expiry', 'days_left', 'status', 'received', 'location', 'sku', 'value_at_cost']];
  for (const b of fefoSort(batches || [])) {
    if (!b) continue;
    const d = daysLeft(b.expiry, today);
    rows.push([b.product, csvNumber(b.qty), csvNumber(b.cost), csvNumber(b.price), b.expiry,
      d === null ? '' : d, statusBand(d) || '', b.received || '', b.location || '', b.sku || '',
      roundMoney(batchValue(b)).toFixed(2)]);
  }
  // BOM so spreadsheet apps read non-ASCII product names as UTF-8.
  return '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
/* Label model: an expired batch never gets a selling price on its label. */
function labelInfo(batch, today, discounts) {
  const d = daysLeft(batch && batch.expiry, today);
  const band = statusBand(d);
  const original = (batch && Number(batch.price) > 0) ? Number(batch.price) : null;
  if (band === 'expired') return { days: d, band, expired: true, percent: 0, price: null, originalPrice: original };
  const sug = discountSuggestion(d, discounts);
  const price = original === null ? null : original * (1 - sug.percent / 100);
  return { days: d, band, expired: false, percent: sug.percent, price, originalPrice: original };
}
/* One-tap label selection: expiring today through 7 days. Already-expired
   batches are deliberately excluded — they need removal, not a price label. */
function urgentIds(batches, today) {
  return (batches || []).filter(b => b && ['today', 'soon3', 'soon7'].includes(statusBand(daysLeft(b.expiry, today))))
    .map(b => b.id);
}

/* ---------- State normalisation (import + localStorage are untrusted) ---------- */
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
const LIMITS = { batches: 10000, waste: 10000, qty: 1e9, money: 1e9 };
function cleanText(v, max) {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  return String(v).trim().slice(0, max);
}
function cleanId(raw, seen, makeId) {
  let id = (typeof raw === 'string' || typeof raw === 'number') ? String(raw).trim().slice(0, 64) : '';
  if (!id || seen.has(id)) {
    do { id = makeId(); } while (seen.has(id));
  }
  seen.add(id);
  return id;
}
function normalizeBatch(raw, seenIds, makeId) {
  if (!raw || typeof raw !== 'object') return null;
  const product = cleanText(raw.product, 120);
  const qty = Number(raw.qty), cost = Number(raw.cost);
  if (!product || !parseDateOnly(raw.expiry)) return null;
  if (!Number.isFinite(qty) || qty <= 0 || qty > LIMITS.qty) return null;
  if (!Number.isFinite(cost) || cost < 0 || cost > LIMITS.money) return null;
  let price = null;
  if (raw.price !== undefined && raw.price !== null && raw.price !== '') {
    const p = Number(raw.price);
    price = (Number.isFinite(p) && p >= 0 && p <= LIMITS.money) ? p : null;
  }
  return {
    id: cleanId(raw.id, seenIds || new Set(), makeId || uid),
    product, qty, cost, price,
    expiry: String(raw.expiry).trim(),
    received: parseDateOnly(raw.received) ? String(raw.received).trim() : '',
    location: cleanText(raw.location, 60),
    sku: cleanText(raw.sku, 64)
  };
}
function normalizeWasteEntry(raw, seenIds, makeId) {
  if (!raw || typeof raw !== 'object') return null;
  const product = cleanText(raw.product, 120);
  const qty = Number(raw.qty), value = Number(raw.value);
  if (!product || !parseDateOnly(raw.date)) return null;
  if (!Number.isFinite(qty) || qty <= 0 || qty > LIMITS.qty) return null;
  if (!Number.isFinite(value) || value < 0 || value > LIMITS.money) return null;
  return {
    id: cleanId(raw.id, seenIds || new Set(), makeId || uid),
    date: String(raw.date).trim(), product, qty, value: roundMoney(value)
  };
}
function normalizeSettings(raw) {
  const s = (raw && typeof raw === 'object') ? raw : {};
  const currency = cleanText(s.currency, 8) || '$';
  const d = (s.discounts && typeof s.discounts === 'object') ? s.discounts : {};
  const discounts = {};
  for (const k of Object.keys(DEFAULT_DISCOUNTS)) {
    const v = Number(d[k]);
    discounts[k] = (d[k] !== undefined && d[k] !== '' && Number.isFinite(v))
      ? Math.min(95, Math.max(0, Math.round(v))) : DEFAULT_DISCOUNTS[k];
  }
  return { currency, discounts };
}
/* Returns a state that is always safe to render, plus how many entries were
   dropped as unreadable, so the UI can say so instead of failing silently. */
function normalizeState(raw, makeId) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const rawBatches = Array.isArray(src.batches) ? src.batches : [];
  const rawWaste = Array.isArray(src.waste) ? src.waste : [];
  const batchIds = new Set(), wasteIds = new Set();
  const batches = [], waste = [];
  for (const b of rawBatches.slice(0, LIMITS.batches)) {
    const n = normalizeBatch(b, batchIds, makeId);
    if (n) batches.push(n);
  }
  for (const w of rawWaste.slice(0, LIMITS.waste)) {
    const n = normalizeWasteEntry(w, wasteIds, makeId);
    if (n) waste.push(n);
  }
  return {
    state: { batches, waste, settings: normalizeSettings(src.settings) },
    droppedBatches: rawBatches.length - batches.length,
    droppedWaste: rawWaste.length - waste.length
  };
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseDateOnly, dateOnlyString, daysLeft, statusBand, BANDS, BAND_LABELS, bandLabel,
    fefoSort, batchValue, valueAtRisk, discountSuggestion, DEFAULT_DISCOUNTS, wasteThisMonth,
    formatQty, roundMoney, formatMoney, escHtml, csvCell, toCsv, labelInfo, urgentIds,
    normalizeBatch, normalizeWasteEntry, normalizeSettings, normalizeState, LIMITS
  };
}

/* ---------- Browser app ---------- */
if (typeof document !== 'undefined') {
  const KEY = 'expiryguard.v1';
  const $ = id => document.getElementById(id);
  let loadWarning = '';
  let state = load();
  let deferredInstall = null;
  const selectedIds = new Set(); // label selection survives search/filter/re-render

  function defaults() { return { batches: [], waste: [], settings: { currency: '$', discounts: { ...DEFAULT_DISCOUNTS } } }; }
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      const { state: clean, droppedBatches, droppedWaste } = normalizeState(JSON.parse(raw));
      if (droppedBatches || droppedWaste) {
        loadWarning = 'Some saved entries were unreadable and were skipped (' +
          droppedBatches + ' batches, ' + droppedWaste + ' waste entries). Export a backup to check your data.';
      }
      return clean;
    } catch (e) {
      loadWarning = 'Saved data could not be read and was reset. Import a JSON backup if you have one.';
      return defaults();
    }
  }
  function save(quiet) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
    catch (e) {
      if (!quiet) alert('Could not save on this device (browser storage may be full or blocked). Export a JSON backup now so you do not lose data.');
      return false;
    }
  }
  function money(n) { return formatMoney(n, state.settings.currency); }
  const esc = escHtml;
  function daysText(d) {
    if (d === null) return 'no expiry date';
    if (d < 0) return Math.abs(d) + (Math.abs(d) === 1 ? ' day' : ' days') + ' ago';
    if (d === 0) return 'expires today';
    return d + (d === 1 ? ' day' : ' days') + ' left';
  }

  function render() {
    const today = dateOnlyString(new Date());
    // Prune label selections for batches that no longer exist.
    const liveIds = new Set(state.batches.map(b => b.id));
    for (const id of [...selectedIds]) if (!liveIds.has(id)) selectedIds.delete(id);
    $('selectionMsg').textContent = selectedIds.size
      ? selectedIds.size + (selectedIds.size === 1 ? ' batch' : ' batches') + ' selected for labels.'
      : 'No batches selected for labels yet.';

    const risk = valueAtRisk(state.batches, today);
    $('summary').innerHTML = BANDS.map(band => {
      const b = risk.perBand[band];
      return '<div class="band band-' + band + '"><b>' + b.count + '</b><span>' + esc(BAND_LABELS[band]) +
        ' · ' + formatQty(b.qty) + ' units</span><span class="val">' + esc(money(b.value)) + '</span></div>';
    }).join('');
    $('riskTotal').textContent = 'Value at risk (expired or expiring within 7 days): ' + money(risk.atRisk) +
      '  ·  Total stock value at cost: ' + money(risk.total);

    const q = $('search').value.trim().toLowerCase();
    const filter = $('statusFilter').value;
    const visible = fefoSort(state.batches).filter(b => {
      const band = statusBand(daysLeft(b.expiry, today));
      if (filter !== 'all' && band !== filter) return false;
      if (!q) return true;
      return [b.product, b.sku, b.location].some(v => String(v || '').toLowerCase().includes(q));
    });

    $('batchList').innerHTML = visible.map(b => {
      const d = daysLeft(b.expiry, today), band = statusBand(d);
      const sug = discountSuggestion(d, state.settings.discounts);
      let sugHtml = '';
      if (sug.note) {
        let extra = '';
        if (sug.percent > 0 && Number(b.price) > 0) {
          extra = ' That would make the price about ' + money(Number(b.price) * (1 - sug.percent / 100)) + '.';
        }
        sugHtml = '<p class="suggest"><span aria-hidden="true">💡</span> ' + esc(sug.note + extra) + '</p>';
      }
      const meta = [
        'Qty ' + formatQty(b.qty), 'cost ' + money(b.cost) + ' each', 'value ' + money(batchValue(b)),
        Number(b.price) > 0 ? 'price ' + money(b.price) : null,
        'expiry ' + b.expiry + ' (' + daysText(d) + ')',
        b.received ? 'received ' + b.received : null,
        b.location ? 'Location: ' + b.location : null,
        b.sku ? 'SKU ' + b.sku : null
      ].filter(Boolean).join(' · ');
      return '<article class="batch batch-' + (band || 'ok') + '">' +
        '<div class="batch-head"><h3 dir="auto">' + esc(b.product) + '</h3>' +
        '<span class="pill pill-' + (band || 'ok') + '">' + esc(bandLabel(band)) + '</span></div>' +
        '<p class="meta" dir="auto">' + esc(meta) + '</p>' + sugHtml +
        '<div class="actions">' +
        '<label class="select-label"><input type="checkbox" class="label-check" value="' + esc(b.id) + '"' +
        (selectedIds.has(b.id) ? ' checked' : '') + '> Label</label>' +
        '<button type="button" class="btn btn-small" data-act="sell" data-id="' + esc(b.id) + '">Sell / remove</button>' +
        '<button type="button" class="btn btn-small" data-act="waste" data-id="' + esc(b.id) + '">Mark wasted</button>' +
        '<button type="button" class="btn btn-small" data-act="edit" data-id="' + esc(b.id) + '">Edit</button>' +
        '<button type="button" class="btn btn-small btn-danger" data-act="delete" data-id="' + esc(b.id) + '">Delete</button>' +
        '</div></article>';
    }).join('');
    $('emptyMsg').hidden = visible.length > 0;
    $('emptyMsg').textContent = state.batches.length
      ? 'No batches match your search or status filter.'
      : 'No batches yet. Add a batch above, or load the clearly-labelled demo data in Settings & data.';

    $('wasteMonth').textContent = 'Wasted this month: ' + money(wasteThisMonth(state.waste)) +
      ' (' + state.waste.filter(w => String(w.date).startsWith(today.slice(0, 7))).length + ' entries)';
    $('wasteList').innerHTML = [...state.waste].slice(-20).reverse().map(w =>
      '<li dir="auto">' + esc(w.date) + ' — ' + esc(w.product) + ': ' + formatQty(w.qty) + ' units, ' + esc(money(w.value)) + ' wasted</li>').join('') ||
      '<li class="muted">No waste recorded yet.</li>';
  }

  function askQty(b, verb) {
    const raw = prompt(verb + ' how many units of “' + b.product + '”? (in stock: ' + formatQty(b.qty) + ')', formatQty(b.qty));
    if (raw === null) return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0.001) { alert('Enter a quantity of at least 0.001.'); return null; }
    if (n > Number(b.qty)) { alert('That is more than the quantity in stock (' + formatQty(b.qty) + ').'); return null; }
    return n;
  }
  function reduceQty(b, n) {
    b.qty = Math.round((Number(b.qty) - n) * 1e6) / 1e6;
    if (b.qty <= 0) {
      state.batches = state.batches.filter(x => x.id !== b.id);
      selectedIds.delete(b.id);
    }
  }
  function restoreFocus(act, id) {
    const btn = document.querySelector('button[data-act="' + act + '"][data-id="' + CSS.escape(id) + '"]');
    if (btn) btn.focus();
    else $('queue-h').focus();
  }

  $('batchList').addEventListener('change', e => {
    const box = e.target.closest('.label-check');
    if (!box) return;
    if (box.checked) selectedIds.add(box.value); else selectedIds.delete(box.value);
    $('selectionMsg').textContent = selectedIds.size
      ? selectedIds.size + (selectedIds.size === 1 ? ' batch' : ' batches') + ' selected for labels.'
      : 'No batches selected for labels yet.';
  });
  $('batchList').addEventListener('click', e => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const b = state.batches.find(x => x.id === btn.dataset.id);
    if (!b) return;
    const act = btn.dataset.act;
    if (act === 'sell') {
      if (statusBand(daysLeft(b.expiry, dateOnlyString(new Date()))) === 'expired' &&
          !confirm('“' + b.product + '” is expired and should not be sold. Remove it without recording waste? Choose Cancel and use “Mark wasted” instead to log the loss.')) return;
      const n = askQty(b, 'Sell / remove'); if (n === null) return;
      reduceQty(b, n);
    } else if (act === 'waste') {
      const n = askQty(b, 'Mark wasted'); if (n === null) return;
      state.waste.push({ id: uid(), date: dateOnlyString(new Date()), product: b.product, qty: n, value: roundMoney(n * (Number(b.cost) || 0)) });
      reduceQty(b, n);
    } else if (act === 'delete') {
      if (!confirm('Delete batch “' + b.product + '” (expiry ' + b.expiry + ')? This cannot be undone.')) return;
      state.batches = state.batches.filter(x => x.id !== b.id);
      selectedIds.delete(b.id);
    } else if (act === 'edit') {
      $('f-id').value = b.id; $('f-product').value = b.product; $('f-qty').value = b.qty;
      $('f-cost').value = b.cost; $('f-price').value = b.price ?? ''; $('f-expiry').value = b.expiry;
      $('f-received').value = b.received || ''; $('f-location').value = b.location || ''; $('f-sku').value = b.sku || '';
      $('saveBtn').textContent = 'Save changes'; $('cancelEditBtn').hidden = false;
      $('add-h').textContent = 'Edit batch';
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      $('f-product').focus({ preventScroll: true });
      return;
    }
    save(); render(); restoreFocus(act, b.id);
  });

  function resetForm() {
    $('batchForm').reset();
    $('f-id').value = ''; $('f-received').value = dateOnlyString(new Date());
    $('saveBtn').textContent = 'Add batch'; $('cancelEditBtn').hidden = true; $('add-h').textContent = 'Add a batch';
    $('formMsg').textContent = '';
  }
  $('cancelEditBtn').addEventListener('click', resetForm);
  $('batchForm').addEventListener('submit', e => {
    e.preventDefault();
    const editId = $('f-id').value;
    const existing = editId ? state.batches.find(x => x.id === editId) : null;
    const raw = {
      id: editId || uid(),
      product: $('f-product').value,
      qty: $('f-qty').value,
      cost: $('f-cost').value,
      price: $('f-price').value === '' ? null : $('f-price').value,
      expiry: $('f-expiry').value,
      // Editing: a cleared received date keeps the original instead of
      // silently becoming today. Adding: it defaults to today.
      received: $('f-received').value || (existing ? existing.received : dateOnlyString(new Date())),
      location: $('f-location').value,
      sku: $('f-sku').value
    };
    if (raw.price !== null && !(Number(raw.price) >= 0)) {
      $('formMsg').textContent = 'Selling price cannot be negative.'; return;
    }
    const batch = normalizeBatch(raw, new Set(state.batches.filter(x => x.id !== editId).map(x => x.id)));
    if (!batch) {
      $('formMsg').textContent = 'Please check product, quantity (above 0), unit cost (0 or more) and expiry date.'; return;
    }
    const i = state.batches.findIndex(x => x.id === batch.id);
    if (i >= 0) state.batches[i] = batch; else state.batches.push(batch);
    save(); resetForm(); render();
    $('formMsg').textContent = 'Saved “' + batch.product + '”.';
  });

  $('search').addEventListener('input', render);
  $('statusFilter').addEventListener('change', render);

  function selectedBatches() {
    return fefoSort(state.batches.filter(b => selectedIds.has(b.id)));
  }
  $('selectUrgentBtn').addEventListener('click', () => {
    selectedIds.clear();
    for (const id of urgentIds(state.batches, dateOnlyString(new Date()))) selectedIds.add(id);
    render();
  });
  $('clearSelectionBtn').addEventListener('click', () => { selectedIds.clear(); render(); });
  $('printLabelsBtn').addEventListener('click', () => {
    const sel = selectedBatches();
    if (!sel.length) { alert('Tick “Label” on at least one batch first (or use “Select expiring today–7 days”).'); return; }
    const today = dateOnlyString(new Date());
    $('printArea').innerHTML = '<div class="labels">' + sel.map(b => {
      const info = labelInfo(b, today, state.settings.discounts);
      const priceHtml = info.expired
        ? '<div class="price donotsell">EXPIRED — DO NOT SELL</div>'
        : '<div class="price">' + esc(info.price === null ? '—' : money(info.price)) + '</div>' +
          (info.percent > 0 && info.originalPrice !== null
            ? '<div>' + info.percent + '% off (suggested) · was ' + esc(money(info.originalPrice)) + '</div>' : '');
      return '<div class="label"><div class="p" dir="auto">' + esc(b.product) + '</div>' + priceHtml +
        '<div class="exp">Use by ' + esc(b.expiry) + '</div><div>' + esc(daysText(info.days)) + '</div>' +
        (b.sku ? '<div dir="auto">' + esc(b.sku) + '</div>' : '') + '</div>';
    }).join('') + '</div>';
    window.print();
  });
  $('printChecklistBtn').addEventListener('click', () => {
    const today = dateOnlyString(new Date());
    const rows = fefoSort(state.batches).map(b => {
      const d = daysLeft(b.expiry, today);
      return '<tr><td class="box">☐</td><td dir="auto">' + esc(b.product) + '</td><td>' + formatQty(b.qty) + '</td><td>' +
        esc(b.expiry) + '</td><td>' + esc(daysText(d)) + '</td><td>' + esc(bandLabel(statusBand(d))) +
        '</td><td dir="auto">' + esc(b.location || '') + '</td><td>' + esc(money(batchValue(b))) + '</td></tr>';
    }).join('');
    $('printArea').innerHTML = '<h1>FEFO checklist — ' + esc(today) + '</h1>' +
      '<p>Work top to bottom: earliest expiry first. Tick each batch as you move, discount or remove it. Expired batches: remove and record as waste — do not sell.</p>' +
      '<table class="checklist"><thead><tr><th>✓</th><th>Product</th><th>Qty</th><th>Expiry</th><th>Days left</th><th>Status</th><th>Location</th><th>Value</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="8">No batches.</td></tr>') + '</tbody></table>';
    window.print();
  });

  /* Settings & data */
  function fillSettings() {
    $('currency').value = state.settings.currency;
    $('disc-today').value = state.settings.discounts.today;
    $('disc-soon3').value = state.settings.discounts.soon3;
    $('disc-soon7').value = state.settings.discounts.soon7;
  }
  $('saveSettingsBtn').addEventListener('click', () => {
    const fields = [['today', $('disc-today')], ['soon3', $('disc-soon3')], ['soon7', $('disc-soon7')]];
    const discounts = {};
    for (const [key, input] of fields) {
      const v = Number(input.value);
      if (input.value.trim() === '' || !Number.isFinite(v) || v < 0 || v > 95) {
        $('dataMsg').textContent = 'Discounts must be numbers between 0 and 95. Settings were not saved.';
        input.focus();
        return;
      }
      discounts[key] = Math.round(v);
    }
    state.settings = normalizeSettings({ currency: $('currency').value, discounts });
    fillSettings();
    save(); render(); $('dataMsg').textContent = 'Settings saved.';
  });
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $('exportJsonBtn').addEventListener('click', () =>
    download('expiryguard-export-' + dateOnlyString(new Date()) + '.json',
      JSON.stringify({ app: 'ExpiryGuard', version: 1, exportedAt: new Date().toISOString(), ...state }, null, 2),
      'application/json'));
  $('exportCsvBtn').addEventListener('click', () =>
    download('expiryguard-batches-' + dateOnlyString(new Date()) + '.csv',
      toCsv(state.batches, dateOnlyString(new Date())), 'text/csv;charset=utf-8'));
  $('importFile').addEventListener('change', async e => {
    const file = e.target.files[0];
    try {
      if (!file) return;
      if (file.size > 10 * 1024 * 1024) throw new Error('File is larger than 10 MB; that is not an ExpiryGuard backup.');
      const p = JSON.parse(await file.text());
      if (!p || !Array.isArray(p.batches)) throw new Error('No batches array found — is this an ExpiryGuard JSON export?');
      const { state: clean, droppedBatches, droppedWaste } = normalizeState(p);
      if (p.batches.length > 0 && clean.batches.length === 0) {
        throw new Error('None of the ' + p.batches.length + ' batches in that file could be read. Your current data was left unchanged.');
      }
      const warnings = [];
      if (p.app && p.app !== 'ExpiryGuard') warnings.push('This file says it came from “' + String(p.app).slice(0, 40) + '”, not ExpiryGuard.');
      if (droppedBatches) warnings.push(droppedBatches + ' unreadable batches will be skipped.');
      if (droppedWaste) warnings.push(droppedWaste + ' unreadable waste entries will be skipped.');
      const ok = confirm('Import ' + clean.batches.length + ' batches and ' + clean.waste.length +
        ' waste entries? This replaces your current data. Export first if you need a backup.' +
        (warnings.length ? '\n\n' + warnings.join('\n') : ''));
      if (!ok) { $('dataMsg').textContent = 'Import cancelled — your current data is unchanged.'; return; }
      state = clean;
      selectedIds.clear();
      save(); fillSettings(); resetForm(); render();
      $('dataMsg').textContent = 'Imported ' + state.batches.length + ' batches and ' + state.waste.length + ' waste entries.' +
        (droppedBatches || droppedWaste ? ' Skipped ' + droppedBatches + ' unreadable batches and ' + droppedWaste + ' waste entries.' : '');
    } catch (err) {
      $('dataMsg').textContent = 'Import failed: ' + err.message + ' Your current data is unchanged.';
    } finally {
      e.target.value = ''; // allow re-selecting the same file after a cancel/failure
    }
  });
  $('demoBtn').addEventListener('click', () => {
    if (state.batches.length && !confirm('Add demo (sample) batches alongside your current data?')) return;
    const shift = n => { const d = new Date(); d.setDate(d.getDate() + n); return dateOnlyString(d); };
    const demo = [
      ['Demo: Whole milk 1L', 18, 0.85, 1.49, 1, 'Fridge A · shelf 2'],
      ['Demo: Sourdough loaf', 9, 1.60, 3.20, 0, 'Bakery shelf'],
      ['Demo: Greek yogurt 500g', 24, 1.10, 2.40, 5, 'Fridge A · shelf 3'],
      ['Demo: Free-range eggs 10pk', 12, 2.30, 4.10, 12, 'Fridge B'],
      ['Demo: Orange juice 1L', 6, 1.25, 2.75, -1, 'Fridge A · shelf 1'],
      ['Demo: Cheddar block 350g', 15, 2.90, 5.60, 21, 'Deli fridge']
    ].map(([product, qty, cost, price, off, location]) => ({
      id: uid(), product, qty, cost, price, expiry: shift(off), received: shift(-3), location, sku: ''
    }));
    state.batches.push(...demo); save(); render();
    $('dataMsg').textContent = 'Demo data added — every sample product starts with “Demo:”. Delete them any time, or use Clear all data.';
  });
  $('clearBtn').addEventListener('click', () => {
    if (!confirm('Clear ALL batches, waste log and settings on this device? Export first if you need a backup.')) return;
    state = defaults(); selectedIds.clear(); $('printArea').innerHTML = '';
    save(); fillSettings(); resetForm(); render();
    $('dataMsg').textContent = 'All data cleared.';
  });

  /* Install prompt */
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); deferredInstall = e;
    $('installBtn').hidden = false; $('installHint').hidden = true;
  });
  $('installBtn').addEventListener('click', async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice.catch(() => {});
    deferredInstall = null; $('installBtn').hidden = true;
  });
  window.addEventListener('appinstalled', () => { $('installBtn').hidden = true; $('installHint').hidden = true; });
  if (!window.matchMedia('(display-mode: standalone)').matches && !navigator.standalone) {
    $('installHint').hidden = false;
  }

  resetForm(); fillSettings(); render();
  if (loadWarning) { $('dataMsg').textContent = loadWarning; save(true); }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .catch(() => { /* offline support is progressive enhancement */ });
  }
}
