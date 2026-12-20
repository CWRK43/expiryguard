'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  daysLeft, statusBand, bandLabel, fefoSort, batchValue, valueAtRisk,
  discountSuggestion, wasteThisMonth, toCsv, parseDateOnly,
  formatQty, formatMoney, escHtml, labelInfo, urgentIds, normalizeState
} = require('../app.js');

const TODAY = '2026-12-20';

test('daysLeft handles past, today, future and invalid dates', () => {
  assert.equal(daysLeft('2026-12-19', TODAY), -1);
  assert.equal(daysLeft('2026-12-20', TODAY), 0);
  assert.equal(daysLeft('2026-12-27', TODAY), 7);
  assert.equal(daysLeft('2027-01-20', TODAY), 31);
  assert.equal(daysLeft('not-a-date', TODAY), null);
  assert.equal(daysLeft('2026-02-30', TODAY), null);
  assert.equal(parseDateOnly('2026-13-01'), null);
});

test('status bands at every boundary', () => {
  assert.equal(statusBand(-5), 'expired');
  assert.equal(statusBand(-1), 'expired');
  assert.equal(statusBand(0), 'today');
  assert.equal(statusBand(1), 'soon3');
  assert.equal(statusBand(3), 'soon3');
  assert.equal(statusBand(4), 'soon7');
  assert.equal(statusBand(7), 'soon7');
  assert.equal(statusBand(8), 'ok');
  assert.equal(statusBand(365), 'ok');
});

test('FEFO sort: earliest expiry first, then received, then name; input untouched', () => {
  const input = [
    { product: 'Cheese', expiry: '2027-01-10', received: '2026-12-01' },
    { product: 'Milk B', expiry: '2026-12-22', received: '2026-12-18' },
    { product: 'Milk A', expiry: '2026-12-22', received: '2026-12-15' },
    { product: 'Juice', expiry: '2026-12-19', received: '2026-12-10' }
  ];
  const sorted = fefoSort(input);
  assert.deepEqual(sorted.map(b => b.product), ['Juice', 'Milk A', 'Milk B', 'Cheese']);
  assert.equal(input[0].product, 'Cheese');
});

test('value at risk per band and overall (qty x cost, <=7 days + expired)', () => {
  const batches = [
    { product: 'Expired', qty: 6, cost: 1.25, expiry: '2026-12-19' },   // 7.50 expired
    { product: 'Today', qty: 9, cost: 1.60, expiry: '2026-12-20' },     // 14.40 today
    { product: 'Soon3', qty: 18, cost: 0.85, expiry: '2026-12-22' },    // 15.30 soon3
    { product: 'Soon7', qty: 24, cost: 1.10, expiry: '2026-12-26' },    // 26.40 soon7
    { product: 'Ok', qty: 15, cost: 2.90, expiry: '2027-01-15' }        // 43.50 ok
  ];
  const r = valueAtRisk(batches, TODAY);
  assert.equal(r.perBand.expired.count, 1);
  assert.equal(r.perBand.expired.value, 7.5);
  assert.equal(r.perBand.today.value, 14.4);
  assert.equal(r.perBand.soon3.qty, 18);
  assert.ok(Math.abs(r.perBand.soon3.value - 15.3) < 1e-9);
  assert.ok(Math.abs(r.perBand.soon7.value - 26.4) < 1e-9);
  assert.ok(Math.abs(r.atRisk - 63.6) < 1e-9);
  assert.ok(Math.abs(r.total - 107.1) < 1e-9);
  assert.deepEqual(valueAtRisk([], TODAY).atRisk, 0);
  assert.equal(batchValue({ qty: 0, cost: 5 }), 0);
  assert.equal(batchValue({ qty: 'x', cost: 5 }), 0);
});

test('discount suggestion defaults, configurability, clamping, expired/ok', () => {
  assert.equal(discountSuggestion(0).percent, 50);
  assert.equal(discountSuggestion(2).percent, 30);
  assert.equal(discountSuggestion(6).percent, 15);
  assert.equal(discountSuggestion(30).percent, 0);
  const expired = discountSuggestion(-1);
  assert.equal(expired.percent, 0);
  assert.match(expired.note, /do not sell/i);
  assert.equal(discountSuggestion(0, { today: 40 }).percent, 40);
  assert.equal(discountSuggestion(2, { soon3: 200 }).percent, 95);
  assert.equal(discountSuggestion(6, { soon7: -10 }).percent, 0);
  assert.match(discountSuggestion(1).note, /suggestion only/i);
});

