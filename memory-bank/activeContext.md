# MSP2 Active Context

## Current Focus
- **Step 4 Specification Added**: Updated `memory-bank/systemPatterns.md`, `memory-bank/productContext.md`, and `memory-bank/activeContext.md` with the Step 4 Cloud Sync & Student Tracking specification for `lewis-lee-p2` (李以諄 Lewis Lee).
- **Documentation-Only Milestone**: No new code files were created in this step; this update establishes the exact schema, interactive tracking features, and zero-backend-code Cloud Sync architecture before implementation.

## Immediate Next Steps
1. Implement `js/cloud-sync.js` (offline-first `msp2_profile_lewis-lee-p2` cache, Firebase/Supabase REST `fetch()`, `lastReviewedAt` conflict resolution, `msp2_cloud_config` storage, JSON/CSV export & import).
2. Implement `js/learning-tracker.js` with `<subject>:<lessonId>:<itemKey>` IDs, `unfamiliar` / `practicing` / `mastered` transitions, automatic mistake diagnostics (`lastWrongAttempt`, `diagnosticReason`), and `conceptTag` / `teacherNote` support.
3. Add the persistent Top-Bar Sync Pill & Cloud Sync & Backup Modal to `index.html` and all `app/*.html` shells.
4. Wire One-Tap Unfamiliar Word/Concept Chips, automatic mistake recording, and `📝 備註` quick notes across `app/dictation.html`, `app/flashcards.html`, `app/matching.html`, `app/quiz.html`, and `app/review-hub.html`.
