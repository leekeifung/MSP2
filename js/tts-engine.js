/**
 * MSP2 Unified Web Speech API Engine
 * - iPadOS Safari voice-unlocking & delayed voice loading support
 * - Cantonese (zh-HK), Putonghua (zh-CN), English (en-GB)
 * - Adjustable speed (0.2x - 1.2x), 3-second pause countdown, and punctuation reading
 */
(function (global) {
  'use strict';

  const SPEEDS = [0.2, 0.3, 0.5, 0.6, 0.8, 1.0];

  const PUNCT_MAP_ZH = {
    '，': '逗號', ',': '逗號',
    '。': '句號', '.': '句號',
    '？': '問號', '?': '問號',
    '！': '感嘆號', '!': '感嘆號',
    '：': '冒號', ':': '冒號',
    '；': '分號', ';': '分號',
    '、': '頓號',
    '「': '開引號', '」': '關引號',
    '『': '開雙引號', '』': '關雙引號',
    '（': '開括號', '）': '關括號',
    '……': '省略號', '…': '省略號'
  };

  const PUNCT_MAP_EN = {
    "'": ' apostrophe ',
    '’': ' apostrophe ',
    '.': ' full stop ',
    ',': ' comma ',
    '?': ' question mark ',
    '!': ' exclamation mark ',
    ':': ' colon ',
    ';': ' semicolon ',
    '-': ' hyphen '
  };

  let cachedVoices = [];
  let unlocked = false;
  let activeQueueTimer = null;
  let currentRate = 0.8;
  let readPunctuation = false;

  function loadVoices() {
    if (!('speechSynthesis' in global)) return [];
    cachedVoices = global.speechSynthesis.getVoices() || [];
    return cachedVoices;
  }

  if ('speechSynthesis' in global) {
    loadVoices();
    if (typeof global.speechSynthesis.onvoiceschanged !== 'undefined') {
      global.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }

  /**
   * iPadOS Safari requires a silent or user-initiated speech call on first tap
   */
  function unlock() {
    if (unlocked || !('speechSynthesis' in global)) return;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      u.rate = 1;
      global.speechSynthesis.speak(u);
      unlocked = true;
    } catch (_) {}
  }

  function pickVoice(lang) {
    const voices = cachedVoices.length ? cachedVoices : loadVoices();
    if (!voices.length) return null;
    const norm = (lang || 'en-GB').toLowerCase();
    // Exact match first
    let found = voices.find(v => v.lang.toLowerCase() === norm);
    if (found) return found;
    // Language prefix match (e.g., zh-HK -> zh_HK or zh)
    const prefix = norm.split('-')[0];
    if (norm === 'zh-hk') {
      found = voices.find(v => /zh[-_]hk|yue/i.test(v.lang)) ||
              voices.find(v => /sin-ji|ting-ting|cantonese|hong kong/i.test(v.name));
      if (found) return found;
    }
    if (norm === 'zh-cn') {
      found = voices.find(v => /zh[-_]cn|cmn/i.test(v.lang)) ||
              voices.find(v => /ting-ting|mandarin|putonghua/i.test(v.name));
      if (found) return found;
    }
    if (norm.startsWith('en')) {
      found = voices.find(v => /en[-_]gb/i.test(v.lang)) ||
              voices.find(v => /^en/i.test(v.lang));
      if (found) return found;
    }
    return voices.find(v => v.lang.toLowerCase().startsWith(prefix)) || null;
  }

  function expandPunctuation(text, lang) {
    const str = String(text || '');
    if ((lang || '').toLowerCase().startsWith('zh')) {
      let out = '';
      for (const ch of str) {
        out += PUNCT_MAP_ZH[ch] ? `，${PUNCT_MAP_ZH[ch]}，` : ch;
      }
      return out;
    }
    let out = '';
    for (const ch of str) {
      out += PUNCT_MAP_EN[ch] || ch;
    }
    return out.replace(/\s+/g, ' ').trim();
  }

  function stop() {
    if (activeQueueTimer) { clearTimeout(activeQueueTimer); activeQueueTimer = null; }
    if ('speechSynthesis' in global) {
      global.speechSynthesis.cancel();
    }
  }

  function speak(text, options) {
    return new Promise((resolve) => {
      if (!('speechSynthesis' in global) || !text) {
        resolve(false);
        return;
      }
      unlock();
      const opts = options || {};
      const lang = opts.lang || 'en-GB';
      const rate = typeof opts.rate === 'number' ? opts.rate : currentRate;
      const shouldReadPunct = typeof opts.readPunctuation === 'boolean' ? opts.readPunctuation : readPunctuation;

      if (!opts.keepQueue) {
        global.speechSynthesis.cancel();
      }

      const spokenText = shouldReadPunct ? expandPunctuation(text, lang) : String(text);
      const utter = new SpeechSynthesisUtterance(spokenText);
      utter.lang = lang;
      utter.rate = Math.max(0.2, Math.min(1.5, rate));
      utter.pitch = opts.pitch || 1;
      const voice = pickVoice(lang);
      if (voice) utter.voice = voice;

      utter.onend = () => resolve(true);
      utter.onerror = () => resolve(false);

      // Safari safety timeout in case onend never fires
      const safetyMs = Math.max(4000, spokenText.length * 450);
      const timer = setTimeout(() => resolve(true), safetyMs);
      utter.onend = () => { clearTimeout(timer); resolve(true); };
      utter.onerror = () => { clearTimeout(timer); resolve(false); };

      global.speechSynthesis.speak(utter);
    });
  }

  /**
   * Speak a sequence of items with a pause countdown between them (e.g., 3 seconds for dictation)
   */
  async function speakSequence(items, options) {
    stop();
    const opts = options || {};
    const pauseSeconds = typeof opts.pauseSeconds === 'number' ? opts.pauseSeconds : 3;
    const onItemStart = opts.onItemStart || (() => {});
    const onCountdown = opts.onCountdown || (() => {});
    const onComplete = opts.onComplete || (() => {});

    let cancelled = false;
    const cancelToken = {
      cancel() { cancelled = true; stop(); }
    };

    (async () => {
      for (let i = 0; i < items.length; i++) {
        if (cancelled) break;
        const item = items[i];
        onItemStart(i, item);
        await speak(item.text, {
          lang: item.lang || opts.lang || 'en-GB',
          rate: opts.rate,
          readPunctuation: opts.readPunctuation
        });
        if (cancelled || i === items.length - 1) break;

        for (let s = pauseSeconds; s > 0; s--) {
          if (cancelled) break;
          onCountdown(s, i);
          await new Promise(r => { activeQueueTimer = setTimeout(r, 1000); });
        }
        onCountdown(0, i);
      }
      if (!cancelled) onComplete();
    })();

    return cancelToken;
  }

  function renderControlBar(container, opts) {
    if (!container) return null;
    const cfg = opts || {};
    const items = cfg.items || [];
    const defaultLang = cfg.lang || 'en-GB';
    let token = null;

    container.className = 'tts-bar';
    container.innerHTML = `
      <div class="tts-bar-row">
        <button type="button" class="btn-primary" data-tts-playall>▶ Play All 順序朗讀</button>
        <button type="button" class="btn-danger" data-tts-stop>⏹ Stop 停止</button>
        <label class="tts-toggle-label">
          <input type="checkbox" data-tts-punct ${readPunctuation ? 'checked' : ''}>
          <span>朗讀標點 / Punctuation</span>
        </label>
        <span class="tts-countdown-badge" data-tts-countdown hidden>⏳ 3s</span>
      </div>
      <div class="tts-speed-group">
        <span class="tts-speed-label">語速 Speed:</span>
        ${SPEEDS.map(s => `<button type="button" class="tts-speed-btn ${s === currentRate ? 'active' : ''}" data-rate="${s}">${s.toFixed(1)}x</button>`).join('')}
      </div>
    `;

    const countdownEl = container.querySelector('[data-tts-countdown]');
    const punctEl = container.querySelector('[data-tts-punct]');

    punctEl.addEventListener('change', () => {
      readPunctuation = punctEl.checked;
      if (cfg.onPunctuationChange) cfg.onPunctuationChange(readPunctuation);
    });

    container.querySelectorAll('[data-rate]').forEach(btn => {
      btn.addEventListener('click', () => {
        currentRate = Number(btn.dataset.rate);
        container.querySelectorAll('[data-rate]').forEach(b => b.classList.toggle('active', b === btn));
        if (cfg.onRateChange) cfg.onRateChange(currentRate);
      });
    });

    container.querySelector('[data-tts-stop]').addEventListener('click', () => {
      if (token) token.cancel();
      stop();
      countdownEl.hidden = true;
    });

    container.querySelector('[data-tts-playall]').addEventListener('click', async () => {
      const list = typeof cfg.getItems === 'function' ? cfg.getItems() : items;
      if (!list.length) return;
      token = await speakSequence(list, {
        lang: defaultLang,
        pauseSeconds: 3,
        onItemStart: (idx, it) => {
          countdownEl.hidden = true;
          if (cfg.onItemStart) cfg.onItemStart(idx, it);
        },
        onCountdown: (sec) => {
          if (sec > 0) {
            countdownEl.textContent = `⏳ 下一題倒數 ${sec}s`;
            countdownEl.hidden = false;
          } else {
            countdownEl.hidden = true;
          }
        },
        onComplete: () => {
          countdownEl.hidden = true;
          if (cfg.onComplete) cfg.onComplete();
        }
      });
    });

    return container;
  }

  global.MSP2_TTS = {
    SPEEDS,
    unlock,
    speak,
    speakSequence,
    stop,
    renderControlBar,
    setRate(r) { currentRate = Math.max(0.2, Math.min(1.5, Number(r) || 0.8)); },
    getRate() { return currentRate; },
    setReadPunctuation(v) { readPunctuation = Boolean(v); },
    getReadPunctuation() { return readPunctuation; },
    isSupported() { return 'speechSynthesis' in global; },
    expandPunctuation
  };
})(window);
