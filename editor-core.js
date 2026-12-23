/* Geometry and export contract from the game: packages/game-core/src/common/
 * mixins.ts, region.ts, entities.ts. Coordinates are screen pixels; tiles are 32×24. */
(function(root) {
  'use strict';
  const tr=root.tr||((text,...values)=>Array.isArray(text)?String.raw({raw:text},...values):text); // Без i18n.js текст остаётся русским.
  const steps = [[], [1], [3,1], [3,2,1], [4,2,1,1], [5,3,2,1,1], [9,5,3,2,1,1], [14,9,5,3,2,1,1]];
  const shapeTypes = ['colliderRect','colliderRound','taperColliderSE','taperColliderSW','taperColliderNW','taperColliderNE','skewColliderNW','skewColliderNE','triangleColliderNW','triangleColliderNE'];
  const collisionTypes = new Set(shapeTypes);
  const functionTypes = {mixColliderRect:'colliderRect',mixColliderRounded:'colliderRound',mixWalkablePlatform:'walkable',mixInteract:'interact',mixItemTrigger:'trigger',mixTrigger:'zone',mixCover:'cover',mixBounds:'bounds'};
  shapeTypes.slice(2).forEach(t => functionTypes[t] = t);
  function collider(x,y,w,h,tall=true,exact=false) { return {x,y,w,h,tall,exact}; }
  function rounded(x,y,w,h,count=2,tall=true) {
    const list=[], s=steps[count] || steps[2];
    for(let i=0;i<s.length;i++) list.push(collider(x+s[i],y+i,w-s[i]*2,1,tall));
    list.push(collider(x,y+s.length,w,h-s.length*2,tall));
    for(let i=0;i<s.length;i++) { const v=s[s.length-i-1]; list.push(collider(x+v,y+h-s.length+i,w-v*2,1,tall)); }
    return list;
  }
  function segments(b) {
    const {x,y,w,h}=b, tall=b.tall!==false;
    if(b.type==='colliderRound') return rounded(x,y,w,h,b.stepsCount??2,tall);
    if(b.type==='colliderRect') return [collider(x,y,w,h,tall,!!b.exact)];
    if(!collisionTypes.has(b.type)) return [];
    const out=[], south=/^taperColliderS/.test(b.type);
    for(let iy=0, ix=south?w-2:2;iy<h;iy++,ix+=(south?-1:1)*(iy%3?1:2)) {
      let left=x, width=w;
      switch(b.type) {
        case 'taperColliderSE': case 'taperColliderNE': left+=ix; width-=ix; break;
        case 'taperColliderSW': case 'taperColliderNW': width-=ix; break;
        case 'skewColliderNW': left-=ix; break;
        case 'skewColliderNE': left+=ix; break;
        case 'triangleColliderNW': left-=ix; width+=ix; break;
        case 'triangleColliderNE': width+=ix; break;
      }
      out.push(collider(left,y+iy,width,1,tall));
    }
    return out;
  }
  const pony = rounded(-12,-4,25,7,2);
  // worldMap.ts: a character on the platform stands above the water. The engine keeps the last platform.
  function onPlatform(boxes,x,y) {
    return contains(boxes.filter(b=>b.type==='walkable').slice(-1),x,y);
  }
  // touch.ts and movementUtils.ts: a 15 px dead zone, 16 directions, a walk up to half of the 100 px, then a trot.
  const stickDirs=[[0,-1],[.5,-1],[1,-1],[1,-.5],[1,0],[1,.5],[1,1],[.5,1],[0,1],[-.5,1],[-1,1],[-1,.5],[-1,0],[-1,-.5],[-1,-1],[-.5,-1]];
  function stickVector(dx,dy) {
    const distance=Math.hypot(dx,dy);
    if(distance<=15) return {x:0,y:0};
    const [x,y]=stickDirs[(Math.round(Math.atan2(dx,-dy)*8/Math.PI)+16)%16],k=((distance-15)/85<.5?.5:1)/Math.hypot(x,y);
    return {x:x*k,y:y*k};
  }
  function maskRects(boxes,flying=false) {
    return boxes.flatMap(b=>segments(b)).filter(c=>!flying||c.tall).flatMap(c=> {
      const x=c.x|0,y=c.y|0,w=((x+c.w)|0)-x,h=((y+c.h)|0)-y;
      if(c.exact) return [{...c,x,y,w,h}];
      // Exact expansion used by region.ts (including exclusive far edges).
      return pony.map(p=>collider(x+p.x,y+p.y,w+p.w,h+p.h,c.tall,true));
    }).filter(r=>r.w>0 && r.h>0);
  }
  function contains(rects,x,y) { x=Math.floor(x); y=Math.floor(y); return rects.some(r=>x>=r.x&&y>=r.y&&x<r.x+r.w&&y<r.y+r.h); }
  function bounds(rects) {
    if(!rects.length) return {x:-32,y:-24,w:64,h:48};
    const x=Math.min(...rects.map(r=>r.x)), y=Math.min(...rects.map(r=>r.y));
    return {x,y,w:Math.max(...rects.map(r=>r.x+r.w))-x,h:Math.max(...rects.map(r=>r.y+r.h))-y};
  }
  function functionBox(f) {
    const type=functionTypes[f.name]; if(!type) return null;
    const v=f.values||{}, read=(k,d=0)=>v[k]===undefined?d:Number(v[k]);
    const keys=type==='zone'?['tileX','tileY','tileW','tileH']:['x','y','w','h'];
    if(keys.some(k=>!Number.isFinite(read(k)))) return null;
    return {id:'fnbox_'+f.id,type,x:read(keys[0]),y:read(keys[1]),w:read(keys[2],40),h:read(keys[3],8),tall:!['false',false].includes(v.tall),exact:['true',true].includes(v.exact),stepsCount:read('stepsCount',2),interactRange:read('interactRange',3),itemType:v.type||'',sourceFunctionId:f.id};
  }
  function normalize(data) {
    if(!data||typeof data!=='object'||!Array.isArray(data.boxes)) throw Error(tr('Это не JSON проекта редактора.'));
    if(data.boxes.length>500 || (data.gameFunctions||[]).length>200) throw Error(tr('Слишком много областей или функций.'));
    const allowed=new Set([...shapeTypes,'walkable','interact','trigger','zone','cover','bounds']);
    const result=JSON.parse(JSON.stringify(data));
    result.boxes=result.boxes.map((b,i)=> {
      if(!allowed.has(b.type)) throw Error(tr('Неизвестная форма: ')+b.type);
      for(const k of ['x','y','w','h']) if(!Number.isFinite(Number(b[k]))||Math.abs(Number(b[k]))>8192) throw Error(tr('Некорректный размер области.'));
      if(b.w<1||b.h<1||b.w>2048||b.h>2048) throw Error(tr('Размер области должен быть от 1 до 2048 px.'));
      const out={...b,id:'region_'+i,x:Number(b.x),y:Number(b.y),w:Number(b.w),h:Number(b.h)};
      out.stepsCount=Math.max(0,Math.min(7,Math.round(Number(b.stepsCount??2)||0)));
      delete out.sourceFunctionId; return out;
    });
    const linked=new Set(data.boxes.map(b=>b.sourceFunctionId).filter(Boolean));
    result.gameFunctions=[];
    for(const [i,f] of (data.gameFunctions||[]).entries()) {
      if(!f || typeof f.name!=='string' || !/^mix[A-Za-z]+$|^(taper|skew|triangle)Collider[A-Z]+$/.test(f.name)) throw Error(tr('Некорректная функция.'));
      if(f.name==='mixColliders') continue; // Legacy UI emitted only an empty placeholder.
      if(linked.has(f.id)) continue;
      const b=functionBox(f);
      if(b) { result.boxes.push({...b,id:'imported_'+i}); delete result.boxes.at(-1).sourceFunctionId; }
      else result.gameFunctions.push({...f,id:'import_fn_'+i});
    }
    for(const k of ['ox','oy','palette']) if(!Number.isFinite(Number(result[k]??0))||Math.abs(Number(result[k]??0))>8192) throw Error(tr('Некорректный параметр ')+k);
    result.ox=Number(result.ox)||0; result.oy=Number(result.oy)||0; result.palette=Math.max(0,Math.floor(Number(result.palette)||0));
    result.regType=['doodad','collectable','flatCollectable','decal','decalOffset','registerMix'].includes(result.regType)?result.regType:'doodad';
    if(result.extraCode!==undefined && (!Array.isArray(result.extraCode)||result.extraCode.length>100||result.extraCode.some(code=>typeof code!=='string'||code.length>20000))) throw Error(tr('Некорректные дополнительные mixins.'));
    return result;
  }
  function colliderCode(b) {
    const a=[b.x,b.y,b.w,b.h];
    if(b.type==='colliderRect') return `collider(${[...a,b.tall!==false,!!b.exact].join(', ')})`;
    if(b.type==='colliderRound') return segments(b).map(c=>`collider(${[c.x,c.y,c.w,c.h,c.tall,c.exact].join(', ')})`).join(',\n\t\t');
    return `...${b.type}(${[...a,b.tall!==false].join(', ')})`;
  }
  function regionCode(b) {
    const a=[b.x,b.y,b.w,b.h].join(', ');
    switch(b.type) {
      case 'walkable': return `mixWalkablePlatform(${a})`;
      case 'interact': return `mixInteract(${a}, ${Number(b.interactRange??3)})`;
      case 'trigger': return `mixItemTrigger(${a}${b.itemType?', '+b.itemType:''})`;
      case 'zone': return `mixTrigger(${a}, ${b.tall!==false})`;
      case 'cover': return `mixCover(${a})`;
      case 'bounds': return `mixBounds(${a})`;
    }
    return null;
  }
  function generate(data,other=[]) {
    const s=data.sprite||{name:'my_sprite'}, slot=Math.max(0,Math.floor(data.palette||0));
    const vn=/^[A-Za-z_$][\w$]*$/.test(data.varName||'')?data.varName:'myEntity';
    const sn=JSON.stringify(String(data.strName||'my-entity'));
    const mix=[], shapes=data.boxes.filter(b=>collisionTypes.has(b.type));
    if(shapes.length) mix.push('mixColliders(\n\t\t'+shapes.map(colliderCode).join(',\n\t\t')+'\n\t)');
    mix.push(...data.boxes.filter(b=>!collisionTypes.has(b.type)).map(regionCode).filter(Boolean),...other);
    let reg=data.regType||'doodad', head=`n(${sn}), sprites.${s.name}`;
    if(s.animation?.length) {
      reg='registerMix';
      const draw=s.sheet===0?`mixDraw({ color: sprites.${s.name}.frames[0] }, ${data.ox}, ${data.oy}, 0)`:`mixAnimation(sprites.${s.name}, ${Number(data.fps)||8}, ${data.ox}, ${data.oy})`;
      mix.unshift(draw); head=`n(${sn})`;
    } else if(reg==='registerMix') { mix.unshift(`mixDraw(sprites.${s.name}, ${data.ox}, ${data.oy}, ${slot})`); head=`n(${sn})`; }
    else if(['collectable','flatCollectable','decal'].includes(reg)) head+=`, ${slot}`;
    else head+=`, ${data.ox}, ${data.oy}, ${slot}`;
    return `export const ${vn} = ${reg}(${head}${mix.length?',\n\t'+mix.join(',\n\t'):''}\n);`;
  }
  function validate(data) {
    const warnings=[];
    if(!data.sprite) warnings.push(tr('Выберите спрайт для экспорта.'));
    if(!/^[A-Za-z_$][\w$]*$/.test(data.varName||'')) warnings.push(tr('Имя переменной должно быть допустимым идентификатором TypeScript.'));
    for(const b of data.boxes) {
      if(collisionTypes.has(b.type)&&segments(b).some(c=>c.w<=0||c.h<=0)) warnings.push(tr`${b.type}: размеры создают пустые или отрицательные сегменты. Увеличьте область или уменьшите stepsCount.`);
    }
    for(const type of ['walkable','interact','trigger','zone','cover','bounds']) if(data.boxes.filter(b=>b.type===type).length>1) warnings.push(tr`${type}: движок использует последнюю область этого типа.`);
    return [...new Set(warnings)];
  }
  /* ---------- Автоколлизия ----------
   * Контур спрайта: extent = {x,y,w,h,rows}, rows[i] = [левый край, правый край)
   * или null. Все координаты считаются от точки (0, 0) объекта. */
  function spriteExtent(alpha,w,h,dx=0,dy=0) {
    let min=200;
    if(!alpha.some(a=>a>=min)) min=1;
    const lines=[];
    for(let y=0;y<h;y++) {
      let left=-1,right=-1;
      for(let x=0;x<w;x++) if(alpha[y*w+x]>=min) {if(left<0)left=x;right=x+1;}
      lines.push(left<0?null:[left+dx,right+dx]);
    }
    const first=lines.findIndex(Boolean); if(first<0) return null;
    let last=h-1; while(!lines[last]) last--;
    const rows=lines.slice(first,last+1),filled=rows.filter(Boolean);
    const x=Math.min(...filled.map(r=>r[0])),right=Math.max(...filled.map(r=>r[1]));
    return {x,y:first+dy,w:right-x,h:rows.length,rows};
  }
  function rectExtent({x,y,w,h}) {
    x=Math.round(x);y=Math.round(y);w=Math.max(1,Math.round(w));h=Math.max(1,Math.round(h));
    return {x,y,w,h,rows:Array.from({length:h},()=>[x,x+w])};
  }
  function spriteFamily(name) {return /^[a-z]+/i.exec(String(name||''))?.[0].toLowerCase()||String(name||'').toLowerCase();}
  function nameParts(name) {return (String(name||'').replace(/([a-z])([A-Z])/g,'$1_$2').toLowerCase().match(/[a-z]+/g)||[]);}
  // Сколько слов в именах не совпадает: tree_stump ближе к tree_stump_tall, чем к tree_3.
  function nameDistance(a,b) {const x=nameParts(a),y=nameParts(b);return x.filter(v=>!y.includes(v)).length+y.filter(v=>!x.includes(v)).length;}
  // samples: [{label,spriteName,extent,boxes}] → похожие с коллизией, ближайшие первыми.
  function findSimilar(target,samples,limit=5) {
    const family=spriteFamily(target.spriteName),near=samples.filter(s=>s.extent&&(s.spriteName===target.spriteName||spriteFamily(s.spriteName)===family));
    const score=s=>(s.typeName&&s.typeName===target.typeName?-2e6:0)+(s.spriteName===target.spriteName?-1e6:0)+Math.abs(s.extent.w-target.extent.w)+Math.abs(s.extent.h-target.extent.h)+12*nameDistance(s.spriteName,target.spriteName);
    const solid=near.filter(s=>s.boxes.some(b=>collisionTypes.has(b.type))).map(s=>[score(s),s]).sort((a,b)=>a[0]-b[0]).map(v=>v[1]);
    const seen=new Set(),list=[];
    for(const s of solid) {
      const q=s.extent,key=JSON.stringify([q.w,q.h,s.boxes.map(b=>[b.type,b.x-q.x,b.y-q.y,b.w,b.h,b.tall])]);
      if(!seen.has(key)) {seen.add(key);list.push(s);}
      if(list.length>=limit) break;
    }
    return {list,usuallyEmpty:near.length>=3&&solid.length*2<near.length};
  }
  function fitSteps(count,w,h) {while(count>0&&(steps[count].length*2>=h||steps[count][0]*2>=w)) count--;return count;}
  function moveBox(b,q,e) {
    let x=e.x+b.x-q.x,right=e.x+e.w+(b.x+b.w)-(q.x+q.w);
    // У спрайта другой ширины те же отступы съели бы область: переносим доли.
    if(right-x<b.w/q.w*e.w*.6) {x=e.x+(b.x-q.x)*e.w/q.w;right=x+b.w*e.w/q.w;}
    x=Math.round(x);
    const out={...b,x,y:Math.round(e.y+e.h+b.y-(q.y+q.h)),w:Math.max(1,Math.round(right-x)),h:Math.max(1,Math.round(b.h))};
    if(b.type==='colliderRound') out.stepsCount=fitSteps(b.stepsCount??2,out.w,out.h);
    for(const k of ['id','visible','locked','sourceFunctionId']) delete out[k];
    return out;
  }
  function contourBoxes(e,top,bottom,tall,limit=6) {
    const rows=[];
    for(let y=Math.max(top,e.y);y<Math.min(bottom,e.y+e.h);y++) {const r=e.rows[y-e.y];if(r)rows.push({y,left:r[0],right:r[1]});}
    let list=[];
    for(let tolerance=2;rows.length;tolerance*=2) {
      list=[];
      for(const r of rows) {
        const g=list.at(-1),left=g&&[...g.lefts,r.left],right=g&&[...g.rights,r.right];
        if(g&&g.y+g.h===r.y&&Math.max(...left)-Math.min(...left)<=tolerance&&Math.max(...right)-Math.min(...right)<=tolerance) {g.h++;g.lefts=left;g.rights=right;}
        else list.push({y:r.y,h:1,lefts:[r.left],rights:[r.right]});
      }
      if(list.length<=limit||tolerance>4096) break;
    }
    // Разрывы по вертикали допуском не убрать: оставляем самые крупные части.
    if(list.length>limit) list=list.sort((a,b)=>b.h-a.h).slice(0,limit).sort((a,b)=>a.y-b.y);
    return list.map(g=>{const x=Math.min(...g.lefts);return {type:'colliderRect',x,y:g.y,w:Math.max(...g.rights)-x,h:g.h,tall,exact:false};});
  }
  // Возвращает новые области без id: формы коллизии и то, что есть у образца.
  function autoCollision({extent:e,spriteName='',sample=null,contour=false,depth=null}) {
    e={...e,x:Math.round(e.x),y:Math.round(e.y),rows:e.rows.map(r=>r&&r.map(Math.round))};
    const solid=sample?sample.boxes.filter(b=>collisionTypes.has(b.type)):[],q=sample?.extent;
    let box,colliders,tall;
    if(solid.length) {
      const r=bounds(solid.flatMap(segments));
      box=moveBox(r,q,e); tall=solid.some(b=>b.tall!==false);
      // Коллизия на весь спрайт (стены, скалы) остаётся на весь спрайт.
      if(r.h>=q.h*.9&&r.y<=q.y+2) {const top=Math.round(e.y+r.y-q.y);box.h=box.y+box.h-top;box.y=top;}
      const same=sample.spriteName===spriteName;
      if(depth===null&&!contour&&(solid.length===1||same)) {
        colliders=solid.map(b=>moveBox(b,q,e));
        if(solid.length===1&&!/^(skew|triangle|taper)/.test(solid[0].type)) Object.assign(colliders[0],{y:box.y,h:box.h});
      }
    } else {
      const bottom=e.y+e.h,d=Math.max(Math.min(4,e.h),Math.min(20,Math.round(e.h*.5))),band=e.rows.slice(-d).filter(Boolean);
      const x=Math.min(...band.map(r=>r[0]));
      box={x,y:bottom-d,w:Math.max(...band.map(r=>r[1]))-x,h:d}; tall=e.h>=16;
    }
    if(depth!==null) {const d=Math.max(1,Math.round(depth));box.y+=box.h-d;box.h=d;}
    if(contour) colliders=contourBoxes(e,box.y,box.y+box.h,tall);
    if(!colliders?.length) {
      const last=e.rows.at(-1)||[box.x,box.x+box.w],round=solid.length?solid[0].type==='colliderRound':box.w-(last[1]-last[0])>=4;
      const base={x:box.x,y:box.y,w:box.w,h:box.h,tall};
      const stepsCount=fitSteps(solid[0]?.stepsCount??2,box.w,box.h);
      colliders=[round&&stepsCount?{type:'colliderRound',...base,stepsCount}:{type:'colliderRect',...base,exact:solid.length===1&&!!solid[0].exact}];
    }
    const extras=sample?sample.boxes.filter(b=>['walkable','interact'].includes(b.type)).map(b=>moveBox(b,q,e)):[];
    return {colliders,extras,depth:box.h,maxDepth:Math.max(e.h,box.h)};
  }
  // Сдвиг точки (0, 0): как у образца, иначе середина нижнего ряда спрайта.
  function autoAnchor(e,sample=null) {
    if(sample) {const q=sample.extent;return {x:Math.round(e.x+e.w/2-(q.x+q.w/2)),y:e.y+e.h-(q.y+q.h)};}
    const last=e.rows.at(-1);return {x:Math.floor((last[0]+last[1])/2),y:e.y+e.h-1};
  }
  const api={steps,shapeTypes,collisionTypes,rounded,pony,segments,maskRects,onPlatform,stickVector,contains,bounds,functionBox,normalize,generate,validate,colliderCode,regionCode,spriteExtent,rectExtent,spriteFamily,findSimilar,contourBoxes,autoCollision,autoAnchor};
  if(typeof module!=='undefined') module.exports=api;
  root.EditorCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
