/**
 * MSP2 Reusable Recitation / Memorization Renderer (Bible verses, Chinese poems)
 * - Tabs: Focus (progressive hiding) · Phrase Order Puzzle · Reference Bonus Quiz · Overview
 * - Verse status:   `<subject>:<lesson>:<key>`      (mastered | unfamiliar | practicing)
 * - Reference star: `<subject>:<lesson>:<key>:ref`  (created only when earned; never `unfamiliar`)
 */
(function (global) {
  'use strict';

  const MASK_LEVELS = [
    { id: 'full', label: '① 全句' },
    { id: 'keywords', label: '② 遮關鍵詞' },
    { id: 'first', label: '③ 首字提示' },
    { id: 'hidden', label: '④ 全遮挑戰' }
  ];
  const RATES = [0.6, 0.8, 1.0];
  const SLOW_RATE = 0.5;
  const PUNCT = /[，。！？、；：,.!?;:「」『』（）\s]/;

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
  }

  function shuffle(list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /** Split text into plain and keyword segments (longest keyword wins). */
  function splitKeywords(text, keywords) {
    const keys = (keywords || []).filter(Boolean).slice().sort((a, b) => b.length - a.length);
    const out = [];
    let plain = '';
    for (let i = 0; i < text.length;) {
      const hit = keys.find(k => text.startsWith(k, i));
      if (hit) {
        if (plain) out.push({ text: plain, key: false });
        out.push({ text: hit, key: true });
        plain = '';
        i += hit.length;
      } else {
        plain += text[i];
        i += 1;
      }
    }
    if (plain) out.push({ text: plain, key: false });
    return out;
  }

  /** First character of a chunk, the rest as blank boxes; punctuation stays visible. */
  function firstCharCue(chunk) {
    let seen = false;
    return Array.from(chunk).map(ch => {
      if (PUNCT.test(ch)) return ch;
      if (!seen) { seen = true; return ch; }
      return '＿';
    }).join('');
  }

  function mount(ctx) {
    const { subject, lesson, data, topbar, shell } = ctx;
    const verses = (data.verses || data.items || []).map((v, i) => Object.assign({}, v, {
      num: v.num ?? i + 1,
      key: v.key || `v${i + 1}`,
      chunks: v.chunks && v.chunks.length ? v.chunks : [v.text]
    }));
    if (!verses.length) {
      shell.innerHTML = '<div class="card-panel">此課題暫未有背誦內容。</div>';
      return;
    }

    const title = data.title || lesson;
    const subtitle = data.subtitle || '背誦練習';
    const lessonTitle = data.lessonTitle || (data.subtitle ? `${title} (${data.subtitle})` : title);
    const unit = data.unitLabel || '節';
    const textLabel = data.textLabel || '金句';
    const cardLabel = data.cardLabel || '背誦';
    const refVerses = data.referenceBonusEnabled ? verses.filter(v => v.reference) : [];
    const hasBonus = refVerses.length > 0;
    const TABS = [
      { id: 'focus', label: `📖 逐${unit}背誦` },
      { id: 'puzzle', label: '🧩 詞句拼圖' },
      hasBonus ? { id: 'quiz', label: '⭐ 出處 Bonus 挑戰' } : null,
      { id: 'list', label: '📋 全部總覽' }
    ].filter(Boolean);

    const langKey = `msp2_recite_lang_${subject}_${lesson}`;
    let currentLang = data.defaultLang || 'zh-HK';
    try { currentLang = localStorage.getItem(langKey) || currentLang; } catch (_) {}

    let activeTab = 'focus';
    let idx = 0;
    let maskLevel = 'full';
    let hintShown = false;
    let refHidden = false;
    let listTextHidden = false;
    let revealed = new Set();
    let playToken = { cancelled: true };
    let puzzle = null;
    let quizOptions = [];
    let quizWrong = new Set();
    let quizSolved = false;


    const cur = () => verses[idx];
    const getItem = v => MSP2_TRACKER.getItem(subject, lesson, v.key);
    const statusOf = v => getItem(v)?.status || '';
    const hasStar = v => MSP2_TRACKER.getItem(subject, lesson, `${v.key}:ref`)?.status === 'mastered';
    const masteredCount = () => verses.filter(v => statusOf(v) === 'mastered').length;
    const starCount = () => refVerses.filter(hasStar).length;
    const $ = sel => shell.querySelector(sel);

    /* ---------- Tracking ---------- */
    function trackBase(v) {
      return {
        subject, lessonId: lesson, lessonTitle, itemKey: v.key, category: 'sentence',
        prompt: v.text, fullContext: v.reference || v.text
      };
    }

    function saveSummary() {
      MSP2_TRACKER.saveLessonProgress(subject, lesson, {
        masteredCount: masteredCount(),
        total: verses.length,
        bonusCount: starCount(),
        bonusRefs: refVerses.filter(hasStar).map(v => v.key)
      });
    }

    function setVerseStatus(v, status) {
      MSP2_TRACKER.upsertItem(Object.assign(trackBase(v), { status }));
      saveSummary();
      refreshStatus();
    }

    function setStar(v, earned) {
      MSP2_TRACKER.upsertItem({
        subject, lessonId: lesson, lessonTitle, itemKey: `${v.key}:ref`, category: 'concept',
        prompt: v.reference, fullContext: v.text, conceptTag: '⭐ 出處 Bonus',
        status: earned ? 'mastered' : 'practicing'
      });
      saveSummary();
      refreshStatus();
    }

    /* ---------- Audio ---------- */
    function stopAudio() {
      playToken.cancelled = true;
      MSP2_TTS.stop();
      shell.querySelectorAll('.rv-token.speaking').forEach(el => el.classList.remove('speaking'));
      const slow = $('#rvSlowBtn');
      if (slow) slow.textContent = '🐢 慢速分句跟讀';
      const status = $('#rvStatus');
      if (status) status.textContent = '';
    }

    function say(text, rate) {
      stopAudio();
      return MSP2_TTS.speak(text, { lang: currentLang, rate });
    }

    const speakVerse = v => say(v.text);
    const speakWithRef = v => say(`${v.text} ${v.referenceSpeech || v.reference}`);

    async function playSlowChunks() {
      if (!playToken.cancelled) { stopAudio(); return; }
      stopAudio();
      const token = { cancelled: false };
      playToken = token;
      const v = cur();
      $('#rvSlowBtn').textContent = '⏹ 停止跟讀';
      for (let i = 0; i < v.chunks.length; i++) {
        shell.querySelectorAll('.rv-token').forEach(el => el.classList.toggle('speaking', Number(el.dataset.chunk) === i));
        $('#rvStatus').textContent = `🔊 第 ${i + 1} / ${v.chunks.length} 句，請先聽…`;
        await MSP2_TTS.speak(v.chunks[i], { lang: currentLang, rate: SLOW_RATE });
        if (token.cancelled) return;
        $('#rvStatus').textContent = '🎤 輪到你跟讀！';
        await new Promise(r => setTimeout(r, Math.max(1800, v.chunks[i].length * 600)));
        if (token.cancelled) return;
      }
      stopAudio();
      $('#rvStatus').textContent = '🌟 跟讀完成，做得好！';
    }

    /* ---------- Topbar & shared bits ---------- */
    const badgeText = () => `✅ ${masteredCount()}/${verses.length}${hasBonus ? ` · ⭐ ${starCount()}` : ''}`;

    function renderTopbar() {
      const langLabel = currentLang === 'zh-HK' ? '粵語' : '普通話';
      MSP2_ROUTER.renderTopbar(topbar, {
        compact: true,
        title: esc(title),
        subtitle: esc(subtitle),
        extraSlotHtml: `
          <div class="quick-voice-badge">
            <button type="button" class="quick-voice-btn" id="rvLangBtn" title="切換粵語 / 普通話">🔊 ${langLabel}</button>
            <button type="button" class="quick-voice-btn" id="rvRateBtn" title="切換語速">${MSP2_TTS.getRate().toFixed(1)}x</button>
          </div>
          <span class="quick-mastery-badge" id="rvBadge">${badgeText()}</span>
        `
      });
      document.getElementById('rvLangBtn').addEventListener('click', () => {
        stopAudio();
        currentLang = currentLang === 'zh-HK' ? 'zh-CN' : 'zh-HK';
        try { localStorage.setItem(langKey, currentLang); } catch (_) {}
        renderTopbar();
      });
      document.getElementById('rvRateBtn').addEventListener('click', () => {
        MSP2_TTS.setRate(RATES[(RATES.indexOf(MSP2_TTS.getRate()) + 1) % RATES.length]);
        renderTopbar();
      });
    }

    function pillStripHtml() {
      return `<div class="word-pill-bar" data-strip aria-label="選擇${esc(unit)}">
        ${verses.map((v, i) => `<button type="button" class="word-pill-btn" data-jump="${i}"></button>`).join('')}
      </div>`;
    }

    function updatePills(container) {
      const bar = container.querySelector('[data-strip]');
      if (!bar) return;
      bar.querySelectorAll('[data-jump]').forEach(btn => {
        const i = Number(btn.dataset.jump);
        const v = verses[i];
        const st = statusOf(v);
        btn.className = `word-pill-btn ${st} ${i === idx ? 'active' : ''}`;
        btn.innerHTML = `${esc(v.num)}${st === 'mastered' ? ' ✅' : ''}${hasBonus && hasStar(v) ? ' ⭐' : ''}${st === 'unfamiliar' ? ' <span class="rv-dot" title="未熟"></span>' : ''}`;
        btn.setAttribute('aria-label', `第 ${v.num} ${unit}`);
      });
      const active = bar.querySelector('.active');
      if (active) {
        const left = Math.max(0, active.offsetLeft - bar.clientWidth / 2 + active.offsetWidth / 2);
        try { bar.scrollTo({ left, behavior: 'smooth' }); } catch (_) { bar.scrollLeft = left; }
      }
    }

    function bindPills(container) {
      container.querySelectorAll('[data-jump]').forEach(btn => {
        btn.addEventListener('click', () => goTo(Number(btn.dataset.jump)));
      });
    }

    /* ---------- Navigation ---------- */
    function goTo(next) {
      const clamped = Math.max(0, Math.min(verses.length - 1, next));
      if (clamped === idx) return;
      stopAudio();
      idx = clamped;
      revealed = new Set();
      puzzle = null;
      quizWrong = new Set();
      quizSolved = false;
      if (activeTab === 'focus') updateFocus();
      else if (activeTab === 'puzzle') updatePuzzle();
      else if (activeTab === 'quiz') updateQuiz();
    }

    function switchTab(tab) {
      stopAudio();
      activeTab = tab;
      shell.querySelectorAll('[data-tab]').forEach(b => {
        const on = b.dataset.tab === tab;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        if (on) b.parentElement.scrollTo({ left: Math.max(0, b.offsetLeft - b.parentElement.offsetLeft - 10) });
      });
      shell.querySelectorAll('[data-panel]').forEach(p => {
        p.hidden = p.dataset.panel !== tab;
        if (p.hidden) p.innerHTML = '';
      });
      const panel = $(`[data-panel="${tab}"]`);
      if (tab === 'focus') renderFocus(panel);
      else if (tab === 'puzzle') renderPuzzle(panel);
      else if (tab === 'quiz') renderQuiz(panel);
      else renderList(panel);
    }

    function refreshStatus() {
      const badge = document.getElementById('rvBadge');
      if (badge) badge.textContent = badgeText();
      const panel = $(`[data-panel="${activeTab}"]`);
      if (activeTab === 'focus') { updatePills(panel); updateFocusButtons(); }
      else if (activeTab === 'quiz') { updatePills(panel); updateQuizScore(); }
      else if (activeTab === 'puzzle') updatePills(panel);
      else renderList(panel);
    }

    /* ---------- Tab 1: Focus Mode ---------- */
    function renderFocus(panel) {
      panel.innerHTML = `
        ${pillStripHtml()}
        <article class="focus-word-card" id="rvCard">
          <div class="focus-card-header">
            <span class="pill focus-meta-pill" id="rvMeta"></span>
            <div class="focus-header-actions">
              <button type="button" class="focus-header-pill-btn" id="rvHintBtn"></button>
            </div>
          </div>
          <div class="msp2-subtabs" data-ladder aria-label="逐步遮蓋">
            ${MASK_LEVELS.map(m => `<button type="button" class="msp2-subtab-btn" data-mask="${m.id}">${m.label}</button>`).join('')}
          </div>
          <div class="rv-verse-box" id="rvVerseBox"></div>
          <div class="rv-status" id="rvStatus" aria-live="polite"></div>
          <div class="feedback-banner rv-hint" id="rvHint" hidden></div>
          <div class="rv-grid-2">
            <button type="button" class="btn-primary" id="rvSpeakBtn">🔊 朗讀${esc(textLabel)}</button>
            <button type="button" class="btn-soft" id="rvSlowBtn">🐢 慢速分句跟讀</button>
          </div>
          <div class="rv-grid-2">
            <button type="button" class="btn-nav" id="rvPrevBtn"><span class="nav-icon">←</span> 上一${esc(unit)}</button>
            <button type="button" class="btn-nav" id="rvNextBtn">下一${esc(unit)} <span class="nav-icon">→</span></button>
          </div>
          <div class="rv-mastery">
            <button type="button" class="btn-review" id="rvWeakBtn">😅 未熟 (標記再背)</button>
            <button type="button" class="btn-know" id="rvKnowBtn">✅ 我背熟了！</button>
            <button type="button" class="rv-note" id="rvNoteBtn">📝 備註</button>
          </div>
          <div class="rv-ref" id="rvRef">
            <div class="rv-ref-badge">📍 聖經出處 · 選背 · ⭐ Bonus 加分</div>
            <div class="rv-ref-text" id="rvRefText"></div>
            <div class="rv-ref-tip" id="rvRefTip"></div>
            <div class="rv-grid-2">
              <button type="button" id="rvRefToggle"></button>
              <button type="button" id="rvRefSpeakBtn">🔊 連出處朗讀</button>
            </div>
            <button type="button" class="rv-bonus-btn" id="rvStarBtn"></button>
          </div>
          <div class="kbd-hint-bar">⌨️ ←/→ 切換 · Space 朗讀 · H 提示 · M 遮蓋程度</div>
        </article>
      `;
      bindPills(panel);
      panel.querySelectorAll('[data-mask]').forEach(btn => btn.addEventListener('click', () => setMask(btn.dataset.mask)));
      $('#rvHintBtn').addEventListener('click', toggleHint);
      $('#rvSpeakBtn').addEventListener('click', () => speakVerse(cur()));
      $('#rvSlowBtn').addEventListener('click', playSlowChunks);
      $('#rvPrevBtn').addEventListener('click', () => goTo(idx - 1));
      $('#rvNextBtn').addEventListener('click', () => goTo(idx + 1));
      $('#rvWeakBtn').addEventListener('click', () => setVerseStatus(cur(), 'unfamiliar'));
      $('#rvKnowBtn').addEventListener('click', () => setVerseStatus(cur(), 'mastered'));
      $('#rvNoteBtn').addEventListener('click', () => {
        const v = cur();
        const existed = Boolean(getItem(v));
        MSP2_TRACKER.openNoteModal(trackBase(v), (saved) => {
          // Adding a note must not flag a never-attempted verse as unfamiliar
          if (!existed && saved) MSP2_TRACKER.setStatus(saved.id, 'practicing');
          refreshStatus();
        });
      });
      $('#rvRefToggle').addEventListener('click', () => { refHidden = !refHidden; updateRef(); updateHint(); });
      $('#rvRefSpeakBtn').addEventListener('click', () => speakWithRef(cur()));
      $('#rvStarBtn').addEventListener('click', () => setStar(cur(), !hasStar(cur())));

      const box = $('#rvVerseBox');
      const tapBox = (e) => {
        if (e.target.closest('button') || !box.classList.contains('speakable')) return;
        speakVerse(cur());
      };
      box.addEventListener('click', tapBox);
      box.addEventListener('keydown', (e) => {
        if (e.target !== box || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        e.stopPropagation();
        tapBox(e);
      });

      bindSwipe($('#rvCard'));
      updateFocus();
    }

    function bindSwipe(card) {
      let x = null;
      let y = 0;
      card.addEventListener('touchstart', (e) => {
        x = null;
        if (e.touches.length !== 1 || e.target.closest('[data-ladder]')) return;
        x = e.touches[0].clientX;
        y = e.touches[0].clientY;
      }, { passive: true });
      card.addEventListener('touchend', (e) => {
        if (x === null || e.changedTouches.length !== 1) return;
        const dx = e.changedTouches[0].clientX - x;
        const dy = e.changedTouches[0].clientY - y;
        if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.4) goTo(idx + (dx < 0 ? 1 : -1));
      }, { passive: true });
    }

    function setMask(level) {
      stopAudio();
      maskLevel = level;
      revealed = new Set();
      updateVerseBox();
    }

    function toggleHint() {
      hintShown = !hintShown;
      updateHint();
    }

    function updateFocus() {
      const v = cur();
      updatePills($('[data-panel="focus"]'));
      $('#rvMeta').textContent = `第 ${v.num} ${unit} · ${cardLabel}`;
      $('#rvPrevBtn').disabled = idx === 0;
      $('#rvNextBtn').disabled = idx === verses.length - 1;
      updateVerseBox();
      updateHint();
      updateRef();
      updateFocusButtons();
    }

    function updateVerseBox() {
      const v = cur();
      const box = $('#rvVerseBox');
      shell.querySelectorAll('[data-mask]').forEach(b => b.classList.toggle('active', b.dataset.mask === maskLevel));
      const ladder = $('[data-ladder]');
      const activeBtn = ladder.querySelector('.active');
      if (activeBtn) ladder.scrollTo({ left: Math.max(0, activeBtn.offsetLeft - ladder.offsetLeft - ladder.clientWidth / 2 + activeBtn.offsetWidth / 2) });

      let html = '';
      let cue = '';
      if (maskLevel === 'full') {
        html = `<div class="rv-flow">${v.chunks.map((c, i) => `<button type="button" class="rv-token" data-chunk="${i}">${esc(c)}</button>`).join('')}</div>`;
        cue = '🔊 點一句慢慢跟讀 · 點空白位置讀全句';
      } else if (maskLevel === 'keywords') {
        html = `<div class="rv-flow">${splitKeywords(v.text, v.keywords).map((s, i) => {
          if (!s.key) return `<span class="rv-plain">${esc(s.text)}</span>`;
          const open = revealed.has(i);
          return `<button type="button" class="rv-blank ${open ? 'open' : ''}" data-reveal="${i}" aria-label="${open ? esc(s.text) : '已遮蓋，按一下偷看'}">${open ? esc(s.text) : '＿'.repeat(Math.max(2, s.text.length))}</button>`;
        }).join('')}</div>`;
        cue = '👆 點空格偷看答案';
      } else if (maskLevel === 'first') {
        html = `<div class="rv-flow">${v.chunks.map((c, i) => `<button type="button" class="rv-blank rv-token ${revealed.has(i) ? 'open' : ''}" data-reveal="${i}" data-chunk="${i}">${esc(revealed.has(i) ? c : firstCharCue(c))}</button>`).join('')}</div>`;
        cue = '👆 看首字背出來，點一下核對';
      } else if (revealed.has('all')) {
        html = `<div class="rv-flow">${esc(v.text)}</div><button type="button" data-reveal="all">🙈 再遮起來</button>`;
      } else {
        html = '<button type="button" class="rv-big-reveal" data-reveal="all">🙈 先背一次<br>👆 按一下核對答案</button>';
      }

      // The box reads the whole verse only while the verse is visible
      const speakable = maskLevel === 'full' || (maskLevel === 'hidden' && revealed.has('all'));
      box.classList.toggle('speakable', speakable);
      if (speakable) {
        box.setAttribute('role', 'button');
        box.setAttribute('tabindex', '0');
      } else {
        box.removeAttribute('role');
        box.removeAttribute('tabindex');
      }
      box.innerHTML = html + (cue ? `<div class="rv-cue">${cue}</div>` : '');

      box.querySelectorAll('.rv-token[data-chunk]:not([data-reveal])').forEach(btn => {
        btn.addEventListener('click', () => {
          say(v.chunks[Number(btn.dataset.chunk)], SLOW_RATE);
          btn.classList.add('speaking');
        });
      });
      box.querySelectorAll('[data-reveal]').forEach(btn => {
        btn.addEventListener('click', () => {
          const raw = btn.dataset.reveal;
          const id = raw === 'all' ? raw : Number(raw);
          if (revealed.has(id)) revealed.delete(id);
          else revealed.add(id);
          updateVerseBox();
        });
      });
    }

    function updateHint() {
      const v = cur();
      const box = $('#rvHint');
      // refTip names the reference, so withhold it while the reference challenge is on
      box.textContent = [v.tip, refHidden ? '' : v.refTip].filter(Boolean).map(t => `💡 ${t}`).join('\n') || '💡 暫時沒有提示';
      box.hidden = !hintShown;
      $('#rvHintBtn').textContent = hintShown ? '🙈 隱藏提示' : '💡 提示';
    }

    function updateRef() {
      const v = cur();
      const panel = $('#rvRef');
      panel.hidden = !(hasBonus && v.reference);
      if (panel.hidden) return;
      $('#rvRefText').textContent = refHidden ? '？？？（試下背出處）' : v.reference;
      const tip = $('#rvRefTip');
      tip.textContent = v.refTip || '';
      tip.hidden = refHidden || !v.refTip;
      $('#rvRefToggle').textContent = refHidden ? '👁 顯示出處' : '🙈 遮蓋出處挑戰';
    }

    function updateFocusButtons() {
      const v = cur();
      const st = statusOf(v);
      $('#rvKnowBtn').classList.toggle('active', st === 'mastered');
      $('#rvWeakBtn').classList.toggle('active', st === 'unfamiliar');
      const star = $('#rvStarBtn');
      const earned = hasStar(v);
      star.classList.toggle('earned', earned);
      star.setAttribute('aria-pressed', earned ? 'true' : 'false');
      star.textContent = earned ? '⭐ 出處 Bonus 已獲得（再按取消）' : '⭐ 已背出處 (+Bonus)';
    }

    /* ---------- Tab 2: Phrase Order Puzzle ---------- */
    function newPuzzle() {
      const tiles = cur().chunks.map((text, id) => ({ id, text }));
      let pool = shuffle(tiles);
      // Never start already solved
      if (tiles.length > 1 && pool.map(t => t.text).join('') === cur().chunks.join('')) pool = pool.slice(1).concat(pool[0]);
      puzzle = { tiles: pool, placed: [] };
    }

    function renderPuzzle(panel) {
      panel.innerHTML = `
        ${pillStripHtml()}
        <article class="focus-word-card">
          <div class="focus-card-header">
            <span class="pill focus-meta-pill" id="rvPzMeta"></span>
            <div class="focus-header-actions">
              <button type="button" class="focus-header-pill-btn" id="rvRandomBtn">🔀 隨機抽背</button>
            </div>
          </div>
          <div class="rv-cue">按次序點詞句 · 點上面的詞句可以拿走</div>
          <div class="rv-zone" id="rvAnswer"></div>
          <div class="rv-zone pool" id="rvPool"></div>
          <div class="feedback-banner" id="rvPzFb" aria-live="polite" hidden></div>
          <div class="rv-grid-2">
            <button type="button" class="btn-primary" id="rvPzSpeak">🔊 朗讀${esc(textLabel)}</button>
            <button type="button" id="rvPzReset">🔄 重新排</button>
          </div>
          <div class="rv-grid-2">
            <button type="button" class="btn-nav" id="rvPzPrev"><span class="nav-icon">←</span> 上一${esc(unit)}</button>
            <button type="button" class="btn-nav" id="rvPzNext">下一${esc(unit)} <span class="nav-icon">→</span></button>
          </div>
        </article>
      `;
      bindPills(panel);
      $('#rvRandomBtn').addEventListener('click', () => {
        if (verses.length < 2) return;
        let next = idx;
        while (next === idx) next = Math.floor(Math.random() * verses.length);
        goTo(next);
      });
      $('#rvPzSpeak').addEventListener('click', () => speakVerse(cur()));
      $('#rvPzReset').addEventListener('click', () => { stopAudio(); puzzle = null; updatePuzzle(); });
      $('#rvPzPrev').addEventListener('click', () => goTo(idx - 1));
      $('#rvPzNext').addEventListener('click', () => goTo(idx + 1));
      puzzle = null;
      updatePuzzle();
    }

    function updatePuzzle() {
      if (!puzzle) newPuzzle();
      const v = cur();
      updatePills($('[data-panel="puzzle"]'));
      $('#rvPzMeta').textContent = `第 ${v.num} ${unit} · 詞句拼圖`;
      $('#rvPzPrev').disabled = idx === 0;
      $('#rvPzNext').disabled = idx === verses.length - 1;

      const tileHtml = t => `<button type="button" class="rv-tile" data-tile="${t.id}">${esc(t.text)}</button>`;
      const placed = puzzle.placed.map(id => puzzle.tiles.find(t => t.id === id));
      const answer = $('#rvAnswer');
      const pool = $('#rvPool');
      answer.innerHTML = placed.map(tileHtml).join('') || '<span class="rv-cue">（在下面選第一句）</span>';
      pool.innerHTML = puzzle.tiles.filter(t => !puzzle.placed.includes(t.id)).map(tileHtml).join('');
      pool.hidden = !pool.innerHTML;

      const done = placed.length === puzzle.tiles.length;
      const correct = done && placed.map(t => t.text).join('') === v.chunks.join('');
      answer.classList.toggle('ok', correct);
      const fb = $('#rvPzFb');
      fb.hidden = !done;
      fb.className = `feedback-banner ${correct ? 'ok' : 'warn'}`;
      if (done) {
        fb.textContent = correct
          ? '🎉 排得啱晒！Lewis 好叻！'
          : `💪 差少少！由第 ${placed.findIndex((t, i) => t.text !== v.chunks[i]) + 1} 句開始再試下。`;
      }

      answer.querySelectorAll('[data-tile]').forEach(btn => btn.addEventListener('click', () => {
        stopAudio();
        puzzle.placed = puzzle.placed.filter(id => id !== Number(btn.dataset.tile));
        updatePuzzle();
      }));
      pool.querySelectorAll('[data-tile]').forEach(btn => btn.addEventListener('click', () => {
        puzzle.placed.push(Number(btn.dataset.tile));
        updatePuzzle();
        if (puzzle.placed.length === puzzle.tiles.length && $('#rvAnswer').classList.contains('ok')) speakVerse(cur());
      }));
    }

    /* ---------- Tab 3: Reference Bonus Quiz ---------- */
    function renderQuiz(panel) {
      quizOptions = shuffle(refVerses.map(v => v.reference));
      quizWrong = new Set();
      quizSolved = false;
      panel.innerHTML = `
        <div class="rv-ref"><div class="rv-ref-badge">選玩 · 唔背都過關，背到有 ⭐ Bonus！</div><div class="rv-ref-text" id="rvScore"></div></div>
        <div class="rv-banner-gold" id="rvCelebrate" hidden></div>
        ${pillStripHtml()}
        <article class="focus-word-card">
          <div class="focus-card-header">
            <span class="pill focus-meta-pill" id="rvQzMeta"></span>
          </div>
          <div class="rv-verse-box"><div class="rv-flow" id="rvQzText"></div></div>
          <button type="button" class="btn-primary" id="rvQzSpeak">🔊 朗讀${esc(textLabel)}</button>
          <div class="rv-clues" id="rvClues"></div>
          <div class="stack" style="gap:8px;" id="rvOptions"></div>
          <div class="feedback-banner" id="rvQzFb" aria-live="polite" hidden></div>
          <div class="rv-grid-2">
            <button type="button" class="btn-nav" id="rvQzPrev"><span class="nav-icon">←</span> 上一${esc(unit)}</button>
            <button type="button" class="btn-nav" id="rvQzNext">下一${esc(unit)} <span class="nav-icon">→</span></button>
          </div>
        </article>
      `;
      bindPills(panel);
      $('#rvQzSpeak').addEventListener('click', () => speakVerse(cur()));
      $('#rvQzPrev').addEventListener('click', () => goTo(idx - 1));
      $('#rvQzNext').addEventListener('click', () => goTo(idx + 1));
      updateQuiz();
    }

    function updateQuizScore() {
      $('#rvScore').textContent = `⭐ ${starCount()} / ${refVerses.length} Bonus`;
      const all = starCount() === refVerses.length;
      const banner = $('#rvCelebrate');
      banner.hidden = !all;
      if (all) banner.textContent = `🏆 ⭐ ${refVerses.length} / ${refVerses.length} Bonus！全部出處都背到，太厲害了！`;
    }

    function updateQuiz() {
      const v = cur();
      updatePills($('[data-panel="quiz"]'));
      updateQuizScore();
      $('#rvQzMeta').textContent = `第 ${v.num} ${unit} · 出處是哪一個？`;
      $('#rvQzText').textContent = v.text;
      $('#rvQzPrev').disabled = idx === 0;
      $('#rvQzNext').disabled = idx === verses.length - 1;
      $('#rvClues').innerHTML = v.refClue
        ? refVerses.filter(r => r.refClue).map(r => `<span class="pill">${esc(r.reference.replace(/《.*?》/, ''))} ＝ ${esc(r.refClue)}</span>`).join('')
        : '';

      const fb = $('#rvQzFb');
      const opts = $('#rvOptions');
      if (!v.reference) {
        opts.innerHTML = '';
        fb.hidden = false;
        fb.className = 'feedback-banner';
        fb.textContent = '這一句沒有出處題目。';
        return;
      }
      fb.hidden = !quizSolved && !quizWrong.size;
      fb.className = `feedback-banner ${quizSolved ? 'ok' : 'warn'}`;
      fb.textContent = quizSolved ? `🎉 答對了！⭐ Bonus（${v.reference}）` : '🙂 未啱，再揀一次啦！（唔扣分）';
      opts.innerHTML = quizOptions.map(ref => {
        const cls = quizSolved && ref === v.reference ? 'correct' : quizWrong.has(ref) ? 'wrong' : '';
        return `<button type="button" class="rv-option ${cls}" data-ref="${esc(ref)}" ${quizSolved || quizWrong.has(ref) ? 'disabled' : ''}>${esc(ref)}</button>`;
      }).join('');
      opts.querySelectorAll('[data-ref]').forEach(btn => btn.addEventListener('click', () => {
        // Wrong guesses are never recorded: references are optional
        if (btn.dataset.ref === v.reference) {
          quizSolved = true;
          if (!hasStar(v)) setStar(v, true);
        } else {
          quizWrong.add(btn.dataset.ref);
        }
        updateQuiz();
      }));
    }

    /* ---------- Tab 4: Overview ---------- */
    function renderList(panel) {
      const chip = v => {
        const st = statusOf(v);
        if (st === 'mastered') return '<span class="pill good">✅ 已背熟</span>';
        if (st === 'unfamiliar') return '<span class="pill warn">😅 未熟</span>';
        if (st === 'practicing') return '<span class="pill info">🔄 溫習中</span>';
        return '<span class="pill">未標記</span>';
      };
      panel.innerHTML = `
        <div class="card-panel stack" style="gap:10px;">
          <strong>✅ ${masteredCount()}/${verses.length} 已背熟${hasBonus ? ` · ⭐ ${starCount()}/${refVerses.length} Bonus` : ''}</strong>
          <div class="row">
            ${hasBonus ? `<button type="button" class="btn-sm" id="rvHideRefs" aria-pressed="${refHidden}">🙈 遮蓋全部出處</button>` : ''}
            <button type="button" class="btn-sm" id="rvHideText" aria-pressed="${listTextHidden}">🙈 遮蓋全部${esc(textLabel)}</button>
            <button type="button" class="btn-sm btn-primary" id="rvShowAll">👁 顯示全部${esc(textLabel)}</button>
          </div>
        </div>
        <div class="vocab-grid">
          ${verses.map((v, i) => `
            <article class="vocab-card">
              <div class="row" style="justify-content:space-between;">
                <span class="pill">第 ${esc(v.num)} ${esc(unit)}</span>
                <div class="row" style="gap:6px;">${chip(v)}${hasBonus && hasStar(v) ? '<span class="pill warn">⭐ Bonus</span>' : ''}</div>
              </div>
              <div class="rv-list-text ${listTextHidden ? 'rv-veiled' : ''}">${esc(v.text)}</div>
              ${hasBonus && v.reference ? `<div class="rv-ref-tip" style="text-align:left;">📍 ${refHidden ? '（出處已遮蓋）' : esc(v.reference)}</div>` : ''}
              <div class="rv-grid-2">
                <button type="button" data-play="${i}">🔊 朗讀</button>
                <button type="button" class="btn-primary" data-open="${i}">🎯 去背誦</button>
              </div>
            </article>
          `).join('')}
        </div>
      `;
      const hideRefs = $('#rvHideRefs');
      if (hideRefs) hideRefs.addEventListener('click', () => { refHidden = true; renderList(panel); });
      $('#rvHideText').addEventListener('click', () => { listTextHidden = true; renderList(panel); });
      $('#rvShowAll').addEventListener('click', () => { listTextHidden = false; refHidden = false; renderList(panel); });
      panel.querySelectorAll('[data-play]').forEach(btn => btn.addEventListener('click', () => speakVerse(verses[Number(btn.dataset.play)])));
      panel.querySelectorAll('[data-open]').forEach(btn => btn.addEventListener('click', () => {
        idx = Number(btn.dataset.open);
        revealed = new Set();
        switchTab('focus');
        // Explicit page change from a long list: start at the top of the focus card
        document.scrollingElement.scrollTop = 0;
      }));
    }

    /* ---------- Boot ---------- */
    document.title = `MSP2 · ${title}`;
    global.MSP2_THEME?.setVoiceContext({
      getLang: () => currentLang,
      setLang: (lang) => {
        stopAudio();
        currentLang = lang;
        try { localStorage.setItem(langKey, currentLang); } catch (_) {}
        renderTopbar();
      },
      onRateChange: renderTopbar
    });
    renderTopbar();
    shell.innerHTML = `
      <nav class="msp2-tabs" role="tablist" aria-label="背誦分頁">
        ${TABS.map(t => `<button type="button" role="tab" class="msp2-tab-btn" data-tab="${t.id}">${esc(t.label)}</button>`).join('')}
      </nav>
      ${TABS.map(t => `<section class="stack" data-panel="${t.id}" hidden></section>`).join('')}
    `;
    shell.querySelectorAll('[data-tab]').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
    switchTab('focus');

    document.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || activeTab === 'list') return;
      if (document.querySelector('.msp2-modal-backdrop') || e.target.closest('input, textarea, select')) return;
      const key = e.key.toLowerCase();
      if (key === 'arrowleft') { e.preventDefault(); goTo(idx - 1); }
      else if (key === 'arrowright') { e.preventDefault(); goTo(idx + 1); }
      else if (key === ' ' && !e.target.closest('button, a')) { e.preventDefault(); speakVerse(cur()); }
      else if (key === 'h' && activeTab === 'focus') toggleHint();
      else if (key === 'm' && activeTab === 'focus') {
        setMask(MASK_LEVELS[(MASK_LEVELS.findIndex(m => m.id === maskLevel) + 1) % MASK_LEVELS.length].id);
      }
    });

    global.addEventListener('pagehide', stopAudio);

    // Restore progress from other devices / tabs and update the view in place
    const pull = () => MSP2_CLOUD.pullFromCloud().then(refreshStatus).catch(() => {});
    pull();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pull(); });
    MSP2_CLOUD.onUpdate(refreshStatus);
  }

  global.MSP2_RECITATION = { mount, splitKeywords, firstCharCue };
})(window);
