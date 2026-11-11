/* Geometry and export contract from the game: packages/game-core/src/common/
 * mixins.ts, region.ts, entities.ts. Coordinates are screen pixels; tiles are 32×24. */
(function(root) {
  'use strict';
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
    if(!data||typeof data!=='object'||!Array.isArray(data.boxes)) throw Error('Это не JSON проекта редактора.');
    if(data.boxes.length>500 || (data.gameFunctions||[]).length>200) throw Error('Слишком много областей или функций.');
    const allowed=new Set([...shapeTypes,'walkable','interact','trigger','zone','cover','bounds']);
    const result=JSON.parse(JSON.stringify(data));
    result.boxes=result.boxes.map((b,i)=> {
      if(!allowed.has(b.type)) throw Error('Неизвестная форма: '+b.type);
      for(const k of ['x','y','w','h']) if(!Number.isFinite(Number(b[k]))||Math.abs(Number(b[k]))>8192) throw Error('Некорректный размер области.');
      if(b.w<1||b.h<1||b.w>2048||b.h>2048) throw Error('Размер области должен быть от 1 до 2048 px.');
      const out={...b,id:'region_'+i,x:Number(b.x),y:Number(b.y),w:Number(b.w),h:Number(b.h)};
      out.stepsCount=Math.max(0,Math.min(7,Math.round(Number(b.stepsCount??2)||0)));
      delete out.sourceFunctionId; return out;
    });
    const linked=new Set(data.boxes.map(b=>b.sourceFunctionId).filter(Boolean));
    result.gameFunctions=[];
    for(const [i,f] of (data.gameFunctions||[]).entries()) {
      if(!f || typeof f.name!=='string' || !/^mix[A-Za-z]+$|^(taper|skew|triangle)Collider[A-Z]+$/.test(f.name)) throw Error('Некорректная функция.');
      if(f.name==='mixColliders') continue; // Legacy UI emitted only an empty placeholder.
      if(linked.has(f.id)) continue;
      const b=functionBox(f);
      if(b) { result.boxes.push({...b,id:'imported_'+i}); delete result.boxes.at(-1).sourceFunctionId; }
      else result.gameFunctions.push({...f,id:'import_fn_'+i});
    }
    for(const k of ['ox','oy','palette']) if(!Number.isFinite(Number(result[k]??0))||Math.abs(Number(result[k]??0))>8192) throw Error('Некорректный параметр '+k);
    result.ox=Number(result.ox)||0; result.oy=Number(result.oy)||0; result.palette=Math.max(0,Math.floor(Number(result.palette)||0));
    result.regType=['doodad','collectable','flatCollectable','decal','decalOffset','registerMix'].includes(result.regType)?result.regType:'doodad';
    if(result.extraCode!==undefined && (!Array.isArray(result.extraCode)||result.extraCode.length>100||result.extraCode.some(code=>typeof code!=='string'||code.length>20000))) throw Error('Некорректные дополнительные mixins.');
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
    if(!data.sprite) warnings.push('Выберите спрайт для экспорта.');
    if(!/^[A-Za-z_$][\w$]*$/.test(data.varName||'')) warnings.push('Имя переменной должно быть допустимым идентификатором TypeScript.');
    for(const b of data.boxes) {
      if(collisionTypes.has(b.type)&&segments(b).some(c=>c.w<=0||c.h<=0)) warnings.push(`${b.type}: размеры создают пустые или отрицательные сегменты. Увеличьте область или уменьшите stepsCount.`);
    }
    for(const type of ['walkable','interact','trigger','zone','cover','bounds']) if(data.boxes.filter(b=>b.type===type).length>1) warnings.push(`${type}: движок использует последнюю область этого типа.`);
    return [...new Set(warnings)];
  }
  const api={steps,shapeTypes,collisionTypes,rounded,pony,segments,maskRects,contains,bounds,functionBox,normalize,generate,validate,colliderCode,regionCode};
  if(typeof module!=='undefined') module.exports=api;
  root.EditorCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
