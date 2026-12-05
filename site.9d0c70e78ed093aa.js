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
  async function lastFile(file) {
    const db = await database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', file ? 'readwrite' : 'readonly');
      const store = tx.objectStore('files');
      const request = file ? store.put(file, 'last') : store.get('last');
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  }
  let accept;
  const site = { archive: new Promise(resolve => { accept = resolve; }) };
  globalThis.pressArchiveSite = site;

  async function open(file, restore) {
    choose.disabled = true;
    change.disabled = true;
    status.textContent = 'Открываем архив…';
    try {
      const html = await file.text();
      const tag = /<script\s+type="application\/json"\s+id="archive-data"\s*>/i.exec(html);
      const end = tag ? html.indexOf('</script>', tag.index + tag[0].length) : -1;
      if (end < 0) throw new Error('Выберите снимок «Press Archive.html», собранный из каталога.');
      const data = JSON.parse(html.slice(tag.index + tag[0].length, end));
      if (!data.records || !Object.keys(data.records).length || !Array.isArray(data.pages) ||
          !Array.isArray(data.references) || !data.assets || !data.registry || !data.comments) {
        throw new Error('В этом снимке отсутствует каталог Press Archive.');
      }
      for (const asset of [...Object.values(data.assets), data.registry, ...data.pages.flatMap(page => page.documents ?? [])]) {
        if (typeof asset.bytes !== 'string' || asset.url || asset.pageUrl ||
            !['application/pdf','image/png','image/jpeg','text/plain','text/tab-separated-values'].includes(asset.type)) {
          throw new Error('В снимке найден неподдерживаемый тип файла.');
        }
      }
      if (!restore) {
        try { await lastFile(file); }
        catch {
          if (!accept) throw new Error('Браузер не смог сохранить выбранный файл. Откройте его в новой вкладке приложения.');
          document.querySelector('[data-open-warning]').textContent = 'После обновления потребуется снова выбрать файл архива.';
        }
      }
      if (!accept) { location.replace(location.pathname + location.search); return; }
      site.storageKey = 'press-archive-pages:notes:' + file.name;
      start.hidden = true;
      change.hidden = false;
      root.removeAttribute('data-site-empty');
      accept(data);
      accept = null;
      status.textContent = '';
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
  lastFile().then(file => file ? open(file, true) : undefined).catch(() => {}).finally(() => { choose.disabled = false; });
})();
