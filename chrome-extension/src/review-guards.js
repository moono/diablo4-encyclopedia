// Conservative review checks. Matching numbers is not a semantic equivalence proof.
(() => {
  const unit = value => ({'%':'%','초':'s','seconds':'s','second':'s','sec':'s','s':'s','분':'min','minutes':'min','minute':'min','미터':'m','meters':'m','meter':'m','m':'m','회':'times','times':'times','배':'x','x':'x'}[value.toLowerCase()] ?? value.toLowerCase());
  function numbers(text) {
    return [...text.normalize('NFKC').matchAll(/[+\-−]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s*(?:%|seconds?\b|sec\b|minutes?\b|meters?\b|times\b|초|분|미터|회|배))?/g)].map(m=>{
      const n=m[0].match(/^([+\-−]?[\d,.]+)\s*(.*)$/);
      return {raw:m[0],value:n[1].replaceAll(',','').replace('−','-'),unit:unit(n[2])};
    });
  }
  function check(source,target,lockedTerms=[]) {
    const a=numbers(source),b=numbers(target), signature=list=>list.map(n=>n.value).sort().join('|');
    const issues=[];
    if(signature(a)!==signature(b))issues.push({kind:'numbers',message:'숫자·부호·개수가 원문과 다릅니다.'});
    const units=list=>list.filter(n=>n.unit).map(n=>`${n.value}:${n.unit}`).sort().join('|');
    if(units(a)!==units(b))issues.push({kind:'units',message:'퍼센트·시간·거리 등의 단위가 원문과 다릅니다. 문장 어순 차이도 직접 확인하세요.'});
    for(const term of lockedTerms)if(!target.includes(term))issues.push({kind:'term',message:`검증된 용어 누락: ${term}`});
    const conditions=/\b(?:if|while|when|unless|until|before|after|not|instead|rather than|up to|at least|at most|only)\b/i.test(source);
    return {passed:issues.length===0,issues,sourceNumbers:a,targetNumbers:b,requiresMeaningReview:conditions,
      meaningNote:conditions?'조건·부정·상한·시간 관계는 문장을 직접 대조해야 합니다.':'수치 일치만으로 문장 의미의 일치가 보장되지는 않습니다.'};
  }
  globalThis.D4LexiconReviewGuards=Object.freeze({numbers,check});
})();
