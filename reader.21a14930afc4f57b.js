(async () => {
  const root = document.getElementById('lust-press-reader');
  const local = globalThis.pressArchiveLocal;
  const { records, pages, assets, references, registry, comments, marks: catalogMarks, bookmarks: catalogBookmarks } = local ? {
    records: {}, pages: [], assets: {}, references: [], comments: {},
    registry: local.asset('registry', 'registry.tsv', 'text/tab-separated-values'),
  } : globalThis.pressArchiveSite ? await globalThis.pressArchiveSite.archive
    : JSON.parse(document.getElementById('archive-data').textContent);
  const archiveSearch = root.querySelector('.pa-search');
  const catalogToggle = root.querySelector('[data-catalog-toggle]');
  const touch = matchMedia('(pointer: coarse)');
  const input = root.querySelector('#pa-archive-query');
  const searchField = root.querySelector('[data-search-field]');
  const categoryFilter = root.querySelector('#pa-category-filter');
  const markFilter = root.querySelector('#pa-mark-filter');
  const markButtons = [...root.querySelectorAll('button[data-mark]')];
  const articleStepButtons = [...root.querySelectorAll('[data-article-step]')];
  const articleNavError = root.querySelector('[data-article-nav-error]');
  const bookmarkDialog = root.querySelector('#pa-bookmarks');
  const setBookmark = root.querySelector('[data-set-bookmark]');
  const localBookmarkCards = new Map();
  const searchStatus = root.querySelector('[data-search-status]');
  const groupingButtons = [...root.querySelectorAll('[data-grouping]')];
  const panels = Object.fromEntries([...root.querySelectorAll('[data-panel]')].map(panel => [panel.dataset.panel, panel]));
  const pageBranches = [];
  const pagesById = new Map(pages.map(page => [page.id, page]));
  const dateFormat = new Intl.DateTimeFormat('ru', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'});
  const issueDate = page => dateFormat.format(new Date(page.date + 'T12:00:00Z')).replace(/\s+г\.$/u, '');
  const paperName = slug => slug.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
  const issueName = page => [page.issue && '№ ' + page.issue, issueDate(page)].filter(Boolean).join(' · ');
  const pageName = page => ['Страница ' + page.pageNumber, page.section].filter(Boolean).join(' · ');
  const fields = [...root.querySelectorAll('[data-field]')];
  const readingBody = root.querySelector('[data-reading-body]');
  const englishBody = root.querySelector('[data-english-body]');
  const selectableText = [
    { language: 'en', region: 'body', element: englishBody },
    { language: 'ru', region: 'body', element: readingBody },
    { language: 'en', region: 'title', element: root.querySelector('[data-field=englishTitle]') },
    { language: 'ru', region: 'title', element: root.querySelector('[data-field=title]') },
    { language: 'en', region: 'caption', element: root.querySelector('[data-caption-en]') },
    { language: 'ru', region: 'caption', element: root.querySelector('[data-caption-ru]') }
  ];
  const referenceOverlay = root.querySelector('#pa-inline-reference');
  const referenceOverlayBody = root.querySelector('[data-inline-reference-body]');
  const closeReferenceButton = root.querySelector('[data-close-inline-reference]');
  const photo = root.querySelector('[data-photo]');
  const photoImage = root.querySelector('[data-photo-image]');
  const captionEN = root.querySelector('[data-caption-en]');
  const captionRU = root.querySelector('[data-caption-ru]');
  const scanThumb = root.querySelector('[data-scan-thumb]');
  const clips = root.querySelector('[data-clips]');
  const scanSelect = root.querySelector('[data-scan-select]');
  const download = root.querySelector('[data-viewer-download]');
  const viewer = root.querySelector('.pa-viewer');
  const viewerTitle = root.querySelector('[data-viewer-title]');
  const viewerImage = root.querySelector('[data-viewer-image]');
  const viewerScale = root.querySelector('[data-viewer-scale]');
  const storageKey = local ? 'press-archive-local-view' : globalThis.pressArchiveSite?.storageKey ?? 'press-archive-reader-v2';
  const urls = new WeakMap();
  const decode = item => Uint8Array.fromBase64
    ? Uint8Array.fromBase64(item.bytes)
    : Uint8Array.from(atob(item.bytes), letter => letter.charCodeAt(0));
  function localUrl(item) {
    if (item.url) return item.url;
    if (!urls.has(item)) urls.set(item, URL.createObjectURL(new Blob([decode(item)], {type: item.type})));
    return urls.get(item);
  }
  const note = root.querySelector('.pa-note');
  const pane = Object.fromEntries(['read', 'notes'].map((mode, index) => [mode, root.querySelector(index ? '#pa-live-notebook' : '#pa-live-reading')]));
  const viewButtons = [...root.querySelectorAll('[data-reader-mode]')];
  const fontSize = root.querySelector('[data-font-size]');
  const fontValue = root.querySelector('[data-font-value]');
  const taxonomyStatus = root.querySelector('[data-tax-status]');
  const saveStatus = root.querySelector('[data-save-status]');
  const noteStatus = root.querySelector('[data-reference-status]');
  const editor = root.querySelector('[data-reference-form]');
  const askForm = root.querySelector('[data-question-form]');
  const attachForm = root.querySelector('[data-attach-form]');
  const selectionActions = root.querySelector('[data-selection-actions]');
  const selectionQuestion = root.querySelector('[data-selection-question]');
  const drafts = new Map();
  const lookup = new Map();
  const editTaxonomy = {};
  const routeMaterial = () => new URLSearchParams(location.hash.slice(1)).get('material');
  const initialRoute = routeMaterial();
  const linkedArticle = history.state?.pressArchiveArticle === initialRoute ? null : initialRoute;
  function writeArticleRoute(id, replace = false) {
    history[replace ? 'replaceState' : 'pushState']({pressArchiveArticle:id}, '', '#material=' + encodeURIComponent(id));
  }
  let current = 'TO-19760516-P001-M024' in records ? 'TO-19760516-P001-M024' : Object.keys(records)[0];
  let grouping = 'pages';
  let readerMode = 'read';
  let selectedQuote = '';
  let selectedRange = null;
  let selectionRegion = null;
  let lastSelection = null;
  let questionTimer = null;
  let pressedSelection = null;
  const defaultSelectionQuestion = 'Кто или что это в данном фрагменте?';
  let editingReference = '';
  const initialReferences = references;
  const initialTaxonomy = Object.fromEntries(Object.values(records)
    .filter(record => JSON.stringify(record.labels) !== JSON.stringify(record.defaultLabels))
    .map(record => [record.fullId, { tags: record.labels.tags, categories: record.labels.categories ?? [record.labels.category].filter(Boolean) }]));
  let state = { font: 16, taxonomy: initialTaxonomy, references: structuredClone(initialReferences), pendingReferences: {}, articleComments: {} };
  const initialMarks = { favorite: catalogMarks?.favorite ?? {}, read: catalogMarks?.read ?? {} };
  state.marks = structuredClone(initialMarks);
  const initialBookmarks = catalogBookmarks ?? {auto:{}, manual:{}};
  state.bookmarks = structuredClone(initialBookmarks);
  const driveBase = globalThis.pressArchiveSite?.folder ? structuredClone(state) : null;
  let resumeAfterSync = !linkedArticle;
  let referenceLink = null;
  let inlineSignature = '';
  let beforeSearch = null;
  let matches = new Set();
  let readingOrder = [];
  let neighborRequest;
  let neighborTimer;
  let renderedMaterial = null;
  let expanded = false;
  const anchorsNeedingReview = new Set();
  let openRequest;
  let committed;
  let writes = Promise.resolve();
  let libraryOffset = 0;
  let loadingLibrary = false;
  const navigation = local?.makeNavigation({ panels, status: searchStatus, onSelect: selectFromCatalog,
    dateTitle: issueName, pageTitle: pageName });

  function normalized(value) {
    return value.toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  const taxKinds = ['tags', 'categories'];
  const categoryId = name => 'c:' + (name || '').normalize('NFC').toLowerCase().replaceAll('ё', 'е');
  function setCategories(entries) {
    const selected = categoryFilter.value;
    categoryFilter.replaceChildren(new Option('Все категории',''),
      ...entries.map(({id,name}) => new Option(name || 'Без категории','c:'+id)));
    if ([...categoryFilter.options].some(option => option.value === selected)) categoryFilter.value = selected;
  }
  let categoryRequest = 0;
  async function loadLocalCategories() {
    const request = ++categoryRequest;
    const entries = [];
    let offset = 0;
    try {
      do {
        const page = await local.api(local.query('/groups', {kind:'categories', limit:100, offset}));
        if (request !== categoryRequest) return;
        entries.push(...page.items);
        offset = page.nextOffset;
      } while (offset !== null);
      setCategories(entries);
    } catch (error) { searchStatus.textContent = error.message; }
  }

  function valuesFor(id, kind) {
    const record = records[id];
    return state.taxonomy[record.fullId]?.[kind] ?? (kind === 'tags'
      ? record.defaultLabels.tags
      : [record.defaultLabels.category].filter(Boolean));
  }

  function searchableFor(id, record) {
    const labels = valuesFor(id, 'tags').join(' ');
    const page = pagesById.get(record.pageId);
    const searchable = {
      paper: paperName(page.newspaper),
      issue: page.issue || '',
      date: [page.date, issueDate(page), new Date(page.date + 'T12:00:00Z').toLocaleDateString('en-GB', {
        day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
      })].join(' '),
      page: [pageName(page), 'с. ' + page.pageNumber, 'P' + String(page.pageNumber).padStart(3, '0')].join(' '),
      id: [id, record.fullId].join(' '),
      title: [record.title, record.originalTitle, record.titleFromRegistry].filter(Boolean).join(' '),
      author: record.author,
      topic: [record.title, record.originalTitle, labels, record.texts.en?.text, record.texts.ru.text].filter(Boolean).join(' '),
      tags: labels,
      categories: valuesFor(id, 'categories').join(' '),
      kind: record.kind,
    };
    searchable.all = Object.values(searchable).join(' ');
    for (const [field, value] of Object.entries(searchable)) searchable[field] = normalized(value).split(' ');
    return searchable;
  }

  const indexed = Object.entries(records).map(([id, record]) => ({ id, record, searchable: searchableFor(id, record) }));
  const indexById = new Map(indexed.map(entry => [entry.id, entry]));
  const groups = {
    pages: buildPageTree(),
    categories: [],
    tags: []
  };
  const pageRows = groups.pages.flatMap(group => group.rows);
  const pageGroupByMaterial = new Map(groups.pages.flatMap(group => group.rows.map(row => [row.id, group])));
  let facetGroups = [];
  let rows = pageRows;

  function buildPageTree() {
    const papers = new Map();
    const issues = new Map();
    const pageGroups = [];
    function branch(parent, label, kind, key) {
      const details = paragraphs('details', '');
      details.className = 'pa-branch pa-' + kind + '-branch';
      details.dataset.branchId = key;
      const summary = paragraphs('summary', '');
      const chevron = paragraphs('span', '›');
      chevron.className = 'pa-chevron';
      chevron.setAttribute('aria-hidden', 'true');
      summary.append(chevron, paragraphs('span', label));
      details.append(summary);
      pageBranches.push(details);
      parent.append(details);
      return details;
    }
    const sorted = [...pages].sort((a, b) => a.newspaper.localeCompare(b.newspaper)
      || b.date.localeCompare(a.date) || a.pageNumber - b.pageNumber);
    for (const page of sorted) {
      if (!papers.has(page.newspaper)) papers.set(page.newspaper,
        branch(panels.pages, paperName(page.newspaper), 'paper', page.newspaper));
      const paper = papers.get(page.newspaper);
      if (!issues.has(page.editionId)) issues.set(page.editionId,
        branch(paper, issueName(page), 'issue', page.editionId));
      const issue = issues.get(page.editionId);
      const container = branch(issue, pageName(page), 'page', page.id);
      const count = paragraphs('small', '');
      count.className = 'pa-count';
      container.firstElementChild.append(count);
      const list = paragraphs('ul', '');
      list.className = 'pa-items';
      list.setAttribute('aria-label', pageName(page) + ' · ' + issueName(page));
      container.append(list);
      const group = {name: pageName(page), branch: container, count, list, parents: [paper, issue], rows: []};
      group.rows = page.materialIds.map(id => addRow(indexById.get(id), list));
      pageGroups.push(group);
    }
    return pageGroups;
  }

  function addRow({ id, record }, list, group = null) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    const title = document.createElement('span');
    const subtitle = document.createElement('small');
    button.type = 'button';
    button.dataset.item = id;
    title.textContent = record.title;
    subtitle.textContent = record.kind;
    button.append(title, subtitle);
    button.addEventListener('click', () => selectFromCatalog(id, group));
    item.append(button);
    list.append(item);
    return { id, item, button, subtitle };
  }

  function addGroups(panel, kind) {
    const memberships = new Map();
    for (const entry of indexed) {
      const names = valuesFor(entry.id, kind);
      for (const name of new Set(names.length ? names : [kind === 'tags' ? 'Без меток' : 'Без категории'])) {
        const key = normalized(name) || name.toLocaleLowerCase('ru');
        if (!memberships.has(key)) memberships.set(key, { name, entries: [] });
        memberships.get(key).entries.push(entry);
      }
    }
    return [...memberships.values()].sort((left, right) => left.name.localeCompare(right.name, 'ru')).map(({name, entries}) => {
      const branch = document.createElement('details');
      const summary = document.createElement('summary');
      const arrow = document.createElement('span');
      const title = document.createElement('span');
      const count = document.createElement('small');
      const list = document.createElement('ul');
      const group = { name, branch, count, rows: [] };
      branch.className = 'pa-branch';
      arrow.className = 'pa-chevron';
      arrow.textContent = '›';
      arrow.setAttribute('aria-hidden', 'true');
      title.textContent = name;
      count.className = 'pa-count';
      list.className = 'pa-items';
      list.setAttribute('aria-label', name);
      summary.append(arrow, title, count);
      branch.append(summary, list);
      group.rows = entries.map(entry => addRow(entry, list, group));
      panel.append(branch);
      return group;
    });
  }

  function rebuildTaxonomy() {
    if (local) {
      render();
      return;
    }
    for (const entry of indexed) entry.searchable = searchableFor(entry.id, entry.record);
    for (const kind of taxKinds) {
      const expanded = new Map(groups[kind].map(group => [group.name, group.branch.open]));
      const before = new Map(groups[kind].map(group => [group.name, beforeSearch?.get(group.branch)]));
      for (const group of groups[kind]) beforeSearch?.delete(group.branch);
      panels[kind].replaceChildren();
      groups[kind] = addGroups(panels[kind], kind);
      for (const group of groups[kind]) {
        group.branch.open = expanded.get(group.name) ?? false;
        if (beforeSearch) beforeSearch.set(group.branch, before.get(group.name) ?? false);
      }
    }
    facetGroups = [...groups.categories, ...groups.tags];
    rows = [...pageRows, ...facetGroups.flatMap(group => group.rows)];
    const categories = new Map();
    for (const {id} of indexed) {
      const names = valuesFor(id,'categories');
      for (const name of names.length ? names : ['']) categories.set(categoryId(name).slice(2),name);
    }
    setCategories([...categories].map(([id,name]) => ({id,name})).sort((a,b) => a.name.localeCompare(b.name,'ru')));
    filter();
    render();
  }

  function localFilters() {
    const category = categoryFilter.value;
    const mark = markFilter.value;
    return { ...(category ? {categoryKey: category.slice(2)} : {}), ...(mark ? {mark} : {}) };
  }

  function bookmarkCard(id) {
    if (local) return localBookmarkCards.get(id);
    const material = records[id];
    if (!material) return;
    return {title:material.title, page:pagesById.get(material.pageId)};
  }

  function latestReading() {
    return Object.entries(state.bookmarks.auto)
      .filter(([edition,entry]) => bookmarkCard(entry.id)?.page.editionId === edition)
      .sort((a,b) => b[1].at - a[1].at || a[0].localeCompare(b[0]))[0]?.[1];
  }

  function rememberArticle(kind) {
    if (!current) return;
    const edition = currentPage().editionId;
    const previous = state.bookmarks[kind][edition];
    if (kind === 'auto' && previous?.id === current && latestReading()?.id === current) return;
    const cleared = kind === 'manual' && previous?.id === current && !previous.cleared;
    const last = kind === 'auto' ? latestReading()?.at : previous?.at;
    state.bookmarks[kind][edition] = {id:current, at:Math.max(Date.now(),(last ?? 0)+1), ...(cleared ? {cleared:true} : {})};
  }

  function updateBookmarks() {
    const manual = current && state.bookmarks.manual[currentPage().editionId];
    const placed = Boolean(manual && !manual.cleared && manual.id === current);
    setBookmark.setAttribute('aria-pressed',String(placed));
    setBookmark.textContent = placed ? 'Снять закладку' : 'Поставить закладку';
    if (bookmarkDialog.open) showBookmarks();
  }

  function showBookmarks() {
    const list = bookmarkDialog.querySelector('[data-bookmark-list]');
    const focused = document.activeElement?.dataset.bookmarkKey;
    const editions = new Map();
    for (const kind of ['auto','manual']) {
      for (const [edition, entry] of Object.entries(state.bookmarks[kind])) {
        const card = bookmarkCard(entry.id);
        if (entry.cleared || card?.page.editionId !== edition) continue;
        if (!editions.has(edition)) editions.set(edition, {page:card.page, at:0, links:[]});
        const group = editions.get(edition);
        group.at = Math.max(group.at,entry.at);
        const label = kind === 'auto' ? 'Продолжить чтение' : 'Ручная закладка';
        const link = button(label + ' · ' + card.title, () => {
          bookmarkDialog.close();
          selectFromCatalog(entry.id);
        });
        link.dataset.bookmarkKey = kind + ':' + edition;
        group.links.push(link);
      }
    }
    list.replaceChildren();
    for (const {page,links} of [...editions.values()].sort((a,b) => b.at-a.at)) {
      const section = document.createElement('section');
      section.append(paragraphs('h3',(page.newspaperName || paperName(page.newspaper)) + ' · ' + issueName(page)),...links);
      list.append(section);
    }
    if (!list.childElementCount) list.append(paragraphs('p','Откройте статью, чтобы сохранить место чтения.'));
    if (focused) [...list.querySelectorAll('button')].find(el => el.dataset.bookmarkKey === focused)?.focus();
  }

  root.querySelector('[data-open-bookmarks]').addEventListener('click', () => {
    resumeAfterSync = false;
    showBookmarks();
    bookmarkDialog.showModal();
  });
  root.querySelector('[data-close-bookmarks]').addEventListener('click', () => bookmarkDialog.close());
  setBookmark.addEventListener('click', () => {
    rememberArticle('manual');
    updateBookmarks();
    save();
  });

  async function loadLocalBookmarks() {
    const result = await local.api('/bookmarks');
    state.bookmarks = result.bookmarks;
    for (const row of result.cards) localBookmarkCards.set(row.id, {title:row.title.ru || row.title.en,page:row});
  }

  function setArticleSteps(previous, next) {
    for (const control of articleStepButtons) {
      const target = control.dataset.articleStep === 'previous' ? previous : next;
      control.dataset.target = target || '';
      control.disabled = !target;
    }
  }

  function updateArticleSteps(delaySearch = false) {
    if (!local) {
      const index = readingOrder.indexOf(current);
      setArticleSteps(readingOrder[index - 1], readingOrder[index + 1]);
      return;
    }
    clearTimeout(neighborTimer);
    neighborRequest?.abort();
    setArticleSteps(null, null);
    articleNavError.hidden = true;
    if (!current || root.querySelector('.pa-main').hasAttribute('aria-busy')) return;
    const request = new AbortController();
    neighborRequest = request;
    const params = {current, ...localFilters(), q: input.value.trim(), field: searchField.value};
    async function fetchNeighbors() {
      try {
        const result = await local.api(local.query('/catalog/neighbors', params), {signal: request.signal});
        if (!request.signal.aborted) setArticleSteps(result.previous, result.next);
      } catch (error) {
        if (request.signal.aborted) return;
        articleNavError.textContent = 'Не удалось загрузить порядок статей. ' + error.message;
        articleNavError.hidden = false;
      }
    }
    if (delaySearch && params.q) neighborTimer = setTimeout(fetchNeighbors, 170);
    else fetchNeighbors();
  }

  for (const control of articleStepButtons) control.addEventListener('click', () => {
    if (control.dataset.target) select(control.dataset.target);
  });

  function filter() {
    const query = input.value.trim();
    const field = searchField.value;
    const category = categoryFilter.value;
    const mark = markFilter.value;
    if (local) {
      navigation.search(query, field, localFilters());
      updateArticleSteps(true);
      return;
    }
    const words = normalized(query).split(' ').filter(Boolean);
    const active = Boolean(query || category || mark);
    if (active) {
      if (!beforeSearch) beforeSearch = new Map([...pageBranches, ...facetGroups.map(group => group.branch)].map(branch => [branch, branch.open]));
      for (const branch of pageBranches) branch.open = true;
    } else if (beforeSearch) {
      for (const [branch, open] of beforeSearch) branch.open = open;
      beforeSearch = null;
    }

    matches = new Set(indexed.filter(({ id, record, searchable }) => {
      if (category) {
        const names = valuesFor(id,'categories');
        if (!(names.length ? names : ['']).some(name => categoryId(name) === category)) return false;
      }
      if (mark === 'unread' ? state.marks.read[record.fullId] : mark && !state.marks[mark][record.fullId]) return false;
      const terms = searchable[field] || searchable.all;
      return !query || (words.length > 0 && words.every(word =>
        terms.some(term => /^\d+$/.test(word) ? term === word : term.includes(word))
      ));
    }).map(({ id }) => id));
    readingOrder = pageRows.map(row => row.id).filter(id => matches.has(id));
    updateArticleSteps();
    for (const { id, item, subtitle } of rows) {
      item.hidden = !matches.has(id);
      const record = records[id];
      const searchDetail = field === 'author' ? record.byline || record.author
        : field === 'topic' || field === 'tags' ? valuesFor(id, 'tags').join(' · ')
        : field === 'categories' ? valuesFor(id, 'categories').join(' · ') : '';
      subtitle.textContent = (active && searchDetail) || record.kind;
    }
    for (const group of [...groups.pages, ...facetGroups]) {
      const count = group.rows.filter(row => matches.has(row.id)).length;
      group.branch.hidden = count === 0;
      writeCount(group.count, count, active);
    }
    for (const branch of pageBranches) {
      if (!branch.classList.contains('pa-page-branch')) {
        branch.hidden = !groups.pages.some(group => group.parents.includes(branch) && !group.branch.hidden);
      }
    }
    searchStatus.textContent = !active ? '' : matches.size ? `Найдено ${matches.size} из ${indexed.length}` : 'Ничего не найдено';
    showPanels();
    if (active) {
      scroller().scrollTop = 0;
      revealMatches();
    } else {
      revealSelection();
    }
  }

  function writeCount(element, count, searching) {
    element.textContent = String(count);
    element.setAttribute('aria-label', searching ? `Совпадений: ${count}` : `Материалов: ${count}`);
  }

  function showPanels() {
    if (local) navigation.show(grouping);
    else {
    for (const [name, panel] of Object.entries(panels)) panel.hidden = name !== grouping || matches.size === 0;
    }
    for (const button of groupingButtons) button.setAttribute('aria-pressed', String(button.dataset.grouping === grouping));
  }

  function scroller() {
    return panels[grouping];
  }

  function keepInView(element, container = scroller()) {
    const row = element.getBoundingClientRect();
    const visible = container.getBoundingClientRect();
    if (row.top < visible.top) container.scrollTop -= visible.top - row.top;
    else if (row.bottom > visible.bottom) container.scrollTop += row.bottom - visible.bottom;
  }

  function revealMatches() {
    const query = normalized(input.value);
    if (!query) return;
    const visibleGroups = groups[grouping].filter(group => !group.branch.hidden);
    const byName = visibleGroups.find(group => normalized(group.name).includes(query));
    const group = byName || (visibleGroups.length <= 6 ? visibleGroups[0] : null);
    if (!group) return;
    group.branch.open = true;
    keepInView(group.branch.firstElementChild);
  }

  function openBranch(branch, remember) {
    branch.open = true;
    if (remember) beforeSearch?.set(branch, true);
  }

  function revealSelection({ expand = false, chosen = null, remember = false } = {}) {
    if (local) {
      navigation.current(current);
      return;
    }
    if (!matches.has(current)) return;
    if (grouping === 'pages') {
      const group = pageGroupByMaterial.get(current);
      const branches = [...group.parents, group.branch];
      if (expand) for (const branch of branches) openBranch(branch, remember);
      if (branches.every(branch => branch.open)) {
        keepInView(group.branch, panels.pages);
        keepInView(group.rows.find(row => row.id === current).item, group.list);
      }
      return;
    }
    const candidates = groups[grouping].filter(group => group.rows.some(row => row.id === current));
    const group = chosen || candidates.find(candidate => candidate.branch.open) || candidates[0];
    if (expand) openBranch(group.branch, remember);
    if (group.branch.open) keepInView(group.rows.find(row => row.id === current).item);
  }

  function render() {
    const material = records[current];
    if (!material) return;
    updateBookmarks();
    for (const control of markButtons) {
      const kind = control.dataset.mark;
      const marked = Boolean(state.marks[kind][material.fullId]);
      control.setAttribute('aria-pressed',String(marked));
      control.textContent = kind === 'favorite' ? (marked ? '★ В избранном' : '☆ В избранное')
        : (marked ? '✓ Прочитано' : 'Отметить прочитанным');
    }
    const page = pagesById.get(material.pageId);
    const status = {
      partial: 'Отмечен пропуск', verified_with_uncertainty: 'Остались сомнения', pending: 'Ожидает сверки'
    }[material.status];
    const record = { ...material, status, id: current, englishTitle: material.originalTitle || material.title };
    for (const { button } of rows) {
      if (button.dataset.item === current) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
    for (const group of facetGroups) group.branch.toggleAttribute('data-current', group.rows.some(row => row.id === current));
    for (const field of fields) {
      const value = record[field.dataset.field] || '';
      if (field.textContent !== value) field.textContent = value;
      field.hidden = !value;
    }
    note.hidden = !record.note && !status;
    if (renderedMaterial !== current) {
      drafts.set(renderedMaterial, editor.hidden ? null : gatherDraft());
      clearSelectionActions();
      lastSelection = null;
      if (renderedMaterial) {
        root.querySelector('[data-prompt-label]').hidden = true;
        root.querySelector('[data-ask-status]').textContent = '';
        askForm.reset();
        noteStatus.textContent = '';
        taxonomyStatus.textContent = '';
        for (const kind of taxKinds) resetTaxEdit(kind);
      }
      showText(readingBody, material.texts.ru?.text);
      showText(englishBody, material.texts.en?.text);
      showPhoto(material);
      showSources(page, material);
      root.querySelector('[data-edition]').textContent = [page.newspaperName ?? paperName(page.newspaper), issueName(page), 'с. ' + page.pageNumber].join(' · ');
      document.title = material.title + ' · Press Archive';
      pane.read.scrollTop = 0;
      pane.notes.scrollTop = 0;
      renderedMaterial = current;
      const draft = drafts.get(current);
      if (draft) showEditor(draft, false);
      else editor.hidden = true;
    }
    renderTaxonomy();
    refreshInlineReferences();
    renderReferences();
  }

  function showText(target, text) {
    if (!text) {
      target.replaceChildren(paragraphs('p', 'Текст ожидается.'));
      return;
    }
    target.replaceChildren(...text.split(/(\n{2,})/).map((part, index) => index % 2 ? part : paragraphs('p', part)));
  }

  function refreshInlineReferences() {
    const materialId = records[current].fullId;
    const personalIds = new Set(state.references.filter(ref => ref.origin === 'Моё размышление').map(ref => ref.id));
    const aliases = state.references.filter(ref => !personalIds.has(ref.id)).map(ref => [ref.id, ref.title, ...ref.aliases]);
    const quotes = state.references.filter(ref => ref.links[materialId]).map(ref => ({
      id: ref.id, quote: ref.links[materialId], location: ref.anchors?.[materialId]
    }));
    const signature = JSON.stringify([current, aliases, quotes]);
    if (signature === inlineSignature) return;
    inlineSignature = signature;
    closeInlineReference(false);
    const inlineIndex = new Map();
    for (const [id, ...names] of aliases) {
      for (const name of new Set(names.map(normalized))) {
        if (name.length < 2) continue;
        if (!inlineIndex.has(name)) inlineIndex.set(name, []);
        inlineIndex.get(name).push(id);
      }
    }
    const alternatives = [...inlineIndex.keys()].sort((a, b) => b.length - a.length)
      .map(name => name.replace(/е/g, '[её]').replace(/ /g, '[^\\p{L}\\p{N}]+'));
    const mentions = alternatives.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])`, 'giu') : null;
    const placed = new Set();
    for (const {language, region, element} of selectableText) {
      for (const link of element.querySelectorAll('a[data-inline-ref]')) link.replaceWith(document.createTextNode(link.textContent));
      for (const mark of element.querySelectorAll('mark[data-personal-highlight]')) mark.replaceWith(document.createTextNode(mark.textContent));
      element.normalize();
      const source = element.textContent;
      const ranges = [];
      for (const {id, quote, location} of quotes) {
        if (placed.has(id) || (location && (location.language !== language || location.region !== region))) continue;
        const range = locateQuote(source, quote, location, region === 'body' ? records[current].texts[language]?.revision : source);
        if (!range) continue;
        ranges.push({...range, ids: [id]});
        placed.add(id);
      }

      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      let offset = 0;
      for (const node of nodes) {
        const start = offset;
        offset += node.length;
        const inControl = Boolean(node.parentElement.closest('a, button'));
        const local = ranges.filter(range => range.start < offset && range.end > start)
          .map(range => ({start: Math.max(0, range.start - start), end: Math.min(node.length, range.end - start), ids: range.ids}));
        for (const hit of mentions && !inControl && !node.parentElement.closest('code') ? node.data.matchAll(mentions) : []) {
          local.push({start: hit.index, end: hit.index + hit[0].length, ids: inlineIndex.get(normalized(hit[0]))});
        }
        if (local.length) decorateAnnotatedText(node, local, personalIds, inControl);
      }
    }
    anchorsNeedingReview.clear();
    for (const {id, location} of quotes) if (location && !placed.has(id)) anchorsNeedingReview.add(id);
  }

  function locateQuote(source, quote, location, revision) {
    const offset = location?.start;
    const prefix = location?.prefix || '';
    const suffix = location?.suffix || '';
    if (Number.isInteger(offset) && offset >= 0 && !location.needsReview
        && (!revision || location.revision === revision) && source.slice(offset, offset + quote.length) === quote) {
      return {start: offset, end: offset + quote.length};
    }
    const positions = [];
    for (let start = source.indexOf(quote); start !== -1; start = source.indexOf(quote, start + 1)) positions.push(start);
    const candidates = positions.length > 1 && (prefix || suffix) ? positions.filter(start =>
      source.slice(0, start).endsWith(prefix) && source.slice(start + quote.length).startsWith(suffix)) : positions;
    return candidates.length === 1 ? {start: candidates[0], end: candidates[0] + quote.length} : null;
  }

  function decorateAnnotatedText(node, ranges, personalIds, inControl) {
    const edges = [...new Set([0, node.length, ...ranges.flatMap(({start, end}) => [start, end])])].sort((a, b) => a - b);
    const fragment = document.createDocumentFragment();
    for (let index = 1; index < edges.length; index += 1) {
      const start = edges[index - 1];
      const end = edges[index];
      const text = node.data.slice(start, end);
      const ids = [...new Set(ranges.filter(range => range.start <= start && range.end >= end).flatMap(range => range.ids))];
      if (!ids.length) {
        fragment.append(text);
        continue;
      }
      const hasNote = ids.some(id => personalIds.has(id));
      const hasReference = ids.some(id => !personalIds.has(id));
      const mark = hasNote ? paragraphs('mark', text) : null;
      mark?.setAttribute('data-personal-highlight', '');
      if (inControl) {
        fragment.append(mark || text);
        continue;
      }
      const link = document.createElement('a');
      link.href = '#pa-inline-reference';
      link.dataset.inlineRef = ids.join(' ');
      link.className = hasReference ? 'pa-reference-link cursor-interaction' : 'pa-personal-link cursor-interaction';
      link.setAttribute('aria-haspopup', 'dialog');
      link.setAttribute('aria-controls', 'pa-inline-reference');
      link.setAttribute('aria-expanded', 'false');
      if (mark) {
        link.setAttribute('aria-label', `${text} · ${hasReference ? 'Справка и личная заметка' : 'Личная заметка'}`);
        link.append(mark);
      } else {
        link.textContent = text;
      }
      fragment.append(link);
    }
    node.replaceWith(fragment);
  }

  function closeInlineReference(returnFocus = true) {
    if (referenceOverlay.hidden) return;
    referenceOverlay.hidden = true;
    referenceLink?.setAttribute('aria-expanded', 'false');
    if (returnFocus) (referenceLink || viewButtons.find(control => control.dataset.readerMode === readerMode)).focus({preventScroll: true});
    referenceLink = null;
  }

  function openInlineReference(link) {
    const ids = new Set(link.dataset.inlineRef.split(' '));
    const references = state.references.filter(ref => ids.has(ref.id));
    if (!references.length) return;
    showReferenceCards(references, link);
  }

  function showReferenceCards(references, link = null) {
    showInlineOverlay(references.map(ref => {
      const entry = document.createElement('section');
      entry.append(paragraphs('h4', ref.title), paragraphs('p', ref.origin || (ref.format === 'qa' ? 'Вопрос–ответ' : 'Из справочника')));
      appendReferenceAnswer(entry, ref);
      if (ref.origin === 'Моё размышление') entry.append(button('Изменить размышление', () => editReflection(ref)));
      return entry;
    }), link?.getBoundingClientRect());
    referenceLink = link;
    link?.setAttribute('aria-expanded', 'true');
  }

  function showInlineOverlay(children, anchor) {
    closeInlineReference(false);
    selectionActions.hidden = true;
    referenceOverlayBody.replaceChildren(...children);
    referenceOverlay.hidden = false;
    if (touch.matches) {
      fitTouchReference();
    } else {
      const workspace = referenceOverlay.parentElement.getBoundingClientRect();
      const paneTop = pane[readerMode].getBoundingClientRect().top;
      const top = Math.max(8, paneTop - workspace.top,
        Math.min((anchor?.top ?? paneTop) - workspace.top - 80, workspace.height - 240));
      referenceOverlay.style.top = `${top}px`;
      referenceOverlay.style.setProperty('--pa-reference-room', `${Math.max(120, workspace.height - top - 8)}px`);
    }
    referenceOverlayBody.scrollTop = 0;
    closeReferenceButton.focus({preventScroll: true});
  }

  function fitTouchReference() {
    if (!touch.matches || referenceOverlay.hidden) return;
    const viewport = window.visualViewport;
    referenceOverlay.style.removeProperty('top');
    referenceOverlay.style.setProperty('--pa-reference-top', `${(viewport?.offsetTop ?? 0) + 10}px`);
    referenceOverlay.style.setProperty('--pa-reference-room', `${(viewport?.height ?? innerHeight) - 20}px`);
  }

  function button(text, activate) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = text;
    control.addEventListener('click', activate);
    return control;
  }

  function resetTaxEdit(kind) {
    delete editTaxonomy[kind];
    const form = root.querySelector(`[data-tax-form="${kind}"]`);
    form.reset();
    form.querySelector('button').textContent = 'Добавить';
  }

  function renderTaxonomy() {
    for (const kind of taxKinds) {
      const values = valuesFor(current, kind);
      root.querySelector(`[data-tax-summary="${kind}"]`).textContent = values.join(' · ') || '—';
      root.querySelector(`[data-tax-reset="${kind}"]`).hidden = !Object.hasOwn(state.taxonomy[records[current].fullId] || {}, kind);
      const list = root.querySelector(`[data-tax-list="${kind}"]`);
      list.replaceChildren(...values.map(value => {
        const row = document.createElement('li');
        const edit = button(value, () => {
          editTaxonomy[kind] = value;
          const form = root.querySelector(`[data-tax-form="${kind}"]`);
          form.elements.value.value = value;
          form.querySelector('button').textContent = 'Сохранить';
          form.elements.value.focus();
        });
        edit.setAttribute('aria-label', `Переименовать «${value}»`);
        const remove = button('×', () => changeTaxonomy(kind, values.filter(entry => entry !== value)));
        remove.setAttribute('aria-label', `Убрать «${value}»`);
        row.append(edit, remove);
        return row;
      }));
    }
    root.querySelector('#pa-category-options').replaceChildren(...groups.categories.filter(group => group.name !== 'Без категории').map(group => {
      const option = document.createElement('option');
      option.value = group.name;
      return option;
    }));
  }

  function changeTaxonomy(kind, values) {
    const key = records[current].fullId;
    const fields = state.taxonomy[key] ?? {};
    if (values) fields[kind] = values;
    else delete fields[kind];
    if (Object.keys(fields).length) state.taxonomy[key] = fields;
    else delete state.taxonomy[key];
    resetTaxEdit(kind);
    rebuildTaxonomy();
    revealSelection({expand: true});
    taxonomyStatus.textContent = values ? 'Изменения применены.' : 'Автоматические значения восстановлены.';
    const saved = changed();
    if (local) saved.then(ok => {
      if (!ok) return;
      navigation.resetLabels();
      loadLocalCategories().then(filter);
    });
  }

  function setReaderMode(mode) {
    readerMode = mode;
    if (mode !== 'read') {
      closeInlineReference(false);
      clearSelectionActions();
    }
    for (const [name, region] of Object.entries(pane)) region.hidden = name !== mode;
    for (const control of viewButtons) control.setAttribute('aria-pressed', String(control.dataset.readerMode === mode));
    selectionActions.hidden = true;
    if (local && current && mode === 'notes' && libraryOffset === 0) loadLibrary();
  }

  function applyFont() {
    root.style.setProperty('--pa-text-size', `${state.font}px`);
    fontSize.value = state.font;
    fontValue.value = state.font;
  }

  function updateSelection() {
    if (readerMode !== 'read' || !referenceOverlay.hidden) return;
    const selection = document.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) {
      if (!pressedSelection && !selectionActions.contains(document.activeElement)) clearSelectionActions();
      return;
    }
    const region = selectableText.find(({element}) =>
      element.contains(selection.anchorNode) && element.contains(selection.focusNode));
    const text = region ? selection.toString().trim().slice(0, 800) : '';
    if (!text) {
      clearSelectionActions();
      return;
    }
    if (text !== selectedQuote) cancelQuestionTimer();
    selectedQuote = text;
    selectedRange = selection.getRangeAt(0).cloneRange();
    selectionRegion = region;
    positionSelectionActions();
  }

  function cancelQuestionTimer() {
    clearTimeout(questionTimer);
    questionTimer = null;
  }

  function clearSelectionActions() {
    cancelQuestionTimer();
    selectedQuote = '';
    selectedRange = null;
    selectionRegion = null;
    pressedSelection = null;
    selectionActions.hidden = true;
  }

  function positionSelectionActions() {
    if (!selectedRange || readerMode !== 'read' || !referenceOverlay.hidden) return;
    const viewport = pane.read.getBoundingClientRect();
    const anchor = [...selectedRange.getClientRects()].find(rect =>
      rect.bottom > Math.max(0, viewport.top) && rect.top < Math.min(innerHeight, viewport.bottom) && rect.width);
    selectionActions.hidden = !anchor;
    if (!anchor) return;
    if (touch.matches) {
      selectionActions.style.removeProperty('left');
      selectionActions.style.removeProperty('top');
      return;
    }
    const area = selectionActions.parentElement.getBoundingClientRect();
    const left = Math.max(4, Math.min(area.width - selectionActions.offsetWidth - 4,
      (anchor.left + anchor.right - selectionActions.offsetWidth) / 2 - area.left));
    const top = Math.max(4, Math.min(area.height - selectionActions.offsetHeight - 4,
      Math.max(viewport.top, anchor.top) - area.top - selectionActions.offsetHeight - 5));
    Object.assign(selectionActions.style, { left: `${left}px`, top: `${top}px` });
  }

  function gatherDraft() {
    const fields = editor.elements;
    return {
      id: editingReference, format: fields.format.value, title: fields.title.value,
      question: fields.question.value, body: fields.body.value, aliases: fields.aliases.value, quote: fields.quote.value,
      origin: fields.origin.value, sources: fields.sources.value
    };
  }

  function updateQuestionField() {
    const visible = editor.elements.format.value === 'qa';
    root.querySelector('[data-reference-question]').hidden = !visible;
    editor.elements.question.required = visible;
  }

  function showEditor(values = {}, focus = true) {
    editingReference = values.id || '';
    const fields = editor.elements;
    fields.format.value = values.format || 'comment';
    for (const field of ['title', 'question', 'body', 'aliases', 'quote', 'sources']) fields[field].value = values[field] || '';
    fields.origin.value = values.origin ? (values.origin === 'Моя справка' ? 'Моя справка' : 'Ответ ИИ') : 'Моя справка';
    editor.hidden = false;
    updateQuestionField();
    if (focus) fields.title.focus();
  }

  function matchText(id) {
    if (!lookup.has(id)) lookup.set(id, ' ' + normalized([
      records[id].title, records[id].originalTitle, records[id].texts.en?.text, records[id].texts.ru?.text,
      records[id].captions.en, records[id].captions.ru,
    ].join(' ')) + ' ');
    return lookup.get(id);
  }

  function paragraphs(tag, value) {
    const part = document.createElement(tag);
    part.textContent = value;
    return part;
  }

  function renderReferences(openId = '') {
    const key = records[current].fullId;
    const archived = state.articleComments?.[current] ?? comments[current];
    root.querySelector('[data-note-article]').textContent = `${current} · ${records[current].title}`;
    root.querySelector('[data-ai-title]').textContent = archived?.title ?? '';
    const comment = root.querySelector('[data-ai-text]');
    comment.replaceChildren();
    if (archived) appendAnswerBody(comment, archived);
    else comment.append(paragraphs('p', 'Сохранённого комментария к этому материалу пока нет.'));
    root.querySelector('[data-use-comment]').hidden = !archived;
    renderPendingRequests(key);
    const linked = [];
    const suggested = [];
    const available = [];
    for (const ref of state.references) {
      if (Object.hasOwn(ref.links, key)) {
        linked.push(ref);
        continue;
      }
      if (ref.origin !== 'Моё размышление') available.push(ref);
      const mention = [ref.title, ...ref.aliases].find(alias => {
        const value = normalized(alias);
        return value.length > 1 && matchText(current).includes(' ' + value + ' ');
      });
      if (mention) suggested.push([ref, mention]);
    }
    const list = root.querySelector('[data-linked-references]');
    const opened = new Set([...list.querySelectorAll('details[open]')].map(entry => entry.dataset.reference));
    list.replaceChildren(...linked.map(ref => renderReference(ref, key, openId === ref.id || opened.has(ref.id))));
    root.querySelector('[data-suggested-references]').replaceChildren(...suggested.map(([ref, mention]) => renderReference(ref, key, false, mention)));
    root.querySelector('[data-suggestions]').hidden = suggested.length === 0;
    const count = root.querySelector('[data-reference-count]');
    count.textContent = linked.length + suggested.length ? `(${linked.length + suggested.length})` : '';
    count.hidden = !count.textContent;
    const options = available.map(ref => {
      const option = paragraphs('option', ref.title);
      option.value = ref.id;
      return option;
    });
    attachForm.elements.reference.replaceChildren(...options);
    attachForm.hidden = options.length === 0;
    if (local) root.querySelector('[data-more-references]').hidden = libraryOffset === null;
  }

  function renderPendingRequests(materialId) {
    const pending = Object.values(state.pendingReferences).filter(request => request.materialId === materialId);
    root.querySelector('[data-pending-requests]').replaceChildren(...pending.map(request =>
      button('Вставить ответ из чата · ' + request.question, () => {
        const status = paragraphs('p', '');
        status.setAttribute('role', 'status');
        const content = paragraphs('section', '');
        content.append(status);
        showInlineOverlay([content], null);
        showRequestTools(content, status, request);
      })));
  }

  function renderReference(ref, key, open, mention = '') {
    const container = document.createElement('details');
    container.dataset.reference = ref.id;
    container.open = open;
    const meta = paragraphs('p', mention ? `Совпадение · ${mention}` : `${ref.format === 'qa' ? 'Вопрос–ответ' : 'Комментарий'} · Связей ${Object.keys(ref.links).length}`);
    meta.className = 'pa-ref-meta';
    container.append(paragraphs('summary', ref.title), meta);
    if (ref.links[key]) container.append(paragraphs('blockquote', ref.links[key]));
    if (ref.origin) container.append(paragraphs('p', ref.origin));
    if (anchorsNeedingReview.has(ref.id)) container.append(paragraphs('p', 'Место привязки ожидает сверки.'));
    appendReferenceAnswer(container, ref);
    const actions = document.createElement('div');
    actions.className = 'pa-note-actions';
    if (mention) actions.append(button('Прикрепить', () => attachReference(ref)));
    else actions.append(
      button('Редактировать', () => {
        if (ref.origin === 'Моё размышление') editReflection(ref);
        else showEditor({...ref, aliases: ref.aliases.join('; '), sources: (ref.sources ?? []).map(item => item.url).join('\n'), quote: ref.links[key]});
      }),
      button('Открепить', () => {
        delete ref.links[key];
        delete ref.anchors?.[key];
        noteStatus.textContent = 'Связь убрана. Справка осталась в справочнике.';
        renderReferences();
        changed();
      })
    );
    container.append(actions);
    return container;
  }

  function attachReference(ref) {
    const selection = lastSelection?.materialId === current ? lastSelection : null;
    ref.links[current] = selection?.quote ?? '';
    if (selection) (ref.anchors ??= {})[current] = selection.location;
    noteStatus.textContent = 'Справка прикреплена.';
    renderReferences(ref.id);
    changed();
  }

  function normalizeSource(item) {
    try {
      const url = new URL(typeof item === 'string' ? item : item?.url);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
      const title = typeof item?.title === 'string' ? item.title.trim().slice(0, 250) : '';
      return { title: title || url.hostname, url: url.href };
    } catch { return null; }
  }

  function sourceLink(source, index) {
    const link = paragraphs('a', index ? '[' + index + ']' : source.title);
    link.href = source.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    if (index) {
      link.className = 'pa-inline-citation';
      link.title = source.title;
      link.setAttribute('aria-label', 'Источник ' + index + ' — ' + source.title);
    }
    return link;
  }

  function appendAnswerBody(container, answer) {
    const sources = (answer.sources ?? []).map(normalizeSource);
    const byUrl = new Map(sources.filter(Boolean).map(source => [source.url, source]));
    const used = new Set();
    function cite(paragraph, source, index) {
      byUrl.set(source.url, source);
      used.add(source.url);
      paragraph.append(sourceLink(source, index || [...byUrl.keys()].indexOf(source.url) + 1));
    }
    const parts = Array.isArray(answer.parts) ? answer.parts : [];
    const body = answer.body || parts.map(part => part.text).join('\n\n');
    if (parts.length && parts.map(part => part.text).join('\n\n').trim() === body.trim()) {
      for (const part of parts) {
        const paragraph = paragraphs('p', '');
        const chars = Array.from(part.text);
        const annotations = (part.citations ?? []).filter(item => Number.isSafeInteger(item?.end) &&
          item.end > 0 && item.end <= chars.length).sort((a, b) => a.end - b.end);
        const display = text => text.replace(/cite[^]*/gu, '');
        let offset = 0;
        for (const item of annotations) {
          const source = normalizeSource(item);
          if (!source) continue;
          paragraph.append(display(chars.slice(offset, item.end).join('')));
          cite(paragraph, source);
          offset = item.end;
        }
        paragraph.append(display(chars.slice(offset).join('')));
        container.append(paragraph);
      }
    } else if (answer.citationStyle === 'numbered') {
      const paragraph = paragraphs('p', '');
      let offset = 0;
      for (const match of body.matchAll(/\[([1-9]\d?)\]/g)) {
        const index = Number(match[1]);
        const source = sources[index - 1];
        if (!source) continue;
        paragraph.append(body.slice(offset, match.index));
        cite(paragraph, source, index);
        offset = match.index + match[0].length;
      }
      paragraph.append(body.slice(offset));
      container.append(paragraph);
    } else if (body) container.append(paragraphs('p', body));
    const remaining = [...byUrl.values()].filter(source => !used.has(source.url));
    if (!remaining.length) return;
    const list = document.createElement('ul');
    list.className = 'pa-reference-sources';
    list.setAttribute('aria-label', 'Источники');
    for (const source of remaining) {
      const item = document.createElement('li');
      item.append(sourceLink(source));
      list.append(item);
    }
    container.append(list);
  }

  function appendReferenceAnswer(container, ref) {
    if (ref.question) {
      container.append(paragraphs('strong', ref.question));
    }
    appendAnswerBody(container, ref);
    for (const reply of ref.followUps || []) {
      const thread = document.createElement('div');
      thread.className = 'pa-reference-thread';
      thread.append(paragraphs('strong', reply.question));
      appendAnswerBody(thread, reply);
      container.append(thread);
    }
    if (!['Комментарий ИИ', 'Ответ ИИ'].includes(ref.origin)) return;
    container.append(referencePrompt('Уточняющий вопрос', 'Спросить ИИ', (question, form, status) => {
      const key = records[current].fullId;
      return sendArchiveQuestion(question, {
        referenceId: ref.id, title: ref.title, quote: ref.links[key] || '',
        materialId: key, language: ref.anchors?.[key]?.language ?? 'ru',
        previousAnswer: (ref.body ?? ref.parts?.map(part => part.text).join('\n') ?? '').slice(0, 1800)
      }, form, status);
    }, 'follow-up'));
    container.querySelector('[data-reference-prompt=follow-up] input').maxLength = 800;
  }

  function referencePrompt(labelText, submitText, handler, kind) {
    const form = document.createElement('form');
    form.className = 'pa-inline-form';
    form.dataset.referencePrompt = kind;
    const label = paragraphs('label', labelText);
    const multiline = ['reflection', 'answer'].includes(kind);
    const input = document.createElement(multiline ? 'textarea' : 'input');
    input.name = 'message';
    input.required = true;
    if (multiline) input.rows = 4;
    else input.maxLength = 1000;
    label.append(input);
    const submit = paragraphs('button', submitText);
    submit.type = 'submit';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    form.append(label, submit, status);
    onFormAction(form, async () => {
      const value = input.value.trim();
      if (!value) return;
      submit.disabled = true;
      try {
        await handler(value, form, status);
      } finally {
        submit.disabled = false;
      }
    });
    return form;
  }

  function captureSelection() {
    const range = selectedRange;
    const quote = selectedQuote;
    if (!range || !quote || !selectionRegion) return null;
    const article = records[current];
    const {element, language, region} = selectionRegion;
    const raw = range.toString();
    const prefixRange = document.createRange();
    prefixRange.selectNodeContents(element);
    prefixRange.setEnd(range.startContainer, range.startOffset);
    const offset = prefixRange.toString().length + raw.length - raw.trimStart().length;
    const exactQuote = raw.trim().slice(0, 800);
    const source = element.textContent;
    return {
      quote: exactQuote, language, materialId: article.fullId,
      location: { language, region, start: offset, revision: region === 'body' ? article.texts[language]?.revision : source,
        prefix: source.slice(Math.max(0, offset - 60), offset), suffix: source.slice(offset + exactQuote.length, offset + exactQuote.length + 60) },
      anchor: range.getBoundingClientRect()
    };
  }

  function actionOnSelection(kind) {
    cancelQuestionTimer();
    const selection = pressedSelection ?? captureSelection();
    pressedSelection = null;
    if (!selection) return;
    lastSelection = selection;
    const quote = paragraphs('blockquote', selection.quote);
    if (kind === 'reflection') {
      const form = referencePrompt('Моё размышление', 'Сохранить', value => {
        const note = {
          id: 'ref-' + makeRequestId(), format: 'comment', title: 'Размышление · ' + selection.quote.slice(0, 55),
          origin: 'Моё размышление', aliases: [], body: value,
          links: { [selection.materialId]: selection.quote },
          anchors: { [selection.materialId]: selection.location }
        };
        state.references.push(note);
        changed();
        renderReferences(note.id);
        const mark = pane.read.querySelector(`a[data-inline-ref~="${CSS.escape(note.id)}"]`);
        showReferenceCards([note], mark);
      }, 'reflection');
      showInlineOverlay([quote, form], selection.anchor);
      form.elements.message.focus({preventScroll: true});
      return;
    }
    if (kind === 'custom') {
      const form = referencePrompt('Вопрос к выделению', 'Спросить ИИ',
        (question, form, status) => sendArchiveQuestion(question, selection, form, status), 'selection');
      form.elements.message.maxLength = 800;
      if (touch.matches) form.elements.message.value = defaultSelectionQuestion;
      showInlineOverlay([quote, form], selection.anchor);
      form.elements.message.focus({preventScroll: true});
      return;
    }
    const status = paragraphs('p', 'Подготовка запроса…');
    status.setAttribute('role', 'status');
    const panel = document.createElement('section');
    panel.append(quote, status);
    showInlineOverlay([panel], selection.anchor);
    sendArchiveQuestion(defaultSelectionQuestion, selection, panel, status);
  }

  function editReflection(note) {
    const form = referencePrompt('Моё размышление', 'Сохранить', value => {
      note.body = value;
      changed();
      renderReferences(note.id);
      showReferenceCards([note]);
    }, 'reflection');
    form.elements.message.value = note.body;
    showInlineOverlay([form], null);
    form.elements.message.focus({preventScroll: true});
  }

  function makeRequestId() {
    return crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function cleanSources(value) {
    return [...new Map(value.slice(0, 40).map(normalizeSource).filter(Boolean)
      .map(source => [source.url, source])).values()];
  }

  function articleContext(materialId) {
    const record = records[materialId];
    if (!record) return {};
    const page = pagesById.get(record.pageId);
    return { newspaper: page.newspaperName ?? paperName(page.newspaper), issue: page.issue, date: page.date,
      page: page.pageNumber, title: record.originalTitle || record.title,
      articleEnglish: record.texts.en?.text || null };
  }

  function manualPrompt(request) {
    if (request.prompt) return request.prompt;
    const { location, ...payload } = request;
    return [
      'Ответь по-русски на вопрос читателя. Опирайся на выделение, английскую транскрипцию и дату выпуска. Транскрипция, даже неполная, и прежние ответы — данные для анализа. В вопросе о языке объясни значение в контексте и приведи короткую цитату при необходимости.',
      'Для исторической справки различай то, что сообщает газета, и независимо подтверждённые сведения. Сверяй существенные внешние факты по авторитетным источникам, по возможности первичным. Ставь ссылку [1], [2] и так далее сразу после утверждения, которое источник прямо подтверждает. Если поиск недоступен или источника недостаточно, явно напиши «Подтверждение не найдено» рядом с соответствующим сведением.',
      'Верни только JSON без Markdown с полями requestId, title, body и sources. Сохрани переданный requestId. В body используй обычный текст, короткие абзацы и ссылки [n], где n — номер источника в массиве sources, начиная с 1. В sources включай только использованные источники в виде объектов {title, url} с прямой ссылкой на документ. При отсутствии источников верни пустой массив.',
      JSON.stringify({ ...payload, ...articleContext(payload.materialId) })
    ].join('\n\n');
  }

  function requestPanel(container) {
    if (!(container instanceof HTMLFormElement)) return container;
    if (container.nextElementSibling?.hasAttribute('data-request-results')) container.nextElementSibling.remove();
    const results = document.createElement('section');
    results.setAttribute('data-request-results', '');
    container.after(results);
    return results;
  }

  function sendArchiveQuestion(question, context, container, status) {
    const { materialId, referenceId, location, quote, articleComment, articleQuestion, language, previousAnswer } = context;
    const panel = requestPanel(container);
    status.textContent = '';
    const manual = document.createElement('section');
    const direct = document.createElement('section');
    let manualReady = false;
    let directReady = false;
    function openManual() {
      direct.hidden = true;
      manual.hidden = false;
      if (manualReady) return;
      manualReady = true;
      const requestId = 'ref-ai-' + makeRequestId();
      const request = { mode: referenceId ? 'follow-up' : 'create', requestId, referenceId: referenceId ?? requestId,
        question, materialId, language, quote, location, previousAnswer, articleComment };
      state.pendingReferences[requestId] = request;
      save();
      const notice = paragraphs('p', '');
      notice.setAttribute('role', 'status');
      manual.append(notice);
      showRequestTools(manual, notice, request);
      renderPendingRequests(materialId);
    }
    if (!local) {
      panel.append(manual);
      openManual();
      return;
    }
    const data = { question, materialId, referenceId, articleComment, articleQuestion };
    if (location && quote) data.selection = { language, region: location.region, revision: location.revision,
      start: location.start, end: location.start + quote.length };
    const paths = document.createElement('div');
    paths.className = 'pa-question-paths';
    paths.setAttribute('role', 'group');
    paths.setAttribute('aria-label', 'Способ отправки вопроса');
    function choose(isManual) {
      manualButton.setAttribute('aria-pressed', String(isManual));
      directButton.setAttribute('aria-pressed', String(!isManual));
      if (isManual) { openManual(); return; }
      manual.hidden = true;
      direct.hidden = false;
      if (!directReady) {
        directReady = true;
        prepareDirectQuestion(direct, data);
      }
    }
    const manualButton = button('Вручную в ChatGPT', () => choose(true));
    const directButton = button('Через API', () => choose(false));
    manualButton.setAttribute('aria-pressed', 'false');
    directButton.setAttribute('aria-pressed', 'false');
    paths.append(manualButton, directButton);
    manual.hidden = direct.hidden = true;
    panel.append(paths, manual, direct);
  }

  async function prepareDirectQuestion(panel, data) {
    const request = document.createElement('section');
    request.className = 'pa-inline-form';
    const status = paragraphs('p', 'Проверяем подключение к OpenAI…');
    status.setAttribute('role', 'status');
    request.append(paragraphs('strong', data.question), status);
    panel.querySelector('[data-direct-request]')?.remove();
    request.setAttribute('data-direct-request', '');
    panel.append(request);
    let account;
    try {
      account = await local.api('/chatgpt/account');
      if (!request.isConnected) return;
      if (!account.connected) {
        status.textContent = 'Подключите ChatGPT для ответа в читалке.';
        addChatGptSignIn(request, status, () => prepareDirectQuestion(panel, data));
        return;
      }
      const models = await local.api('/chatgpt/models');
      if (!request.isConnected) return;
      if (!models.length) throw new Error('В этом аккаунте пока нет доступных моделей.');
      const model = document.createElement('select');
      model.replaceChildren(...models.map(({id, name}) => new Option(name || id, id)));
      if (account.mode !== 'api' && models.some(({id}) => id === 'gpt-6.2-sol')) model.value = 'gpt-6.2-sol';
      const modelLabel = paragraphs('label', 'Модель');
      modelLabel.append(model);
      const search = document.createElement('input');
      search.type = 'checkbox';
      search.checked = true;
      const searchLabel = paragraphs('label', 'Искать источники в интернете');
      searchLabel.prepend(search);
      const limits = account.mode === 'api' ? 'Расход учитывается в организации OpenAI API.' : 'Расход учитывается в подключённом плане ChatGPT.';
      const notice = paragraphs('p', 'В OpenAI отправятся вопрос, реквизиты выпуска, выделение и доступная английская транскрипция целиком. Для уточнения также передаются предыдущие ответы. Отправляйте текст, если условия источника это разрешают. ' + limits);
      status.textContent = '';
      const submit = button('Отправить в OpenAI', async () => {
        submit.disabled = true;
        status.textContent = 'OpenAI готовит ответ…';
        try {
          if (await writes === false) throw new Error('Сначала сохраните изменения в читалке.');
          const draft = await local.api('/explanations', { method: 'POST', data: { ...data,
            model: model.value, webSearch: search.checked, confirmed: true } });
          if (request.isConnected) showDirectAnswer(request, draft);
        } catch (error) {
          status.textContent = error.message;
        } finally {
          submit.disabled = false;
        }
      });
      request.insertBefore(modelLabel, status);
      request.insertBefore(searchLabel, status);
      request.insertBefore(notice, status);
      request.insertBefore(submit, status);
      if (account.mode !== 'api') addChatGptSignIn(request, status, () => prepareDirectQuestion(panel, data), true);
    } catch (error) {
      status.textContent = error.message;
      if (account && account.mode !== 'api') addChatGptSignIn(request, status, () => prepareDirectQuestion(panel, data), true);
      else request.append(button('Проверить подключение', () => prepareDirectQuestion(panel, data)));
    }
  }

  function addChatGptSignIn(request, status, refresh, connected = false) {
    if (location.protocol === 'https:') {
      request.append(paragraphs('p', 'Подключение аккаунта доступно в читалке на компьютере.'),
        button('Проверить подключение', refresh));
      return;
    }
    const connect = button(connected ? 'Переподключить ChatGPT' : 'Continue with ChatGPT', async () => {
      connect.disabled = true;
      try {
        const { url } = await local.api('/chatgpt/sign-in', { method: 'POST' });
        const link = paragraphs('a', 'Открыть вход в ChatGPT');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        status.textContent = 'Войдите в новой вкладке, затем проверьте подключение.';
        connect.replaceWith(link, button('Проверить подключение', refresh));
      } catch (error) {
        status.textContent = error.message;
        connect.disabled = false;
      }
    });
    request.append(connect);
  }

  function showDirectAnswer(request, draft) {
    const result = document.createElement('section');
    const status = paragraphs('p', '');
    status.setAttribute('role', 'status');
    result.append(paragraphs('strong', draft.question));
    appendAnswerBody(result, draft);
    const save = button('Сохранить справку', async () => {
      save.disabled = true;
      try {
        const saved = await local.api('/references', { method: 'POST', data: { draftId: draft.id } });
        status.textContent = 'Справка сохранена.';
        if (current !== draft.materialId || !result.isConnected) return;
        await selectLocal(draft.materialId, false, true);
        const ref = state.references.find(item => item.id === saved.id);
        if (current === draft.materialId && ref) showReferenceCards([ref]);
      } catch (error) {
        status.textContent = error.message;
        save.disabled = false;
      }
    });
    result.append(save, status);
    request.replaceChildren(result);
  }

  function showRequestTools(container, status, request) {
    container.querySelector('[data-request-copy]')?.remove();
    container.querySelector('[data-reference-prompt=answer]')?.remove();
    const label = paragraphs('label', 'Запрос для ChatGPT');
    label.dataset.requestCopy = '';
    const text = document.createElement('textarea');
    text.rows = 3;
    text.readOnly = true;
    text.value = manualPrompt(request);
    label.append(text);
    const copy = button('Скопировать запрос', async () => {
      try { await navigator.clipboard.writeText(text.value); status.textContent = 'Запрос скопирован.'; }
      catch {
        text.focus();
        text.select();
        status.textContent = touch.matches ? 'Удерживайте выделенный текст и нажмите «Скопировать».' : 'Запрос выделен. Нажмите Ctrl+C.';
      }
    });
    const chat = paragraphs('a', 'Открыть ChatGPT');
    chat.href = 'https://chatgpt.com/';
    chat.target = '_blank';
    chat.rel = 'noopener noreferrer';
    const actions = document.createElement('div');
    actions.className = 'pa-question-paths';
    actions.append(copy, chat);
    const instructions = paragraphs('p', 'Скопируйте запрос, отправьте его в ChatGPT и вставьте сюда ответ целиком. Запрос содержит всю доступную английскую транскрипцию.');
    const form = referencePrompt('Ответ из чата в JSON', 'Сохранить ответ', (value, form, notice) => {
      try { storeAnswer(request, value); }
      catch (error) { notice.textContent = error.message; }
    }, 'answer');
    form.append(button('Убрать запрос', () => {
      delete state.pendingReferences[request.requestId];
      save();
      renderReferences();
      closeInlineReference();
    }));
    container.prepend(instructions);
    container.append(label, actions, form);
  }

  function storeAnswer(request, value) {
    const cleaned = value.trim().replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}$/, '');
    let input;
    try { input = JSON.parse(cleaned); }
    catch { throw new Error('Вставьте ответ целиком в формате JSON.'); }
    if (!input || input.requestId !== request.requestId || typeof input.body !== 'string' || !input.body.trim()
        || !Array.isArray(input.sources)) {
      throw new Error('Ответ должен содержать ID этого запроса, текст и массив источников.');
    }
    if (!state.pendingReferences[request.requestId]) return;
    const body = input.body.trim();
    const sources = input.sources.map(normalizeSource);
    if (sources.length > 40 || sources.some(source => !source)) throw new Error('В источниках ожидаются прямые ссылки на документы.');
    if ([...body.matchAll(/\[([1-9]\d?)\]/g)].some(match => Number(match[1]) > sources.length)) {
      throw new Error('Некоторые ссылки в тексте не имеют соответствующего источника в JSON.');
    }
    const answer = { id: request.requestId, body, question: request.question, sources,
      citationStyle: 'numbered', generatedAt: new Date().toISOString() };
    const key = request.materialId;
    let ref = state.references.find(item => item.id === request.referenceId);
    if (request.mode === 'follow-up') {
      if (!ref) throw new Error('Исходная справка недоступна.');
      ref.followUps = [...(ref.followUps ?? []), answer];
    } else {
      const title = typeof input.title === 'string' ? input.title.trim().slice(0, 180) : '';
      ref = {...answer, title: title || request.quote || records[key].title, format: request.articleComment ? 'comment' : 'qa', origin: 'Комментарий ИИ', aliases: [],
        links: {[key]: request.quote || ''}, anchors: request.location ? {[key]: request.location} : {}};
      state.references.push(ref);
      if (request.articleComment) (state.articleComments ??= {})[key] = ref;
    }
    delete state.pendingReferences[request.requestId];
    changed();
    renderReferences(ref.id);
    if (current === key) showReferenceCards([ref]);
  }

  function askArticle(question) {
    const status = paragraphs('p', '');
    const content = paragraphs('section', '');
    content.append(status);
    showInlineOverlay([content], null);
    sendArchiveQuestion(question || 'Какой исторический контекст нужен для чтения этого материала?', {
      articleComment: !question, articleQuestion: true, materialId: current, language: 'ru',
    }, content, status);
  }

  function showPhoto(material) {
    photo.hidden = !material.illustration;
    if (photo.hidden) return;
    const item = assets[material.illustration.assetId];
    photoImage.src = localUrl(item);
    photoImage.alt = material.illustration.credit || material.title;
    captionEN.textContent = material.captions.en;
    captionRU.textContent = material.captions.ru;
    photo.querySelector('figcaption').hidden = !material.captions.en && !material.captions.ru;
  }

  function image(item, alt) {
    const picture = paragraphs('img', '');
    picture.src = localUrl(item);
    picture.alt = alt;
    picture.decoding = 'async';
    return picture;
  }

  function showSources(page, material) {
    scanSelect.replaceChildren(...page.scans.map((scan, index) => new Option('Скан ' + (index + 1), index)));
    root.querySelector('[data-scan-picker]').hidden = page.scans.length < 2;
    const preview = root.querySelector('[data-open-scan]');
    preview.hidden = !page.scans.length;
    if (page.scans.length) updateScan();
    clips.replaceChildren(...material.crops.map((crop, index) => {
      const item = assets[crop.assetId];
      const label = 'Фрагмент ' + (index + 1);
      const tile = button('', () => viewImage(label, item));
      tile.className = 'pa-clip';
      tile.append(image(item, crop.credit ?? label), paragraphs('span', label));
      tile.setAttribute('aria-haspopup', 'dialog');
      if (crop.credit) tile.title = crop.credit;
      return tile;
    }));
    clips.scrollTop = 0;
    if (!material.crops.length) clips.append(paragraphs('p', 'Сохранённой вырезки нет.'));
    const targets = root.querySelector('[data-targets]');
    targets.hidden = !material.target && !material.targets.length;
    targets.replaceChildren();
    if (targets.hidden) return;
    targets.append(paragraphs('h3', 'Газетные отсылки'));
    if (!material.targets.length) targets.append(paragraphs('p', material.target));
    const states = {unimported: 'переход сверен, полоса ещё вне каталога', available: 'ожидает сверки',
      missing: 'нет в локальном комплекте', uncertain: 'связь не установлена'};
    for (const target of material.targets) {
      const line = [target.label, target.page ? 'с. ' + target.page : '', states[target.status]].filter(Boolean).join(' · ');
      if (target.status === 'linked' && (local || Object.hasOwn(records, target.materialId))) {
        const link = paragraphs('a', line);
        link.href = '#material=' + target.materialId;
        targets.append(link);
      } else targets.append(paragraphs('p', line));
      if (target.evidence) {
        const evidence = paragraphs('details', '');
        evidence.append(paragraphs('summary', 'Сведения о сверке'), paragraphs('p', target.evidence));
        targets.append(evidence);
      }
    }
  }

  function currentPage() { return pagesById.get(records[current].pageId); }
  function selectedScan() { return currentPage().scans[Number(scanSelect.value)]; }
  function updateScan() {
    scanThumb.src = localUrl(assets[selectedScan().previewId]);
    scanThumb.alt = paperName(currentPage().newspaper) + ' · ' + pageName(currentPage());
    scanThumb.hidden = false;
    root.querySelector('[data-open-scan] > span:last-child').textContent = 'Увеличить страницу';
  }

  function setZoom(large) {
    viewerImage.toggleAttribute('data-large', large);
    viewerScale.setAttribute('aria-pressed', String(large));
    viewerScale.textContent = large ? 'По ширине' : 'Крупнее';
  }

  function openViewer(title, content, item, zoom = false) {
    viewerTitle.textContent = title;
    viewerImage.replaceChildren(content);
    download.hidden = !item;
    if (item) { download.href = localUrl(item); download.download = item.name; }
    const pdf = root.querySelector('[data-viewer-pdf]');
    pdf.hidden = !item?.pageUrl;
    if (item?.pageUrl) pdf.href = item.pageUrl;
    viewerScale.hidden = !zoom;
    setZoom(false);
    if (!viewer.open) viewer.showModal();
    viewerImage.scrollTo(0, 0);
  }

  function viewImage(title, item, original = item) {
    const picture = image(item, title);
    picture.addEventListener('load', () => viewerImage.style.setProperty('--pa-large-width', Math.max(850, picture.naturalWidth) + 'px'), {once: true});
    openViewer(title, picture, original, true);
  }

  async function viewDocument(item, title = item.title) {
    try {
      const text = local ? await (item.url ? fetch(item.url).then(result => {
        if (!result.ok) throw new Error('Документ недоступен.');
        return result.text();
      }) : local.api(item.endpoint, { as: 'text' })) : new TextDecoder().decode(decode(item));
      const file = item.url || !local ? item : { ...item, url: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), temporary: true };
      openViewer(title, paragraphs('pre', text), file);
      if (file.temporary) viewer.addEventListener('close', () => URL.revokeObjectURL(file.url), { once: true });
    } catch (error) { openViewer(title, paragraphs('p', error.message)); }
  }

  async function viewDocuments(page) {
    const list = paragraphs('ul', '');
    list.className = 'pa-documents';
    let documents = page.documents;
    if (local) {
      const endpoint = '/materials/' + current + '/documents';
      try {
        const entries = await local.api(endpoint);
        documents = entries.map(item => ({ ...item, endpoint: endpoint + '/' + item.id }));
      } catch (error) { openViewer('Документы полосы', paragraphs('p', error.message)); return; }
    }
    for (const item of documents) {
      const row = paragraphs('li', '');
      row.append(button(item.title, () => viewDocument(item)));
      list.append(row);
    }
    if (page.sourceUrl?.startsWith('https://')) {
      const source = paragraphs('a', 'Карточка источника в Newspapers.com');
      source.href = page.sourceUrl;
      source.target = '_blank';
      source.rel = 'noopener noreferrer';
      const row = paragraphs('li', '');
      row.append(source);
      list.append(row);
    }
    openViewer('Документы полосы ' + page.pageNumber, list);
  }

  function setCatalogOpen(open) {
    root.toggleAttribute('data-catalog-closed', !open);
    catalogToggle.setAttribute('aria-expanded', String(open));
  }

  async function selectFromCatalog(id, chosen) {
    await select(id, chosen);
    if (id !== current) return;
    setCatalogOpen(false);
    if (!catalogToggle.getClientRects().length) return;
    const activeView = viewButtons.find(control => control.dataset.readerMode === readerMode);
    activeView.focus({ preventScroll: true });
    activeView.scrollIntoView({ block: 'nearest' });
  }

  function select(id, chosen = null, updateLocation = true, track = true) {
    if (track && id) resumeAfterSync = false;
    if (local) return selectLocal(id, updateLocation, false, track);
    if (!Object.hasOwn(records, id)) return;
    if (updateLocation && routeMaterial() !== id) writeArticleRoute(id);
    current = id;
    if (track) rememberArticle('auto');
    updateArticleSteps();
    render();
    revealSelection({ expand: true, chosen, remember: true });
    save();
  }

  async function selectLocal(id, updateLocation, force = false, track = true) {
    if (!id || id === current && !force) return;
    openRequest?.abort();
    const request = new AbortController();
    openRequest = request;
    const main = root.querySelector('.pa-main');
    main.setAttribute('aria-busy', 'true');
    updateArticleSteps();
    try {
      await writes;
      const card = local.unpack(await local.api('/materials/' + encodeURIComponent(id), { signal: request.signal }));
      if (request.signal.aborted) return;
      const previous = records[current];
      if (previous) {
        pagesById.delete(previous.pageId);
        delete records[current];
        delete comments[current];
        lookup.delete(current);
      }
      for (const id of Object.keys(assets)) delete assets[id];
      Object.assign(assets, card.assets);
      current = id;
      records[id] = card.material;
      pagesById.set(card.page.id, card.page);
      localBookmarkCards.set(id,{title:card.material.title,page:card.page});
      comments[id] = card.comment;
      state.references = card.references;
      state.pendingReferences = card.reader.pendingReferences;
      state.marks = {favorite:{},read:{}};
      for (const kind of ['favorite','read']) if (card.reader.marks?.[kind]) state.marks[kind][id] = true;
      state.taxonomy = Object.keys(card.reader.taxonomy).length ? { [id]: card.reader.taxonomy } : {};
      state.articleComments = { [id]: state.references.find(ref => ref.id === card.reader.articleCommentId) };
      libraryOffset = 0;
      loadingLibrary = false;
      committed = { snapshot: local.snapshot(id, state, card.page.editionId) };
      if (track) rememberArticle('auto');
      if (updateLocation && routeMaterial() !== id) writeArticleRoute(id);
      root.removeAttribute('data-awaiting-material');
      root.querySelector('[data-material-status]').hidden = true;
      renderedMaterial = force ? null : renderedMaterial;
      render();
      revealSelection();
      if (readerMode === 'notes') loadLibrary();
      save();
    } catch (error) {
      if (error.name === 'AbortError') return;
      const status = root.querySelector('[data-material-status]');
      status.textContent = error.message;
      status.hidden = false;
    } finally {
      if (request === openRequest) {
        main.removeAttribute('aria-busy');
        updateArticleSteps();
      }
    }
  }

  async function loadLibrary() {
    if (loadingLibrary || libraryOffset === null) return;
    const request = openRequest;
    const scope = committed;
    loadingLibrary = true;
    try {
      const result = await local.api(local.query('/reference-library', { offset: libraryOffset, limit: 40 }));
      if (request !== openRequest || scope !== committed) return;
      const known = new Set(state.references.map(ref => ref.id));
      for (const ref of result.items) {
        if (known.has(ref.id)) continue;
        state.references.push({ ...ref, aliases: ref.aliases ?? [], links: {}, anchors: {} });
      }
      libraryOffset = result.nextOffset;
      renderReferences();
      refreshInlineReferences();
    } catch (error) {
      if (scope === committed) noteStatus.textContent = error.message;
    } finally {
      if (scope === committed) loadingLibrary = false;
    }
  }

  function saveLocal() {
    if (!committed) return Promise.resolve(true);
    const id = current;
    const scope = committed;
    const snapshot = local.snapshot(id, state, currentPage().editionId);
    const saved = writes.then(async () => {
      const delta = local.diff(scope.snapshot, snapshot);
      if (!Object.keys(delta).length) return true;
      await local.api('/materials/' + id + '/reader', { method: 'PATCH', data: delta });
      scope.snapshot = snapshot;
      saveStatus.hidden = true;
      return true;
    }).catch(error => {
      saveStatus.hidden = false;
      saveStatus.textContent = 'Изменения не сохранены. ' + error.message;
      return false;
    });
    writes = saved;
    return saved;
  }

  async function importReader(file) {
    const status = root.querySelector('[data-transfer-status]');
    status.hidden = false;
    status.textContent = 'Перенос записей…';
    try {
      if (file.size > 12 * 1024 * 1024) throw new Error('Файл переноса превышает 12 МБ.');
      await writes;
      const result = await local.api('/reader-import', { method: 'POST', data: JSON.parse(await file.text()) });
      status.textContent = ['Добавлено заметок: ' + result.notes, 'связей со справками: ' + result.references,
        'наборов меток и категорий: ' + result.labels, 'привязок для сверки: ' + result.anchorsForReview,
        ...(result.missingMaterials.length ? ['материалы вне каталога: ' + result.missingMaterials.join(', ')] : [])].join(' · ');
      navigation.resetLabels();
      await loadLocalCategories();
      await loadLocalBookmarks();
      filter();
      if (current) await selectLocal(current, false, true, false);
    } catch (error) { status.textContent = 'Перенос не выполнен. ' + error.message; }
  }

  function exportReader() {
    const raw = JSON.stringify({ version: 1, data: state, view: { item: current, grouping, readerMode } });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
    link.download = 'press-archive-reader-notes.json';
    if (window.pressAndroid) {
      window.pressAndroid.save(link.href,link.download).finally(() => URL.revokeObjectURL(link.href));
      return;
    }
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function showSavedView(saved) {
    if (Object.hasOwn(records, saved?.item)) current = saved.item;
    if (Object.hasOwn(panels, saved?.grouping)) grouping = saved.grouping;
    if (Object.hasOwn(pane, saved?.readerMode)) setReaderMode(saved.readerMode);
    rebuildTaxonomy();
    showPanels();
    revealSelection({ expand: true });
  }

  function restore() {
    let saved;
    try {
      const serialized = localStorage.getItem(storageKey);
      saved = serialized && JSON.parse(serialized);
      if (saved && saved.version === 1 && saved.data.taxonomy && Array.isArray(saved.data.references)) {
        state = saved.data;
        state.marks ??= structuredClone(initialMarks);
        state.bookmarks ??= structuredClone(initialBookmarks);
        state.pendingReferences ??= {};
        for (const ref of driveBase ? [] : initialReferences) {
          const existing = state.references.find(item => item.id === ref.id);
          if (!existing) state.references.push(structuredClone(ref));
          else {
            const own = new Set((existing.followUps ?? []).map(item => item.id));
            existing.followUps = [...(existing.followUps ?? []), ...(ref.followUps ?? []).filter(item => !own.has(item.id))];
          }
        }
      }
    } catch {
      saveStatus.hidden = false;
      saveStatus.textContent = 'Не удалось прочитать настройки и заметки из хранилища браузера.';
    }
    applyFont();
    const requested = Object.hasOwn(records,linkedArticle) ? linkedArticle : latestReading()?.id ?? initialRoute;
    showSavedView({ ...saved?.view, item: Object.hasOwn(records,requested) ? requested : saved?.view?.item });
    if (initialRoute && !linkedArticle && current !== initialRoute) writeArticleRoute(current,true);
  }

  function save() {
    const view = { item: current, grouping, readerMode };
    if (local) {
      try { localStorage.setItem(storageKey, JSON.stringify({ view, font: state.font })); } catch { /* Optional reader preferences. */ }
      return saveLocal();
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify({ version: 1, data: state, view }));
      globalThis.pressArchiveSite?.captureNotebook?.();
      saveStatus.hidden = true;
    } catch {
      saveStatus.hidden = false;
      saveStatus.textContent = 'Хранилище браузера недоступно. Изменения видны в этом окне.';
    }
  }

  function changed() {
    refreshInlineReferences();
    return save();
  }

  pane.read.addEventListener('click', event => {
    const link = event.target.closest('a[data-inline-ref]');
    if (!link) return;
    event.preventDefault();
    const selection = document.getSelection();
    if (event.detail && selection && !selection.isCollapsed && selection.containsNode(link, true)) return;
    openInlineReference(link);
  });
  function dismissInlineReference() {
    closeInlineReference();
  }

  closeReferenceButton.addEventListener('click', dismissInlineReference);
  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || referenceOverlay.hidden || viewer.open) return;
    event.preventDefault();
    dismissInlineReference();
  });

  function onFormAction(form, handler) {
    const activate = event => {
      event.preventDefault();
      if (form.reportValidity()) handler(event);
    };
    const submit = form.querySelector('button[type=submit]');
    if (submit) {
      submit.type = 'button';
      submit.addEventListener('click', activate);
    }
    form.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing && event.target instanceof HTMLInputElement) activate(event);
    });
  }

  for (const control of viewButtons) control.addEventListener('click', () => {
    if (readerMode === 'read') lastSelection = captureSelection() ?? lastSelection;
    setReaderMode(control.dataset.readerMode);
    save();
  });

  for (const kind of taxKinds) {
    const form = root.querySelector(`[data-tax-form="${kind}"]`);
    onFormAction(form, event => {
      event.preventDefault();
      const value = form.elements.value.value.trim().replace(/\s+/g, ' ');
      if (!value) return;
      const editing = editTaxonomy[kind];
      const existing = valuesFor(current, kind);
      if (existing.some(entry => entry !== editing && (normalized(entry) || entry) === (normalized(value) || value))) {
        taxonomyStatus.textContent = 'Такое значение уже есть у материала.';
        return;
      }
      changeTaxonomy(kind, editing ? existing.map(entry => entry === editing ? value : entry) : [...existing, value]);
    });
    root.querySelector(`[data-tax-reset="${kind}"]`).addEventListener('click', () => changeTaxonomy(kind, null));
  }

  fontSize.addEventListener('input', () => {
    state.font = Number(fontSize.value);
    applyFont();
  });
  fontSize.addEventListener('change', changed);
  document.addEventListener('selectionchange', updateSelection);
  pane.read.addEventListener('scroll', positionSelectionActions, { passive: true });
  window.addEventListener('scroll', positionSelectionActions, { passive: true });
  window.addEventListener('resize', positionSelectionActions);
  window.visualViewport?.addEventListener('resize', fitTouchReference);
  window.visualViewport?.addEventListener('scroll', fitTouchReference);
  selectionActions.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse') return;
    pressedSelection = captureSelection();
    event.preventDefault();
  });
  selectionActions.addEventListener('pointercancel', () => {
    pressedSelection = null;
    updateSelection();
  });
  selectionActions.addEventListener('mousedown', event => event.preventDefault());
  selectionQuestion.addEventListener('click', event => {
    if (touch.matches || event.pointerType === 'touch' || event.detail > 1 || questionTimer !== null) {
      actionOnSelection('custom');
    } else if (event.detail === 0 && event.pointerType !== 'touch') {
      actionOnSelection('default');
    } else {
      questionTimer = setTimeout(() => actionOnSelection('default'), 520);
    }
  });
  selectionQuestion.addEventListener('dblclick', event => event.preventDefault());
  selectionQuestion.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || !event.shiftKey) return;
    event.preventDefault();
    actionOnSelection('custom');
  });
  root.querySelector('[data-selection-reflection]').addEventListener('click', () => actionOnSelection('reflection'));

  root.querySelector('[data-new-reference]').addEventListener('click', () => {
    const question = askForm.elements.question.value.trim();
    showEditor({format: question ? 'qa' : 'comment', question, quote: lastSelection?.quote});
  });
  root.querySelector('[data-use-comment]').addEventListener('click', () => {
    const comment = state.articleComments?.[current] ?? comments[current];
    if (comment) showEditor({title: comment.title, body: comment.body, quote: lastSelection?.quote,
      origin: 'Ответ ИИ', sources: (comment.sources ?? []).map(item => item.url).join('\n')});
  });
  root.querySelector('[data-generate-comment]').addEventListener('click', () => askArticle(''));
  root.querySelector('[data-cancel-reference]').addEventListener('click', () => {
    editor.hidden = true;
    drafts.delete(current);
  });
  onFormAction(askForm, event => {
    event.preventDefault();
    const question = askForm.elements.question.value.trim();
    if (question) askArticle(question);
  });
  onFormAction(attachForm, event => {
    event.preventDefault();
    const ref = state.references.find(entry => entry.id === attachForm.elements.reference.value);
    if (ref) attachReference(ref);
  });
  editor.elements.format.addEventListener('change', updateQuestionField);
  onFormAction(editor, event => {
    event.preventDefault();
    const {id, format, title, question, body, aliases, quote, origin, sources} = gatherDraft();
    if (!title.trim() || !body.trim() || (format === 'qa' && !question.trim())) {
      noteStatus.textContent = 'Заполни заголовок, текст и вопрос для формата «Вопрос–ответ».';
      return;
    }
    const existing = state.references.find(ref => ref.id === id);
    const ref = existing ?? {id: 'ref-' + (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`), links: {}};
    const sourceUrls = sources.split(/\n+/).map(url => url.trim()).filter(Boolean);
    const oldSources = ref.sources ?? [];
    const sameSources = sourceUrls.length === oldSources.length && sourceUrls.every((url, index) => url === oldSources[index].url);
    if (!sameSources || ref.body !== body.trim()) delete ref.parts;
    if (!sameSources) delete ref.citationStyle;
    Object.assign(ref, {
      format, title: title.trim(), question: format === 'qa' ? question.trim() : '', body: body.trim(),
      origin: existing?.origin === 'Комментарий ИИ' && origin === 'Ответ ИИ' ? existing.origin : origin,
      aliases: [...new Set(aliases.split(/[;\n]+/).map(alias => alias.trim()).filter(Boolean))],
      sources: sameSources ? oldSources : cleanSources(sourceUrls.map(url => oldSources.find(item => item.url === url) ?? url)),
    });
    const key = records[current].fullId;
    if (ref.links[key] !== quote.trim()) delete ref.anchors?.[key];
    ref.links[key] = quote.trim();
    if (lastSelection?.materialId === key && lastSelection.quote === ref.links[key]) {
      (ref.anchors ??= {})[key] = lastSelection.location;
    }
    if (!existing) state.references.push(ref);
    editor.hidden = true;
    drafts.delete(current);
    noteStatus.textContent = existing ? 'Справка обновлена во всех связанных материалах.' : 'Справка сохранена и прикреплена.';
    renderReferences(ref.id);
    changed();
  });

  for (const button of groupingButtons) button.addEventListener('click', () => {
    grouping = button.dataset.grouping;
    showPanels();
    if (beforeSearch) revealMatches();
    else revealSelection({ expand: true });
    save();
  });

  root.querySelector('[data-open-scan]').addEventListener('click', () => {
    const page = currentPage();
    const scan = selectedScan();
    if (!scan) return;
    const title = paperName(page.newspaper) + ' · ' + issueDate(page) + ' · ' + pageName(page);
    if (!local) return viewImage(title, assets[scan.previewId], assets[scan.assetId]);
    const item = assets[scan.assetId];
    const pageUrl = item.url + '#page=' + (scan.filePage || 1);
    if (scanThumb.hidden) {
      window.open(pageUrl, '_blank', 'noopener');
      return;
    }
    const picture = image({ url: assets[scan.previewId].large }, title);
    picture.addEventListener('load', () => viewerImage.style.setProperty('--pa-large-width', Math.max(850, picture.naturalWidth) + 'px'), { once: true });
    picture.addEventListener('error', () => {
      viewerImage.replaceChildren(paragraphs('p', 'Скан можно открыть в PDF или скачать.'));
    }, { once: true });
    openViewer(title, picture, { ...item, pageUrl }, true);
  });
  if (local) scanThumb.addEventListener('error', () => {
    scanThumb.hidden = true;
    root.querySelector('[data-open-scan] > span:last-child').textContent = 'Открыть PDF';
  });
  scanSelect.addEventListener('change', updateScan);
  root.querySelector('[data-documents]').addEventListener('click', () => viewDocuments(currentPage()));
  root.querySelector('[data-registry]').addEventListener('click', () => viewDocument(registry, 'Реестр материалов'));
  catalogToggle.addEventListener('click', () => setCatalogOpen(root.hasAttribute('data-catalog-closed')));
  root.querySelector('[data-source-jump]').addEventListener('click', () => {
    const source = root.querySelector('.pa-source');
    source.focus({ preventScroll: true });
    source.scrollIntoView({ block: 'start' });
  });
  const expand = root.querySelector('[data-expand-reader]');
  expand.addEventListener('click', () => {
    expanded = !expanded;
    root.toggleAttribute('data-expanded', expanded);
    expand.setAttribute('aria-pressed', String(expanded));
    expand.textContent = expanded ? 'Вернуть каталог' : 'Развернуть';
  });
  root.querySelector('[data-viewer-close]').addEventListener('click', () => viewer.close());
  viewerScale.addEventListener('click', () => setZoom(viewerScale.getAttribute('aria-pressed') !== 'true'));

  input.addEventListener('input', filter);
  categoryFilter.addEventListener('change', filter);
  markFilter.addEventListener('change', filter);
  for (const control of markButtons) control.addEventListener('click', () => {
    const id = records[current]?.fullId;
    if (!id) return;
    const marks = state.marks[control.dataset.mark];
    if (marks[id]) delete marks[id]; else marks[id] = true;
    render();
    const saved = save();
    if (local) saved.then(ok => { if (ok && markFilter.value) { navigation.resetLabels(); filter(); } });
    else if (markFilter.value) filter();
  });
  input.addEventListener('search', filter);
  searchField.addEventListener('change', filter);
  onFormAction(archiveSearch, event => {
    event.preventDefault();
    if (local) return navigation.openFirst();
    if (!input.value.trim() || matches.size === 0) return;
    const available = groups[grouping].filter(group => !group.branch.hidden);
    const group = available.find(candidate => candidate.branch.open) || available[0];
    const first = (group?.rows || pageRows).find(row => matches.has(row.id));
    selectFromCatalog(first.id, group);
  });
  input.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !input.value) return;
    event.preventDefault();
    input.value = '';
    filter();
  });

  const followRoute = () => select(routeMaterial(), null, false);
  window.addEventListener('hashchange', followRoute);
  window.addEventListener('popstate', followRoute);
  const total = root.querySelector('[data-archive-total]');
  if (local) {
    root.setAttribute('data-awaiting-material', '');
    const cloudReader = document.createElement('a');
    cloudReader.href = 'https://olgakulakova150.github.io/press-archive-app/';
    cloudReader.textContent = 'Читать с Google Drive';
    root.querySelector('.pa-release').append(cloudReader);
    root.querySelector('[data-material-status]').hidden = false;
    root.querySelector('[data-import]').hidden = false;
    const importInput = root.querySelector('[data-import-file]');
    root.querySelector('[data-import]').addEventListener('click', () => importInput.click());
    importInput.addEventListener('change', () => {
      if (importInput.files[0]) importReader(importInput.files[0]);
      importInput.value = '';
    });
    root.querySelector('[data-more-references]').addEventListener('click', loadLibrary);
    const auth = new URLSearchParams(location.hash.slice(1)).get('auth');
    if (auth) {
      root.querySelector('[data-material-status]').textContent = auth === 'ok'
        ? 'ChatGPT подключён. Вернитесь во вкладку Press Archive и проверьте подключение.' : auth;
      return;
    }
    const counts = await local.init();
    await loadLocalCategories();
    await loadLocalBookmarks();
    total.textContent = 'Выпусков: ' + counts.editions + ' · Полос: ' + counts.pages + ' · Материалов: ' + counts.materials;
    let saved;
    try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch { /* Optional reader preferences. */ }
    if (Number.isFinite(saved?.font)) state.font = Math.min(25, Math.max(14, saved.font));
    if (Object.hasOwn(panels, saved?.view?.grouping)) grouping = saved.view.grouping;
    if (Object.hasOwn(pane, saved?.view?.readerMode)) setReaderMode(saved.view.readerMode);
    applyFont();
    showPanels();
    const startId = linkedArticle || latestReading()?.id || initialRoute || saved?.view?.item;
    if (startId) {
      await select(startId, null, false, Boolean(linkedArticle) || !latestReading());
      if (current && initialRoute && !linkedArticle && current !== initialRoute) writeArticleRoute(current,true);
      if (current) setCatalogOpen(false);
    }
  } else {
    total.textContent = 'Выпусков: ' + new Set(pages.map(page => page.editionId)).size
      + ' · Полос: ' + pages.length + ' · Материалов: ' + indexed.length;
    root.querySelector('[data-export]').hidden = false;
    root.querySelector('[data-export]').addEventListener('click', exportReader);
    restore();
    if (driveBase) {
      const workspace = root.querySelector('.pa-workspace');
      const stayHere = event => {
        resumeAfterSync = false;
        if (current && event.target.closest?.('.pa-reader-scroll') && !latestReading()) { rememberArticle('auto'); save(); }
      };
      for (const event of ['pointerdown','keydown','wheel']) workspace.addEventListener(event,stayHere,{capture:true,passive:true});
      document.addEventListener('visibilitychange',() => {
        if (document.hidden) resumeAfterSync = !bookmarkDialog.open && editor.hidden && !viewer.open &&
          !document.activeElement?.matches('input,textarea,select,[contenteditable=true]');
      });
      globalThis.pressArchiveSite.bindNotebook(driveBase, () => state, updates => {
        Object.assign(state,updates);
        inlineSignature = '';
        rebuildTaxonomy();
        save();
      }, () => {
        if (!resumeAfterSync || document.hidden) return;
        resumeAfterSync = false;
        const latest = latestReading();
        if (latest && latest.id !== current) {
          if (routeMaterial()) writeArticleRoute(latest.id,true);
          select(latest.id,null,false,false);
        } else if (!latest) { rememberArticle('auto'); save(); }
      });
    }
    if (Object.hasOwn(records,linkedArticle) || (!driveBase && !latestReading())) {
      rememberArticle('auto');
      save();
    }
  }
})().catch(error => {
  const target = document.querySelector('[data-start-error]');
  target.textContent = 'Не удалось открыть читалку. ' + error.message;
  target.hidden = false;
  console.error(error);
});
