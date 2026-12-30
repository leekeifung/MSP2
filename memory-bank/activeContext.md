# MSP2 Active Context

## Current Focus
- **Memory Bank Initialized**: Created all 6 `memory-bank/*.md` files from project rules and an audit of the existing repository.
- **Note**: `MSP2_REVAMP_MASTER_SPEC.md` was not present in the repo, so the Memory Bank reflects the project rules and the current legacy codebase state.

## Current Repository State
- Clean `main` branch (`885493a Create dictation4.html`).
- All 29 existing HTML files are still in their original legacy subject folders (`chinese/`, `english/`, `putonghua/`, `humanities/`, `maths/`, `christian/`).
- The new modular directories (`app/`, `js/`, `data/`, `css/`, `archive/`) have not been created yet.

## Immediate Next Steps
1. Scaffold the modular directory structure (`css/`, `js/`, `app/`, `data/`, `archive/`).
2. Implement shared stylesheets (`css/main.css`, `css/components.css`) and core JS engines (`js/cloud-sync.js`, `js/tts-engine.js`, `js/learning-tracker.js`, `js/app-router.js`).
3. Build the reusable app shells under `app/` (`dictation.html`, `flashcards.html`, `matching.html`, `quiz.html`, `review-hub.html`).
4. Migrate lessons subject-by-subject into `data/<subject>/*.json`, verify functionality, and move verified legacy HTML files to `archive/`.
5. Upgrade `index.html` to load lessons dynamically/cleanly and include Lewis Lee's Cross-Subject Cloud Review Dashboard.
