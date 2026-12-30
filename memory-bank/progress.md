# MSP2 Migration Progress

## Core Architecture
- [x] `css/main.css` & `css/components.css` (incl. `env(safe-area-inset-top)` & compact sticky topbar)
- [x] `js/cloud-sync.js` (incl. default `beijing-2026` Supabase `msp2_profiles` REST sync, `sb_publishable_` header rule, `TABLE_MISSING` SQL helper, `#cloud_setup=` magic pairing links)
- [x] `js/tts-engine.js` (Step 5 Dual-Engine TTS & Natural Voice Optimization)
- [x] `js/learning-tracker.js`
- [x] `js/app-router.js` (incl. `compact` topbar mode & PWA service worker registration)
- [x] `manifest.json`, `sw.js`, & `assets/icons/*` (PWA "Add to Home Screen" & redesigned icons)
- [x] `app/dictation.html` & `js/dictation-rich.js` (Zero-jump in-place focus mode, swipe gestures, keyboard shortcuts, single-row scrollable tabs)
- [x] `app/flashcards.html`
- [x] `app/matching.html`
- [x] `app/quiz.html`
- [x] `app/recitation.html` & `js/recitation.js`
- [x] `app/review-hub.html`
- [x] `index.html` revamp (Portal + Top-Bar Cloud Sync Pill + Lewis Lee's Cross-Subject Cloud Review Dashboard + PWA meta tags)

## Subject Migration Inventory

### Chinese (`chinese/` -> `data/chinese/`)
- [x] `dictation5` (`data/chinese/dictation5.json`) — 小二 第五次 中文默書 第十課《愛賬單》・第十一課《驕傲彩虹》 (05/01/2027) + 課文分小節跟讀與默書 + 部件「貝」互動挑戰
- [ ] `Dictation4.html` — 小二 第四次 中文默書 第九課、《小獎杯》
- [ ] `Dictation3.html` — 小二 第三次 中文默書 《講故事》．《自私的白馬》
- [ ] `Dictation2.html` — 小二 第二次 中文默書
- [ ] `L1L2-Dictation1.html` — 小二 第一次 中文默書
- [ ] `FinalExamVocab.html` — 小一中文科選詞填充
- [ ] `L15.html` — 第十五課 自主小能手 / 第五課 自己會
- [ ] `L14.html` / `L14-v2.html` — 第十四課 開玩具店
- [ ] `L13-小火車-V4.html` — 第十三課 小火車

### English (`english/` -> `data/english/`)
- [ ] `dictation4.html` — Dictation (4) · 10th December, 2026
- [ ] `dictation3.html` — Dictation 3 · Jamie's picnic + Weekend activities
- [ ] `dictation2.html` — Dictation 2 · Places in Our Community
- [ ] `dictation1.html` — Dictation 1
- [ ] `Dictation6-dictation-random.html` — Dictation 6 · Farm and +ing
- [ ] `Dictation5-dictation-random.html` — Dictation 5 · Toys for share
- [ ] `Dictation4-dictation-random.html` / `Dictation4-dictation.html` / `Dictation4-PartB.html` — Dictation 4 · Fruit
- [ ] `FinalExamP1-V2.html` / `FinalExamP1-V1.html` — P1 Final Exam

### Putonghua (`putonghua/` -> `data/putonghua/`)
- [ ] `putonghua-ch11.html` — Chapter 11 (z/c/s · zi/ci/si)
- [ ] `PictureCards-v2.html` / `PictureCards.html` — 圖卡認讀

### Maths (`maths/` -> `data/math/`)
- [ ] `count10.html` — 合十速算挑戰

### Humanities (`humanities/` -> `data/humanities/`)
- [ ] `ExamTerm1.html` — 二年級重點溫習字詞
- [ ] `relationship-v2.html` / `relationship-v1.html` — 親戚稱謂配對練習

### Science (`data/science/`)
- [ ] No legacy files yet (Coming soon)

### Christian Studies (`christian/`)
- [ ] `Recite1.html` — 金句默書練習
- [x] `recite-2027-01` (`data/christian/recite-2027-01.json`, `app/recitation.html`, `js/recitation.js`) — 金句背誦 (2027年1月中)，只背不默 + 出處 ⭐ Bonus

## UI/UX (31 Dec 2026)
- [x] Semantic button colours, theme/font settings, collapsed portal with date-based new badges, short subject lists (tested in Chrome and WebKit; not yet committed)
- [ ] Verify on real iPhone/iPad Safari
