// Bundled clips come from the PWA cache. Existing personal copies stay in IndexedDB.
{
  const picker = $('clipFile'), dialog = $('clipReader'), player = $('clipPlayer');
  let selection, playing;
  const types = {mp4:'video/mp4',m4v:'video/mp4',webm:'video/webm',mov:'video/quicktime'};

  function playVideo(clip,record,personal,start=0) {
    // A previous close event may still be queued when the next frame is tapped.
    if (dialog.open) return;
    if (player.hasAttribute('src')) releaseVideo();
    playing = personal ? clip : null;
    $('clipTitle').textContent = clip.title;
    $('clipSource').textContent = personal ? '이 기기에 저장된 영상' : '차량 운용 · '+guide.operationNames[clip.category];
    $('removeClip').hidden = !personal;
    player.onerror = ()=>{ $('clipTitle').textContent = '이 기기에서 영상을 재생할 수 없습니다.'; };
    player.src = URL.createObjectURL(record.blob);
    // Set the initial playback position before play(), including on touch devices.
    if (start>0) player.currentTime = start;
    $('exportClip').href = player.src;
    $('exportClip').download = record.name;
    dialog.showModal();
    player.play().catch(()=>{});
  }

  function setupBundled(clip,video) {
    const button = clip.bundled;
    const path = button.dataset.file;
    const ext = path.split('.').pop();
    const embedded = $('video-'+video);
    const status = text=>{clip.info.textContent=text;clip.info.hidden=false;};
    if (!web && !embedded) return;
    button.hidden = false;
    if (embedded) status('오프라인 재생 가능');
    else if (navigator.serviceWorker && window.caches) {
      const checkCache = async ()=>{
        try {
          const hit = await caches.match(path);
          status(hit?.ok ? '오프라인 저장됨' : '온라인에서 앱을 다시 열어 영상을 저장하세요.');
        } catch { status('오프라인 저장을 확인할 수 없습니다.'); }
      };
      status('오프라인 저장 확인 중…');
      navigator.serviceWorker.addEventListener('controllerchange',checkCache);
      navigator.serviceWorker.ready.then(checkCache);
    } else status('이 브라우저에서는 온라인으로만 재생됩니다.');
    const open = async start=>{
      if (button.disabled || dialog.open) return;
      button.disabled = true;
      try {
        let blob;
        if (embedded) {
          const bytes = Uint8Array.from(atob(embedded.textContent), c=>c.charCodeAt(0));
          blob = new Blob([bytes],{type:types[ext]});
        } else {
          // Use the complete response via a blob URL so mobile seeking works offline.
          const response = await fetch(path);
          if (!response.ok) throw Error();
          blob = await response.blob();
        }
        if (!dialog.open) playVideo(clip,{blob,name:clip.title+'.'+ext},false,start);
      } catch { status('영상을 열 수 없습니다. 인터넷에 연결한 뒤 다시 시도하세요.'); }
      finally { button.disabled = false; }
    };
    button.onclick = ()=>open(0);
    for (const scene of clip.scenes) scene.onclick = ()=>open(Number(scene.dataset.start));
  }

  function checkVideo(file) {
    const type = types[file.name.split('.').pop().toLowerCase()];
    if (!type || !file.size) return Promise.reject();
    const blob = file.slice(0,file.size,type);
    const probe = document.createElement('video');
    const src = URL.createObjectURL(blob);
    return new Promise((resolve,reject)=>{
      const timer = setTimeout(reject,15000);
      probe.preload = 'metadata';
      probe.onloadedmetadata = ()=>{
        clearTimeout(timer);
        if (probe.videoWidth && probe.videoHeight) resolve(blob);
        else reject();
      };
      probe.onerror = ()=>{clearTimeout(timer);reject();};
      probe.src = src;
    }).finally(()=>{
      probe.removeAttribute('src');
      probe.load();
      URL.revokeObjectURL(src);
    });
  }
  function display(clip, message) {
    const label = clip.record ? '저장본 보기' : '파일 추가';
    clip.button.querySelector('span').textContent = label;
    clip.button.setAttribute('aria-label',clip.title+' 영상 '+label);
    clip.button.hidden = false;
    clip.button.disabled = false;
    clip.info.textContent = message || (clip.record ? '오프라인 저장됨' : '');
    clip.info.hidden = !clip.info.textContent;
  }
  for (const {el,id,area,category} of entries) {
    if (area!=='operations') continue;
    const clip = {slot:'video:'+id, category, title:el.querySelector('strong').textContent,
      scenes:el.querySelectorAll('.scene'),
      bundled:el.querySelector('.bundledClip'),button:el.querySelector('button.localClip'),info:el.querySelector('.clipInfo')};
    if (clip.bundled) {
      setupBundled(clip,el.dataset.operation);
      continue;
    }
    if (!web) continue;
    for (const scene of clip.scenes) scene.onclick = event=>{
      if (!clip.record) return; // Use the timestamped YouTube link.
      event.preventDefault();
      playVideo(clip,clip.record,true,Number(scene.dataset.start));
    };
    libraryStore('read',null,clip.slot).then(record=>{
      clip.record = record;
      display(clip);
    }).catch(()=>{
      clip.info.textContent = '이 브라우저에서 기기 저장을 사용할 수 없습니다.';
      clip.info.hidden = false;
    });
    clip.button.onclick = ()=>{
      if (!clip.record) {
        selection = clip;
        picker.value = '';
        picker.click();
        return;
      }
      playVideo(clip,clip.record,true);
    };
  }
  picker.onchange = ()=>{
    const clip = selection, file = picker.files[0];
    picker.value = '';
    selection = null;
    if (file && clip) saveVideo(clip,file);
  };
  async function saveVideo(clip,file) {
    clip.button.disabled = true;
    clip.info.textContent = '영상 파일을 확인하고 있습니다.';
    clip.info.hidden = false;
    let blob;
    try { blob = await checkVideo(file); }
    catch { return display(clip,'재생 가능한 MP4, MOV 또는 WebM 영상을 선택하세요.'); }
    const record = {blob,name:file.name};
    try {
      navigator.storage?.persist?.().catch(()=>{});
      await libraryStore('save',record,clip.slot);
      clip.record = record;
      display(clip);
    } catch { display(clip,'저장 공간과 브라우저 설정을 확인한 뒤 다시 시도하세요.'); }
  }
  $('closeClip').onclick = ()=>dialog.close();
  dialog.onclose = ()=>{ if (!dialog.open) releaseVideo(); };
  function releaseVideo() {
    player.onerror = null;
    player.pause();
    URL.revokeObjectURL(player.src);
    player.removeAttribute('src');
    player.load();
    $('exportClip').removeAttribute('href');
    playing = null;
  }
  $('removeClip').onclick = async ()=>{
    const clip = playing;
    if (!clip || !confirm('이 기기에 저장한 영상 사본을 삭제할까요? 원본 파일과 유튜브 링크는 유지됩니다.')) return;
    try {
      await libraryStore('delete',null,clip.slot);
      clip.record = null;
      display(clip);
      dialog.close();
    } catch { $('clipTitle').textContent = '저장본을 삭제하지 못했습니다.'; }
  };
}
