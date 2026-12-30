# MSP2 Active Context

## Current Focus
- **Phase 3 Completed (UI Shells, Dual-Engine TTS & Cloud Sync Portal)**:
  - Updated `memory-bank/systemPatterns.md` and `memory-bank/techContext.md` with the Step 5 Dual-Engine TTS & Natural Voice Optimization specification.
  - Enhanced `js/tts-engine.js` with natural voice priority ranking (`getVoicesForLang`, `msp2_tts_voices`), `1.2x` speed option, voice selector dropdown in `renderControlBar`, and optional Cloud Neural TTS (`msp2_tts_cloud_config`) with in-memory caching.
  - Updated `js/cloud-sync.js` pill labels (`🟢 李以諄 (Lewis) · 雲端已同步`, `🟡 本機儲存 (未連線雲端)`, `🔴 離線模式`) and Sync Now modal button.
  - Built all modular app shells in `app/`: `dictation.html`, `flashcards.html`, `matching.html`, `quiz.html`, and `review-hub.html`.
  - Connected `index.html` to `css/main.css`, `css/components.css`, `js/cloud-sync.js`, `js/learning-tracker.js`, and `js/app-router.js` with the Top-Bar Cloud Sync Pill and Lewis Lee's Cross-Subject Review Summary while preserving all 28 legacy lesson links.

  - Added **P2 Chinese Dictation 5 (`dictation5`, 05/01/2027)** inside the modular architecture (`data/chinese/dictation5.json`, `js/dictation-rich.js`, `app/dictation.html`, `data/catalog.json`, `index.html`) covering:
    - Lesson 10 《愛賬單》(8 words) & Lesson 11 《驕傲彩虹》(9 words) with Cantonese (`zh-HK`) & Putonghua (`zh-CN`) dual speech, 3s dictation countdown, read-along mode, and cloud-synced mastery tracking.
    - Chunked Reading & Read-Along Shadowing Mode + Step-by-Step Dictation Mode for Lesson 11 Paragraphs 1–3 (`6`, `8`, `5` P2-friendly chunks) with `朗讀標點`, text mask toggle, and one-tap unfamiliar word chips.
    - Interactive `🐚 賞一賞：部件「貝」` challenge tab (audio explanation + 3 tracked mini-challenges).

  - Refactored `app/dictation.html` and `js/dictation-rich.js` into a strict single-section 5-tab view (`📝 第一部分：詞語`, `📖 第二部分：課文段落`, `🐚 部件「貝」挑戰`, `📊 進度與重溫`, `🔊 聲音設定`) with Card Focus Mode as the default vocab view, sub-tabs inside Parts 1–3, bottom step navigation, and `sessionStorage` tab persistence.

## Immediate Next Steps
1. Verify `app/dictation.html?subject=chinese&lesson=dictation5`, standard dictation lessons, and `index.html` in browser.
2. Migrate remaining legacy HTML lessons one by one into `data/<subject>/*.json` and `data/catalog.json`, archiving verified lessons into `archive/`.
