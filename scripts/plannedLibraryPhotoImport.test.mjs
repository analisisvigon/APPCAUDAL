import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { transform } from 'esbuild';

// Execute the Edge handler against isolated Storage and RPC doubles.
const source = readFileSync('supabase/functions/import-session-photos/index.ts', 'utf8');
const { code } = await transform(source.replace(/^import .*?;$/m, ''), { loader: 'ts' });
async function exercise({ corrupt = false, permission = true } = {}) {
  const originals = new Map([
    ['first', new Uint8Array([255,216,255,1])],
    ['second', new Uint8Array([137,80,78,71,13,10,26,10,1])],
  ]);
  const copies = new Map();
  const calls = [];
  const files = [...originals].map(([path, bytes], index) => ({ path, bytes: bytes.length,
    mime: index ? 'image/png' : 'image/jpeg', dest: 'historic/' + path }));
  const user = { auth: { getUser: async () => ({ data: { user: { id: 'staff' } } }) },
    storage: { from: bucket => { assert.equal(bucket, 'training-task-files'); return {
      download: async path => ({ data: new Blob([originals.get(path)]) }),
    }; } },
    rpc: async (name, args) => {
      calls.push(name);
      if (name === 'prepare_session_photos_v1') return permission ? {data:{token:'token',files}} : {error:{code:'42501',message:'Acceso denegado'}};
      assert.equal(name, 'save_session_with_photos_v1');
      assert.deepEqual([...args.p_tokens], ['token']); return { data: 4 };
    } };
  const admin = { storage: { from: bucket => { assert.equal(bucket, 'planned-session-activity-images'); return {
    upload: async (path,bytes,options) => { assert.equal(options.upsert,false); copies.set(path,new Blob([bytes])); return {}; },
    download: async path => ({data:corrupt ? new Blob([new Uint8Array(copies.get(path).size)]) : copies.get(path)}),
  }; } }, rpc: async name => { assert.equal(name,'attest_session_photos_v1'); calls.push(name); return {}; } };
  let handler;
  runInNewContext(code, { Deno: { env:{get:key => key}, serve:fn => { handler=fn; } },
    createClient: (_url,key) => key === 'SUPABASE_SERVICE_ROLE_KEY' ? admin : user,
    Response, Uint8Array, Blob });
  const result = await handler(new Request('https://example.test',{method:'POST',headers:{authorization:'Bearer fixture'},
    body:JSON.stringify({payload:{p_session_id:'s',p_expected_revision:3,p_slots:[{items:[{kind:'library_task',source_task_id:'t',id:'i'}]}]}})}));
  return {body:await result.json(), calls, copies};
}
const ok = await exercise();
assert.equal(ok.body.revision,4); assert.equal(ok.copies.size,2);
assert.deepEqual(ok.calls,['prepare_session_photos_v1','attest_session_photos_v1','save_session_with_photos_v1']);
const corrupt = await exercise({corrupt:true});
assert.equal(corrupt.body.code,'PHOTO_PREP'); assert.deepEqual(corrupt.calls,['prepare_session_photos_v1']);
const denied = await exercise({permission:false});
assert.equal(denied.body.code,'42501'); assert.equal(denied.copies.size,0);
console.log('Historical photo import: verified two copies, rejected byte mismatch and denied CTS.');
