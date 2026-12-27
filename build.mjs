import { readFileSync, writeFileSync, readdirSync, statSync, realpathSync, existsSync } from 'node:fs';
import { join, resolve, sep, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('.', import.meta.url));
const read = path => readFileSync(join(root, 'src', path), 'utf8').replaceAll('\r\n','\n');
const chapters = [], rows = [];
const categories = {키:'스마트키·도어', 시트:'시트·실내', 조명:'조명·시야', 주행:'주행·제동', 주차:'주차·카메라', 공조:'냉난방·열선', 기기:'연결·미디어', 화면:'계기판·설정', 안내:'영상 안내'};
const seconds = time => {
  assert.match(time, /^\d\d:[0-5]\d$/);
  return Number(time.slice(0,2))*60 + Number(time.slice(3));
};
for (const line of read('guide.txt').trim().split('\n')) {
  if (!line.trim()) continue;
  if (line.startsWith('@')) {
    const [start, title] = line.slice(1).split('|');
    assert(title && seconds(start) > (rows.at(-1)?.sec ?? -1), line);
    chapters.push({start, title, id: chapters.length});
    continue;
  }
  const parts = line.split('|');
  const [time, cat, title, path, detail, aliases, manual] = parts;
  const sec = seconds(time);
  assert(parts.length >= 6 && parts.length <= 7 && categories[cat] && title && detail && path, line);
  assert(sec > (rows.at(-1)?.sec ?? -1) && sec < 3317, line);
  const ch = chapters.at(-1);
  if (rows.at(-1)?.ch !== ch.id) assert.equal(time, ch.start);
  if (manual) assert.match(manual, /^\d+(_\d+)*$/);
  rows.push({time,sec,cat,title,path,detail,aliases,manual,ch:ch.id});
}
assert.equal(chapters.length, 23);
assert.equal(new Set(rows.map(r=>r.ch)).size, chapters.length);
const template = read('template.html').replace('/* STYLES */',()=>read('style.css'))
  .replace('/* APP */',()=>read('app.js')).replace('/* OFFLINE */',()=>read('offline.js'));
const esc = v => String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const icon = id => '<svg class="ico" aria-hidden="true"><use href="#'+id+'"/></svg>';
const blank = 'target="_blank" rel="noopener noreferrer"';
const video = 'https://www.youtube.com/watch?v=UCBLeKH_OnA';
const manualBase = 'https://ownersmanual.kia.com/full_webhelp/NQ5KH/2025/ko_KR/topics/chapter';
function rowHTML({sec,cat,title,detail,time,path,manual,ch}) {
  return `
<tr data-time="${sec}" data-category="${cat}" data-chapter="${ch}">
  <td class="what"><small>${esc(chapters[ch].title)}</small><strong>${esc(title)}</strong></td>
  <td class="how">${esc(path)}</td>
  <td class="why">${esc(detail)}${manual ? ' <a class="manual" '+blank+' href="'+manualBase+manual+'.html">설명서'+icon('arrow')+'</a>' : ''}</td>
  <td class="watch"><a ${blank} class="seek" href="${video}&amp;t=${sec}s" aria-label="${esc(title)} ${time}부터 재생">${icon('play')}${time}<span aria-hidden="true">영상 보기</span></a></td>
  <td class="star"><button class="save" aria-label="${esc(title)} 즐겨찾기" aria-pressed="false">${icon('bookmark')}</button></td>
</tr>`;
}
const groups=Object.entries(categories).map(([id,name])=>({id,name,items:rows.filter(r=>r.cat===id)}));
const displayRows=groups.flatMap(g=>g.items);
assert.equal(displayRows.length,rows.length);
const body=groups.map(({id,name,items},i)=>`
<tbody class="group" data-group="${id}">
  <tr class="divider"><th scope="rowgroup" colspan="5">
    <button type="button" aria-expanded="true"><span class="number">${String(i+1).padStart(2,'0')}</span>${name}<span class="groupCount">${items.length}개</span>${icon('down')}</button>
  </th></tr>
${items.map(rowHTML).join('')}
</tbody>`).join('');
const webHead=`<link rel="manifest" href="./manifest.webmanifest">
  <link rel="icon" type="image/png" href="./icons/car-192.png">
  <link rel="apple-touch-icon" href="./icons/car-180.png">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="SPOTG">`;
function build(target, files) {
  const json = JSON.stringify({categories,chapters,aliases:displayRows.map(r=>r.aliases),files:files.map(({base64,...f})=>f)}).replaceAll('<','\\u003c');
  const html = template.replace('/* DATA */',()=>json).replace('<!-- ROWS -->',()=>body)
    .replace('<!-- WEB HEAD -->',files.length?'':webHead)
    .replace('<!-- FILES -->',()=>files.map((f,i)=>'<script type="application/octet-stream" id="asset'+i+'">'+f.base64+'</script>').join(''))
    .replaceAll('%%EDITION%%', files.length ? '개인용' : '가이드');
  assert(html.includes('const guide = {'));
  if (existsSync(target) && (!/^<!doctype html>\r?\n<!-- SPOTG/.test(readFileSync(target,'utf8')) || realpathSync(target).toLowerCase()!==resolve(target).toLowerCase())) throw Error('다른 파일과 이름이 겹칩니다. '+target);
  writeFileSync(target, html);
  console.log(target, chapters.length, 'chapters,', rows.length, 'links,', files.length, 'documents');
}
build(join(root, 'index.html'), []);
// A change to the app shell or worker must trigger a new cache, even for a data-only edit.
const manifest=JSON.parse(readFileSync(join(root,'manifest.webmanifest'),'utf8'));
const assets=['./index.html','./manifest.webmanifest','./icons/car-180.png',...manifest.icons.map(i=>i.src)];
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
