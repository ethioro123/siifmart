# Later-Stage Roadmap Blueprint: Anti-Theft Buying, Delivery Benchmarking & Stealth Custody Control

> **Status:** Later-Stage Roadmap Blueprint (Not Yet Implemented)  
> **Target Scope:** Multi-Country (`ET` / `KE` — Dynamic Regional Store Count, Procurement, Warehouse & Inter-Site Transfers)  
> **Date:** 2026-12-14  
> **In-App CEO Reference:** `/roadmap` (`RMP-BUY-038`)

---

## Executive Summary

This blueprint defines a **double-blind, self-policing operational buying and custody loop** connecting Store Managers, Central Procurement, Warehouse Receiving, Drivers, and Store Transfers. It requires minimal daily owner supervision (~15–20 minutes total per week) while detecting collusion, kickbacks, padded transport fees, fake quotes, and inventory theft.

Two market-critical principles shape the architecture:
1. **Phone-Based Discovery + Store Delivery Benchmarking:** In Ethiopian and Kenyan wholesale markets (Merkato, Shola, Adama, Dire Dawa, Nairobi wholesale hubs), prices move verbally over phone calls rather than printed shelf tags, and padded transport fees are a primary kickback channel. Store Managers therefore log fast phone-verified **goods quotes** *and* **delivery/transport quotes** (no mandatory Zone 1 photo).
2. **"Quiet UI, Smart Engine" Operational Secrecy:** Frontline staff see positive, normal business tools (`Weekly Market Pulse`, `Competitive Sourcing`, `Market Scout Rewards`, `Savings Rewards`). All collusion detectors, risk scores, yellow-lane thresholds, canary SKUs, and evidence packets stay strictly server-side behind Postgres RLS and `SECURITY DEFINER` RPCs—never exposed in UI copy or client network payloads.

---

## 1. The 4-Zone Accountability & Custody Chain

| Zone | Owner | Core Responsibility | Accountability & Incentive Link |
| :--- | :--- | :--- | :--- |
| **Zone 1: Blind Price Discovery** | Store Managers (Dynamic per active region/country, e.g., 6 stores) | Log phone-verified wholesale **goods quotes** + **delivery/transport quotes** for a randomized 50% weekly volatile SKU list. Zero visibility into other stores or Procurement. | **Market Scout Bonus** for verified lowest local quote (after cool-down & verification calls). Automatic **strikes / termination evidence** for fake, unreachable, or collusive quotes. |
| **Zone 2: Double-Blind Sourcing** | Central Procurement Team | Source whitelisted original suppliers and submit **unit item price + delivery/transport cost** separately (plus VAT only when `taxOnPurchasing` is enabled) without seeing Store Manager quotes. | **5%–10% Verified Savings Bonus** below `min(Lowest Verified Store Floor, Rolling Historical Benchmark)`. **Full monthly bonus forfeiture** if goods fail quality, weight, or originality checks. |
| **Zone 3: Warehouse Receiving** | Warehouse Manager | Extends SIIFMART blind receiving (`blind-receiving.service.ts`): blindly count units/weight, inspect factory seals & expiry dates, capture live camera + GPS + server-timestamped proof before sign-off. | **Full liability** for shortage, counterfeit, or expired stock discovered after sign-off. Earns **Warehouse Catch Bounty** for rejecting bad procurement deliveries. |
| **Zone 4: Store Transfer & Shelf** | Store Managers | Extends SIIFMART blind transfer receiving (`transfers.service.ts`): verify unbroken seal with live camera photo, count cartons, and enter personal **4-digit acceptance PIN** (server-verified session) before releasing driver. | **Full liability** for missing or expired stock once acceptance PIN is confirmed. Monthly bonus depends on keeping store shrinkage within country tolerance. |

### Phone-Based Zone 1 Quote Structure (15-Second Entry)
- **Canonical Base Unit Lock:** Prompts lock to SIIFMART's buying unit (e.g., 5L jerrycan, 25kg sack, 24-pack carton) so all quotes normalize cleanly per base unit.
- **Goods Quote:** Wholesale unit price, Wholesaler Name + Active Phone Number, Market/Area (e.g., Merkato, Shola, Adama), and Wholesale Stock Availability confirmation. Optional 1-tap `Call Trader` logs call initiation timestamp; optional file attach only if trader sent a message/proforma.
- **Delivery Quote:** Either `"Supplier delivers free (0 extra transport)"` or separate transport quote (transport fee + transporter/broker phone + vehicle tier: Bajaj / Pickup / Isuzu / FSR).
- **Anti-Sabotage Protections:**
  - *Outlier "Verify Before Freeze":* Extreme low outlier quotes (>10%–15% below group median) route to `Pending 1-Minute Verification Call` before freezing Procurement or starving store stock.
  - *Procurement "Buy-At-Your-Quote" Challenge:* Procurement can challenge a losing quote (without seeing which store submitted it), queuing an instant 1-minute verification call to the assistant.

