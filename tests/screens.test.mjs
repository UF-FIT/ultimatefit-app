import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadPure} from './helpers/load-pure.mjs';

const {codeFromBytes,formatMb,screenStatus,moveItem,isHevc}=loadPure('src/lib/screens.js',['codeFromBytes','formatMb','screenStatus','moveItem','isHevc']);
const now=Date.parse('2026-12-28T16:00:00Z');
const ago=minutes=>({last_seen_at:new Date(now-minutes*60000).toISOString()});

test('código do ecrã tem 6 caracteres fáceis de ler',()=>{
 const code=codeFromBytes(new Uint8Array([0,31,62,255,17,128]));
 assert.match(code,/^[a-hjkmnp-z2-9]{6}$/);
});
test('estado da televisão pelo último sinal',()=>{
 assert.equal(screenStatus({last_seen_at:null},now).text,'Por ligar');
 assert.equal(screenStatus(ago(1),now).tone,'on');
 assert.equal(screenStatus({...ago(1),problem:'x'},now).tone,'warn');
 assert.equal(screenStatus(ago(20),now).text,'Sem sinal há 20 min');
 assert.equal(screenStatus(ago(60*25),now).text,'Sem sinal há 1 dia');
});
test('mudar a ordem não sai dos limites',()=>{
 assert.deepEqual([...moveItem([1,2,3],0,1)],[2,1,3]);
 assert.deepEqual([...moveItem([1,2,3],0,-1)],[1,2,3]);
});
test('deteta vídeo HEVC só pela caixa stsd',()=>{
 const file=format=>{const text='....stsd'+'\0'.repeat(12)+format+'\0'.repeat(20);return Uint8Array.from(text,c=>c.charCodeAt(0));};
 assert.equal(isHevc(file('hvc1')),true);
 assert.equal(isHevc(file('avc1')),false);
});
test('tamanhos em MB',()=>assert.equal(formatMb(1572864),'1,5 MB'));
test('/tv abre a página da televisão antes da app',()=>{
 const {rewrites}=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url)));
 assert.ok(rewrites.findIndex(r=>r.source==='/tv/:code')<rewrites.findIndex(r=>r.source==='/(.*)'));
});
