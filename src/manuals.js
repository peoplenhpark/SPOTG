// Download directly from Kia into the user's browser. No third-party scripts or HTML are served from SPOTG.
if (web) {
  const pdfSource = $('openPDF').href;
  const origin = new URL(pdfSource).origin;
  const pageURL = a => a.href.split('#')[0];
  const links = [...$('catalogTable').querySelectorAll('a.manual,a.related')].filter(a => a.origin === origin);
  const topics = [...new Set(links.map(pageURL))];
  const ids = url => links.filter(a => pageURL(a) === url && a.hash).map(a => a.hash.slice(1));
  const slot = 'kia-manual-2026-v1';
  const preference = slot + ':prefer';
  $('preferBooks').checked = true;
  try { $('preferBooks').checked = localStorage.getItem(preference) !== 'false'; } catch {}
  $('preferBooks').onchange = () => {
    try { localStorage.setItem(preference,String($('preferBooks').checked)); } catch {}
  };
  const books = { pages:{}, pdf:null, date:0 };
  const loadBooks = libraryStore('read',null,slot).then(value => {
    if (value) Object.assign(books,value);
  }).catch(()=>{});
  let pdfURL, busy = false;
  const present = url => Array.isArray(books.pages[url]) &&
    ids(url).every(id => books.pages[url].some(part => part.id === id));
  function renderBooks(message) {
    const count = topics.filter(present).length;
    const full = books.pdf && count === topics.length;
    $('bookState').textContent = busy ? '저장 중' : full ? '오프라인 저장됨' :
      books.pdf || count ? '일부 저장됨' : '온라인';
    $('bookInfo').textContent = message || (full
      ? '161개 항목의 기아 설명서 본문을 저장했습니다. 그림은 PDF나 온라인 원문에서 확인하세요. 영상과 Apple 지원은 인터넷이 필요합니다.'
      : count || books.pdf ? (books.pdf ? 'PDF 저장됨' : 'PDF 미저장')+' · 본문 '+count+' / '+topics.length+'편 저장됨. 연결 후 나머지를 받을 수 있습니다.'
      : 'PDF와 항목별 기아 설명서 본문을 이 기기에 저장합니다. 약 14 MB를 받는 동안 이 화면을 열어 두세요.');
    $('bookProgress').hidden = !busy;
    $('storeBooks').disabled = busy;
    $('storeBooks').textContent = busy ? '저장 중…' : full ? '새로 받기' : count || books.pdf ? '이어서 저장' : '설명서 오프라인 저장';
    $('forgetBooks').hidden = busy || !(count || books.pdf);
    $('preferLabel').hidden = !count;
    $('exportPDF').hidden = !books.pdf;
    if (pdfURL) URL.revokeObjectURL(pdfURL);
    pdfURL = books.pdf ? URL.createObjectURL(books.pdf) : '';
    $('openPDF').href = pdfURL || pdfSource;
    $('exportPDF').href = pdfURL;
  }

  // Keep headings, lists and warnings in reading order. Only text nodes enter the live document.
  function readTopic(source) {
    const template = document.createElement('template');
    template.innerHTML = source;
    const root = template.content.querySelector('.topic-contents, #root, .wh_topic_content');
    if (!root) throw Error('Unknown manual format');
    root.querySelectorAll('script,style,noscript,button,nav,iframe,svg,.fontChangeDiv,.containd-section,.zoom_icon2').forEach(el=>el.remove());
    const clean = s => s.replace(/\s+/g,' ').trim();
    const parts = [{title:'',id:'',text:''}];
    function walk(node) {
      const part = parts.at(-1);
      if (node.nodeType === Node.TEXT_NODE) {
        part.text += node.textContent.replace(/\s+/g,' ');
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (/^H[1-6]$/.test(node.tagName)) {
        parts.push({title:clean(node.textContent),id:node.id,text:''});
        return;
      }
      if (node.tagName === 'IMG') {
        if (node.alt && node.alt.length < 40) part.text += ' '+node.alt+' ';
        return;
      }
      const block = /^(BR|LI|P|DIV|TR|DT|DD|SECTION|UL|OL)$/.test(node.tagName);
      if (block) part.text += '\n';
      if (node.tagName === 'LI') part.text += '• ';
      for (const child of node.childNodes) walk(child);
      if (block) parts.at(-1).text += '\n';
      if (/^T[DH]$/.test(node.tagName)) parts.at(-1).text += '  ';
    }
    walk(root);
    for (const part of parts) {
      part.text = part.text.split('\n').map(clean).filter(Boolean).join('\n')
        .replace(/^•\n(?!•)/gm,'• ').replace(/^•$/gm,'').trim();
    }
    const result = parts.filter(p=>p.title || p.text);
    if (!result.some(p=>/[가-힣]/.test(p.title+p.text))) throw Error('Missing text');
    return result;
  }
  async function officialFile(url) {
    const response = await fetch(url,{mode:'cors', credentials:'omit', referrerPolicy:'no-referrer',
      cache:'no-cache', signal:AbortSignal.timeout?.(30000)});
    if (!response.ok || new URL(response.url).origin !== origin) throw Error('Unavailable');
    return response;
  }
  async function storeBooks() {
    if (busy) return;
    if (!navigator.onLine) return notice('인터넷에 연결한 뒤 저장하세요.');
    busy = true;
    const refresh = books.pdf && topics.every(present);
    const queue = topics.filter(url => refresh || !present(url));
    const bar = $('bookProgress');
    bar.max = topics.length + 1;
    bar.value = topics.length - queue.length;
    renderBooks('기아 공식 설명서를 준비하고 있습니다.');
    let failed = 0;
    const save = () => libraryStore('save',books,slot);
    try {
      navigator.storage?.persist?.().catch(()=>{});
      if (!books.pdf || refresh) {
        try {
          const file = await (await officialFile(pdfSource)).blob();
          if (file.size < 100000 || await file.slice(0,5).text() !== '%PDF-') throw Error('Not a PDF');
          books.pdf = file;
        } catch { failed++; }
        await save();
      }
      bar.value++;
      // Keep concurrency low, checkpoint partial progress and retry missing sections on demand.
      while (queue.length && navigator.onLine) {
        await Promise.all(queue.splice(0,3).map(async url=>{
          try {
            const parts = readTopic(await (await officialFile(url)).text());
            if (!ids(url).every(id=>parts.some(p=>p.id===id))) throw Error('Section changed');
            books.pages[url] = parts;
          } catch { failed++; }
          bar.value++;
        }));
        $('bookInfo').textContent = '기아 설명서 본문을 확인하고 있습니다. '+(topics.length-queue.length)+' / '+topics.length;
        if (queue.length % 15 < 3) await save();
      }
      books.date = Date.now();
      await save();
      busy = false;
      renderBooks(failed && refresh ? '일부 자료를 갱신하지 못해 이전 저장본을 유지했습니다.' : '');
    } catch {
      busy = false;
      const stored = await libraryStore('read',null,slot).catch(()=>null);
      Object.assign(books, stored || {pdf:null,pages:{},date:0});
      renderBooks('저장 공간 또는 브라우저 설정을 확인한 뒤 다시 시도하세요.');
    }
  }
  function viewChapter(a) {
    const parts = books.pages[pageURL(a)];
    if (!parts) return notice('참고자료에서 설명서를 먼저 저장하세요.');
    const content = $('bookContent');
    content.replaceChildren();
    const row = a.closest('tr');
    $('readerTitle').textContent = row.querySelector('strong').textContent;
    $('readerSource').textContent = (a.href.includes('/ivi/') ? '기아 ccNC' :
      a.href.includes('/2023/') ? '스포티지 HEV 2023' : '스포티지 HEV 2026')+' · 본문 저장본';
    $('readerWeb').href = a.href;
    $('readerWeb').hidden = !navigator.onLine;
    $('readerPDF').hidden = !pdfURL || !a.href.includes('/2026/');
    $('readerPDF').href = pdfURL;
    let target;
    const hint = document.createElement('p');
    hint.className = 'privacy';
    hint.textContent = a.href.endsWith('/Video.html') ? '영상은 인터넷 연결 후 원문에서 재생할 수 있습니다.'
      : '그림과 기호는 원문이나 PDF에서 확인하세요.';
    content.append(hint);
    for (const part of parts) {
      if (part.title) {
        const h = document.createElement('h3');
        h.textContent = part.title;
        if (part.id && '#'+part.id === a.hash) { h.className = 'current'; target = h; }
        content.append(h);
      }
      if (part.text) {
        const p = document.createElement('p');
        p.textContent = part.text;
        content.append(p);
      }
    }
    $('reader').showModal();
    content.scrollTop = 0;
    if (target) content.scrollTop = target.getBoundingClientRect().top - content.getBoundingClientRect().top - 16;
  }
  $('closeReader').onclick = () => $('reader').close();
  $('storeBooks').onclick = storeBooks;
  $('forgetBooks').onclick = async () => {
    if (busy || !confirm('이 기기의 설명서 PDF와 저장한 본문을 삭제할까요? 차량 서류는 유지됩니다.')) return;
    try {
      await libraryStore('delete',null,slot);
      Object.assign(books,{pdf:null,pages:{},date:0});
      renderBooks();
    } catch { notice('설명서 저장본을 삭제하지 못했습니다.'); }
  };
  loadBooks.then(()=>{
    $('books').hidden = false;
    renderBooks();
  });
  $('catalogTable').addEventListener('click', async event=>{
    const a = event.target.closest('a.manual,a.related');
    if (!a || a.origin !== origin || event.ctrlKey || event.metaKey || event.shiftKey ||
        (navigator.onLine && (!$('preferBooks').checked || !present(pageURL(a))))) return;
    event.preventDefault();
    await loadBooks;
    viewChapter(a);
  });
}
