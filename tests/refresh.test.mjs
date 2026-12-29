import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../sw.js',import.meta.url),'utf8');
const scope = 'https://example.test/SPOTG/';
const prefix = 'spotg-shell:' + scope + ':';
const legacy = prefix + '0123456789abcdef';
const route = scope + '#operations/sample';

function worker({previous,windows=[],network}={}) {
  const events = {}, deleted = [], calls = [];
  const self = {
    registration:{scope},
    addEventListener(name,handler) { events[name] = handler; },
    clients:{claim:async()=>{},matchAll:async()=>windows}
  };
  const caches = {
    keys:async()=>[previous,'manuals','spotg-shell:https://example.test/other/:abc'].filter(Boolean),
    delete:async key=>deleted.push(key),
    open:async()=>({match:async()=>new Response('offline')})
  };
  function fetch(url,options) {
    calls.push([url,options]);
    return network(url,options);
  }
  runInNewContext(script,{self,caches,fetch,URL,AbortController,setTimeout,clearTimeout});
  function dispatch(name,request) {
    let result;
    const receive = promise=>{result = promise;};
    events[name]({request,waitUntil:receive,respondWith:receive});
    return result;
  }
  return {
    activate:()=>dispatch('activate'),
    open:(changes={})=>dispatch('fetch',{method:'GET',mode:'navigate',url:route,...changes}),
    deleted,calls
  };
}

test('legacy upgrade keeps the current route even if the only window lost focus',async()=>{
  const visited = [];
  const tab = {url:route,visibilityState:'hidden',focused:false,navigate:async url=>visited.push(url)};
  const old = worker({previous:legacy,windows:[tab]});
  await old.activate();
  assert.deepEqual(old.deleted,[legacy]);
  assert.deepEqual(visited,[scope+'?spotg-updated=1#operations/sample']);
  for (const previous of [undefined,prefix+'v2-0000000000000000']) {
    await worker({previous,windows:[tab]}).activate();
  }
  assert.equal(visited.length,1);
});

test('legacy upgrade leaves other windows alone',async()=>{
  const visited = [];
  const tab = focused=>({url:route,visibilityState:'visible',focused,navigate:async()=>visited.push(focused)});
  await worker({previous:legacy,windows:[tab(false),tab(true)]}).activate();
  await worker({previous:legacy,windows:[tab(false),tab(false)]}).activate();
  assert.deepEqual(visited,[true]);
});

test('reload fetches only the public app and normal offline launches use the cache',async()=>{
  const html = readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const app = worker({network:()=>new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}})});
  assert.equal(await (await app.open()).text(),'offline');
  assert.equal(app.open({url:scope+'library.bin',cache:'reload'}),undefined);
  assert.equal(app.calls.length,0);
  for(const reload of [{isReloadNavigation:true},{cache:'reload'},{cache:'no-cache'}]) {
    const response = await app.open(reload);
    assert.match(await response.text(),/id="refreshApp"/);
  }
  assert.equal(app.calls.length,3);
  for (const [url,options] of app.calls) {
    assert.equal(url,scope+'index.html');
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');
  }
});

test('a dropped connection or a network login page cannot replace the stored app',async()=>{
  for (const network of [()=>{throw Error('offline');},()=>new Response('login',{headers:{'Content-Type':'text/html'}})]) {
    const response = await worker({network}).open({cache:'reload'});
    assert.equal(await response.text(),'offline');
  }
});