test('wasteThisMonth only counts the given month', () => {
  const log = [
    { date: '2026-12-02', value: 7.5 },
    { date: '2026-12-19', value: 2.5 },
    { date: '2026-11-30', value: 99 }
  ];
  assert.equal(wasteThisMonth(log, '2026-12'), 10);
  assert.equal(wasteThisMonth([], '2026-12'), 0);
});

test('CSV export escapes quotes and includes status/value', () => {
  const csv = toCsv([
    { product: 'Milk "whole", 1L', qty: 2, cost: 1.5, price: 3, expiry: '2026-12-21', received: '2026-12-18', location: 'Fridge A', sku: '123' }
  ], TODAY);
  assert.match(csv, /"product","qty"/);
  assert.match(csv, /"Milk ""whole"", 1L"/);
  assert.match(csv, /"soon3"/);
  assert.match(csv, /"3\.00"/);
});

test('invalid expiry is never reported as OK', () => {
  assert.equal(statusBand(null), null);
  assert.equal(statusBand(undefined), null);
  assert.equal(statusBand(NaN), null);
  assert.equal(bandLabel(null), 'No expiry date');
  const r = valueAtRisk([
    { product: 'Bad date', qty: 5, cost: 2, expiry: 'not-a-date' },
    null,
    { product: 'Negative', qty: -5, cost: 2, expiry: TODAY }
  ], TODAY);
  assert.equal(r.perBand.ok.count, 0);
  assert.equal(r.perBand.today.qty, 0); // negative quantity cannot subtract units
  assert.equal(r.atRisk, 0);
  assert.equal(discountSuggestion(null).percent, 0);
  assert.notEqual(parseDateOnly('0099-01-01'), null); // years < 100 are real dates
});

test('FEFO: unknown received date sorts after known ones at same expiry', () => {
  const sorted = fefoSort([
    { product: 'Unknown', expiry: '2026-12-21', received: '' },
    { product: 'Known', expiry: '2026-12-21', received: '2026-12-01' }
  ]);
  assert.deepEqual(sorted.map(b => b.product), ['Known', 'Unknown']);
});

test('formatQty trims float noise; formatMoney rounds half-up', () => {
  assert.equal(formatQty(0.1 + 0.2), '0.3');
  assert.equal(formatQty(24), '24');
  assert.equal(formatQty('x'), '0');
  assert.equal(formatMoney(1.005, '$'), '$1.01');
  assert.equal(formatMoney(2.675, '$'), '$2.68');
  assert.equal(formatMoney(3, 'USD'), 'USD 3.00');
  assert.equal(formatMoney(3, ''), '$3.00');
  assert.equal(formatMoney('x', '€'), '€0.00');
});

