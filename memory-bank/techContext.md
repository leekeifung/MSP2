# MSP2 Tech Context

## Core Stack
- **Frontend**: Vanilla HTML5, CSS3, ES6+ JavaScript (no build step required; static hosting compatible with GitHub Pages).
- **Typography**: System UI fonts + Google Fonts (`Noto Sans TC`, `Fredoka One` where used).
- **Speech Synthesis**: Browser Web Speech API (`window.speechSynthesis`) targeting:
  - `en-GB` (English)
  - `zh-HK` (Cantonese)
  - `zh-CN` (Putonghua / Mandarin)
- **Persistence & Sync**:
  - Cloud Sync backend (Firebase or Supabase) + `localStorage` fallback for offline/instant persistence.
- **Target Browser**: iPadOS Safari (primary) and modern desktop browsers (Chrome, Safari, Edge).

## Legacy Codebase Observations
- Existing files in `chinese/`, `english/`, `putonghua/`, `humanities/`, `maths/`, and `christian/` are self-contained single-file HTML apps with inline `<style>` and `<script>` blocks (some using Tailwind CDN, e.g., `maths/count10.html` and `humanities/relationship-v2.html`).
- Several lessons have iterative copies (e.g., `FinalExamP1-V1.html` / `V2.html`, `relationship-v1.html` / `v2.html`, `PictureCards.html` / `v2.html`, `L14.html` / `v2.html`).
- `index.html` currently hardcodes all subject cards and lesson links, including a few broken/removed legacy links (`L13-小火車-V3.html`, `L13-小火車-V2.html`, `L13-小火車.html`, `english/Dictation4-vocab.html`).
