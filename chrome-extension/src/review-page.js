// Explicitly invoked paragraph capture. No network and no changes to element markup.
(() => {
  if(globalThis.D4GuideReview?.version==='0.3.0')return;
  const guards=globalThis.D4LexiconReviewGuards, states=new Map();
  let session='',capturedAt='',url='',comparison=0;
  const text=n=>n.textContent.replace(/[\u200b-\u200d\ufeff]/g,'').replace(/\s+/g,' ').trim();
  function blocks(){
    const root=document.querySelector('article')??document.querySelector('main')??document.body;
    return [...root.querySelectorAll('p,li,h1,h2,h3,h4,td,th,figcaption')].filter(n=>!n.closest('nav,header,footer,script,style,[hidden],[data-d4-lexicon-ui],.d4t-GameTooltip')
      && !n.querySelector('p,li,td,th')&&text(n).length>15).slice(0,800);
  }
  function editableNodes(element){
    const walker=document.createTreeWalker(element,4),nodes=[];let node;
    while((node=walker.nextNode()))if(node.data.trim()&&!node.parentElement.closest('[data-d4-id],script,style,svg,button,input,textarea,[hidden],[aria-hidden="true"]'))nodes.push(node);
    return nodes;
  }
  function allowed(){if(!globalThis.D4LexiconTerms.isSupportedPage(location.href))throw new Error('Maxroll 디아블로 IV 페이지에서만 사용할 수 있습니다.');}
  function capture(){
    allowed();states.clear();session=crypto.randomUUID();capturedAt=new Date().toISOString();url=location.href;comparison=0;
    blocks().forEach((element,index)=>states.set(String(index+1),{element,source:text(element),changes:[],siteText:null}));
    return {session,capturedAt,url,blocks:states.size};
  }
  function compare(){
    allowed();if(!session||url!==location.href)throw new Error('영문 원본을 먼저 기록하세요. 페이지를 새로고침한 경우 다시 기록해야 합니다.');
    comparison++;const rows=[];
    for(const [id,s]of states){
      if(!s.element.isConnected){rows.push({id,source:s.source,stale:true});continue;}
      const current=text(s.element),nodes=editableNodes(s.element),lockedTerms=[...s.element.querySelectorAll('[data-d4-id]')].map(text);
      s.nodes=nodes;s.expected=nodes.map(n=>n.data);s.current=current;s.comparison=comparison;
      rows.push({id,source:s.source,current,lockedTerms,segments:nodes.map((n,index)=>({index,text:n.data})),audit:guards.check(s.source,current,lockedTerms)});
    }
    return {schema:1,session,comparison,capturedAt,comparedAt:new Date().toISOString(),url,title:document.title,rows,
      ai:{available:false,reason:'ChatGPT 구독 인증 구성은 아직 연결되지 않았습니다.'}};
  }
  function apply(request){
    allowed();if(request.session!==session||request.comparison!==comparison||url!==location.href)throw new Error('검토 이후 페이지가 바뀌었습니다. 다시 비교해 주세요.');
    if(!Array.isArray(request.edits)||request.edits.length>800||new Set(request.edits.map(e=>e.id)).size!==request.edits.length)throw new Error('교정 요청 형식이 올바르지 않습니다.');
    const prepared=[];
    for(const edit of request.edits??[]){
      const s=states.get(edit.id);
      if(!s?.element.isConnected||s.comparison!==comparison||text(s.element)!==s.current)throw new Error(`문단 ${edit.id}이 변경되었습니다. 다시 비교하세요.`);
      if(!Array.isArray(edit.values)||edit.values.length!==s.nodes.length)throw new Error('교정 조각 수가 일치하지 않습니다.');
      for(let i=0;i<s.nodes.length;i++)if(!s.element.contains(s.nodes[i])||s.nodes[i].data!==s.expected[i]||typeof edit.values[i]!=='string'||edit.values[i].length>10000)throw new Error('교정 대상이 변경되었습니다.');
      // Clone only for validating the resulting plain text; never insert this clone.
      const clone=s.element.cloneNode(true),cloneNodes=editableNodes(clone);if(cloneNodes.length!==s.nodes.length)throw new Error('문단 구조가 변경되었습니다.');
      edit.values.forEach((v,i)=>{cloneNodes[i].data=v;});
      const lockedTerms=[...s.element.querySelectorAll('[data-d4-id]')].map(text),audit=guards.check(s.source,text(clone),lockedTerms);
      if(!audit.passed)throw new Error(`문단 ${edit.id}: ${audit.issues.map(i=>i.message).join(' ')}`);
      prepared.push({s,values:edit.values});
    }
    for(const {s,values}of prepared)values.forEach((v,i)=>{if(v===s.nodes[i].data)return;s.changes.push([s.nodes[i],s.nodes[i].data,v]);s.nodes[i].data=v;});
    return {applied:prepared.length};
  }
  function restore(){
    allowed();let restored=0;
    for(const s of states.values())for(const [node,before,after]of s.changes.splice(0).reverse())if(node.isConnected&&node.data===after){node.data=before;restored++;}
    return {restored};
  }
  globalThis.D4GuideReview=Object.freeze({version:'0.3.0',capture,compare,apply,restore,status:()=>({session,capturedAt,blocks:states.size,url})});
})();
