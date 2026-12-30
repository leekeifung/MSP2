/**
 * MSP2 Rich Chinese Dictation Renderer
 * Strict Single-Section 5-Tab View (Default: Part 1 Vocab Focus Mode)
 */
(function (global) {
  'use strict';

  const MAIN_TABS = [
    { id: 'vocab', label: '📝 詞語' },
    { id: 'paragraphs', label: '📖 段落' },
    { id: 'radical', label: '🐚 部件「貝」' },
    { id: 'progress', label: '📊 紀錄' },
    { id: 'voice', label: '🔊 聲音' }
  ];

  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
  }

  function mount(ctx) {
    const { subject, lesson, data, topbar, ttsBar, shell } = ctx;
    if (ttsBar) { ttsBar.hidden = true; ttsBar.innerHTML = ''; }

    const title = data.title || lesson;
    const shortTitle = data.shortTitle || title;
    const vocabList = data.vocab || [];
    const paragraphs = data.paragraphs || [];
    const radicalData = data.radicalPractice || {};
    const tabStorageKey = `msp2_rich_tab_${subject}_${lesson}`;

    let activeTab = 'vocab';
    try {
      const saved = sessionStorage.getItem(tabStorageKey);
      if (saved && MAIN_TABS.some(t => t.id === saved)) activeTab = saved;
    } catch (_) {}

    let currentLang = data.lang || 'zh-HK';
    let vocabMode = 'focus';
    let vocabFilter = 'all';
    let vocabShuffled = false;
    let vocabFocusIdx = 0;
    let focusHintShown = false;
    let focusWordMasked = false;
    let vocabDictationCountdown = true;
    let vocabAnswers = {};
    let activeVocabSequence = null;

    let activeParaIdx = 0;
    let activeChunkIdx = 0;
    let chunkMasked = false;
    let chunkFlowToken = { cancelled: false };

    let activeRadicalSub = 'know';
    const c1Selections = {};
    const c2State = {};
    const c3State = {};

    function getFilteredVocab() {
      let list = vocabList.slice();
      if (vocabFilter === 'unfamiliar') {
        list = list.filter(v => {
          const item = MSP2_TRACKER.getItem(subject, lesson, v.itemKey);
          return item && item.status === 'unfamiliar';
        });
      } else if (vocabFilter !== 'all') {
        list = list.filter(v => v.lessonGroup === vocabFilter);
      }
      if (vocabShuffled) {
        for (let i = list.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [list[i], list[j]] = [list[j], list[i]];
        }
      }
      return list;
    }

    function stopAllAudio() {
      chunkFlowToken.cancelled = true;
      if (activeVocabSequence) { activeVocabSequence.cancel(); activeVocabSequence = null; }
      MSP2_TTS.stop();
    }

    function scrollToWorkspace() {
      const ws = document.getElementById('dictation-workspace');
      if (ws) {
        const topbarH = topbar ? topbar.getBoundingClientRect().height : 56;
        const y = ws.getBoundingClientRect().top + window.scrollY - topbarH - 8;
        if (window.scrollY > y + 20 || window.scrollY < y - 120) {
          try { window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' }); }
          catch (_) { window.scrollTo(0, Math.max(0, y)); }
        }
      }
    }

    function switchMainTab(tabId, shouldScroll = true) {
      stopAllAudio();
      activeTab = MAIN_TABS.some(t => t.id === tabId) ? tabId : 'vocab';
      try { sessionStorage.setItem(tabStorageKey, activeTab); } catch (_) {}
      renderShell();
      if (shouldScroll) scrollToWorkspace();
    }

    function computeLessonSummary() {
      const items = MSP2_TRACKER.getAllItems({ subject, lessonId: lesson });
      const mastered = items.filter(i => i.status === 'mastered').length;
      const unfamiliar = items.filter(i => i.status === 'unfamiliar').length;
      const practicing = items.filter(i => i.status === 'practicing').length;
      const totalChunks = paragraphs.reduce((a, p) => a + (p.chunks ? p.chunks.length : 0), 0);
      return { total: vocabList.length + totalChunks, mastered, unfamiliar, practicing, items };
    }

    function renderStepFooter(tabId) {
      const idx = MAIN_TABS.findIndex(t => t.id === tabId);
      const prev = idx > 0 ? MAIN_TABS[idx - 1] : null;
      const next = idx < MAIN_TABS.length - 1 ? MAIN_TABS[idx + 1] : null;
      return `
        <div class="step-nav-bar">
          <div>${prev ? `<button type="button" class="btn-sm btn-nav" data-step-tab="${prev.id}"><span class="nav-icon">←</span> 上一部分：${esc(prev.label)}</button>` : '<span style="font-size:0.86rem; color:var(--muted);">📍 已在第一部分</span>'}</div>
          <div>${next ? `<button type="button" class="btn-sm btn-nav" data-step-tab="${next.id}">前往 ${esc(next.label)} <span class="nav-icon">→</span></button>` : '<span style="font-size:0.86rem; color:var(--muted);">✅ 最後一部分</span>'}</div>
        </div>
      `;
    }

    function renderCompactTopbar() {
      if (!topbar || !global.MSP2_ROUTER) return;
      const stats = computeLessonSummary();
      const langLabel = currentLang === 'zh-HK' ? '粵語' : '普通話';
      const rateLabel = `${Number(MSP2_TTS.getRate()).toFixed(1)}x`;
      const extraSlotHtml = `
        <div class="quick-voice-badge" title="即時切換粵語 / 普通話">
          <button type="button" class="quick-voice-btn" id="quickLangToggleBtn">🔊 ${langLabel} ${rateLabel}</button>
        </div>
        <span class="quick-mastery-badge" id="quickMasteryBadge" title="本課已掌握進度">✅ ${stats.mastered}/${stats.total}</span>
      `;
      global.MSP2_ROUTER.renderTopBar(topbar, {
        compact: true,
        title: shortTitle,
        subtitle: `${data.dictationDate ? data.dictationDate.split('(')[0].trim() : '互動默書'}`,
        extraSlotHtml
      });
      const langBtn = document.getElementById('quickLangToggleBtn');
      if (langBtn) {
        langBtn.addEventListener('click', () => {
          currentLang = currentLang === 'zh-HK' ? 'zh-CN' : 'zh-HK';
          stopAllAudio();
          const savedY = window.scrollY;
          renderShell();
          window.scrollTo(0, savedY);
        });
      }
    }

    function renderShell() {
      renderCompactTopbar();
      const stats = computeLessonSummary();

      shell.innerHTML = `
        <div id="dictation-workspace" class="stack">
          <nav class="msp2-tabs" role="tablist" aria-label="默書分頁">
            ${MAIN_TABS.map(t => `
              <button type="button" role="tab" aria-selected="${activeTab === t.id ? 'true' : 'false'}" class="msp2-tab-btn ${activeTab === t.id ? 'active' : ''}" data-tab="${t.id}">
                ${esc(t.label)}${t.id === 'vocab' ? ` (${vocabList.length})` : ''}
              </button>
            `).join('')}
          </nav>

          <section id="panel-vocab" class="msp2-tab-panel active-tab-panel stack" ${activeTab === 'vocab' ? '' : 'hidden'}></section>
          <section id="panel-paragraphs" class="msp2-tab-panel active-tab-panel stack" ${activeTab === 'paragraphs' ? '' : 'hidden'}></section>
          <section id="panel-radical" class="msp2-tab-panel active-tab-panel stack" ${activeTab === 'radical' ? '' : 'hidden'}></section>
          <section id="panel-progress" class="msp2-tab-panel active-tab-panel stack" ${activeTab === 'progress' ? '' : 'hidden'}></section>
          <section id="panel-voice" class="msp2-tab-panel active-tab-panel stack" ${activeTab === 'voice' ? '' : 'hidden'}></section>
        </div>
      `;

      shell.querySelectorAll('[data-tab]').forEach(btn => {
        btn.addEventListener('click', () => switchMainTab(btn.dataset.tab));
      });

      if (activeTab === 'vocab') renderVocabTab(document.getElementById('panel-vocab'));
      else if (activeTab === 'paragraphs') renderParagraphsTab(document.getElementById('panel-paragraphs'));
      else if (activeTab === 'radical') renderRadicalTab(document.getElementById('panel-radical'));
      else if (activeTab === 'progress') renderProgressTab(document.getElementById('panel-progress'));
      else renderVoiceTab(document.getElementById('panel-voice'));

      shell.querySelectorAll('[data-step-tab]').forEach(btn => {
        btn.addEventListener('click', () => switchMainTab(btn.dataset.stepTab));
      });
    }

    function renderVocabTab(container) {
      const groups = Array.from(new Set(vocabList.map(v => v.lessonGroup)));
      const filtered = getFilteredVocab();
      if (vocabFocusIdx >= filtered.length) vocabFocusIdx = Math.max(0, filtered.length - 1);

      container.innerHTML = `
        <div class="card-panel stack">
          <div class="row" style="justify-content:space-between; align-items:center; gap:8px;">
            <div class="msp2-subtabs" style="flex:1 1 auto; min-width:0;">
              <button type="button" class="msp2-subtab-btn ${vocabMode === 'focus' ? 'active' : ''}" data-vmode="focus">🗂️ 逐詞專注模式</button>
              <button type="button" class="msp2-subtab-btn ${vocabMode === 'list' ? 'active' : ''}" data-vmode="list">📋 全部列表模式</button>
            </div>
            <button type="button" class="btn-sm ${vocabShuffled ? 'btn-primary' : ''}" id="shuffleVocabBtn" style="flex:0 0 auto; white-space:nowrap;">🔀 ${vocabShuffled ? '隨機中' : '隨機抽默'}</button>
          </div>
          <div class="filter-scroll-row">
            <button type="button" class="btn-sm ${vocabFilter === 'all' ? 'btn-primary' : ''}" data-vfilter="all">全部 (${vocabList.length})</button>
            ${groups.map(g => {
              const cnt = vocabList.filter(v => v.lessonGroup === g).length;
              return `<button type="button" class="btn-sm ${vocabFilter === g ? 'btn-primary' : ''}" data-vfilter="${esc(g)}">${esc(g)} (${cnt})</button>`;
            }).join('')}
            <button type="button" class="btn-sm ${vocabFilter === 'unfamiliar' ? 'btn-review active' : ''}" data-vfilter="unfamiliar">🚩 需重溫</button>
          </div>
        </div>
        <div id="vocabStage" class="stack"></div>
        ${renderStepFooter('vocab')}
      `;

      container.querySelectorAll('[data-vmode]').forEach(btn => {
        btn.addEventListener('click', () => { stopAllAudio(); vocabMode = btn.dataset.vmode; renderVocabTab(container); });
      });
      container.querySelectorAll('[data-vfilter]').forEach(btn => {
        btn.addEventListener('click', () => { stopAllAudio(); vocabFilter = btn.dataset.vfilter; vocabFocusIdx = 0; renderVocabTab(container); });
      });
      document.getElementById('shuffleVocabBtn').addEventListener('click', () => {
        stopAllAudio(); vocabShuffled = !vocabShuffled; vocabFocusIdx = 0; renderVocabTab(container);
      });

      const stage = document.getElementById('vocabStage');
      if (!filtered.length) {
        stage.innerHTML = `<div class="card-panel" style="text-align:center;">🎉 暫時沒有標記為「需重溫」的詞語！</div>`;
        return;
      }

      if (vocabMode === 'focus') renderVocabFocusMode(stage, filtered, container);
      else renderVocabListMode(stage, filtered);
    }

  function updatePillScroll(stage) {
    // Scroll ONLY the horizontal word-pill-bar container — NEVER vertical window!
    const bar = document.getElementById('wordPillBar');
    const activePill = bar && bar.querySelector(`.word-pill-btn[data-jump-idx="${vocabFocusIdx}"]`);
    if (bar && activePill) {
      const targetLeft = activePill.offsetLeft - (bar.clientWidth / 2) + (activePill.offsetWidth / 2);
      try {
        bar.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
      } catch (_) {
        bar.scrollLeft = Math.max(0, targetLeft);
      }
    }
  }
    function renderVocabFocusMode(stage, filtered, tabContainer) {
      const v = filtered[vocabFocusIdx];
      const tracked = MSP2_TRACKER.getItem(subject, lesson, v.itemKey);

      stage.innerHTML = `
        <div class="word-pill-bar" id="wordPillBar" aria-label="詞語快速跳轉">
          ${filtered.map((item, idx) => {
            const st = MSP2_TRACKER.getItem(subject, lesson, item.itemKey)?.status || '';
            return `<button type="button" class="word-pill-btn ${idx === vocabFocusIdx ? 'active' : ''} ${st}" data-jump-idx="${idx}" title="${esc(item.word)}">${idx + 1}</button>`;
          }).join('')}
        </div>

        <article class="focus-word-card" id="focusWordCard" data-vocab-id="${v.id}">
          <div class="focus-card-header">
            <span class="pill focus-meta-pill" id="focusMetaPill">${vocabFocusIdx + 1} / ${filtered.length} · ${esc(v.lessonGroup)}</span>
            <div class="focus-header-actions">
              <button type="button" class="focus-header-pill-btn" id="focusMaskBtn">${focusWordMasked ? '👁 顯示' : '🙈 遮蓋'}</button>
              <button type="button" class="focus-header-pill-btn" id="focusHintBtn">${focusHintShown ? '🙈 隱藏' : '💡 提示'}</button>
            </div>
          </div>

          <div class="focus-word-box" id="focusWordBox" role="button" tabindex="0" aria-label="點擊朗讀詞語">
            <span class="focus-word-cue" aria-hidden="true">🔊 點擊字詞朗讀</span>
            <div class="focus-word-display-text" id="focusWordDisplay" style="filter:${focusWordMasked ? 'blur(12px)' : 'none'};">${esc(v.word)}</div>
          </div>

          <div id="focusHintBox" class="feedback-banner" ${focusHintShown ? '' : 'hidden'} style="font-weight:600; font-size:0.94rem;">
            💡 ${esc(v.hint)}
          </div>

          <div class="focus-audio-grid">
            <button type="button" class="btn-primary focus-audio-btn" id="focusSpeakBtn">🔊 朗讀 (${currentLang === 'zh-HK' ? '粵語' : '普通話'})</button>
            <button type="button" class="btn-warn focus-audio-btn" id="focusCountdownBtn">⏱️ 3秒倒數默寫</button>
          </div>

          <div class="focus-thumb-nav">
            <button type="button" class="btn-sm btn-nav focus-thumb-btn" id="focusPrevBtn" ${vocabFocusIdx === 0 ? 'disabled' : ''}><span class="nav-icon">←</span> 上一詞</button>
            <button type="button" class="btn-sm btn-nav focus-thumb-btn" id="focusNextBtn" ${vocabFocusIdx >= filtered.length - 1 ? 'disabled' : ''}>下一詞 <span class="nav-icon">→</span></button>
          </div>

          <div id="focusCountdownBanner" class="feedback-banner warn" hidden></div>

          <div class="row">
            <input type="text" id="focusInput" placeholder="在此輸入詞語自測默寫…" value="${esc(vocabAnswers[v.id] || '')}" style="flex:1 1 200px;">
            <button type="button" class="btn-success" id="focusCheckBtn">✅ 核對</button>
          </div>
          <div id="focusCheckFb" class="feedback-banner" hidden></div>

          <div class="row" style="justify-content:space-between; border-top:1px solid var(--line); padding-top:12px;">
            <div class="mastery-actions focus-mastery">
              <button type="button" class="btn-sm btn-know ${tracked?.status === 'mastered' ? 'active' : ''}" id="focusKnowBtn">👍 識得</button>
              <button type="button" class="btn-sm btn-review ${tracked?.status === 'unfamiliar' ? 'active' : ''}" id="focusRevBtn">🚩 不懂</button>
              <button type="button" class="btn-sm" id="focusNoteBtn">📝 備註</button>
              <button type="button" class="btn-sm btn-soft" id="focusSpeakAltBtn">${currentLang === 'zh-HK' ? '🗣️ 普通話' : '🗣️ 粵語'}</button>
            </div>
            <span class="kbd-hint-bar">⌨️ ←/→ 切換 · Space 朗讀 · H 提示 · M 遮蓋</span>
          </div>
        </article>
      `;

      updatePillScroll(stage);
      bindVocabFocusEvents(stage, filtered, tabContainer);
    }

    function updateVocabCardInPlace(stage, filtered) {
      const v = filtered[vocabFocusIdx];
      if (!v) return;
      const tracked = MSP2_TRACKER.getItem(subject, lesson, v.itemKey);
      const card = document.getElementById('focusWordCard');
      if (!card) { renderVocabFocusMode(stage, filtered); return; }
      card.dataset.vocabId = v.id;

      const metaPill = document.getElementById('focusMetaPill');
      if (metaPill) metaPill.textContent = `${vocabFocusIdx + 1} / ${filtered.length} · ${v.lessonGroup}`;
      const wordDisp = document.getElementById('focusWordDisplay');
      if (wordDisp) {
        wordDisp.textContent = v.word;
        wordDisp.style.filter = focusWordMasked ? 'blur(12px)' : 'none';
      }
      const hintBox = document.getElementById('focusHintBox');
      if (hintBox) { hintBox.textContent = `💡 ${v.hint}`; hintBox.hidden = !focusHintShown; }
      const maskBtn = document.getElementById('focusMaskBtn');
      if (maskBtn) maskBtn.textContent = focusWordMasked ? '👁 顯示' : '🙈 遮蓋';
      const hintBtn = document.getElementById('focusHintBtn');
      if (hintBtn) hintBtn.textContent = focusHintShown ? '🙈 隱藏' : '💡 提示';
      const inp = document.getElementById('focusInput');
      if (inp) inp.value = vocabAnswers[v.id] || '';
      const fb = document.getElementById('focusCheckFb');
      if (fb) fb.hidden = true;
      const cdBanner = document.getElementById('focusCountdownBanner');
      if (cdBanner) cdBanner.hidden = true;

      const prevBtn = document.getElementById('focusPrevBtn');
      const nextBtn = document.getElementById('focusNextBtn');
      if (prevBtn) prevBtn.disabled = vocabFocusIdx === 0;
      if (nextBtn) nextBtn.disabled = vocabFocusIdx >= filtered.length - 1;

      const knowBtn = document.getElementById('focusKnowBtn');
      const revBtn = document.getElementById('focusRevBtn');
      if (knowBtn) knowBtn.classList.toggle('active', tracked?.status === 'mastered');
      if (revBtn) revBtn.classList.toggle('active', tracked?.status === 'unfamiliar');

      const masteryBadge = document.getElementById('quickMasteryBadge');
      if (masteryBadge) {
        const stats = computeLessonSummary();
        masteryBadge.textContent = `✅ ${stats.mastered}/${stats.total}`;
      }

      stage.querySelectorAll('.word-pill-btn').forEach((btn) => {
        const idx = Number(btn.dataset.jumpIdx);
        const item = filtered[idx];
        const st = item ? (MSP2_TRACKER.getItem(subject, lesson, item.itemKey)?.status || '') : '';
        btn.className = `word-pill-btn ${idx === vocabFocusIdx ? 'active' : ''} ${st}`;
      });
      updatePillScroll(stage);
    }

    function bindVocabFocusEvents(stage, filtered) {
      const getCur = () => filtered[vocabFocusIdx];
      const goToIdx = (nextIdx) => {
        const clamped = Math.max(0, Math.min(filtered.length - 1, nextIdx));
        if (clamped === vocabFocusIdx) return;
        stopAllAudio();
        vocabFocusIdx = clamped;
        updateVocabCardInPlace(stage, filtered);
      };

      stage.querySelectorAll('[data-jump-idx]').forEach(btn => {
        btn.addEventListener('click', () => goToIdx(Number(btn.dataset.jumpIdx)));
      });
      document.getElementById('focusMaskBtn').addEventListener('click', () => {
        focusWordMasked = !focusWordMasked;
        updateVocabCardInPlace(stage, filtered);
      });
      document.getElementById('focusHintBtn').addEventListener('click', () => {
        focusHintShown = !focusHintShown;
        updateVocabCardInPlace(stage, filtered);
      });
      const wordBox = document.getElementById('focusWordBox');
      if (wordBox) {
        const speakCur = () => MSP2_TTS.speak(getCur().word, { lang: currentLang });
        wordBox.addEventListener('click', speakCur);
        wordBox.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            speakCur();
          }
        });
      }
      document.getElementById('focusSpeakBtn').addEventListener('click', () => MSP2_TTS.speak(getCur().word, { lang: currentLang }));
      document.getElementById('focusSpeakAltBtn').addEventListener('click', () => MSP2_TTS.speak(getCur().word, { lang: currentLang === 'zh-HK' ? 'zh-CN' : 'zh-HK' }));

      document.getElementById('focusCountdownBtn').addEventListener('click', async () => {
        const v = getCur();
        stopAllAudio();
        focusWordMasked = true;
        updateVocabCardInPlace(stage, filtered);
        const cdBanner = document.getElementById('focusCountdownBanner');
        cdBanner.hidden = false;
        cdBanner.className = 'feedback-banner warn';
        cdBanner.textContent = `🔊 正在朗讀「第 ${vocabFocusIdx + 1} 詞」…`;
        await MSP2_TTS.speak(v.word, { lang: currentLang });
        const secTotal = vocabDictationCountdown ? 3 : 0;
        for (let s = secTotal; s > 0; s--) {
          cdBanner.textContent = `⏳ 請默寫… 倒數 ${s} 秒`;
          await new Promise(r => setTimeout(r, 1000));
        }
        cdBanner.className = 'feedback-banner ok';
        cdBanner.textContent = '✍️ 默寫時間到！可按「✅ 核對」或「👁 顯示詞語」檢查。';
      });

      document.getElementById('focusInput').addEventListener('input', e => { vocabAnswers[getCur().id] = e.target.value; });
      document.getElementById('focusCheckBtn').addEventListener('click', () => {
        const v = getCur();
        const fb = document.getElementById('focusCheckFb');
        const actual = String(vocabAnswers[v.id] || '').trim();
        const isCorrect = actual === v.word;
        if (isCorrect) {
          MSP2_TRACKER.recordCorrect({ subject, lessonId: lesson, lessonTitle: title, itemKey: v.itemKey, prompt: v.word });
        } else {
          MSP2_TRACKER.recordMistake({ subject, lessonId: lesson, lessonTitle: title, itemKey: v.itemKey, prompt: v.word, lastWrongAttempt: actual, diagnosticReason: actual ? '詞語默寫有誤' : '未作答' });
        }
        updateVocabCardInPlace(stage, filtered);
        fb.hidden = false;
        fb.className = isCorrect ? 'feedback-banner ok' : 'feedback-banner err';
        fb.textContent = isCorrect ? `✔ 正確！「${v.word}」` : `✕ 正確答案：${v.word}${actual ? `（你寫了：${actual}）` : '（未作答）'}`;
      });

      const makeTrackBase = () => {
        const v = getCur();
        return { subject, lessonId: lesson, lessonTitle: title, itemKey: v.itemKey, category: 'word', prompt: v.word, fullContext: v.example || v.word, conceptTag: v.lessonGroup };
      };
      document.getElementById('focusKnowBtn').addEventListener('click', () => {
        MSP2_TRACKER.upsertItem(Object.assign({}, makeTrackBase(), { status: 'mastered' }));
        updateVocabCardInPlace(stage, filtered);
      });
      document.getElementById('focusRevBtn').addEventListener('click', () => {
        MSP2_TRACKER.upsertItem(Object.assign({}, makeTrackBase(), { status: 'unfamiliar' }));
        updateVocabCardInPlace(stage, filtered);
      });
      document.getElementById('focusNoteBtn').addEventListener('click', () => {
        MSP2_TRACKER.openNoteModal(makeTrackBase(), () => updateVocabCardInPlace(stage, filtered));
      });
      document.getElementById('focusPrevBtn').addEventListener('click', () => goToIdx(vocabFocusIdx - 1));
      document.getElementById('focusNextBtn').addEventListener('click', () => goToIdx(vocabFocusIdx + 1));

      const cardEl = document.getElementById('focusWordCard');
      if (cardEl) {
        let touchStartX = 0, touchStartY = 0;
        cardEl.addEventListener('touchstart', (e) => {
          if (e.touches.length === 1) {
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
          }
        }, { passive: true });
        cardEl.addEventListener('touchend', (e) => {
          if (e.changedTouches.length !== 1) return;
          const dx = e.changedTouches[0].clientX - touchStartX;
          const dy = e.changedTouches[0].clientY - touchStartY;
          if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            if (dx < 0) goToIdx(vocabFocusIdx + 1);
            else goToIdx(vocabFocusIdx - 1);
          }
        }, { passive: true });
      }
    }
    function renderVocabListMode(stage, filtered) {
      stage.innerHTML = `
        <div class="card-panel row" style="justify-content:space-between;">
          <div class="row">
            <button type="button" class="btn-sm btn-warn" id="startDictation3sBtn">⏱️ 順序 3秒倒數默寫</button>
            <button type="button" class="btn-sm" id="readAlongVocabBtn">🎤 詞語跟讀模式</button>
            <button type="button" class="btn-sm btn-danger" id="stopVocabSeqBtn">⏹ 停止</button>
          </div>
          <div class="row">
            <button type="button" class="btn-sm btn-success" id="checkVocabBtn">✅ 核對全部輸入</button>
            <button type="button" class="btn-sm" id="toggleAllVocabWordsBtn">👁 遮蓋/顯示詞語</button>
          </div>
        </div>
        <div id="vocabModeBanner" class="feedback-banner" hidden></div>
        <div id="vocabGrid" class="vocab-grid"></div>
      `;

      let wordsHidden = false;
      document.getElementById('toggleAllVocabWordsBtn').addEventListener('click', () => {
        wordsHidden = !wordsHidden;
        stage.querySelectorAll('.vocab-word-big').forEach(el => { el.style.filter = wordsHidden ? 'blur(9px)' : 'none'; });
      });

      const modeBanner = document.getElementById('vocabModeBanner');
      async function runVocabSeq(isDictation) {
        stopAllAudio();
        if (isDictation) { wordsHidden = true; stage.querySelectorAll('.vocab-word-big').forEach(el => { el.style.filter = 'blur(9px)'; }); }
        modeBanner.hidden = false;
        modeBanner.className = isDictation ? 'feedback-banner warn' : 'feedback-banner ok';
        activeVocabSequence = await MSP2_TTS.speakSequence(
          filtered.map(v => ({ text: v.word, lang: currentLang, id: v.id })),
          {
            lang: currentLang, pauseSeconds: isDictation ? (vocabDictationCountdown ? 3 : 1) : 2,
            onItemStart: (idx, it) => {
              stage.querySelectorAll('[data-vocab-id]').forEach(el => el.classList.remove('speaking'));
              const card = stage.querySelector(`[data-vocab-id="${it.id}"]`);
              if (card) { card.classList.add('speaking'); card.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
              modeBanner.textContent = isDictation ? `✍️ 正在默寫第 ${idx + 1} / ${filtered.length} 個詞語` : `🎤 跟讀 (${idx + 1}/${filtered.length})：「${it.text}」`;
            },
            onCountdown: (sec) => { if (sec > 0) modeBanner.textContent = isDictation ? `⏳ 默寫倒數 ${sec} 秒…` : `🎤 輪到你跟讀 (${sec}s)`; },
            onComplete: () => { modeBanner.className = 'feedback-banner ok'; modeBanner.textContent = isDictation ? '🎉 詞語默寫完成！' : '🌟 詞語跟讀完成！'; }
          }
        );
      }
      document.getElementById('startDictation3sBtn').addEventListener('click', () => runVocabSeq(true));
      document.getElementById('readAlongVocabBtn').addEventListener('click', () => runVocabSeq(false));
      document.getElementById('stopVocabSeqBtn').addEventListener('click', () => { stopAllAudio(); modeBanner.hidden = true; });
      mountVocabListCards(stage, filtered, modeBanner);
    }

    function mountVocabListCards(stage, filtered, modeBanner) {
      const grid = document.getElementById('vocabGrid');
      filtered.forEach((v, idx) => {
        const tracked = MSP2_TRACKER.getItem(subject, lesson, v.itemKey);
        const card = document.createElement('article');
        card.className = 'vocab-card';
        card.dataset.vocabId = v.id;
        card.innerHTML = `
          <div class="row" style="justify-content:space-between;"><span class="pill">${idx + 1}. ${esc(v.lessonGroup)}</span><div class="row"><button type="button" class="btn-sm" data-speak-hk>🔊 粵</button><button type="button" class="btn-sm" data-speak-cn>🗣️ 普</button></div></div>
          <div class="vocab-word-big">${esc(v.word)}</div>
          <div style="font-size:0.88rem; color:var(--muted);">💡 ${esc(v.hint)}</div>
          <input type="text" data-vocab-input placeholder="輸入詞語核對默寫…" value="${esc(vocabAnswers[v.id] || '')}">
          <div data-vocab-fb class="feedback-banner" hidden></div>
          <div class="mastery-actions"><button type="button" class="btn-sm btn-know ${tracked?.status === 'mastered' ? 'active' : ''}" data-know>👍 識得</button><button type="button" class="btn-sm btn-review ${tracked?.status === 'unfamiliar' ? 'active' : ''}" data-review>🚩 不懂</button><button type="button" class="btn-sm" data-note>📝 備註</button></div>
        `;
        card.querySelector('[data-speak-hk]').addEventListener('click', () => MSP2_TTS.speak(v.word, { lang: 'zh-HK' }));
        card.querySelector('[data-speak-cn]').addEventListener('click', () => MSP2_TTS.speak(v.word, { lang: 'zh-CN' }));
        card.querySelector('[data-vocab-input]').addEventListener('input', e => { vocabAnswers[v.id] = e.target.value; });
        const knowBtn = card.querySelector('[data-know]');
        const revBtn = card.querySelector('[data-review]');
        const trackBase = { subject, lessonId: lesson, lessonTitle: title, itemKey: v.itemKey, category: 'word', prompt: v.word, fullContext: v.example || v.word, conceptTag: v.lessonGroup };
        const syncBtns = st => { knowBtn.classList.toggle('active', st === 'mastered'); revBtn.classList.toggle('active', st === 'unfamiliar'); };
        knowBtn.addEventListener('click', () => syncBtns(MSP2_TRACKER.upsertItem(Object.assign({}, trackBase, { status: 'mastered' }))?.status));
        revBtn.addEventListener('click', () => syncBtns(MSP2_TRACKER.upsertItem(Object.assign({}, trackBase, { status: 'unfamiliar' }))?.status));
        card.querySelector('[data-note]').addEventListener('click', () => MSP2_TRACKER.openNoteModal(trackBase, u => syncBtns(u?.status)));
        grid.appendChild(card);
      });

      document.getElementById('checkVocabBtn').addEventListener('click', () => {
        let correct = 0;
        filtered.forEach(v => {
          const card = stage.querySelector(`[data-vocab-id="${v.id}"]`);
          const fb = card.querySelector('[data-vocab-fb]');
          const actual = String(vocabAnswers[v.id] || '').trim();
          fb.hidden = false;
          if (actual === v.word) { correct += 1; fb.className = 'feedback-banner ok'; fb.textContent = `✔ 正確！「${v.word}」`; MSP2_TRACKER.recordCorrect({ subject, lessonId: lesson, lessonTitle: title, itemKey: v.itemKey, prompt: v.word }); }
          else { fb.className = 'feedback-banner err'; fb.textContent = `✕ 正確答案：${v.word}${actual ? `（你寫了：${actual}）` : '（未作答）'}`; MSP2_TRACKER.recordMistake({ subject, lessonId: lesson, lessonTitle: title, itemKey: v.itemKey, prompt: v.word, lastWrongAttempt: actual, diagnosticReason: actual ? '詞語默寫有誤' : '未作答' }); }
        });
        modeBanner.hidden = false; modeBanner.className = `feedback-banner ${correct === filtered.length ? 'ok' : 'warn'}`;
        modeBanner.textContent = `🎯 詞語默寫成績：${correct} / ${filtered.length}（錯題已自動加入重溫清單！）`;
      });
    }
    function renderParagraphsTab(container) {
      const para = paragraphs[activeParaIdx] || paragraphs[0];
      if (!para) { container.innerHTML = `<div class="card-panel">暫無課文段落</div>${renderStepFooter('paragraphs')}`; return; }
      const chunks = para.chunks || [];
      if (activeChunkIdx >= chunks.length) activeChunkIdx = 0;
      const curChunk = chunks[activeChunkIdx];

      container.innerHTML = `
        <div class="card-panel stack">
          <div class="row" style="justify-content:space-between; align-items:center; gap:8px;">
            <div class="msp2-subtabs" style="flex:1 1 100%; min-width:0; width:100%;">
              ${paragraphs.map((p, i) => `<button type="button" class="msp2-subtab-btn ${i === activeParaIdx ? 'active' : ''}" data-pidx="${i}">第 ${i + 1} 段 (${p.chunks.length}小節)</button>`).join('')}
            </div>
            <div class="row" style="width:100%; justify-content:space-between; gap:8px;">
              <label class="tts-toggle-label">
                <input type="checkbox" id="paraPunctToggle" ${MSP2_TTS.getReadPunctuation() ? 'checked' : ''}>
                <span>朗讀標點</span>
              </label>
              <button type="button" class="btn-sm" id="toggleChunkMaskBtn">${chunkMasked ? '👁️ 顯示課文' : '🙈 隱藏課文'}</button>
            </div>
          </div>

          <div class="chunk-stage">
            <div class="row" style="justify-content:space-between; gap:8px;">
              <strong>${esc(para.title)}</strong>
              <span class="pill info" style="flex-shrink:0;">小節 ${activeChunkIdx + 1} / ${chunks.length}</span>
            </div>
            <div class="chunk-flow" id="chunkFlow">
              ${chunks.map((c, idx) => `<button type="button" class="chunk-token ${idx === activeChunkIdx ? 'active' : ''} ${idx < activeChunkIdx ? 'done' : ''} ${chunkMasked ? 'masked' : ''}" data-cidx="${idx}">${esc(c.text)}</button>`).join('')}
            </div>
            <div id="shadowBanner" class="shadow-banner" hidden>
              <span id="shadowText">🎤 輪到你跟讀 (Your turn to read aloud)</span>
              <span id="shadowCountdown" class="pill warn" style="flex-shrink:0; white-space:nowrap;">3s</span>
            </div>
            <div class="para-action-grid">
              <button type="button" class="btn-primary para-action-btn" id="playReadAlongParaBtn">📖 跟讀模式 (逐小節)</button>
              <button type="button" class="btn-warn para-action-btn" id="playDictateParaBtn">✍️ 分小節默書 (3秒)</button>
              <button type="button" class="btn-soft para-action-btn" id="playWholeParaBtn">🔁 朗讀整段</button>
              <button type="button" class="btn-danger para-action-btn" id="stopParaBtn">⏹ 停止</button>
            </div>
            <div class="para-nav-wrap">
              <div class="para-chunk-nav">
                <button type="button" class="btn-sm btn-nav" id="prevChunkBtn"><span class="nav-icon">←</span> 上一小節</button>
                <button type="button" class="btn-sm btn-primary" id="replayChunkBtn">🔊 重聽本小節</button>
                <button type="button" class="btn-sm btn-nav" id="nextChunkBtn">下一小節 <span class="nav-icon">→</span></button>
              </div>
              <div class="para-mastery-nav">
                <button type="button" class="btn-sm btn-know" id="markChunkKnowBtn">👍 本節識默</button>
                <button type="button" class="btn-sm btn-review" id="markChunkRevBtn">🚩 本節需重溫</button>
              </div>
            </div>
          </div>

          <div class="stack" style="gap:8px;">
            <div style="font-weight:800; font-size:0.94rem;">🏷️ 本段重點難字／詞語（點選可標記為「⚠️ 需重溫」並同步雲端）：</div>
            <div class="chip-group" id="paraChipsWrap"></div>
          </div>
        </div>
        ${renderStepFooter('paragraphs')}
      `;
      bindParagraphEvents(container, para, chunks, curChunk);
    }

    function bindParagraphEvents(container, para, chunks, curChunk) {
      const chipsWrap = document.getElementById('paraChipsWrap');
      (para.chips || []).forEach(ch => {
        MSP2_TRACKER.renderChip(chipsWrap, {
          subject, lessonId: lesson, lessonTitle: title,
          itemKey: `para:${para.id}:chip:${ch}`, label: ch, prompt: ch,
          fullContext: para.fullText, category: 'word', conceptTag: para.title
        });
      });

      document.getElementById('paraPunctToggle').addEventListener('change', e => { MSP2_TTS.setReadPunctuation(e.target.checked); });
      container.querySelectorAll('[data-pidx]').forEach(btn => {
        btn.addEventListener('click', () => { stopAllAudio(); activeParaIdx = Number(btn.dataset.pidx); activeChunkIdx = 0; renderParagraphsTab(container); });
      });
      document.getElementById('toggleChunkMaskBtn').addEventListener('click', () => {
        const savedY = window.scrollY;
        chunkMasked = !chunkMasked;
        renderParagraphsTab(container);
        window.scrollTo(0, savedY);
      });
      container.querySelectorAll('[data-cidx]').forEach(btn => {
        btn.addEventListener('click', () => {
          const savedY = window.scrollY;
          stopAllAudio();
          activeChunkIdx = Number(btn.dataset.cidx);
          renderParagraphsTab(container);
          window.scrollTo(0, savedY);
          MSP2_TTS.speak(chunks[activeChunkIdx].text, { lang: currentLang });
        });
      });
      document.getElementById('prevChunkBtn').addEventListener('click', () => {
        const savedY = window.scrollY;
        stopAllAudio();
        activeChunkIdx = Math.max(0, activeChunkIdx - 1);
        renderParagraphsTab(container);
        window.scrollTo(0, savedY);
        MSP2_TTS.speak(chunks[activeChunkIdx].text, { lang: currentLang });
      });
      document.getElementById('nextChunkBtn').addEventListener('click', () => {
        const savedY = window.scrollY;
        stopAllAudio();
        activeChunkIdx = Math.min(chunks.length - 1, activeChunkIdx + 1);
        renderParagraphsTab(container);
        window.scrollTo(0, savedY);
        MSP2_TTS.speak(chunks[activeChunkIdx].text, { lang: currentLang });
      });
      document.getElementById('replayChunkBtn').addEventListener('click', () => { stopAllAudio(); MSP2_TTS.speak(curChunk.text, { lang: currentLang }); });
      document.getElementById('playWholeParaBtn').addEventListener('click', () => { stopAllAudio(); MSP2_TTS.speak(para.fullText, { lang: currentLang }); });
      document.getElementById('stopParaBtn').addEventListener('click', () => { stopAllAudio(); const sb = document.getElementById('shadowBanner'); if (sb) sb.hidden = true; });

      const chunkTrackBase = { subject, lessonId: lesson, lessonTitle: title, itemKey: `chunk:${curChunk.id}`, category: 'sentence', prompt: curChunk.text, fullContext: para.fullText, conceptTag: para.title };
      document.getElementById('markChunkKnowBtn').addEventListener('click', () => {
        const savedY = window.scrollY;
        MSP2_TRACKER.upsertItem(Object.assign({}, chunkTrackBase, { status: 'mastered' }));
        renderShell();
        window.scrollTo(0, savedY);
      });
      document.getElementById('markChunkRevBtn').addEventListener('click', () => {
        const savedY = window.scrollY;
        MSP2_TRACKER.upsertItem(Object.assign({}, chunkTrackBase, { status: 'unfamiliar' }));
        renderShell();
        window.scrollTo(0, savedY);
      });

      async function runChunkSequence(isShadowing) {
        stopAllAudio();
        const token = { cancelled: false };
        chunkFlowToken = token;
        const banner = document.getElementById('shadowBanner');
        const txtEl = document.getElementById('shadowText');
        const cdEl = document.getElementById('shadowCountdown');
        banner.hidden = false;
        for (let i = activeChunkIdx; i < chunks.length; i++) {
          if (token.cancelled) break;
          activeChunkIdx = i;
          container.querySelectorAll('[data-cidx]').forEach((el, idx) => { el.classList.toggle('active', idx === i); el.classList.toggle('done', idx < i); });
          txtEl.textContent = isShadowing ? `🔊 先聽老師讀：「${chunks[i].text}」` : `✍️ 默書第 ${i + 1} 小節，請留心聽…`;
          cdEl.textContent = '朗讀中';
          await MSP2_TTS.speak(chunks[i].text, { lang: currentLang });
          if (token.cancelled) break;
          const waitSec = isShadowing ? 3 : 4;
          for (let s = waitSec; s > 0; s--) {
            if (token.cancelled) break;
            txtEl.textContent = isShadowing ? '🎤 輪到你跟讀！(Your turn to read aloud)' : '✍️ 請默寫剛才聽到的字句…';
            cdEl.textContent = `${s}s`;
            await new Promise(r => setTimeout(r, 1000));
          }
        }
        if (!token.cancelled) { txtEl.textContent = isShadowing ? '🌟 本段跟讀完成！Lewis 真棒！' : '🎉 本段分小節默書完成！'; cdEl.textContent = '完成'; }
      }
      document.getElementById('playReadAlongParaBtn').addEventListener('click', () => runChunkSequence(true));
      document.getElementById('playDictateParaBtn').addEventListener('click', () => { chunkMasked = true; renderParagraphsTab(container); runChunkSequence(false); });
    }
    function renderRadicalTab(container) {
      const rp = radicalData || {};
      const know = rp.knowledge || {};
      const c1 = rp.challenge1 || { cards: [] };
      const c2 = rp.challenge2 || { items: [] };
      const c3 = rp.challenge3 || { questions: [], wordBank: [] };

      const subTabs = [
        { id: 'know', label: '💡 部件小知識' },
        { id: 'c1', label: '🎯 練習一：圈出「貝」字' },
        { id: 'c2', label: '🔍 練習二：真假「貝」部' },
        { id: 'c3', label: '✍️ 練習三：選詞填充' }
      ];

      container.innerHTML = `
        <div class="card-panel stack">
          <div class="msp2-subtabs">
            ${subTabs.map(st => `<button type="button" class="msp2-subtab-btn ${activeRadicalSub === st.id ? 'active' : ''}" data-rsub="${st.id}">${st.label}</button>`).join('')}
          </div>
          <div id="radicalSubBody" class="stack"></div>
        </div>
        ${renderStepFooter('radical')}
      `;

      container.querySelectorAll('[data-rsub]').forEach(btn => {
        btn.addEventListener('click', () => { stopAllAudio(); activeRadicalSub = btn.dataset.rsub; renderRadicalTab(container); });
      });

      const subBody = document.getElementById('radicalSubBody');
      if (activeRadicalSub === 'know') {
        subBody.innerHTML = `
          <div class="row" style="justify-content:space-between;">
            <h2>${esc(rp.title || '🐚 賞一賞：部件「貝」互動挑戰')}</h2>
            <button type="button" class="btn-sm btn-primary" id="speakBeiIntroBtn">🔊 語音導讀小知識</button>
          </div>
          <p style="font-size:1.02rem; background:#fffbeb; padding:12px 14px; border-radius:12px; border-left:4px solid #f59e0b;">${esc(know.summary || '')}</p>
          <div class="vocab-grid">
            ${(know.lessonCharacters || []).map(ch => `
              <div class="card-panel" style="padding:12px 14px; background:#f8fafc;">
                <div class="row" style="justify-content:space-between;">
                  <span style="font-size:1.6rem; font-weight:900; color:var(--primary);">${esc(ch.char)}</span>
                  <span class="pill">${esc(ch.word)}</span>
                </div>
                <div style="font-size:0.88rem; margin-top:4px;"><strong>結構：</strong>${esc(ch.breakdown)}</div>
                <div style="font-size:0.86rem; color:var(--muted);">${esc(ch.meaning)}</div>
              </div>
            `).join('')}
          </div>
        `;
        document.getElementById('speakBeiIntroBtn').addEventListener('click', () => MSP2_TTS.speak(know.audioText || know.summary, { lang: currentLang }));
      } else if (activeRadicalSub === 'c1') {
        subBody.innerHTML = `<h3>🎯 ${esc(c1.title || '互動練習一')}</h3><p style="color:var(--muted); font-size:0.92rem;">${esc(c1.instruction || '')}</p><div class="vocab-grid" id="c1Grid"></div><div class="row"><button type="button" class="btn-success" id="checkC1Btn">✅ 核對練習一</button><span id="c1Score" class="pill" hidden></span></div>`;
        mountRadicalC1(c1);
      } else if (activeRadicalSub === 'c2') {
        subBody.innerHTML = `<h3>🔍 ${esc(c2.title || '互動練習二')}</h3><p style="color:var(--muted); font-size:0.92rem;">${esc(c2.instruction || '')}</p><div class="vocab-grid" id="c2Grid"></div>`;
        mountRadicalC2(c2);
      } else {
        subBody.innerHTML = `<h3>✍️ ${esc(c3.title || '互動練習三')}</h3><p style="color:var(--muted); font-size:0.92rem;">${esc(c3.instruction || '')}</p><div class="row"><strong>詞語庫：</strong>${(c3.wordBank || []).map(w => `<span class="pill info">${esc(w)}</span>`).join('')}</div><div class="stack" id="c3List"></div><div class="row"><button type="button" class="btn-success" id="checkC3Btn">✅ 核對練習三</button><span id="c3Score" class="pill" hidden></span></div>`;
        mountRadicalC3(c3);
      }
    }

    function mountRadicalC1(c1) {
      const c1Grid = document.getElementById('c1Grid');
      (c1.cards || []).forEach(card => {
        if (!c1Selections[card.id]) c1Selections[card.id] = { chars: new Set(), none: false };
        const sel = c1Selections[card.id];
        const el = document.createElement('div');
        el.className = 'card-panel stack';
        el.style.padding = '14px';
        el.dataset.c1Card = card.id;
        el.innerHTML = `<div class="row">${Array.from(card.word).map((ch, idx) => `<button type="button" class="bei-char-btn ${sel.chars.has(ch) ? 'circled' : ''}" data-c1-char="${esc(ch)}" data-idx="${idx}">${esc(ch)}</button>`).join('')}</div><div class="row" style="justify-content:space-between;"><button type="button" class="btn-sm ${sel.none ? 'btn-primary' : ''}" data-c1-none>🚫 沒有貝部字</button><span data-c1-fb style="font-size:0.86rem; font-weight:700;"></span></div>`;
        const noneBtn = el.querySelector('[data-c1-none]');
        el.querySelectorAll('[data-c1-char]').forEach(b => {
          b.addEventListener('click', () => {
            sel.none = false; noneBtn.classList.remove('btn-primary');
            const ch = b.dataset.c1Char;
            if (sel.chars.has(ch)) { sel.chars.delete(ch); b.classList.remove('circled'); }
            else { sel.chars.add(ch); b.classList.add('circled'); }
          });
        });
        noneBtn.addEventListener('click', () => {
          sel.chars.clear(); el.querySelectorAll('[data-c1-char]').forEach(b => b.classList.remove('circled'));
          sel.none = !sel.none; noneBtn.classList.toggle('btn-primary', sel.none);
        });
        c1Grid.appendChild(el);
      });
      document.getElementById('checkC1Btn').addEventListener('click', () => {
        let ok = 0;
        (c1.cards || []).forEach(card => {
          const sel = c1Selections[card.id]; const expected = new Set(card.targets || []);
          const isOk = expected.size === 0 ? (sel.none && sel.chars.size === 0) : (sel.chars.size === expected.size && Array.from(expected).every(t => sel.chars.has(t)));
          const fb = c1Grid.querySelector(`[data-c1-card="${card.id}"] [data-c1-fb]`);
          if (isOk) { ok += 1; fb.style.color = 'var(--green)'; fb.textContent = '✔ 正確！'; MSP2_TRACKER.recordCorrect({ subject, lessonId: lesson, lessonTitle: title, itemKey: `radical:c1:${card.id}`, prompt: `圈出貝部：${card.word}` }); }
          else { fb.style.color = 'var(--red)'; fb.textContent = expected.size ? `✕ 應圈：${card.targets.join('、')}` : '✕ 沒有貝部字'; MSP2_TRACKER.recordMistake({ subject, lessonId: lesson, lessonTitle: title, itemKey: `radical:c1:${card.id}`, prompt: `圈出貝部：${card.word}`, diagnosticReason: '部件「貝」辨識錯誤' }); }
        });
        const sc = document.getElementById('c1Score'); sc.hidden = false; sc.className = `pill ${ok === c1.cards.length ? 'good' : 'warn'}`; sc.textContent = `得分：${ok} / ${c1.cards.length}`;
      });
    }

    function mountRadicalC2(c2) {
      const c2Grid = document.getElementById('c2Grid');
      (c2.items || []).forEach(it => {
        const el = document.createElement('div');
        el.className = 'card-panel stack'; el.style.padding = '14px';
        el.innerHTML = `<div class="row" style="justify-content:space-between;"><span style="font-size:1.8rem; font-weight:900;">${esc(it.char)}</span><div class="row"><button type="button" class="btn-sm" data-ans="true">🐚 是貝部</button><button type="button" class="btn-sm" data-ans="false">❌ 不是</button></div></div><div data-c2-fb style="font-size:0.86rem;" hidden></div>`;
        const fb = el.querySelector('[data-c2-fb]');
        if (c2State[it.char] !== undefined) {
          fb.hidden = false; const isOk = c2State[it.char] === it.isBei;
          fb.style.color = isOk ? 'var(--green)' : 'var(--red)'; fb.textContent = isOk ? `✔ 答對了！${it.explain}` : `✕ 再想一想！${it.explain}`;
        }
        el.querySelectorAll('[data-ans]').forEach(btn => {
          btn.addEventListener('click', () => {
            const pick = btn.dataset.ans === 'true'; c2State[it.char] = pick; fb.hidden = false;
            if (pick === it.isBei) { fb.style.color = 'var(--green)'; fb.textContent = `✔ 答對了！${it.explain}`; MSP2_TRACKER.recordCorrect({ subject, lessonId: lesson, lessonTitle: title, itemKey: `radical:c2:${it.char}`, prompt: `辨別貝部：${it.char}` }); }
            else { fb.style.color = 'var(--red)'; fb.textContent = `✕ 再想一想！${it.explain}`; MSP2_TRACKER.recordMistake({ subject, lessonId: lesson, lessonTitle: title, itemKey: `radical:c2:${it.char}`, prompt: `辨別貝部：${it.char}`, diagnosticReason: it.explain }); }
          });
        });
        c2Grid.appendChild(el);
      });
    }

    function mountRadicalC3(c3) {
      const c3List = document.getElementById('c3List');
      (c3.questions || []).forEach((q, idx) => {
        const row = document.createElement('div'); row.className = 'card-panel stack'; row.style.padding = '14px';
        const savedVal = c3State[q.id] || '';
        row.innerHTML = `<div style="font-size:1.05rem; line-height:1.85;">${idx + 1}. ${esc(q.before)}<select data-c3-sel="${q.id}" style="width:auto; min-width:110px; max-width:100%; display:inline-block;"><option value="">— 選擇詞語 —</option>${(c3.wordBank || []).map(w => `<option value="${esc(w)}" ${w === savedVal ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select>${esc(q.after)}</div><div style="font-size:0.84rem; color:var(--muted);">💡 提示：${esc(q.hint)}</div><div data-c3-fb hidden class="feedback-banner"></div>`;
        row.querySelector('select').addEventListener('change', e => { c3State[q.id] = e.target.value; });
        c3List.appendChild(row);
      });
      document.getElementById('checkC3Btn').addEventListener('click', () => {
        let ok = 0;
        (c3.questions || []).forEach(q => {
          const sel = c3List.querySelector(`[data-c3-sel="${q.id}"]`); const fb = sel.closest('.card-panel').querySelector('[data-c3-fb]');
          const val = sel.value; c3State[q.id] = val; fb.hidden = false;
          if (val === q.answer) { ok += 1; fb.className = 'feedback-banner ok'; fb.textContent = `✔ 正確！${q.answer}`; MSP2_TRACKER.recordCorrect({ subject, lessonId: lesson, lessonTitle: title, itemKey: `radical:c3:${q.id}`, prompt: q.answer }); }
          else { fb.className = 'feedback-banner err'; fb.textContent = `✕ 正確答案：${q.answer}`; MSP2_TRACKER.recordMistake({ subject, lessonId: lesson, lessonTitle: title, itemKey: `radical:c3:${q.id}`, prompt: q.answer, lastWrongAttempt: val, diagnosticReason: '部件「貝」選詞填充有誤' }); }
        });
        const sc = document.getElementById('c3Score'); sc.hidden = false; sc.className = `pill ${ok === c3.questions.length ? 'good' : 'warn'}`; sc.textContent = `得分：${ok} / ${c3.questions.length}`;
      });
    }
    function renderProgressTab(container) {
      const stats = computeLessonSummary();
      const unfamiliar = stats.items.filter(i => i.status === 'unfamiliar');
      const mastered = stats.items.filter(i => i.status === 'mastered');
      const vocabUnfamiliarCount = vocabList.filter(v => MSP2_TRACKER.getItem(subject, lesson, v.itemKey)?.status === 'unfamiliar').length;
      const syncState = global.MSP2_CLOUD ? global.MSP2_CLOUD.getSyncState() : 'local';
      const syncLabel = syncState === 'synced' ? '🟢 雲端已同步' : syncState === 'offline' ? '🔴 離線模式' : '🟡 本機儲存';

      container.innerHTML = `
        <div class="msp2-stats-grid">
          <div class="msp2-stat-card"><span class="msp2-stat-num">${stats.items.length}</span><span class="msp2-stat-label">本課已記錄項目</span></div>
          <div class="msp2-stat-card"><span class="msp2-stat-num" style="color:var(--green);">${mastered.length}</span><span class="msp2-stat-label">✅ 已掌握</span></div>
          <div class="msp2-stat-card"><span class="msp2-stat-num" style="color:var(--red);">${unfamiliar.length}</span><span class="msp2-stat-label">🚩 不懂 / 需重溫</span></div>
          <div class="msp2-stat-card"><span class="msp2-stat-num" style="font-size:1.15rem;">${syncLabel}</span><span class="msp2-stat-label">李以諄 (lewis-lee-p2)</span></div>
        </div>
        <div class="card-panel stack">
          <div class="row" style="justify-content:space-between;">
            <h3>🚩 李以諄 (Lewis) 本課需重溫清單</h3>
            <div class="row">
              ${vocabUnfamiliarCount > 0 ? `<button type="button" class="btn-sm btn-review active" id="quickReviewUnfamiliarBtn">🚩 一鍵重溫不懂詞語 (${vocabUnfamiliarCount})</button>` : ''}
              <a class="btn btn-primary btn-sm" href="review-hub.html">🔍 前往跨科重溫中心</a>
            </div>
          </div>
          ${unfamiliar.length ? unfamiliar.map(it => `<div class="feedback-banner warn"><div><strong>${esc(it.prompt)}</strong> <span style="font-size:0.85rem; opacity:0.85;">(${esc(it.conceptTag || it.category)})</span>${it.teacherNote ? `<div style="font-size:0.84rem;">📝 ${esc(it.teacherNote)}</div>` : ''}</div><div class="row"><button type="button" class="btn-sm" data-p-speak="${esc(it.prompt)}">🔊 讀</button><button type="button" class="btn-sm btn-know" data-p-master="${esc(it.id)}">👍 已掌握</button></div></div>`).join('') : '<div class="feedback-banner ok">🎉 太好了！目前本課沒有標記為「需重溫」的項目！</div>'}
        </div>
        ${renderStepFooter('progress')}
      `;

      const quickRevBtn = document.getElementById('quickReviewUnfamiliarBtn');
      if (quickRevBtn) {
        quickRevBtn.addEventListener('click', () => { vocabFilter = 'unfamiliar'; vocabFocusIdx = 0; switchMainTab('vocab'); });
      }
      container.querySelectorAll('[data-p-speak]').forEach(b => b.addEventListener('click', () => MSP2_TTS.speak(b.dataset.pSpeak, { lang: currentLang })));
      container.querySelectorAll('[data-p-master]').forEach(b => b.addEventListener('click', () => { MSP2_TRACKER.setStatus(b.dataset.pMaster, 'mastered'); renderShell(); }));
    }

    function renderVoiceTab(container) {
      container.innerHTML = `
        <div class="card-panel stack">
          <div class="row" style="justify-content:space-between;">
            <h3>🔊 語音與默書設定</h3>
            <div class="lang-seg" data-voice-lang>
              <button type="button" class="${currentLang === 'zh-HK' ? 'active' : ''}" data-set-lang="zh-HK">🇭🇰 粵語 (zh-HK)</button>
              <button type="button" class="${currentLang === 'zh-CN' ? 'active' : ''}" data-set-lang="zh-CN">🇨🇳 普通話 (zh-CN)</button>
            </div>
          </div>
          <div id="voiceTtsMount"></div>
          <div class="row" style="justify-content:space-between; padding-top:6px;">
            <label class="tts-toggle-label">
              <input type="checkbox" id="voiceCountdownToggle" ${vocabDictationCountdown ? 'checked' : ''}>
              <span>⏱️ 詞語默寫啟用 3 秒倒數停頓</span>
            </label>
            <button type="button" class="btn-primary" id="voiceTestBtn">🔊 試聽語音</button>
          </div>
        </div>
        ${renderStepFooter('voice')}
      `;

      const mountEl = document.getElementById('voiceTtsMount');
      MSP2_TTS.renderControlBar(mountEl, {
        lang: currentLang,
        getItems: () => getFilteredVocab().map(v => ({ text: v.word, lang: currentLang, id: v.id })),
        onRateChange: () => {
          const badge = document.getElementById('quickLangToggleBtn');
          if (badge) badge.textContent = `🔊 ${currentLang === 'zh-HK' ? '粵語' : '普通話'} ${Number(MSP2_TTS.getRate()).toFixed(1)}x`;
        }
      });

      container.querySelectorAll('[data-set-lang]').forEach(btn => {
        btn.addEventListener('click', () => { currentLang = btn.dataset.setLang; stopAllAudio(); renderShell(); });
      });
      document.getElementById('voiceCountdownToggle').addEventListener('change', e => { vocabDictationCountdown = e.target.checked; });
      document.getElementById('voiceTestBtn').addEventListener('click', () => {
        const sample = currentLang === 'zh-HK' ? '李以諄，你好！準備好開始中文默書了嗎？' : '李以谆，你好！准备好开始中文默书了吗？';
        MSP2_TTS.speak(sample, { lang: currentLang });
      });
    }

    // Keyboard shortcuts for macOS & iPad external keyboards
    const onKeyDown = (e) => {
      if (!document.body.contains(shell)) {
        document.removeEventListener('keydown', onKeyDown);
        return;
      }
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('.msp2-modal-backdrop')) return;

      if (activeTab === 'paragraphs') {
        if (e.key === 'ArrowLeft') {
          const prev = document.getElementById('prevChunkBtn');
          if (prev && !prev.disabled) { e.preventDefault(); prev.click(); }
        } else if (e.key === 'ArrowRight') {
          const next = document.getElementById('nextChunkBtn');
          if (next && !next.disabled) { e.preventDefault(); next.click(); }
        } else if (e.key === ' ' || e.code === 'Space') {
          const replay = document.getElementById('replayChunkBtn');
          if (replay) { e.preventDefault(); replay.click(); }
        } else if (e.key === 'm' || e.key === 'M') {
          const maskBtn = document.getElementById('toggleChunkMaskBtn');
          if (maskBtn) { e.preventDefault(); maskBtn.click(); }
        }
        return;
      }

      if (activeTab !== 'vocab' || vocabMode !== 'focus') return;

      if (e.key === 'ArrowLeft') {
        const prevBtn = document.getElementById('focusPrevBtn');
        if (prevBtn && !prevBtn.disabled) { e.preventDefault(); prevBtn.click(); }
      } else if (e.key === 'ArrowRight') {
        const nextBtn = document.getElementById('focusNextBtn');
        if (nextBtn && !nextBtn.disabled) { e.preventDefault(); nextBtn.click(); }
      } else if (e.key === ' ' || e.code === 'Space') {
        const speakBtn = document.getElementById('focusSpeakBtn');
        if (speakBtn) { e.preventDefault(); speakBtn.click(); }
      } else if (e.key === 'h' || e.key === 'H') {
        const hintBtn = document.getElementById('focusHintBtn');
        if (hintBtn) { e.preventDefault(); hintBtn.click(); }
      } else if (e.key === 'm' || e.key === 'M') {
        const maskBtn = document.getElementById('focusMaskBtn');
        if (maskBtn) { e.preventDefault(); maskBtn.click(); }
      }
    };
    document.addEventListener('keydown', onKeyDown);

    global.MSP2_THEME?.setVoiceContext({
      getLang: () => currentLang,
      setLang: (lang) => { currentLang = lang; stopAllAudio(); renderShell(); },
      onRateChange: renderCompactTopbar
    });

    renderShell();
  }

  global.MSP2_RICH_DICTATION = { mount };
})(window);