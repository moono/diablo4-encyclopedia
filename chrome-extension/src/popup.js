import {loadRecords} from './cache.js';import {putReview} from './review-store.js';import {eligibleFrames} from './frame-routing.js';import './terms.js';
const terms=globalThis.D4LexiconTerms,$=id=>document.getElementById(id);
const files=['src/terms.js','src/tooltip.js','src/template-match.js','src/website-values.js','src/build-titles.js','src/native-localizer.js','src/content.js'];
let target,payload,busy=false,allowed=false;
function status(text,kind=''){$('status').textContent=text;$('status').className=kind;}
function buttons(){for(const id of ['apply','restore','report','capture','compare'])$(id).disabled=busy||!allowed||(id==='apply'&&!payload?.terms.length);}
function describe(results,limited=false){
  const active=results.map(r=>r.result).filter(r=>r?.enabled);if(!active.length)return '현재 페이지에 적용된 한국어 용어가 없습니다.';
  const sum=k=>active.reduce((n,r)=>n+(r[k]??0),0);
  return `한국어 용어 ${sum('matched')}곳 · 이름 치환 ${sum('renamed')}곳\n미연결 후보 ${sum('unmatched')}곳 · 적용 문서 ${active.length}개`
    +(sum('localizedTooltipParts')?`\n열린 툴팁의 추가 번역 ${sum('localizedTooltipParts')}곳`:'')
    +(sum('localizedEquipmentNames')?`\n장비 화면의 이름 ${sum('localizedEquipmentNames')}곳`:'')
    +(sum('localizedRotationNames')?`\nRotation 기술 이름 ${sum('localizedRotationNames')}곳`:'')
    +(sum('localizedMercenaryNames')?`\n용병 이름 ${sum('localizedMercenaryNames')}곳`:'')
    +(sum('localizedBuildTitles')?`\n빌드 목록 제목 ${sum('localizedBuildTitles')}곳`:'')
    +(active.some(r=>r.mercenaryDictionaryMissing)?'\n용병 이름을 표시하려면 게임 폴더 · 캐시 관리에서 전체 텍스트 사전을 한 번 다시 추출해 주세요.':'')
    +(sum('localizedInlineNames')?`\n본문 아이템·위상 이름 ${sum('localizedInlineNames')}곳`:'')
    +(limited?'\n접근이 허용되지 않은 프레임은 제외했습니다.':'');
}
async function valid(){const tab=await chrome.tabs.get(target.id);if(!terms.isSupportedPage(tab.url)||tab.url!==target.url)throw new Error('페이지가 바뀌었습니다. 해당 페이지에서 확장 아이콘을 다시 눌러 주세요.');}
async function run(task){busy=true;buttons();try{await valid();await task();}catch(e){status(e.message,'error');}finally{busy=false;buttons();}}
function saveJson(data,name){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('manage').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('index.html')});
$('history').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('review.html')});
$('apply').onclick=()=>run(async()=>{
  status('캐시를 확인하고 게임 ID와 양언어 문자열을 대조합니다…');payload=terms.makePayload(await loadRecords());
  if(!payload.terms.length)throw new Error('사용할 캐시가 없습니다. 게임 폴더에서 먼저 추출하세요.');
  const frames=await eligibleFrames(chrome,target.id),scope={tabId:target.id,frameIds:frames.frameIds};
  await chrome.scripting.executeScript({target:scope,files});
  const results=await chrome.scripting.executeScript({target:scope,func:data=>globalThis.D4LexiconPage.apply(data),args:[payload]});
  status(describe(results,frames.limited),'success');
});
$('restore').onclick=()=>run(async()=>{
  const {frameIds}=await eligibleFrames(chrome,target.id);
  await chrome.scripting.executeScript({target:{tabId:target.id,frameIds},func:()=>globalThis.D4LexiconPage?.restore()});
  status('이 페이지의 용어와 툴팁을 적용 전 상태로 되돌렸습니다.','success');
});
$('report').onclick=()=>run(async()=>{
  const frames=await eligibleFrames(chrome,target.id);
  const results=await chrome.scripting.executeScript({target:{tabId:target.id,frameIds:frames.frameIds},func:()=>globalThis.D4LexiconPage?.report()??null});
  saveJson({version:chrome.runtime.getManifest().version,exportedAt:new Date().toISOString(),limitedFrames:frames.limited,frames:results},'d4-page-review.json');status('ID 연결 및 미연결 내역을 JSON으로 저장했습니다.','success');
});
async function ensureReview(){await chrome.scripting.executeScript({target:{tabId:target.id},files:['src/terms.js','src/review-guards.js','src/review-page.js']});}
$('capture').onclick=()=>run(async()=>{await ensureReview();const [r]=await chrome.scripting.executeScript({target:{tabId:target.id},func:()=>globalThis.D4GuideReview.capture()});status(`영문 원문 ${r.result.blocks}개 문단 기록 완료.\n이제 Chrome 한국어 번역 → 용어 적용 → 문단 비교를 실행하세요. 페이지를 새로고침하면 원문 기록을 다시 해야 합니다.`,'success');});
$('compare').onclick=()=>run(async()=>{
  await ensureReview();const [r]=await chrome.scripting.executeScript({target:{tabId:target.id},func:()=>globalThis.D4GuideReview.compare()});
  const review={...r.result,id:crypto.randomUUID(),tabId:target.id};await putReview(review);
  await chrome.tabs.create({url:chrome.runtime.getURL(`review.html?id=${encodeURIComponent(review.id)}`)});
  status('문단 비교와 수치 검토 결과를 저장했습니다.','success');
});
try{
  [target]=await chrome.tabs.query({active:true,currentWindow:true});allowed=!!target&&terms.isSupportedPage(target.url);payload=terms.makePayload(await loadRecords());
  $('cache').textContent=payload.terms.length?`빌드 ${payload.build.version} · 용어 ${payload.terms.length.toLocaleString()}개 · 무결성 확인`:'먼저 게임 폴더에서 전체 텍스트 사전을 추출하세요.';
  if(!allowed)status('Maxroll 디아블로 IV 페이지에서 확장 아이콘을 눌러 주세요.');
  else if(!payload.terms.length)status('게임 폴더 · 캐시 관리에서 데이터를 먼저 추출하세요.');
  else{const frames=await eligibleFrames(chrome,target.id);const results=await chrome.scripting.executeScript({target:{tabId:target.id,frameIds:frames.frameIds},func:()=>globalThis.D4LexiconPage?.status()??null});status(results.some(r=>r.result?.enabled)?describe(results,frames.limited):'현재 페이지에 적용할 준비가 됐습니다.');}
}catch(e){status(e.message,'error');}finally{buttons();}
