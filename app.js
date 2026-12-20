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
const BAND_KEYS = { expired: 'bandExpired', today: 'bandToday', soon3: 'bandSoon3', soon7: 'bandSoon7', ok: 'bandOk' };
function bandLabel(band, lang) { return translate(lang || 'en', BAND_KEYS[band] || 'bandNone'); }
/* ---------- Internationalisation (English / Persian) ----------
   Every user-visible string lives here so coverage can be tested: both
   languages must define exactly the same keys with the same placeholders.
   Stored data (batches, waste log, settings) is never translated; only the
   display is. CSV/JSON exports stay language-neutral data. */
const SUPPORTED_LANGS = ['en', 'fa'];
const STRINGS = {
  en: {
    title: 'ExpiryGuard — FEFO expiry queue for small shops',
    metaDescription: 'ExpiryGuard — a FEFO expiry queue for small shops. Track batches by expiry date, see value at risk of waste, and print price and expiry labels. Works offline.',
    skip: 'Skip to expiry queue',
    tagline: 'FEFO expiry queue for small shops',
    installApp: 'Install app',
    installHint: 'Tip: use your browser menu (“Install app” / “Add to Home screen”) to install ExpiryGuard for offline use.',
    lede: 'Sell <strong>First-Expired, First-Out</strong>. See what expires first, what money is at risk of waste, and print shelf labels — all on this device. Not accounting software.',
    language: 'Language',
    summaryH: 'Value at risk',
    addH: 'Add a batch',
    editH: 'Edit batch',
    product: 'Product *',
    productPh: 'e.g. Whole milk 1L',
    quantity: 'Quantity *',
    qtyPh: '24',
    unitCost: 'Unit cost *',
    costPh: '0.85',
    sellingPrice: 'Selling price (optional)',
    pricePh: '1.49',
    expiryDate: 'Expiry date *',
    receivedDate: 'Received date',
    location: 'Location / shelf (optional)',
    locationPh: 'Fridge A · shelf 2',
    sku: 'Barcode / SKU (optional)',
    skuPh: '5012345678900',
    saveAdd: 'Add batch',
    saveEdit: 'Save changes',
    cancelEdit: 'Cancel edit',
    queueH: 'FEFO queue',
    queueSub: '(earliest expiry first)',
    search: 'Search',
    searchPh: 'Product, SKU, location…',
    status: 'Status',
    statusAll: 'All statuses',
    printLabels: 'Print labels for selected',
    printChecklist: 'Print FEFO checklist',
    selectUrgent: 'Select expiring today–7 days',
    clearSelection: 'Clear label selection',
    wasteH: 'Waste log',
    settingsH: 'Settings & data',
    currency: 'Currency symbol / code',
    currencyPh: '$',
    discToday: 'Suggested discount — expires today (%)',
    discSoon3: 'Suggested discount — 1–3 days (%)',
    discSoon7: 'Suggested discount — 4–7 days (%)',
    discountNote: 'Discounts are only suggestions to help you decide — check your margins and local rules before reducing prices. Expired food should not be sold.',
    saveSettings: 'Save settings',
    exportJson: 'Export JSON',
    exportCsv: 'Export CSV (batches)',
    importJson: 'Import JSON',
    demoBtn: 'Load demo data (sample only)',
    clearBtn: 'Clear all data',
    privacyNote: 'Privacy: everything is stored only in this browser (localStorage). No account, no tracking, and no third-party network requests. Export regularly as your backup.',
    footer: 'ExpiryGuard · Works offline after first load · Your data never leaves this device unless you export it.',
    bandExpired: 'Expired',
    bandToday: 'Expires today',
    bandSoon3: '1–3 days',
    bandSoon7: '4–7 days',
    bandOk: 'OK (> 7 days)',
    bandNone: 'No expiry date',
    unitsCount: '{n} units',
    riskTotal: 'Value at risk (expired or expiring within 7 days): {risk}  ·  Total stock value at cost: {total}',
    selectionNone: 'No batches selected for labels yet.',
    selectionOne: '{n} batch selected for labels.',
    selectionMany: '{n} batches selected for labels.',
    emptyNoMatch: 'No batches match your search or status filter.',
    emptyNone: 'No batches yet. Add a batch above, or load the clearly-labelled demo data in Settings & data.',
    wasteMonth: 'Wasted this month: {amount} ({n} entries)',
    wasteEntry: '{date} — {product}: {qty} units, {amount} wasted',
    wasteNone: 'No waste recorded yet.',
    metaQty: 'Qty {qty}',
    metaCost: 'cost {amount} each',
    metaValue: 'value {amount}',
    metaPrice: 'price {amount}',
    metaExpiry: 'expiry {date} ({days})',
    metaReceived: 'received {date}',
    metaLocation: 'Location: {location}',
    metaSku: 'SKU {sku}',
    labelCheckbox: 'Label',
    sellRemove: 'Sell / remove',
    markWasted: 'Mark wasted',
    edit: 'Edit',
    delete: 'Delete',
    suggestExpired: 'Expired — do not sell; remove and record as waste.',
    suggestPercent: 'Suggestion only: consider {percent} off.',
    suggestPriceExtra: ' That would make the price about {amount}.',
    daysNone: 'no expiry date',
    daysAgoOne: '{n} day ago',
    daysAgoMany: '{n} days ago',
    daysToday: 'expires today',
    daysLeftOne: '{n} day left',
    daysLeftMany: '{n} days left',
    askQty: '{verb} how many units of “{product}”? (in stock: {qty})',
    qtyMin: 'Enter a quantity of at least 0.001.',
    qtyTooMany: 'That is more than the quantity in stock ({qty}).',
    confirmSellExpired: '“{product}” is expired and should not be sold. Remove it without recording waste? Choose Cancel and use “Mark wasted” instead to log the loss.',
    confirmDelete: 'Delete batch “{product}” (expiry {date})? This cannot be undone.',
    formPriceNegative: 'Selling price cannot be negative.',
    formInvalid: 'Please check product, quantity (above 0), unit cost (0 or more) and expiry date.',
    formSaved: 'Saved “{product}”.',
    printLabelsAlert: 'Tick “Label” on at least one batch first (or use “Select expiring today–7 days”).',
    labelExpired: 'EXPIRED — DO NOT SELL',
    labelDiscount: '{percent} off (suggested) · was {amount}',
    labelUseBy: 'Use by {date}',
    checklistTitle: 'FEFO checklist — {date}',
    checklistIntro: 'Work top to bottom: earliest expiry first. Tick each batch as you move, discount or remove it. Expired batches: remove and record as waste — do not sell.',
    colProduct: 'Product',
    colQty: 'Qty',
    colExpiry: 'Expiry',
    colDaysLeft: 'Days left',
    colStatus: 'Status',
    colLocation: 'Location',
    colValue: 'Value',
    checklistEmpty: 'No batches.',
    settingsDiscountInvalid: 'Discounts must be numbers between 0 and 95. Settings were not saved.',
    settingsSaved: 'Settings saved.',
    importTooLarge: 'File is larger than 10 MB; that is not an ExpiryGuard backup.',
    importNoBatches: 'No batches array found — is this an ExpiryGuard JSON export?',
    importNoneReadable: 'None of the {n} batches in that file could be read. Your current data was left unchanged.',
    importWrongApp: 'This file says it came from “{app}”, not ExpiryGuard.',
    importDroppedBatches: '{n} unreadable batches will be skipped.',
    importDroppedWaste: '{n} unreadable waste entries will be skipped.',
    importConfirm: 'Import {batches} batches and {waste} waste entries? This replaces your current data. Export first if you need a backup.',
    importCancelled: 'Import cancelled — your current data is unchanged.',
    importDone: 'Imported {batches} batches and {waste} waste entries.',
    importSkipped: ' Skipped {batches} unreadable batches and {waste} waste entries.',
    importFailed: 'Import failed: {error} Your current data is unchanged.',
    importBadJson: 'That file is not a readable ExpiryGuard backup.',
    demoConfirm: 'Add demo (sample) batches alongside your current data?',
    demoAdded: 'Demo data added — every sample product starts with “Demo:”. Delete them any time, or use Clear all data.',
    demo1Name: 'Demo: Whole milk 1L', demo1Loc: 'Fridge A · shelf 2',
    demo2Name: 'Demo: Sourdough loaf', demo2Loc: 'Bakery shelf',
    demo3Name: 'Demo: Greek yogurt 500g', demo3Loc: 'Fridge A · shelf 3',
    demo4Name: 'Demo: Free-range eggs 10pk', demo4Loc: 'Fridge B',
    demo5Name: 'Demo: Orange juice 1L', demo5Loc: 'Fridge A · shelf 1',
    demo6Name: 'Demo: Cheddar block 350g', demo6Loc: 'Deli fridge',
    clearConfirm: 'Clear ALL batches, waste log and settings on this device? Export first if you need a backup.',
    cleared: 'All data cleared.',
    loadDropped: 'Some saved entries were unreadable and were skipped ({batches} batches, {waste} waste entries). Export a backup to check your data.',
    loadReset: 'Saved data could not be read and was reset. Import a JSON backup if you have one.',
    saveFailed: 'Could not save on this device (browser storage may be full or blocked). Export a JSON backup now so you do not lose data.'
  },
  fa: {
    title: 'ExpiryGuard — صف انقضای FEFO برای مغازه‌های کوچک',
    metaDescription: 'ExpiryGuard — صف انقضای FEFO برای مغازه‌های کوچک. بچ‌ها را بر اساس تاریخ انقضا پیگیری کنید، ارزش در معرض ضایعات را ببینید و برچسب قیمت و انقضا چاپ کنید. آفلاین کار می‌کند.',
    skip: 'پرش به صف انقضا',
    tagline: 'صف انقضای FEFO برای مغازه‌های کوچک',
    installApp: 'نصب برنامه',
    installHint: 'نکته: از منوی مرورگر («نصب برنامه» / «افزودن به صفحهٔ اصلی») ExpiryGuard را برای استفادهٔ آفلاین نصب کنید.',
    lede: 'اول آن‌چه زودتر منقضی می‌شود را بفروشید (<strong>FEFO</strong>). ببینید چه چیزی زودتر منقضی می‌شود، چه مبلغی در معرض ضایعات است و برچسب قفسه چاپ کنید — همه روی همین دستگاه. این نرم‌افزار حسابداری نیست.',
    language: 'زبان',
    summaryH: 'ارزش در معرض خطر',
    addH: 'افزودن بچ',
    editH: 'ویرایش بچ',
    product: 'کالا *',
    productPh: 'مثلاً شیر کامل ۱ لیتر',
    quantity: 'تعداد *',
    qtyPh: '۲۴',
    unitCost: 'هزینهٔ هر واحد *',
    costPh: '۰٫۸۵',
    sellingPrice: 'قیمت فروش (اختیاری)',
    pricePh: '۱٫۴۹',
    expiryDate: 'تاریخ انقضا *',
    receivedDate: 'تاریخ دریافت',
    location: 'مکان / قفسه (اختیاری)',
    locationPh: 'یخچال الف · قفسهٔ ۲',
    sku: 'بارکد / کد کالا (اختیاری)',
    skuPh: 'کد روی بسته',
    saveAdd: 'افزودن بچ',
    saveEdit: 'ذخیرهٔ تغییرات',
    cancelEdit: 'لغو ویرایش',
    queueH: 'صف FEFO',
    queueSub: '(نزدیک‌ترین انقضا اول)',
    search: 'جست‌وجو',
    searchPh: 'کالا، کد کالا، مکان…',
    status: 'وضعیت',
    statusAll: 'همهٔ وضعیت‌ها',
    printLabels: 'چاپ برچسب‌های انتخاب‌شده',
    printChecklist: 'چاپ چک‌لیست FEFO',
    selectUrgent: 'انتخاب منقضی‌شونده‌های امروز تا ۷ روز آینده',
    clearSelection: 'پاک‌کردن انتخاب برچسب‌ها',
    wasteH: 'لاگ ضایعات',
    settingsH: 'تنظیمات و داده‌ها',
    currency: 'نماد یا کد ارز',
    currencyPh: 'تومان',
    discToday: 'تخفیف پیشنهادی — منقضی‌شوندهٔ امروز (٪)',
    discSoon3: 'تخفیف پیشنهادی — ۱ تا ۳ روز (٪)',
    discSoon7: 'تخفیف پیشنهادی — ۴ تا ۷ روز (٪)',
    discountNote: 'تخفیف‌ها فقط پیشنهادند تا در تصمیم‌گیری کمک کنند — پیش از کاهش قیمت، حاشیهٔ سود و قوانین محلی را بررسی کنید. غذای منقضی‌شده نباید فروخته شود.',
    saveSettings: 'ذخیرهٔ تنظیمات',
    exportJson: 'خروجی فایل پشتیبان',
    exportCsv: 'خروجی صفحه‌گسترده (بچ‌ها)',
    importJson: 'ورود فایل پشتیبان',
    demoBtn: 'بارگذاری دادهٔ نمونه (فقط نمونه)',
    clearBtn: 'پاک‌کردن همهٔ داده‌ها',
    privacyNote: 'حریم خصوصی: همه‌چیز فقط در همین مرورگر ذخیره می‌شود. بدون حساب کاربری، بدون ردیابی و بدون هیچ درخواست شبکه‌ای به شخص ثالث. برای پشتیبان‌گیری، مرتب خروجی بگیرید.',
    footer: 'ExpiryGuard · پس از نخستین بارگذاری آفلاین کار می‌کند · داده‌های شما هرگز از این دستگاه خارج نمی‌شود، مگر خودتان خروجی بگیرید.',
    bandExpired: 'منقضی‌شده',
    bandToday: 'امروز منقضی می‌شود',
    bandSoon3: '۱ تا ۳ روز',
    bandSoon7: '۴ تا ۷ روز',
    bandOk: 'سالم (بیش از ۷ روز)',
    bandNone: 'بدون تاریخ انقضا',
    unitsCount: '{n} واحد',
    riskTotal: 'ارزش در معرض خطر (منقضی‌شده یا منقضی‌شونده تا ۷ روز آینده): {risk} · مجموع ارزش موجودی به قیمت تمام‌شده: {total}',
    selectionNone: 'هنوز بچی برای برچسب انتخاب نشده است.',
    selectionOne: '{n} بچ برای برچسب انتخاب شده است.',
    selectionMany: '{n} بچ برای برچسب انتخاب شده است.',
    emptyNoMatch: 'هیچ بچی با جست‌وجو یا پالایهٔ وضعیت شما هم‌خوان نیست.',
    emptyNone: 'هنوز بچی نیست. در بالا بچ اضافه کنید یا دادهٔ نمونهٔ مشخص‌شده را در «تنظیمات و داده‌ها» بارگذاری کنید.',
    wasteMonth: 'ضایعات این ماه: {amount} ({n} مورد)',
    wasteEntry: '{date} — {product}: {qty} واحد، {amount} ضایعات',
    wasteNone: 'هنوز ضایعاتی ثبت نشده است.',
    metaQty: 'تعداد {qty}',
    metaCost: 'هزینهٔ هر واحد {amount}',
    metaValue: 'ارزش {amount}',
    metaPrice: 'قیمت {amount}',
    metaExpiry: 'انقضا {date} ({days})',
    metaReceived: 'دریافت {date}',
    metaLocation: 'مکان: {location}',
    metaSku: 'کد کالا {sku}',
    labelCheckbox: 'برچسب',
    sellRemove: 'فروش / حذف',
    markWasted: 'ثبت به‌عنوان ضایعات',
    edit: 'ویرایش',
    delete: 'حذف',
    suggestExpired: 'منقضی شده است — نفروشید؛ حذف کنید و به‌عنوان ضایعات ثبت کنید.',
    suggestPercent: 'فقط پیشنهاد است: {percent} تخفیف را در نظر بگیرید.',
    suggestPriceExtra: ' در این صورت قیمت حدود {amount} می‌شود.',
    daysNone: 'بدون تاریخ انقضا',
    daysAgoOne: '{n} روز پیش',
    daysAgoMany: '{n} روز پیش',
    daysToday: 'امروز منقضی می‌شود',
    daysLeftOne: '{n} روز مانده',
    daysLeftMany: '{n} روز مانده',
    askQty: '{verb} چند واحد از «{product}»؟ (موجودی: {qty})',
    qtyMin: 'تعدادی دست‌کم ۰٫۰۰۱ وارد کنید.',
    qtyTooMany: 'این مقدار از تعداد موجود در انبار ({qty}) بیشتر است.',
    confirmSellExpired: '«{product}» منقضی شده است و نباید فروخته شود. بدون ثبت ضایعات حذف شود؟ برای ثبت زیان، «لغو» را بزنید و از «ثبت به‌عنوان ضایعات» استفاده کنید.',
    confirmDelete: 'بچ «{product}» (انقضا {date}) حذف شود؟ این کار برگشت‌پذیر نیست.',
    formPriceNegative: 'قیمت فروش نمی‌تواند منفی باشد.',
    formInvalid: 'لطفاً کالا، تعداد (بیش از ۰)، هزینهٔ هر واحد (۰ یا بیشتر) و تاریخ انقضا را بررسی کنید.',
    formSaved: '«{product}» ذخیره شد.',
    printLabelsAlert: 'نخست روی دست‌کم یک بچ، «برچسب» را تیک بزنید (یا از «انتخاب منقضی‌شونده‌های امروز تا ۷ روز آینده» استفاده کنید).',
    labelExpired: 'منقضی شده — نفروشید',
    labelDiscount: '{percent} تخفیف (پیشنهادی) · قیمت قبلی {amount}',
    labelUseBy: 'تاریخ مصرف: {date}',
    checklistTitle: 'چک‌لیست FEFO — {date}',
    checklistIntro: 'از بالا به پایین پیش بروید: نزدیک‌ترین انقضا اول. هر بچ را هنگام جابه‌جایی، تخفیف یا حذف تیک بزنید. بچ‌های منقضی‌شده: حذف و به‌عنوان ضایعات ثبت کنید — نفروشید.',
    colProduct: 'کالا',
    colQty: 'تعداد',
    colExpiry: 'انقضا',
    colDaysLeft: 'روزهای مانده',
    colStatus: 'وضعیت',
    colLocation: 'مکان',
    colValue: 'ارزش',
    checklistEmpty: 'بچی نیست.',
    settingsDiscountInvalid: 'تخفیف‌ها باید عددی میان ۰ تا ۹۵ باشند. تنظیمات ذخیره نشد.',
    settingsSaved: 'تنظیمات ذخیره شد.',
    importTooLarge: 'حجم فایل بیش از ۱۰ مگابایت است؛ این فایل، پشتیبان ExpiryGuard نیست.',
    importNoBatches: 'فهرست بچ‌ها در فایل پیدا نشد — آیا این خروجی پشتیبان ExpiryGuard است؟',
    importNoneReadable: 'هیچ‌یک از {n} بچ آن فایل خوانا نبود. داده‌های فعلی شما دست‌نخورده ماند.',
    importWrongApp: 'این فایل می‌گوید از «{app}» آمده است، نه ExpiryGuard.',
    importDroppedBatches: '{n} بچ ناخوانا رد خواهد شد.',
    importDroppedWaste: '{n} مورد ضایعات ناخوانا رد خواهد شد.',
    importConfirm: '{batches} بچ و {waste} مورد ضایعات وارد شود؟ این کار جایگزین داده‌های فعلی شما می‌شود. اگر به پشتیبان نیاز دارید، نخست خروجی بگیرید.',
    importCancelled: 'ورود لغو شد — داده‌های فعلی شما دست‌نخورده است.',
    importDone: '{batches} بچ و {waste} مورد ضایعات وارد شد.',
    importSkipped: ' {batches} بچ ناخوانا و {waste} مورد ضایعات رد شد.',
    importFailed: 'ورود ناموفق بود: {error} داده‌های فعلی شما دست‌نخورده است.',
    importBadJson: 'فایل خوانا نیست و قالب پشتیبان معتبر ندارد.',
    demoConfirm: 'بچ‌های نمونه کنار داده‌های فعلی شما افزوده شوند؟',
    demoAdded: 'دادهٔ نمونه افزوده شد — نام همهٔ کالاهای نمونه با «نمونه:» آغاز می‌شود. هر وقت خواستید حذفشان کنید یا از «پاک‌کردن همهٔ داده‌ها» استفاده کنید.',
    demo1Name: 'نمونه: شیر کامل ۱ لیتر', demo1Loc: 'یخچال الف · قفسهٔ ۲',
    demo2Name: 'نمونه: نان خمیرترش', demo2Loc: 'قفسهٔ نانوایی',
    demo3Name: 'نمونه: ماست یونانی ۵۰۰ گرم', demo3Loc: 'یخچال الف · قفسهٔ ۳',
    demo4Name: 'نمونه: تخم‌مرغ آزاد ۱۰ عددی', demo4Loc: 'یخچال ب',
    demo5Name: 'نمونه: آب‌پرتقال ۱ لیتر', demo5Loc: 'یخچال الف · قفسهٔ ۱',
    demo6Name: 'نمونه: پنیر چدار ۳۵۰ گرم', demo6Loc: 'یخچال لبنیات',
    clearConfirm: 'همهٔ بچ‌ها، لاگ ضایعات و تنظیمات روی این دستگاه پاک شوند؟ اگر به پشتیبان نیاز دارید، نخست خروجی بگیرید.',
    cleared: 'همهٔ داده‌ها پاک شد.',
    loadDropped: 'برخی موارد ذخیره‌شده ناخوانا بودند و رد شدند ({batches} بچ، {waste} مورد ضایعات). برای بررسی داده‌هایتان پشتیبان خروجی بگیرید.',
    loadReset: 'داده‌های ذخیره‌شده خوانده نشد و بازنشانی شد. اگر پشتیبان دارید، آن را وارد کنید.',
    saveFailed: 'روی این دستگاه ذخیره نشد (ممکن است فضای مرورگر پر یا مسدود باشد). همین حالا پشتیبان خروجی بگیرید تا داده‌ای از دست ندهید.'
  }
};
/* A saved choice always wins; otherwise a Persian browser language starts
   in Persian and everything else in English. */
