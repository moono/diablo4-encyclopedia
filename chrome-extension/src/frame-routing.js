// activeTab grants access only where Chrome permits it. No extra host permissions.
export async function eligibleFrames(chromeApi,tabId){
  const probe=()=>{
    const u=new URL(location.href);
    return u.protocol==='https:'&&['maxroll.gg','www.maxroll.gg'].includes(u.hostname)&&!u.port&&u.pathname.startsWith('/d4/');
  };
  try {
    const results=await chromeApi.scripting.executeScript({target:{tabId,allFrames:true},func:probe});
    const frameIds=results.filter(r=>r.result===true).map(r=>r.frameId);
    if(!frameIds.includes(0))throw new Error('주 페이지 접근 실패');
    return {frameIds,limited:false};
  } catch {
    const results=await chromeApi.scripting.executeScript({target:{tabId,frameIds:[0]},func:probe});
    if(!results.some(r=>r.frameId===0&&r.result===true))throw new Error('이 페이지에 적용할 수 없습니다.');
    return {frameIds:[0],limited:true};
  }
}