test('CSV export neutralises formula injection and coerces numeric fields', () => {
  const csv = toCsv([{
    product: '=2+5+cmd|calc', qty: '=SUM(A1:A9)', cost: 1, price: '@evil',
    expiry: '2026-12-21', received: '2026-12-18', location: ' +2+2', sku: '-2+3'
  }, {
    product: '\t=HYPERLINK("x")', qty: 1, cost: 1, expiry: '2026-12-21'
  }], TODAY);
  assert.ok(csv.startsWith('\uFEFF"product"'), 'UTF-8 BOM for spreadsheet apps');
  assert.match(csv, /"'=2\+5\+cmd\|calc"/);
  assert.match(csv, /"' \+2\+2"/);
  assert.match(csv, /"'-2\+3"/);
  assert.match(csv, /"'\t=HYPERLINK/);
  assert.doesNotMatch(csv, /"=SUM/); // formula in a numeric field is dropped, not exported
  assert.doesNotMatch(csv, /"@evil"/);
});

test('wasteThisMonth survives malformed entries', () => {
  assert.equal(wasteThisMonth([null, { date: 'junk', value: 5 },
    { date: '2026-12-01', value: -3 }, { date: '2026-12-02', value: 4 }], '2026-12'), 4);
});

test('escHtml escapes every HTML-significant character', () => {
  assert.equal(escHtml('<img src=x onerror="a\'b">&'),
    '&lt;img src=x onerror=&quot;a&#39;b&quot;&gt;&amp;');
  assert.equal(escHtml(null), '');
});

test('labelInfo: expired batches get no selling price; discounts apply otherwise', () => {
  const expired = labelInfo({ price: 2.75, expiry: '2026-12-19' }, TODAY);
  assert.equal(expired.expired, true);
  assert.equal(expired.price, null);
  assert.equal(expired.percent, 0);
  const today = labelInfo({ price: 3.20, expiry: TODAY }, TODAY);
  assert.equal(today.percent, 50);
  assert.ok(Math.abs(today.price - 1.60) < 1e-9);
  assert.equal(today.originalPrice, 3.20);
  assert.equal(labelInfo({ expiry: '2027-02-01' }, TODAY).price, null); // no price set
});

test('urgentIds selects today..7 days and excludes expired and OK', () => {
  const batches = [
    { id: 'expired', expiry: '2026-12-19' },
    { id: 'today', expiry: TODAY },
    { id: 'soon3', expiry: '2026-12-23' },
    { id: 'soon7', expiry: '2026-12-27' },
    { id: 'ok', expiry: '2026-12-28' }
  ];
  assert.deepEqual(urgentIds(batches, TODAY), ['today', 'soon3', 'soon7']);
});

test('normalizeState makes a hostile import safe to render', () => {
  let n = 0;
  const makeId = () => 'gen' + (++n);
  const { state, droppedBatches, droppedWaste } = normalizeState({
    batches: [
      { id: 42, product: '<script>alert(1)</script>', qty: '3', cost: '1.5', price: '-9',
        expiry: '2026-12-21', received: 'junk', location: 'x'.repeat(500), sku: { evil: true } },
      { id: 42, product: 'Duplicate id', qty: 1, cost: 1, expiry: '2026-12-22' },
      { product: 'Negative qty', qty: -5, cost: 1, expiry: '2026-12-22' },
      { product: 'Bad expiry', qty: 1, cost: 1, expiry: 'tomorrow' },
      null, 'garbage',
      { product: 'x'.repeat(500), qty: 1e12, cost: 1, expiry: '2026-12-22' }
    ],
    waste: [
      null,
      { date: '2026-12-01', product: 'Milk', qty: 2, value: 1.005 },
      { date: '2026-13-01', product: 'Bad', qty: 1, value: 1 },
      { date: '2026-12-02', product: 'Negative', qty: 1, value: -5 }
    ],
    settings: { currency: '<b>$</b>longcurrency', discounts: { today: '40', soon3: 500, soon7: 'x' } }
  }, makeId);
  assert.equal(state.batches.length, 2);
  assert.equal(droppedBatches, 5);
  assert.equal(state.batches[0].id, '42'); // numeric id becomes a usable string id
  assert.notEqual(state.batches[1].id, '42'); // duplicate id regenerated
  assert.equal(state.batches[0].qty, 3);
  assert.equal(state.batches[0].price, null); // negative price dropped, batch kept
  assert.equal(state.batches[0].received, '');
  assert.equal(state.batches[0].location.length, 60);
  assert.equal(state.batches[0].sku, '');
  assert.equal(state.waste.length, 1);
  assert.equal(droppedWaste, 3);
  assert.equal(state.waste[0].value, 1.01);
  assert.equal(state.settings.currency.length, 8);
  assert.deepEqual(state.settings.discounts, { today: 40, soon3: 95, soon7: 15 });
});

test('normalizeState round-trips a normal export unchanged in substance', () => {
  const original = {
    batches: [{ id: 'a1', product: 'Milk', qty: 18, cost: 0.85, price: 1.49,
      expiry: '2026-12-21', received: '2026-12-17', location: 'Fridge A', sku: '123' }],
    waste: [{ id: 'w1', date: '2026-12-19', product: 'Juice', qty: 6, value: 7.5 }],
    settings: { currency: '€', discounts: { today: 50, soon3: 30, soon7: 15 } }
  };
  const { state, droppedBatches, droppedWaste } = normalizeState(original);
  assert.deepEqual(state, original);
  assert.equal(droppedBatches + droppedWaste, 0);
  assert.deepEqual(normalizeState(null).state.batches, []);
  assert.deepEqual(normalizeState('junk').state.waste, []);
});

/* ---------- Bilingual (EN/FA) coverage ---------- */
const {
  STRINGS, SUPPORTED_LANGS, detectLang, translate, formatCount, formatPercent,
  formatDateDisplay, parseLocalizedNumber, daysText
} = require('../app.js');

test('i18n: both languages define identical keys and placeholders', () => {
  assert.deepEqual(SUPPORTED_LANGS, ['en', 'fa']);
  const enKeys = Object.keys(STRINGS.en).sort();
  assert.deepEqual(Object.keys(STRINGS.fa).sort(), enKeys);
  const placeholders = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
  for (const key of enKeys) {
    assert.ok(STRINGS.en[key].trim(), 'en.' + key + ' non-empty');
    assert.ok(STRINGS.fa[key].trim(), 'fa.' + key + ' non-empty');
    assert.deepEqual(placeholders(STRINGS.fa[key]), placeholders(STRINGS.en[key]),
      key + ' placeholders match across languages');
  }
});

test('i18n: no English left in Persian strings except ExpiryGuard and FEFO', () => {
  for (const [key, value] of Object.entries(STRINGS.fa)) {
    const stripped = value
      .replace(/ExpiryGuard/g, '').replace(/FEFO/g, '')
      .replace(/\{\w+\}/g, '')        // placeholders are filled at runtime
      .replace(/<\/?[a-z]+>/g, '');   // markup in the lede
    assert.doesNotMatch(stripped, /[A-Za-z]/, 'fa.' + key + ' contains Latin letters: ' + value);
    assert.doesNotMatch(stripped, /[0-9]/, 'fa.' + key + ' contains Latin digits: ' + value);
  }
  assert.match(STRINGS.fa.labelExpired, /نفروشید/);
  assert.match(STRINGS.fa.checklistIntro, /نفروشید/);
  assert.match(STRINGS.fa.suggestExpired, /نفروشید/);
});

test('i18n: language detection — saved choice wins, fa browser starts Persian', () => {
  assert.equal(detectLang('fa', 'en-US'), 'fa');
  assert.equal(detectLang('en', 'fa-IR'), 'en');
  assert.equal(detectLang(null, 'fa-IR'), 'fa');
  assert.equal(detectLang(null, 'fa'), 'fa');
  assert.equal(detectLang(undefined, 'en-GB'), 'en');
  assert.equal(detectLang('junk', 'de-DE'), 'en');
  assert.equal(detectLang(null, null), 'en');
});

test('i18n: Persian display numbers, percent, money and Jalali dates', () => {
  assert.equal(formatCount(1234, 'fa'), '۱٬۲۳۴');
  assert.equal(formatQty(2.5, 'fa'), '۲٫۵');
  assert.equal(formatQty(24), '24'); // English unchanged
  assert.equal(formatPercent(50, 'fa'), '۵۰٪');
  assert.equal(formatPercent(50, 'en'), '50%');
  assert.equal(formatMoney(1.49, 'تومان', 'fa'), '۱٫۴۹ تومان');
  assert.equal(formatMoney(1.49, '$'), '$1.49'); // English unchanged
  const faDate = formatDateDisplay('2026-12-20', 'fa');
  assert.match(faDate, /آذر/); // Jalali month name
  assert.doesNotMatch(faDate, /[0-9A-Za-z]/);
  assert.equal(formatDateDisplay('2026-12-20', 'en'), '2026-12-20');
  assert.equal(formatDateDisplay('junk', 'fa'), 'junk');
});

test('i18n: band labels, days text and discount notes in Persian', () => {
  assert.equal(bandLabel('expired', 'fa'), 'منقضی‌شده');
  assert.equal(bandLabel('ok', 'fa'), 'سالم (بیش از ۷ روز)');
  assert.equal(bandLabel(null, 'fa'), 'بدون تاریخ انقضا');
  assert.equal(bandLabel('expired'), 'Expired'); // default stays English
  assert.equal(daysText(0, 'fa'), 'امروز منقضی می‌شود');
  assert.equal(daysText(3, 'fa'), '۳ روز مانده');
  assert.equal(daysText(-2, 'fa'), '۲ روز پیش');
  assert.equal(daysText(1, 'en'), '1 day left');
  assert.match(discountSuggestion(-1, null, 'fa').note, /نفروشید/);
  assert.match(discountSuggestion(0, null, 'fa').note, /۵۰٪/);
  assert.doesNotMatch(discountSuggestion(0, null, 'fa').note, /[A-Za-z]/);
});

test('i18n: Persian digits typed into prompts parse as numbers', () => {
  assert.equal(parseLocalizedNumber('۱۲'), 12);
  assert.equal(parseLocalizedNumber('۲٫۵'), 2.5);
  assert.equal(parseLocalizedNumber('١٢'), 12);
  assert.equal(parseLocalizedNumber('1,234'), 1234);
  assert.ok(Number.isNaN(parseLocalizedNumber('')));
  assert.ok(Number.isNaN(parseLocalizedNumber('abc')));
});

test('i18n: translate fills placeholders and falls back safely', () => {
  assert.equal(translate('fa', 'unitsCount', { n: '۳' }), '۳ واحد');
  assert.equal(translate('xx', 'wasteH'), 'Waste log');
  assert.equal(translate('fa', 'no-such-key'), 'no-such-key');
});

test('i18n: CSV export is language-neutral data and stays injection-safe', () => {
  const csv = toCsv([{ product: '=2+5', qty: 2, cost: 1.5, expiry: '2026-12-21' }], TODAY);
  assert.match(csv, /"product","qty","unit_cost"/); // Latin headers are the data format
  assert.match(csv, /"'=2\+5"/);
  assert.doesNotMatch(csv, /[۰-۹]/); // no Persian digits leak into data export
});
