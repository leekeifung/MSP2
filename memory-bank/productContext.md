# MSP2 Product Context

## Educational UX Principles
- **Kid-Friendly & Accessible**: Large tap targets (minimum `44px` height), clear typography (`Noto Sans TC`, `PingFang TC`, `Microsoft JhengHei`), high-contrast light themes, and encouraging feedback.
- **Bilingual / Trilingual Support**:
  - English (`en-GB`)
  - Cantonese / Traditional Chinese (`zh-HK`)
  - Putonghua / Simplified or Traditional Chinese (`zh-CN`)
- **iPad Safari Compatibility**:
  - Touch-friendly interactions (tap-to-select fallback alongside drag-and-drop).
  - Web Speech API (`speechSynthesis`) unlocking on first user gesture, careful handling of iOS Safari voice loading delays, and punctuation reading support where needed.
  - `viewport-fit=cover` and responsive layouts for portrait/landscape iPad use.

## Parent & Teacher Tracking Workflows
- **Unfamiliar Item Recording**: Every interactive app records items the student marks as unfamiliar or answers incorrectly (words, characters, pronunciations, concepts).
- **Cross-Subject Review Hub**: Parents and Lewis Lee can view weak/unfamiliar items aggregated across Chinese, English, Putonghua, Math, Humanities, and Science in `index.html` and `app/review-hub.html`.
- **Multi-Device Continuity**: Progress and review lists sync via Cloud Sync (Firebase/Supabase) with automatic `localStorage` fallback when offline.