### Zone 2 Three-Way Split Evaluation
1. **Goods-Only Check:** Procurement unit price vs. verified store goods floor.
2. **Delivery-Only Check:** Procurement transport cost vs. Store Manager delivery quotes *and* SIIFMART's auto-learned **Route Freight Index** (historical benchmark per origin market → warehouse corridor).
3. **Total Landed Cost Check:** `(Goods + Delivery + VAT if taxOnPurchasing enabled)` vs. lowest verified store landed cost.
- *Optional Second-Chance Blind Re-Quote:* If bid 1 exceeds floor, buyer sees only *"Above market benchmark — submit best revised offer"* (never the store floor price) for one final blind window before Red Lane escalation.

---

## 2. Automated Approval Lanes (Minimal Supervision)

Once the weekly vault closes (or submission deadline passes), a server-side lane evaluator routes every PO:

- **Green Lane (~85% — Auto-Approved):** Landed cost is $\le$ lowest verified store quote, supplier is pre-approved (`verified`), and valid TIN/VAT invoice metadata is present. AP payment release stays **locked until Zone 3 blind receiving sign-off**.
- **Yellow Lane (~10% — Auto-Logged Silently):** Within hidden ~1%–2% tolerance of store floor (direct manufacturer sourcing, included delivery, or credit terms). Flows normally to avoid tipping off staff, while silently logging cumulative monthly leakage per buyer.
- **Red Lane (~5% — Hard Freeze + Instant Executive Alert):** Blocks AP payment and alerts Owner/CEO immediately when:
  1. Procurement's second/final quote exceeds the lowest verified store quote.
  2. A store misses the weekly deadline (*Quorum Rule:* if $\ge$4 of 6 stores submit, buying continues to prevent chain-wide stockouts while immediately firing a Red Lane alert + strike on the late store).
  3. Warehouse or a Store Manager rejects delivery as **Counterfeit**, **Short-Weight**, or **Near-Expiry**.
  4. Cumulative monthly Yellow leakage exceeds the hidden cap, or background collusion rules trigger.

---

## 3. "Quiet UI, Smart Engine" Stealth Architecture

| Role | Visible UI Labels & Modules | Hidden Server-Side Reality (Postgres RLS / Private Schema) |
| :--- | :--- | :--- |
| **Store Managers** | `Weekly Market Pulse` & `Market Scout Rewards` | No access to peer quotes, overlap flags, phone cross-checks, or verification call status. |
| **Procurement** | `Competitive Sourcing` & `Savings Rewards` | No access to store quotes, exact store floor, Yellow tolerance %, canary SKUs, or risk scores. |
| **Warehouse & Drivers** | `Inbound Quality & Receiving` & `Delivery Handshake` | Blind expected quantities; no cross-zone bonus math or risk/collusion scores. |
| **Owner / Group CEO** | `Executive Integrity Vault` (hidden from all other roles) | Red Lane holds, silent collusion graph, Yellow cumulative leakage, bonus ledger, 1-Click Evidence Packets. |
| **Authorized Verifier** | `Supplier Verification Call Queue` (minimal view only) | Sees queued verification calls (`Confirmed`, `Discrepancy`, `Fake`) without commercial margins or dismissal packets. |

### Secret Background Intelligence Capabilities
1. **Canary & Partial-Overlap Seeding:** The 50% weekly sample quietly mixes all-store staples, partial-overlap subsets (3–4 stores), and 1–2 known-price anchor SKUs from verified contracts/recent receipts.
2. **Invisible Collusion & Behavioral Risk Scoring (0–100):**
   - *Price Echoes:* Identical ETB/KES prices submitted across multiple stores on volatile open-market items.
   - *Time Clustering:* Repeated tight submission bursts across stores (WhatsApp/phone coordination).
   - *Phone & Contact Graph:* Shared trader/transporter phone across distant stores; matches against SIIFMART HR employee phones, emergency contacts, or terminated staff; Store Manager traders matching Procurement vendor/bank details.
   - *Leak Detector:* Statistically improbable streak of Procurement beating the hidden floor by razor-thin margins (e.g., 0.3%–1%).
   - *Yellow-Lane Surfing & PO Splitting:* Cumulative monthly Yellow variance traps and 48–72h split PO detection.
   - *Cross-Zone Correlation:* Supplier post-receiving waste/expiry decay and recurring Driver + Store variance pairs.
