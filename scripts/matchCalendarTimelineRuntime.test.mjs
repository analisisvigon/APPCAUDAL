import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, transformWithEsbuild } from 'vite';
const source=readFileSync('src/App.jsx','utf8');
const part=(start,end,from=0)=>{const a=source.indexOf(start,from),b=source.indexOf(end,a);assert.ok(a>=0&&b>a);return source.slice(a,b);};
const calendar=source.indexOf('Calendario general');
const rows=part('                    const matchEventRows =','                    const cardToneClass',calendar);
const markup=part('                        {played || matchEventRows.length ? (','                        <div className="grid grid-cols-4 border-t border-white/10">',calendar);
const entry='calendar-timeline-fixture.jsx';
const fixture=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MATCH_INCIDENT_TYPES,getMatchIncidents,parseIncidentMinute} from '/src/utils/matchIncidents.js';
import {getMatchSubstitutionEvents} from '/src/utils/matchSubstitutions.js';
import {getMatchCalendarGoalVideoUrl} from '/src/utils/matchCalendarCard.js';
import '/src/index.css';
const selectedMatch={id:'unrelated',statsPlayerData:{}};
const teams=[],findTeamByDisplayName=()=>null,dedupeRivalPlayers=()=>[],safeArray=value=>Array.isArray(value)?value:[],normalizePlayerIdentityName=value=>String(value).toLowerCase();
const displayPlayerName=p=>p.name;const getStoredPlayerDisplayName=name=>name;const getReferencedPlayerDisplayName=(_,name)=>name;
const getGoalOwnGoalLabel=()=> '';const getGoalScorerDisplayName=event=>event.scorer;const formatGoalContextLine=()=> '';const getZoneLabel=()=>'';
const buildRivalGoalTimelinePresentation=()=>({label:'Rival marcado',assist:''});
const getMatchDurationMinutes=()=>90;const sortSystemEventsChronologically=events=>events||[];const getInitialMatchSystem=()=> '4-4-2';const getSystemBeforeEvent=()=> '4-4-2';
const detectMatchVideoProvider=url=>({kind:'external',originalUrl:url});
const getStatsGoalEvents=match=>match.statsGoalEvents||[];
const getStatsSubstitutionEvents=match=>getMatchSubstitutionEvents({canonicalEvents:match.substitutionEvents,playerStats:match.statsPlayerData,duration:90}).events.map(event=>({...event,outPlayerId:event.outgoingPlayer.playerId,outPlayer:event.outgoingPlayer.playerName,inPlayerId:event.incomingPlayer.playerId,inPlayer:event.incomingPlayer.playerName}));
`;
const code=fixture+part('const parseMatchEventMinute =','const normalizeSupabaseSystemEvent =')+part('  const MATCH_EVENT_META =','  const formatGoalContextLine =')+part('  const attachScoreAfterGoalEvents =','  const getEventsByPlayerName =')+`
const initial={id:'card',isHome:true,opponent:'Rival',statsGoalEvents:[{id:'g1',minute:'45+1',half:'1a',type:'Gol a favor',scorer:'Goleador',videoUrl:'https://example.test/goal'},{id:'g2',minute:66,type:'Gol en contra'}],
 statsPlayerData:{A:{jugadorId:'p1',yellow:true,yellowCount:2,red:true,incidentMinutes:{yellow1:'45+2',yellow2:'65',injury:'90+4'}},B:{jugadorId:'p2',red:true,incidentMinutes:{red:'70'}},C:{jugadorId:'p3',yellow:true,yellowCount:1},D:{jugadorId:'p1',yellow:true,yellowCount:2,red:true}},
 substitutionEvents:[{id:'swap',minute:65,eventOrder:0,outgoing_jugador_id:'out',incoming_jugador_id:'in',outgoing_name_snapshot:'Uno',incoming_name_snapshot:'Dos'}],
 systemEvents:[{id:'sys',minute:'45+3',period:'1a',toSystem:'4-3-3'},{id:'same',minute:77,toSystem:'4-4-2'}],tacticalSnapshots:[{id:'linked',minute:45,source_system_event_id:'sys',system:'4-3-3',is_complete:true},{id:'manual',minute:80,system:'4-2-3-1',reason:'Manual'},{id:'automatic',minute:65,system:'4-3-3',reason:'Sustituci\u00f3n autom\u00e1tica'}]};
