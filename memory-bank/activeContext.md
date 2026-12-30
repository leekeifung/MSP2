# MSP2 Active Context

## Current Focus
- **Step 6 Completed (Phase 2 Core CSS + JS Engines)**:
  - Scaffolded modular directories (`css/`, `js/`, `app/`, `data/{chinese,english,putonghua,math,humanities,science,christian}/`, `archive/`).
  - Implemented `css/main.css` and `css/components.css` (iPad-first `viewport-fit=cover`, `44px` tap targets, top-bar & Cloud Sync pill, Cloud Settings modal, TTS control bar, One-Tap Word/Concept Chips).
  - Implemented `js/cloud-sync.js`, `js/learning-tracker.js`, `js/tts-engine.js`, and `js/app-router.js`.

## Immediate Next Steps
1. **Phase 3 (`app/*.html` shells)**: Build `app/dictation.html`, `app/flashcards.html`, `app/matching.html`, `app/quiz.html`, and `app/review-hub.html` wired to the new Phase 2 CSS & JS engines.
2. **Portal Revamp (`index.html`)**: Connect `index.html` to `MSP2_CLOUD`, `MSP2_TRACKER`, and `MSP2_ROUTER` with Lewis Lee's Cross-Subject Cloud Review Dashboard.
