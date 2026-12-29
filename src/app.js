'use strict';
const $ = id => document.getElementById(id);
const q = $('query'), cat = $('category'), ch = $('chapter');
const heading = $('catalog').querySelector('.headline');
const normalize = v => v.toLowerCase().normalize('NFKC').replace(/[\s·/()·\-→,]/g,'');
const storageKey = 'spotg:UCBLeKH_OnA:saved:v1';
let saved = new Set();
try { saved = new Set(JSON.parse(localStorage.getItem(storageKey) || '[]')); } catch {}
let tab = '', noticeTimer;
const groups = Array.from($('catalogTable').tBodies, el=>({
  el, button:el.querySelector('.divider button'), count:el.querySelector('.groupCount'),
  rows:[...el.querySelectorAll('tr[data-time],tr[data-operation],tr[data-emergency]')]
}));
const controls = $('catalog').querySelector('.controls');
function setExpanded(group, expanded) {
  group.button.setAttribute('aria-expanded',String(expanded));
  group.el.classList.toggle('folded',!expanded);
}
function updateToggle() {
  const allOpen = groups.every(group=>group.el.hidden || !group.el.classList.contains('folded'));
  $('toggleGroups').textContent = allOpen ? '모두 접기' : '모두 펼치기';
  const collapsed = groups.every(group=>group.el.hidden || group.el.classList.contains('folded'));
  $('catalogTable').classList.toggle('collapsed',collapsed);
  return collapsed;
}
function showFirstGroup() {
  groups.find(group=>!group.el.hidden)?.el.scrollIntoView({block:'start'});
}
$('toggleGroups').onclick=()=>{
  const expand = groups.some(group=>!group.el.hidden && group.el.classList.contains('folded'));
  for (const group of groups) setExpanded(group,expand);
  updateToggle();
  if (expand) showFirstGroup();
  else controls.scrollIntoView({block:'nearest'});
};
for(const group of groups) {
  group.button.onclick=()=>{
    const opening = group.el.classList.contains('folded');
    if (opening) {
      for (const other of groups) if (other!==group) setExpanded(other,false);
    }
    setExpanded(group,opening);
    const collapsed = updateToggle();
    if (opening) group.el.scrollIntoView({block:'start'});
    else if (collapsed) controls.scrollIntoView({block:'nearest'});
    else group.el.scrollIntoView({block:'nearest'});
  };
}
const entries = groups.flatMap(group=>group.rows).map((el,i)=>{
  const { time, operation, emergency, category, chapter, keywords } = el.dataset;
  const area = time ? 'guide' : 'operations';
  const id = time ?? (emergency ? 'emergency:'+emergency : (el.querySelector('.bundledClip') ? 'file:' : 'shorts:')+operation);
  const words = [el.textContent, time ? guide.aliases[i] : keywords,
    time ? guide.categories[category] : guide.operationNames[category],
    time ? '차량 기능' : '차량 운용'];
  return {el,id,area,category,chapter,text:normalize(words.join(' ')),button:el.querySelector('.save')};
});
const featureCount = entries.filter(row=>row.area==='guide').length;
const operationCount = entries.length - featureCount;
// Old bookmarks can refer to entries removed from this edition.
saved = new Set(entries.filter(row=>saved.has(row.id)).map(row=>row.id));
const categoryLists = { guide:guide.categories, operations:guide.operationNames };
function syncCategories(mixed) {
  const scope = mixed ? 'both' : tab;
  if (cat.dataset.scope===scope) return;
  cat.dataset.scope = scope;
  const selected = cat.value;
  cat.replaceChildren(new Option('전체 분류',''));
  for (const [area,names] of Object.entries(categoryLists)) {
    if (!mixed && area!==tab) continue;
    const list = document.createElement('optgroup');
    list.label = area==='guide' ? '차량 기능' : '차량 운용';
    for (const [key,name] of Object.entries(names)) {
      if (entries.some(row=>row.category===key)) list.append(new Option(name,key));
    }
    cat.append(list);
  }
  if ([...cat.options].some(o=>o.value===selected)) cat.value=selected;
}
for(const {id,start,title} of guide.chapters) ch.add(new Option(start+'  '+title,String(id)));
function notice(text){
  $('toast').textContent=text;
  $('toast').hidden=false;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>$('toast').hidden=true,2000);
}
function searchTokens(){
  return q.value.trim().split(/\s+/).map(normalize).filter(Boolean);
}
function update(tokens=searchTokens()){
  const mixed=tab==='saved'||tokens.length>0;
  const operations=tab==='operations';
  let count = 0, visibleClips = 0, visibleBundled = 0, visibleEmergency = 0;
  for (const row of entries) {
    const marked=saved.has(row.id);
    row.button.setAttribute('aria-pressed',String(marked));
    const visible=(mixed || row.area===tab) && (tab!=='saved'||marked) && (!cat.value || row.category===cat.value)
      && (!ch.value || row.chapter===ch.value) && tokens.every(t=>row.text.includes(t));
    row.el.hidden=!visible;
    if(visible) count++;
    if(visible && row.el.dataset.emergency) visibleEmergency++;
    if(visible && row.el.dataset.operation) {
      visibleClips++;
      if (row.el.querySelector('.bundledClip')) visibleBundled++;
    }
  }
  $('nSaved').textContent=saved.size||'';
  for (const group of groups) {
    const n=group.rows.filter(el=>!el.hidden).length;
    group.el.hidden=!n;
    group.count.textContent=n+'개';
  }
  updateToggle();
  const filtered=!!(tokens.length||cat.value||ch.value);
  $('catalogTable').classList.toggle('mixed',mixed);
  $('operationCall').hidden=!visibleEmergency;
  $('sourceColumn').textContent=visibleEmergency ? (visibleEmergency===count?'먼저 할 일':'위치 · 주제') :
    visibleClips ? (visibleClips===count?'주제 · 채널':'위치 · 주제') : '버튼 위치 · 메뉴';
  $('actionColumn').textContent=visibleEmergency ? (visibleEmergency===count?'전화 · 설명서':'바로가기') : '영상 · 설명서';
  $('chapterFilter').hidden=operations;
  $('filters').hidden = operations && !mixed && cat.options.length===2;
  $('unfilled').hidden = !operations || filtered || !$('unfilled').querySelector('li');
  $('clipHelp').hidden = !visibleClips || !web;
  $('clipHelp').textContent = [
    visibleBundled ? '‘오프라인 저장됨’이 표시되면 인터넷 없이 재생할 수 있습니다.' : '',
    visibleClips>visibleBundled ? 'YouTube는 인터넷이 필요합니다. ‘파일 추가’로 선택한 영상은 이 기기에만 저장됩니다.' : ''
  ].filter(Boolean).join(' ');
  $('toggleGroups').hidden = filtered || tab==='saved';
  $('hint').hidden = !$('toggleGroups').hidden || visibleClips>0 || visibleEmergency>0;
  $('reset').hidden=!filtered;
  $('erase').hidden=!q.value;
  $('quick').hidden=tab!=='guide';
  for(const btn of $('quick').querySelectorAll('button')) btn.setAttribute('aria-pressed',String(q.value===btn.textContent));
  for(const sel of [cat,ch]) sel.classList.toggle('active',!!sel.value);
  $('result').textContent=tokens.length && tab!=='saved'?'통합 검색 결과':filtered?'검색 결과':tab==='saved'?'저장한 항목':'전체 항목';
  const b=document.createElement('b');b.textContent=count;$('result').append(b);
  document.querySelector('.sheet').hidden=!count;
  $('empty').hidden=!!count;
  if (!count) {
    const none=tab==='saved'&&!saved.size;
    $('empty').querySelector('h2').textContent=none?'아직 저장한 항목이 없습니다':'일치하는 항목이 없습니다';
    $('empty').querySelector('p').textContent=none?'기능이나 운용 자료의 책갈피를 눌러 여기에 모아 보세요.':'검색어를 줄이거나 다른 분류를 선택해 보세요.';
    const btn=$('empty').querySelector('button');
    btn.textContent=none?'기능 찾아보기':'필터 초기화';
    btn.onclick=()=>{if(none) location.hash=$('homeLink').hash; else reset();};
  }
}
function refresh(){
  const tokens = searchTokens();
  syncCategories(tab==='saved' || tokens.length>0);
  const expand = tab==='saved' || !!(tokens.length || cat.value || ch.value);
  for(const group of groups) setExpanded(group,expand);
  update(tokens);
  const top = Math.ceil(heading.getBoundingClientRect().bottom + window.scrollY);
  const narrow = window.matchMedia('(max-width:760px), (max-width:950px) and (max-height:520px)').matches;
  if (narrow && !$('reset').hidden) window.scrollTo(0,top);
  else if (window.scrollY>=top-1) window.scrollTo(0,0);
}
function reset(){q.value=cat.value=ch.value='';refresh();}
const internalLinks=[...document.querySelectorAll('a[href^="#"]')].map(a=>[a,a.hash]);
function changeTab(){
  const [selected,fragment='']=location.hash.slice(1).split('/');
  const code=/^[A-Za-z0-9_-]{43}$/.test(fragment) ? fragment : '';
  for(const [a,hash] of internalLinks) a.hash=code ? hash+'/'+code : hash;
  tab=['operations','saved','refs'].includes(selected)?selected:'guide';
  document.querySelectorAll('nav a').forEach(a=>{
    if(a.dataset.tab===(tab==='operations'?'guide':tab)) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  document.querySelectorAll('#sections a').forEach(a=>{
    if (a.dataset.section===tab) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  $('sections').hidden=tab==='saved';
  $('catalog').querySelector('.original').hidden=tab!=='guide';
  $('catalog').classList.toggle('onOperations',tab==='operations');
  q.placeholder=tab==='saved'?'즐겨찾기 검색':'차량 기능·운용 통합 검색';
  q.setAttribute('aria-label',q.placeholder);
  $('references').hidden=tab!=='refs';
  $('catalog').hidden=tab==='refs';
  if(web && tab==='refs') showSharedFiles(code || pastedCode);
  $('title').textContent=tab==='saved'?'즐겨찾기':'더 뉴 스포티지';
  $('sub').textContent=tab==='saved'?'이 브라우저에 저장한 기능과 운용 자료':tab==='operations'?'주차와 주행부터 차량 관리까지':'1.6 터보 하이브리드 · 시그니처 풀옵션 시연';
  reset();window.scrollTo(0,0);
}
window.addEventListener('hashchange',changeTab);
for(const a of document.querySelectorAll('nav a,.logo,#sections a')) a.onclick=()=>{if(a.hash===location.hash || (!location.hash && a.hash==='#guide'))changeTab();};
q.addEventListener('input',refresh);
q.addEventListener('keydown',e=>{if(e.key==='Enter'){q.blur();refresh();}});
$('erase').onclick=()=>{q.value='';refresh();q.focus();};
cat.onchange=()=>{ch.value='';refresh();if(cat.value) showFirstGroup();};
ch.onchange=()=>{cat.value='';refresh();};
$('reset').onclick=reset;
$('quick').onclick=e=>{
  if(e.target.tagName!=='BUTTON')return;
  cat.value=ch.value='';
  q.value=q.value===e.target.textContent?'':e.target.textContent;
  refresh();
};
$('catalogTable').onclick=e=>{
  const btn=e.target.closest('button.save');
  if(!btn) return;
  const t=entries.find(row=>row.button===btn).id;
  if(saved.has(t)) saved.delete(t);else saved.add(t);
  let msg=saved.has(t)?'즐겨찾기에 저장했습니다':'즐겨찾기에서 뺐습니다';
  try { localStorage.setItem(storageKey,JSON.stringify([...saved])); }
  catch { msg='이 환경에서는 창을 닫을 때까지 저장됩니다'; }
  update();notice(msg);
};
window.addEventListener('scroll',()=>{ $('topButton').hidden=window.scrollY<640; },{passive:true});
$('topButton').onclick=()=>window.scrollTo(0,0);

// Only create local blob URLs for documents the user opens.
const viewer=$('viewer'), photo=viewer.querySelector('.photo'), img=photo.querySelector('img');
// The two printed phone numbers belong to the reviewed KB policy image only.
// A replacement policy needs its own number and coordinates checked.
const isKBPolicy = file => file.title==='보험증권' && file.type==='JPG' && file.bytes===2008196;
const printedNumbers = photo.querySelectorAll('.printedNumber');
function alignPolicyNumbers() {
  const enabled = viewer.open && !$('policyCall').hidden && img.complete &&
    img.naturalWidth===1785 && img.naturalHeight===2523;
  for (const link of printedNumbers) link.hidden=!enabled;
  if (!enabled) return;
  // The image is centered with object-fit:contain until the user zooms in.
  const w=img.clientWidth, h=img.clientHeight;
  const scale=Math.min(w/img.naturalWidth, h/img.naturalHeight);
  const x0=(w-img.naturalWidth*scale)/2, y0=(h-img.naturalHeight*scale)/2;
  const boxes=[[277,2040,383,166],[1301,1611,96,30]];
  printedNumbers.forEach((link,i)=>{
    const [x,y,width,height]=boxes[i];
    const hitHeight=Math.max(i===0?44:18,height*scale);
    link.style.left=(x0+x*scale)+'px';
    link.style.top=(y0+(y+height/2)*scale-hitHeight/2)+'px';
    link.style.width=(width*scale)+'px';
    link.style.height=hitHeight+'px';
  });
}
img.addEventListener('load',alignPolicyNumbers);
if ('ResizeObserver' in window) new ResizeObserver(alignPolicyNumbers).observe(img);
else window.addEventListener('resize',alignPolicyNumbers);
const urls=new Map();
let files=guide.files;
function getURL(i) {
  if(!urls.has(i)){
    const file=files[i];
    const raw=atob(file.base64 || $('asset'+i).textContent);
    const data=new Uint8Array(raw.length);
    for(let j=0;j<raw.length;j++) data[j]=raw.charCodeAt(j);
    const type=file.type==='PDF'?'application/pdf':file.type==='PNG'?'image/png':'image/jpeg';
    urls.set(i,URL.createObjectURL(new Blob([data],{type})));
  }
  return urls.get(i);
}
function drawFiles(){
  $('fileList').replaceChildren();
  $('referenceCall').hidden=!files.some(isKBPolicy);
  $('personal').hidden=false;
  $('fileCount').textContent=files.length;
  files.forEach((file,i)=>{
    const wrap=document.createElement('div');
    wrap.className='file';
    wrap.innerHTML='<svg class="ico"><use href="#doc"/></svg><span></span><a href="#" target="_blank" rel="noopener noreferrer">열기</a>';
    const name=wrap.querySelector('span');
    name.textContent=file.title;
    const info=document.createElement('small');
    info.textContent=file.type+' · '+(file.bytes>=1048576?(file.bytes/1048576).toFixed(1)+' MB':Math.round(file.bytes/1024)+' KB');
    name.append(info);
    const link=wrap.querySelector('a');
    link.setAttribute('aria-label',file.title+' 열기');
    if(file.type==='PDF'){
      const download=document.createElement('a');
      download.textContent='저장';
      download.setAttribute('aria-label', file.title+' PDF 파일 저장');
      download.download=file.name;
      download.href=getURL(i);
      wrap.insertBefore(download,link);
    }
    link.onclick=e=>{
      const url=getURL(i);
      if(file.type==='PDF'||!viewer.showModal){link.href=url;return;}
      e.preventDefault();
      $('fileTitle').textContent=file.title;
      $('download').href=url;$('download').download=file.name;
      $('policyCall').hidden=!isKBPolicy(file);
      img.src=url;img.alt=file.title;
      photo.classList.remove('zoom');$('zoom').textContent='원본 크기로 확대';
      viewer.showModal();
      photo.scrollTo(0,0);
      alignPolicyNumbers();
    };
    $('fileList').append(wrap);
  });
}
if(files.length) drawFiles();
$('done').onclick=()=>viewer.close();
viewer.addEventListener('close',()=>{
  if (viewer.open) return;
  $('policyCall').hidden=true;
  alignPolicyNumbers();
  img.removeAttribute('src');img.alt='';$('download').removeAttribute('href');
});
$('zoom').onclick=img.onclick=()=>{
  const zoomed=photo.classList.toggle('zoom');
  photo.scrollTo(0,0);$('zoom').textContent=zoomed?'화면에 맞추기':'원본 크기로 확대';
  alignPolicyNumbers();
};
