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

## Parent & Teacher Tracking Workflows (Step 4)
- **Default Student Profile**: Automatically loads `"lewis-lee-p2"` (`李以諄 (Lewis Lee)`, Primary 2 / MSP2) on all devices (`iPad`, `Desktop`, `Mobile`) while keeping the schema extensible for additional profiles.
- **Interactive Tracking Features Required Across All Apps**:
  1. **One-Tap "Unfamiliar Word / Concept" Chips (一鍵標記不懂的字詞/概念)**:
     - Below every dictation sentence, flashcard, matching pair, or quiz question, render interactive clickable chips for key words/characters/concepts (e.g., `handkerchief`, `獎杯`, `z/c/s`, `表姐`, `合十: 3+7`).
     - Tapping a chip immediately toggles its status to `unfamiliar`, highlights the chip in amber/red, and syncs to the Cloud.
  2. **Automatic Mistake Recording**:
     - Whenever Lewis submits an incorrect answer in Dictation, Matching, or Quiz, `learning-tracker.js` automatically increments `mistakes`, stores `lastWrongAttempt` and `diagnosticReason` (e.g., spelling error, capitalization, missing punctuation, wrong tone), sets `status: "unfamiliar"`, and triggers a background Cloud Sync.
  3. **Parent / Teacher Quick Note & Concept Tag**:
     - A `📝 備註` icon on any tracked item lets parents or teachers add a quick `conceptTag` or `teacherNote` explaining *why* Lewis did not understand it.
- **Cross-Subject Review Hub**: Parents and Lewis Lee can view weak/unfamiliar items aggregated across Chinese, English, Putonghua, Math, Humanities, Science, and Christian Studies in `index.html` and `app/review-hub.html`.
- **Top-Bar Sync Pill & Cloud Settings Modal**:
  - Pre-configured out-of-the-box with `beijing-2026` Supabase (`shzvpgazefqomqkwvmkj`, `public.msp2_profiles`) so Mac, iPad, and iPhone sync automatically on first launch while still supporting offline-first `localStorage` caching and custom overrides.
  - Persistent status pill in the header of `index.html` and all `app/*.html` pages:
    - `🟢 李以諄 · 雲端已同步` (Synced)
    - `🟡 本機儲存 (未連線雲端)` (Local only)
    - `🔄 同步中…` (Syncing)
    - `🔴 離線模式` / `🔴 雲端同步失敗` (Offline / Error)
  - Clicking the pill opens a **Cloud Sync & Backup Modal** where parents can:
    - Copy the one-click Supabase setup SQL or generate a `#cloud_setup=` cross-device pairing link.
    - Click **"🔌 測試連線並立即同步 (Test & Sync Now)"**.
    - Click **"⬇ 匯出 JSON / 📊 匯出 CSV"** or **"⬆ 匯入 JSON"** as an additional manual backup.
