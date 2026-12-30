# MSP2 System Patterns (`HTML + JS + DATA + APP`)

## Architectural Rules
- **NEVER create monolithic duplicate HTML files** (no more V1/V2/V3/V4 HTML copies).
- **Strict Separation of Concerns**:
  - `index.html`: Main Learning Hub portal + Lewis Lee's Cross-Subject Cloud Review Dashboard.
  - `app/`: Reusable interactive app shells:
    - `app/dictation.html`
    - `app/flashcards.html`
    - `app/matching.html`
    - `app/quiz.html`
    - `app/review-hub.html`
  - `js/`: Shared core engines:
    - `js/cloud-sync.js`
    - `js/tts-engine.js`
    - `js/learning-tracker.js`
    - `js/app-router.js`
  - `data/`: Pure JSON lesson files organized by subject:
    - `data/chinese/`
    - `data/english/`
    - `data/putonghua/`
    - `data/math/`
    - `data/humanities/`
    - `data/science/`
    - (and `data/christian/` if Christian Studies / 金句 is retained)
  - `css/`: Shared kid-friendly, accessible, iPad-optimized stylesheets:
    - `css/main.css`
    - `css/components.css`
  - `archive/`: Legacy monolithic HTML files preserved until their JSON migration is verified.

## Cloud Sync & Learning Tracker Schema (Baseline)
- **Student Profile**: `studentId: "lewis-lee-p2"`, `name: "李以諄 (Lewis Lee)"`, `grade: "P2"`.
- **Tracked Record Fields**:
  - `id`: Unique item identifier (`<subject>:<lessonId>:<itemKey>`)
  - `subject`: `chinese` | `english` | `putonghua` | `math` | `humanities` | `science` | `christian`
  - `lessonId`: Lesson JSON identifier
  - `prompt` / `term`: Word, character, phrase, or concept
  - `status`: `unfamiliar` | `practicing` | `mastered`
  - `mistakes`: Count of incorrect attempts
  - `lastReviewedAt`: ISO timestamp
