# Navipal Omni — Zero-Dependency Omnichannel Commerce Engine

**Lightweight, zero-dependency Node.js 22 + built-in SQLite backend and web dashboard for multi-channel commerce operations, CSV/XLSX catalog & order imports, inventory sync, profit attribution, and sandboxed payment/shipping/WhatsApp adapters.**

- **Author:** Deni Yan Kusyana ([GitHub](https://github.com/sambelinkentang))
- **Ecosystem:** [https://navipal.my.id](https://navipal.my.id)

---

## Architecture Overview

```mermaid
flowchart LR
    UI["Web Dashboard<br/>(web/app.js + halaman.js)"] -->|"REST API (Session Cookie)"| Srv["server.js<br/>(Node.js 22 HTTP)"]
    Imp["CSV / XLSX Upload"] --> Impor["impor.js + excel.js<br/>(5k rows / 3 MB cap)"]
    Hooks["Webhooks<br/>/bayar · /kirim · /wa · /shopee · /tiktok"] -->|"x-rahasia HMAC/Secret Gate"| Srv
    Srv --> Core["inti.js<br/>(Orders, Stock Reserve, Retries)"]
    Impor --> Core
    Core --> Profit["untung.js<br/>(Order Margin & Settlement)"]
    Core --> DB["db.js<br/>(Built-in node:sqlite)"]
    Core --> Adapters["sambungan.js<br/>(Local Mock / Sandbox Only)"]
```

---

## Key Features & Engineering Highlights

- **Zero External Dependencies:** Built strictly on **Node.js 22 built-in modules** (`http`, `crypto`, `node:sqlite`, `node:test`).
- **Inventory & Order Safety Rules:**
  - Single-order idempotency (duplicate order IDs skipped; status transitions only move forward).
  - Unmapped SKUs place orders in a safe **pending hold** until mapped to catalog items.
  - **Stock never goes negative**; reserve buffers are excluded from marketplace listings; multi-store stock is protected against blind CSV overwrites.
  - Handles **out-of-order marketplace webhooks** (e.g., cancellation arriving before confirmation), failed courier calls, and interrupted waybill creation (*needs manual review* state).
- **Excel & CSV Importer (`impor.js`, `excel.js`):**
  - Supports `.xlsx` and `.csv` up to **5,000 rows / 3 MB** with dry-run preview mode (`coba: true`) and double-deduction protection flag.
  - Rejects Excel-rounded scientific-notation IDs (e.g., `5.7E+17`) before corrupting order records.
- **Per-Order Profit & Settlement Attribution (`untung.js`):**
  - Calculates net profit per order from order value, marketplace fees/settlements, refunds, and locked historical COGS (`modal`). Missing settlements or costs are explicitly flagged instead of treated as zero.
- **Security & Fail-Closed Sandbox Guards:**
  - Login brute-force lockout (5 failed attempts), 12-hour scoped session cookies, and owner-only approval for broadcast messages.
  - Webhooks reject requests without matching secret headers (`x-rahasia`).
  - Sandbox adapters only accept sandbox payment endpoints, `biteship_test` keys, and max 5 WhatsApp test recipients; `/webhook/shopee` and `/webhook/tiktok` are intentionally stubbed and fail closed when unconfigured.

---

## Repository Structure

```text
navipal-omni/
├── server.js            # HTTP server, auth/session, API & webhook routing
├── inti.js              # Core order, stock, SKU-mapping, retry & state engine
├── db.js                # Built-in SQLite schema & queries
├── impor.js             # CSV/XLSX catalog, order & settlement importer
├── excel.js             # Lightweight .xlsx parser (no external libs)
├── untung.js            # Per-order margin & COGS attribution
├── sambungan.js         # Local mock & strict sandbox adapters (payment/courier/WA)
├── buat-pemilik.js      # Owner account creation CLI
├── buat-demo.js         # 30-day demo dataset generator
├── produk-contoh.json   # Sample catalog fixture
├── uji.js               # 29 automated integration tests (node --test)
├── uji-acak.js          # Randomized simulation / fuzz tester
├── uji-tahan.js         # Resilience & failure-recovery tests
├── web/                 # Vanilla HTML/CSS/JS dashboard UI
├── .env.example         # Safe configuration template
├── .gitignore
├── LICENSE
└── README.md
```

---

## Running Locally & Running Tests

> Requires **Node.js 22+** (uses built-in `node:sqlite` and `node --test`).

```bash
# 1. Run automated tests (29 integration tests)
node --test uji.js

# 2. Run randomized simulation & resilience checks
node uji-acak.js 200 42
node uji-tahan.js

# 3. Start local server (defaults to local mocks when keys are empty)
cp .env.example .env
node buat-pemilik.js admin
PORT=8850 node server.js
```

---

## Current Scope Notes (Transparency)

- Payment (Midtrans), shipping (Biteship), and WhatsApp (Meta) adapters use local mocks by default and have not yet been tested against live production credentials.
- Shopee / TikTok / Tokopedia sync operates against an in-memory marketplace simulator; `/webhook/shopee` and `/webhook/tiktok` are fail-closed logging stubs pending verified live payload specs.

---

## License

Copyright (c) 2026 Deni Yan Kusyana / Navipal. All rights reserved. Shared for technical evaluation and portfolio review. See [LICENSE](LICENSE).
