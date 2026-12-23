/* Оформление под проект: название, логотип, иконка и цвета из файлов игры.
 * Для игры с логотипом STOCK_LOGO остаётся ручная тема «Каменный город» из editor.css. */
(function(root) {
  'use strict';
  const DEFAULTS={
    ink:'#1f1d1a',well:'#151310',panel:'#2b2823',raised:'#3a352e',mortar:'#4c453c',ridge:'#665e52',stone:'#8e8b7c',lime:'#cbbfa7',
    text:'#ede4d2',muted:'#b0a692',apple:'#aad631','apple-dark':'#688d03','apple-hover':'#bbe545',sheen:'#edf857',ivy:'#667858','ivy-dark':'#2d382c',spark:'#ffd900',floor:'#24211c'
  };
  const NEUTRALS=['ink','well','panel','raised','mortar','ridge','stone','lime','text','muted','floor'];
  // Пути от корня проекта, лучшие первыми.
  const LOGOS=['assets/images/logo-large.png','assets/images/logo.png','assets/images/logo.svg','public/images/logo-240.png','public/images/logo.png','public/images/logo.svg','public/logo.svg','public/logo.png','assets/logo.svg','assets/logo.png','logo.svg','logo.png'];
  const ICONS=['favicons/favicon-194x194.png','favicons/android-chrome-192x192.png','favicons/apple-touch-icon.png','favicons/favicon-32x32.png','favicons/favicon.ico','public/favicon.svg','public/favicon.png','public/favicon.ico','favicon.svg','favicon.png','favicon.ico'];
  const TITLES=[['favicons/manifest.json','name'],['public/manifest.json','name'],['package.json','name']];
  const SOURCES=['packages/game-core/src','src/ts','src']; // Где у игры лежит generated/sprites.ts.
  const THEME_FILE='editor-theme.json';
  const STOCK_LOGO='7c0ab7173052b4e837d8bcf4ca0d33a6f89b1bc218abfe3b4e6d98ff08c8d9d9'; // SHA-256 логотипа, под который нарисован «Каменный город».

  /* ---------- OKLCH ---------- */
  const lin=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4, gam=v=>v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055;
  function toLch(r,g,b) {
    r=lin(r/255);g=lin(g/255);b=lin(b/255);
    const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
    const A=1.9779984951*l-2.428592205*m+.4505937099*s,B=.0259040371*l+.7827717662*m-.808675766*s;
    return [.2104542553*l+.793617785*m-.0040720468*s,Math.hypot(A,B),(Math.atan2(B,A)*180/Math.PI+360)%360];
  }
  function toRgb(L,C,H) {
    const A=C*Math.cos(H*Math.PI/180),B=C*Math.sin(H*Math.PI/180);
    const l=(L+.3963377774*A+.2158037573*B)**3,m=(L-.1055613458*A-.0638541728*B)**3,s=(L-.0894841775*A-1.291485548*B)**3;
    return [4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s];
  }
  // Цвет с заданной светлотой; насыщенность убавляется, пока он не попадёт в sRGB.
  function hex(L,C,H) {
    let rgb=toRgb(L,C,H);
    while(C>0&&rgb.some(v=>v<-.0005||v>1.0005)) {C=Math.max(0,C-.004);rgb=toRgb(L,C,H);}
    return '#'+rgb.map(v=>Math.round(255*gam(Math.min(1,Math.max(0,v)))).toString(16).padStart(2,'0')).join('');
  }
  const parse=color=>/^#[0-9a-f]{6}$/i.test(color||'')?[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)):null;
  const lchOf=color=>toLch(...parse(color));
  function contrast(a,b) {const y=c=>{const [r,g,l]=parse(c).map(v=>lin(v/255));return .2126*r+.7152*g+.0722*l;};const x=y(a),z=y(b);return (Math.max(x,z)+.05)/(Math.min(x,z)+.05);}
  const apart=(a,b)=>Math.abs((a-b+540)%360-180);

  /* ---------- Цвета логотипа ---------- */
  function analyse(data) {
    const vivid=new Array(36).fill(0),colors=new Set(),step=Math.max(1,Math.floor(data.length/4/60000))*4;
    let solid=0,soft=0,nx=0,ny=0,neutral=0,weight=0;
    for(let i=0;i<data.length;i+=step) {
      const a=data[i+3];if(a<16) continue;
      if(a<240) {soft++;continue;}
      solid++;if(colors.size<2000) colors.add(data[i]<<16|data[i+1]<<8|data[i+2]);
      const [L,C,H]=toLch(data[i],data[i+1],data[i+2]);
      if(C>.09&&L>.3) {vivid[Math.floor(H/10)%36]+=C**1.5;weight+=C**1.5;}
      else if(L>.12&&L<.97&&C>.006) {nx+=C*Math.cos(H*Math.PI/180);ny+=C*Math.sin(H*Math.PI/180);neutral++;}
    }
    if(!solid) return null;
    const smooth=vivid.map((v,i)=>v+.6*(vivid[(i+1)%36]+vivid[(i+35)%36]));
    const best=allowed=>{let at=-1;for(let i=0;i<36;i++) if(allowed(i)&&(at<0||smooth[i]>smooth[at])) at=i;return at;};
    const hue=i=>{let x=0,y=0;for(const d of [-1,0,1]) {const h=((i+d+36)%36*10+5)*Math.PI/180,v=vivid[(i+d+36)%36];x+=v*Math.cos(h);y+=v*Math.sin(h);}return (Math.atan2(y,x)*180/Math.PI+360)%360;};
    const main=weight>solid*.0004?best(()=>true):-1,accent=main<0?null:hue(main);
    const next=main<0?-1:best(i=>apart(i*10+5,accent)>=50),second=next>=0&&smooth[next]>smooth[main]*.12?hue(next):null;
    return {accent,second,base:neutral>solid*.15&&Math.hypot(nx,ny)>1e-4?(Math.atan2(ny,nx)*180/Math.PI+360)%360:null,
      pixel:soft<solid*.03&&colors.size<400};
  }
  function buildColors({accent,second=null,base=null}) {
    const tone=base??second??accent,out={};
    // Красноватый второй цвет сделал бы включённые кнопки похожими на «Удалить».
    const ivy=second===null||apart(second,25)<45?accent:second;
    // Светлота взята из основной темы, поэтому контраст текста не зависит от цвета проекта.
    for(const key of NEUTRALS) {const [L,C]=lchOf(DEFAULTS[key]);out[key]=hex(L,base===null?Math.max(C,.026):Math.max(C,.016),tone);}
    out.apple=hex(.81,.19,accent);out['apple-hover']=hex(.86,.17,accent);out['apple-dark']=hex(.55,.15,accent);out.sheen=hex(.94,.12,accent);
    out.ivy=hex(.55,.055,ivy);out['ivy-dark']=hex(.32,.035,ivy);
    out.spark=apart(accent,98)<30?hex(.88,.13,210):DEFAULTS.spark;
    return out;
  }
  // images: пиксели логотипа и иконки; custom: colors из editor-theme.json.
  function themeFrom(images,custom={}) {
    const seen=images.map(analyse).filter(Boolean),main=seen.find(v=>v.accent!==null);
    const own=key=>parse(custom[key])?lchOf(custom[key])[2]:null;
    const accent=own('accent')??main?.accent??null,base=own('base')??seen[0]?.base??null;
    const colors=accent===null&&base===null?{...DEFAULTS}:buildColors({accent:accent??lchOf(DEFAULTS.apple)[2],second:own('accent')===null?main?.second??null:null,base});
    for(const key of Object.keys(DEFAULTS)) if(parse(custom[key])) colors[key]=custom[key].toLowerCase();
    return {colors,pixel:typeof custom.pixel==='boolean'?custom.pixel:seen[0]?.pixel??true};
  }

  /* ---------- Поиск файлов проекта ---------- */
  const isImage=p=>typeof p==='string'&&/\.(png|svg|webp|jpe?g|gif|ico)$/i.test(p)&&!/(^|[\\/])\.\.([\\/]|$)|^[\\/]|:/.test(p);
  const slug=text=>String(text||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'')||'project';
  // has(path) → есть ли файл; json(path) → разобранный JSON или null.
  function describe(has,json,folder) {
    const theme=(has(THEME_FILE)&&json(THEME_FILE))||{},text=v=>typeof v==='string'&&v.trim()&&!/^</.test(v.trim())?v.trim().slice(0,60):'';
    const find=(own,list)=>isImage(own)&&has(own)?own:list.find(has)||null;
    let title=text(theme.title);
    for(const [file,key] of TITLES) {if(title) break;if(has(file)) title=text(json(file)?.[key]);}
    title=title||text(folder)||(root.tr?root.tr('Проект'):'Проект');
    return {id:slug(title),title,folder:text(folder)||title,logo:find(theme.logo,LOGOS),icon:find(theme.icon,ICONS),colors:theme.colors&&typeof theme.colors==='object'?theme.colors:{}};
  }
  const candidates=[...new Set([THEME_FILE,...TITLES.map(t=>t[0]),...LOGOS,...ICONS])];

  const api={DEFAULTS,SOURCES,STOCK_LOGO,candidates,THEME_FILE,describe,analyse,buildColors,themeFrom,contrast,isImage,colors:{...DEFAULTS},info:null};
  if(typeof module!=='undefined'&&module.exports) {module.exports=api;return;}

  /* ---------- Применение на странице ---------- */
  // Черновики и настройки прежних версий переходят на новые ключи.
  try {
    for(const key of Object.keys(localStorage)) {
      const next=key.replace(/^(?!pony-)[a-z]+-town-(?=collision-editor-v2|editor-)/,'pony-town-sprite-');if(next===key) continue;
      const value=localStorage.getItem(key);localStorage.removeItem(key);
      try {localStorage.setItem(next,value);} catch(e) {localStorage.setItem(key,value);}
    }
  } catch(e) {/* Хранилище недоступно: сохранение только в JSON. */}
  const cacheKey='pony-town-sprite-editor-theme',choiceKey='pony-town-sprite-editor-style',original={};
  const store={get(k){try{return localStorage.getItem(k);}catch(e){return null;}},set(k,v){try{v===null?localStorage.removeItem(k):localStorage.setItem(k,v);}catch(e){}}};
  let active=null; // {title,logo,icon,colors,pixel}; без colors остаётся «Каменный город», null — проекта нет
  function paint(theme) {
    const style=document.documentElement.style;
    api.colors={...DEFAULTS,...theme?.colors};
    for(const [key,value] of Object.entries(api.colors)) theme?style.setProperty('--'+key,value):style.removeProperty('--'+key);
    if(theme) style.setProperty('--chevron',`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 9 9' shape-rendering='crispEdges'%3E%3Cpath fill='${encodeURIComponent(api.colors.muted)}' d='M0 2h2v1h-2zM7 2h2v1h-2zM1 3h2v1h-2zM6 3h2v1h-2zM2 4h2v1h-2zM5 4h2v1h-2zM3 5h3v1h-3zM4 6h1v1h-1z'/%3E%3C/svg%3E")`);
    else style.removeProperty('--chevron');
    document.documentElement.dataset.style=theme&&!theme.pixel?'smooth':'pixel';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content',api.colors.ink);
  }
  function brand(theme) {
    const logo=document.querySelector('.logo'),icon=document.querySelector('.brand img'),link=document.querySelector('link[rel=icon]');if(!logo||!icon) return;
    if(!original.logo) Object.assign(original,{logo:logo.innerHTML,icon:icon.getAttribute('src'),title:document.title});
    const title=theme?.title||original.title;
    document.title=theme?title+' — Visual Entity & Collision Editor':original.title;
    link.removeAttribute('type');link.href=icon.src=theme?.icon||theme?.logo||original.icon;icon.alt=title;
    if(!theme) {logo.innerHTML=original.logo;return;}
    const name=()=>{const span=document.createElement('span');span.className='logo-text';span.textContent=title;logo.replaceChildren(span);};
    if(!theme.logo) {name();return;}
    const image=new Image();image.alt=root.tr`${title}: редактор объектов и коллизий`;image.onerror=name;
    image.onload=()=>{
      const w=image.naturalWidth||300,h=image.naturalHeight||90,fit=Math.min(328/w,94/h),scale=theme.pixel&&fit>=1?Math.floor(fit):Math.min(fit,fit>=1?1.5:fit);
      image.width=Math.max(1,Math.round(w*scale));image.height=Math.max(1,Math.round(h*scale));
    };
    image.src=theme.logo;logo.replaceChildren(image);
  }
  async function pixels(url) {
    if(!url) return null;
    try {
      const image=new Image();image.src=url;await image.decode();
      const w=image.naturalWidth||256,h=image.naturalHeight||256,k=Math.min(1,512/Math.max(w,h)),c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));const x=c.getContext('2d',{willReadFrequently:true});x.imageSmoothingEnabled=k<1;x.drawImage(image,0,0,c.width,c.height);
      return x.getImageData(0,0,c.width,c.height).data;
    } catch(e) {return null;}
  }
  const wanted=()=>store.get(choiceKey)!=='stone';
  // Выбор стиля меняет только цвета: название и логотип всегда от открытого проекта.
  function show() {paint(wanted()&&active?.colors?active:null);brand(active);document.dispatchEvent(new Event('projecttheme'));}
  // info: ответ describe() с адресами вместо путей; builtin — игра с логотипом STOCK_LOGO.
  async function use(info,remember=false) {
    api.info=info;
    if(!info) active=null;
    else if(info.builtin) active={title:info.title,logo:info.logo,icon:info.icon,colors:null,pixel:true};
    else active={title:info.title,logo:info.logo,icon:info.icon,...themeFrom((await Promise.all([pixels(info.logo),pixels(info.icon)])).filter(Boolean),info.colors)};
    if(remember) store.set(cacheKey,active?JSON.stringify(active):null);
    show();
  }
  Object.assign(api,{use,choice:()=>wanted()?'project':'stone',choose(value){store.set(choiceKey,value==='stone'?'stone':null);show();}});
  root.ProjectTheme=api;
  // Тема прошлого запуска ставится до первой отрисовки, чтобы страница не мигала.
  try {active=JSON.parse(store.get(cacheKey));} catch(e) {active=null;}
  if(active) {if(wanted()&&active.colors) paint(active);document.addEventListener('DOMContentLoaded',()=>brand(active));}
})(typeof globalThis!=='undefined'?globalThis:this);
