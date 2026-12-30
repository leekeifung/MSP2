/**
 * MSP2 Cloud Sync & Offline-First Profile Engine
 * - Offline-first localStorage key: `msp2_profile_lewis-lee-p2`
 * - Cloud config key: `msp2_cloud_config` (never committed to GitHub)
 * - Supports Firebase Realtime DB REST & Supabase REST `fetch()`
 * - Timestamp-based (`lastReviewedAt`) item merge
 * - Cloud Settings Modal UI controller + JSON/CSV export & import
 */
(function (global) {
  'use strict';

  const PROFILE_KEY = 'msp2_profile_lewis-lee-p2';
  const CLOUD_CFG_KEY = 'msp2_cloud_config';
  const LAST_SYNC_KEY = 'msp2_last_sync_at';
  const CHANNEL_NAME = 'msp2_sync_channel';

  const DEFAULT_PROFILE = {
    studentId: 'lewis-lee-p2',
    studentName: '李以諄 (Lewis Lee)',
    grade: 'P2',
    updatedAt: null,
    items: {},
    lessonProgress: {}
  };

  const DEFAULT_CLOUD_CFG = {
    provider: 'local',
    firebaseDbUrl: '',
    firebaseAuth: '',
    supabaseUrl: '',
    supabaseAnonKey: ''
  };

  let bc = null;
  try {
    if ('BroadcastChannel' in global) bc = new BroadcastChannel(CHANNEL_NAME);
  } catch (_) {}

  let syncState = 'local';

  function nowIso() { return new Date().toISOString(); }
  function safeParse(str, fb) { try { return str ? JSON.parse(str) : fb; } catch (_) { return fb; } }

  function getCloudConfig() {
    const saved = safeParse(localStorage.getItem(CLOUD_CFG_KEY), {});
    return Object.assign({}, DEFAULT_CLOUD_CFG, saved);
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

  function updateSyncPill(state, customText) {
    syncState = state || syncState;
    const cfg = getCloudConfig();
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const effective = !isOnline ? 'offline' : syncState;
    const labelMap = {
      local: 'Lewis Lee · 本機離線儲存',
      synced: `Lewis Lee · 雲端已同步 (${cfg.provider})`,
      syncing: 'Lewis Lee · 同步中…',
      offline: 'Lewis Lee · 離線模式',
      error: 'Lewis Lee · 同步失敗'
    };
    document.querySelectorAll('[data-msp2-sync-pill]').forEach(el => {
      el.dataset.state = effective;
      const txt = el.querySelector('[data-sync-text]');
      if (txt) txt.textContent = customText || labelMap[effective] || labelMap.local;
    });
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
        const url = `${base}/rest/v1/msp2_student_records?on_conflict=student_id`;
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': cfg.supabaseAnonKey,
            'Authorization': `Bearer ${cfg.supabaseAnonKey}`,
            'Prefer': 'resolution=merge-duplicates'
          },
          body: JSON.stringify({ student_id: studentId, payload: prof, updated_at: prof.updatedAt })
        });
        if (!res.ok) throw new Error(`Supabase HTTP ${res.status}`);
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
        const url = `${base}/rest/v1/msp2_student_records?student_id=eq.${encodeURIComponent(studentId)}&select=payload`;
        const res = await fetch(url, {
          headers: { 'apikey': cfg.supabaseAnonKey, 'Authorization': `Bearer ${cfg.supabaseAnonKey}` }
        });
        if (!res.ok) throw new Error(`Supabase HTTP ${res.status}`);
        const rows = await res.json();
        if (rows && rows[0] && rows[0].payload) remoteProf = rows[0].payload;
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
    const lastSync = localStorage.getItem(LAST_SYNC_KEY);
    const backdrop = document.createElement('div');
    backdrop.id = 'msp2CloudModal';
    backdrop.className = 'msp2-modal-backdrop';
    backdrop.innerHTML = `
      <div class="msp2-modal" role="dialog" aria-modal="true" aria-label="雲端同步與備份設定">
        <div class="msp2-modal-head">
          <h2>☁️ Lewis Lee 雲端同步與備份設定</h2>
          <button type="button" class="btn-sm" data-close-modal>✕ 關閉</button>
        </div>
        <div class="pill info">學生：李以諄 (lewis-lee-p2) · 上次同步：${lastSync ? new Date(lastSync).toLocaleString() : '尚未雲端同步'}</div>
        <div class="msp2-field">
          <label for="msp2ProviderSel">同步模式 (Sync Provider)</label>
          <select id="msp2ProviderSel">
            <option value="local" ${cfg.provider === 'local' ? 'selected' : ''}>本機離線儲存 (Offline-First LocalStorage)</option>
            <option value="firebase" ${cfg.provider === 'firebase' ? 'selected' : ''}>Firebase Realtime Database (REST)</option>
            <option value="supabase" ${cfg.provider === 'supabase' ? 'selected' : ''}>Supabase (REST)</option>
          </select>
        </div>
        <div id="msp2FirebaseFields" class="stack" ${cfg.provider === 'firebase' ? '' : 'hidden'}>
          <div class="msp2-field">
            <label for="msp2FbUrl">Firebase Realtime DB URL</label>
            <input id="msp2FbUrl" type="url" placeholder="https://your-app-default-rtdb.firebaseio.com" value="${cfg.firebaseDbUrl || ''}">
          </div>
          <div class="msp2-field">
            <label for="msp2FbAuth">Database Secret / Auth Token (選填)</label>
            <input id="msp2FbAuth" type="password" placeholder="Optional auth token" value="${cfg.firebaseAuth || ''}">
          </div>
        </div>
        <div id="msp2SupabaseFields" class="stack" ${cfg.provider === 'supabase' ? '' : 'hidden'}>
          <div class="msp2-field">
            <label for="msp2SbUrl">Supabase Project URL</label>
            <input id="msp2SbUrl" type="url" placeholder="https://xyz.supabase.co" value="${cfg.supabaseUrl || ''}">
          </div>
          <div class="msp2-field">
            <label for="msp2SbKey">Supabase Anon Key</label>
            <input id="msp2SbKey" type="password" placeholder="eyJ..." value="${cfg.supabaseAnonKey || ''}">
          </div>
        </div>
        <div class="row">
          <button type="button" class="btn-primary" data-save-sync>💾 儲存並立即同步 (Sync Now)</button>
          <button type="button" data-export-json>⬇ 匯出 JSON</button>
          <button type="button" data-export-csv>📊 匯出 CSV</button>
          <label class="btn" style="cursor:pointer;">
            ⬆ 匯入 JSON
            <input type="file" accept=".json,application/json" data-import-json hidden>
          </label>
        </div>
        <div id="msp2CloudMsg" class="feedback-banner" hidden></div>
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

    backdrop.querySelector('[data-save-sync]').addEventListener('click', async () => {
      saveCloudConfig({
        provider: providerSel.value,
        firebaseDbUrl: backdrop.querySelector('#msp2FbUrl').value.trim(),
        firebaseAuth: backdrop.querySelector('#msp2FbAuth').value.trim(),
        supabaseUrl: backdrop.querySelector('#msp2SbUrl').value.trim(),
        supabaseAnonKey: backdrop.querySelector('#msp2SbKey').value.trim()
      });
      try {
        await syncNow();
        showMsg('✔ 設定已儲存並完成同步！', 'ok');
      } catch (err) {
        showMsg(`⚠ 已儲存本機設定，但雲端同步失敗：${err.message}`, 'warn');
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

  function renderSyncPill(container) {
    if (!container) return null;
    container.innerHTML = `
      <button type="button" class="sync-pill" data-msp2-sync-pill data-state="local" title="點擊開啟雲端同步與備份設定">
        <span class="sync-dot" aria-hidden="true"></span>
        <span data-sync-text>Lewis Lee · 本機離線儲存</span>
      </button>
    `;
    const btn = container.querySelector('[data-msp2-sync-pill]');
    btn.addEventListener('click', openSettingsModal);
    const cfg = getCloudConfig();
    updateSyncPill(cfg.provider === 'local' ? 'local' : 'synced');
    return btn;
  }

  global.addEventListener('online', () => updateSyncPill(getCloudConfig().provider === 'local' ? 'local' : 'synced'));
  global.addEventListener('offline', () => updateSyncPill('offline'));

  global.MSP2_CLOUD = {
    PROFILE_KEY, CLOUD_CFG_KEY, DEFAULT_PROFILE,
    loadProfile, saveProfile, mergeProfiles,
    getCloudConfig, saveCloudConfig, pushToCloud, pullFromCloud, syncNow,
    exportJson, exportCsv, importJson,
    openSettingsModal, renderSyncPill, updateSyncPill,
    onUpdate(cb) {
      if (bc) bc.addEventListener('message', (e) => { if (e.data?.type === 'profile_updated') cb(loadProfile()); });
      global.addEventListener('storage', (e) => { if (e.key === PROFILE_KEY) cb(loadProfile()); });
    }
  };
})(window);

