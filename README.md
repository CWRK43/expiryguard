<div align="center">

<img src="preview.svg" alt="ExpiryGuard preview: FEFO queue with value at risk and printable labels" width="760">

# ExpiryGuard

**A FEFO expiry queue for small shops — track batches, see value at risk, print labels. Offline, no account.**

![PWA](https://img.shields.io/badge/PWA-installable-0b1020?style=flat-square)
![Offline](https://img.shields.io/badge/offline-after_first_load-067647?style=flat-square)
![EN / فارسی](https://img.shields.io/badge/EN_%2F_%D9%81%D8%A7%D8%B1%D8%B3%DB%8C-bilingual-b45309?style=flat-square)
![MIT](https://img.shields.io/badge/license-MIT-475467?style=flat-square)

[Live app](https://cwrk43.github.io/expiryguard/) · [All tools & guides](https://cwrk43.github.io/) · [فارسی](README.fa.md)

</div>

Small shops lose money quietly: a case of milk at the back of the fridge, bread that should have been reduced yesterday, yogurt nobody rotated. ExpiryGuard keeps one simple queue — **First-Expired, First-Out** — so the batch that expires soonest is always the one you sell, discount, or remove first. It is deliberately *not* accounting software: no invoices, no tax, no double-entry. Just expiry dates and the value attached to them.

## Features

- **Bilingual (English / Persian)** — a clear **EN / فارسی** switcher in the header. Persian is fully right-to-left with Persian digits and Jalali display dates; English is left-to-right. On first run a Persian browser language starts in Persian, and your choice is remembered separately from your data, so switching language never touches batches or the waste log. Printable labels and the FEFO checklist follow the chosen language (an expired batch prints «منقضی شده — نفروشید» in Persian). CSV/JSON exports are data, not display, and stay identical in both languages.
- **FEFO queue** — every batch sorted by expiry date (then received date), so rotation is obvious at a glance.
- **Status bands with value at risk** — expired, expires today, 1–3 days, 4–7 days, and OK (> 7 days), each with batch count, units, and total value at cost (quantity × unit cost), plus an overall “value at risk” figure for everything expired or expiring within 7 days.
- **Batch tracking** — product, quantity, unit cost, optional selling price, expiry date, received date (defaults to today), optional location/shelf, and optional barcode/SKU text.
- **Quick actions** — sell/remove a partial quantity, mark some or all as wasted, edit, or delete a batch.
- **Waste log** — every wasted batch is recorded with its value, with a running total for the current month so shrinkage is visible.
- **Discount suggestions** — configurable suggested percentage off for items expiring today / in 1–3 days / in 4–7 days (defaults 50% / 30% / 15%), shown with the resulting price. Clearly a suggestion — you decide. Expired items are flagged “do not sell”, get no selling price on labels, and selling one asks for confirmation first.
- **Printable labels** — tick batches (selection survives searching and filtering; or one-tap select everything expiring today through 7 days — already-expired batches are deliberately left out) and print shelf labels with product, price (with suggested discount applied, original price shown), use-by date, and days left. A manually ticked expired batch prints “EXPIRED — DO NOT SELL” instead of a price.
- **Printable FEFO checklist** — a tick-box sheet for the morning shelf walk, earliest expiry first.
- **Search & filter** — by product, SKU, or location, and by status band.
- **Export / import** — full JSON export and import (your backup; imported data is validated entry by entry and unreadable entries are reported, never silently trusted), plus CSV export of batches for spreadsheets (UTF-8, and formula-injection-safe: a product named `=2+5` opens as text, not as a formula).
- **Currency setting** — use any symbol or code (`$`, `€`, `£`, `USD`, …).
- **Demo data** — one clearly-labelled button loads sample batches (every product name starts with “Demo:”, or “نمونه:” in Persian) so you can try it safely, plus a clear-all button.
- **Installable & offline** — a PWA: install it to your home screen and it works with no connection after the first load.

## Privacy

Everything stays on your device. Batches, waste log, and settings are stored only in your browser's `localStorage` (your language choice is kept under a separate key and is not part of exports). There is no account, no analytics, no tracking, and the app makes **zero third-party requests** — no CDNs, no web fonts, no APIs. The only network traffic is to the site that served the app itself (first load, plus background checks for app updates); a Content-Security-Policy in the page enforces this. Your data leaves the device only if you explicitly export it. Because storage is local, export a JSON backup regularly, especially before clearing browser data or switching phones.

## Install

1. Open the app in a modern browser (Chrome, Edge, or Safari; Firefox runs the app fine, but install support there varies by platform).
2. Use the **Install app** button when it appears, or your browser menu → “Install app” / “Add to Home screen”.
3. Launch it from your home screen — it opens in its own app window and works offline after the first load.

> If you host this yourself on GitHub Pages, the included workflow (`.github/workflows/pages.yml`) runs the tests and then deploys the app shell automatically on every push to `main` (`.github/workflows/ci.yml` runs the same tests on every push and pull request). All asset paths are relative, so hosting under a subpath such as `/expiryguard/` works. In the repository settings, set **Pages → Source** to **GitHub Actions** once.

## Local development

No build step and no dependencies — it's vanilla HTML, CSS, and JavaScript.

```sh
# clone your copy, then serve the folder with anything static, e.g.:
python3 -m http.server 8000
# open http://localhost:8000
```

A local server (rather than opening `index.html` as a file) is needed for the service worker and install prompt.

Run the logic tests (Node.js, built-in test runner):

```sh
node --test tests/logic.test.js tests/static.test.js
```

The pure logic — days-left calculation, status bands, FEFO sorting, value-at-risk, discount suggestions, waste totals, CSV export, label pricing, and validation/normalisation of imported or stored data, plus the English/Persian string tables — lives in `app.js` and is exported for Node so it can be tested without a browser. The tests also guard translation coverage: both languages define identical keys and placeholders, and Persian strings contain no leftover English besides the names ExpiryGuard and FEFO. `tests/static.test.js` additionally guards the install/offline claims: manifest icons exist at their declared sizes, all URLs are subpath-relative, there are no external references, and the deploy workflow ships the whole app shell.

### Project structure

```
index.html            App shell and forms (includes the Content-Security-Policy)
styles.css            Mobile-first styles + print layout for labels/checklist
app.js                UI logic + pure, testable expiry logic + EN/FA strings
README.fa.md          Persian README
manifest.webmanifest  PWA manifest (relative start_url/scope for subpath hosting)
sw.js                 Service worker (stale-while-revalidate app shell)
icon.svg              App icon (calendar + shield)
icon-192.png          Install icon, 192px
icon-512.png          Install icon, 512px
icon-maskable-512.png Maskable install icon (safe-zone padding)
apple-touch-icon.png  iOS home-screen icon, 180px
preview.svg           Preview illustration used above
scripts/generate-icons.py  Regenerates the PNG icons (needs Pillow)
tests/logic.test.js   Node tests for the pure logic
tests/static.test.js  Node tests for manifest/offline/workflow claims
.github/workflows/    CI tests + GitHub Pages deploy
LICENSE               MIT license
```

## Roadmap

Ideas, not promises:

- Barcode scanning with the device camera to add/find batches by SKU.
- Optional reminders (notifications) for batches entering the 3-day window.
- Multiple locations/shops with per-location queues.
- Label size presets for common label printers.
- Waste insights: most-wasted products and waste value trend over time.

## License

[MIT](LICENSE) © CWRK43
