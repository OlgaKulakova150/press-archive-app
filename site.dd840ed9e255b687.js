(() => {
  const root = document.querySelector('#lust-press-reader');
  const picker = document.querySelector('[data-snapshot-file]');
  const status = document.querySelector('[data-open-status]');
  const start = document.querySelector('.pa-start');
  const choose = document.querySelector('[data-choose-snapshot]');
  const change = document.querySelector('[data-change-snapshot]');
  const database = new Promise((resolve, reject) => {
    const request = indexedDB.open('press-archive-pages', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  async function cache(key, value) {
    const db = await database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', value === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('files');
      const request = value === undefined ? store.get(key) : store.put(value, key);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  }
  let accept;
  const site = { cache, archive: new Promise(resolve => { accept = resolve; }) };
  globalThis.pressArchiveSite = site;

  function validate(data) {
      if (!data?.records || !Object.keys(data.records).length || !Array.isArray(data.pages) ||
          !Array.isArray(data.references) || !data.assets || !data.registry || !data.comments) {
        throw new Error('В этом снимке отсутствует каталог Press Archive.');
      }
      for (const asset of [...Object.values(data.assets), data.registry, ...data.pages.flatMap(page => page.documents ?? [])]) {
        if (typeof asset.bytes !== 'string' || asset.url || asset.pageUrl ||
            !['application/pdf','image/png','image/jpeg','text/plain','text/tab-separated-values'].includes(asset.type)) {
          throw new Error('В снимке найден неподдерживаемый тип файла.');
        }
      }
  }
  function display(data, key) {
    site.storageKey = key;
    start.hidden = true;
    change.hidden = Boolean(site.folder);
    root.removeAttribute('data-site-empty');
    accept(data);
    accept = null;
    status.textContent = '';
  }
  const isCatalog = file => /\.gz$/i.test(file?.name ?? '');
  const archiveFileHint = 'Выберите каталог «reader.json.gz» или снимок «Press Archive.html».';
  async function readCatalog(file) {
    let text;
    try {
      text = await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text();
    } catch {
      throw new Error('Не удалось распаковать каталог. Проверьте, что файл .gz скачан полностью.');
    }
    return JSON.parse(text);
  }
  async function readSnapshot(file) {
    const html = await file.text();
    const tag = /<script\s+type="application\/json"\s+id="archive-data"\s*>/i.exec(html);
    const end = tag ? html.indexOf('</script>', tag.index + tag[0].length) : -1;
    if (end < 0) throw new Error(archiveFileHint);
    return JSON.parse(html.slice(tag.index + tag[0].length, end));
  }
  async function checksum(bytes) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2,'0')).join('');
  }
  async function matchingLocalCatalog(hash, onStage) {
    try {
      const file = await cache('last');
      if (!isCatalog(file)) return null;
      onStage('Сверяем скачанный каталог с Google Drive…');
      return await checksum(await file.arrayBuffer()) === hash ? file : null;
    } catch {
      return null;
    }
  }
  async function open(file, restore) {
    choose.disabled = true;
    change.disabled = true;
    status.textContent = 'Открываем архив…';
    try {
      const gzip = isCatalog(file);
      if (!gzip && file.type !== 'text/html' && !/\.html?$/i.test(file.name)) throw new Error(archiveFileHint);
      const data = gzip ? await readCatalog(file) : await readSnapshot(file);
      validate(data);
      if (!restore) {
        try { await cache('last',file); }
        catch {
          if (!accept) throw new Error('Браузер не смог сохранить выбранный файл. Откройте его в новой вкладке приложения.');
          document.querySelector('[data-open-warning]').textContent = 'После обновления потребуется снова выбрать файл архива.';
        }
      }
      if (!accept) { location.replace(location.pathname + location.search); return; }
      display(data, 'press-archive-pages:notes:' + file.name);
    } catch (error) {
      start.hidden = false;
      status.textContent = error instanceof SyntaxError ? 'Файл содержит повреждённые данные каталога.' : error.message;
    } finally { choose.disabled = false; change.disabled = false; }
  }
  choose.onclick = change.onclick = () => picker.click();
  picker.onchange = () => {
    const file = picker.files[0];
    picker.value = '';
    if (file) open(file, false);
  };
  choose.disabled = true;
  site.install = async function(folder, hash, download, onStage = () => {}) {
    if (site.folder === folder && site.hash === hash) return true;
    let saved = await cache('catalog:' + folder);
    const fresh = !saved || saved.hash !== hash;
    if (fresh) {
      if (!download) throw new Error('Для первого открытия каталога нужно подключиться к Drive.');
      let blob = await matchingLocalCatalog(hash, onStage);
      if (!blob) {
        const bytes = await download();
        onStage('Проверяем контрольную сумму каталога…');
        if (await checksum(bytes) !== hash) throw new Error('Drive ещё передаёт новую редакцию каталога. Повторите синхронизацию.');
        blob = new Blob([bytes]);
      }
      saved = {hash, blob};
    }
    onStage('Распаковываем каталог газет…');
    const data = await readCatalog(saved.blob);
    validate(data);
    if (fresh) {
      onStage('Сохраняем каталог на устройстве…');
      await cache('catalog:' + folder,saved);
    }
    const key = 'press-archive-pages:drive-reader:' + folder;
    // Keep an existing notebook on the first transition from a local file.
    if (!accept) {
      if (!site.folder && site.storageKey) localStorage.setItem('press-archive:legacy-source',site.storageKey);
      return false;
    }
    if (!localStorage.getItem(key) && !localStorage.getItem('press-archive:legacy-migrated')) {
      const old = localStorage.getItem(localStorage.getItem('press-archive:legacy-source') || 'press-archive-pages:notes:Press Archive.html');
      if (old) localStorage.setItem(key,old);
      localStorage.setItem('press-archive:legacy-migrated',folder);
      localStorage.removeItem('press-archive:legacy-source');
    }
    site.folder = folder;
    site.hash = hash;
    display(data,key);
    return true;
  };
  site.boot = (async () => {
    const folder = localStorage.getItem('press-archive:drive-folder');
    if (folder) {
      const saved = await cache('catalog:' + folder);
      if (saved) return site.install(folder,saved.hash);
    }
    const file = await cache('last');
    if (file) await open(file,true);
  })().catch(error => { status.textContent = error.message; }).finally(() => { choose.disabled = false; });
})();
