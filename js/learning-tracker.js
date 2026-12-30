/**
 * MSP2 Learning Tracker Engine for 李以諄 (Lewis Lee · lewis-lee-p2)
 * - Unified IDs: `<subject>:<lessonId>:<itemKey>`
 * - Statuses: `unfamiliar` | `practicing` | `mastered`
 * - One-Tap Word/Concept Chip renderer + `📝 備註` quick note modal
 * - Automatic mistake recorder (`mistakes`, `lastWrongAttempt`, `diagnosticReason`, `conceptTag`, `teacherNote`)
 * - Cross-subject review stats aggregator
 */
(function (global) {
  'use strict';

  const SUBJECTS = {
    chinese: { id: 'chinese', name: '中文', icon: '📖' },
    english: { id: 'english', name: 'English', icon: '🔤' },
    putonghua: { id: 'putonghua', name: '普通話', icon: '🗣️' },
    math: { id: 'math', name: '數學', icon: '🔢' },
    humanities: { id: 'humanities', name: '人文', icon: '🌏' },
    science: { id: 'science', name: '科學', icon: '🔬' },
    christian: { id: 'christian', name: '聖經 / 金句', icon: '✝️' }
  };

  function nowIso() { return new Date().toISOString(); }
  function getStore() {
    if (global.MSP2_CLOUD) return global.MSP2_CLOUD;
    throw new Error('MSP2_CLOUD must be loaded before MSP2_TRACKER');
  }
  function makeItemId(subject, lessonId, itemKey) {
    return `${subject}:${lessonId}:${String(itemKey || '').trim()}`;
  }
  function getItem(subject, lessonId, itemKey) {
    const prof = getStore().loadProfile();
    return prof.items[makeItemId(subject, lessonId, itemKey)] || null;
  }

  function upsertItem(params) {
    if (!params || !params.subject || !params.lessonId || !params.itemKey) return null;
    const cloud = getStore();
    const prof = cloud.loadProfile();
    const id = makeItemId(params.subject, params.lessonId, params.itemKey);
    const existing = prof.items[id] || {
      id,
      subject: params.subject,
      lessonId: params.lessonId,
      lessonTitle: params.lessonTitle || params.lessonId,
      itemKey: params.itemKey,
      category: params.category || 'word',
      prompt: params.prompt || params.itemKey,
      fullContext: params.fullContext || '',
      conceptTag: params.conceptTag || '',
      status: 'unfamiliar',
      mistakes: 0,
      lastWrongAttempt: '',
      diagnosticReason: '',
      teacherNote: '',
      lastReviewedAt: nowIso(),
      createdAt: nowIso()
    };

    ['lessonTitle', 'category', 'prompt', 'fullContext', 'conceptTag', 'lastWrongAttempt', 'diagnosticReason', 'teacherNote'].forEach(f => {
      if (params[f] !== undefined) existing[f] = params[f];
    });
    if (params.status) existing.status = params.status;
    existing.lastReviewedAt = nowIso();
    prof.items[id] = existing;
    cloud.saveProfile(prof);
    return existing;
  }

  function cycleStatus(params) {
    const existing = getItem(params.subject, params.lessonId, params.itemKey);
    const order = ['unfamiliar', 'practicing', 'mastered'];
    let nextStatus = 'unfamiliar';
    if (existing) {
      const idx = order.indexOf(existing.status);
      nextStatus = order[(idx + 1) % order.length];
    }
    return upsertItem(Object.assign({}, params, { status: nextStatus }));
  }

  function setStatus(id, status, extra) {
    const cloud = getStore();
    const prof = cloud.loadProfile();
    if (!prof.items[id]) return null;
    prof.items[id].status = status;
    if (extra && extra.teacherNote !== undefined) prof.items[id].teacherNote = extra.teacherNote;
    prof.items[id].lastReviewedAt = nowIso();
    cloud.saveProfile(prof);
    return prof.items[id];
  }

  function recordMistake(params) {
    const existing = getItem(params.subject, params.lessonId, params.itemKey);
    const mistakes = (existing ? existing.mistakes : 0) + 1;
    const item = upsertItem(Object.assign({}, params, {
      status: 'unfamiliar',
      lastWrongAttempt: params.lastWrongAttempt ?? (existing?.lastWrongAttempt || ''),
      diagnosticReason: params.diagnosticReason ?? (existing?.diagnosticReason || '')
    }));
    if (item) {
      const cloud = getStore();
      const prof = cloud.loadProfile();
      prof.items[item.id].mistakes = mistakes;
      cloud.saveProfile(prof);
      return prof.items[item.id];
    }
    return null;
  }

  function recordCorrect(params) {
    const existing = getItem(params.subject, params.lessonId, params.itemKey);
    const nextStatus = existing && existing.status === 'unfamiliar' ? 'practicing' : 'mastered';
    return upsertItem(Object.assign({}, params, { status: nextStatus }));
  }

  function saveLessonProgress(subject, lessonId, progress) {
    const cloud = getStore();
    const prof = cloud.loadProfile();
    const key = `${subject}:${lessonId}`;
    prof.lessonProgress[key] = Object.assign({}, prof.lessonProgress[key] || {}, progress, { completedAt: nowIso() });
    cloud.saveProfile(prof);
    return prof.lessonProgress[key];
  }

  function openNoteModal(params, onSaved) {
    const existing = getItem(params.subject, params.lessonId, params.itemKey);
    const old = document.getElementById('msp2NoteModal');
    if (old) old.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'msp2NoteModal';
    backdrop.className = 'msp2-modal-backdrop';
    backdrop.innerHTML = `
      <div class="msp2-modal" role="dialog" aria-modal="true" aria-label="家長 / 老師備註">
        <div class="msp2-modal-head">
          <h2>📝 備註：${params.prompt || params.itemKey}</h2>
          <button type="button" class="btn-sm" data-close-note>✕ 關閉</button>
        </div>
        <div class="msp2-field">
          <label for="msp2ConceptInput">概念標籤 (Concept Tag)</label>
          <input id="msp2ConceptInput" type="text" placeholder="例如：Spelling / ea vowel sound" value="${existing?.conceptTag || params.conceptTag || ''}">
        </div>
        <div class="msp2-field">
          <label for="msp2TeacherNoteInput">家長 / 老師備註 (Teacher Note)</label>
          <textarea id="msp2TeacherNoteInput" rows="3" placeholder="記錄 Lewis 唔明嘅原因或溫習提示…">${existing?.teacherNote || ''}</textarea>
        </div>
        <div class="msp2-modal-actions">
          <button type="button" data-close-note>取消</button>
          <button type="button" class="btn-primary" data-save-note>💾 儲存備註</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    backdrop.querySelectorAll('[data-close-note]').forEach(b => b.addEventListener('click', () => backdrop.remove()));
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.remove(); });
    backdrop.querySelector('[data-save-note]').addEventListener('click', () => {
      const updated = upsertItem(Object.assign({}, params, {
        status: existing ? existing.status : 'unfamiliar',
        conceptTag: backdrop.querySelector('#msp2ConceptInput').value.trim(),
        teacherNote: backdrop.querySelector('#msp2TeacherNoteInput').value.trim()
      }));
      backdrop.remove();
      if (onSaved) onSaved(updated);
    });
  }

  function renderChip(container, params) {
    if (!container) return null;
    const item = getItem(params.subject, params.lessonId, params.itemKey);
    const status = item ? item.status : '';
    const iconMap = { unfamiliar: '⚠️', practicing: '🔄', mastered: '✅' };

    const wrap = document.createElement('span');
    wrap.className = 'concept-chip-wrap';
    if (status) wrap.dataset.status = status;

    const chipBtn = document.createElement('button');
    chipBtn.type = 'button';
    chipBtn.className = 'concept-chip';
    chipBtn.textContent = `${status ? iconMap[status] + ' ' : ''}${params.label || params.prompt || params.itemKey}`;

    const noteBtn = document.createElement('button');
    noteBtn.type = 'button';
    noteBtn.className = 'chip-note-btn';
    noteBtn.title = '新增備註';
    noteBtn.textContent = item && item.teacherNote ? '📝*' : '📝';

    const refresh = (updated) => {
      const st = updated ? updated.status : '';
      if (st) wrap.dataset.status = st;
      else delete wrap.dataset.status;
      chipBtn.textContent = `${st ? iconMap[st] + ' ' : ''}${params.label || params.prompt || params.itemKey}`;
      noteBtn.textContent = updated && updated.teacherNote ? '📝*' : '📝';
    };

    chipBtn.addEventListener('click', () => {
      const updated = cycleStatus(params);
      refresh(updated);
      if (params.onChange) params.onChange(updated);
    });

    noteBtn.addEventListener('click', () => {
      openNoteModal(params, (updated) => {
        refresh(updated);
        if (params.onChange) params.onChange(updated);
      });
    });

    wrap.appendChild(chipBtn);
    wrap.appendChild(noteBtn);
    container.appendChild(wrap);
    return wrap;
  }

  function getStats() {
    const prof = getStore().loadProfile();
    const items = Object.values(prof.items || {});
    const bySubject = {};
    Object.keys(SUBJECTS).forEach(k => {
      bySubject[k] = { total: 0, unfamiliar: 0, practicing: 0, mastered: 0, mistakes: 0 };
    });
    items.forEach(it => {
      if (!bySubject[it.subject]) bySubject[it.subject] = { total: 0, unfamiliar: 0, practicing: 0, mastered: 0, mistakes: 0 };
      bySubject[it.subject].total += 1;
      if (it.status === 'unfamiliar') bySubject[it.subject].unfamiliar += 1;
      if (it.status === 'practicing') bySubject[it.subject].practicing += 1;
      if (it.status === 'mastered') bySubject[it.subject].mastered += 1;
      bySubject[it.subject].mistakes += Number(it.mistakes || 0);
    });
    return {
      studentId: prof.studentId,
      studentName: prof.studentName,
      grade: prof.grade,
      updatedAt: prof.updatedAt,
      totalTracked: items.length,
      unfamiliarCount: items.filter(i => i.status === 'unfamiliar').length,
      practicingCount: items.filter(i => i.status === 'practicing').length,
      masteredCount: items.filter(i => i.status === 'mastered').length,
      bySubject
    };
  }

  function getAllItems(filter) {
    const prof = getStore().loadProfile();
    let list = Object.values(prof.items || {});
    if (filter) {
      if (filter.subject && filter.subject !== 'all') list = list.filter(i => i.subject === filter.subject);
      if (filter.status && filter.status !== 'all') list = list.filter(i => i.status === filter.status);
      if (filter.lessonId) list = list.filter(i => i.lessonId === filter.lessonId);
    }
    return list.sort((a, b) => new Date(b.lastReviewedAt || 0) - new Date(a.lastReviewedAt || 0));
  }

  global.MSP2_TRACKER = {
    SUBJECTS, makeItemId, getItem, upsertItem, cycleStatus, setStatus,
    recordMistake, recordCorrect, saveLessonProgress, openNoteModal,
    renderChip, getStats, getAllItems
  };
})(window);
