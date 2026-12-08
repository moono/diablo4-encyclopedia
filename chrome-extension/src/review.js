import {getReview,listReviews,putReview,removeReview} from './review-store.js';import './terms.js';
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
let review;const edits=new Map();
function status(text,kind=''){$('status').textContent=text;$('status').className=kind;}
function render(){
  $('rows').replaceChildren();$('title').textContent=review.title||'문단 비교';$('toolbar').hidden=false;
  const issues=review.rows.filter(r=>r.stale||!r.audit?.passed).length;
  $('meta').textContent=`${review.rows.length}개 문단 · 수치·단위 차이 또는 대상 변경 ${issues}개 · ${new Date(review.comparedAt).toLocaleString('ko-KR')}`;
  for(const row of review.rows){
    if($('filter').value==='issues'&&!row.stale&&row.audit?.passed)continue;
    if($('filter').value==='conditions'&&!row.audit?.requiresMeaningReview)continue;
    const card=el('section',undefined,'panel');card.append(el('h2',`문단 ${row.id}`));
    const comparison=el('div',undefined,'comparison');for(const [label,text]of [['영문 원문',row.source],['현재 번역',row.current??'페이지에서 대상 문단을 찾지 못했습니다.']]){const col=el('div');col.append(el('h3',label),el('p',text));comparison.append(col);}card.append(comparison);
    if(row.stale){card.append(el('p','페이지 구조가 바뀌어 수정할 수 없습니다. 다시 기록하고 비교하세요.','review-issues'));$('rows').append(card);continue;}
    card.append(el('p',row.audit.passed?'수치·단위 검사 통과':row.audit.issues.map(i=>i.message).join(' '),row.audit.passed?'review-pass':'review-issues'),el('p',row.audit.meaningNote,'hint'));
    if(row.lockedTerms.length)card.append(el('p',`유지되는 게임 용어: ${row.lockedTerms.join(' · ')}`,'locked'));
    const detail=el('details');detail.append(el('summary','문장 직접 수정'));
    const values=edits.get(row.id)??row.segments.map(s=>s.text);
    for(const [i,segment]of row.segments.entries()){
      const label=el('label',`수정할 문장 ${i+1}`),input=el('textarea');input.value=values[i];input.setAttribute('aria-label',`문단 ${row.id} 수정할 문장 ${i+1}`);
      input.oninput=()=>{const updated=edits.get(row.id)??row.segments.map(s=>s.text);updated[i]=input.value;edits.set(row.id,updated);};label.append(input);detail.append(label);
    }
    card.append(detail);$('rows').append(card);
  }
}
async function history(){
  $('toolbar').hidden=true;$('rows').replaceChildren();$('title').textContent='저장된 문단 검토';$('meta').textContent='';
  const all=await listReviews();status(all.length?`${all.length}개 검토 기록`:'저장된 검토가 없습니다. Maxroll에서 영문 원문 기록 → 번역 → 문단 비교를 실행하세요.');
  for(const r of all){const card=el('section',undefined,'panel'),link=el('a',r.title||r.url,'history-entry');link.href=`review.html?id=${encodeURIComponent(r.id)}`;
    const remove=el('button','이 검토 삭제','secondary');remove.onclick=async()=>{if(!confirm('이 문단 검토 기록을 삭제할까요?'))return;await removeReview(r.id);await history();};card.append(link,el('p',new Date(r.comparedAt).toLocaleString('ko-KR')),remove);$('rows').append(card);}
}
async function execute(func,args=[]){
  const tab=await chrome.tabs.get(review.tabId);
  if(!globalThis.D4LexiconTerms.isSupportedPage(tab.url)||tab.url!==review.url)throw new Error('원본 탭이 닫혔거나 페이지가 변경되었습니다. 해당 페이지에서 다시 비교하세요.');
  const [r]=await chrome.scripting.executeScript({target:{tabId:review.tabId},func,args});if(!r?.result)throw new Error('원본 페이지의 비교 기록을 찾지 못했습니다. 다시 비교하세요.');return r.result;
}
$('apply').onclick=async()=>{try{
  const changes=[...edits].map(([id,values])=>({id,values})).filter(e=>e.values.some((v,i)=>v!==review.rows.find(r=>r.id===e.id).segments[i].text));
  if(!changes.length){status('수정한 문장이 없습니다.');return;}
  const result=await execute(request=>globalThis.D4GuideReview?.apply(request),[{session:review.session,comparison:review.comparison,edits:changes}]);
  const updated=await execute(()=>globalThis.D4GuideReview?.compare());review={...review,...updated};await putReview(review);edits.clear();render();status(`${result.applied}개 문단에 직접 수정한 문장을 적용했습니다.`,'success');
}catch(e){status(e.message,'error');}};
$('restore').onclick=async()=>{try{await execute(request=>{
  if(globalThis.D4GuideReview?.status().session!==request.session)throw new Error('다른 원문 기록입니다.');return globalThis.D4GuideReview.restore();
},[{session:review.session}]);const updated=await execute(()=>globalThis.D4GuideReview?.compare());review={...review,...updated};await putReview(review);edits.clear();render();status('직접 수정한 문장을 적용 전 상태로 되돌렸습니다.','success');}catch(e){status(e.message,'error');}};
$('download').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(review,null,2)],{type:'application/json'})),a=el('a');a.href=url;a.download='d4-paragraph-review.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('filter').onchange=render;$('history').onclick=()=>history().catch(e=>status(e.message,'error'));
try{const id=new URL(location.href).searchParams.get('id');review=id?await getReview(id):null;if(review){render();status('원문과 번역을 불러왔습니다. 수치·조건과 문장 의미를 확인하세요.');}else await history();}catch(e){status(e.message,'error');}
