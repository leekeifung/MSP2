/**
 * MSP2 Cloud Sync & Offline-First Profile Engine
 * - Offline-first localStorage key: `msp2_profile_lewis-lee-p2`
 * - Cloud config key: `msp2_cloud_config`
 * - First-class Supabase REST sync (`msp2_profiles` table) + Firebase Realtime DB REST
 * - Magic Setup Link (`#cloud_setup=<base64>`) for 1-tap iPhone/iPad pairing
 * - Timestamp-based (`lastReviewedAt`) item merge
 */
(function (global) {
  'use strict';

  const PROFILE_KEY = 'msp2_profile_lewis-lee-p2';
  const CLOUD_CFG_KEY = 'msp2_cloud_config';
  const LAST_SYNC_KEY = 'msp2_last_sync_at';
  const CHANNEL_NAME = 'msp2_sync_channel';

  /**
   * Default built-in Supabase project (`beijing-2026`, table `public.msp2_profiles`).
   * Uses `sb_publishable_...` key which is safe for public browser code and protected by RLS.
   */
  const DEFAULT_SUPABASE_CONFIG = {
    provider: 'supabase',
    url: 'https://shzvpgazefqomqkwvmkj.supabase.co',
    anonKey: 'sb_publishable__lwjQ37MG88wyIbMMne79Q_vryBNLaK',
    table: 'msp2_profiles'
  };

  function buildSupabaseHeaders(apiKey, extraHeaders = {}) {
    const key = String(apiKey || '').trim();
    const headers = Object.assign({}, extraHeaders, { apikey: key });
    if (key.startsWith('eyJ')) {
      headers.Authorization = `Bearer ${key}`;
    }
    return headers;
  }

  const SUPABASE_SETUP_SQL = `-- MSP2 Cloud Sync Table & RLS Policy (Idempotent)
create table if not exists public.msp2_profiles (
  student_id text primary key,
  student_name text,
  grade text,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.msp2_profiles enable row level security;

drop policy if exists "Allow anon read lewis-lee-p2" on public.msp2_profiles;
create policy "Allow anon read lewis-lee-p2"
  on public.msp2_profiles for select
  to anon
  using (student_id = 'lewis-lee-p2');

drop policy if exists "Allow anon insert lewis-lee-p2" on public.msp2_profiles;
create policy "Allow anon insert lewis-lee-p2"
  on public.msp2_profiles for insert
  to anon
  with check (student_id = 'lewis-lee-p2');

drop policy if exists "Allow anon update lewis-lee-p2" on public.msp2_profiles;
create policy "Allow anon update lewis-lee-p2"
  on public.msp2_profiles for update
  to anon
  using (student_id = 'lewis-lee-p2')
  with check (student_id = 'lewis-lee-p2');`;

  const DEFAULT_PROFILE = {
    studentId: 'lewis-lee-p2',
    studentName: '李以諄 (Lewis Lee)',
    grade: 'P2',
    updatedAt: null,
    items: {},
    lessonProgress: {}
  };

  const DEFAULT_CLOUD_CFG = {
    provider: (DEFAULT_SUPABASE_CONFIG.url && DEFAULT_SUPABASE_CONFIG.anonKey) ? 'supabase' : 'local',
    firebaseDbUrl: '',
    firebaseAuth: '',
    supabaseUrl: DEFAULT_SUPABASE_CONFIG.url || '',
    supabaseAnonKey: DEFAULT_SUPABASE_CONFIG.anonKey || ''
  };

  let bc = null;
  try {
    if ('BroadcastChannel' in global) bc = new BroadcastChannel(CHANNEL_NAME);
  } catch (_) {}

  let syncState = 'local';

  function nowIso() { return new Date().toISOString(); }
  function safeParse(str, fb) { try { return str ? JSON.parse(str) : fb; } catch (_) { return fb; } }

  function encodeBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin);
  }

  function decodeBase64Utf8(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function getCloudConfig() {
    const saved = safeParse(localStorage.getItem(CLOUD_CFG_KEY), {});
    const merged = Object.assign({}, DEFAULT_CLOUD_CFG, saved);
    if (!merged.supabaseUrl && DEFAULT_SUPABASE_CONFIG.url) merged.supabaseUrl = DEFAULT_SUPABASE_CONFIG.url;
    if (!merged.supabaseAnonKey && DEFAULT_SUPABASE_CONFIG.anonKey) merged.supabaseAnonKey = DEFAULT_SUPABASE_CONFIG.anonKey;
    if (!merged.supabaseTable) merged.supabaseTable = DEFAULT_SUPABASE_CONFIG.table || 'msp2_profiles';
    return merged;
  }

  function saveCloudConfig(cfg) {
    const merged = Object.assign({}, DEFAULT_CLOUD_CFG, cfg || {});
    localStorage.setItem(CLOUD_CFG_KEY, JSON.stringify(merged));
    updateSyncPill(merged.provider === 'local' ? 'local' : 'synced');
    return merged;
  }

  function createEmptyProfile() {
    return {
      studentId: DEFAULT_PROFILE.studentId,
      studentName: DEFAULT_PROFILE.studentName,
      grade: DEFAULT_PROFILE.grade,
      updatedAt: nowIso(),
      items: {},
      lessonProgress: {}
    };
  }

  function loadProfile() {
    const raw = localStorage.getItem(PROFILE_KEY);
    const parsed = safeParse(raw, null);
    if (!parsed || typeof parsed !== 'object' || !parsed.items) return createEmptyProfile();
    if (!parsed.lessonProgress) parsed.lessonProgress = {};
    return parsed;
  }

  function saveProfile(profile, skipCloudPush) {
    profile.updatedAt = nowIso();
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    if (bc) {
      try { bc.postMessage({ type: 'profile_updated', updatedAt: profile.updatedAt }); } catch (_) {}
    }
    if (!skipCloudPush) pushToCloud(profile).catch(() => {});
    return profile;
  }

  function mergeProfiles(localProf, remoteProf) {
    const merged = Object.assign({}, createEmptyProfile(), localProf);
    merged.items = Object.assign({}, localProf.items || {});
    merged.lessonProgress = Object.assign({}, localProf.lessonProgress || {});

    Object.entries(remoteProf.items || {}).forEach(([id, rItem]) => {
      const lItem = merged.items[id];
      const rTime = new Date(rItem.lastReviewedAt || 0).getTime();
      const lTime = lItem ? new Date(lItem.lastReviewedAt || 0).getTime() : -1;
      if (!lItem || rTime > lTime) merged.items[id] = rItem;
    });

    Object.entries(remoteProf.lessonProgress || {}).forEach(([lid, rProg]) => {
      const lProg = merged.lessonProgress[lid];
      const rTime = new Date(rProg.completedAt || 0).getTime();
      const lTime = lProg ? new Date(lProg.completedAt || 0).getTime() : -1;
      if (!lProg || rTime > lTime) merged.lessonProgress[lid] = rProg;
    });

    merged.updatedAt = nowIso();
    return merged;
  }

  function getSyncState() {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return 'offline';
    return syncState;
  }

  function updateSyncPill(state, customText) {
    syncState = state || syncState;
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const effective = !isOnline ? 'offline' : syncState;
    const labelMap = {
      local: '本機儲存 (未連線雲端)',
      synced: '雲端已同步',
      syncing: '同步中…',
      offline: '離線模式',
      error: '雲端同步失敗'
    };
    const shortMap = {
      local: '本機',
      synced: '雲端',
      syncing: '同步中',
      offline: '離線',
      error: '失敗'
    };
    const stripEmoji = (val) => String(val || '').replace(/^[🟢🟡🔴🔄●•]+\s*/g, '').trim();
    document.querySelectorAll('[data-msp2-sync-pill]').forEach((el) => {
      el.dataset.state = effective;
      const desktopEl = el.querySelector('.sync-text-desktop');
      const mobileEl = el.querySelector('.sync-text-mobile');
      const fullText = stripEmoji(customText || labelMap[effective] || labelMap.local);
      const shortText = stripEmoji(customText || shortMap[effective] || shortMap.local);
      if (desktopEl && mobileEl) {
        desktopEl.textContent = fullText;
        mobileEl.textContent = shortText;
      } else {
        const txt = el.querySelector('[data-sync-text]');
        if (txt) {
          const isCompact = el.dataset.compact === '1';
          txt.textContent = isCompact ? shortText : fullText;
        }
      }
    });
  }

  async function parseSupabaseError(res) {
    let bodyText = '';
    try { bodyText = await res.text(); } catch (_) {}
    const lower = bodyText.toLowerCase();
    if (res.status === 404 || lower.includes('42p01') || lower.includes('does not exist') || lower.includes('could not find the table')) {
      const err = new Error('找不到資料表 msp2_profiles，請點下方「📋 一鍵複製 Supabase 建表 SQL」並在 Supabase SQL Editor 執行。');
      err.code = 'TABLE_MISSING';
      return err;
    }
    if (res.status === 401 || res.status === 403) {
      return new Error(`權限或金鑰錯誤 (HTTP ${res.status})：請檢查 Supabase Anon Key 與 RLS Policy。`);
    }
    return new Error(`Supabase HTTP ${res.status}${bodyText ? ` · ${bodyText.slice(0, 120)}` : ''}`);
  }

  async function pushToCloud(profile) {
    const cfg = getCloudConfig();
    if (cfg.provider === 'local') { updateSyncPill('local'); return { ok: true, mode: 'local' }; }
    if (typeof navigator !== 'undefined' && !navigator.onLine) { updateSyncPill('offline'); return { ok: false, mode: 'offline' }; }

    updateSyncPill('syncing');
    const prof = profile || loadProfile();
    const studentId = prof.studentId || DEFAULT_PROFILE.studentId;

    try {
      if (cfg.provider === 'firebase' && cfg.firebaseDbUrl) {
        const base = cfg.firebaseDbUrl.replace(/\/$/, '');
        const authQ = cfg.firebaseAuth ? `?auth=${encodeURIComponent(cfg.firebaseAuth)}` : '';
        const url = `${base}/msp2_profiles/${encodeURIComponent(studentId)}.json${authQ}`;
        const res = await fetch(url, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(prof)
        });
        if (!res.ok) throw new Error(`Firebase HTTP ${res.status}`);
        localStorage.setItem(LAST_SYNC_KEY, nowIso());
        updateSyncPill('synced');
        return { ok: true, mode: 'firebase' };
      }

      if (cfg.provider === 'supabase' && cfg.supabaseUrl && cfg.supabaseAnonKey) {
        const base = cfg.supabaseUrl.replace(/\/$/, '');
        const table = encodeURIComponent(cfg.supabaseTable || DEFAULT_SUPABASE_CONFIG.table || 'msp2_profiles');
        const url = `${base}/rest/v1/${table}?on_conflict=student_id`;
        const res = await fetch(url, {
          method: 'POST',
          headers: buildSupabaseHeaders(cfg.supabaseAnonKey, {
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=representation'
          }),
          body: JSON.stringify({
            student_id: studentId,
            student_name: prof.studentName || DEFAULT_PROFILE.studentName,
            grade: prof.grade || DEFAULT_PROFILE.grade,
            data: prof,
            updated_at: prof.updatedAt || nowIso()
          })
        });
        if (!res.ok) throw await parseSupabaseError(res);
        localStorage.setItem(LAST_SYNC_KEY, nowIso());
        updateSyncPill('synced');
        return { ok: true, mode: 'supabase' };
      }

      updateSyncPill('local');
      return { ok: false, mode: cfg.provider, reason: 'incomplete_config' };
    } catch (err) {
      updateSyncPill('error');
      throw err;
    }
  }

  async function pullFromCloud() {
    const cfg = getCloudConfig();
    const localProf = loadProfile();
    if (cfg.provider === 'local') { updateSyncPill('local'); return { ok: true, mode: 'local', profile: localProf }; }
    if (typeof navigator !== 'undefined' && !navigator.onLine) { updateSyncPill('offline'); return { ok: false, mode: 'offline', profile: localProf }; }

    updateSyncPill('syncing');
    const studentId = localProf.studentId || DEFAULT_PROFILE.studentId;
    let remoteProf = null;

    try {
      if (cfg.provider === 'firebase' && cfg.firebaseDbUrl) {
        const base = cfg.firebaseDbUrl.replace(/\/$/, '');
        const authQ = cfg.firebaseAuth ? `?auth=${encodeURIComponent(cfg.firebaseAuth)}` : '';
        const url = `${base}/msp2_profiles/${encodeURIComponent(studentId)}.json${authQ}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Firebase HTTP ${res.status}`);
        remoteProf = await res.json();
      } else if (cfg.provider === 'supabase' && cfg.supabaseUrl && cfg.supabaseAnonKey) {
        const base = cfg.supabaseUrl.replace(/\/$/, '');
        const table = encodeURIComponent(cfg.supabaseTable || DEFAULT_SUPABASE_CONFIG.table || 'msp2_profiles');
        const url = `${base}/rest/v1/${table}?student_id=eq.${encodeURIComponent(studentId)}&select=*`;
        const res = await fetch(url, {
          headers: buildSupabaseHeaders(cfg.supabaseAnonKey)
        });
        if (!res.ok) throw await parseSupabaseError(res);
        const rows = await res.json();
        if (rows && rows[0] && rows[0].data) remoteProf = rows[0].data;
      } else {
        updateSyncPill('local');
        return { ok: false, mode: cfg.provider, reason: 'incomplete_config', profile: localProf };
      }

      if (remoteProf && remoteProf.items) {
        const merged = mergeProfiles(localProf, remoteProf);
        saveProfile(merged, true);
        localStorage.setItem(LAST_SYNC_KEY, nowIso());
        updateSyncPill('synced');
        return { ok: true, mode: cfg.provider, profile: merged };
      }

      updateSyncPill('synced');
      return { ok: true, mode: cfg.provider, profile: localProf };
    } catch (err) {
      updateSyncPill('error');
      throw err;
    }
  }

  async function syncNow() {
    await pullFromCloud();
    return pushToCloud(loadProfile());
  }

  function buildMagicSetupLink(cfgOverride) {
    const cfg = cfgOverride || getCloudConfig();
    const payload = {
      provider: cfg.provider || 'supabase',
      supabaseUrl: cfg.supabaseUrl || '',
      supabaseAnonKey: cfg.supabaseAnonKey || '',
      firebaseDbUrl: cfg.firebaseDbUrl || '',
      firebaseAuth: cfg.firebaseAuth || ''
    };
    const encoded = encodeURIComponent(encodeBase64Utf8(JSON.stringify(payload)));
    const baseHref = `${global.location.origin}${global.location.pathname}${global.location.search}`;
    return `${baseHref}#cloud_setup=${encoded}`;
  }

  function processMagicSetupHash() {
    try {
      const hash = global.location.hash || '';
      const match = hash.match(/cloud_setup=([^&]+)/);
      if (!match) return false;
      const jsonStr = decodeBase64Utf8(decodeURIComponent(match[1]));
      const parsed = safeParse(jsonStr, null);
      if (!parsed || typeof parsed !== 'object') return false;
      saveCloudConfig(parsed);
      if (global.history && global.history.replaceState) {
        global.history.replaceState(null, '', global.location.pathname + global.location.search);
      } else {
        global.location.hash = '';
      }
      setTimeout(() => { syncNow().catch(() => {}); }, 250);
      return true;
    } catch (_) {
      return false;
    }
  }

  async function copyTextToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }

  function exportJson() { return JSON.stringify(loadProfile(), null, 2); }

  function exportCsv() {
    const prof = loadProfile();
    const headers = [
      'id', 'subject', 'lessonId', 'lessonTitle', 'itemKey', 'category',
      'prompt', 'conceptTag', 'status', 'mistakes', 'lastWrongAttempt',
      'diagnosticReason', 'teacherNote', 'lastReviewedAt'
    ];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = Object.values(prof.items || {}).map(item => headers.map(h => esc(item[h])).join(','));
    return '\uFEFF' + [headers.join(','), ...rows].join('\n');
  }

  function importJson(jsonText) {
    const parsed = safeParse(jsonText, null);
    if (!parsed || !parsed.items) throw new Error('無效的 MSP2 備份 JSON 檔案');
    const merged = mergeProfiles(loadProfile(), parsed);
    saveProfile(merged);
    return merged;
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function openSettingsModal() {
    const existing = document.getElementById('msp2CloudModal');
    if (existing) existing.remove();

    const cfg = getCloudConfig();
    const modalProvider = cfg.provider === 'local' ? 'supabase' : cfg.provider;
    const lastSync = localStorage.getItem(LAST_SYNC_KEY);
    const backdrop = document.createElement('div');
    backdrop.id = 'msp2CloudModal';
    backdrop.className = 'msp2-modal-backdrop';
    backdrop.innerHTML = `
      <div class="msp2-modal" role="dialog" aria-modal="true" aria-label="雲端同步與備份設定">
        <div class="msp2-modal-head">
          <h2>☁️ Lewis Lee 雲端同步設定</h2>
          <button type="button" class="btn-sm" data-close-modal>✕ 關閉</button>
        </div>
        <div class="pill info">學生：李以諄 (lewis-lee-p2) · 上次同步：${lastSync ? new Date(lastSync).toLocaleString() : '尚未雲端同步'}</div>
        <div class="msp2-field">
          <label for="msp2ProviderSel">同步模式 (Sync Provider)</label>
          <select id="msp2ProviderSel">
            <option value="supabase" ${modalProvider === 'supabase' ? 'selected' : ''}>Supabase (推薦 · 免費跨裝置同步)</option>
            <option value="firebase" ${modalProvider === 'firebase' ? 'selected' : ''}>Firebase Realtime Database (REST)</option>
            <option value="local" ${cfg.provider === 'local' && modalProvider === 'local' ? 'selected' : ''}>僅本機儲存 (不連線雲端)</option>
          </select>
        </div>
        <div id="msp2SupabaseFields" class="stack" ${modalProvider === 'supabase' ? '' : 'hidden'}>
          <div class="msp2-field">
            <label for="msp2SbUrl">Supabase Project URL</label>
            <input id="msp2SbUrl" type="url" placeholder="https://xxxx.supabase.co" value="${cfg.supabaseUrl || ''}">
          </div>
          <div class="msp2-field">
            <label for="msp2SbKey">Supabase Anon Public Key</label>
            <input id="msp2SbKey" type="password" placeholder="eyJ... 或 sb_publishable_..." value="${cfg.supabaseAnonKey || ''}">
          </div>
          <div class="row">
            <button type="button" class="btn-sm" id="msp2CopySqlBtn">📋 一鍵複製 Supabase 建表 SQL</button>
            <button type="button" class="btn-sm" id="msp2CopyMagicBtn">📲 產生跨裝置快速配對連結</button>
          </div>
        </div>
        <div id="msp2FirebaseFields" class="stack" ${modalProvider === 'firebase' ? '' : 'hidden'}>
          <div class="msp2-field">
            <label for="msp2FbUrl">Firebase Realtime DB URL</label>
            <input id="msp2FbUrl" type="url" placeholder="https://your-app-default-rtdb.firebaseio.com" value="${cfg.firebaseDbUrl || ''}">
          </div>
          <div class="msp2-field">
            <label for="msp2FbAuth">Database Secret / Auth Token (選填)</label>
            <input id="msp2FbAuth" type="password" placeholder="Optional auth token" value="${cfg.firebaseAuth || ''}">
          </div>
        </div>
        <div class="row">
          <button type="button" class="btn-primary" data-save-sync>🔌 測試連線並立即同步 (Test & Sync Now)</button>
        </div>
        <div id="msp2CloudMsg" class="feedback-banner" hidden></div>
        <div class="row" style="border-top:1px solid var(--line); padding-top:10px;">
          <button type="button" class="btn-sm" data-export-json>⬇ 匯出 JSON</button>
          <button type="button" class="btn-sm" data-export-csv>📊 匯出 CSV</button>
          <label class="btn btn-sm" style="cursor:pointer;">
            ⬆ 匯入 JSON
            <input type="file" accept=".json,application/json" data-import-json hidden>
          </label>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const providerSel = backdrop.querySelector('#msp2ProviderSel');
    const fbFields = backdrop.querySelector('#msp2FirebaseFields');
    const sbFields = backdrop.querySelector('#msp2SupabaseFields');
    const msgEl = backdrop.querySelector('#msp2CloudMsg');
    const showMsg = (text, type) => {
      msgEl.textContent = text;
      msgEl.className = `feedback-banner ${type || ''}`;
      msgEl.hidden = false;
    };

    providerSel.addEventListener('change', () => {
      fbFields.hidden = providerSel.value !== 'firebase';
      sbFields.hidden = providerSel.value !== 'supabase';
    });
    backdrop.querySelector('[data-close-modal]').addEventListener('click', () => backdrop.remove());
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.remove(); });

    const readFormConfig = () => ({
      provider: providerSel.value,
      firebaseDbUrl: backdrop.querySelector('#msp2FbUrl').value.trim(),
      firebaseAuth: backdrop.querySelector('#msp2FbAuth').value.trim(),
      supabaseUrl: backdrop.querySelector('#msp2SbUrl').value.trim(),
      supabaseAnonKey: backdrop.querySelector('#msp2SbKey').value.trim()
    });

    backdrop.querySelector('#msp2CopySqlBtn').addEventListener('click', async () => {
      try {
        await copyTextToClipboard(SUPABASE_SETUP_SQL);
        showMsg('✔ 已複製 Supabase 建表 SQL！請到 Supabase Dashboard → SQL Editor 貼上並執行 (Run)。', 'ok');
      } catch (_) {
        showMsg('⚠ 無法自動複製，請手動複製 SQL。', 'warn');
      }
    });

    backdrop.querySelector('#msp2CopyMagicBtn').addEventListener('click', async () => {
      const current = readFormConfig();
      if (!current.supabaseUrl || !current.supabaseAnonKey) {
        showMsg('⚠ 請先填寫 Supabase Project URL 及 Anon Key，再產生配對連結。', 'warn');
        return;
      }
      saveCloudConfig(current);
      const link = buildMagicSetupLink(current);
      try {
        await copyTextToClipboard(link);
        showMsg('📲 已複製跨裝置快速配對連結！可用 AirDrop / WhatsApp 傳送到 iPhone / iPad，點開即自動完成連線。', 'ok');
      } catch (_) {
        showMsg(`配對連結：${link}`, 'info');
      }
    });

    backdrop.querySelector('[data-save-sync]').addEventListener('click', async () => {
      const nextCfg = readFormConfig();
      if (nextCfg.provider === 'supabase' && (!nextCfg.supabaseUrl || !nextCfg.supabaseAnonKey)) {
        showMsg('⚠ 請輸入 Supabase Project URL 和 Anon Public Key（或切換為僅本機儲存）。', 'warn');
        return;
      }
      saveCloudConfig(nextCfg);
      if (nextCfg.provider === 'local') {
        showMsg('✔ 已切換為僅本機儲存模式。', 'ok');
        return;
      }
      showMsg('🔄 正在連線並同步雲端資料…', '');
      try {
        await syncNow();
        showMsg('🟢 連線成功！Lewis 的學習紀錄已完成雙向同步。', 'ok');
      } catch (err) {
        showMsg(`⚠ 雲端同步提示：${err.message}`, err.code === 'TABLE_MISSING' ? 'warn' : 'err');
      }
    });

    backdrop.querySelector('[data-export-json]').addEventListener('click', () => {
      downloadFile(`msp2-lewis-lee-${nowIso().slice(0, 10)}.json`, exportJson(), 'application/json');
      showMsg('✔ 已下載 JSON 備份檔案', 'ok');
    });
    backdrop.querySelector('[data-export-csv]').addEventListener('click', () => {
      downloadFile(`msp2-lewis-lee-${nowIso().slice(0, 10)}.csv`, exportCsv(), 'text/csv;charset=utf-8');
      showMsg('✔ 已下載 CSV 學習報告', 'ok');
    });
    backdrop.querySelector('[data-import-json]').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          importJson(String(reader.result || ''));
          showMsg('✔ 已成功匯入並合併學習紀錄！', 'ok');
        } catch (err) {
          showMsg(`✕ 匯入失敗：${err.message}`, 'err');
        }
      };
      reader.readAsText(file);
    });
  }

  function renderSyncPill(container, opts) {
    if (!container) return null;
    const compact = opts && opts.compact ? '1' : '0';
    container.innerHTML = `
      <button type="button" class="sync-pill" data-msp2-sync-pill data-compact="${compact}" data-state="local" title="點擊開啟雲端同步與備份設定">
        <span class="sync-dot" aria-hidden="true"></span>
        <span data-sync-text><span class="sync-text-desktop">本機儲存 (未連線雲端)</span><span class="sync-text-mobile">本機</span></span>
      </button>
    `;
    const btn = container.querySelector('[data-msp2-sync-pill]');
    btn.addEventListener('click', openSettingsModal);
    const cfg = getCloudConfig();
    updateSyncPill(cfg.provider === 'local' ? 'local' : syncState === 'error' ? 'error' : 'synced');
    return btn;
  }

  processMagicSetupHash();

  const initCfg = getCloudConfig();
  if (initCfg.provider !== 'local' && (typeof navigator === 'undefined' || navigator.onLine)) {
    setTimeout(() => { pullFromCloud().catch(() => {}); }, 300);
  }

  global.addEventListener('online', () => updateSyncPill(getCloudConfig().provider === 'local' ? 'local' : 'synced'));
  global.addEventListener('offline', () => updateSyncPill('offline'));

  global.MSP2_CLOUD = {
    PROFILE_KEY, CLOUD_CFG_KEY, DEFAULT_PROFILE,
    loadProfile, saveProfile, mergeProfiles,
    getCloudConfig, saveCloudConfig, pushToCloud, pullFromCloud, syncNow,
    getSyncState, buildMagicSetupLink,
    exportJson, exportCsv, importJson,
    openSettingsModal, renderSyncPill, updateSyncPill,
    onUpdate(cb) {
      if (bc) bc.addEventListener('message', (e) => { if (e.data?.type === 'profile_updated') cb(loadProfile()); });
      global.addEventListener('storage', (e) => { if (e.key === PROFILE_KEY) cb(loadProfile()); });
    }
  };
})(window);

