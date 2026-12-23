/* Uses the actual game entity factories, animation code, pony/bat draw
 * functions and grip transforms. CanvasBatch adapts their rendering operations
 * to the editor canvas; it never evaluates uploaded TypeScript or JSON as code. */
(function(global){
  'use strict';
  const tr=global.tr||((text,...values)=>Array.isArray(text)?String.raw({raw:text},...values):text); // Без i18n.js текст остаётся русским.
  const G=global.BatsGame;
  const ui=(name,alpha='')=>(global.ProjectTheme?.colors[name]||'#1f1d1a')+alpha;
  // Another game can compile and still lack what the preview calls.
  const compatible=G&&['drawPony','getPonyHeadPosition','createHeadTransform','createDefaultPony','toPalette','syncLockedPonyInfo','getBobFrame','defaultPonyState','defaultDrawPonyOptions'].every(name=>typeof G[name]==='function')
    &&['setPaletteManager','toggleWalls','mixDraw','mixBobbing','mixLight','mixLightSprite','mixAnimation'].every(name=>typeof G.mixins?.[name]==='function')
    &&typeof G.entities?.createBaseEntity==='function'&&G.entities.editorRegistry?.length>0&&G.sprites?.defaultPalette&&G.mockPaletteManager&&G.interfaces?.defaultDrawOptions&&G.constants
    &&['stand','trot','fly'].every(name=>G.ponyAnimations?.[name]);
  if(!compatible){global.LivePreview={available:false};return;}
  const sourceRefs=new WeakMap(),paletteRefs=new WeakMap(),aliases=new Map(),records=[];
  const flags={Movable:1,Decal:2,Critter:4,Usable:8,Debug:16,StaticY:32,CanCollide:64,CanCollideWith:128,Interactive:256,Light:512,OnOff:1024,Bobbing:2048,IgnoreTool:4096,WalkablePlatform:8192};
  function discover(value,path,seen=new Set(),depth=0){
    if(!value||depth>9||seen.has(value))return;
    if(typeof value==='function'){if(value.__editorName&&!aliases.has(value.__editorName))aliases.set(value.__editorName,path);return;}
    if(typeof value!=='object')return;seen.add(value);
    if(!sourceRefs.has(value))sourceRefs.set(value,path);
    if(value instanceof Uint32Array){paletteRefs.set(value,path);return;}
    for(const [k,v]of Object.entries(value))discover(v,path+(Array.isArray(value)?`[${k}]`:`.${k}`),seen,depth+1);
  }
  for(const[k,v]of Object.entries(G.sprites))discover(v,'sprites.'+k);
  for(const[k,v]of Object.entries(G.entities))if(k!=='editorRegistry')discover(v,k);
  const paletteManager=G.mockPaletteManager;
  const defaults={mode:'object',playing:true,time:0,season:1,night:.35,light:true,glow:true,shadow:true,halfWalls:false,water:false,reflection:false,outline:false,showBounds:false,showGrip:true,showMinimap:false,floor:'studio',facingRight:false,itemScale:1,animation:0,pose:'stand',headTurned:false,headTilt:0,cover:0,spiderHeight:48,signRotation:0,signWest:'0,1',signEast:'2',signNorth:'0',signSouth:'0',spriteIndex:0,fly:false};
  let state={...defaults},source=null,behavior={},entity=null,entityKey='',runtimeError='',sceneTime=0,lastFrame=0,raf=0,ready=false,wasHalf=false;
  let spriteCache=new Map(),spriteIdentities=new WeakMap(),paletteIdentities=new WeakMap(),nextIdentity=1;
  const scene=document.createElement('canvas'),field=document.createElement('canvas'),emission=document.createElement('canvas'),reflection=document.createElement('canvas');
  const sceneCtx=scene.getContext('2d'),fieldCtx=field.getContext('2d'),emissionCtx=emission.getContext('2d');
  const player={x:-52,y:24,right:null,blocked:false},keys=new Set();let stick=null,tap=null,lastTap=null;
  let ponyInfo=null;
  function baseOptions(){return {height:Number(state.spiderHeight)||48,time:0,sign:{r:Number(state.signRotation)||0,w:parsePlates(state.signWest),e:parsePlates(state.signEast),n:parsePlates(state.signNorth),s:parsePlates(state.signSouth)}};}
  function parsePlates(text){return String(text).split(',').filter(v=>v.trim()!=='').map(v=>Math.max(-1,Math.min(20,parseInt(v,10)||0))).slice(0,5);}
  function create(factory){G.mixins.setPaletteManager(paletteManager);const random=Math.random;Math.random=()=>0;try{return factory(0,0,baseOptions(),{season:Number(state.season)||1});}finally{Math.random=random;}}
  function primary(mixins){return mixins.filter(m=>['mixDraw','mixAnimation','mixDrawSeasonal','mixDrawWall','mixDrawSpider','mixDrawShadow','mixDrawDirectionSign','mixDrawRain','mixDrawWindow'].includes(m.__editor?.name)).at(-1)?.__editor;}
  function primarySetup(recipe){
    if(!recipe)return {sprite:undefined,ox:0,oy:0,palette:0};
    const a=recipe.args;
    if(recipe.name==='mixDrawSeasonal')return {sprite:a[0].summer.sprite,ox:a[0].summer.dx,oy:a[0].summer.dy,palette:a[0].summer.palette||0};
    if(recipe.name==='mixDrawDirectionSign'||recipe.name==='mixDrawRain')return {sprite:undefined,ox:0,oy:0,palette:0};
    if(recipe.name==='mixDrawWall')return {sprite:a[0],ox:a[2],oy:a[3],palette:0};
    if(recipe.name==='mixAnimation')return {sprite:a[0],ox:a[2],oy:a[3],palette:0};
    return {sprite:a[0],ox:a[1]||0,oy:a[2]||0,palette:recipe.name==='mixDraw'?a[3]||0:0};
  }
  function simpleRegions(e,mixins){
    let colliders=[];
    for(const fn of mixins){const r=fn.__editor;if(!r)continue;const a=r.args;
      if(r.name==='mixColliderRect')colliders=[{type:'colliderRect',x:a[0],y:a[1],w:a[2],h:a[3],tall:a[4]!==false,exact:!!a[5]}];
      if(r.name==='mixColliderRounded')colliders=[{type:'colliderRound',x:a[0],y:a[1],w:a[2],h:a[3],stepsCount:a[4],tall:a[5]!==false}];
      if(r.name==='mixColliders')colliders=a.map(c=>({...c,type:'colliderRect'}));
    }
    if(!colliders.length&&e.colliders)colliders=e.colliders.map(c=>({...c,type:'colliderRect'}));
    for(const[key,type]of [['walkablePlatformBounds','walkable'],['interactBounds','interact'],['itemTriggerBounds','trigger'],['coverBounds','cover']])if(e[key])colliders.push({...e[key],type,interactRange:e.interactRange||3,itemType:e.itemTriggerType===undefined?'':String(e.itemTriggerType)});
    if(e.triggerBounds)colliders.push({x:e.triggerBounds.x*32,y:e.triggerBounds.y*24,w:e.triggerBounds.w*32,h:e.triggerBounds.h*24,type:'zone',tall:e.triggerTall});
    return colliders.filter(b=>b.w>0&&b.h>0).map((b,i)=>({...b,id:'engine_region_'+i}));
  }
  function features(e){return [e.draw?'draw':'',e.update?'animation':'',e.drawLight?'light':'',e.drawLightSprite?'glow':'',e.pickableX!==undefined?'hold':'',e.bobs?'bobbing':'',e.walkablePlatformBounds?'platform':'',e.coverBounds?'cover':''].filter(Boolean);}
  function catalog(){
    if(records.length)return records;
    for(const factory of G.entities.editorRegistry.slice(1)){
      try{
        const e=create(factory),recipe=primary(factory.__editorMixins||[]),setup=primarySetup(recipe),ref=sourceRefs.get(setup.sprite),name=ref?.replace(/^sprites\./,'');
        const pick=factory.__editorMixins?.find(f=>f.__editor?.name==='mixPickable')?.__editor;
        const light=factory.__editorMixins?.find(f=>f.__editor?.name==='mixLight')?.__editor;
        const alias=aliases.get(factory.__editorName)||factory.__editorName.replace(/[^\w$]/g,'_');
        const record={version:3,varName:alias,strName:factory.__editorName,spriteName:name||'engine_'+factory.type,regType:'registerMix',ox:setup.ox,oy:setup.oy,palette:setup.palette,fps:recipe?.name==='mixAnimation'?recipe.args[1]:8,boxes:simpleRegions(e,factory.__editorMixins||[]),gameFunctions:[],extraCode:[],features:features(e),bounds:e.bounds||{x:0,y:0,w:32,h:24},engineSource:{typeName:factory.__editorName,type:factory.type,alias:aliases.get(factory.__editorName)||null,baseOx:setup.ox,baseOy:setup.oy,basePalette:setup.palette,spriteRef:ref||null},behavior:{},_factory:factory,_primary:setup,_recipe:recipe};
        if(pick)record.behavior.pickable={x:e.pickableX,y:e.pickableY,batGrip:e.batGrip?{...e.batGrip}:null};
        if(light)record.behavior.light={color:light.args[0]>>>0,dx:light.args[1],dy:light.args[2],w:light.args[3],h:light.args[4]};
        records.push(record);
      }catch(error){records.push({varName:factory.__editorName,strName:factory.__editorName,error:error.message,_factory:factory,features:[]});}
    }
    // createTree returns several entities. Keep the original combined image as
    // an additional preset, alongside every individual registered component.
    for(const[alias,factory]of Object.entries(G.entities))if(typeof factory==='function'&&/^(tree|pine)\d*$/.test(alias)&&!factory.__editorName){
      for(let variant=0;variant<32;variant++){
        try{
          G.mixins.setPaletteManager(paletteManager);const parts=factory(0,0,variant,false,false);if(!Array.isArray(parts)||!parts.length)break;
          const make=()=>combine(factory(0,0,variant,false,false)),e=make(),typeName=`${alias}-whole-${variant}`,bounds=e.bounds||{x:-32,y:-64,w:64,h:64};
          records.push({version:3,varName:`${alias}Whole${variant}`,strName:typeName,spriteName:'engine_'+typeName,regType:'registerMix',ox:0,oy:0,palette:0,fps:8,boxes:simpleRegions(e,[]),gameFunctions:[],extraCode:[],features:features(e),bounds,engineSource:{typeName,type:0,alias:null,baseOx:0,baseOy:0,basePalette:0,spriteRef:null,composite:{alias,variant}},behavior:{},_factory:make,_primary:{},_recipe:null});
        }catch(error){break;}
      }
    }
    return records;
  }
  function combine(parts){
    const e=G.entities.createBaseEntity(0,0,0,0),rectangles=parts.filter(p=>p.bounds).map(p=>({...p.bounds,x:p.bounds.x+p.x*32,y:p.bounds.y+p.y*24}));
    e.bounds=EditorCore.bounds(rectangles);e.flags=parts.reduce((f,p)=>f|p.flags,0);e.palettes=parts.flatMap(p=>p.palettes||[]);
    e.colliders=parts.flatMap(p=>(p.colliders||[]).map(c=>({...c,x:c.x+p.x*32,y:c.y+p.y*24})));
    const covers=parts.filter(p=>p.coverBounds).map(p=>({...p.coverBounds,x:p.coverBounds.x+p.x*32,y:p.coverBounds.y+p.y*24}));if(covers.length)e.coverBounds=EditorCore.bounds(covers);e.minimap=parts.find(p=>p.minimap)?.minimap;
    for(const method of ['draw','drawLight','drawLightSprite'])if(parts.some(p=>p[method]))e[method]=function(batch,options){batch.save();try{batch.translate(Math.floor(this.x*32),Math.floor(this.y*24-this.z*20));for(const p of parts.slice().sort((a,b)=>a.order-b.order||a.y-b.y))p[method]?.(batch,options);}finally{batch.restore();}};
    e.update=function(delta,time){for(const p of parts){p.state=this.state;p.update?.(delta,time);}return true;};
    return e;
  }
  function recordFor(saved){return catalog().find(r=>r.engineSource?.typeName===saved?.typeName);}
  function snapshot(record){return JSON.parse(JSON.stringify(record,(key,value)=>key.startsWith('_')?undefined:value));}
  function spriteInfo(s){
    if(!s?.runtimeRef)return null;const r=readReference(s.runtimeRef),sp=r?.color||r?.frames?.[0]||r?.sprites?.[state.spriteIndex]||r?.shadow||r;
    return sp?.w!==undefined?sp:{x:0,y:0,w:s.runtimeBounds?.w||32,h:s.runtimeBounds?.h||24,ox:0,oy:0,type:3};
  }
  function readReference(path){const parts=String(path).replace(/\[(\d+)\]/g,'.$1').split('.');let v=parts[0]==='sprites'?G.sprites:G.entities;for(const k of parts.slice(parts[0]==='sprites'?1:0)){if(['__proto__','prototype','constructor'].includes(k))throw Error(tr('Недопустимое имя'));v=v?.[k];}return v;}
  // A deliberately small expression reader for the existing mixin fields.
  function expression(text){
    const tokens=String(text??'0').match(/0x[\da-f]+|(?:\d*\.)?\d+(?:e[-+]?\d+)?|[A-Za-z_$][\w$]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[\[\]{}().,:+*/-]/gi)||[];let i=0;
    function atom(){let t=tokens[i++];if(t===undefined)throw Error(tr('Пустое выражение'));if(t==='-'||t==='+')return (t==='-'?-1:1)*atom();if(t==='('){const x=sum();if(tokens[i++]!==')')throw Error(tr('Ожидается )'));return x;}if(t==='['){const a=[];while(tokens[i]!==']'){a.push(sum());if(tokens[i]!==',')break;i++;}if(tokens[i++]!==']')throw Error(tr('Ожидается ]'));return a;}if(t==='{'){const o={};while(tokens[i]!=='}'){const k=tokens[i++];if(['__proto__','prototype','constructor'].includes(k))throw Error(tr('Недопустимое поле'));if(tokens[i++]!==':')throw Error(tr('Ожидается :'));o[k]=sum();if(tokens[i]!==',')break;i++;}if(tokens[i++]!=='}')throw Error(tr('Ожидается }'));return o;}if(/^\d|^\.\d/.test(t))return Number(t);if(t==='true')return true;if(t==='false')return false;if(t==='undefined')return undefined;if(t==='null')return null;if(t[0]==='"'||t[0]==="'")return t.slice(1,-1);let name=t;while(tokens[i]==='.'||tokens[i]==='['){if(tokens[i++]==='.'){name+='.'+tokens[i++];}else{const n=tokens[i++];if(!/^\d+$/.test(n)||tokens[i++]!==']')throw Error(tr('Некорректный индекс'));name+='['+n+']';}}
      if(name==='WHITE')return 0xffffffff;if(name==='BLACK')return 0x000000ff;if(name==='EntityFlags')return flags;if(name.startsWith('EntityFlags.'))return flags[name.slice(12)];if(name==='tileWidth')return 32;if(name==='tileHeight')return 24;
      if(tokens[i]==='('){i++;const args=[];while(tokens[i]!==')'){args.push(sum());if(tokens[i]!==',')break;i++;}if(tokens[i++]!==')')throw Error(tr('Ожидается )'));if(name==='rect')return {x:args[0],y:args[1],w:args[2],h:args[3]};if(name==='createWaterBobbing')return G.mixins.mixBobbing(G.constants.WATER_FPS,G.constants.WATER_HEIGHT);const fn=G.mixins[name]||G.entities[name];if(typeof fn!=='function'||!/^mix|^(taper|skew|triangle)Collider|^collider$/.test(name))throw Error(tr('Неизвестная функция ')+name);return fn(...args);}
      if(Object.hasOwn(G.constants,name))return G.constants[name];
      const value=readReference(name);if(value===undefined)throw Error(tr('Не найдено ')+name);return value;}
    function product(){let a=atom();while(tokens[i]==='*'||tokens[i]==='/'){const op=tokens[i++],b=atom();a=op==='*'?a*b:a/b;}return a;}
    function sum(){let a=product();while(tokens[i]==='+'||tokens[i]==='-'){const op=tokens[i++],b=product();a=op==='+'?a+b:a-b;}return a;}
    const result=sum();if(i!==tokens.length)throw Error(tr('Неподдерживаемое выражение'));return result;
  }
  function invalidate(){entityKey='';spriteCache.clear();}
  function currentData(){return typeof projectData==='function'?projectData():null;}
  function entityFor(data){
    const key=JSON.stringify({sprite:data.sprite?.name,source:data.engineSource,behavior:data.behavior,functions:data.gameFunctions,extra:data.extraCode,ox:data.ox,oy:data.oy,palette:data.palette,fps:data.fps,season:state.season,height:state.spiderHeight,sign:[state.signRotation,state.signWest,state.signEast,state.signNorth,state.signSouth],tile:state.spriteIndex});
    if(key===entityKey&&entity)return entity;
    entityKey=key;runtimeError='';const r=recordFor(data.engineSource);
    G.mixins.setPaletteManager(paletteManager);
    try{
      if(r)entity=create(r._factory);
      else {
        entity=G.entities.createBaseEntity(0,0,0,0);const s=data.sprite,raw=s?.runtimeRef?readReference(s.runtimeRef):G.sprites[s?.name];
        if(raw?.frames&&raw.palette)G.mixins.mixAnimation(raw,data.fps||8,data.ox,data.oy)(entity,{}, {season:state.season});
        else if(raw?.sprites)G.mixins.mixDraw({color:raw.sprites[Math.min(raw.sprites.length-1,Number(state.spriteIndex)||0)],palettes:raw.palettes},data.ox,data.oy,data.palette)(entity,{}, {season:state.season});
        else if(s?.sheet===0) {const normal=raw?.frames?.[0]||raw;if(normal)G.mixins.mixLightSprite(normal,0xffffffff,data.ox,data.oy)(entity);entity.bounds=normal?{x:normal.ox-data.ox,y:normal.oy-data.oy,w:normal.w,h:normal.h}:{x:0,y:0,w:32,h:32};}
        else if(raw)G.mixins.mixDraw(raw,data.ox,data.oy,data.palette)(entity,{}, {season:state.season});
      }
      const errors=[];
      if(!r)for(const code of data.extraCode||[]){try{const m=expression(code);if(typeof m==='function')m(entity,baseOptions(),{season:state.season});}catch(error){errors.push(error.message);}}
      const b=data.behavior||{};
      if(b.pickable) {entity.pickableX=Number(b.pickable.x)||0;entity.pickableY=Number(b.pickable.y)||0;entity.batGrip=b.pickable.batGrip?{x:Number(b.pickable.batGrip.x)||0,y:Number(b.pickable.batGrip.y)||0}:undefined;}
      if(b.light&&b.light.enabled!==false)G.mixins.mixLight(Number(b.light.color)>>>0,Number(b.light.dx)||0,Number(b.light.dy)||0,Math.max(1,Number(b.light.w)||192),Math.max(1,Number(b.light.h)||144))(entity);
      if(b.light?.enabled===false){entity.drawLight=undefined;entity.drawLightSprite=undefined;}
      if(b.bobbing)G.mixins.mixBobbing(Number(b.bobbing.fps)||8,b.bobbing.values||[0])(entity);
      if(b.flags!==undefined)entity.flags=Number(b.flags);
      if(b.autoLight===true)entity.flags|=flags.OnOff;
      if(b.autoLight===false)entity.flags&=~flags.OnOff;
      if(b.order!==undefined)entity.order=Number(b.order);
      if(r){
        const dx=r.engineSource.baseOx-data.ox,dy=r.engineSource.baseOy-data.oy;
        for(const method of ['draw','drawLightSprite']){const original=entity[method];if(original&&(dx||dy))entity[method]=function(batch,options){batch.save();try{batch.translate(dx,dy);return original.call(this,batch,options);}finally{batch.restore();}};}
        if(entity.bounds)entity.bounds={...entity.bounds,x:entity.bounds.x+dx,y:entity.bounds.y+dy};
        if(data.palette!==r.engineSource.basePalette)entity.__palette={old:r._primary.sprite?.palettes?.[r._primary.palette],next:r._primary.sprite?.palettes?.[data.palette]};
        if(r._recipe?.name==='mixAnimation'){const update=entity.update,ratio=data.fps/r.fps;entity.__timeScale=ratio;if(update&&ratio!==1)entity.update=function(delta,time){return update.call(this,delta*ratio,time*ratio);};}
      }
      for(const f of data.gameFunctions||[]){try{const code=functionToCode(f),m=expression(code);if(typeof m==='function')m(entity,baseOptions(),{season:state.season});}catch(error){errors.push(f.name+': '+error.message);}}
      if(entity.update){entity.update(sceneTime,sceneTime*1000);entity.__skipDelta=true;}
      runtimeError=errors.join('\n');
    }catch(error){runtimeError=error.stack||error.message;entity=null;}
    return entity;
  }
  function identity(map,obj){if(!obj||typeof obj!=='object')return String(obj);if(!map.has(obj))map.set(obj,nextIdentity++);return map.get(obj);}
  function rgba(color){color=Number(color)>>>0;return [(color>>>24)&255,(color>>>16)&255,(color>>>8)&255,color&255];}
  function colorCss(color){const [r,g,b,a]=rgba(color);return `rgba(${r},${g},${b},${a/255})`;}
  function spriteBitmap(sp,palette,tint=0xffffffff,normal=false){
    if(!sp?.w||!sp.h)return null;
    const colors=palette?.colors||palette;
    const key=identity(spriteIdentities,sp)+'/'+identity(paletteIdentities,colors)+'/'+(tint>>>0)+'/'+normal+'/'+(typeof imageLoadVersion==='number'?imageLoadVersion:0);
    if(spriteCache.has(key))return spriteCache.get(key);
    let c;
    if(normal)c=renderNormalSprite({},sp);else if(colors)c=renderColorSprite(sp,colors);else c=renderColorSprite(sp,G.sprites.defaultPalette);
    if(!c)return null;
    if((tint>>>0)!==0xffffffff){const cx=c.getContext('2d'),p=cx.getImageData(0,0,c.width,c.height),t=rgba(tint);for(let i=0;i<p.data.length;i+=4){p.data[i]=Math.round(p.data[i]*t[0]/255);p.data[i+1]=Math.round(p.data[i+1]*t[1]/255);p.data[i+2]=Math.round(p.data[i+2]*t[2]/255);p.data[i+3]=Math.round(p.data[i+3]*t[3]/255);}cx.putImageData(p,0,0);}
    if(spriteCache.size>1500)spriteCache.clear();spriteCache.set(key,c);return c;
  }
  class CanvasBatch {
    constructor(context,kind='palette'){this.ctx=context;this.kind=kind;this.globalAlpha=1;this.stack=[];this.paletteRemap=null;this.lights=[];this.stats={sprites:0,rects:0,lights:0};}
    save(){this.stack.push({alpha:this.globalAlpha,crop:this.cropRect});this.ctx.save();}
    restore(){this.ctx.restore();const s=this.stack.pop();this.globalAlpha=s?.alpha??1;this.cropRect=s?.crop;}
    translate(x,y){this.ctx.translate(x,y);}
    scale(x,y){this.ctx.scale(x,y);}
    rotate(a){this.ctx.rotate(a);}
    multiplyTransform(m){this.ctx.transform(...m);}
    drawSprite(sp,color,...args){
      if(!sp?.w||!sp.h||!(color&255))return;
      const normal=args.length===2;let [palette,x,y]=normal?[null,...args]:args;
      if(this.paletteRemap?.old&&palette?.colors===this.paletteRemap.old&&this.paletteRemap.next)palette={colors:this.paletteRemap.next};
      const c=spriteBitmap(sp,palette,color,normal);if(!c)return;
      const cx=this.ctx;cx.save();this.applyCrop();cx.globalAlpha*=this.globalAlpha;cx.imageSmoothingEnabled=false;cx.drawImage(c,(x||0)+sp.ox,(y||0)+sp.oy);cx.restore();this.stats.sprites++;
    }
    drawRect(color,x,y,w,h){if(!w||!h)return;const cx=this.ctx;cx.save();this.applyCrop();cx.globalAlpha*=this.globalAlpha;cx.fillStyle=colorCss(color);cx.fillRect(x,y,w,h);cx.restore();this.stats.rects++;}
    drawImage(...a){
      if(a.length===9){const[color,sx,sy,sw,sh,x,y,w,h]=a;if(sx===-1&&sy===-1){this.drawLight(color,x,y,w,h);return;}this.ctx.save();this.ctx.translate(x,y);this.ctx.scale(w/sw,h/sh);const sp={x:sx,y:sy,w:sw,h:sh,ox:0,oy:0,type:3};this.drawSprite(sp,color,0,0);this.ctx.restore();}
      else {const[type,color,palette,sx,sy,sw,sh,x,y,w,h]=a;const c=spriteBitmap({x:sx,y:sy,w:sw,h:sh,ox:0,oy:0,type},palette,color);if(c){this.ctx.save();this.ctx.globalAlpha*=this.globalAlpha;this.ctx.drawImage(c,x,y,w,h);this.ctx.restore();}}
    }
    drawLight(color,x,y,w,h){
      const cx=this.ctx,texture=lightTexture(color);cx.save();cx.globalCompositeOperation='lighter';cx.imageSmoothingEnabled=true;cx.drawImage(texture,x,y,w,h);cx.restore();this.stats.lights++;
      this.lights.push({color,x,y,w,h,matrix:Array.from(['a','b','c','d','e','f'],k=>cx.getTransform()[k])});
    }
    crop(x,y,w,h){this.cropRect={x,y,w,h};}
    clearCrop(){this.cropRect=null;}
    applyCrop(){if(this.cropRect){const r=this.cropRect;this.ctx.beginPath();this.ctx.rect(r.x,r.y,r.w,r.h);this.ctx.clip();}}
    setCrop(x,y,w,h){this.crop(x,y,w,h);}
  }
  const lightTextures=new Map();
  function lightTexture(color){
    if(lightTextures.has(color))return lightTextures.get(color);const c=document.createElement('canvas');c.width=c.height=192;const cx=c.getContext('2d'),p=cx.createImageData(c.width,c.height),t=rgba(color);
    for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const d=Math.min(1,Math.max(0,1.1-Math.hypot((x+.5)/c.width*2-1,(y+.5)/c.height*2-1))),m=d*d,i=(y*c.width+x)*4;p.data[i]=t[0]*m;p.data[i+1]=t[1]*m;p.data[i+2]=t[2]*m;p.data[i+3]=t[3];}
    cx.putImageData(p,0,0);lightTextures.set(color,c);return c;
  }
  function character(){if(!ponyInfo){const info=G.createDefaultPony();info.coatFill='738a96';info.coatOutline='394c58';ponyInfo=G.toPalette(G.syncLockedPonyInfo(info),paletteManager);}return ponyInfo;}
  function ponyState(e,holding=true){const ps=G.defaultPonyState(),anim=G.ponyAnimations[state.pose]||G.ponyAnimations.stand;ps.animation=state.fly?G.ponyAnimations.fly:state.mode==='walk'&&(keys.size>0||stick?.moved)?G.ponyAnimations.trot:anim;ps.animationFrame=Math.floor(sceneTime*(ps.animation.fps||24))%ps.animation.frames.length;ps.headTurned=!!state.headTurned;ps.headTilt=Number(state.headTilt)||0;ps.holding=holding?e:undefined;return ps;}
  function drawOptions(){return {...G.interfaces.defaultDrawOptions,gameTime:sceneTime*1000,season:Number(state.season),shadowColor:state.shadow?0x0000004d:0,lightColor:state.light?0xffe1aaff:0x554d44ff,outlineMode:state.outline,outlineColor:0xe2fff0ff};}
  function heldTransform(batch,e,ps,draw){
    if(state.mode==='bat'){batch.save();if(state.facingRight)batch.scale(-1,1);G.withBatHeldItem(batch,e,sceneTime,Number(state.itemScale)||1,draw);batch.restore();return;}
    const {x,y}=G.getPonyHeadPosition(ps,0,0);batch.save();if(state.facingRight)batch.scale(-1,1);batch.multiplyTransform(G.createHeadTransform(undefined,x,y,ps));e.x=(e.pickableX||0)/32;e.y=(e.pickableY||0)/24;e.z=0;
    if(Number(state.itemScale)!==1){const x0=Math.floor(e.x*32),y0=Math.floor(e.y*24);batch.translate(x0,y0);batch.scale(Number(state.itemScale)||1,Number(state.itemScale)||1);batch.translate(-x0,-y0);}draw();batch.restore();
  }
  function prepare(e,delta){
    const on=state.light===true;e.state=(Number(state.animation)||0)<<4|(state.facingRight?2:0)|(on?4:0);
    // worldMap.ts and updateLights use the same bit and animation index.
    if(e.flags&flags.OnOff)e.state=(e.state&~0xf0)|((on?1:0)<<4);
    e.lightOn=on;e.lightSpriteOn=on;e.coverLifting=Number(state.cover)||0;
    e.x=e.y=e.z=0;if(state.water&&e.bobs?.length)e.z=e.bobs[G.getBobFrame(sceneTime*1000,e.bobsFps,e.bobs.length)]/20;
    if(e.update)e.update(e.__skipDelta?0:delta,sceneTime*1000);e.__skipDelta=false;
  }
  function setWorldTransform(cx,scale=1){const [x,y]=worldToScreen(0,0);cx.setTransform(1,0,0,1,0,0);cx.translate(x*scale,y*scale);cx.scale(zoom*scale,zoom*scale);}
  function dimensions(){return {w:canvas.clientWidth,h:canvas.clientHeight};}
  function drawFloor(batch,w,h){
    const a=screenToWorld(0,0),b=screenToWorld(w,h),cx=batch.ctx;
    cx.fillStyle=state.water?'#284651':ui('floor');cx.fillRect(a[0],a[1],b[0]-a[0],b[1]-a[1]);
    const name={grass:'grassTiles',stone:'stoneTiles',snow:'snowTiles',water:'waterTiles1'}[state.floor],tiles=G.sprites[name];
    // Tiles 0-3 are the solid variants; the rest are edges and bare ground.
    if(tiles){const p={colors:tiles.palettes[state.season===2&&tiles.palettes.length>1?1:0]};for(let y=Math.floor(a[1]/24)*24;y<b[1];y+=24)for(let x=Math.floor(a[0]/32)*32;x<b[0];x+=32)batch.drawSprite(tiles.sprites[(x/32*5+y/24*3+(x/32*(y/24)))&3]||tiles.sprites[0],0xffffffff,p,x,y);}
    else if($('gridMode').value!=='none'){cx.strokeStyle=ui('ridge');cx.lineWidth=1/Math.max(1,zoom);cx.beginPath();for(let x=Math.floor(a[0]/32)*32;x<b[0];x+=32){cx.moveTo(x,a[1]);cx.lineTo(x,b[1]);}for(let y=Math.floor(a[1]/24)*24;y<b[1];y+=24){cx.moveTo(a[0],y);cx.lineTo(b[0],y);}cx.stroke();}
  }
  // Walls, whole trees, signs: objects without a sprite of their own, drawn by the game for the library.
  function thumbnail(saved){
    const r=recordFor(saved?.engineSource);if(!r)return null;
    try{
      const e=create(r._factory),method=['draw','drawLightSprite','drawLight'].find(name=>e[name]);if(!method)return null;
      // Ghosts and splashes start empty: look ahead, then in the second animation state, for a visible frame.
      for(let step=0;step<(e.update?80:1);step++){
        const c=document.createElement('canvas');c.width=c.height=640;const cx=c.getContext('2d',{willReadFrequently:true});cx.translate(320,480);
        e.x=e.y=e.z=0;e.lightOn=e.lightSpriteOn=true;if(step>=40)e.state=1<<4;e.update?.(step?.1:0,step*100);
        e[method](new CanvasBatch(cx,method==='draw'?'palette':method==='drawLight'?'light':'normal'),{...G.interfaces.defaultDrawOptions,gameTime:step*100,season:1,shadowColor:0x0000004d,lightColor:0xffffffff});
        const image=trimmed(c);if(image)return image;
      }
      return null;
    }catch(error){return null;}
  }
  function trimmed(c){
    const {width:w,height:h}=c,d=c.getContext('2d').getImageData(0,0,w,h).data;let l=w,t=h,r=-1,b=-1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(d[(y*w+x)*4+3]){if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;b=y;}
    if(r<0)return null;const out=document.createElement('canvas');out.width=r-l+1;out.height=b-t+1;out.getContext('2d').drawImage(c,-l,-t);return out;
  }
  // The game mirrors the whole picture; `flipped` only swaps the near and far sides.
  function drawCharacter(batch,ps,right,options){batch.save();if(right)batch.scale(-1,1);G.drawPony(batch,character(),ps,0,0,{...G.defaultDrawPonyOptions(),flipped:!!right,gameTime:sceneTime*1000,...options});batch.restore();}
  function render(context){
    const data=currentData();if(!data?.sprite)return false;const e=entityFor(data);if(!e)return false;
    const {w,h}=dimensions(),resolution=Math.min(1,1/zoom),rw=Math.ceil(w*resolution),rh=Math.ceil(h*resolution);for(const c of [scene,field,emission]){if(c.width!==rw)c.width=rw;if(c.height!==rh)c.height=rh;}
    sceneCtx.setTransform(1,0,0,1,0,0);sceneCtx.clearRect(0,0,rw,rh);fieldCtx.setTransform(1,0,0,1,0,0);emissionCtx.setTransform(1,0,0,1,0,0);emissionCtx.clearRect(0,0,rw,rh);
    const ambient=1-Math.max(0,Math.min(1,Number(state.night)))*.85;fieldCtx.fillStyle=`rgb(${ambient*255},${ambient*255},${ambient*255})`;fieldCtx.fillRect(0,0,rw,rh);
    setWorldTransform(sceneCtx,resolution);setWorldTransform(fieldCtx,resolution);setWorldTransform(emissionCtx,resolution);
    const batch=new CanvasBatch(sceneCtx),lightBatch=new CanvasBatch(fieldCtx,'light'),glowBatch=new CanvasBatch(emissionCtx,'normal'),opts=drawOptions();if(e.__timeScale)opts.gameTime*=e.__timeScale;
    drawFloor(batch,w,h);
    batch.paletteRemap=e.__palette;const ps=ponyState(e),held=['pony','bat'].includes(state.mode);
    const objectDraw=(target=batch)=>{if(!e.draw)return;target.save();e.draw(target,opts);target.restore();};
    // Like updateEntities: a platform keeps the character out of the water and carries it on the waves.
    const aboard=!state.fly&&EditorCore.onPlatform(data.boxes,player.x,player.y);
    const ponyDraw=(target=batch)=>{target.save();if(state.mode==='walk')target.translate(player.x,player.y-(state.fly?15:aboard?Math.round(e.z*20):0));drawCharacter(target,ponyState(e,false),player.right??state.facingRight,{shadow:state.shadow,swimming:state.water&&!state.fly&&!aboard,headTurned:state.headTurned});target.restore();};
    try{
      if(state.mode==='pony')drawCharacter(batch,ps,state.facingRight,{shadow:state.shadow,itemScale:Number(state.itemScale)||1,outlineMode:state.outline});
      else if(state.mode==='bat'){batch.save();if(state.facingRight)batch.scale(-1,1);G.withBatHeldItem(batch,e,sceneTime,Number(state.itemScale)||1,()=>e.draw?.(batch,{...opts,shadowColor:0}));G.drawBat(batch,undefined,0,0,sceneTime,false);batch.restore();}
      else if(state.mode==='walk'&&player.y<0&&!(e.order<0)){ponyDraw();objectDraw();}else {objectDraw();if(state.mode==='walk')ponyDraw();}
      if(state.light&&e.drawLight){if(held)heldTransform(lightBatch,e,ps,()=>e.drawLight(lightBatch,opts));else e.drawLight(lightBatch,opts);}
      if(state.light&&state.glow&&e.drawLightSprite){if(held)heldTransform(glowBatch,e,ps,()=>e.drawLightSprite(glowBatch,opts));else e.drawLightSprite(glowBatch,opts);}
      // Multiply straight RGB like the lighting shader, retaining the original
      // alpha. Canvas multiply blending alone adds gray fringes to soft shadows.
      const material=sceneCtx.getImageData(0,0,rw,rh),lighting=fieldCtx.getImageData(0,0,rw,rh).data;
      for(let i=0;i<material.data.length;i+=4){if(!material.data[i+3])continue;material.data[i]=material.data[i]*lighting[i]/255;material.data[i+1]=material.data[i+1]*lighting[i+1]/255;material.data[i+2]=material.data[i+2]*lighting[i+2]/255;}
      sceneCtx.putImageData(material,0,0);
      context.save();context.imageSmoothingEnabled=false;context.drawImage(scene,0,0,w,h);context.globalCompositeOperation='screen';context.globalAlpha=.85;context.drawImage(emission,0,0,w,h);context.restore();
      if(state.reflection){
        reflection.width=rw;reflection.height=rh;const rc=reflection.getContext('2d');setWorldTransform(rc,resolution);const rb=new CanvasBatch(rc);rb.paletteRemap=e.__palette;
        if(state.mode==='pony')drawCharacter(rb,ps,state.facingRight,{shadow:false,itemScale:Number(state.itemScale)||1});
        else if(state.mode==='bat'){rb.save();if(state.facingRight)rb.scale(-1,1);G.withBatHeldItem(rb,e,sceneTime,Number(state.itemScale)||1,()=>e.draw?.(rb,{...opts,shadowColor:0,reflectionPass:true}));G.drawBat(rb,undefined,0,0,sceneTime,false);rb.restore();}
        else {objectDraw(rb);if(state.mode==='walk')ponyDraw(rb);}
        context.save();const [,baseY]=worldToScreen(0,0);context.globalAlpha=.18;context.translate(0,baseY*2);context.scale(1,-1);context.drawImage(reflection,0,0,w,h);context.restore();
      }
      if(state.showBounds){context.save();const r=e.bounds;if(r){const [x,y]=worldToScreen(r.x,r.y);context.strokeStyle='#a9bfd5';context.setLineDash([4,4]);context.strokeRect(x,y,r.w*zoom,r.h*zoom);}for(const l of lightBatch.lights){const m=l.matrix.map(v=>v/resolution);context.save();context.transform(...m);context.strokeStyle='#ffd56e';context.lineWidth=1/zoom;context.strokeRect(l.x,l.y,l.w,l.h);context.restore();}context.restore();}
      if(held&&state.showGrip){let grip;if(state.mode==='bat')grip=G.getBatHeldItemAnchor(sceneTime);else{const head=G.getPonyHeadPosition(ps,0,0),m=G.createHeadTransform(undefined,head.x,head.y,ps),px=e.pickableX||0,py=e.pickableY||0;grip={x:m[0]*px+m[2]*py+m[4],y:m[1]*px+m[3]*py+m[5]};}const [x,y]=worldToScreen(grip.x*(state.facingRight?-1:1),grip.y);context.save();context.strokeStyle=ui('spark');context.beginPath();context.moveTo(x-6,y);context.lineTo(x+6,y);context.moveTo(x,y-6);context.lineTo(x,y+6);context.stroke();context.restore();}
      if(state.showMinimap&&e.minimap){const m=e.minimap,r=m.rect;context.save();context.fillStyle=ui('ink','e8');context.fillRect(16,h-104,116,88);context.fillStyle=colorCss(m.color);context.fillRect(74+r.x*12,h-60+r.y*12,Math.max(2,r.w*12),Math.max(2,r.h*12));context.fillStyle=ui('text');context.font='12px "Golos Text","Segoe UI",sans-serif';context.fillText(tr('Мини-карта'),24,h-86);context.restore();}
      render.lastStats={...batch.stats,lights:lightBatch.stats.lights,glows:glowBatch.stats.sprites,features:features(e),error:runtimeError};
      if($('runtimeStatus'))$('runtimeStatus').textContent=runtimeError?tr('Ошибка параметров: ')+runtimeError:state.mode==='walk'?(player.blocked?tr('Движение заблокировано'):tr('WASD, стрелки или палец на холсте — движение')):tr`Игровой renderer · ${batch.stats.sprites} спрайтов · ${lightBatch.stats.lights} источников света`;
      return true;
    }catch(error){runtimeError=error.stack||error.message;if($('runtimeStatus'))$('runtimeStatus').textContent=error.message;render.lastStats={error:runtimeError};return false;}
  }
  function bounds(){const data=currentData(),e=data&&entityFor(data);if(!e)return null;if(['pony','bat'].includes(state.mode))return {x:-70,y:-90,w:140,h:130};const r=e.bounds||{x:-16,y:-16,w:32,h:32},s=e.__shift||{x:0,y:0};if(state.mode==='walk')return {x:Math.min(r.x,-90),y:Math.min(r.y,-85),w:Math.max(r.w,180),h:Math.max(r.h,135)};return {...r,x:r.x+s.x,y:r.y+s.y};}
  function update(delta){const data=currentData(),e=data&&entityFor(data);if(!e)return;prepare(e,delta);
    if(state.mode==='walk'){let dx=(keys.has('d')||keys.has('ArrowRight')?1:0)-(keys.has('a')||keys.has('ArrowLeft')?1:0),dy=(keys.has('s')||keys.has('ArrowDown')?1:0)-(keys.has('w')||keys.has('ArrowUp')?1:0);if(!dx&&!dy&&stick)({x:dx,y:dy}=EditorCore.stickVector(stick.x-stick.x0,stick.y-stick.y0));if(dx)player.right=dx>0;const n=Math.max(1,Math.hypot(dx,dy)),steps=Math.max(1,Math.ceil(delta*72)),mask=EditorCore.maskRects(data.boxes,!!state.fly);const inside=EditorCore.contains(mask,player.x,player.y);player.blocked=false;for(let i=0;i<steps;i++){const x=player.x+dx/n*delta*72/steps,y=player.y+dy/n*delta*72/steps;if(inside||!EditorCore.contains(mask,x,y))Object.assign(player,{x,y});else{player.blocked=true;if(!EditorCore.contains(mask,x,player.y))player.x=x;if(!EditorCore.contains(mask,player.x,y))player.y=y;}}}
  }
  function tick(now){raf=0;if(!ready)return;const delta=Math.min(.1,Math.max(0,(now-lastFrame)/1000));lastFrame=now;if(state.playing)sceneTime+=delta;update(state.playing?delta:0);if($('previewTimeLabel'))$('previewTimeLabel').textContent=sceneTime.toFixed(2)+' s';if(canvas.clientWidth&&canvas.clientHeight)draw();raf=requestAnimationFrame(tick);}
  // The joystick of the game: it appears under the finger, only in the walk test.
  function setStick(next){
    if(!stick&&!next)return;stick=next;const base=$('stickBase'),knob=$('stickKnob');
    base.hidden=!stick?.moved;knob.hidden=!stick;
    if(stick){base.style.transform=`translate(${stick.x0}px,${stick.y0}px)`;knob.style.transform=`translate(${stick.x}px,${stick.y}px)`;}
  }
  // Double tap picks a region, or the next one below it. A finger then drags the selected region.
  function touchedRegion(x,y,twice){
    if(!$('showRegions').checked)return null;
    const near=10/zoom,rects=b=>EditorCore.collisionTypes.has(b.type)?EditorCore.segments(b):[b];
    const free=boxes.filter(b=>b.visible!==false&&!b.locked).reverse(),selected=free.find(b=>b.id===selectedBox);
    const under=slack=>free.filter(b=>EditorCore.contains(rects(b).map(r=>({x:r.x-slack,y:r.y-slack,w:r.w+2*slack,h:r.h+2*slack})),x,y));
    if(twice){const exact=under(0),list=exact.length?exact:under(near);if(list.length)return list[(list.indexOf(selected)+1)%list.length];}
    return selected&&(handleHit(selected,x,y,true)||under(near).includes(selected))?selected:null;
  }
  function touchStick(e){
    if(e.pointerType!=='touch'||e.target!==canvas||(!tap&&(state.mode!=='walk'||editorTool==='draw')))return;
    const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
    if(e.type==='pointerdown'&&!tap){
      const twice=lastTap&&e.timeStamp-lastTap.time<350&&Math.hypot(x-lastTap.x,y-lastTap.y)<30,region=touchedRegion(...screenToWorld(x,y),twice);
      tap={id:e.pointerId,x,y,moved:false,twice,region};lastTap=null;
      // The canvas listener selects this region and drags it as a mouse would.
      if(region){e.region=region;return;}
      setStick({x0:x,y0:y,x,y,moved:false});canvas.setPointerCapture(e.pointerId);
    }else if(e.pointerId===tap?.id){
      const {region}=tap;
      if(e.type==='pointermove'){tap.moved=tap.moved||Math.hypot(x-tap.x,y-tap.y)>15;if(!region)setStick({...stick,x,y,moved:tap.moved});}
      else {
        if(!tap.moved&&e.type==='pointerup'){if(!tap.twice)lastTap={x,y,time:e.timeStamp};if(!region&&selectedBox){selectedBox=null;refreshEditor();}}
        tap=null;setStick(null);
      }
      if(region)return;
    }
    // Above the canvas listeners: otherwise the finger moves the character, not the regions.
    e.stopPropagation();e.preventDefault();
  }
  // Not every game has bats.
  function dropBat(){if(!G.drawBat&&state.mode==='bat')state.mode='object';}
  function setState(patch,persist=true){Object.assign(state,patch);if('facingRight'in patch)player.right=null;dropBat();if(state.mode!=='walk')setStick(null);if('time'in patch){sceneTime=Number(state.time)||0;invalidate();}if(wasHalf!==!!state.halfWalls){G.mixins.toggleWalls();wasHalf=!!state.halfWalls;}if(['season','spiderHeight','signRotation','signWest','signEast','signNorth','signSouth','spriteIndex'].some(k=>k in patch))invalidate();document.querySelectorAll('[data-preview]').forEach(input=>{if(document.activeElement===input)return;const value=input.dataset.preview==='time'?sceneTime:state[input.dataset.preview];if(input.type==='checkbox')input.checked=!!value;else input.value=value??'';});if(persist&&typeof scheduleDraft==='function')scheduleDraft();update(0);if(typeof draw==='function')draw();}
  function setProject(data){source=data.engineSource||null;behavior=data.behavior||{};state={...defaults,...data.preview};dropBat();if(wasHalf!==!!state.halfWalls){G.mixins.toggleWalls();wasHalf=!!state.halfWalls;}sceneTime=Number(state.time)||0;invalidate();syncControls();if(state.mode!=='walk')setStick(null);}
  function getProject(){return {engineSource:source,behavior,preview:{...state,time:Math.round(sceneTime*1000)/1000}};}
  function clear(){source=null;behavior={};invalidate();syncControls();}
  function setSource(record){source=record.engineSource;behavior=JSON.parse(JSON.stringify(record.behavior||{}));invalidate();}
  function behaviorCode(data){
    const b=data.behavior||{},list=[];
    if(b.pickable)list.push(`mixPickable(${Number(b.pickable.x)||0}, ${Number(b.pickable.y)||0}${b.pickable.batGrip?', '+JSON.stringify(b.pickable.batGrip):''})`);
    if(b.light?.enabled===false)list.push('base => { base.drawLight = undefined; base.drawLightSprite = undefined; }');
    else if(b.light)list.push(`mixLight(0x${(Number(b.light.color)>>>0).toString(16).padStart(8,'0')}, ${Number(b.light.dx)||0}, ${Number(b.light.dy)||0}, ${Math.max(1,Number(b.light.w)||192)}, ${Math.max(1,Number(b.light.h)||144)})`);
    if(b.bobbing)list.push(`mixBobbing(${Number(b.bobbing.fps)||8}, ${JSON.stringify(b.bobbing.values||[0])})`);
    if(b.flags!==undefined)list.push(`base => { base.flags = ${Number(b.flags)||0}; }`);
    if(b.autoLight===true)list.push('base => { base.flags |= EntityFlags.OnOff; }');
    if(b.autoLight===false)list.push('base => { base.flags &= ~EntityFlags.OnOff; }');
    if(b.order!==undefined)list.push(`mixOrder(${Number(b.order)||0})`);
    return list;
  }
  function exportCode(data,ordinary){
    const r=recordFor(data.engineSource),behaviorMixins=behaviorCode(data);
    if(!r){
      if(data.sprite?.sheet===0){const ref=`sprites.${data.sprite.name}`;return `export const ${data.varName} = registerMix(n(${JSON.stringify(data.strName)}),\n\tmixLightSprite(${data.sprite.animation?ref+'.frames[0]':ref}, WHITE, ${data.ox}, ${data.oy})${behaviorMixins.length?',\n\t'+behaviorMixins.join(',\n\t'):''}\n);`;}
      const extras=[...(data.extraCode||[]),...behaviorMixins,...(data.gameFunctions||[]).filter(f=>!EditorCore.functionBox(f)).map(f=>functionToCode(f))];
      let output=EditorCore.generate(data,extras);
      if(data.sprite?.kind==='spritesPalette')output=output.replaceAll('sprites.'+data.sprite.name,`{ color: sprites.${data.sprite.name}.sprites[${Math.max(0,Number(state.spriteIndex)||0)}], palettes: sprites.${data.sprite.name}.palettes }`);
      return output;
    }
    const variable=/^[A-Za-z_$][\w$]*$/.test(data.varName||'')?data.varName:'editedEntity';
    const id=data.strName===r.strName?data.strName+'-edited':data.strName;
    const type=r.engineSource.alias?r.engineSource.alias+'.type':String(r.engineSource.type);
    const mix=[`(base, options, worldState) => {\n\t\tentities[${type}].create(base, options, worldState);\n\t\tbase.colliders = undefined; base.collidersBounds = undefined;\n\t\tbase.walkablePlatformBounds = undefined; base.interactBounds = undefined;\n\t\tbase.itemTriggerBounds = undefined; base.triggerBounds = undefined; base.coverBounds = undefined;\n\t\tbase.flags &= ~(EntityFlags.CanCollideWith | EntityFlags.WalkablePlatform);\n\t}`];
    if(r.engineSource.composite){const c=r.engineSource.composite;mix[0]=`base => {\n\t\tconst parts = ${c.alias}(0, 0, ${c.variant}, false, false);\n\t\tbase.bounds = rect(${r.bounds.x}, ${r.bounds.y}, ${r.bounds.w}, ${r.bounds.h});\n\t\tbase.palettes = parts.flatMap(part => part.palettes || []);\n\t\tbase.draw = function(batch, options) { batch.save(); try { batch.translate(Math.floor(this.x * 32), Math.floor(this.y * 24 - this.z * 20)); for (const part of parts) if (part.draw) part.draw(batch, options); } finally { batch.restore(); } };\n\t\tbase.update = function(delta, time) { for (const part of parts) if (part.update) part.update(delta, time); return true; };\n\t}`;}
    const shapes=data.boxes.filter(b=>EditorCore.collisionTypes.has(b.type));
    if(shapes.length)mix.push('mixColliders(\n\t\t'+shapes.map(EditorCore.colliderCode).join(',\n\t\t')+'\n\t)');
    mix.push(...data.boxes.filter(b=>!EditorCore.collisionTypes.has(b.type)).map(EditorCore.regionCode).filter(Boolean));
    const dx=r.engineSource.baseOx-data.ox,dy=r.engineSource.baseOy-data.oy;
    if(dx||dy)mix.push(`base => {\n\t\tconst draw = base.draw, glow = base.drawLightSprite;\n\t\tif (draw) base.draw = function(batch, options) { batch.save(); try { batch.translate(${dx}, ${dy}); draw.call(this, batch, options); } finally { batch.restore(); } };\n\t\tif (glow) base.drawLightSprite = function(batch, options) { batch.save(); try { batch.translate(${dx}, ${dy}); glow.call(this, batch, options); } finally { batch.restore(); } };\n\t\tif (base.bounds) base.bounds = { ...base.bounds, x: base.bounds.x + ${dx}, y: base.bounds.y + ${dy} };\n\t}`);
    let importLine='';
    if(data.palette!==r.engineSource.basePalette&&r.engineSource.spriteRef&&r._primary.sprite?.palettes){
      const ref=r.engineSource.spriteRef;
      importLine=`import { createPalette as create${variable}Palette } from './mixins';\n`;
      mix.push(`base => {\n\t\tconst oldColors = ${ref}.palettes![${r.engineSource.basePalette}], palette = create${variable}Palette(${ref}.palettes![${data.palette}]), draw = base.draw;\n\t\tif (palette) (base.palettes || (base.palettes = [])).push(palette);\n\t\tif (draw) base.draw = function(batch, options) { const original = batch.drawSprite; batch.drawSprite = (sprite, color, old, x, y) => original.call(batch, sprite, color, old && old.colors === oldColors ? palette : old, x, y); try { draw.call(this, batch, options); } finally { batch.drawSprite = original; } };\n\t}`);
    }
    if(data.fps!==r.fps&&r._recipe?.name==='mixAnimation')mix.push(`base => { const update = base.update; if (update) base.update = function(delta, time) { return update.call(this, delta * ${data.fps/r.fps}, time * ${data.fps/r.fps}); }; }`);
    mix.push(...behaviorMixins,...(data.gameFunctions||[]).filter(f=>!EditorCore.functionBox(f)).map(f=>functionToCode(f)));
    return `${tr('// Добавьте после исходных объявлений объектов в entities.ts.')}\n${importLine}export const ${variable} = registerMix(n(${JSON.stringify(id)}),\n\t${mix.join(',\n\t')}\n);`;
  }
  function mutateBehavior(path,value){if(typeof saveState==='function')saveState();const parts=path.split('.');let object=behavior;for(const p of parts.slice(0,-1)){if(!object[p]||typeof object[p]!=='object')object[p]={};object=object[p];}object[parts.at(-1)]=value;if(behavior.pickable?.batGrip){behavior.pickable.batGrip.x=Number(behavior.pickable.batGrip.x)||0;behavior.pickable.batGrip.y=Number(behavior.pickable.batGrip.y)||0;}if(behavior.light&&behavior.light.enabled===undefined)behavior.light.enabled=true;invalidate();refreshEditor();syncControls();}
  function syncControls(){
    document.querySelectorAll('[data-preview]').forEach(input=>{const value=state[input.dataset.preview];if(input.type==='checkbox')input.checked=!!value;else input.value=value??'';});
    const b=behavior,rec=recordFor(source),e=rec?create(rec._factory):null;
    document.querySelectorAll('[data-behavior]').forEach(input=>{const path=input.dataset.behavior;let value=path.split('.').reduce((a,k)=>a?.[k],b);if(value===undefined&&path==='light.enabled')value=!!e?.drawLight;if(value===undefined&&path==='autoLight')value=!!(e?.flags&flags.OnOff);if(value===undefined&&path==='order')value=e?.order??0;if(input.type==='checkbox')input.checked=!!value;else if(input.type==='color')input.value='#'+((Number(value)||0xffffff00)>>>8).toString(16).padStart(6,'0');else input.value=value??'';});
    if($('entityFeatures'))$('entityFeatures').textContent=rec?rec.features.map(f=>({draw:tr('спрайт'),animation:tr('анимация'),light:tr('свет'),glow:tr('свечение'),hold:tr('можно взять'),bobbing:tr('покачивание'),platform:tr('платформа'),cover:tr('затенение')}[f]||f)).join(' · '):tr('Предпросмотр с игровыми mixins');
  }
  function init(){ready=true;if(!G.drawBat){document.querySelector('#previewMode option[value=bat]')?.remove();for(const input of document.querySelectorAll('[data-behavior^="pickable.batGrip"]'))input.closest('label').hidden=true;}lastFrame=performance.now();syncControls();
    document.querySelectorAll('[data-preview]').forEach(input=>{input.addEventListener('input',()=>{const value=input.type==='checkbox'?input.checked:input.type==='number'||input.type==='range'?Number(input.value):input.value;setState({[input.dataset.preview]:value,...(input.dataset.preview==='time'?{playing:false}:{})});if(input.dataset.preview==='mode'){fitView();if(value==='walk'&&matchMedia('(any-pointer:coarse)').matches)toast(tr('Двойное нажатие на область — правка, нажатие мимо — снова ходьба'));}});});
    document.querySelectorAll('[data-behavior]').forEach(input=>{input.addEventListener('change',()=>{const path=input.dataset.behavior;let value=input.type==='checkbox'?input.checked:input.type==='color'?((parseInt(input.value.slice(1),16)*256+255)>>>0):input.value===''?0:Number(input.value);mutateBehavior(path,value);});});
    $('previewReset')?.addEventListener('click',()=>{setState({time:0});player.x=-52;player.y=24;player.right=null;fitView();});
    $('previewStep')?.addEventListener('click',()=>setState({time:sceneTime+1/(currentData()?.fps||8),playing:false}));
    $('addPickable')?.addEventListener('click',()=>{mutateBehavior('pickable',(typeof knownPickable==='function'&&knownPickable())||{x:30,y:45,batGrip:null});syncControls();});
    $('addPreviewLight')?.addEventListener('click',()=>{mutateBehavior('light',{enabled:true,color:0xffc36eff,dx:0,dy:0,w:192,h:144});syncControls();});
    document.addEventListener('keydown',e=>{if(state.mode!=='walk'||e.target.closest('input,textarea,select,[contenteditable=true]'))return;const key=e.key.length===1?e.key.toLowerCase():e.key;if(['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(key)){keys.add(key);e.preventDefault();e.stopImmediatePropagation();}},true);
    document.addEventListener('keyup',e=>keys.delete(e.key.length===1?e.key.toLowerCase():e.key));window.addEventListener('blur',()=>{keys.clear();setStick(null);});
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])canvas.parentElement.addEventListener(type,touchStick,true);
    raf=requestAnimationFrame(tick);
  }
  global.LivePreview={available:true,thumbnail,catalog,snapshot,spriteInfo,expression,recordFor,primarySetup,create,features,CanvasBatch,render,bounds,getProject,setProject,clear,setSource,setState,syncControls,invalidate,init,exportCode,background:()=>{const k=1-.53*Number(state.night),ink=ui('ink');return `rgb(${[1,3,5].map(i=>Math.round(parseInt(ink.slice(i,i+2),16)*k)).join()})`;},get state(){return state;},get behavior(){return behavior;},get entity(){return entity;},get player(){return player;},get error(){return runtimeError;},get time(){return sceneTime;},get source(){return source;}};
})(window);