3. **Dual Enforcement Modes:** **Immediate Block** for high-risk financial/counterfeit events vs. **Silent Evidence Mode** (optionally queue 2–3 verified incidents silently before confronting a suspected actor).
4. **Delayed Bonus Vesting:** All 4 zone bonuses accrue as `Pending` and clear to `Payable` only after Zone 3 QC, the verification call window, and the initial shelf-life/dispute window pass without rejection or fake-quote strikes.

---

## 4. Five Anti-Corruption Guardrails

1. **Cashless Buying:** Enforce verified bank transfer or **Telebirr** (`ET`) / **M-Pesa** (`KE`) payments to verified business accounts only—zero cash-in-hand supplier settlements.
2. **Fixed vs. Volatile SKU Governance:** Only HQ Merchandising / Country Commercial / Owner can mark SKUs `fixed_contract` vs. `volatile_bidding`. Factory-priced staples (cooking oil, beverages, packaged consumer goods) bypass bidding via time-bounded manufacturer price lists; only open-market fluctuating goods enter the bidding loop. All catalog items remain strictly **Halal**.
3. **Live Camera & GPS Lock (Zones 3 & 4):** Disable `<input type="file">` gallery pickers; require live `getUserMedia` capture with client compression (low-end Android friendly), server UTC timestamping, and GPS + configurable indoor facility geofence tolerance.
4. **Two-Step Supplier Whitelist:** Block Procurement from activating new suppliers or modifying bank/Telebirr/M-Pesa details without independent Finance/Compliance verification (business license, TIN, physical shop check).
5. **1-Click Dismissal Evidence Packet:** Export an immutable bundle containing signed zero-tolerance policies, quote timestamps, assistant verification call logs, phone/contact graph hits, and GPS-watermarked receiving/transfer photos (subject to local labor procedure requirements).

---

## 5. Weekly Owner Routine (~15–20 Minutes Total)

- **Daily (~5 mins):** Review and decide Red Lane alerts pushed to the Owner/CEO Executive Integrity Vault.
- **Weekly (~10–15 mins):** Designated assistant works the **1-Minute Verification Call Queue** (flagged outliers/challenges + 2 randomized winning quotes via 1-tap Call) and triggers **1 surprise stock count**.

---

## 6. SIIFMART Architecture & Invariant Alignment

- **Multi-Country Sovereignty:** Strictly isolated by `country_code` (`ET` / `ETB`, `KE` / `KES`) and scoped dynamically by `region_code` + active `Store` sites—never hardcoding `6` stores or converting ETB ↔ KES.
- **Tax Configuration (`taxOnPurchasing`):** Respects country Finance settings (`false` by default); VAT enters landed cost math only when `taxOnPurchasing = true`.
- **Whole-Number Rule & Egress Discipline:** Merchandising/pricing math obeys whole-number rounding (`Math.round()`); list queries use 25-row bounded pagination with explicit column projections (Rule 10); all SQL lives in `/migrations/YYYYMMDD_*.sql` (Rule 9); POS/WMS UI changes include `en`/`am`/`or` translations.

---

## 7. Phased Implementation Plan (Later Stage)

- **Phase 1 — Foundation Guardrails:** Add SKU `sourcing_mode` (`fixed_contract` vs. `volatile_bidding`) + manufacturer fixed price lists; enforce Two-Step Supplier Whitelist & Telebirr/M-Pesa/Bank cashless settlement locks (`services/suppliers.service.ts`, `migrations/`).
- **Phase 2 — Double-Blind Vault & Lane Engine:** Implement weekly 50% randomized SKU + canary selector, Store Manager `Weekly Market Pulse` (phone goods + delivery quotes), Procurement double-blind `Competitive Sourcing` (item + delivery + 1 blind re-quote), Route Freight Index, and Green/Yellow/Red automated lane + AP release gates.
- **Phase 3 — Zone 3 & 4 Custody Hardening:** Enforce live camera-only + GPS + server-timestamp capture in `blind-receiving` and `transfers`, add Counterfeit/Short-Weight/Near-Expiry rejection Red Lane trigger, and add session-bound server-verified 4-digit Store Manager acceptance PIN.
- **Phase 4 — Stealth Engine, Verification Queue, Bonuses & Evidence:** Deploy Postgres collusion/risk scoring engine, Assistant 1-Minute Verification Call Queue, Pending-to-Cleared 4-zone bonus & strike ledger, Executive Integrity Vault dashboard, and 1-Click Dismissal Evidence Packet export.
