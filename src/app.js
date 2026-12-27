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
  el, button:el.querySelector('.divider button'), count:el.querySelector('.groupCount')
}));
// The search controls wrap to two rows on phones. Keep the title just below them.
const controls = $('catalog').querySelector('.controls');
function measureControls() {
  $('catalogTable').style.setProperty('--controls-height',controls.offsetHeight+'px');
}
measureControls();
if ('ResizeObserver' in window) new ResizeObserver(measureControls).observe(controls);
else window.addEventListener('resize',measureControls);
function setExpanded(group, expanded) {
  group.button.setAttribute('aria-expanded',String(expanded));
  group.el.classList.toggle('folded',!expanded);
}
function updateToggle() {
  const allOpen = groups.every(group=>!group.el.classList.contains('folded'));
  $('toggleGroups').textContent = allOpen ? '모두 접기' : '모두 펼치기';
  $('catalogTable').classList.toggle('collapsed',groups.every(group=>group.el.classList.contains('folded')));
}
$('toggleGroups').onclick=()=>{
  const expand = groups.some(group=>group.el.classList.contains('folded'));
  for (const group of groups) setExpanded(group,expand);
  updateToggle();
};
for(const group of groups) {
  group.button.onclick=()=>{
    const opening = group.el.classList.contains('folded');
    if (opening) {
      for (const other of groups) if (other!==group) setExpanded(other,false);
    }
    setExpanded(group,opening);
    updateToggle();
    // The group stays in normal flow even when its title is pinned.
    group.el.scrollIntoView({block:opening ? 'start' : 'nearest'});
  };
}
const entries = Array.from($('catalogTable').querySelectorAll('tr[data-time]'), (el,i)=>{
  const { time, category, chapter } = el.dataset;
  const words = [el.textContent, guide.aliases[i], guide.categories[category]];
  return { el, time, category, chapter, text: normalize(words.join(' ')), button: el.querySelector('.save') };
});
// Old bookmarks can refer to entries removed from this edition.
saved = new Set(entries.filter(row=>saved.has(row.time)).map(row=>row.time));
for(const [key,name] of Object.entries(guide.categories)) {
  cat.add(new Option(name,key));
}
for(const {id,start,title} of guide.chapters) ch.add(new Option(start+'  '+title,String(id)));
function notice(text){
  $('toast').textContent=text;
  $('toast').hidden=false;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>$('toast').hidden=true,2000);
}
function update(){
  const tokens=q.value.trim().split(/\s+/).map(normalize).filter(Boolean);
  let count = 0;
  for (const row of entries) {
    const marked=saved.has(row.time);
    row.button.setAttribute('aria-pressed',String(marked));
    const visible=(tab!=='saved'||marked) && (!cat.value || row.category===cat.value)
      && (!ch.value || row.chapter===ch.value) && tokens.every(t=>row.text.includes(t));
    row.el.hidden=!visible;
    if(visible) count++;
  }
  $('nSaved').textContent=saved.size||'';
  for (const group of groups) {
    const n=group.el.querySelectorAll('tr[data-time]:not([hidden])').length;
    group.el.hidden=!n;
    group.count.textContent=n+'개';
  }
  const filtered=!!(tokens.length||cat.value||ch.value);
  $('toggleGroups').hidden = filtered || tab!=='guide';
  $('hint').hidden = !$('toggleGroups').hidden;
  $('reset').hidden=!filtered;
  $('erase').hidden=!q.value;
  $('quick').hidden=tab==='saved';
  for(const btn of $('quick').querySelectorAll('button')) btn.setAttribute('aria-pressed',String(q.value===btn.textContent));
  for(const sel of [cat,ch]) sel.classList.toggle('active',!!sel.value);
  $('result').textContent=filtered?'검색 결과':tab==='saved'?'저장한 항목':'전체 항목';
  const b=document.createElement('b');b.textContent=count;$('result').append(b);
  document.querySelector('.sheet').hidden=!count;
  $('empty').hidden=!!count;
  if (!count) {
    const none=tab==='saved'&&!saved.size;
    $('empty').querySelector('h2').textContent=none?'아직 저장한 항목이 없습니다':'일치하는 항목이 없습니다';
    $('empty').querySelector('p').textContent=none?'자주 쓰는 항목의 책갈피를 눌러 여기에 모아 보세요.':'검색어를 줄이거나 다른 분류를 선택해 보세요.';
    const btn=$('empty').querySelector('button');
    btn.textContent=none?'기능 찾아보기':'필터 초기화';
    btn.onclick=()=>{if(none) location.hash=$('homeLink').hash; else reset();};
  }
}
function refresh(){
  const expand = tab!=='guide' || !!(q.value.trim() || cat.value || ch.value);
  for(const group of groups) setExpanded(group,expand);
  updateToggle();
  update();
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
  tab=['saved','refs'].includes(selected)?selected:'guide';
  document.querySelectorAll('nav a').forEach(a=>{
    if(a.dataset.tab===tab) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  $('references').hidden=tab!=='refs';
  $('catalog').hidden=tab==='refs';
  if(web && tab==='refs') showSharedFiles(code || pastedCode);
  $('title').textContent=tab==='saved'?'즐겨찾기':'더 뉴 스포티지';
  $('sub').textContent=tab==='saved'?'이 브라우저에 저장한 기능':'1.6 터보 하이브리드 · 시그니처 풀옵션 시연';
  reset();window.scrollTo(0,0);
}
window.addEventListener('hashchange',changeTab);
for(const a of document.querySelectorAll('nav a,.logo')) a.onclick=()=>{if(a.hash===location.hash || (!location.hash && a.hash==='#guide'))changeTab();};
q.addEventListener('input',refresh);
q.addEventListener('keydown',e=>{if(e.key==='Enter'){q.blur();refresh();}});
$('erase').onclick=()=>{q.value='';refresh();q.focus();};
cat.onchange=()=>{ch.value='';refresh();};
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
  const t=btn.closest('tr').dataset.time;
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
      img.src=url;img.alt=file.title;
      photo.classList.remove('zoom');$('zoom').textContent='원본 크기로 확대';
      viewer.showModal();
    };
    $('fileList').append(wrap);
  });
}
if(files.length) drawFiles();
$('done').onclick=()=>viewer.close();
viewer.addEventListener('close',()=>{img.removeAttribute('src');img.alt='';$('download').removeAttribute('href');});
$('zoom').onclick=img.onclick=()=>{
  const zoomed=photo.classList.toggle('zoom');
  photo.scrollTo(0,0);$('zoom').textContent=zoomed?'화면에 맞추기':'원본 크기로 확대';
};
