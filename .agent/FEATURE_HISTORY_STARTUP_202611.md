# Startup feature history — November 2026

Factual implementation history, newest first.

- 2026-11-12: Replaced the boot bar with a compact 48-pixel circular loader: subtle semantic track, rounded rotating/sweeping arc, determinate ring fill, error pause and reduced-motion fallback. Session readiness still completes immediately. Files: `components/AppleBootProgress.tsx`, `components/AppleBootProgress.css`.
- 2026-11-12: Smoothed boot indicator with a continuous transform-based glide while progress is unknown and eased scale updates for reported progress. Readiness still opens the app immediately; reduced motion disables animation and error state pauses the glide. Files: `components/AppleBootProgress.tsx`, `components/AppleBootProgress.css`.
- 2026-11-12: First-page startup no longer waits for operational working sets:
  - App shell opens after session restoration; the boot bar completes on readiness without simulated progress, timeout bypass or completion hold/fade.
  - Operational queries and legacy multi-site batches wait for mounted screen demand. Territorial dashboards defer their embedded operational screen until primary summaries finish and its section approaches the viewport; store dashboards remain immediate.
  - Regional summary requests start after region discovery alongside the independent site directory request, while final totals still require complete authorized evidence.
  - Regression coverage: boot readiness and timeout behavior, operational demand registration/cleanup, and dashboard summary hooks. Inventory work in progress is preserved separately.
- 2026-11-11: Streamlined First Screen with Smooth Boot Progress Bar:
  - Simplified the initial boot/startup screen (`App.tsx`) with a centered brand emblem/wordmark and balanced precision progress bar.
  - Replaced the discrete 70ms stepped interval in `AppleBootProgress` with continuous, frame-rate synchronized delta-time animation (`requestAnimationFrame`) in `components/AppleBootProgress.tsx`.
  - The bar smoothly sweeps from 0% forward without jarring jumps, follows data hydration progress, smoothly accelerates to 100% upon readiness, holds for 80ms, and softly fades out (220ms) into `LoginPage` or the application with an accessible `role="progressbar"`. Added entrance fade-in on `LoginPage.tsx`.
