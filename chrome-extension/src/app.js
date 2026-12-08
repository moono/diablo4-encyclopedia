import { loadRecords, saveRecord, saveEnvelopes, deleteRecord } from './cache.js';
import './terms.js'; import './tooltip.js';
const $=id=>document.getElementById(id), terms=globalThis.D4LexiconTerms, tooltip=globalThis.D4LexiconTooltip;
const el=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;};
let records=[], worker, page=0, busy=false;
function status(text,kind=''){$('status').textContent=text;$('status').className=kind;}
function download(value,filename){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function controls(active,cancellable=false){busy=active;for(const id of ['choose','reload','import','export','mode'])$(id).disabled=active;for(const b of document.querySelectorAll('.build-row button'))b.disabled=active;$('cancel').hidden=!active||!cancellable;}
function render(){
  const payload=terms.makePayload(records), query=$('query').value.trim().toLowerCase(), group=$('group').value;
  // Mercenary names are separate StringList records, not Actor or Power IDs.
  // Include them in the management view without adding them to keyword matching.
  const entries=[...payload.terms,...payload.mercenaryNames.map(r=>({...r,kind:'mercenary',category:'용병'}))];
  const matches=entries.filter(r=>(!group||(group==='mercenary'?r.kind==='mercenary':r.kind!=='mercenary'&&String(r.group)===group))
    &&[r.name,r.englishName,String(r.id),r.internalName].some(v=>(v??'').toLowerCase().includes(query)));
  page=Math.min(page,Math.max(0,Math.ceil(matches.length/30)-1));$('results').replaceChildren();$('builds').replaceChildren();
  $('count').textContent=`${payload.build?.version ?? '미추출'} · 적용 가능 ${entries.length.toLocaleString()}개 · 용병 이름 ${payload.mercenaryNames.length}개 · 검색 ${matches.length.toLocaleString()}개`;
  $('empty').hidden=!!matches.length;
  $('empty').textContent=records.length?(group==='mercenary'&&!payload.mercenaryNames.length
    ?'현재 캐시에 용병 이름이 없습니다. 최신 확장에서 전체 텍스트 사전을 한 번 다시 추출해 주세요.':'검색 결과가 없습니다.')
    :'게임 폴더에서 전체 텍스트 사전을 추출하세요. 기존 칼날의 춤 캐시도 계속 사용할 수 있습니다.';
  for(const envelope of records){
    const r=envelope.record,row=el('div',undefined,'build-row');
    row.append(el('span',`${r.build.version} · ${r.schemaVersion===2?'전체 사전 '+r.entries.length.toLocaleString()+'개':r.name} · ${new Date(r.extractedAt).toLocaleString('ko-KR')}`));
    const exportButton=el('button','JSON 저장','secondary'),remove=el('button','이 캐시 삭제','secondary');
    exportButton.onclick=()=>download(envelope,`d4-${r.schemaVersion===2?'catalog':'dance-of-knives'}-${r.build.version}-koKR.json`);
    remove.disabled=busy;remove.onclick=async()=>{if(!confirm(`${r.build.version}의 ${r.schemaVersion===2?'전체 사전':'칼날의 춤'} 캐시를 삭제할까요?`))return;try{await deleteRecord(r.cacheKey);await refresh();}catch(e){status(e.message,'error');}};
    row.append(exportButton,remove);const provenance=el('details');provenance.append(el('summary','추출 정보 · 해시'),el('pre',JSON.stringify({extractionId:r.extractionId,stats:r.stats,source:r.source,digest:envelope.digest,counts:r.counts,warnings:r.warnings},null,2)));row.append(provenance);$('builds').append(row);
  }
  for(const r of matches.slice(page*30,page*30+30)){
    const card=el('article',undefined,'record'),header=el('div',undefined,'row');header.append(el('h3',r.name),el('span',r.category??'Power','badge'));card.append(header);
    card.append(el('p',`${r.englishName ?? ''} · ${r.kind==='mercenary'?'이름표 ID ':''}${r.id} · ${r.internalName}`,'hint'));
    const detail=el('details');detail.append(el('summary',r.kind==='mercenary'?'저장된 이름과 출처':'한국어 설명 및 원문'));
    detail.addEventListener('toggle',()=>{if(!detail.open||detail.childElementCount>1)return;
      if(r.kind==='mercenary'){
        detail.append(el('p',`${r.englishName} → ${r.name}`),el('pre',JSON.stringify({stringList:r.internalName,stringListId:r.id,label:r.nameKey,english:r.englishName,korean:r.name},null,2)));return;
      }
      const body=el('div');body.append(el('p','게임 템플릿입니다. 이 화면에서는 웹사이트 수치를 읽지 않습니다.','hint'));
      if(r.descriptionRaw)body.append(tooltip.renderDescription(document,r.descriptionRaw).element);
      else body.append(el('p','독립된 설명 문자열이 없습니다. 웹사이트 툴팁의 상세 효과는 양언어 문자열과 대조합니다.'));
      body.append(el('pre',JSON.stringify({strings:r.strings,englishStrings:r.englishStrings,stringList:r.stringList},null,2)));detail.append(body);
    });card.append(detail);$('results').append(card);
  }
  $('page').textContent=`${page+1} / ${Math.max(1,Math.ceil(matches.length/30))}`;$('prev').disabled=page===0;$('next').disabled=(page+1)*30>=matches.length;
}
async function refresh(start=false){try{records=await loadRecords();render();status(records.length?`${start?'페이지 시작 시':'요청에 따라'} 캐시 ${records.length}건 조회 완료 · SHA-256 일치 · 게임 폴더 접근 없음`:'첫 추출을 위해 게임 폴더를 선택하세요.',records.length?'success':'');}catch(e){status(e.message,'error');}}
$('choose').onclick=()=>{$('folder').value='';$('folder').click();};$('reload').onclick=()=>refresh();
for(const id of ['query','group'])$(id).addEventListener(id==='query'?'input':'change',()=>{page=0;render();});
$('prev').onclick=()=>{page--;render();};$('next').onclick=()=>{page++;render();};
$('export').onclick=()=>download({format:'d4-lexicon-backup',version:1,envelopes:records},'d4-local-lexicon-backup.json');
$('import').onclick=()=>{$('import-file').value='';$('import-file').click();};
$('import-file').onchange=async()=>{const file=$('import-file').files[0];if(!file)return;controls(true);try{
  if(file.size>128*1024*1024)throw new Error('백업은 128 MiB 이하만 지원합니다.');
  const json=JSON.parse(await file.text());const envelopes=json.format==='d4-lexicon-backup'&&json.version===1?json.envelopes:[json];
  // Validate every hash before starting the single atomic write transaction.
  await saveEnvelopes(envelopes);await refresh();status('백업의 해시 확인 및 캐시 복원 완료','success');
}catch(e){status(`가져오기 실패: ${e.message}`,'error');}finally{controls(false);render();}};
function cleanup(){worker?.terminate();worker=undefined;$('folder').value='';controls(false);render();}
$('cancel').onclick=()=>{if(worker){cleanup();status('추출을 취소했습니다. 기존 캐시는 유지됩니다.');}};
$('folder').onchange=()=>{
  const files=[...$('folder').files];if(!files.length)return;controls(true,true);status(`${files.length.toLocaleString()}개 파일 목록 확인 · 필요한 텍스트 구간만 읽습니다…`);
  worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
  worker.onmessage=async({data})=>{
    if(data.type==='progress')status(data.message);
    if(data.type==='error'){status(data.message,'error');cleanup();}
    if(data.type==='result'){
      // The result is complete; cancelling now must not race an IndexedDB commit.
      $('cancel').hidden=true;worker.terminate();worker=undefined;
      try{status('추출 결과를 저장하고 해시를 확인합니다…');await saveRecord(data.record);await refresh();status(`추출·저장·재조회 완료 · ${data.record.schemaVersion===2?data.record.entries.length.toLocaleString()+'개 용어':data.record.name} · Chrome 재시작 후에도 조회할 수 있습니다.`,'success');}
      catch(e){status(`캐시 저장 실패: ${e.message}`,'error');}finally{cleanup();}
    }
  };
  worker.onerror=e=>{status(`추출 작업 오류: ${e.message}`,'error');cleanup();};
  worker.postMessage({mode:$('mode').value,files:files.map(file=>({file,path:file.webkitRelativePath.split('/').slice(1).join('/')}))});
};
const style=el('style',tooltip.styles);document.head.append(style);
await refresh(true);
