# MSP2 Active Context

## Current Focus
- **Phase 3 Completed (UI Shells, Dual-Engine TTS & Cloud Sync Portal)**:
  - Updated `memory-bank/systemPatterns.md` and `memory-bank/techContext.md` with the Step 5 Dual-Engine TTS & Natural Voice Optimization specification.
  - Enhanced `js/tts-engine.js` with natural voice priority ranking (`getVoicesForLang`, `msp2_tts_voices`), `1.2x` speed option, voice selector dropdown in `renderControlBar`, and optional Cloud Neural TTS (`msp2_tts_cloud_config`) with in-memory caching.
  - Updated `js/cloud-sync.js` pill labels (`🟢 李以諄 (Lewis) · 雲端已同步`, `🟡 本機儲存 (未連線雲端)`, `🔴 離線模式`) and Sync Now modal button.
  - Built all modular app shells in `app/`: `dictation.html`, `flashcards.html`, `matching.html`, `quiz.html`, and `review-hub.html`.
  - Connected `index.html` to `css/main.css`, `css/components.css`, `js/cloud-sync.js`, `js/learning-tracker.js`, and `js/app-router.js` with the Top-Bar Cloud Sync Pill and Lewis Lee's Cross-Subject Review Summary while preserving all 28 legacy lesson links.

## Immediate Next Steps
1. Verify `index.html`, Cloud Sync Modal, and `app/*.html` shells in browser.
2. Migrate legacy HTML lessons one by one into `data/<subject>/*.json` and `data/catalog.json`, archiving verified lessons into `archive/`.
