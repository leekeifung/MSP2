# MSP2 Tech Context

## Core Stack
- **Frontend**: Vanilla HTML5, CSS3, ES6+ JavaScript (no build step required; static hosting compatible with GitHub Pages).
- **Typography**: System UI fonts + Google Fonts (`Noto Sans TC`, `Fredoka One` where used).
- **Speech Synthesis (Step 5 Dual-Engine TTS & Natural Voice Optimization)**:
  - **Engine 1 (Default, Zero-Config)**: Enhanced Browser Web Speech API (`window.speechSynthesis`) targeting:
    - `en-GB` (English)
    - `zh-HK` (Cantonese)
    - `zh-CN` (Putonghua / Mandarin)
  - **Natural Voice Priority Selector**: Automatically ranks available system voices, preferring Apple Enhanced / Premium / Siri voices on iPadOS/macOS (e.g., `Sin-ji`, `Ting-Ting`, `Mei-Jia`, `Daniel`, `Serena`), Microsoft Natural/Online voices on Edge, and Google Natural voices on Chrome, with manual per-language voice override saved in `localStorage` (`msp2_tts_voices`).
  - **Engine 2 (Optional Cloud Neural TTS)**: Configurable REST fallback (Azure Speech / Google Cloud TTS / OpenAI TTS) stored client-side in `localStorage` (`msp2_tts_cloud_config`) with in-memory audio caching for zero-lag iPad replay.
- **Persistence & Sync**:
  - Default pre-configured Supabase backend (`beijing-2026`, `https://shzvpgazefqomqkwvmkj.supabase.co`, table `public.msp2_profiles`, `sb_publishable_...` key with `apikey`-only header rule) or Firebase Realtime DB REST + `localStorage` offline-first cache, with `#cloud_setup=` Base64 magic pairing links.
- **PWA & Icons**:
  - `manifest.json`, `sw.js` (network-first service worker registered in `js/app-router.js`), `assets/icons/icon.svg`, `apple-touch-icon.png` (180×180), `icon-192.png`, `icon-512.png`, and `favicon-32.png`.
- **Target Browsers**: iOS Safari, iPadOS Safari (primary, including standalone Home Screen PWA mode with `env(safe-area-inset-top)`), and modern macOS/desktop browsers (Safari, Chrome, Edge).

## Legacy Codebase Observations
- Existing files in `chinese/`, `english/`, `putonghua/`, `humanities/`, `maths/`, and `christian/` are self-contained single-file HTML apps with inline `<style>` and `<script>` blocks (some using Tailwind CDN, e.g., `maths/count10.html` and `humanities/relationship-v2.html`).
- Several lessons have iterative copies (e.g., `FinalExamP1-V1.html` / `V2.html`, `relationship-v1.html` / `v2.html`, `PictureCards.html` / `v2.html`, `L14.html` / `v2.html`).
- `index.html` currently hardcodes all subject cards and lesson links, including a few broken/removed legacy links (`L13-小火車-V3.html`, `L13-小火車-V2.html`, `L13-小火車.html`, `english/Dictation4-vocab.html`).
