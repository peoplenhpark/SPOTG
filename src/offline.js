// The installation URL and public shell never include the document key.
const web = !guide.files.length && ['https:', 'http:'].includes(location.protocol);
const standalone = matchMedia('(display-mode: standalone)');
let installEvent, installed = false, shellReady = false;
function updateInstall() {
  const inApp = installed || standalone.matches || navigator.standalone;
  const label = !navigator.onLine ? '오프라인' : inApp ? '오프라인 관리' : '앱 설치';
  $('appMenu').querySelector('span').textContent = label;
  $('appMenu').querySelector('use').setAttribute('href', inApp && shellReady ? '#check' : '#install');
  $('setupTitle').textContent = inApp ? 'SPOTG 저장 관리' : 'SPOTG 앱 설치';
  $('installBlock').hidden = !!inApp;
  $('installApp').hidden = !installEvent;
  const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  $('installHelp').textContent = installEvent
    ? '홈 화면에서 SPOTG를 바로 열 수 있습니다.'
    : apple ? 'Safari에서 공유 → 홈 화면에 추가를 누르세요. ‘웹 앱으로 열기’가 보이면 켠 뒤 추가하세요.'
    : /Android/.test(navigator.userAgent)
    ? 'Chrome의 ⋮ 메뉴에서 ‘설치 및 바로가기 만들기’ 또는 ‘홈 화면에 추가’를 누른 뒤 ‘설치’를 선택하세요.'
    : 'Chrome이나 Edge 주소창의 설치 아이콘 또는 브라우저 메뉴에서 앱 설치를 선택하세요.';
  $('hint').textContent = navigator.onLine ? '시간을 누르면 해당 장면이 열립니다' : '동영상은 인터넷 연결이 필요합니다';
}
function shellStatus(text) {
  $('guideStatus').textContent = $('setupStatus').textContent = text;
}
function waitForActivation(worker) {
  if (!worker) return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const timer = setTimeout(()=>finish(false),25000);
    function finish(ok) {
      clearTimeout(timer);
      worker.removeEventListener('statechange',check);
      if (ok) resolve(); else reject(new Error('App update unavailable'));
    }
    function check() {
      if (worker.state==='activated' || worker.state==='redundant') finish(worker.state==='activated');
    }
    worker.addEventListener('statechange',check);
    check();
  });
}
function savingResources() {
  return !$('bookProgress').hidden || (!$('docActions').hidden && $('saveDocs').disabled);
}
async function refreshApp() {
  const button = $('refreshApp');
  if (!navigator.onLine) return notice('인터넷에 연결한 뒤 새로고침하세요.');
  if (button.disabled) return;
  if (savingResources()) return notice('자료를 저장한 뒤 새로고침하세요.');
  button.disabled = true;
  button.querySelector('span').textContent = '확인 중';
  try {
    const registration = await navigator.serviceWorker?.getRegistration('./');
    if (registration?.scope===new URL('./',location.href).href) {
      if (!registration.installing && !registration.waiting) await registration.update();
      await waitForActivation(registration.installing || registration.waiting || registration.active);
    }
    if (savingResources()) return notice('자료를 저장한 뒤 새로고침하세요.');
    location.reload();
  } catch {
    notice('업데이트를 확인하지 못했습니다. 연결을 확인하고 다시 시도하세요.');
  } finally {
    button.disabled = false;
    button.querySelector('span').textContent = '새로고침';
  }
}
async function prepareShell() {
  const sw = navigator.serviceWorker;
  if (!sw) return shellStatus('이 브라우저는 가이드 오프라인 저장을 지원하지 않습니다.');
  shellStatus('기능 가이드 저장 중…');
  try {
    const registration = await sw.getRegistration('./');
    if (!registration?.active || registration.scope !== new URL('./',location.href).href || navigator.onLine) {
      await sw.register('./sw.js', { scope:'./', updateViaCache:'none' });
    }
    const ready = await Promise.race([
      sw.ready,
      new Promise((_, reject) => setTimeout(reject, 15000))
    ]);
    if (ready.scope !== new URL('./',location.href).href) throw Error();
    shellReady = true;
    shellStatus('차량 기능 '+featureCount+'개 · 차량 운용 '+operationCount+'개 · 목록 오프라인 사용 가능');
    updateInstall();
  } catch {
    shellStatus('가이드 저장을 확인하지 못했습니다. 연결 후 다시 열어 주세요.');
  }
}
if (web) {
  $('model').hidden = true;
  $('appMenu').parentElement.hidden = false;
  $('refreshApp').onclick = refreshApp;
  const startupURL = new URL(location.href);
  if (startupURL.searchParams.get('spotg-updated')==='1') {
    startupURL.searchParams.delete('spotg-updated');
    history.replaceState(history.state,'',startupURL);
  }
  $('appMenu').onclick = () => { updateInstall(); $('setup').showModal(); };
  $('closeSetup').onclick = () => $('setup').close();
  $('manageDocs').onclick = () => {
    $('setup').close();
    location.hash = document.querySelector('nav [data-tab="refs"]').hash;
    window.scrollTo(0,0);
  };
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installEvent = event;
    updateInstall();
  });
  $('installApp').onclick = async () => {
    if (!installEvent) return;
    const prompt = installEvent;
    installEvent = null;
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === 'accepted') $('setup').close();
    } catch { /* The platform menu remains available. */ }
    updateInstall();
  };
  window.addEventListener('appinstalled', () => {
    installed = true;
    installEvent = null;
    $('setup').close();
    updateInstall();
  });
  standalone.addEventListener?.('change', updateInstall);
  window.addEventListener('online', () => { updateInstall(); if (!shellReady) prepareShell(); });
  window.addEventListener('offline', updateInstall);
  document.addEventListener('click', event => {
    if (!event.defaultPrevented && !navigator.onLine && event.target.closest('a[href^="https://"]')) {
      event.preventDefault();
      notice('이 외부 링크는 인터넷 연결이 필요합니다.');
    }
  });
  updateInstall();
  prepareShell();
}

