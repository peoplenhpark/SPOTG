  // Render one physical page at a time. Mobile PDF handlers may ignore #page fragments.
  const pageViewer = $('pageViewer'), paper = $('pagePaper'), surface = $('pageCanvas');
  let currentPage, generation = 0, rendering, documentTask, loadingFile, zoomed = false;
  function downloadPDF() {
    if (!loadingFile) loadingFile = (async ()=>{
      const file = await (await officialFile(pdfSource)).blob();
      if (file.size < 100000 || await file.slice(0,5).text() !== '%PDF-') throw Error('Not a PDF');
      return file;
    })().finally(()=>{loadingFile=null;});
    return loadingFile;
  }
  function releaseDocument() {
    documentTask?.destroy().catch(()=>{});
    documentTask = null;
  }
  async function loadDocument() {
    await loadBooks;
    if (!books.pdf) {
      if (!navigator.onLine) throw Error('offline');
      const file = await downloadPDF();
      if (!books.pdf) {
        books.pdf = file;
        renderBooks();
        if (!busy) {
          try { await libraryStore('save',books,slot); }
          catch { renderBooks('기기 저장 공간이 부족하거나 저장이 차단되었습니다. 현재 화면에서만 PDF를 볼 수 있습니다.'); }
        }
      }
    }
    const root = new URL('./vendor/pdfjs/',location.href);
    const pdfjs = await import(new URL('pdf.min.js',root).href);
    if (!documentTask) {
      const blob = books.pdf;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (books.pdf !== blob) throw Error('changed');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.js',root).href;
      documentTask ??= pdfjs.getDocument({data:bytes,isEvalSupported:false,useWasm:false,wasmUrl:root.href,
        cMapUrl:root.href,cMapPacked:true});
    }
    const documentPDF = await documentTask.promise;
    if (documentPDF.numPages !== 421) throw Error('edition');
    return documentPDF;
  }
  function openPages({title,related,page,pages}) {
    $('pageTitle').textContent = title;
    $('relatedNote').hidden = !related;
    $('pageLinks').replaceChildren();
    for (const n of pages) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = n+'쪽';
      button.value = n;
      button.onclick = ()=>showPage(n);
      $('pageLinks').append(button);
    }
    setPageZoom(false);
    pageViewer.showModal();
    showPage(page);
  }
  function setPageZoom(value) {
    zoomed = value;
    surface.classList.toggle('large',zoomed);
    $('zoomPage').textContent = zoomed ? '축소' : '확대';
    paper.scrollTo(0,0);
  }
  function clearPage() {
    generation++;
    rendering?.cancel();
    rendering = null;
    surface.replaceChildren();
  }
  async function showPage(n) {
    if (n<1 || n>421) return;
    clearPage();
    const request = generation;
    currentPage = n;
    $('pageCount').textContent = n+' / 421';
    $('prevPage').disabled = n===1;
    $('nextPage').disabled = n===421;
    $('zoomPage').disabled = true;
    for (const button of $('pageLinks').children) button.setAttribute('aria-pressed',String(+button.value===n));
    const setLink = () => { $('fullPage').href = (pdfURL || pdfSource)+'#page='+n; };
    setLink();
    const status = $('pageMessage');
    status.hidden = false;
    status.textContent = books.pdf ? 'PDF '+n+'쪽을 여는 중…' : '기아 설명서 PDF를 준비하고 있습니다. 약 6.4 MB';
    paper.scrollTo(0,0);
    try {
      const doc = await loadDocument();
      if (request!==generation) return;
      setLink();
      const page = await doc.getPage(n);
      if (request!==generation) return;
      const size = page.getViewport({scale:1});
      const width = Math.min(1800,Math.max(1200,paper.clientWidth*2));
      const view = page.getViewport({scale:width/size.width});
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(view.width);
      canvas.height = Math.ceil(view.height);
      canvas.setAttribute('role','img');
      canvas.setAttribute('aria-label','스포티지 하이브리드 사용설명서 PDF '+n+'쪽');
      const task = page.render({canvasContext:canvas.getContext('2d'),viewport:view});
      rendering = task;
      try { await task.promise; } finally { page.cleanup(); }
      if (request!==generation) return;
      rendering = null;
      status.hidden = true;
      surface.append(canvas);
      $('zoomPage').disabled = false;
    } catch (error) {
      if (request!==generation) return;
      setLink();
      releaseDocument();
      status.textContent = error.message==='edition'
        ? '저장한 PDF의 판본이 바뀌었습니다. 전체 PDF에서 목차를 확인하세요.'
        : !books.pdf ? '연결 후 참고자료에서 설명서를 저장하거나 다시 열어 주세요.'
        : '이 브라우저에서 미리보기를 열지 못했습니다. 전체 PDF에서 '+n+'쪽을 확인하세요.';
    }
  }
  $('closePage').onclick = ()=>pageViewer.close();
  pageViewer.addEventListener('close',()=>{
    clearPage();
    releaseDocument();
  });
  $('prevPage').onclick = ()=>showPage(currentPage-1);
  $('nextPage').onclick = ()=>showPage(currentPage+1);
  $('zoomPage').onclick = ()=>setPageZoom(!zoomed);
  insertPageControls(openPages);
