/**
 * MSP2 Global Appearance & Accessibility Settings
 * - Persists `{ theme, custom, size, zh, en }` in localStorage `msp2_ui_prefs`
 * - Load synchronously in <head> so prefs apply before first paint (no FOUC)
 * - Preset colours live in css/main.css; custom colours are derived here via HSL math
 * - Settings modal: 外觀與字體 | 語音朗讀 (voice tab only where MSP2_TTS is loaded)
 */
(function (global) {
  'use strict';

  const KEY = 'msp2_ui_prefs';
  const DEFAULTS = { theme: 'indigo', custom: '#0f7c8c', size: 0, zh: 'system', en: 'system' };
  const THEMES = [
    { id: 'indigo', label: '海藍晴空', swatch: '#3f5fe0' },
    { id: 'sage', label: '森林薄荷', swatch: '#4f7565' },
    { id: 'apricot', label: '暖陽杏桃', swatch: '#ae5530' },
    { id: 'lavender', label: '薰衣草紫', swatch: '#7456b8' },
    { id: 'rose', label: '櫻粉玫瑰', swatch: '#b23a78' },
    { id: 'slate', label: '莫蘭迪灰藍', swatch: '#54708c' }
  ];
  const SCALES = { '-3': 0.85, '-2': 0.9, '-1': 0.95, 0: 1, 1: 1.08, 2: 1.16, 3: 1.25 };
  // English stacks must not include CJK-capable fonts, otherwise --font-zh is never reached
  const EN_FONTS = {
    system: { label: 'System Default', stack: "'Helvetica Neue', 'Segoe UI', Roboto" },
    nunito: { label: 'Rounded', stack: "'Nunito'", google: 'Nunito:wght@400;700;900' },
    fredoka: { label: 'Kid-Friendly', stack: "'Fredoka'", google: 'Fredoka:wght@400;600;700' },
    serif: { label: 'Serif', stack: "Georgia, 'Times New Roman'" }
  };
  const ZH_FONTS = {
    system: { label: '系統預設', stack: "'PingFang TC', 'PingFang HK', 'Microsoft JhengHei'" },
    round: { label: '圓潤黑體', stack: "'Noto Sans TC', 'PingFang TC'", google: 'Noto+Sans+TC:wght@400;700;900' },
    kai: { label: '楷體', stack: "'LXGW WenKai TC', 'Kaiti TC', 'BiauKai', 'DFKai-SB'", google: 'LXGW+WenKai+TC:wght@400;700' },
    song: { label: '宋體', stack: "'Noto Serif TC', 'Songti TC', 'PMingLiU'", google: 'Noto+Serif+TC:wght@400;700;900' }
  };
  const CUSTOM_VARS = ['--accent', '--accent-strong', '--accent-soft', '--accent-border', '--accent-wash', '--accent-ring', '--topbar-bg'];
  const root = document.documentElement;
  let voiceContext = null;

  /* ---------- Colour math ---------- */
  function hexToHsl(hex) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const l = (max + min) / 2;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  }

  function hslToHex(h, s, l) {
    const a = s * Math.min(l, 1 - l);
    const channel = n => {
      const k = (n + h / 30) % 12;
      const v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(v * 255).toString(16).padStart(2, '0');
    };
    return `#${channel(0)}${channel(8)}${channel(4)}`;
  }

  function contrast(hexA, hexB) {
    const lum = hex => [1, 3, 5].reduce((sum, i, n) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return sum + [0.2126, 0.7152, 0.0722][n] * (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    }, 0);
    const [hi, lo] = [lum(hexA), lum(hexB)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }

  /** Darken until white text reaches WCAG AA (with a small safety margin). */
  function readableOnWhiteText(h, s, l) {
    let light = l;
    while (light > 0.05 && contrast(hslToHex(h, s, light), '#ffffff') < 4.6) light -= 0.01;
    return light;
  }

  function deriveCustom(hex) {
    const [h, rawS, rawL] = hexToHsl(hex);
    const s = Math.min(rawS, 0.75);
    const l = readableOnWhiteText(h, s, Math.max(0.2, Math.min(rawL, 0.55)));
    const accent = hslToHex(h, s, l);
    const strong = hslToHex(h, s, Math.max(0.12, l - 0.1));
    const h2 = (h + 28) % 360;
    return {
      '--accent': accent,
      '--accent-strong': strong,
      '--accent-soft': hslToHex(h, s, 0.95),
      '--accent-border': hslToHex(h, s, 0.84),
      '--accent-wash': hslToHex(h, s, 0.98),
      '--accent-ring': `${accent}47`,
      '--topbar-bg': `linear-gradient(135deg, ${strong} 0%, ${hslToHex(h2, s, readableOnWhiteText(h2, s, l))} 100%)`
    };
  }

  /* ---------- Prefs ---------- */
  function sanitize(raw) {
    const p = Object.assign({}, DEFAULTS, raw && typeof raw === 'object' ? raw : {});
    if (p.theme !== 'custom' && !THEMES.some(t => t.id === p.theme)) p.theme = DEFAULTS.theme;
    if (!/^#[0-9a-f]{6}$/i.test(p.custom)) p.custom = DEFAULTS.custom;
    p.size = Math.max(-3, Math.min(3, Math.round(Number(p.size)) || 0));
    if (!Object.prototype.hasOwnProperty.call(ZH_FONTS, p.zh)) p.zh = DEFAULTS.zh;
    if (!Object.prototype.hasOwnProperty.call(EN_FONTS, p.en)) p.en = DEFAULTS.en;
    return p;
  }

  function getPrefs() {
    try { return sanitize(JSON.parse(localStorage.getItem(KEY))); }
    catch (_) { return sanitize(null); }
  }

  function loadGoogleFont(font) {
    if (!font.google) return;
    const href = `https://fonts.googleapis.com/css2?family=${font.google}&display=swap`;
    if (document.querySelector(`link[href="${href}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.appendChild(link);
  }

  function apply(prefs) {
    const p = prefs || getPrefs();
    root.dataset.theme = p.theme;
    root.dataset.fontStep = String(p.size);
    root.style.setProperty('--font-scale', SCALES[p.size]);
    root.style.setProperty('--font-en', EN_FONTS[p.en].stack);
    root.style.setProperty('--font-zh', ZH_FONTS[p.zh].stack);
    CUSTOM_VARS.forEach(name => root.style.removeProperty(name));
    const custom = p.theme === 'custom' ? deriveCustom(p.custom) : null;
    if (custom) Object.entries(custom).forEach(([name, value]) => root.style.setProperty(name, value));
    loadGoogleFont(EN_FONTS[p.en]);
    loadGoogleFont(ZH_FONTS[p.zh]);

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = custom ? custom['--accent'] : THEMES.find(t => t.id === p.theme).swatch;
  }

  function setPrefs(patch) {
    const next = sanitize(Object.assign(getPrefs(), patch));
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (_) {}
    apply(next);
    return next;
  }

  function reset() {
    try { localStorage.removeItem(KEY); } catch (_) {}
    apply(getPrefs());
  }

  /* ---------- Appearance panel ---------- */
  function choiceGroup(attr, fonts) {
    return `<div class="ui-choice-grid">${Object.entries(fonts).map(([id, f]) =>
      `<button type="button" class="ui-choice" data-${attr}="${id}">${f.label}</button>`).join('')}</div>`;
  }

  function renderAppearance(panel) {
    panel.innerHTML = `
      <div class="ui-preview" aria-label="即時預覽">
        <div class="ui-preview-text">假期 · healthy · 12 + 8</div>
        <div class="ui-preview-buttons" aria-hidden="true">
          <span class="btn btn-primary btn-sm">🔊 朗讀</span>
          <span class="btn btn-nav btn-sm">下一詞 <span class="nav-icon">→</span></span>
          <span class="btn btn-success btn-sm">✅ 核對</span>
        </div>
      </div>
      <div class="msp2-field">
        <label>色調 Color Tone</label>
        <div class="ui-choice-grid">
          ${THEMES.map(t => `<button type="button" class="ui-choice" data-ui-theme="${t.id}"><span class="ui-swatch" style="background:${t.swatch};"></span>${t.label}</button>`).join('')}
          <label class="ui-choice ui-custom" data-ui-custom-wrap><input type="color" data-ui-color aria-label="自訂顏色">自訂顏色</label>
        </div>
      </div>
      <div class="msp2-field">
        <label>字體大小 Font Size</label>
        <div class="ui-size-grid">
          ${[-3, -2, -1, 0, 1, 2, 3].map(n => `<button type="button" class="ui-choice" data-ui-size="${n}">${n > 0 ? '+' : ''}${n}</button>`).join('')}
        </div>
      </div>
      <div class="msp2-field"><label>中文字體</label>${choiceGroup('ui-zh', ZH_FONTS)}</div>
      <div class="msp2-field"><label>English Font</label>${choiceGroup('ui-en', EN_FONTS)}</div>
      <button type="button" class="btn-sm" data-ui-reset>↺ 重設預設</button>
    `;

    const color = panel.querySelector('[data-ui-color]');
    const sync = () => {
      const p = getPrefs();
      const mark = (selector, isOn) => panel.querySelectorAll(selector).forEach(el => {
        const on = isOn(el);
        el.classList.toggle('selected', on);
        el.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      mark('[data-ui-theme]', el => el.dataset.uiTheme === p.theme);
      mark('[data-ui-size]', el => Number(el.dataset.uiSize) === p.size);
      mark('[data-ui-zh]', el => el.dataset.uiZh === p.zh);
      mark('[data-ui-en]', el => el.dataset.uiEn === p.en);
      panel.querySelector('[data-ui-custom-wrap]').classList.toggle('selected', p.theme === 'custom');
      color.value = p.custom;
    };
    const bind = (selector, patch) => panel.querySelectorAll(selector).forEach(el => {
      el.addEventListener('click', () => { setPrefs(patch(el)); sync(); });
    });
    bind('[data-ui-theme]', el => ({ theme: el.dataset.uiTheme }));
    bind('[data-ui-size]', el => ({ size: Number(el.dataset.uiSize) }));
    bind('[data-ui-zh]', el => ({ zh: el.dataset.uiZh }));
    bind('[data-ui-en]', el => ({ en: el.dataset.uiEn }));
    const pickCustom = () => { setPrefs({ theme: 'custom', custom: color.value }); sync(); };
    color.addEventListener('input', pickCustom);
    color.addEventListener('change', pickCustom);
    panel.querySelector('[data-ui-reset]').addEventListener('click', () => { reset(); sync(); });
    sync();
  }

  /* ---------- Voice panel ---------- */
  /** Pages may supply `{ getLang, setLang?, onRateChange? }` so the modal stays in step with the lesson. */
  function setVoiceContext(ctx) { voiceContext = ctx; }

  function renderVoice(panel) {
    const tts = global.MSP2_TTS;
    const lang = voiceContext?.getLang() || 'zh-HK';
    let selected = '';
    try { selected = (JSON.parse(localStorage.getItem('msp2_tts_voices')) || {})[lang] || ''; } catch (_) {}
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const speeds = tts.SPEEDS || [0.5, 0.8, 1.0];

    panel.innerHTML = `
      ${voiceContext?.setLang ? `<div class="msp2-field"><label>朗讀語言</label><div class="ui-choice-grid">
        <button type="button" class="ui-choice ${lang === 'zh-HK' ? 'selected' : ''}" data-ui-lang="zh-HK">粵語</button>
        <button type="button" class="ui-choice ${lang === 'zh-CN' ? 'selected' : ''}" data-ui-lang="zh-CN">普通話</button>
      </div></div>` : ''}
      <div class="msp2-field"><label>語速 Speed</label><div class="ui-choice-grid">
        ${speeds.map(s => `<button type="button" class="ui-choice ${s === tts.getRate() ? 'selected' : ''}" data-ui-rate="${s}">${s.toFixed(1)}x</button>`).join('')}
      </div></div>
      <div class="msp2-field"><label for="uiVoiceSel">語音 Voice (${esc(lang)})</label>
        <select id="uiVoiceSel"><option value="">✨ 自動最佳語音</option>
          ${tts.getVoicesForLang(lang).map(v => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === selected ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}
        </select>
      </div>
      <label class="tts-toggle-label"><input type="checkbox" data-ui-punct ${tts.getReadPunctuation() ? 'checked' : ''}><span>朗讀標點 / Punctuation</span></label>
      <button type="button" class="btn-primary" data-ui-test>🔊 試聽語音</button>
    `;

    panel.querySelectorAll('[data-ui-lang]').forEach(btn => btn.addEventListener('click', () => {
      voiceContext.setLang(btn.dataset.uiLang);
      renderVoice(panel);
    }));
    panel.querySelectorAll('[data-ui-rate]').forEach(btn => btn.addEventListener('click', () => {
      tts.setRate(Number(btn.dataset.uiRate));
      voiceContext?.onRateChange?.();
      renderVoice(panel);
    }));
    panel.querySelector('#uiVoiceSel').addEventListener('change', e => tts.setVoicePref(lang, e.target.value));
    panel.querySelector('[data-ui-punct]').addEventListener('change', e => tts.setReadPunctuation(e.target.checked));
    panel.querySelector('[data-ui-test]').addEventListener('click', () => {
      const sample = lang.startsWith('en') ? 'Hello Lewis, are you ready?' : lang === 'zh-CN' ? '你好！准备好了吗？' : '你好！準備好了嗎？';
      tts.speak(sample, { lang });
    });
  }

  /* ---------- Modal ---------- */
  function openModal() {
    document.getElementById('msp2UiModal')?.remove();
    const hasVoice = Boolean(global.MSP2_TTS);
    const backdrop = document.createElement('div');
    backdrop.id = 'msp2UiModal';
    backdrop.className = 'msp2-modal-backdrop';
    backdrop.innerHTML = `
      <div class="msp2-modal" role="dialog" aria-modal="true" aria-label="設定">
        <div class="msp2-modal-head">
          <h2>${hasVoice ? '⚙️ 設定' : '🎨 外觀與字體'}</h2>
          <button type="button" class="btn-sm" data-ui-close>✕ 關閉</button>
        </div>
        ${hasVoice ? `<div class="ui-tabs" role="tablist">
          <button type="button" role="tab" class="ui-choice selected" data-ui-tab="look" aria-selected="true">外觀與字體</button>
          <button type="button" role="tab" class="ui-choice" data-ui-tab="voice" aria-selected="false">語音朗讀</button>
        </div>` : ''}
        <div class="stack" data-ui-panel></div>
      </div>
    `;
    document.body.appendChild(backdrop);
    const panel = backdrop.querySelector('[data-ui-panel]');
    const onKey = e => { if (e.key === 'Escape') close(); };
    const close = () => { backdrop.remove(); document.removeEventListener('keydown', onKey); };

    backdrop.querySelector('[data-ui-close]').addEventListener('click', close);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });
    document.addEventListener('keydown', onKey);
    backdrop.querySelectorAll('[data-ui-tab]').forEach(tab => tab.addEventListener('click', () => {
      backdrop.querySelectorAll('[data-ui-tab]').forEach(t => {
        t.classList.toggle('selected', t === tab);
        t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
      });
      (tab.dataset.uiTab === 'voice' ? renderVoice : renderAppearance)(panel);
    }));
    renderAppearance(panel);
  }

  apply();
  document.addEventListener('click', e => { if (e.target.closest?.('[data-open-settings]')) openModal(); });
  // Keep other tabs and back/forward-cached pages in step
  global.addEventListener('storage', e => { if (e.key === KEY) apply(); });
  global.addEventListener('pageshow', e => { if (e.persisted) apply(); });

  global.MSP2_THEME = { THEMES, getPrefs, setPrefs, reset, apply, openModal, setVoiceContext, deriveCustom, contrast };
})(window);
