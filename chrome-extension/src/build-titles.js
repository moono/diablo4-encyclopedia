// Localize build-list titles using cached names, plus a small set of guide labels.
// These are phrase matches, not game IDs supplied by a build-list row.
(() => {
  const guideLabels=[['Endgame Build Guide','엔드게임 빌드 가이드'],['Leveling Build Guide','레벨링 빌드 가이드'],
    ['Leveling Guide','레벨링 가이드'],['Build Guide','빌드 가이드']];
  const words=text=>[...text.matchAll(/[\p{L}\p{N}]+(?:['’ʼ][\p{L}\p{N}]+)*/gu)];
  function createMatcher(terms,pairs) {
    const key=globalThis.D4LexiconTerms.nameKey,names=new Map(),classes=new Map(),memo=new Map();
    let maxWords=1;
    const add=(map,source,target,evidence)=>{
      if(!source||!target)return;const k=key(source);if(!map.has(k))map.set(k,[]);map.get(k).push({source,target,evidence});
    };
    for(const term of terms) {
      if(![29,73].includes(term.group)||!term.englishName||!term.name)continue;
      const length=words(term.englishName).length;if(!length||length>16)continue;
      maxWords=Math.max(maxWords,length);
      add(names,term.englishName,term.name,{group:term.group,id:term.id,tableId:term.stringList?.id});
    }
    for(const pair of pairs)if(pair.group===42&&/^PlayerClass[A-Za-z]+(?:Female|Male)$/.test(pair.label??''))
      add(classes,pair.source,pair.target,{group:42,tableId:pair.tableId,label:pair.label});
    const unique=rows=>rows?.length&&new Set(rows.map(r=>r.target)).size===1?{text:rows[0].target,records:rows.map(r=>r.evidence)}:null;
    function match(source) {
      if(typeof source!=='string'||source.length>400)return null;
      const suffix=guideLabels.find(([english])=>key(source).endsWith(` ${key(english)}`));if(!suffix)return null;
      // Titles from the observed table use ASCII guide labels and normal spacing.
      const ending=source.match(new RegExp(`\\s+${suffix[0].replaceAll(' ','\\s+')}\\s*$`,'i'));if(!ending)return null;
      const prefix=source.slice(0,ending.index).trim();
      const classEntry=[...classes.entries()].sort((a,b)=>b[0].length-a[0].length).find(([english])=>key(prefix)===english||key(prefix).endsWith(` ${english}`));
      const translatedClass=unique(classEntry?.[1]);if(!translatedClass)return null;
      const classWords=words(classEntry[1][0].source).length,tokens=words(prefix);if(tokens.length<classWords)return null;
      const classStart=tokens[tokens.length-classWords].index,stem=prefix.slice(0,classStart).trimEnd();
      const pieces=[],replacements=[],parts=words(stem);let cursor=0;
      for(let i=0;i<parts.length;i++) {
        for(let j=Math.min(parts.length,i+maxWords)-1;j>=i;j--) {
          const start=parts[i].index,end=parts[j].index+parts[j][0].length,phrase=stem.slice(start,end),rows=names.get(key(phrase));
          if(!rows)continue;
          const result=unique(rows);
          if(result){pieces.push(stem.slice(cursor,start),result.text);cursor=end;replacements.push({kind:'game-name',source:phrase,target:result.text,records:result.records});}
          // A conflicting longer name must not fall back to its shorter sub-words.
          i=j;break;
        }
      }
      pieces.push(stem.slice(cursor));
      replacements.push({kind:'class',source:prefix.slice(classStart),target:translatedClass.text,records:translatedClass.records},
        {kind:'guide-label',source:suffix[0],target:suffix[1],method:'extension-ui-label'});
      return {text:[pieces.join(''),translatedClass.text,suffix[1]].filter(Boolean).join(' '),count:0,values:{},
        provenance:{method:'build-title-client-phrases',pageIdentity:'name-only',replacements}};
    }
    return source=>{
      if(memo.has(source))return memo.get(source);const result=match(source);
      if(memo.size>500)memo.clear();memo.set(source,result);return result;
    };
  }
  globalThis.D4LexiconBuildTitles=Object.freeze({createMatcher});
})();
