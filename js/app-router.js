/**
 * MSP2 URL Router, JSON Lesson Loader & Shared Top-Bar Header Renderer
 * - Parses ?subject=...&lesson=...&mode=...
 * - Loads JSON from ../data/<subject>/<lesson>.json (or data/<subject>/<lesson>.json)
 * - Renders shared top-bar with Back to Hub link, Lesson Title, and Lewis Lee Sync Pill
 * - Renders friendly error fallback screen on missing/invalid lesson
 */
(function (global) {
  'use strict';

  function getParams() {
    const sp = new URLSearchParams(global.location.search);
    return {
      subject: sp.get('subject') || '',
      lesson: sp.get('lesson') || '',
      mode: sp.get('mode') || ''
    };
  }

  function getParam(name) {
    return new URLSearchParams(global.location.search).get(name);
  }

  function getRootPrefix() {
    return global.location.pathname.includes('/app/') ? '../' : './';
  }

  async function fetchJson(relativePath) {
    const url = getRootPrefix() + String(relativePath).replace(/^\/+/, '');
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`無法載入課程資料 (${res.status}): ${relativePath}`);
    return res.json();
  }

  async function loadLesson() {
    const { subject, lesson, mode } = getParams();
    if (!lesson) throw new Error('缺少課題參數 (?subject=...&lesson=...)');
    if (subject) {
      const data = await fetchJson(`data/${encodeURIComponent(subject)}/${encodeURIComponent(lesson)}.json`);
      return { subject, lesson, mode, data };
    }
    const catalog = await fetchJson('data/catalog.json');
    const meta = (catalog.lessons || []).find(l => l.id === lesson);
    if (!meta) throw new Error(`找不到課題：${lesson}`);
    const data = await fetchJson(meta.dataFile);
    return { subject: meta.subject, lesson, mode, meta, data, catalog };
  }

  function renderTopBar(container, opts) {
    if (!container) return null;
    const cfg = opts || {};
    const hubHref = getRootPrefix() + 'index.html';
    const reviewHref = getRootPrefix() + 'app/review-hub.html';
    const title = cfg.title || 'MSP2 學習練習';
    const sub = cfg.subtitle || '';
    const compact = Boolean(cfg.compact);
    const extraActionsHtml = `
      ${cfg.extraSlotHtml || ''}
      ${compact ? '' : `<a class="msp2-back-link" href="${reviewHref}">⭐ 重溫中心</a>`}
      ${global.MSP2_THEME ? '<button type="button" class="msp2-settings-btn" data-open-settings aria-label="外觀、字體及語音設定">⚙️</button>' : ''}
    `.trim();

    container.className = `msp2-topbar${compact ? ' msp2-topbar-compact' : ''}`;
    container.innerHTML = `
      <div class="msp2-topbar-inner">
        <div class="msp2-breadcrumb">
          <a class="msp2-back-link" href="${hubHref}" title="返回主頁">${compact ? '🏠 主頁' : '🏠 返回主頁 Hub'}</a>
          <div class="msp2-title-wrap">
            <div class="msp2-lesson-title">${title}</div>
            ${sub ? `<div class="msp2-lesson-sub">${sub}</div>` : ''}
          </div>
        </div>
        <div class="msp2-topbar-row2">
          ${sub ? `<div class="msp2-lesson-sub-mobile">${sub}</div>` : ''}
          ${extraActionsHtml ? `<div class="msp2-topbar-actions">${extraActionsHtml}</div>` : ''}
        </div>
        <span class="msp2-sync-slot" data-topbar-sync></span>
      </div>
    `;

    const syncSlot = container.querySelector('[data-topbar-sync]');
    if (global.MSP2_CLOUD && syncSlot) {
      global.MSP2_CLOUD.renderSyncPill(syncSlot, { compact });
    }
    return container;
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      const swUrl = getRootPrefix() + 'sw.js';
      navigator.serviceWorker.register(swUrl).catch(() => {});
    }
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('load', registerServiceWorker);
  }

  function renderErrorFallback(container, err) {
    if (!container) return;
    const hubHref = getRootPrefix() + 'index.html';
    const msg = err && err.message ? err.message : '載入課程時發生未知錯誤';
    container.innerHTML = `
      <div class="msp2-error-box">
        <div style="font-size:2.4rem;">⚠️</div>
        <h2>未能載入課題資料</h2>
        <p style="color:var(--muted);">${msg}</p>
        <a class="btn btn-primary" href="${hubHref}">🏠 返回主頁重新選擇</a>
      </div>
    `;
  }

  function buildAppUrl(appType, subject, lessonId, mode) {
    const map = {
      dictation: 'app/dictation.html',
      flashcards: 'app/flashcards.html',
      matching: 'app/matching.html',
      quiz: 'app/quiz.html',
      recitation: 'app/recitation.html',
      'review-hub': 'app/review-hub.html'
    };
    const base = map[appType] || 'app/dictation.html';
    const qs = new URLSearchParams();
    if (subject) qs.set('subject', subject);
    if (lessonId) qs.set('lesson', lessonId);
    if (mode) qs.set('mode', mode);
    const query = qs.toString();
    return query ? `${base}?${query}` : base;
  }

  global.MSP2_ROUTER = {
    getParams,
    getParam,
    getRootPrefix,
    fetchJson,
    loadLesson,
    loadCurrentLesson: loadLesson,
    renderTopBar,
    renderTopbar: renderTopBar,
    renderErrorFallback,
    buildAppUrl
  };
})(window);