import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Inspect links without invoking a dialer.
const page = readFileSync(new URL('../index.html',import.meta.url),'utf8');
const numbers = html => [...html.matchAll(/href="tel:([^"]+)"/g)].map(m=>m[1]);

test('the operations contact panel dials only the displayed numbers',()=>{
  const panel=page.split('id="operationCall"')[1].split('class="controls"')[0];
  assert.deepEqual(numbers(panel),['119','112','15882504','15440114']);
  assert.match(panel,/사고접수 1번 · 긴급출동 2번/);
  for (const [,number,label] of page.matchAll(/<a [^>]*href="tel:([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    if (label) assert.ok(label.replaceAll('-','').includes(number),number);
    assert.ok(['119','112','15882504','15440114'].includes(number));
  }
});

test('emergency cards coexist with clips and use physical PDF pages',()=>{
  const cards=new Map([...page.matchAll(/<tr data-emergency="([^"]+)"([\s\S]*?)<\/tr>/g)].map(m=>[m[1],m[2]]));
  assert.match(cards.get('collision'),/data-pages="357"/);
  assert.match(cards.get('breakdown'),/data-pages="343,/);
  assert.ok(numbers(cards.get('expressway')).includes('15882504'));
  for(const card of cards.values()) {
    assert.match(card,/class="save"/);
    assert.doesNotMatch(card,/bundledClip|localClip|youtube\.com/);
  }
  assert.match(page,/data-operation="reverse-parking"/);
});

test('both printed policy numbers and the viewer action use the same number',()=>{
  const dialog=page.split('<dialog id="viewer"')[1].split('</dialog>')[0];
  assert.deepEqual(numbers(dialog),['15440114','15440114','15440114']);
  assert.match(dialog,/id="policyCall" hidden/);
  assert.equal(dialog.match(/class="printedNumber" hidden/g).length,2);
});
