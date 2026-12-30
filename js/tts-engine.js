/**
 * MSP2 Dual-Engine TTS & Natural Voice Optimization
 * - Engine 1 (Default): Web Speech API with iPadOS Safari voice-unlocking,
 *   natural voice priority ranking (Enhanced/Premium/Natural/Siri), and per-language override
 * - Engine 2 (Optional): Client-configured Cloud Neural TTS with in-memory Audio caching
 * - Supports zh-HK (Cantonese), zh-CN (Putonghua), en-GB (English)
 * - Adjustable speed (0.2x - 1.2x), 3-second pause countdown, and punctuation reading
 */
(function (global) {
  'use strict';

  const SPEEDS = [0.2, 0.3, 0.5, 0.6, 0.8, 1.0, 1.2];
  const VOICE_PREF_KEY = 'msp2_tts_voices';
  const TTS_CLOUD_KEY = 'msp2_tts_cloud_config';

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
  let activeAudio = null;
  const audioCache = new Map();
  let currentRate = 0.8;
  let readPunctuation = false;

  function safeParse(str, fb) { try { return str ? JSON.parse(str) : fb; } catch (_) { return fb; } }
  function getVoicePrefs() { return safeParse(localStorage.getItem(VOICE_PREF_KEY), {}); }
  function setVoicePref(lang, voiceURI) {
    const prefs = getVoicePrefs();
    if (voiceURI) prefs[lang] = voiceURI;
    else delete prefs[lang];
    localStorage.setItem(VOICE_PREF_KEY, JSON.stringify(prefs));
  }
  function getCloudTtsConfig() { return safeParse(localStorage.getItem(TTS_CLOUD_KEY), { endpoint: '', apiKey: '' }); }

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

  function scoreVoice(voice, targetLang) {
    const vLang = (voice.lang || '').toLowerCase().replace('_', '-');
    const norm = (targetLang || 'en-GB').toLowerCase().replace('_', '-');
    const name = (voice.name || '').toLowerCase();
    let score = 0;

    if (vLang === norm) score += 50;
    else if (norm === 'zh-hk' && /zh-hk|yue/.test(vLang)) score += 45;
    else if (norm === 'zh-cn' && /zh-cn|cmn/.test(vLang)) score += 45;
    else if (vLang.startsWith(norm.split('-')[0])) score += 20;
    else return -1;

    if (/enhanced|premium|natural|online|siri|neural/.test(name)) score += 30;
    if (norm === 'zh-hk' && /sin-ji|sinji|cantonese|hong kong/.test(name)) score += 25;
    if (norm === 'zh-cn' && /ting-ting|tingting|mei-jia|mandarin|putonghua/.test(name)) score += 25;
    if (norm.startsWith('en') && /daniel|serena|arthur|libby|sonia|ryan|samantha/.test(name)) score += 20;
    if (voice.localService) score += 5;
    return score;
  }

  function getVoicesForLang(lang) {
    const voices = cachedVoices.length ? cachedVoices : loadVoices();
    return voices
      .map(v => ({ voice: v, score: scoreVoice(v, lang) }))
      .filter(x => x.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map(x => x.voice);
  }

  function pickVoice(lang) {
    const voices = cachedVoices.length ? cachedVoices : loadVoices();
    if (!voices.length) return null;
    const prefUri = getVoicePrefs()[lang];
    if (prefUri) {
      const matched = voices.find(v => v.voiceURI === prefUri || v.name === prefUri);
      if (matched) return matched;
    }
    const ranked = getVoicesForLang(lang);
    return ranked[0] || voices.find(v => v.lang.toLowerCase().startsWith((lang || 'en').split('-')[0].toLowerCase())) || null;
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
    if (activeAudio) {
      try { activeAudio.pause(); activeAudio.currentTime = 0; } catch (_) {}
      activeAudio = null;
    }
    if ('speechSynthesis' in global) {
      global.speechSynthesis.cancel();
    }
  }

  async function tryCloudNeuralSpeak(spokenText, lang, rate) {
    const cfg = getCloudTtsConfig();
    if (!cfg || !cfg.endpoint || (typeof navigator !== 'undefined' && !navigator.onLine)) return false;
    const cacheKey = `${lang}:${rate}:${spokenText}`;
    try {
      let blobUrl = audioCache.get(cacheKey);
      if (!blobUrl) {
        const res = await fetch(cfg.endpoint, {
          method: 'POST',
          headers: Object.assign({ 'Content-Type': 'application/json' }, cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
          body: JSON.stringify({ text: spokenText, lang, rate })
        });
        if (!res.ok) return false;
        const blob = await res.blob();
        blobUrl = URL.createObjectURL(blob);
        audioCache.set(cacheKey, blobUrl);
      }
      return await new Promise((resolve) => {
        const audio = new Audio(blobUrl);
        activeAudio = audio;
        audio.onended = () => { activeAudio = null; resolve(true); };
        audio.onerror = () => { activeAudio = null; resolve(false); };
        audio.play().catch(() => { activeAudio = null; resolve(false); });
      });
    } catch (_) {
      return false;
    }
  }

  function speak(text, options) {
    return new Promise(async (resolve) => {
      if (!text) { resolve(false); return; }
      const opts = options || {};
      const lang = opts.lang || 'en-GB';
      const rate = typeof opts.rate === 'number' ? opts.rate : currentRate;
      const shouldReadPunct = typeof opts.readPunctuation === 'boolean' ? opts.readPunctuation : readPunctuation;
      const spokenText = shouldReadPunct ? expandPunctuation(text, lang) : String(text);

      if (!opts.keepQueue) stop();

      if (opts.preferCloud !== false) {
        const cloudOk = await tryCloudNeuralSpeak(spokenText, lang, rate);
        if (cloudOk) { resolve(true); return; }
      }

      if (!('speechSynthesis' in global)) { resolve(false); return; }
      unlock();
      const utter = new SpeechSynthesisUtterance(spokenText);
      utter.lang = lang;
      utter.rate = Math.max(0.2, Math.min(1.5, rate));
      utter.pitch = opts.pitch || 1;
      const voice = pickVoice(lang);
      if (voice) utter.voice = voice;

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

    const voices = getVoicesForLang(defaultLang);
    const selectedUri = getVoicePrefs()[defaultLang] || '';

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
      <div class="tts-bar-row">
        <div class="tts-speed-group">
          <span class="tts-speed-label">語速 Speed:</span>
          ${SPEEDS.map(s => `<button type="button" class="tts-speed-btn ${s === currentRate ? 'active' : ''}" data-rate="${s}">${s.toFixed(1)}x</button>`).join('')}
        </div>
        <div class="row" style="margin-left:auto;">
          <label class="tts-speed-label" for="msp2VoiceSel">🎙️ 語音:</label>
          <select id="msp2VoiceSel" data-tts-voice style="width:auto; min-width:150px; max-width:230px;">
            <option value="">✨ 自動最佳語音</option>
            ${voices.map(v => `<option value="${v.voiceURI}" ${v.voiceURI === selectedUri ? 'selected' : ''}>${v.name} (${v.lang})</option>`).join('')}
          </select>
        </div>
      </div>
    `;

    const countdownEl = container.querySelector('[data-tts-countdown]');
    const punctEl = container.querySelector('[data-tts-punct]');
    const voiceEl = container.querySelector('[data-tts-voice]');
    if (voiceEl) voiceEl.addEventListener('change', () => setVoicePref(defaultLang, voiceEl.value));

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
    getVoicesForLang,
    setVoicePref,
    setRate(r) { currentRate = Math.max(0.2, Math.min(1.5, Number(r) || 0.8)); },
    getRate() { return currentRate; },
    setReadPunctuation(v) { readPunctuation = Boolean(v); },
    getReadPunctuation() { return readPunctuation; },
    isSupported() { return 'speechSynthesis' in global; },
    expandPunctuation
  };
})(window);
