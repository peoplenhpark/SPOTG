'use strict';
const $ = id => document.getElementById(id);
const q = $('query'), cat = $('category'), ch = $('chapter');
const heading = $('catalog').querySelector('.headline');
const normalize = v => v.toLowerCase().normalize('NFKC').replace(/[\s·/()·\-→,]/g,'');
const storageKey = 'spotg:UCBLeKH_OnA:saved:v1';
let saved = new Set();
try { saved = new Set(JSON.parse(localStorage.getItem(storageKey) || '[]')); } catch {}
let tab = '', noticeTimer;
const entries = Array.from($('listBody').rows, (el,i)=>{
  const { time, category, chapter } = el.dataset;
  const linked = el.querySelector('.manual');
  if(linked) el.querySelector('.watch').append(linked.cloneNode(true));
  const words = [el.textContent, guide.aliases[i], guide.chapters[chapter].title,guide.categories[category]];
  return { el, time, category, chapter, text: normalize(words.join(' ')), button: el.querySelector('.save') };
});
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
  const filtered=!!(tokens.length||cat.value||ch.value);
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
    btn.onclick=()=>{if(none) location.hash='guide'; else reset();};
  }
}
function refresh(){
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
  if(!guide.files.length && location.protocol!=='file:') showSharedFiles(code);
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
$('listBody').onclick=e=>{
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

// Keep the document key in the URL fragment. Never add it to a request or local storage.
const viewer=$('viewer'), photo=viewer.querySelector('.photo'), img=photo.querySelector('img');
const urls=new Map();
let files=guide.files, activeCode='', pending=false;
async function showSharedFiles(code) {
  if (activeCode!==code) {
    if(viewer.open) viewer.close();
    for(const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
    files=[];
    $('fileList').replaceChildren();
    $('fileCount').textContent='';
    $('personal').hidden=!code;
    $('retry').hidden=true;
    activeCode=code;
    pending=false;
  }
  if (!code || tab!=='refs' || files.length || pending) return;
  pending=true;
  $('retry').hidden=true;
  $('fileStatus').textContent='불러오는 중';
  $('privacy').textContent='차량 서류를 여는 중입니다.';
  try {
    const raw=atob(code.replaceAll('-','+').replaceAll('_','/')+'=');
    const key=await crypto.subtle.importKey('raw',Uint8Array.from(raw,c=>c.charCodeAt(0)),'AES-GCM',false,['decrypt']);
    const res=await fetch('./library.bin',{credentials:'omit',redirect:'error',cache:'no-cache'});
    if(!res.ok) throw Error('Unavailable');
    const bytes=new Uint8Array(await res.arrayBuffer());
    const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12)},key,bytes.subarray(12));
    if(activeCode!==code) return;
    files=JSON.parse(new TextDecoder().decode(data));
    drawFiles();
    $('fileStatus').textContent='링크 공유';
    $('privacy').textContent='이 주소를 받은 사람은 차량 서류를 볼 수 있습니다. 암호가 있는 PDF는 기존 암호로 열어 주세요.';
  } catch {
    if(activeCode!==code) return;
    files=[];
    $('fileStatus').textContent='열기 실패';
    $('privacy').textContent='인터넷 연결과 서류가 포함된 전체 주소를 확인해 주세요.';
    $('retry').hidden=false;
  } finally { if(activeCode===code) pending=false; }
}
$('retry').onclick=()=>showSharedFiles(activeCode);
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
changeTab();
