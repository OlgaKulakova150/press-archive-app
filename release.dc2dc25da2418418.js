(() => {
  const release = document.querySelector('.pa-release');
  const button = release.querySelector('[data-update]');
  const status = release.querySelector('[data-update-status]');
  const apply = release.querySelector('[data-apply-update]');
  const time = release.querySelector('time');
  const { version, releasedAt } = release.dataset;
  const android = document.documentElement.hasAttribute('data-android');
  const hosted = !android && document.documentElement.hasAttribute('data-pages');
  const site = hosted ? new URL('./', location.href) : new URL('https://olgakulakova150.github.io/press-archive-app/');
  const format = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'short' });
  release.querySelector('[data-release-label]').textContent = 'Версия ' + version;
  time.dateTime = releasedAt;
  time.title = new Date(releasedAt).toISOString();
  time.textContent = 'Обновлена ' + format.format(new Date(releasedAt));

  button.addEventListener('click', async () => {
    button.disabled = true;
    apply.hidden = true;
    status.textContent = 'Проверяем…';
    try {
      const url = new URL(android ? 'android-version.json' : 'version.json', site);
      url.searchParams.set('check', Date.now());
      const response = await fetch(url, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error();
      const next = await response.json();
      if (!/^\d+\.\d+\.\d+$/.test(next.version) || !Number.isFinite(Date.parse(next.releasedAt))) throw new Error();
      const currentParts = version.split('.').map(Number);
      const difference = next.version.split('.').map((part, i) => Number(part) - currentParts[i]).find(value => value !== 0) ?? 0;
      if (difference < 0 || (difference === 0 && Date.parse(next.releasedAt) <= Date.parse(releasedAt))) {
        status.textContent = 'У вас актуальная версия.';
        return;
      }
      status.textContent = 'Доступна версия ' + next.version + ' от ' + format.format(new Date(next.releasedAt)) + '.';
      if (hosted) {
        const page = new URL(site);
        page.searchParams.set('v', next.version + '-' + Date.parse(next.releasedAt));
        page.hash = location.hash;
        apply.href = page.href;
        apply.textContent = 'Обновить до ' + next.version;
      } else if (android && /^\d+\.\d+\.\d+$/.test(next.version)) {
        apply.href = new URL('press-archive-' + next.version + '.apk', site).href;
        apply.textContent = 'Скачать обновление для Android';
      } else {
        apply.href = new URL('press-archive-' + next.version + '.zip', site).href;
        apply.textContent = 'Скачать версию ' + next.version;
      }
      apply.hidden = false;
    } catch {
      status.textContent = 'Не удалось проверить обновление. Попробуйте ещё раз.';
    } finally { button.disabled = false; }
  });
})();
