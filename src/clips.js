// Keep user-supplied videos on this device, separate from manuals and vehicle documents.
if (web) {
  const picker = $('clipFile'), dialog = $('clipReader'), player = $('clipPlayer');
  let selection, playing;
  const types = {mp4:'video/mp4',m4v:'video/mp4',webm:'video/webm',mov:'video/quicktime'};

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
  for (const {el,id,area} of entries) {
    if (area!=='operations') continue;
    const clip = {slot:'video:'+id, title:el.querySelector('strong').textContent,
      button:el.querySelector('.localClip'),info:el.querySelector('.clipInfo')};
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
      playing = clip;
      $('clipTitle').textContent = clip.title;
      player.onerror = ()=>{ $('clipTitle').textContent = '이 기기에서 영상을 재생할 수 없습니다.'; };
      player.src = URL.createObjectURL(clip.record.blob);
      $('exportClip').href = player.src;
      $('exportClip').download = clip.record.name;
      dialog.showModal();
      player.play().catch(()=>{});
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
  dialog.onclose = ()=>{
    player.onerror = null;
    player.pause();
    URL.revokeObjectURL(player.src);
    player.removeAttribute('src');
    player.load();
    $('exportClip').removeAttribute('href');
    playing = null;
  };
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
