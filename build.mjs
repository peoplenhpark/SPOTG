import { readFileSync, writeFileSync, readdirSync, statSync, realpathSync, existsSync } from 'node:fs';
import { join, resolve, sep, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { videoScenes, sceneTime, shortSummary } from './src/scenes.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const read = path => readFileSync(join(root, 'src', path), 'utf8').replaceAll('\r\n','\n');
const chapters = [], rows = [];
const categories = {주차:'주차·카메라', 조명:'조명·시야', 주행:'주행·제동', 키:'스마트키·도어', 시트:'시트·실내', 공조:'냉난방·열선', 기기:'연결·미디어', 화면:'계기판·설정'};
const seconds = time => {
  assert.match(time, /^\d\d:[0-5]\d$/);
  return Number(time.slice(0,2))*60 + Number(time.slice(3));
};
// Physical PDF page numbers (1-based), keyed by video time so regrouping is safe.
const pageIndex = new Map();
for (const line of read('pdf-pages.txt').trim().split('\n')) {
  const [time,raw,extraPage='',figures='',...rest] = line.split('|');
  assert(!pageIndex.has(time) && !rest.length, line);
  const pages = raw === '-' ? [] : raw.replace(/^~/,'').split(',');
  assert(pages.every(n=>/^[1-9]\d*$/.test(n) && +n<=421) && pages.length===new Set(pages).size, line);
  assert(!extraPage || extraPage==='-' || pages.includes(extraPage), line);
  assert(!figures || /^[a-zA-Z0-9_]+(,[a-zA-Z0-9_]+)*$/.test(figures), line);
  pageIndex.set(time, {pages,related:raw.startsWith('~'),extraPage,figures});
}
for (const line of read('guide.txt').trim().split('\n')) {
  if (!line.trim()) continue;
  if (line.startsWith('@')) {
    const [start, title] = line.slice(1).split('|');
    assert(title && seconds(start) > (rows.at(-1)?.sec ?? -1), line);
    chapters.push({start, title, id: chapters.length});
    continue;
  }
  const parts = line.split('|');
  const [time, cat, title, path, detail, aliases, manual, extra] = parts;
  const sec = seconds(time);
  assert((parts.length===7 || parts.length===8) && categories[cat] && title && detail && path && manual, line);
  assert(sec > (rows.at(-1)?.sec ?? -1) && sec < 3317, line);
  const ch = chapters.at(-1);
  if (rows.at(-1)?.ch !== ch.id) assert.equal(time, ch.start);
  if (parts.length===8) assert.match(extra, /^[^:]+:[^:]+$/);
  const pdf = pageIndex.get(time);
  assert(pdf && !!extra === !!pdf.extraPage, 'PDF 색인 확인 '+time);
  rows.push({time,sec,cat,title,path,detail,aliases,manual,extra,ch:ch.id,pdf});
}
assert.equal(rows.length, pageIndex.size);
assert.equal(chapters.length, 20);
assert.equal(new Set(rows.map(r=>r.ch)).size, chapters.length);
const template = read('template.html').replace('/* STYLES */',()=>read('style.css'))
  .replace('/* APP */',()=>read('app.js')).replace('/* OFFLINE */',()=>read('offline.js'))
  .replace('/* CLIPS */',()=>read('clips.js'))
  .replace('/* MANUALS */',()=>read('manuals.js').replace('/* PAGE VIEWER */',()=>read('page-viewer.js')));
const esc = v => String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const icon = id => '<svg class="ico" aria-hidden="true"><use href="#'+id+'"/></svg>';
const blank = 'target="_blank" rel="noopener noreferrer"';
const video = 'https://www.youtube.com/watch?v=UCBLeKH_OnA';
const kia = 'https://ownersmanual.kia.com';
function manualLink(key, title, extraLabel) {
  const [page, hash, heading, ...rest] = key.split('#');
  assert(!rest.length && (heading === undefined || (heading && hash && /^[A-Z]/.test(page))), key);
  let href, label;
  if (key==='coasting') {
    href = kia+'/full_webhelp/NQ5KH/2023/ko_KR/topics/t00101.html';
    label = '2023년형 설명서';
  } else if (key==='watch') {
    href = 'https://support.apple.com/ko-kr/118271';
    label = 'Apple 지원';
  } else {
    const vehicle = /^\d+(?:_\d+){1,2}(?:#[a-zA-Z0-9_]+)?$/.test(key);
    assert(vehicle || (/^[A-Z][a-zA-Z_]+$/.test(page) && (hash === undefined || /^dd?2e\d+$/.test(hash))), '설명서 경로 확인: '+key);
    const base = vehicle ? '/full_webhelp/NQ5KH/2026/ko_KR/topics/chapter' : '/ivi/ccNC/AVNT/KOR/Korean/';
    href = kia + base + page + '.html' + (hash ? '#'+hash : '');
    label = vehicle ? '차량 설명서' : 'ccNC 설명서';
  }
  const text = extraLabel ? '관련 설명서 · '+extraLabel : label;
  const section = heading ? ' data-heading="'+esc(heading)+'"' : '';
  return '<a class="'+(extraLabel?'related':'manual')+'" '+blank+' href="'+esc(href)+'"'+section+' aria-label="'+esc(title+' · '+text)+'">'+esc(text)+icon('arrow')+'</a>';
}
function rowHTML({sec,cat,title,detail,time,path,manual,extra,ch,pdf}) {
  const [extraLabel,extraKey] = extra ? extra.split(':') : [];
  const attributes = [
    pdf.pages.length && 'data-pages="'+pdf.pages.join(',')+'"',
    pdf.related && 'data-pdf-related',
    pdf.extraPage && 'data-extra-page="'+pdf.extraPage+'"',
    pdf.figures && 'data-figures="'+pdf.figures+'"'
  ].filter(Boolean).join(' ');
  return `
<tr data-time="${sec}" data-category="${cat}" data-chapter="${ch}">
  <td class="what"><small>${esc(chapters[ch].title)}</small><strong>${esc(title)}</strong></td>
  <td class="how">${esc(path)}</td>
  <td class="why">${esc(detail)}${extraKey ? ' '+manualLink(extraKey,title,extraLabel) : ''}</td>
  <td class="watch" ${attributes}><a ${blank} class="seek" href="${video}&amp;t=${sec}s" aria-label="${esc(title)} ${time}부터 재생">${icon('play')}${time}<span aria-hidden="true">영상 보기</span></a>${manualLink(manual,title)}</td>
  <td class="star"><button class="save" aria-label="${esc(title)} 즐겨찾기" aria-pressed="false">${icon('bookmark')}</button></td>
</tr>`;
}
const groups=Object.entries(categories).map(([id,name])=>({id,name,items:rows.filter(r=>r.cat===id)}));
const displayRows=groups.flatMap(g=>g.items);
assert.equal(displayRows.length,rows.length);
const operations = JSON.parse(read('operations.json'));
const operationNames = {}, operationIds = new Set(), bundled = new Map(), posters = new Set();
const contacts = {
  rescue: ['119','구급·화재'],
  police: ['112','경찰'],
  road: ['1588-2504','한국도로공사'],
  kb: ['1544-0114','KB 긴급출동']
};
const tel = number => 'tel:'+number.replaceAll('-','');
const hotline = `<a class="hotline" href="%%KB_TEL%%" aria-label="KB손해보험 %%KB_NUMBER%% 전화, 사고접수 1번, 긴급출동 2번">
  ${icon('phone')}<span>KB손해보험<small>사고접수 1번 · 긴급출동 2번</small></span><strong>%%KB_NUMBER%%</strong>
</a>`;
function callButtons(numbers) {
  return numbers.map(key=>{
    const [number,service] = contacts[key];
    return `<a class="callService" href="${tel(number)}" aria-label="${service} ${number} 전화"><span>${service}</span><b>${number}</b></a>`;
  }).join('');
}
function emergencyHTML(item,category) {
  const {id,title,first,steps,aliases,pages=[],contacts:numbers} = item;
  const buttons = callButtons(numbers);
  const kb = contacts.kb[0];
  const list = steps.map(s=>'<li>'+esc(s).replace(kb, '<a href="'+tel(kb)+'">'+kb+'</a>')+'</li>').join('');
  return `
<tr data-emergency="${id}" data-category="${category}" data-keywords="${esc(aliases)}">
  <td class="what"><small>비상시 행동 요령</small><strong>${esc(title)}</strong></td>
  <td class="how">${esc(first)}</td>
  <td class="why"><ol>${list}</ol></td>
  <td class="watch"${pages.length?' data-pages="'+pages.join(',')+'"':''}>${buttons}</td>
  <td class="star"><button class="save" aria-label="${esc(title)} 즐겨찾기" aria-pressed="false">${icon('bookmark')}</button></td>
</tr>`;
}
function mediaPath(name,pattern) {
  assert.match(name,pattern);
  const path = './media/'+name;
  const file = join(root,path);
  assert(realpathSync(file)===file && statSync(file).isFile() && statSync(file).size>0, path);
  return path;
}
function posterPath(name) {
  const path = mediaPath(name,/^[a-zA-Z0-9_-]+\.(png|webp|jpg)$/);
  posters.add(path);
  return path;
}
for (const {id,name,items=[]} of operations) {
  assert(/^[a-z]+$/.test(id) && name && !(id in categories) && !(id in operationNames),id);
  operationNames[id] = name;
  for (const item of items) {
    const key = item.id ?? item.video;
    assert(item.title && key && !operationIds.has(key),key);
    operationIds.add(key);
    if (item.steps) {
      assert(/^[a-z-]+$/.test(item.id) && item.first && item.steps.length && item.contacts.length);
      assert(item.contacts.every(k=>Object.hasOwn(contacts,k)));
      assert((item.pages||[]).every(p=>Number.isInteger(p) && p>0 && p<=421));
      continue;
    }
    assert(Number.isFinite(item.seconds) && item.seconds>0);
    // Only publish explicitly listed videos. Never scan the user's local library for media.
    if (item.poster) posterPath(item.poster);
    if (item.file) {
      assert(item.id && /^[a-z0-9-]+$/.test(item.id) && !item.video && item.topic && item.description);
      const path = mediaPath(item.file,/^[a-zA-Z0-9_-]+\.(mp4|webm)$/);
      if (item.seconds < 60) assert(![...bundled.values()].includes(path),'1분 미만 영상은 한 항목으로 등록하세요. '+path);
      bundled.set(key,path);
    } else {
      assert(!item.id && item.video && /^[a-zA-Z0-9_-]{11}$/.test(item.video) && item.original && item.channel);
    }
  }
}
function sceneHTML(item,file) {
  const frames = videoScenes(item,file && join(root,file),posterPath);
  if (!frames.length) return '';
  const controls = frames.map(({at,title,image})=>{
    const time = sceneTime(at);
    const attrs = `class="scene" data-start="${at}" aria-label="${esc(item.title)} · ${esc(title)} · ${time}부터 재생"`;
    const frame = `<span class="sceneFrame"><img loading="lazy" alt="" src="${image}"><span>${icon('play')}${time}</span></span><span class="sceneTitle">${esc(title)}</span>`;
    return file ? `<button type="button" ${attrs}>${frame}</button>`
      : `<a ${attrs} ${blank} href="https://www.youtube.com/watch?v=${item.video}&amp;t=${at}s">${frame}</a>`;
  });
  return `<div class="scenes" role="group" aria-label="주요 장면"><b>주요 장면</b><div class="sceneGrid">${controls.join('')}</div></div>`;
}
function clipHTML(item,category) {
  const {id,video,title,original,description,topic,channel,seconds,aliases,poster} = item;
  const key = id ?? video;
  const file = bundled.get(key);
  const long = seconds>=60;
  const details = long ? esc(description ?? original)+sceneHTML(item,file) : esc(shortSummary(item));
  const subject = esc(topic ?? channel);
  const format = file ? extname(file).slice(1).toUpperCase() : long?'YouTube':'YouTube Shorts';
  const length = long ? sceneTime(seconds) : seconds+'초';
  const watch = long ? 'watch?v='+video : 'shorts/'+video;
  // A single still shares the playback control. It never sets a playback time.
  const label = icon('play')+(long?'처음부터':file?'영상 재생':'쇼츠 보기');
  const preview = poster ? `<img class="clipCover" src="./media/${poster}" alt="" loading="lazy"><span class="clipPlay">${label}</span>` : label;
  const action = file
    ? `<button class="seek bundledClip" data-file="${file}" type="button" aria-label="${esc(title)} ${long?'처음부터 재생':'영상 재생'}" hidden>${preview}</button>`
    : `<a class="seek" ${blank} href="https://www.youtube.com/${watch}" aria-label="${esc(title)} 유튜브 ${long?'처음부터 재생':'쇼츠 보기'}">${preview}</a>
    <button class="localClip" type="button" hidden>${icon('folder')}<span>파일 추가</span></button>`;
  return `
<tr data-operation="${key}" data-category="${category}" data-keywords="${esc(aliases||'')}">
  <td class="what"><small>${format} · ${length}</small><strong>${esc(title)}</strong></td>
  <td class="how">${long ? subject : `<span class="clipTopic">${subject}</span><b class="clipHeading">사용 방법과 확인 사항</b>`}</td>
  <td class="why">${details}</td>
  <td class="watch">
    ${action}
    <small class="clipInfo" role="status" hidden></small>
  </td>
  <td class="star"><button class="save" aria-label="${esc(title)} 즐겨찾기" aria-pressed="false">${icon('bookmark')}</button></td>
</tr>`;
}
function renderGroup({id,name,items},i,operation=false) {
  if (!items?.length) return '';
  return `
<tbody class="group${operation?' operation':''}" data-group="${id}">
  <tr class="divider"><th scope="rowgroup" colspan="5">
    <button type="button" aria-expanded="true"><span class="number">${String(i+1).padStart(2,'0')}</span><span class="areaName">${operation?'차량 운용':'차량 기능'}</span>${esc(name)}<span class="groupCount">${items.length}개</span>${icon('down')}</button>
  </th></tr>
${items.map(item=>!operation ? rowHTML(item) : item.steps ? emergencyHTML(item,id) : clipHTML(item,id)).join('')}
</tbody>`;
}
const body = groups.map((group,i)=>renderGroup(group,i)).join('') +
  operations.map((group,i)=>renderGroup(group,i,true)).join('');
const unfilled = operations.map(({name,items},i)=>items?.length ? '' :
  '<li><span>'+String(i+1).padStart(2,'0')+'</span>'+esc(name)+'</li>').join('');
const webHead=`<link rel="manifest" href="./manifest.webmanifest">
  <link rel="icon" type="image/png" href="./icons/car-192.png">
  <link rel="apple-touch-icon" href="./icons/car-180.png">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="SPOTG">`;
function build(target, files) {
  // The standalone personal HTML has no service worker, so keep its clips inline.
  const embedded = files.length ? [...bundled].map(([video,path])=>
    '<script type="application/octet-stream" id="video-'+video+'">'+readFileSync(join(root,path),'base64')+'</script>').join('') : '';
  const json = JSON.stringify({categories,operationNames,chapters,aliases:displayRows.map(r=>r.aliases),files:files.map(({base64,...f})=>f)}).replaceAll('<','\\u003c');
  let catalog = body;
  if (files.length) for (const path of posters) {
    const type = extname(path).slice(1).replace('jpg','jpeg');
    catalog = catalog.replaceAll('src="'+path+'"','src="data:image/'+type+';base64,'+readFileSync(join(root,path),'base64')+'"');
  }
  const html = template.replace('/* DATA */',()=>json).replace('<!-- ROWS -->',()=>catalog)
    .replace('<!-- EMPTY GROUPS -->',()=>unfilled)
    .replace('%%FEATURE_COUNT%%',rows.length).replace('%%OPERATION_COUNT%%',operationIds.size)
    .replaceAll('<!-- HOTLINE -->',hotline)
    .replace('<!-- RESPONSE NUMBERS -->',callButtons(['rescue','police','road']))
    .replaceAll('%%KB_TEL%%',tel(contacts.kb[0])).replaceAll('%%KB_NUMBER%%',contacts.kb[0])
    .replace('<!-- WEB HEAD -->',files.length?'':webHead)
    .replace('<!-- FILES -->',()=>embedded+files.map((f,i)=>'<script type="application/octet-stream" id="asset'+i+'">'+f.base64+'</script>').join(''))
    .replaceAll('%%EDITION%%', files.length ? '개인용' : '가이드');
  assert(html.includes('const guide = {'));
  if (existsSync(target) && (!/^<!doctype html>\r?\n<!-- SPOTG/.test(readFileSync(target,'utf8')) || realpathSync(target).toLowerCase()!==resolve(target).toLowerCase())) throw Error('다른 파일과 이름이 겹칩니다. '+target);
  writeFileSync(target, html);
  console.log(target, chapters.length, 'chapters,', rows.length, 'features,', operationIds.size, 'operations,', bundled.size, 'bundled,', files.length, 'documents');
}
build(join(root, 'index.html'), []);
// A change to the app shell or worker must trigger a new cache, even for a data-only edit.
const manifest=JSON.parse(readFileSync(join(root,'manifest.webmanifest'),'utf8'));
const assets=['./index.html','./manifest.webmanifest','./icons/car-180.png',...manifest.icons.map(i=>i.src),...new Set(bundled.values()),...posters];
for (const file of ['pdf.min.js','pdf.worker.min.js','openjpeg_nowasm_fallback.js','Adobe-Korea1-UCS2.bcmap']) assets.push('./vendor/pdfjs/'+file);
const worker=read('worker.js');
const hash=createHash('sha256').update(worker);
for(const path of assets) hash.update(path).update(readFileSync(join(root,path)));
writeFileSync(join(root,'sw.js'),worker.replace('/* ASSETS */[]',JSON.stringify(assets)).replace('%%VERSION%%',hash.digest('hex').slice(0,16)));
const flag = process.argv.indexOf('--library');
if (flag >= 0) {
  const folder = realpathSync(resolve(process.argv[flag+1]));
  const repo = realpathSync(root);
  const outside = name => !(name.toLowerCase()+sep).startsWith(repo.toLowerCase()+sep);
  assert(outside(folder), '개인 자료실은 프로젝트 폴더 밖에 두세요.');
  const dir = join(folder,'참고자료');
  assert(outside(realpathSync(dir)));
  const files = readdirSync(dir, {withFileTypes:true})
    .filter(f=>f.isFile() && /\.(jpe?g|png|pdf)$/i.test(f.name))
    .map(({name})=>{
      const ext = extname(name);
      const title = basename(name,ext).replace(/^\d{8}_/,'');
      const file = join(dir,name);
      return {title,name,type:ext.slice(1).toUpperCase(),bytes:statSync(file).size,base64:readFileSync(file).toString('base64')};
    });
  build(join(folder,'SPOTG-개인용.html'), files);
}