let update;
function Card(){const [match,setMatch]=useState(initial);const [expandedMatchTimelines,setExpandedMatchTimelines]=useState({});update=setMatch;const timelineExpanded=Boolean(expandedMatchTimelines[match.id]);const played=true;
${rows}
return <article aria-label="Partido de prueba" className="max-w-[620px] bg-[#091428] text-white"><h2>2 - 1</h2>${markup}</article>;
}
const wait=()=>new Promise(resolve=>setTimeout(resolve,80));const check=(condition,message)=>{if(!condition)throw Error(message);};
const root=createRoot(document.getElementById('app'));
async function test(){root.render(<Card/>);await wait();const card=document.querySelector('article');const button=[...card.querySelectorAll('button')].find(e=>getComputedStyle(e).display!=='none');check(button,'Expand absent');check(card.innerText.includes('Goleador')&&card.innerText.includes('Rival marcado'),'Goals missing in summary');check(button.getAttribute('aria-expanded')==='false','Initial collapsed state');button.click();await wait();check(button.getAttribute('aria-expanded')==='true','Expanded state');
const text=card.innerText;const tokens=["45+1'","45+2'","45+3'","65'","66'","70'","80'","90+4'","Sin minuto registrado"];check(tokens.every(t=>text.includes(t)),text);check(tokens.every((t,i)=>!i||text.indexOf(tokens[i-1])<text.indexOf(t)),'Order: '+text);
check(text.includes('Sale Uno')&&text.includes('Entra Dos'),'Substitution participants');check(text.includes('Disposici\u00f3n registrada')&&text.includes('4-2-3-1'),'Tactical disposition');check(text.includes('Rival marcado'),'Rival goal');check(card.querySelector('a[aria-label="Ver v\u00eddeo del gol"]')?.href==='https://example.test/goal','Video link');
check((text.match(/Segunda amarilla/g)||[]).length===1&&(text.match(/Roja directa/g)||[]).length===1,'Duplicated dismissal');check(text.indexOf('Sale Uno')<text.indexOf('Segunda amarilla'),'Same-minute order');check(card.scrollWidth<=card.clientWidth+2,'Horizontal overflow');check(text.includes('Disposici\u00f3n t\u00e1ctica: 4-4-2')&&!text.includes('4-4-2 -> 4-4-2'),'Redundant system label');button.click();await wait();check(button.getAttribute('aria-expanded')==='false'&&card.innerText.includes('Rival marcado')&&!card.innerText.includes("90+4'"),'Collapse retains goals');button.click();await wait();
update({...initial,statsPlayerData:{...initial.statsPlayerData,A:{...initial.statsPlayerData.A,incidentMinutes:{yellow1:'45+2',yellow2:'65'}},B:{...initial.statsPlayerData.B,incidentMinutes:{red:'72'}}},substitutionEvents:[]});await wait();check(!card.innerText.includes("90+4'")&&!card.innerText.includes('Sale Uno')&&card.innerText.includes("72'"),'Refresh stale');document.getElementById('result').textContent='ok';}
test().catch(e=>document.getElementById('result').textContent=e.message);
`;
const chrome=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(existsSync);assert.ok(chrome);
const bundle=await build({configFile:false,base:'./',logLevel:'error',build:{write:false,cssCodeSplit:false,rollupOptions:{input:entry,output:{format:'iife',inlineDynamicImports:true}}},plugins:[{name:'fixture',resolveId(id){return id===entry?'\0'+entry:null;},async load(id){return id==='\0'+entry?(await transformWithEsbuild(code,entry,{loader:'jsx',jsx:'automatic'})).code:null;}}]});
const dir=mkdtempSync(path.join(tmpdir(),'nexo-card-timeline-'));
for(const file of bundle.output){const filename=path.join(dir,file.fileName);mkdirSync(path.dirname(filename),{recursive:true});writeFileSync(filename,file.type==='asset'?file.source:file.code);}
const tags=bundle.output.map(file=>file.type==='asset'&&file.fileName.endsWith('.css')?'<link rel="stylesheet" href="'+file.fileName+'">':file.type==='chunk'&&file.isEntry?'<script defer src="'+file.fileName+'"></script>':'').join('');
const html=path.join(dir,'fixture.html');writeFileSync(html,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><p id="result">pending</p><div id="app"></div>'+tags);
for(const width of [1440,390]){const dom=execFileSync(chrome,['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions','--virtual-time-budget=10000','--window-size='+width+',900','--dump-dom',pathToFileURL(html).href],{encoding:'utf8',timeout:45000,windowsHide:true,stdio:['ignore','pipe','ignore']});assert.equal(dom.match(/<p id="result">([^<]+)<\/p>/)?.[1],'ok','Viewport '+width);}
console.log('Match card Chrome: chronology, substitutions, incidents, tactical events, video, update and mobile layout OK');
