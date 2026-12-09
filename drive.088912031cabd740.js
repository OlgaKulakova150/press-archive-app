(() => {
  const site = window.pressArchiveSite;
  const journal = window.pressArchiveNotes;
  const prefix = 'press-archive:';
  const folderKey = prefix + 'drive-folder';
  const automaticSync = !new URLSearchParams(location.search).has('local');
  const api = 'https://www.googleapis.com/drive/v3/';
  const root = document.querySelector('[data-drive]');
  const syncButton = root.querySelector('[data-sync-now]');
  const connectButton = root.querySelector('[data-drive-connect]');
  const status = root.querySelector('[data-drive-status]');
  const stamp = root.querySelector('time');
  const setup = root.querySelector('[data-drive-setup]');
  const input = setup.querySelector('input');
  const reload = root.querySelector('[data-drive-reload]');
  const format = new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'medium'});
  const megabytes = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1});
  const folderName = 'Читалка Press Archive';
  const scope = 'https://www.googleapis.com/auth/drive.file';
  let token, busy, book, observed, restoring = false, callbackError = '';
  const idPattern = /^[A-Za-z0-9_-]+$/;
  function showTime() {
    const time = localStorage.getItem(prefix+'last:'+localStorage.getItem(folderKey));
    stamp.dateTime = time || '';
    stamp.textContent = time ? 'Последняя синхронизация ' + format.format(new Date(time)) : 'Синхронизации ещё не было';
  }
  function clientId() { return root.dataset.clientId || localStorage.getItem(prefix+'client') || ''; }
  function authorize(interactive) {
    if (window.pressAndroid) {
      window.pressAndroid.authorize(interactive).then(access => {
        token = { access, until: Date.now() + 45 * 60 * 1000 };
        callbackError = '';
        sessionStorage.removeItem(prefix+'login-required');
        return Promise.resolve(busy).then(() => run());
      }).catch(error => {
        callbackError=error.message;
        sessionStorage.setItem(prefix+'login-required','1');
        status.textContent=callbackError;
        connectButton.hidden=false;
      });
      return;
    }
    if (!clientId()) { setup.hidden = false; if (interactive) input.focus(); return; }
    const state = crypto.randomUUID();
    sessionStorage.setItem(prefix+'oauth-state', JSON.stringify({state,hash:location.hash,article:history.state?.pressArchiveArticle,time:Date.now()}));
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    const params = {client_id:clientId(), redirect_uri:new URL('./',location.href).href,
      response_type:'token',scope,state,prompt:interactive?'select_account':'none'};
    const email = localStorage.getItem(prefix+'drive-owner');
    if (email) params.login_hint=email;
    url.search = new URLSearchParams(params);
    location.assign(url.href);
  }
  function restoreAuth() {
    const result = new URLSearchParams(location.hash.slice(1));
    if (result.has('access_token') || result.has('error')) {
      const flow = JSON.parse(sessionStorage.getItem(prefix+'oauth-state') || 'null');
      sessionStorage.removeItem(prefix+'oauth-state');
      history.replaceState(flow?.article ? {pressArchiveArticle:flow.article} : null,'',location.pathname+location.search+(flow?.hash || ''));
      if (!flow || flow.state !== result.get('state') || Date.now()-flow.time>900000) {
        callbackError='Срок запроса входа истёк. Подключите Google Drive ещё раз.';
      } else if (result.has('error') || !result.get('access_token')) {
        callbackError='Google запрашивает подтверждение входа. Нажмите «Подключить Google Drive».';
      } else {
        const seconds = Number(result.get('expires_in'));
        if (!(seconds>0)) throw new Error('Google вернул недействительный сеанс.');
        sessionStorage.setItem(prefix+'oauth',JSON.stringify({access:result.get('access_token'),until:Date.now()+seconds*1000}));
        sessionStorage.removeItem(prefix+'login-required');
      }
      if (callbackError) {
        sessionStorage.removeItem(prefix+'oauth');
        sessionStorage.setItem(prefix+'login-required','1');
      }
    }
    token = JSON.parse(sessionStorage.getItem(prefix+'oauth') || 'null');
  }
  function ready() { return token?.access && token.until > Date.now()+30000; }
  async function request(url, step, {catalogSize = 0, ...options} = {}) {
    const attempts = options.method ? 1 : 2;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const controller = new AbortController();
      let timer;
      function resetTimeout() {
        clearTimeout(timer);
        timer = setTimeout(() => controller.abort(), catalogSize ? 60000 : 45000);
      }
      const label = step + '…' + (attempt === 1 ? '' : ' Повторная попытка.');
      let loaded = 0;
      let lastUpdate = Date.now();
      const total = catalogSize ? megabytes.format(catalogSize / 1000000) : '';
      function showProgress() {
        const percent = Math.min(100, Math.floor(loaded / catalogSize * 100));
        status.textContent = `${label} ${percent}% · ${megabytes.format(loaded / 1000000)} из ${total} МБ`;
      }
      if (catalogSize) showProgress();
      else status.textContent = label;
      resetTimeout();
      try {
        const response = await fetch(url, {...options, cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer',
          signal:controller.signal, headers:{...options.headers, Authorization:'Bearer '+token.access}});
        if (response.status === 401) {
          window.pressAndroid?.invalidate();
          token = null;
          sessionStorage.removeItem(prefix+'oauth');
          throw new Error('Сеанс Google истёк. Подключите Google Drive ещё раз.');
        }
        if (!response.ok) throw new Error(step + '. Google Drive вернул ошибку ' + response.status + '.');
        if (catalogSize) {
          resetTimeout();
          const chunks = new TransformStream({
            transform(chunk, stream) {
              resetTimeout();
              loaded += chunk.byteLength;
              const now = Date.now();
              if (loaded === catalogSize || now - lastUpdate >= 1500) {
                showProgress();
                lastUpdate = now;
              }
              stream.enqueue(chunk);
            }
          });
          return await new Response(response.body.pipeThrough(chunks)).arrayBuffer();
        }
        if (options.method === 'PATCH') return;
        return await response.json();
      } catch (error) {
        if (!controller.signal.aborted) throw error;
        if (attempt === attempts) throw new Error(step + '. Истекло время ожидания ответа Google Drive.');
      } finally {
        clearTimeout(timer);
      }
    }
  }
  async function list(q, step) {
    const items=[]; let pageToken;
    do {
      const params=new URLSearchParams({q:'trashed = false and ('+q+')',pageSize:'1000',spaces:'drive',
        fields:'nextPageToken,files(id,name,size,md5Checksum,sha256Checksum,ownedByMe,shared,parents)'});
      if (pageToken) params.set('pageToken',pageToken);
      const result=await request(api+'files?'+params,step);
      items.push(...result.files); pageToken=result.nextPageToken;
    } while (pageToken);
    return items;
  }
  function one(files,name) {
    const found=files.filter(file=>file.name===name);
    if (found.length!==1 || !idPattern.test(found[0].id) || found[0].shared || !found[0].ownedByMe)
      throw new Error('В личной папке Drive требуется один файл «'+name+'».');
    return found[0];
  }
  const media = (file, step, options) => request(api+'files/'+file.id+'?alt=media',step,options);
  function createFile(metadata, step) {
    return request(api+'files?fields=id,name,size,ownedByMe,shared',step,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(metadata)});
  }
  const series = ['notes','marks','bookmarks'];
  const queueKey = (folder,kind) => prefix+(kind === 'notes' ? '' : kind+'-')+'queue:'+folder+':';
  const seriesFor = change => ['marks','bookmarks'].includes(change.path[0]) ? change.path[0] : 'notes';
  let bookmarkTimer;
  function flushBookmarks() {
    if (!ready() || !navigator.onLine || !site.folder) return;
    const queued = queueKey(site.folder,'bookmarks');
    Promise.resolve(busy).then(() => {
      if (Object.keys(localStorage).some(key=>key.startsWith(queued))) run();
    });
  }
  function pending(folder) {
    const prefixes=series.map(kind=>queueKey(folder,kind));
    return Object.keys(localStorage).filter(key=>prefixes.some(prefix=>key.startsWith(prefix))).map(key=>JSON.parse(localStorage.getItem(key)));
  }
  function capture() {
    if (!book || restoring) return;
    const next=journal.encode(book.read()), changes=journal.diff(observed,next);
    for (const kind of series) {
      const subset=changes.filter(change=>seriesFor(change)===kind);
      if (!subset.length) continue;
      const key=prefix+'clock:'+site.folder;
      const event={id:crypto.randomUUID(),clock:Number(localStorage.getItem(key)||0)+1,changes:subset};
      localStorage.setItem(queueKey(site.folder,kind)+event.id,JSON.stringify(event));
      localStorage.setItem(key,event.clock);
      if (kind === 'bookmarks') {
        clearTimeout(bookmarkTimer);
        bookmarkTimer = setTimeout(flushBookmarks, 800);
      }
    }
    observed=next;
  }
  site.bindNotebook = (base,read,apply,onSynced) => {
    if (!site.folder) return;
    book={base:journal.encode(base),read,apply,onSynced};
    const first=prefix+'initialized:'+site.folder;
    observed=localStorage.getItem(first) ? journal.encode(read()) : book.base;
    capture();
    localStorage.setItem(first,'1');
  };
  site.captureNotebook=capture;
  async function upload(folder,kind,events,filename) {
    const boundary='press_'+crypto.randomUUID();
    const metadata={name:filename ?? kind+'-'+events[0].id+'.json',parents:[folder],mimeType:'application/json'};
    const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
      JSON.stringify(metadata),'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n',
      JSON.stringify({format:'press-archive-'+kind+'-v1',events}),'\r\n--'+boundary+'--']);
    return request('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
      'Сохраняем читательские записи',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
  }
  async function syncNotes(folder,files) {
    if (!book || site.folder!==folder) throw new Error('Ожидаем открытия каталога для синхронизации записей.');
    capture();
    const events=[];
    const deviceKey=prefix+'bookmark-device:'+folder;
    if (!localStorage.getItem(deviceKey)) localStorage.setItem(deviceKey,crypto.randomUUID());
    const deviceFile='bookmarks-'+localStorage.getItem(deviceKey)+'.json';
    let ownBookmarks;
    for (const file of files.filter(file=>/^(notes|marks|bookmarks)-[a-f0-9-]+\.json$/.test(file.name))) {
      if (file.shared || !file.ownedByMe || !idPattern.test(file.id)) throw new Error('Проверьте доступ к файлу читательских записей.');
      const kind=file.name.split('-')[0];
      const mutable=kind==='bookmarks';
      const key='journal:'+folder+':'+file.id+(mutable ? '' : ':'+file.md5Checksum);
      const cached=await site.cache(key);
      let chunk=mutable ? (file.md5Checksum && cached?.checksum===file.md5Checksum ? cached.chunk : null) : cached;
      if (!chunk) {
        chunk=await media(file,'Загружаем читательские записи');
        if (chunk.format!=='press-archive-'+kind+'-v1' || !Array.isArray(chunk.events)) throw new Error('Неизвестный формат записей Drive.');
        if (chunk.events.some(e=>!Array.isArray(e.changes) || e.changes.some(c=>seriesFor(c)!==kind))) throw new Error('Некорректный тип записей Drive.');
        journal.merge(book.base,chunk.events);
        await site.cache(key,mutable ? {checksum:file.md5Checksum,chunk} : chunk);
      }
      if (file.name===deviceFile) ownBookmarks={file,chunk};
      events.push(...chunk.events);
    }
    const known=new Set(events.map(event=>event.id));
    const outgoing=pending(folder).filter(event=>!known.has(event.id)).sort((a,b)=>a.clock-b.clock||a.id.localeCompare(b.id));
    for (const kind of series) {
      const batch=outgoing.filter(event=>seriesFor(event.changes[0])===kind);
      if (!batch.length) continue;
      if (kind === 'bookmarks') {
        const compact=journal.compactBookmarks([...(ownBookmarks?.chunk.events ?? []),...batch]);
        if (ownBookmarks) {
          await request('https://www.googleapis.com/upload/drive/v3/files/'+ownBookmarks.file.id+'?uploadType=media','Сохраняем закладки',{
            method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({format:'press-archive-bookmarks-v1',events:compact})
          });
        } else await upload(folder,kind,compact,deviceFile);
      } else await upload(folder,kind,batch);
      events.push(...batch);
      for (const event of batch) known.add(event.id);
    }
    // Include edits made while requests were in flight. They remain queued until acknowledged.
    capture();
    const all=[...events,...pending(folder)];
    const key=prefix+'clock:'+folder;
    localStorage.setItem(key,all.reduce((clock,event)=>Math.max(clock,event.clock),Number(localStorage.getItem(key)||0)));
    const combined=journal.merge(book.base,all);
    if (JSON.stringify(combined)!==JSON.stringify(observed)) {
      restoring=true;
      try {book.apply(journal.decode(combined)); observed=journal.encode(book.read());}
      finally {restoring=false;}
    }
    for (const event of pending(folder)) {
      if (known.has(event.id)) localStorage.removeItem(queueKey(folder,seriesFor(event.changes[0]))+event.id);
    }
    book.onSynced();
  }
  function edited() {
    return [...document.querySelectorAll('[data-reference-form]:not([hidden]),[data-inline-reference-body] textarea:not([readonly])')].some(el=>el.getClientRects().length) ||
      document.activeElement?.matches('textarea,input:not([type=button])');
  }
  async function perform(manual) {
    await site.boot;
    if (!navigator.onLine) throw new Error('Нет сети. Записи сохранены на устройстве.');
    if (!ready()) {
      if (manual || (localStorage.getItem(folderKey) && !sessionStorage.getItem(prefix+'login-required') && !edited())) authorize(manual);
      if (!manual && !callbackError && !localStorage.getItem(folderKey)) return;
      status.textContent=callbackError || 'Требуется подключение Google Drive.';
      return;
    }
    const profile=await request(api+'about?fields=user(emailAddress)','Проверяем аккаунт Google');
    const email=profile.user?.emailAddress?.toLowerCase();
    const oldOwner=localStorage.getItem(prefix+'drive-owner');
    if (!email || (oldOwner && oldOwner!==email)) throw new Error('Выберите ранее подключённый аккаунт Google.');
    const previous=localStorage.getItem(folderKey);
    const privateFolders="mimeType = 'application/vnd.google-apps.folder' and 'me' in owners and ";
    const findFolder='Ищем папку Press Archive';
    let folders=await list(privateFolders+"appProperties has { key='pressArchive' and value='reader-v1' }",findFolder);
    if (!folders.length && window.pressAndroid) {
      folders=await list(privateFolders+"name = '"+folderName+"'",findFolder);
    }
    if (!folders.length && !previous) {
      if (window.pressAndroid) throw new Error('В этом аккаунте нет каталога Press Archive. Проверьте выбранный аккаунт Google.');
      folders.push(await createFile({name:folderName,mimeType:'application/vnd.google-apps.folder',appProperties:{pressArchive:'reader-v1'}},'Создаём папку Press Archive'));
    }
    const folder=one(folders,folderName).id;
    if (previous && previous!==folder) throw new Error('Изменилась папка Drive. Проверьте подключение.');
    const files=await list("'"+folder+"' in parents",'Проверяем файлы в папке Press Archive');
    if (!files.some(file=>file.name==='reader.json.gz')) {
      if (previous || window.pressAndroid) throw new Error('Каталог отсутствует на Диске. Проверьте папку материалов.');
      files.push(await createFile({name:'reader.json.gz',parents:[folder],mimeType:'application/gzip'},'Создаём файл каталога'));
    }
    const catalog=one(files,'reader.json.gz');
    localStorage.setItem(folderKey,folder); localStorage.setItem(prefix+'drive-owner',email);
    const catalogSize=Number(catalog.size);
    if (!catalogSize) throw new Error('Папка читалки готова. Ожидается первая загрузка материалов.');
    if (!/^[a-f0-9]{64}$/.test(catalog.sha256Checksum)) throw new Error('Google Drive проверяет новый каталог. Повторите позже.');
    if (site.folder===folder && book) await syncNotes(folder,files);
    const wasOpen=site.folder===folder && Boolean(book);
    const active=await site.install(folder,catalog.sha256Checksum,
      ()=>media(catalog,'Загружаем каталог газет',{catalogSize}),
      step=>{status.textContent=step;});
    if (!active) {
      reload.hidden=false;
      status.textContent='Новый каталог сохранён. Откройте его после завершения редактирования.';
      if (!edited()) location.reload();
      return;
    }
    if (!wasOpen) await syncNotes(folder,files);
    localStorage.setItem(prefix+'last:'+folder,new Date().toISOString());
    showTime(); status.textContent='Синхронизировано с Google Drive.';
  }
  function run(manual=false) {
    if (!manual && !automaticSync) return Promise.resolve();
    if (busy) return busy;
    syncButton.disabled=true;
    const task=()=>perform(manual);
    busy=Promise.resolve().then(()=>navigator.locks ? navigator.locks.request('press-archive-drive-sync',task) : task())
      .then(()=>{connectButton.hidden=Boolean(ready() && localStorage.getItem(folderKey));})
      .catch(error=>{connectButton.hidden=false;status.textContent=error.message || 'Ошибка синхронизации.';})
      .finally(()=>{busy=null;syncButton.disabled=false;});
    return busy;
  }
  if (!window.pressAndroid) restoreAuth();
  showTime();
  if (callbackError) status.textContent=callbackError;
  connectButton.onclick=()=>authorize(true);
  syncButton.onclick=()=>run(true);
  reload.onclick=()=>location.reload();
  setup.onsubmit=event=>{
    event.preventDefault();
    if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(input.value.trim())) {status.textContent='Введите публичный Client ID веб-приложения.';return;}
    localStorage.setItem(prefix+'client',input.value.trim());setup.hidden=true;authorize(true);
  };
  run();
  setInterval(()=>run(),5*60*1000);
  addEventListener('online',()=>run());
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) flushBookmarks();
    else if (site.folder) run();
  });
})();
