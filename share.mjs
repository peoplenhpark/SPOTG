// Create one authenticated bundle. The key and the unencrypted files stay outside the repository.
import {readFileSync, realpathSync, statSync, writeFileSync, existsSync, lstatSync} from 'node:fs';
import {join, basename, extname, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,createCipheriv,webcrypto} from 'node:crypto';
import assert from 'node:assert/strict';

const root=realpathSync(fileURLToPath(new URL('.',import.meta.url)));
const [, , source,...names]=process.argv;
assert(source && names.length && names.length===new Set(names).size,
  'node share.mjs <자료실 폴더> <선택한 파일명...>');
const folder=realpathSync(source), docs=realpathSync(join(folder,'참고자료'));
const outside=p=>!(p.toLowerCase()+sep).startsWith(root.toLowerCase()+sep);
assert(outside(folder) && outside(docs));
const files=names.map(name=>{
  assert(basename(name)===name && /\.(pdf|jpe?g|png)$/i.test(name));
  const path=join(docs,name), ext=extname(name);
  assert(lstatSync(path).isFile() && outside(realpathSync(path)));
  return {name,title:basename(name,ext).replace(/^\d{8}_/,''),type:ext.slice(1).toUpperCase(),
    bytes:statSync(path).size,base64:readFileSync(path).toString('base64')};
});
const keyPath=join(folder,'SPOTG.key');
const dest=join(root,'library.bin');
if(!existsSync(keyPath)){
  assert(!existsSync(dest),'기존 자료를 업데이트하려면 원래 키가 필요합니다.');
  writeFileSync(keyPath,randomBytes(32),{flag:'wx',mode:0o600});
}
assert(lstatSync(keyPath).isFile());
const key=readFileSync(keyPath);
assert.equal(key.length,32);
const iv=randomBytes(12);
const cipher=createCipheriv('aes-256-gcm',key,iv);
const bytes=Buffer.from(JSON.stringify(files));
const bundle=Buffer.concat([iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()]);
const browserKey=await webcrypto.subtle.importKey('raw',key,'AES-GCM',false,['decrypt']);
const check=await webcrypto.subtle.decrypt({name:'AES-GCM',iv},browserKey,bundle.subarray(12));
assert(Buffer.from(check).equals(bytes));
if(existsSync(dest)) assert(lstatSync(dest).isFile());
writeFileSync(dest,bundle);
console.log('Verified',files.length,'encrypted files.',bundle.length,'bytes.');
