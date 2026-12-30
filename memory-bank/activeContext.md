# MSP2 Active Context

## Current Focus
- **Mobile / iPad / macOS UI/UX Overhaul, PWA "Add to Home Screen", & First-Class Supabase Cloud Sync Completed**:
  - **Zero-Jump Dictation UX (`app/dictation.html`, `js/dictation-rich.js`, `js/app-router.js`, `css/main.css`, `css/components.css`)**:
    - Replaced duplicate hero + topbar headers with a single compact sticky topbar (`compact` mode in `MSP2_ROUTER.renderTopbar` with `extraSlotHtml` for lesson title, `🗣️ 粵語/普通話 · speed` toggle, mastery badge `✅ X/Y`, and sync pill).
    - Eliminated the scroll-jump bug in `js/dictation-rich.js`: replaced `scrollTopSmooth()` calls with in-place DOM updates (`updateVocabCardInPlace`) for Focus Mode, used `bar.scrollTo({ left })` for horizontal pill centering (`updatePillScroll`) so vertical `window.scrollY` never jumps, and preserved `window.scrollY` on paragraph chunk/mask/mastery actions.
    - Added mobile-first thumb navigation (`⏮ 上一詞` / `⏭ 下一詞`), horizontal touch swipe gestures (`±54px` threshold) on the focus card, and macOS/iPad external keyboard shortcuts (`ArrowLeft`/`ArrowRight`, `Space` to speak, `H` for hint, `M` to mask) across both Vocab Focus Mode and Paragraphs Mode.
    - Styled `.msp2-tabs`, `.msp2-subtabs`, and `.filter-scroll-row` as single-row horizontally scrollable strips on mobile (`white-space: nowrap`, `-webkit-overflow-scrolling: touch`, hidden scrollbars) with `env(safe-area-inset-top)` support.
  - **PWA & Redesigned App Icons (`manifest.json`, `sw.js`, `assets/icons/*`, `index.html`, `app/*.html`)**:
    - Created `assets/icons/icon.svg` and rasterized `apple-touch-icon.png` (180×180), `icon-192.png`, `icon-512.png`, and `favicon-32.png`.
    - Added `manifest.json`, network-first `sw.js` service worker, and Apple Web App / PWA meta tags across `index.html` and all `app/*.html` shells, with automatic SW registration in `js/app-router.js`.
  - **First-Class Supabase Cloud Sync (`js/cloud-sync.js`)**:
    - **Default Built-In Supabase Configuration (`beijing-2026`, `shzvpgazefqomqkwvmkj`)**:
      - `js/cloud-sync.js` now ships pre-configured with `provider: 'supabase'`, `url: 'https://shzvpgazefqomqkwvmkj.supabase.co'`, `table: 'msp2_profiles'`, and the public `sb_publishable_...` key protected by RLS.
      - Uses `buildSupabaseHeaders(apiKey, extraHeaders)` so `sb_publishable_...` keys send only `apikey` (never `Authorization: Bearer sb_publishable_...`, which PostgREST rejects with 401), while legacy `eyJ...` JWT keys include both `apikey` and `Authorization: Bearer`.
      - Upgraded Supabase REST sync to target `public.msp2_profiles` (`?student_id=eq.lewis-lee-p2`, `Prefer: resolution=merge-duplicates,return=representation`).
      - Added `TABLE_MISSING` (404 / PGRST205) detection with a one-click SQL setup copy button in the Cloud Sync modal.
      - Added `#cloud_setup=` UTF-8-safe Base64 magic pairing link generator and auto-import on page load (immediately cleared from the URL via `history.replaceState`).

## Immediate Next Steps
1. Run the `public.msp2_profiles` SQL in the Supabase SQL Editor if not yet created, then test Cloud Sync & `#cloud_setup=` pairing across Mac, iPad, and iPhone.
2. Test PWA "Add to Home Screen" on iOS/iPadOS Safari and macOS Safari/Chrome.
3. Continue migrating remaining legacy HTML lessons into `data/<subject>/*.json` and `data/catalog.json`, archiving verified lessons into `archive/`.
