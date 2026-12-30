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
    - `app/recitation.html`
    - `app/review-hub.html`
  - `js/`: Shared core engines:
    - `js/cloud-sync.js`
    - `js/tts-engine.js`
    - `js/learning-tracker.js`
    - `js/app-router.js`
    - `js/recitation.js`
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

## Default Student Profile (Step 4)
- **Default Student ID**: `"lewis-lee-p2"`
- **Display Name**: `"李以諄 (Lewis Lee)"`
- **Grade**: `"Primary 2 (MSP2)"` (`"P2"` in JSON records)
- **Device Behavior**: Automatically load `"lewis-lee-p2"` by default on all devices (`iPad`, `Desktop`, `Mobile`), while keeping the data structure extensible if another profile is ever added.

## Unified Cloud & LocalStorage Schema (`js/cloud-sync.js` + `js/learning-tracker.js`)
Every item tracked in `learning-tracker.js` and synced via `cloud-sync.js` must use the `<subject>:<lessonId>:<itemKey>` ID pattern and support enriched diagnostic fields so parents/teachers know **which exact words, characters, pronunciations, or concepts** Lewis did not understand:

```json
{
  "studentId": "lewis-lee-p2",
  "studentName": "李以諄 (Lewis Lee)",
  "grade": "P2",
  "updatedAt": "2026-12-30T06:00:00.000Z",
  "items": {
    "english:dictation4:A6:healthy": {
      "id": "english:dictation4:A6:healthy",
      "subject": "english",
      "lessonId": "dictation4",
      "lessonTitle": "Dictation (4) · 10th December, 2026",
      "itemKey": "A6:healthy",
      "category": "word",
      "prompt": "healthy",
      "fullContext": "We can buy some healthy snacks there.",
      "conceptTag": "Spelling / ea vowel sound",
      "status": "unfamiliar",
      "mistakes": 2,
      "lastWrongAttempt": "helthy",
      "diagnosticReason": "Missed 'a' in healthy",
      "teacherNote": "Needs phonics breakdown for 'ea'",
      "lastReviewedAt": "2026-12-30T06:00:00.000Z",
      "createdAt": "2026-12-28T10:00:00.000Z"
    }
  },
  "lessonProgress": {
    "english:dictation4": {
      "lastScore": 10,
      "maxScore": 12,
      "completedAt": "2026-12-30T05:50:00.000Z",
      "savedAnswers": {}
    }
  }
}
```

- **Supported Subjects (`subject`)**: `chinese` | `english` | `putonghua` | `math` | `humanities` | `science` | `christian`
- **Supported Categories (`category`)**:
  - `word` (生字/詞語)
  - `sentence` (句子)
  - `pronunciation` (讀音: 粵語/普通話/英文)
  - `concept` (概念: 數學合十/人文親戚稱謂/科學)
  - `punctuation` (標點符號)
- **Supported Statuses (`status`)**:
  - `unfamiliar` (不懂 / 需重點溫習 — triggered when tagged manually or answered wrong)
  - `practicing` (溫習中 — answered correctly once during review, needs 1–2 more confirmations)
  - `mastered` (已掌握 — answered correctly consistently or marked mastered by parent/teacher)

## Zero-Backend-Code Cloud Sync Architecture (`js/cloud-sync.js`)
Since the site is hosted on static GitHub Pages (`leekeifung.github.io/MSP2/`):
1. **Offline-First `localStorage` Cache**:
   - Every read/write happens instantaneously against `localStorage` key `msp2_profile_lewis-lee-p2` so the iPad UI never lags or breaks when offline.
2. **Multi-Device Cloud Sync Connector (Firebase Realtime DB REST / Supabase REST)**:
   - `js/cloud-sync.js` supports standard REST `fetch()` sync using either:
     - **Option A**: Firebase Realtime Database REST URL
     - **Option B**: Supabase REST URL + Anon Key
   - **Smart Conflict Resolution**: Merge `items` dictionaries by comparing `lastReviewedAt` timestamps per item ID so practicing on the iPad never overwrites a note added on the PC.
