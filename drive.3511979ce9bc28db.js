(() => {
  const site = window.pressArchiveSite;
  const journal = window.pressArchiveNotes;
  const prefix = 'press-archive:';
  const folderKey = prefix + 'drive-folder';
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
    sessionStorage.setItem(prefix+'oauth-state', JSON.stringify({state,hash:location.hash,time:Date.now()}));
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
      history.replaceState(null,'',location.pathname+location.search+(flow?.hash || ''));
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
  async function request(url, options = {}) {
    const response = await fetch(url,{...options,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(options.binary ? 240000 : 45000),
      headers:{...options.headers,Authorization:'Bearer '+token.access}});
    if (response.status===401) {
      window.pressAndroid?.invalidate();
      token=null; sessionStorage.removeItem(prefix+'oauth');
      throw new Error('Сеанс Google истёк. Подключите Google Drive ещё раз.');
    }
    if (!response.ok) throw new Error('Google Drive вернул ошибку '+response.status+'. Повторите синхронизацию.');
    return response;
  }
  async function list(q) {
    const items=[]; let pageToken;
    do {
      const params=new URLSearchParams({q:'trashed = false and ('+q+')',pageSize:'1000',spaces:'drive',
        fields:'nextPageToken,files(id,name,size,md5Checksum,sha256Checksum,ownedByMe,shared,parents)'});
      if (pageToken) params.set('pageToken',pageToken);
      const result=await (await request(api+'files?'+params)).json();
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
  const media = (file, binary=false) => request(api+'files/'+file.id+'?alt=media',{binary});
  async function createFile(metadata) {
    const response=await request(api+'files?fields=id,name,size,ownedByMe,shared',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(metadata)});
    return response.json();
  }
  const series = ['notes','marks'];
  const queueKey = (folder,kind) => prefix+(kind === 'marks' ? 'marks-queue:' : 'queue:')+folder+':';
  const seriesFor = change => change.path[0] === 'marks' ? 'marks' : 'notes';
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
    }
    observed=next;
  }
  site.bindNotebook = (base,read,apply) => {
    if (!site.folder) return;
    book={base:journal.encode(base),read,apply};
    const first=prefix+'initialized:'+site.folder;
    observed=localStorage.getItem(first) ? journal.encode(read()) : book.base;
    capture();
    localStorage.setItem(first,'1');
  };
  site.captureNotebook=capture;
  async function upload(folder,kind,events) {
    const boundary='press_'+crypto.randomUUID();
    const metadata={name:kind+'-'+events[0].id+'.json',parents:[folder],mimeType:'application/json'};
    const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
      JSON.stringify(metadata),'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n',
      JSON.stringify({format:'press-archive-'+kind+'-v1',events}),'\r\n--'+boundary+'--']);
    return (await request('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
      {method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body})).json();
  }
  async function syncNotes(folder,files) {
    if (!book || site.folder!==folder) throw new Error('Ожидаем открытия каталога для синхронизации записей.');
    capture();
    const events=[];
    for (const file of files.filter(file=>/^(notes|marks)-[a-f0-9-]+\.json$/.test(file.name))) {
      if (file.shared || !file.ownedByMe || !idPattern.test(file.id)) throw new Error('Проверьте доступ к файлу читательских записей.');
      const key='journal:'+folder+':'+file.id+':'+file.md5Checksum;
      let chunk=await site.cache(key);
      if (!chunk) {
        chunk=await (await media(file)).json();
        const kind=file.name.split('-')[0];
        if (chunk.format!=='press-archive-'+kind+'-v1' || !Array.isArray(chunk.events)) throw new Error('Неизвестный формат записей Drive.');
        journal.merge(book.base,chunk.events);
        await site.cache(key,chunk);
      }
      events.push(...chunk.events);
    }
    const known=new Set(events.map(event=>event.id));
    const outgoing=pending(folder).filter(event=>!known.has(event.id)).sort((a,b)=>a.clock-b.clock||a.id.localeCompare(b.id));
    for (const kind of series) {
      const batch=outgoing.filter(event=>seriesFor(event.changes[0])===kind);
      if (!batch.length) continue;
      await upload(folder,kind,batch); events.push(...batch);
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
    status.textContent='Синхронизация…';
    const profile=await (await request(api+'about?fields=user(emailAddress)')).json();
    const email=profile.user?.emailAddress?.toLowerCase();
    const oldOwner=localStorage.getItem(prefix+'drive-owner');
    if (!email || (oldOwner && oldOwner!==email)) throw new Error('Выберите ранее подключённый аккаунт Google.');
    const previous=localStorage.getItem(folderKey);
    const privateFolders="mimeType = 'application/vnd.google-apps.folder' and 'me' in owners and ";
    let folders=await list(privateFolders+"appProperties has { key='pressArchive' and value='reader-v1' }");
    if (!folders.length && window.pressAndroid) {
      folders=await list(privateFolders+"name = '"+folderName+"'");
    }
    if (!folders.length && !previous) {
      if (window.pressAndroid) throw new Error('В этом аккаунте нет каталога Press Archive. Проверьте выбранный аккаунт Google.');
      folders.push(await createFile({name:folderName,mimeType:'application/vnd.google-apps.folder',appProperties:{pressArchive:'reader-v1'}}));
    }
    const folder=one(folders,folderName).id;
    if (previous && previous!==folder) throw new Error('Изменилась папка Drive. Проверьте подключение.');
    const files=await list("'"+folder+"' in parents");
    if (!files.some(file=>file.name==='reader.json.gz')) {
      if (previous || window.pressAndroid) throw new Error('Каталог отсутствует на Диске. Проверьте папку материалов.');
      files.push(await createFile({name:'reader.json.gz',parents:[folder],mimeType:'application/gzip'}));
    }
    const catalog=one(files,'reader.json.gz');
    localStorage.setItem(folderKey,folder); localStorage.setItem(prefix+'drive-owner',email);
    if (!Number(catalog.size)) throw new Error('Папка читалки готова. Ожидается первая загрузка материалов.');
    if (!/^[a-f0-9]{64}$/.test(catalog.sha256Checksum)) throw new Error('Google Drive проверяет новый каталог. Повторите позже.');
    if (site.folder===folder && book) await syncNotes(folder,files);
    const wasOpen=site.folder===folder && Boolean(book);
    const active=await site.install(folder,catalog.sha256Checksum,async()=> (await media(catalog,true)).arrayBuffer());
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
    const last=Date.parse(localStorage.getItem(prefix+'last:'+localStorage.getItem(folderKey))||'')||0;
    if (!document.hidden && Date.now()-last>=5*60*1000) run();
  });
})();
