// The private, standalone HTML uses its embedded PDF and the native viewer.
function pageControl(control, row, secondary, open) {
  const data = row.querySelector('.watch').dataset;
  const page = secondary ? data.extraPage : data.pages?.split(',')[0];
  control.hidden = !page || page==='-';
  control.onclick = null;
  if (control.hidden) return;
  const title = row.querySelector('strong').textContent;
  const related = 'pdfRelated' in data;
  const label = (related ? '관련 ' : '')+'PDF '+page+'쪽';
  control.textContent = label;
  control.setAttribute('aria-label',title+' · '+label+' 그림과 도표 보기');
  control.onclick = () => open({title, related, page:Number(page), pages:data.pages.split(',').map(Number)});
}
function insertPageControls(open) {
  for (const {el} of entries) {
    const cell = el.querySelector('.watch[data-pages]');
    if (!cell) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pageJump';
    pageControl(button,el,false,open);
    cell.append(button);
  }
}
if (!web) {
  const index = files.findIndex(f=>f.type==='PDF' && /2026.*스포티지.*사용설명서/.test(f.title));
  if (index>=0) insertPageControls(({page})=>window.open(getURL(index)+'#page='+page,'_blank','noopener,noreferrer'));
}
// Fetch manuals from Kia. Only sanitized text, the PDF and selected screen images are stored.
if (web) {
  const pdfSource = $('openPDF').href;
  const origin = new URL(pdfSource).origin;
  const pageURL = a => a.href.split('#')[0];
  const links = [...$('catalogTable').querySelectorAll('a.manual,a.related')].filter(a => a.origin === origin);
  const topics = [...new Set(links.map(pageURL))];
  // ccNC revisions can reuse a previous heading's ID for an unrelated section.
  function linkedPart(parts, a) {
    const heading = a.dataset.heading;
    const id = a.hash.slice(1);
    if (!id) return;
    return parts.find(p => p.id === id && (!heading || p.title === heading)) ||
      (heading && parts.find(p => p.title === heading));
  }
  const hasSections = (url, parts) => Array.isArray(parts) &&
    links.every(a => !a.hash || pageURL(a) !== url || linkedPart(parts, a));
  const slot = 'kia-manual-2026-v1';
  const preference = slot + ':prefer';
  $('preferBooks').checked = true;
  try { $('preferBooks').checked = localStorage.getItem(preference) !== 'false'; } catch {}
  $('preferBooks').onchange = () => {
    try { localStorage.setItem(preference,String($('preferBooks').checked)); } catch {}
  };
  const books = { pages:{}, figures:{}, pdf:null, date:0 };
  const images = [...new Set([...document.querySelectorAll('[data-figures]')].flatMap(c=>c.dataset.figures.split(',')))];
  const loadBooks = libraryStore('read',null,slot).then(value => {
    if (value) Object.assign(books,value);
    for (const url of Object.keys(books.pages)) if (!topics.includes(url)) delete books.pages[url];
  }).catch(()=>{});
  let pdfURL, currentBlob, busy = false;
  /* PAGE VIEWER */
  const present = url => hasSections(url, books.pages[url]);
  function renderBooks(message) {
    const count = topics.filter(present).length;
    const pictures = images.filter(k=>books.figures[k]).length;
    const full = books.pdf && count === topics.length && pictures === images.length;
    $('bookState').textContent = busy ? '저장 중' : full ? '오프라인 저장됨' :
      books.pdf || count ? '일부 저장됨' : '온라인';
    $('bookInfo').textContent = message || (full
      ? featureCount+'개 기능의 기아 설명서 본문과 PDF, 주요 ccNC 화면을 저장했습니다. 기능별 PDF 쪽수를 누르면 그림과 도표가 열립니다. YouTube와 Apple 지원은 인터넷이 필요합니다.'
      : count || books.pdf ? (books.pdf ? 'PDF 저장됨' : 'PDF 미저장')+' · 본문 '+count+' / '+topics.length+'편 · ccNC 그림 '+pictures+' / '+images.length+'장. 연결 후 나머지를 받을 수 있습니다.'
      : 'PDF와 항목별 기아 설명서 본문, 주요 ccNC 화면을 이 기기에 저장합니다. 약 15 MB를 받는 동안 이 화면을 열어 두세요.');
    $('bookProgress').hidden = !busy;
    $('storeBooks').disabled = busy;
    $('storeBooks').textContent = busy ? '저장 중…' : full ? '새로 받기' : count || books.pdf ? '이어서 저장' : '설명서 오프라인 저장';
    $('forgetBooks').hidden = busy || !(count || books.pdf);
    $('preferLabel').hidden = !count;
    $('exportPDF').hidden = !books.pdf;
    if (currentBlob !== books.pdf) {
      if (pdfURL) URL.revokeObjectURL(pdfURL);
      currentBlob = books.pdf;
      pdfURL = books.pdf ? URL.createObjectURL(books.pdf) : '';
      releaseDocument();
    }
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
  async function getImage(name) {
    const url = origin+'/ivi/ccNC/AVNT/KOR/Korean/contents/images/D-'+name+'.png?source=spotg';
    const file = await (await officialFile(url)).blob();
    if (!/^image\/(png|jpeg)$/.test(file.type)) throw Error('Not a screen image');
    return file;
  }
  async function storeBooks() {
    if (busy) return;
    if (!navigator.onLine) return notice('인터넷에 연결한 뒤 저장하세요.');
    busy = true;
    const refresh = books.pdf && topics.every(present) && images.every(k=>books.figures[k]);
    const queue = topics.filter(url => refresh || !present(url));
    const missing = images.filter(k=>refresh || !books.figures[k]);
    const bar = $('bookProgress');
    bar.max = topics.length + images.length + 1;
    bar.value = bar.max - 1 - queue.length - missing.length;
    renderBooks('기아 공식 설명서를 준비하고 있습니다.');
    let failed = 0;
    const save = () => libraryStore('save',books,slot);
    try {
      navigator.storage?.persist?.().catch(()=>{});
      if (!books.pdf || refresh) {
        try {
          books.pdf = await downloadPDF();
          renderBooks('PDF를 받았습니다. 기아 설명서 본문을 저장합니다.');
        } catch { failed++; }
        await save();
      }
      bar.value++;
      // Keep concurrency low, checkpoint partial progress and retry missing sections on demand.
      while (queue.length && navigator.onLine) {
        await Promise.all(queue.splice(0,3).map(async url=>{
          try {
            const parts = readTopic(await (await officialFile(url)).text());
            if (!hasSections(url, parts)) throw Error('Section changed');
            books.pages[url] = parts;
          } catch { failed++; }
          bar.value++;
        }));
        $('bookInfo').textContent = '기아 설명서 본문을 확인하고 있습니다. '+(topics.length-queue.length)+' / '+topics.length;
        if (queue.length % 15 < 3) await save();
      }
      while (missing.length && navigator.onLine) {
        $('bookInfo').textContent = 'ccNC 화면을 저장하고 있습니다. '+(images.length-missing.length)+' / '+images.length;
        await Promise.all(missing.splice(0,3).map(async name=>{
          try { books.figures[name] = await getImage(name); } catch { failed++; }
          bar.value++;
        }));
      }
      books.date = Date.now();
      await save();
      busy = false;
      renderBooks(failed && refresh ? '일부 자료를 갱신하지 못해 이전 저장본을 유지했습니다.' : '');
    } catch {
      busy = false;
      const stored = await libraryStore('read',null,slot).catch(()=>null);
      Object.assign(books, {pdf:null,pages:{},figures:{},date:0},stored);
      renderBooks('저장 공간 또는 브라우저 설정을 확인한 뒤 다시 시도하세요.');
    }
  }
  const pictureURLs = [];
  function releasePictures() {
    for (const url of pictureURLs.splice(0)) URL.revokeObjectURL(url);
  }
  $('reader').addEventListener('close',releasePictures);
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
    const secondary = a.classList.contains('related');
    pageControl($('readerPDF'),row,secondary,openPages);
    let target;
    const section = linkedPart(parts, a);
    const hint = document.createElement('p');
    hint.className = 'privacy';
    hint.textContent = $('readerPDF').hidden ? '2026년형 차량 PDF에 별도 설명이 없는 항목입니다.'
      : '아래 PDF 쪽수를 눌러 그림과 도표를 확인하세요.';
    content.append(hint);
    for (const part of parts) {
      if (part.title) {
        const h = document.createElement('h3');
        h.textContent = part.title;
        if (part === section) { h.className = 'current'; target = h; }
        content.append(h);
      }
      if (part.text) {
        const p = document.createElement('p');
        p.textContent = part.text;
        content.append(p);
      }
    }
    releasePictures();
    const figures = row.querySelector('.watch').dataset.figures;
    if (!secondary && figures) {
      const box = document.createElement('div');
      box.className = 'screenImages';
      (target || hint).after(box);
      for (const name of figures.split(',')) {
        const screen = document.createElement('img');
        screen.alt = '기아 ccNC · '+$('readerTitle').textContent;
        const show = file=>{
          if (!box.isConnected) return;
          screen.src = URL.createObjectURL(file);
          pictureURLs.push(screen.src);
          box.append(screen);
        };
        if (books.figures[name]) show(books.figures[name]);
        else if (navigator.onLine) getImage(name).then(show).catch(()=>{});
      }
    }
    $('reader').showModal();
    content.scrollTop = 0;
    if (target) content.scrollTop = target.getBoundingClientRect().top - content.getBoundingClientRect().top - 16;
  }
  $('closeReader').onclick = () => $('reader').close();
  $('storeBooks').onclick = storeBooks;
  $('forgetBooks').onclick = async () => {
    if (busy || !confirm('이 기기의 설명서 PDF와 본문, ccNC 그림을 삭제할까요? 차량 서류는 유지됩니다.')) return;
    try {
      await libraryStore('delete',null,slot);
      Object.assign(books,{pdf:null,pages:{},figures:{},date:0});
      renderBooks();
    } catch { notice('설명서 저장본을 삭제하지 못했습니다.'); }
  };
  loadBooks.then(()=>{
    $('books').hidden = false;
    renderBooks();
    // Existing complete downloads only need the new ccNC images.
    if (navigator.onLine && books.pdf && topics.every(present) && !Object.keys(books.figures).length) storeBooks();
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
