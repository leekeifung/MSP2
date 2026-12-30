# MSP2 Project Brief

## Overview
**MSP2 Learning Hub** (Method School Primary 2 · 小學二年級學習平台) is an interactive, multi-subject web learning platform designed for Primary 2 students at Method School.

## Target Student Profile
- **Default Student**: 李以諄 (Lewis Lee)
- **Student ID**: `lewis-lee-p2`
- **Grade**: Primary 2 (小二)
- **Devices**: Primarily iPad (Safari / iPadOS) and desktop browsers.

## Revamp Goals
1. **Eliminate Monolithic HTML Duplication**: Replace standalone, duplicated HTML lesson files (e.g., V1/V2/V3/V4 copies and repeated dictation templates) with a strict `html + js + data + app` modular architecture.
2. **Data-Driven Lessons**: Store all lesson content as pure JSON files under `data/<subject>/`.
3. **Reusable App Shells**: Build shared interactive shells under `app/` (`dictation.html`, `flashcards.html`, `matching.html`, `quiz.html`, `review-hub.html`).
4. **Cross-Device Cloud Sync & Learning Tracking**: Integrate `js/cloud-sync.js` and `js/learning-tracker.js` across all apps to track unfamiliar words, characters, pronunciations, and concepts for Lewis Lee (`lewis-lee-p2`), with `localStorage` fallback.
5. **Cross-Subject Review Dashboard**: Enhance `index.html` as the main portal featuring Lewis Lee's Cross-Subject Cloud Review Dashboard.
6. **Safe Migration**: Preserve existing legacy HTML files in an `archive/` folder until their JSON migration and interactive parity are verified.