3. **Default Supabase Cloud Sync (`beijing-2026`) & `sb_publishable_` Header Rule**:
   - `DEFAULT_SUPABASE_CONFIG` in `js/cloud-sync.js` connects out-of-the-box to `https://shzvpgazefqomqkwvmkj.supabase.co` (`public.msp2_profiles`) using a `sb_publishable_...` key protected by Postgres RLS, while `localStorage` (`msp2_cloud_config`) can still override it.
   - **CRITICAL**: `buildSupabaseHeaders()` omits `Authorization: Bearer ...` when `apiKey` starts with `sb_` (sending `apikey` only, because PostgREST rejects non-JWT `sb_publishable_` tokens with `401 Invalid JWT`), and includes `Authorization: Bearer` only for legacy `eyJ...` JWT keys.

## PWA & Mobile/iPad/macOS UX Patterns (`manifest.json`, `sw.js`, `js/app-router.js`, `js/dictation-rich.js`)
1. **Single Compact Sticky Topbar (`compact` mode)**:
   - App pages pass `compact: true` and `extraSlotHtml` to `MSP2_ROUTER.renderTopbar()` so navigation, lesson title, quick audio controls, and the Cloud Sync Pill sit in one sticky bar with `env(safe-area-inset-top)` padding—eliminating duplicate hero banners.
   - On mobile (`<= 640px`), the compact topbar switches to a 2-row responsive layout so the lesson title remains readable and the audio pill (`🔊`) maintains high contrast.
   - The Cloud Sync pill renders a single `.sync-dot` indicator without a duplicate emoji dot.
2. **iOS Safari Scroll-Row & Bottom-Bar Clearance Rules**:
   - All horizontal scroll-row pills (`.msp2-tabs`, `.msp2-subtabs`, `.filter-scroll-row`, `.vocab-num-strip`) enforce `flex: 0 0 auto; min-width: max-content; white-space: nowrap` so Chinese labels never shrink or overlap on iOS Safari.
   - Mobile dictation containers apply `padding-bottom: calc(110px + env(safe-area-inset-bottom, 24px))` to clear iPhone Safari's floating bottom bar.
3. **Zero-Jump In-Place Updates**:
   - Interactive study views (such as Dictation Focus Mode) update card DOM nodes in-place (`updateVocabCardInPlace`) rather than re-rendering the entire tab or calling `window.scrollTo`, preventing viewport scroll jumps on iOS/iPadOS Safari.
   - Horizontal number/tab strips auto-center the active pill using container-only `bar.scrollTo({ left, behavior: 'smooth' })` (`updatePillScroll`) rather than `scrollIntoView`, guaranteeing zero vertical window scroll jump on iOS/iPadOS Safari.
4. **Compact Focus Card Layout & Multi-Modal Navigation**:
   - Mode toggle (`🗂️ 逐詞專注`, `📋 全部列表`) and `🔀 隨機抽默` share one compact row.
   - Dictation Focus Card merges the header (`1/17` + `🙈 遮蓋` + `💡 提示`) onto one row, places `🔊 朗讀` / `⏱️ 3秒倒數默寫` above `⏮ 上一詞` / `⏭ 下一詞`, and supports tap-to-speak directly on the word box.
   - Supports mobile thumb buttons (`⏮` / `⏭`), horizontal touch swipe gestures on focus cards, and desktop/iPad keyboard shortcuts (`ArrowLeft`/`ArrowRight`, `Space`, `H`, `M`).
5. **Network-First PWA Shell**:
   - `manifest.json` + `assets/icons/*` + `sw.js` (network-first with cache fallback for static assets, bypassing external APIs) enable iOS/iPadOS "Add to Home Screen" standalone launch.

## Step 5: Dual-Engine TTS & Natural Voice Optimization (`js/tts-engine.js`)
1. **Engine 1 — Smart Web Speech API (Default)**:
   - Unlocks `speechSynthesis` on first user tap for iPadOS Safari compatibility.
   - Ranks voices per language (`zh-HK`, `zh-CN`, `en-GB`) by naturalness: Enhanced/Premium/Natural/Siri voices > exact locale match > language prefix match.
   - Persists user-selected preferred voice URI per language in `localStorage` (`msp2_tts_voices`) and supports speed presets (`0.2x`–`1.2x`, default `0.8x`), 3-second dictation pause countdown, and punctuation reading (`朗讀標點`).
2. **Engine 2 — Optional Cloud Neural TTS**:
   - Optional client-configured Cloud Neural TTS endpoint (`msp2_tts_cloud_config` in `localStorage`) with in-memory `Audio` blob caching for instant replay and automatic fallback to Engine 1 when offline.