function detectLang(stored, navigatorLanguage) {
  if (SUPPORTED_LANGS.includes(stored)) return stored;
  return /^fa\b/i.test(String(navigatorLanguage || '')) ? 'fa' : 'en';
}
function translate(lang, key, params) {
  const table = STRINGS[lang] || STRINGS.en;
  let s = (key in table) ? table[key] : (STRINGS.en[key] || key);
  for (const [k, v] of Object.entries(params || {})) s = s.split('{' + k + '}').join(String(v));
  return s;
}
function localeOf(lang) { return lang === 'fa' ? 'fa-IR' : 'en-US'; }
function formatCount(n, lang) {
  const v = Number(n);
  if (!Number.isFinite(v)) return lang === 'fa' ? '۰' : '0';
  try { return new Intl.NumberFormat(localeOf(lang)).format(v); } catch (e) { return String(v); }
}
function formatPercent(p, lang) {
  const v = Number(p);
  if (!Number.isFinite(v)) return lang === 'fa' ? '۰٪' : '0%';
  if (lang !== 'fa') return v + '%';
  try { return new Intl.NumberFormat('fa-IR', { style: 'percent', maximumFractionDigits: 0 }).format(v / 100); }
  catch (e) { return formatCount(v, lang) + '٪'; }
}
/* Display date: Persian shows the Jalali calendar with Persian digits;
   English keeps the unambiguous ISO date. Stored dates never change. */