// Save a single authenticated bundle and a non-exportable CryptoKey atomically.
// The app stores no plaintext document or URL in IndexedDB.
function libraryStore(action, value, slot = 'docs') {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('spotg-library-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('offline');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction('offline', action === 'read' ? 'readonly' : 'readwrite');
        const store = tx.objectStore('offline');
        const op = action === 'read' ? store.get(slot) :
          action === 'save' ? store.put(value, slot) : store.delete(slot);
        tx.oncomplete = () => resolve(op.result);
        tx.onabort = () => reject(tx.error);
      } catch (err) { reject(err); }
      finally { db.close(); }
    };
  });
}
async function documentKey(code) {
  const raw = atob(code.replaceAll('-','+').replaceAll('_','/') + '=');
  return crypto.subtle.importKey('raw', Uint8Array.from(raw,c=>c.charCodeAt(0)), 'AES-GCM', false, ['decrypt']);
}
async function decryptDocs({key, bytes}) {
  const data = await crypto.subtle.decrypt({name:'AES-GCM', iv:bytes.subarray(0,12)}, key, bytes.subarray(12));
  return JSON.parse(new TextDecoder().decode(data));
}
async function downloadDocs(key) {
  const res = await fetch('./library.bin', { credentials:'omit', redirect:'error', cache:'no-store', signal:AbortSignal.timeout?.(25000) });
  if (!res.ok) throw Error();
  const record = { key, bytes:new Uint8Array(await res.arrayBuffer()), date:Date.now() };
  return { record, docs:await decryptDocs(record) };
}
function clearFiles() {
  if (viewer.open) viewer.close();
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
  files = [];
  $('fileList').replaceChildren();
  $('referenceCall').hidden = true;
  $('fileCount').textContent = '';
}
let currentRecord, localCopy = false, activeCode = '', pastedCode = '', loadNumber = 0;
function docMessage(text = '') {
  $('docMessage').textContent = text;
  $('docMessage').hidden = !text;
}
function showActions(...actions) {
  $('docActions').hidden = !actions.length;
  for (const button of $('docActions').children) {
    button.hidden = !actions.includes(button.id);
    button.disabled = false;
  }
}
function setBusy(message) {
  docMessage(message);
  for (const button of $('docActions').children) button.disabled = true;
}
function displayDocs(record, docs, stored) {
  clearFiles();
  currentRecord = record;
  files = docs;
  localCopy = stored;
  $('linkForm').hidden = true;
  $('docLink').value = '';
  drawFiles();
  docMessage();
  $('fileStatus').textContent = stored ? '오프라인 저장됨' : '링크로 열람 중';
  $('privacy').textContent = stored
    ? new Date(record.date).toLocaleDateString('ko-KR') + ' 저장 · 이 기기에서 앱을 열 수 있는 사람은 서류도 볼 수 있습니다. PDF는 기존 암호로 여세요.'
    : '본인 기기에 저장하면 인터넷 없이도 서류를 열 수 있습니다. 이 주소를 받은 사람도 서류를 볼 수 있습니다. PDF는 기존 암호로 여세요.';
  showActions(...(stored ? ['refreshDocs','removeDocs'] : ['saveDocs']), ...(activeCode ? ['copyLink'] : []));
}
function promptForLink() {
  $('linkForm').hidden = false;
  $('privacy').textContent = '서류용 링크를 한 번 연결한 뒤 오프라인으로 저장하세요. 링크를 받은 사람도 서류를 볼 수 있습니다.';
  $('fileStatus').textContent = '연결 전';
  showActions('connectDocs');
}
async function showSharedFiles(code) {
  if (currentRecord && code === activeCode && !localCopy) return;
  const load = ++loadNumber;
  activeCode = code;
  currentRecord = null;
  localCopy = false;
  clearFiles();
  $('personal').hidden = false;
  $('linkForm').hidden = true;
  $('docLink').value = '';
  $('fileStatus').textContent = '확인 중';
  $('privacy').textContent = '기기에 저장된 서류를 확인하고 있습니다.';
  docMessage();
  showActions();
  const stored = await libraryStore('read').catch(()=>null);
  if (load !== loadNumber) return;
  if (!code && !stored) return promptForLink();
  try {
    const key = code ? await documentKey(code) : stored.key;
    if (stored) {
      try {
        const docs = await decryptDocs({key, bytes:stored.bytes});
        if (load === loadNumber) displayDocs(stored,docs,true);
        return;
      } catch {
        if (!code) throw Error();
      }
    }
    if (load !== loadNumber) return;
    $('privacy').textContent = '차량 서류를 불러오고 있습니다.';
    const {record,docs} = await downloadDocs(key);
    if (load === loadNumber) displayDocs(record,docs,false);
  } catch {
    if (load !== loadNumber) return;
    promptForLink();
    $('fileStatus').textContent = '열기 실패';
    docMessage('인터넷에 연결한 뒤 서류가 포함된 전체 링크를 확인해 주세요.');
    showActions('connectDocs','retry',...(stored ? ['removeDocs'] : []));
  }
}
$('retry').onclick = () => showSharedFiles(activeCode);
$('connectDocs').onclick = () => {
  try {
    const link = new URL($('docLink').value.trim());
    const match = /^#(?:guide|operations|saved|refs)\/([\w-]{43})$/.exec(link.hash);
    if (!match || link.origin !== location.origin || !['./','./index.html'].some(p=>new URL(p,location.href).pathname === link.pathname)) throw Error();
    $('docLink').value = '';
    // Import only the fragment in memory. Never navigate to pasted input.
    pastedCode = match[1];
    showSharedFiles(pastedCode);
  } catch { docMessage('SPOTG 서류용 링크를 # 뒤의 문자까지 모두 붙여넣어 주세요.'); }
};
$('docLink').onkeydown = e => { if (e.key === 'Enter') $('connectDocs').click(); };
$('copyLink').onclick = async () => {
  if (!activeCode) return;
  try {
    await navigator.clipboard.writeText(new URL('./#refs/' + activeCode,location.href).href);
    notice('서류용 링크를 복사했습니다. 공유에 주의하세요.');
  } catch { docMessage('기존 서류용 링크를 직접 복사해 주세요.'); }
};
async function saveLibrary(refresh) {
  const load = loadNumber;
  setBusy(refresh ? '최신 서류를 확인하는 중…' : '이 기기에 저장하는 중…');
  try {
    if (!refresh) navigator.storage?.persist?.().catch(()=>{});
    const {record,docs} = refresh ? await downloadDocs(currentRecord.key) : {record:currentRecord,docs:files};
    if (load !== loadNumber) return;
    await libraryStore('save',record);
    if (load !== loadNumber) return;
    pastedCode = '';
    displayDocs(record,docs,true);
    docMessage(shellReady ? '저장 완료 · 인터넷 없이 앱을 다시 열어도 볼 수 있습니다.' : '서류 저장 완료 · 위에서 가이드 저장 상태도 확인하세요.');
  } catch {
    if (load !== loadNumber) return;
    displayDocs(currentRecord,files,localCopy);
    docMessage(refresh ? '새로 받지 못했습니다. 기존 저장본은 그대로 유지됩니다.' : '저장하지 못했습니다. 브라우저의 저장 공간과 개인 정보 보호 설정을 확인하세요.');
  }
}
$('saveDocs').onclick = () => saveLibrary(false);
$('refreshDocs').onclick = () => saveLibrary(true);
$('removeDocs').onclick = async () => {
  if (!confirm('이 기기에 저장한 차량 서류를 삭제할까요? 원본과 서류용 링크는 유지됩니다.')) return;
  try {
    await libraryStore('delete');
    pastedCode = '';
    currentRecord = null;
    history.replaceState(null,'','#refs');
    changeTab();
    notice('이 기기의 서류 저장본을 삭제했습니다.');
  } catch { docMessage('저장본을 삭제하지 못했습니다. 다시 시도해 주세요.'); }
};
