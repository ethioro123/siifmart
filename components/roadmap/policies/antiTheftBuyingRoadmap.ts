import { KnowledgeEntry } from '../RoadmapTypes';

export const ANTI_THEFT_BUYING_ROADMAP: KnowledgeEntry[] = [
  {
    id: 'roadmap-anti-theft-buying-custody-rmp-038',
    title: 'Anti-Theft Buying, Delivery Benchmarking & Stealth Custody Control Blueprint (RMP-BUY-038 — Later-Stage Roadmap)',
    description:
      'LATER-STAGE ROADMAP (Not Yet Implemented): Double-blind 4-zone buying and custody loop tailored for phone-based Ethiopian/Kenyan wholesale price discovery, store-quoted delivery benchmarking, automated Green/Yellow/Red approval lanes, and a Quiet UI / Smart Engine stealth intelligence backend.',
    department: 'admin',
    type: 'workflow',
    priority: 'critical',
    status: 'active',
    isStarred: true,
    createdAt: '2026-12-14T00:00:00.000Z',
    updatedAt: '2026-12-14T00:00:00.000Z',
    tags: [
      'ROADMAP',
      'LATER-STAGE',
      'RMP-BUY-038',
      'Anti-Theft',
      'Double-Blind',
      'Delivery-Benchmark',
      'Stealth-Engine',
      'Custody-Control',
      'Procurement',
      'Zero-Trust'
    ],
    content: `================================================================================
SIIFMART LATER-STAGE ENTERPRISE ROADMAP BLUEPRINT
CODE: RMP-BUY-038
STATUS: LATER-STAGE ROADMAP (APPROVED FOR FUTURE IMPLEMENTATION)
FULL SPECIFICATION: docs/ROADMAP_ANTI_THEFT_BUYING_AND_CUSTODY.md
TRACEABILITY: .agent/RULES.md (Multi-Country Sovereignty, Zero-Trust & Anti-Fraud, Rule 9 & 10)
================================================================================

1. ARCHITECTURAL SUMMARY
--------------------------------------------------------------------------------
Self-policing, double-blind buying and custody control loop spanning Store
Managers (Zone 1), Central Procurement (Zone 2), Warehouse Receiving (Zone 3),
and Store Transfers (Zone 4). Adapted for phone-based Ethiopian/Kenyan wholesale
markets, padded-freight prevention, and stealth server-side fraud analytics.

2. THE 4-ZONE ACCOUNTABILITY & CUSTODY CHAIN
--------------------------------------------------------------------------------
ZONE 1 — BLIND PRICE DISCOVERY (Store Managers — Phone-Based, No Photo Required):
  - Randomized 50% weekly volatile SKU list (canonical base-unit locked).
  - No mandatory shelf-tag photo (prices are discovered verbally via phone calls).
  - Structured 15-second capture: Wholesale Unit Price + Wholesaler Name/Phone +
    Market Area + Wholesale Stock Availability + DELIVERY QUOTE (either "Supplier
    delivers free" or local transport/Bajaj/Pickup/Isuzu/FSR fee + phone).
  - Outlier "Verify Before Freeze" (>10%-15% below median) & Procurement
    "Buy-At-Your-Quote" challenge queue protect against phantom fake-low quotes.
  - Market Scout Bonus on cleared lowest local quote; automatic strikes for fakes.

ZONE 2 — DOUBLE-BLIND SOURCING (Central Procurement Team):
  - Blind submission of Unit Goods Price + Delivery/Transport Cost separately
    (+ VAT only when country taxOnPurchasing is enabled in Finance settings).
  - 3-Way Evaluation: Goods-Only vs. Store Floor, Delivery-Only vs. Store
    Delivery Quotes & auto-learned Route Freight Index, and Total Landed Cost.
  - Optional single blind second-chance re-quote if first offer exceeds floor.
  - Savings Bonus: ~5%-10% below min(Lowest Verified Store Floor, Historical Cap),
    forfeited in full if stock fails Zone 3/4 quality or originality checks.

ZONE 3 — WAREHOUSE RECEIVING (Warehouse Manager — Extends Blind Receiving):
  - Mandatory live camera-only (no gallery) + GPS + server-timestamped photos
    of factory seals, scale weight, expiry dates, and official TIN/VAT invoice.
  - Full liability post-sign-off; explicit Counterfeit / Short-Weight / Near-Expiry
    rejection triggers immediate RED LANE payment freeze + Warehouse Catch Bounty.

ZONE 4 — STORE TRANSFER & SHELF (Store Managers — Extends Blind Transfers):
  - Live camera + GPS photo of unbroken truck/carton seal + server-verified
    4-digit Store Manager acceptance PIN (bound to active session) before driver
    leaves. Full liability after PIN entry; bonus tied to shrinkage tolerance.

3. AUTOMATED APPROVAL LANES (GREEN / YELLOW / RED)
--------------------------------------------------------------------------------
- GREEN LANE (~85% Auto-Approved): Landed cost <= verified store floor,
  verified supplier, valid TIN/VAT invoice. AP payment unlocks only after Zone 3
  blind receiving sign-off.
- YELLOW LANE (~10% Silent Audit Log): Within hidden ~1%-2% tolerance of store
  floor. Proceeds quietly without alerting buyers while accruing cumulative
  monthly leakage metrics.
- RED LANE (~5% Hard Freeze + Owner Alert): Freezes AP payment & alerts CEO if:
  (a) final Procurement quote > store floor, (b) store misses weekly deadline
  (quorum >=4 stores preserves buying continuity + fires late-store strike),
  (c) Zone 3/4 rejects stock, (d) hidden monthly Yellow cap breached, or
  (e) silent collusion detectors fire.

4. QUIET UI, SMART ENGINE (OPERATIONAL SECRECY)
--------------------------------------------------------------------------------
Frontline UI stays completely neutral—never exposes "Anti-Theft", "Collusion",
"Red Lane", "Risk Score", or "Evidence Packet":
  - Store Managers see: "Weekly Market Pulse" & "Market Scout Rewards".
  - Procurement sees: "Competitive Sourcing" & "Savings Rewards".
  - Warehouse/Drivers see: "Inbound Quality & Receiving" / "Delivery Handshake".
  - Executive Integrity Vault: Strictly Group CEO / Owner (+ stripped Call
    Queue view for designated Authorized Verifier), enforced via Postgres RLS.

SILENT BACKGROUND ENGINE (Server-Side Only):
  - Canary & partial-overlap SKU seeding inside the weekly 50% sample.
  - Invisible Collusion Risk Graph (0-100): Price Echoes, Time Clustering,
    Phone & Contact Graph (shared trader/transporter SIMs, HR employee/terminated
    phone cross-match, trader matching vendor bank), Leak Detector (suspiciously
    consistent razor-thin wins), Yellow-Lane Surfing, and 48-72h PO Splitting.
  - Dual Modes: Immediate Block (high-risk loss) vs. Silent Evidence Mode.
  - Delayed Bonus Vesting: Pending -> Cleared only after QC & verification window.

5. ANTI-CORRUPTION GUARDRAILS & 15-20 MIN WEEKLY OWNER ROUTINE
--------------------------------------------------------------------------------
1. Cashless Buying: Direct Bank Transfer or Telebirr (ET) / M-Pesa (KE) only.
2. Fixed vs. Volatile SKU Split: HQ Commercial/Owner tags fixed manufacturer
   staples separately from open-market volatile bidding; strictly Halal catalog.
3. Live Camera & GPS Lock: Gallery blocked in Zones 3 & 4; low-end Android safe.
4. Two-Step Supplier Whitelist: Procurement cannot activate suppliers or alter
   bank/Telebirr/M-Pesa accounts without independent Finance/Compliance sign-off.
5. 1-Click Dismissal Evidence Packet: Signed zero-tolerance policy + quote/call
   history + phone-graph matches + GPS photos (subject to local labor laws).
- Owner Routine: ~5 mins/day on Red Lane alerts; ~10-15 mins/week assistant
  1-Minute Verification Call Queue (flagged outliers + 2 random winners) + 1
  surprise stock count.

6. FOUR-PHASE IMPLEMENTATION ROADMAP
--------------------------------------------------------------------------------
- Phase 1: Fixed/Volatile SKU Tagging + Two-Step Supplier Whitelist & Cashless Lock.
- Phase 2: Sealed Double-Blind Vault, Goods+Delivery Benchmarking & Lane Engine.
- Phase 3: Zone 3/4 Live Camera/GPS, Reject Freeze & Store Acceptance PIN.
- Phase 4: Stealth Collusion Engine, Call Queue, Bonus/Strike Ledger & Evidence Pack.
================================================================================`
  }
];