function formatDateDisplay(iso, lang) {
  const dt = parseDateOnly(iso);
  if (!dt) return String(iso || '');
  if (lang !== 'fa') return String(iso).trim();
  try {
    return new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(dt);
  } catch (e) { return String(iso).trim(); }
}
/* Accept Persian/Arabic digits and separators typed into prompts, so a
   Persian user is never forced to switch keyboard layout for a quantity. */
function parseLocalizedNumber(raw) {
  if (typeof raw === 'number') return raw;
  const s = String(raw ?? '')
    .replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))
    .replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c))
    .replace(/٫/g, '.').replace(/[٬,]/g, '').trim();
  return s === '' ? NaN : Number(s);
}
function daysText(d, lang) {
  if (d === null || d === undefined || !Number.isFinite(d)) return translate(lang, 'daysNone');
  if (d < 0) return translate(lang, Math.abs(d) === 1 ? 'daysAgoOne' : 'daysAgoMany', { n: formatCount(Math.abs(d), lang) });
  if (d === 0) return translate(lang, 'daysToday');
  return translate(lang, d === 1 ? 'daysLeftOne' : 'daysLeftMany', { n: formatCount(d, lang) });
}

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
function discountSuggestion(days, settings, lang) {
  const cfg = Object.assign({}, DEFAULT_DISCOUNTS, settings || {});
  const band = statusBand(days);
  if (band === 'expired') return { percent: 0, band, note: translate(lang || 'en', 'suggestExpired') };
  if (band === 'ok' || band === null) return { percent: 0, band, note: '' };
  const raw = Number(cfg[band]);
  const percent = Number.isFinite(raw) ? Math.min(95, Math.max(0, Math.round(raw))) : DEFAULT_DISCOUNTS[band];
  return { percent, band, note: percent > 0 ? translate(lang || 'en', 'suggestPercent', { percent: formatPercent(percent, lang || 'en') }) : '' };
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
function formatQty(n, lang) {
  const v = Number(n);
  if (!Number.isFinite(v)) return lang === 'fa' ? '۰' : '0';
  const r = Math.round(v * 1000) / 1000;
  const clean = Object.is(r, -0) ? 0 : r;
  if (lang !== 'fa') return String(clean);
  try { return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 3 }).format(clean); }
  catch (e) { return String(clean); }
}
function roundMoney(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 100 + (v >= 0 ? 1e-6 : -1e-6)) / 100;
}
function formatMoney(n, currency, lang) {
  const cur = (typeof currency === 'string' && currency.trim()) ? currency.trim() : '$';
  if (lang === 'fa') {
    let v;
    try { v = new Intl.NumberFormat('fa-IR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(roundMoney(n)); }
    catch (e) { v = roundMoney(n).toFixed(2); }
    return v + ' ' + cur; // Persian puts the amount before the currency
  }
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
    normalizeBatch, normalizeWasteEntry, normalizeSettings, normalizeState, LIMITS,
    STRINGS, SUPPORTED_LANGS, detectLang, translate, formatCount, formatPercent,
    formatDateDisplay, parseLocalizedNumber, daysText
  };
}

/* ---------- Browser app ---------- */
if (typeof document !== 'undefined') {
  const KEY = 'expiryguard.v1';
  /* The language choice lives under its own key: switching language (or
     clearing/importing data) can never damage batches or the waste log,
     and the choice is not part of JSON exports. */
  const LANG_KEY = 'expiryguard.lang';
  const $ = id => document.getElementById(id);
  let storedLang = null;
  try { storedLang = localStorage.getItem(LANG_KEY); } catch (e) { /* storage blocked: fall back to detection */ }
  let lang = detectLang(storedLang, navigator.language);
  const tr = (key, params) => translate(lang, key, params);
  let loadWarning = '';
  let state = load();
  let deferredInstall = null;
  const selectedIds = new Set(); // label selection survives search/filter/re-render

  function defaults() {
    return { batches: [], waste: [], settings: { currency: lang === 'fa' ? 'تومان' : '$', discounts: { ...DEFAULT_DISCOUNTS } } };
  }
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      const { state: clean, droppedBatches, droppedWaste } = normalizeState(JSON.parse(raw));
      if (droppedBatches || droppedWaste) {
        loadWarning = tr('loadDropped', { batches: formatCount(droppedBatches, lang), waste: formatCount(droppedWaste, lang) });
      }
      return clean;
    } catch (e) {
      loadWarning = tr('loadReset');
      return defaults();
    }
  }
  function save(quiet) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
    catch (e) {
      if (!quiet) alert(tr('saveFailed'));
      return false;
    }
  }
  function money(n) { return formatMoney(n, state.settings.currency, lang); }
  const esc = escHtml;
  const fmtDate = iso => formatDateDisplay(iso, lang);

  function applyLanguage() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
    document.title = tr('title');
    $('metaDesc').setAttribute('content', tr('metaDescription'));
    for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = tr(el.dataset.i18n);
    for (const el of document.querySelectorAll('[data-i18n-html]')) el.innerHTML = tr(el.dataset.i18nHtml);
    for (const el of document.querySelectorAll('[data-i18n-ph]')) el.placeholder = tr(el.dataset.i18nPh);
    for (const el of document.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', tr(el.dataset.i18nAria));
    $('langEnBtn').setAttribute('aria-pressed', String(lang === 'en'));
    $('langFaBtn').setAttribute('aria-pressed', String(lang === 'fa'));
    const editing = Boolean($('f-id').value);
    $('saveBtn').textContent = tr(editing ? 'saveEdit' : 'saveAdd');
    $('add-h').textContent = tr(editing ? 'editH' : 'addH');
    $('printArea').setAttribute('lang', lang);
    $('printArea').setAttribute('dir', document.documentElement.dir);
    $('printArea').innerHTML = ''; // never print a stale sheet in the old language
  }
  function setLang(next) {
    if (!SUPPORTED_LANGS.includes(next) || next === lang) return;
    lang = next;
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* choice still applies for this session */ }
    $('formMsg').textContent = '';
    $('dataMsg').textContent = '';
    applyLanguage();
    render();
  }
  $('langEnBtn').addEventListener('click', () => setLang('en'));
  $('langFaBtn').addEventListener('click', () => setLang('fa'));

  function selectionText() {
    if (!selectedIds.size) return tr('selectionNone');
    return tr(selectedIds.size === 1 ? 'selectionOne' : 'selectionMany', { n: formatCount(selectedIds.size, lang) });
  }

  function render() {
    const today = dateOnlyString(new Date());
    // Prune label selections for batches that no longer exist.
    const liveIds = new Set(state.batches.map(b => b.id));
    for (const id of [...selectedIds]) if (!liveIds.has(id)) selectedIds.delete(id);
    $('selectionMsg').textContent = selectionText();

    const risk = valueAtRisk(state.batches, today);
    $('summary').innerHTML = BANDS.map(band => {
      const b = risk.perBand[band];
      return '<div class="band band-' + band + '"><b>' + formatCount(b.count, lang) + '</b><span>' + esc(bandLabel(band, lang)) +
        ' · ' + esc(tr('unitsCount', { n: formatQty(b.qty, lang) })) + '</span><span class="val">' + esc(money(b.value)) + '</span></div>';
    }).join('');
    $('riskTotal').textContent = tr('riskTotal', { risk: money(risk.atRisk), total: money(risk.total) });

    const normDigits = s => String(s || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))
      .replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).toLowerCase();
    const q = normDigits($('search').value.trim());
    const filter = $('statusFilter').value;
    const visible = fefoSort(state.batches).filter(b => {
      const band = statusBand(daysLeft(b.expiry, today));
      if (filter !== 'all' && band !== filter) return false;
      if (!q) return true;
      return [b.product, b.sku, b.location].some(v => normDigits(v).includes(q));
    });

    $('batchList').innerHTML = visible.map(b => {
      const d = daysLeft(b.expiry, today), band = statusBand(d);
      const sug = discountSuggestion(d, state.settings.discounts, lang);
      let sugHtml = '';
      if (sug.note) {
        let extra = '';
        if (sug.percent > 0 && Number(b.price) > 0) {
          extra = tr('suggestPriceExtra', { amount: money(Number(b.price) * (1 - sug.percent / 100)) });
        }
        sugHtml = '<p class="suggest"><span aria-hidden="true">💡</span> ' + esc(sug.note + extra) + '</p>';
      }
      const meta = [
        tr('metaQty', { qty: formatQty(b.qty, lang) }),
        tr('metaCost', { amount: money(b.cost) }),
        tr('metaValue', { amount: money(batchValue(b)) }),
        Number(b.price) > 0 ? tr('metaPrice', { amount: money(b.price) }) : null,
        tr('metaExpiry', { date: fmtDate(b.expiry), days: daysText(d, lang) }),
        b.received ? tr('metaReceived', { date: fmtDate(b.received) }) : null,
        b.location ? tr('metaLocation', { location: b.location }) : null,
        b.sku ? tr('metaSku', { sku: b.sku }) : null
      ].filter(Boolean).join(' · ');
      return '<article class="batch batch-' + (band || 'ok') + '">' +
        '<div class="batch-head"><h3 dir="auto">' + esc(b.product) + '</h3>' +
        '<span class="pill pill-' + (band || 'ok') + '">' + esc(bandLabel(band, lang)) + '</span></div>' +
        '<p class="meta" dir="auto">' + esc(meta) + '</p>' + sugHtml +
        '<div class="actions">' +
        '<label class="select-label"><input type="checkbox" class="label-check" value="' + esc(b.id) + '"' +
        (selectedIds.has(b.id) ? ' checked' : '') + '> ' + esc(tr('labelCheckbox')) + '</label>' +
        '<button type="button" class="btn btn-small" data-act="sell" data-id="' + esc(b.id) + '">' + esc(tr('sellRemove')) + '</button>' +
        '<button type="button" class="btn btn-small" data-act="waste" data-id="' + esc(b.id) + '">' + esc(tr('markWasted')) + '</button>' +
        '<button type="button" class="btn btn-small" data-act="edit" data-id="' + esc(b.id) + '">' + esc(tr('edit')) + '</button>' +
        '<button type="button" class="btn btn-small btn-danger" data-act="delete" data-id="' + esc(b.id) + '">' + esc(tr('delete')) + '</button>' +
        '</div></article>';
    }).join('');
    $('emptyMsg').hidden = visible.length > 0;
    $('emptyMsg').textContent = state.batches.length ? tr('emptyNoMatch') : tr('emptyNone');

    $('wasteMonth').textContent = tr('wasteMonth', {
      amount: money(wasteThisMonth(state.waste)),
      n: formatCount(state.waste.filter(w => String(w.date).startsWith(today.slice(0, 7))).length, lang)
    });
    $('wasteList').innerHTML = [...state.waste].slice(-20).reverse().map(w =>
      '<li dir="auto">' + esc(tr('wasteEntry', {
        date: fmtDate(w.date), product: w.product, qty: formatQty(w.qty, lang), amount: money(w.value)
      })) + '</li>').join('') ||
      '<li class="muted">' + esc(tr('wasteNone')) + '</li>';
  }

  function askQty(b, verbKey) {
    // The prompt's prefilled value stays a plain machine number so confirming
    // it as-is always parses; typed Persian digits are accepted too.
    const raw = prompt(tr('askQty', { verb: tr(verbKey), product: b.product, qty: formatQty(b.qty, lang) }), formatQty(b.qty));
    if (raw === null) return null;
    const n = parseLocalizedNumber(raw);
    if (!Number.isFinite(n) || n < 0.001) { alert(tr('qtyMin')); return null; }
    if (n > Number(b.qty)) { alert(tr('qtyTooMany', { qty: formatQty(b.qty, lang) })); return null; }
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
    $('selectionMsg').textContent = selectionText();
  });
  $('batchList').addEventListener('click', e => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const b = state.batches.find(x => x.id === btn.dataset.id);
    if (!b) return;
    const act = btn.dataset.act;
    if (act === 'sell') {
      if (statusBand(daysLeft(b.expiry, dateOnlyString(new Date()))) === 'expired' &&
          !confirm(tr('confirmSellExpired', { product: b.product }))) return;
      const n = askQty(b, 'sellRemove'); if (n === null) return;
      reduceQty(b, n);
    } else if (act === 'waste') {
      const n = askQty(b, 'markWasted'); if (n === null) return;
      state.waste.push({ id: uid(), date: dateOnlyString(new Date()), product: b.product, qty: n, value: roundMoney(n * (Number(b.cost) || 0)) });
      reduceQty(b, n);
    } else if (act === 'delete') {
      if (!confirm(tr('confirmDelete', { product: b.product, date: fmtDate(b.expiry) }))) return;
      state.batches = state.batches.filter(x => x.id !== b.id);
      selectedIds.delete(b.id);
    } else if (act === 'edit') {
      $('f-id').value = b.id; $('f-product').value = b.product; $('f-qty').value = b.qty;
      $('f-cost').value = b.cost; $('f-price').value = b.price ?? ''; $('f-expiry').value = b.expiry;
      $('f-received').value = b.received || ''; $('f-location').value = b.location || ''; $('f-sku').value = b.sku || '';
      $('saveBtn').textContent = tr('saveEdit'); $('cancelEditBtn').hidden = false;
      $('add-h').textContent = tr('editH');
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
    $('saveBtn').textContent = tr('saveAdd'); $('cancelEditBtn').hidden = true; $('add-h').textContent = tr('addH');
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
      $('formMsg').textContent = tr('formPriceNegative'); return;
    }
    const batch = normalizeBatch(raw, new Set(state.batches.filter(x => x.id !== editId).map(x => x.id)));
    if (!batch) {
      $('formMsg').textContent = tr('formInvalid'); return;
    }
    const i = state.batches.findIndex(x => x.id === batch.id);
    if (i >= 0) state.batches[i] = batch; else state.batches.push(batch);
    save(); resetForm(); render();
    $('formMsg').textContent = tr('formSaved', { product: batch.product });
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
    if (!sel.length) { alert(tr('printLabelsAlert')); return; }
    const today = dateOnlyString(new Date());
    $('printArea').innerHTML = '<div class="labels">' + sel.map(b => {
      const info = labelInfo(b, today, state.settings.discounts);
      const priceHtml = info.expired
        ? '<div class="price donotsell">' + esc(tr('labelExpired')) + '</div>'
        : '<div class="price">' + esc(info.price === null ? '—' : money(info.price)) + '</div>' +
          (info.percent > 0 && info.originalPrice !== null
            ? '<div>' + esc(tr('labelDiscount', { percent: formatPercent(info.percent, lang), amount: money(info.originalPrice) })) + '</div>' : '');
      return '<div class="label"><div class="p" dir="auto">' + esc(b.product) + '</div>' + priceHtml +
        '<div class="exp">' + esc(tr('labelUseBy', { date: fmtDate(b.expiry) })) + '</div><div>' + esc(daysText(info.days, lang)) + '</div>' +
        (b.sku ? '<div dir="auto">' + esc(b.sku) + '</div>' : '') + '</div>';
    }).join('') + '</div>';
    window.print();
  });
  $('printChecklistBtn').addEventListener('click', () => {
    const today = dateOnlyString(new Date());
    const rows = fefoSort(state.batches).map(b => {
      const d = daysLeft(b.expiry, today);
      return '<tr><td class="box">☐</td><td dir="auto">' + esc(b.product) + '</td><td>' + formatQty(b.qty, lang) + '</td><td>' +
        esc(fmtDate(b.expiry)) + '</td><td>' + esc(daysText(d, lang)) + '</td><td>' + esc(bandLabel(statusBand(d), lang)) +
        '</td><td dir="auto">' + esc(b.location || '') + '</td><td>' + esc(money(batchValue(b))) + '</td></tr>';
    }).join('');
    $('printArea').innerHTML = '<h1>' + esc(tr('checklistTitle', { date: fmtDate(today) })) + '</h1>' +
      '<p>' + esc(tr('checklistIntro')) + '</p>' +
      '<table class="checklist"><thead><tr><th>✓</th><th>' + esc(tr('colProduct')) + '</th><th>' + esc(tr('colQty')) + '</th><th>' +
      esc(tr('colExpiry')) + '</th><th>' + esc(tr('colDaysLeft')) + '</th><th>' + esc(tr('colStatus')) + '</th><th>' +
      esc(tr('colLocation')) + '</th><th>' + esc(tr('colValue')) + '</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="8">' + esc(tr('checklistEmpty')) + '</td></tr>') + '</tbody></table>';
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
        $('dataMsg').textContent = tr('settingsDiscountInvalid');
        input.focus();
        return;
      }
      discounts[key] = Math.round(v);
    }
    state.settings = normalizeSettings({ currency: $('currency').value, discounts });
    fillSettings();
    save(); render(); $('dataMsg').textContent = tr('settingsSaved');
  });
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  /* Exports are data, not display: identical bytes in both languages. */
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
      if (file.size > 10 * 1024 * 1024) throw new Error(tr('importTooLarge'));
      let p;
      try { p = JSON.parse(await file.text()); }
      catch (parseErr) { throw new Error(tr('importBadJson')); }
      if (!p || !Array.isArray(p.batches)) throw new Error(tr('importNoBatches'));
      const { state: clean, droppedBatches, droppedWaste } = normalizeState(p);
      if (p.batches.length > 0 && clean.batches.length === 0) {
        throw new Error(tr('importNoneReadable', { n: formatCount(p.batches.length, lang) }));
      }
      const warnings = [];
      if (p.app && p.app !== 'ExpiryGuard') warnings.push(tr('importWrongApp', { app: String(p.app).slice(0, 40) }));
      if (droppedBatches) warnings.push(tr('importDroppedBatches', { n: formatCount(droppedBatches, lang) }));
      if (droppedWaste) warnings.push(tr('importDroppedWaste', { n: formatCount(droppedWaste, lang) }));
      const ok = confirm(tr('importConfirm', {
        batches: formatCount(clean.batches.length, lang), waste: formatCount(clean.waste.length, lang)
      }) + (warnings.length ? '\n\n' + warnings.join('\n') : ''));
      if (!ok) { $('dataMsg').textContent = tr('importCancelled'); return; }
      state = clean;
      selectedIds.clear();
      save(); fillSettings(); resetForm(); render();
      $('dataMsg').textContent = tr('importDone', {
        batches: formatCount(state.batches.length, lang), waste: formatCount(state.waste.length, lang)
      }) + (droppedBatches || droppedWaste
        ? tr('importSkipped', { batches: formatCount(droppedBatches, lang), waste: formatCount(droppedWaste, lang) }) : '');
    } catch (err) {
      $('dataMsg').textContent = tr('importFailed', { error: err.message });
    } finally {
      e.target.value = ''; // allow re-selecting the same file after a cancel/failure
    }
  });
  $('demoBtn').addEventListener('click', () => {
    if (state.batches.length && !confirm(tr('demoConfirm'))) return;
    const shift = n => { const d = new Date(); d.setDate(d.getDate() + n); return dateOnlyString(d); };
    const demo = [
      ['demo1', 18, 0.85, 1.49, 1],
      ['demo2', 9, 1.60, 3.20, 0],
      ['demo3', 24, 1.10, 2.40, 5],
      ['demo4', 12, 2.30, 4.10, 12],
      ['demo5', 6, 1.25, 2.75, -1],
      ['demo6', 15, 2.90, 5.60, 21]
    ].map(([key, qty, cost, price, off]) => ({
      id: uid(), product: tr(key + 'Name'), qty, cost, price,
      expiry: shift(off), received: shift(-3), location: tr(key + 'Loc'), sku: ''
    }));
    state.batches.push(...demo); save(); render();
    $('dataMsg').textContent = tr('demoAdded');
  });
  $('clearBtn').addEventListener('click', () => {
    if (!confirm(tr('clearConfirm'))) return;
    /* Language choice is kept on purpose: it is a display preference under
       its own key, not part of the cleared data. */
    state = defaults(); selectedIds.clear(); $('printArea').innerHTML = '';
    save(); fillSettings(); resetForm(); render();
    $('dataMsg').textContent = tr('cleared');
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

  applyLanguage(); resetForm(); fillSettings(); render();
  if (loadWarning) { $('dataMsg').textContent = loadWarning; save(true); }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .catch(() => { /* offline support is progressive enhancement */ });
  }
}
