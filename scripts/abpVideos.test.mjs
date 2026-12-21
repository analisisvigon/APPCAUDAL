import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { abpVideoLink, abpVideoThumbnail, validateAbpVideoFile, normalizeAbpVideo, listAbpVideoRefs, saveAbpActionWithVideos, discardAbpVideo, resolveAbpVideo } from '../src/utils/abpVideos.js';

const id = '11111111-1111-4111-8111-111111111111';
const assetId = '22222222-2222-4222-8222-222222222222';
const link = normalizeAbpVideo({ id, source: 'url', title: 'Primer palo', url: 'https://youtu.be/dQw4w9WgXcQ?t=10', startSeconds: 42 });
assert.equal(abpVideoLink(link), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42');
assert.equal(abpVideoThumbnail(link), 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
assert.equal(abpVideoLink({ ...link, startSeconds: null }), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10');
for (const url of ['http://example.org/a.mp4','javascript:alert(1)','https://user:pass@example.org/a.mp4','https://example.org/a.mp4?token=secret','https://example.org/storage/v1/object/sign/x']) assert.throws(() => normalizeAbpVideo({ ...link, url }));
assert.throws(() => normalizeAbpVideo({ ...link, startSeconds: -1 }));
assert.throws(() => validateAbpVideoFile({ type:'video/mp4',name:'video.mp4',size:52428801 }));
assert.throws(() => validateAbpVideoFile({ type:'video/mp4',name:'video.exe',size:100 }));
assert.equal(validateAbpVideoFile({ type:'video/webm',name:'video.webm',size:52428800 }).size,52428800);
const upload = normalizeAbpVideo({ id,source:'upload',assetId,title:'Vídeo privado',startSeconds:12 });
assert.equal(abpVideoLink(upload,'https://nexo.example/app?token=secret#anything'),`https://nexo.example/app?abpVideo=${assetId}&start=12`);
const calls=[];
let authorized=true;
const client={
  rpc:async(name,args)=>{calls.push([name,args]);if(name==='abp_list_video_refs_v1')return {data:[{action_id:id,references_json:[link,upload]}]};if(name==='abp_save_action_v1')return {data:args.p_action};if(name==='abp_abandon_video_v1')return {data:null};throw Error(name);},
  from(){return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:authorized?{storage_path:'private/path',mime_type:'video/mp4',state:'published'}:null};}};},
  storage:{from(bucket){return {async createSignedUrl(path,expires,options){calls.push(['sign',bucket,path,expires,options]);return {data:{signedUrl:'https://example.org/temporary'}};},async remove(){calls.push(['remove']);return {};}};}}
};
assert.deepEqual((await listAbpVideoRefs(client,'club')).get(id),[link,upload]);
await saveAbpActionWithVideos(client,'club',{id},'revision',false,[link,upload]);
assert.equal(calls.at(-1)[1].p_expected,'revision');
assert.equal(calls.at(-1)[1].p_refs[1].assetId,assetId);
await discardAbpVideo(client,assetId);
assert.ok(!calls.some(call=>call[0]==='remove'),'archivo publicado nunca se elimina');
assert.equal((await resolveAbpVideo(client,assetId)).mime,'video/mp4');
assert.deepEqual(calls.at(-1),['sign','abp-private-videos','private/path',900,undefined]);
await resolveAbpVideo(client,assetId,true);
assert.deepEqual(calls.at(-1),['sign','abp-private-videos','private/path',900,{download:'video-abp.mp4'}]);
authorized=false;
await assert.rejects(resolveAbpVideo(client,assetId),/Acceso denegado/);
await assert.rejects(resolveAbpVideo(client,assetId,true),/Acceso denegado/);
assert.equal(calls.filter(call=>call[0]==='sign').length,2);
const sql=readFileSync(new URL('../supabase_abp_videos_MANUAL.sql',import.meta.url),'utf8');
assert.match(sql,/security invoker[\s\S]*update public\.training_library/);
assert.match(sql,/updated_at is not distinct from p_expected/);
assert.match(sql,/state='published'[\s\S]*state='pending'/);
assert.match(sql,/state = 'abandoned' and a.author_user_id = auth.uid\(\)/);
assert.match(sql,/as restrictive for select to public/);
assert.match(sql,/public\.can_edit_club_data\(a\.club_id\)/);
assert.match(sql,/abp_assets_catalog_guard[\s\S]*?as restrictive for all to authenticated[\s\S]*?public\.security_2a_shared_catalog\(\)/);
assert.match(sql,/abp_revisions_catalog_guard[\s\S]*?as restrictive for all to authenticated[\s\S]*?public\.security_2a_shared_catalog\(\)/);
assert.match(sql,/function public\.abp_video_storage_allowed[\s\S]*?public\.security_2a_shared_catalog\(\) is true/);
assert.match(sql,/revoke all on public\.abp_video_assets, public\.abp_video_revisions from public, anon, authenticated/);
console.log('ABP vídeo: validaciones, enlaces permanentes, revisión, privacidad simulada y conservación de archivos correctas');
