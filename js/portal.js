/**
 * MSP2 Hub Portal
 * - Subject cards are collapsed by default, with muted lesson counts
 * - 🆕 only for lessons dated within the last NEW_WINDOW_DAYS or later (or `data-new`)
 * - Long lists show the first RECENT_COUNT lessons (lists are ordered newest first)
 * - Quick search across all lessons, including hidden older ones
 *
 * Lesson <li> attributes: data-date="YYYY-MM-DD", data-label="…", data-new, data-level="小一"
 */
(function () {
  'use strict';

  const RECENT_COUNT = 4;
  const NEW_WINDOW_DAYS = 7;
  const cards = Array.from(document.querySelectorAll('.card[data-subject]'));
  const searchInput = document.getElementById('search');
  const toggleAllBtn = document.getElementById('toggleAllBtn');

  function isNew(li) {
    if (li.hasAttribute('data-new')) return true;
    if (!li.dataset.date) return false;
    const [y, m, d] = li.dataset.date.split('-').map(Number);
    const cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - NEW_WINDOW_DAYS);
    return new Date(y, m - 1, d) >= cutoff;
  }

  function addTag(link, className, text) {
    const tag = document.createElement('span');
    tag.className = `tag ${className}`;
    tag.textContent = text;
    link.appendChild(tag);
  }

  function setOpen(card, open) {
    card.classList.toggle('open', open);
    card.querySelector('.card-header').setAttribute('aria-expanded', open ? 'true' : 'false');
    syncToggleAll();
  }

  function syncToggleAll() {
    const allOpen = cards.every(c => c.classList.contains('open'));
    toggleAllBtn.textContent = allOpen ? '▴ 收合全部' : '▾ 展開全部';
  }

  /** Apply search query and the short-list rule to one card. */
  function renderList(card, query) {
    const items = Array.from(card.querySelectorAll('.lesson-list li'));
    const subjectMatch = Boolean(query) && card.dataset.subject.toLowerCase().includes(query);
    let matches = 0;

    items.forEach((li, idx) => {
      let show;
      if (query) {
        show = subjectMatch || `${li.textContent} ${li.dataset.keywords || ''}`.toLowerCase().includes(query);
      } else {
        show = idx < RECENT_COUNT || isNew(li) || card.dataset.showAll === 'true';
      }
      li.hidden = !show;
      if (show) matches += 1;
    });

    const older = items.filter((li, idx) => idx >= RECENT_COUNT && !isNew(li)).length;
    const moreBtn = card.querySelector('.show-more');
    if (moreBtn) {
      const expanded = card.dataset.showAll === 'true';
      moreBtn.hidden = Boolean(query);
      moreBtn.textContent = expanded ? '▴ 收起較早課題' : `▾ 顯示其餘 ${older} 個較早課題`;
      moreBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    }
    card.hidden = Boolean(query) && !subjectMatch && matches === 0;
  }

  cards.forEach(card => {
    const header = card.querySelector('.card-header');
    const items = Array.from(card.querySelectorAll('.lesson-list li'));

    items.forEach(li => {
      const link = li.querySelector('a');
      const { date, label, level } = li.dataset;
      if (isNew(li)) addTag(link, 'tag-new', label ? `🆕 ${label}` : '🆕 新');
      else if (date && label) addTag(link, 'tag-muted', label);
      if (level) addTag(link, 'tag-muted', level);
    });

    const newCount = items.filter(isNew).length;
    const meta = card.querySelector('.card-meta');
    meta.innerHTML = `<span class="count-badge">${items.length ? `${items.length} 課` : '即將推出'}</span>`
      + (newCount ? `<span class="count-badge count-new">🆕 ${newCount} 新</span>` : '');

    if (items.some((li, idx) => idx >= RECENT_COUNT && !isNew(li))) {
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'show-more';
      moreBtn.addEventListener('click', () => {
        card.dataset.showAll = card.dataset.showAll === 'true' ? 'false' : 'true';
        renderList(card, '');
      });
      card.querySelector('.lesson-list').after(moreBtn);
    }

    header.addEventListener('click', () => setOpen(card, !card.classList.contains('open')));
    header.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      header.click();
    });
    setOpen(card, false);
    renderList(card, '');
  });

  toggleAllBtn.addEventListener('click', () => {
    const open = !cards.every(c => c.classList.contains('open'));
    cards.forEach(card => setOpen(card, open));
  });

  // Searching opens matching cards; clearing it restores what was open before
  let openBeforeSearch = null;
  function onSearch() {
    const query = searchInput.value.toLowerCase().trim();
    if (query && !openBeforeSearch) openBeforeSearch = cards.map(c => c.classList.contains('open'));
    cards.forEach((card, i) => {
      renderList(card, query);
      if (query) setOpen(card, !card.hidden);
      else if (openBeforeSearch) setOpen(card, openBeforeSearch[i]);
    });
    if (!query) openBeforeSearch = null;
  }
  searchInput.addEventListener('input', onSearch);
  if (searchInput.value) onSearch();
})();
