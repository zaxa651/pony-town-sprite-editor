'use strict';

/* =========================================================
   DOM
========================================================= */

const $ = id => document.getElementById(id);

const canvas = $('canvas');
const ctx = canvas.getContext('2d');


/* =========================================================
   PROJECT DATA
========================================================= */

let sprites = [];
let sprites2 = [];

let exportsMap = [];

let palettes = []; // Array of Uint32Array
let globalColors = []; // Array of hex strings or numbers

let img1 = null;
let img2 = null;
let img2a = null;

let img2Pixels = null; // ImageData
let img2aPixels = null; // ImageData
let imageLoadVersion = 0;

let selectedSprite = null;
let selectedBox = null;

let zoom = 3;

let panX = 0;
let panY = 0;

let dragging = null;
let space = false;

let mouseWorld = {
  x:0,
  y:0
};


/* =========================================================
   COLLISION DATA
========================================================= */

let gameFunctions = [];
let nextFunctionId = 1;

const GAME_FUNCTIONS = {
  mixPickable:{label:'mixPickable',tip:tr('Добавляет координаты зоны, в которой предмет считается доступным для поднятия/взаимодействия.'),fields:['x','y']},
  mixTrigger:{label:'mixTrigger',tip:tr('Зона триггера: входные координаты в пикселях; движок делит X/W на 32, Y/H на 24.'),fields:['tileX','tileY','tileW','tileH','tall']},
  mixColliderRect:{label:'mixColliderRect',tip:tr('Прямоугольный коллайдер с параметрами tall и exact.'),fields:['x','y','w','h','tall','exact']},
  mixColliderRounded:{label:'mixColliderRounded',tip:tr('Скруглённый коллайдер из нескольких прямоугольных сегментов; stepsCount выбирает степень скругления.'),fields:['x','y','w','h','stepsCount','tall']},
  mixColliders:{label:'mixColliders',tip:tr('Применяет список произвольных Collider и вычисляет общие bounds.'),fields:[]},
  taperColliderSE:{label:'taperColliderSE',tip:tr('Скошенный коллайдер с постепенным сужением к юго-востоку.'),fields:['x','y','w','h','tall']},
  taperColliderSW:{label:'taperColliderSW',tip:tr('Скошенный коллайдер с постепенным сужением к юго-западу.'),fields:['x','y','w','h','tall']},
  taperColliderNW:{label:'taperColliderNW',tip:tr('Скошенный коллайдер с постепенным сужением к северо-западу.'),fields:['x','y','w','h','tall']},
  taperColliderNE:{label:'taperColliderNE',tip:tr('Скошенный коллайдер с постепенным сужением к северо-востоку.'),fields:['x','y','w','h','tall']},
  skewColliderNW:{label:'skewColliderNW',tip:tr('Сдвигает горизонтальные полосы коллайдера в сторону NW.'),fields:['x','y','w','h','tall']},
  skewColliderNE:{label:'skewColliderNE',tip:tr('Сдвигает горизонтальные полосы коллайдера в сторону NE.'),fields:['x','y','w','h','tall']},
  triangleColliderNW:{label:'triangleColliderNW',tip:tr('Генерирует треугольную форму в направлении NW.'),fields:['x','y','w','h','tall']},
  triangleColliderNE:{label:'triangleColliderNE',tip:tr('Генерирует треугольную форму в направлении NE.'),fields:['x','y','w','h','tall']},
  mixInteract:{label:'mixInteract',tip:tr('Делает entity интерактивной и задаёт прямоугольную область и дальность.'),fields:['x','y','w','h','interactRange']},
  mixInteractAt:{label:'mixInteractAt',tip:tr('Делает entity интерактивной, используя только interactRange.'),fields:['interactRange']},
  mixItemTrigger:{label:'mixItemTrigger',tip:tr('Создаёт область триггера предмета; type определяет тип.'),fields:['x','y','w','h','type']},
  mixMinimap:{label:'mixMinimap',tip:tr('Добавляет entity на мини-карту: цвет, Rect и порядок.'),fields:['color','rectX','rectY','rectW','rectH','order']},
  mixAnimation:{label:'mixAnimation',tip:tr('Покадровая анимация с FPS, repeat, animations, lightSprite и flipped.'),fields:['anim','fps','dx','dy','options']},
  mixDrawWindow:{label:'mixDrawWindow',tip:tr('Специальная отрисовка окон с прямоугольной световой заливкой.'),fields:['sprite','dx','dy','paletteIndex','padLeft','padTop','padRight','padBottom']},
  mixDrawSeasonal:{label:'mixDrawSeasonal',tip:tr('Меняет sprite, смещение и palette по сезону.'),fields:['summerSprite','summerDx','summerDy','summerPalette']},
  mixDrawDirectionSign:{label:'mixDrawDirectionSign',tip:tr('Отрисовка указателя с табличками по четырём направлениям.'),fields:[]},
  mixDrawRain:{label:'mixDrawRain',tip:tr('Отрисовывает дождь.'),fields:[]},
  mixDrawShadow:{label:'mixDrawShadow',tip:tr('Отрисовывает только тень entity.'),fields:['sprite','dx','dy','shadowColor']},
  mixBobbing:{label:'mixBobbing',tip:tr('Добавляет покачивание/подпрыгивание.'),fields:['bobsFps','bobs']},
  mixDrawWall:{label:'mixDrawWall',tip:tr('Отрисовывает полную или половинчатую стену.'),fields:['fullSprite','halfSprite','dx','dy','dy2']},
  mixWalkablePlatform:{label:'mixWalkablePlatform',tip:tr('Создаёт область, по которой можно ходить.'),fields:['x','y','w','h']},
  mixDrawSpider:{label:'mixDrawSpider',tip:tr('Подвешенный объект с нитью и синусоидальным покачиванием.'),fields:['sprite','dx','dy']},
  mixLight:{label:'mixLight',tip:tr('Создаёт динамическую область освещения.'),fields:['color','dx','dy','w','h']},
  mixLightSprite:{label:'mixLightSprite',tip:tr('Добавляет светящийся sprite.'),fields:['sprite','color','dx','dy']}
};

let boxes = [
  {
    id:'collider1',
    type:'colliderRect',
    x:-37,
    y:-3,
    w:75,
    h:8,
    tall:true,
    exact:false
  },

  {
    id:'walkable1',
    type:'walkable',
    x:-35,
    y:-24,
    w:75,
    h:30
  }
];


/* =========================================================
   UNDO / REDO
========================================================= */

let history = [];
let future = [];

let historyLock = false;

function saveState(){
  if(historyLock) return;
  const state = makeState();
  if(history.length && history[history.length - 1] === state){
    return;
  }
  history.push(state);
  if(history.length > 100){
    history.shift();
  }
  future = [];
}

function undo(){
  if(!history.length) return;
  future.push(makeState());
  const state = history.pop();
  restoreState(state);
}

function redo(){
  if(!future.length) return;
  history.push(makeState());
  const state = future.pop();
  restoreState(state);
}


/* =========================================================
   SPRITE CACHE
========================================================= */

let cachedSpriteCanvas = null;
let lastRenderedSpriteKey = '';

function invalidateSpriteCache(){
  cachedSpriteCanvas = null;
  lastRenderedSpriteKey = '';
}

function spriteCacheKey(s, paletteIndex){
  if(!s) return '';
  return [
    s.name,
    s.sheet,
    s.index,
    s.kind,
    paletteIndex,
    JSON.stringify(s.paletteIds || []),
    s.shadowIndex == null ? '' : s.shadowIndex,
    JSON.stringify(s.animation || []),
    imageLoadVersion
  ].join('|');
}


/* =========================================================
   HEX SPRITE DECODER
========================================================= */

function decodeSprites(hex){
  const out = [
    {
      x:0,
      y:0,
      w:0,
      h:0,
      ox:0,
      oy:0,
      type:0
    }
  ];

  if(!hex) return out;

  hex = hex
    .replace(/[^0-9a-f]/gi,'')
    .toLowerCase();

  if(hex.length % 2){
    hex = hex.slice(0,-1);
  }

  const bytes = new Uint8Array(hex.length / 2);

  for(let i=0;i<bytes.length;i++){
    bytes[i] = parseInt(
      hex.slice(i * 2, i * 2 + 2),
      16
    );
  }

  let bit = 0;

  const read = n => {
    let value = 0;
    for(let i=0;i<n;i++){
      const byteIndex = bit >> 3;
      if(byteIndex >= bytes.length){
        return value;
      }
      const shift = 7 - (bit & 7);
      value =
        (value << 1) |
        ((bytes[byteIndex] >> shift) & 1);
      bit++;
    }
    return value;
  };


  // Sprite records are 64 bits: 12 + 12 + 9 + 9 + 8 + 8 + 6.
  // The old 54-bit guard was catastrophic: it started the next record
  // ten bits too early, producing bogus w/h and eventually undefined
  // sprites. Hence the x:3873 / w:0 junk seen in the console.
  while(bit + 64 <= bytes.length * 8){
    out.push({
      x: read(12),
      y: read(12),
      w: read(9),
      h: read(9),
      ox: read(8),
      oy: read(8),
      type: read(6)
    });
  }

  return out;
}


/* =========================================================
   PALETTE PARSING
========================================================= */

// Исправлено: парсим цвета в формате RRGGBB / RRGGBBAA вместо AARRGGBB
function parseColorString(str) {
  // Exactly the same representation as parseSpriteColor() from the game:
  // 6 hex digits -> RRGGBBFF, 8 hex digits -> RRGGBBAA, "0" -> 0.
  if(str === '0') return 0;
  if(!/^[0-9a-f]+$/i.test(str)) return 0;
  if(str.length === 6) return ((parseInt(str, 16) << 8) | 0xff) >>> 0;
  if(str.length === 8) return parseInt(str, 16) >>> 0;
  return 0;
}

function extractBalancedArray(text, openIndex){
  if(openIndex < 0 || text[openIndex] !== '[') return null;
  let depth = 0;
  let quote = null;
  let escaped = false;
  for(let i=openIndex;i<text.length;i++){
    const ch = text[i];
    if(quote){
      if(escaped) escaped = false;
      else if(ch === '\\') escaped = true;
      else if(ch === quote) quote = null;
      continue;
    }
    if(ch === '"' || ch === "'") { quote = ch; continue; }
    if(ch === '[') depth++;
    else if(ch === ']'){
      depth--;
      if(depth === 0) return text.slice(openIndex, i + 1);
    }
  }
  return null;
}

function parsePalettes(text){
  palettes = [];
  const colorMatch = text.match(/createPalettes\(\s*['"]([^'"]+)['"]\s*,/);
  if(!colorMatch){
    console.warn('createPalettes() not found');
    return;
  }

  const rawColors = colorMatch[1].trim().split(/\s+/).map(parseColorString);
  const arrayStart = text.indexOf('[', colorMatch.index + colorMatch[0].length);
  const arrayText = extractBalancedArray(text, arrayStart);
  if(!arrayText) return;

  try{
    const paletteIndices = JSON.parse(arrayText.replace(/,\s*([\]\}])/g, '$1'));
    if(!Array.isArray(paletteIndices)) return;
    palettes = paletteIndices.map(indices => {
      const result = new Uint32Array(Array.isArray(indices) ? indices.length : 0);
      for(let i=0;i<result.length;i++){
        const idx = Number(indices[i]);
        result[i] = Number.isInteger(idx) && idx >= 0 && idx < rawColors.length ? rawColors[idx] : 0;
      }
      return result;
    });
  }catch(err){
    console.error('Failed to parse palettes:', err);
  }
}


/* =========================================================
   IMAGE PIXEL DATA
========================================================= */

function rebuildImagePixelData(){
  img2Pixels = null;
  img2aPixels = null;

  if(img2){
    try{
      const c = document.createElement('canvas');
      c.width = img2.naturalWidth || img2.width;
      c.height = img2.naturalHeight || img2.height;
      const cctx = c.getContext('2d',{ willReadFrequently:true });
      cctx.imageSmoothingEnabled = false;
      cctx.drawImage(img2,0,0);
      img2Pixels = {
        width:c.width,
        height:c.height,
        data:cctx.getImageData(0,0,c.width,c.height).data
      };
    }catch(err){
      console.error('Cannot read pony2.png', err);
    }
  }

  if(img2a){
    try{
      const c = document.createElement('canvas');
      c.width = img2a.naturalWidth || img2a.width;
      c.height = img2a.naturalHeight || img2a.height;
      const cctx = c.getContext('2d',{ willReadFrequently:true });
      cctx.imageSmoothingEnabled = false;
      cctx.drawImage(img2a,0,0);
      img2aPixels = {
        width:c.width,
        height:c.height,
        data:cctx.getImageData(0,0,c.width,c.height).data
      };
    }catch(err){
      console.error('Cannot read pony2a.png', err);
    }
  }
}


/* =========================================================
   SPRITE DATA
========================================================= */

function getSpriteData(s){
  if(!s) return null;
  if(s.runtimeRef || s.kind==='runtime') return window.LivePreview?.spriteInfo(s);
  if(s.sheet === 1){
    return sprites2[s.index] || null;
  }
  return sprites[s.index] || null;
}


/* =========================================================
   SPRITE RENDERING — SHEET 1 (Normal)
========================================================= */

function renderNormalSprite(s, sp){
  // A broken export/index must never take down the whole sprite list.
  // This used to be the source of: "Cannot read properties of undefined (reading 'x')".
  if(!img1 || !sp) return null;

  const x = Number(sp.x);
  const y = Number(sp.y);
  const w = Number(sp.w);
  const h = Number(sp.h);
  if(!Number.isFinite(x) || !Number.isFinite(y) ||
     !Number.isFinite(w) || !Number.isFinite(h) ||
     x < 0 || y < 0 || w <= 0 || h <= 0) return null;

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const cx = c.getContext('2d');
  if(!cx) return null;
  cx.imageSmoothingEnabled = false;
  cx.drawImage(img1, x, y, w, h, 0, 0, w, h);

  // Game code draws: x + s.ox, y + s.oy. The editor's draw() uses
  // `dx = anchor - meta.ox`, therefore meta.ox/meta.oy are the inverse
  // of the engine offsets. Without this, every normal sprite is mirrored
  // around the anchor in placement terms (and negative offsets become wrong).
  c._spriteMeta = {
    w,
    h,
    ox: -(Number(sp.ox) || 0),
    oy: -(Number(sp.oy) || 0)
  };
  return c;
}

/*
 * pony2 / pony2a are NOT two color+alpha images.
 * They are one packed indexed atlas split across channels.
 *
 * createSpriteSheet() writes:
 *   layer 0 -> pony2.R
 *   layer 1 -> pony2.G
 *   layer 2 -> pony2.B
 *   layer 3 -> pony2a.R
 *
 * spriteType() encodes that layer into the 6-bit sprite.type:
 *   shade=false: type = 3 + layer  => 3,4,5,6
 *   shade=true:  type 0/1/2 -> layers 0/2/3; G stores the shade.
 *
 * Therefore the channel MUST be selected from type. Reading pony2.R for
 * every sprite makes packed sprites display their neighbour's pixels.
 */
function getPackedChannel(sp){
  const type = Number(sp?.type);
  const layer = type < 3 ? [0,2,3][type] : type - 3;
  if(!Number.isInteger(layer) || layer < 0 || layer > 3) return null;
  return { source:layer===3?img2aPixels:img2Pixels, channel:layer===3?0:layer, label:layer===3?'pony2a.R':`pony2.${'RGB'[layer]}` };
}

function getPixelPackedIndex(packed, x, y){
  if(!packed || !packed.source) return 0;
  const src = packed.source;
  if(x < 0 || y < 0 || x >= src.width || y >= src.height) return 0;
  const i = (y * src.width + x) * 4;
  return src.data[i + packed.channel];
}

function renderColorSprite(sp, palette){
  if(!palette || !sp || sp.w <= 0 || sp.h <= 0) return null;

  const packed = getPackedChannel(sp);
  if(!packed || !packed.source){
    console.warn('[editor] Unknown packed sprite type/source', {
      type: sp.type, x: sp.x, y: sp.y, w: sp.w, h: sp.h
    });
    return null;
  }

  const c = document.createElement('canvas');
  c.width = sp.w;
  c.height = sp.h;
  const cx = c.getContext('2d', {willReadFrequently:true});
  if(!cx) return null;

  const out = cx.createImageData(sp.w, sp.h);
  const dst = out.data;

  for(let y=0; y<sp.h; y++){
    for(let x=0; x<sp.w; x++){
      const sx = Number(sp.x) + x;
      const sy = Number(sp.y) + y;
      const di = (y * sp.w + x) * 4;

      const index = getPixelPackedIndex(packed, sx, sy);
      if(index >= palette.length) continue;

      // The packed atlas stores PALETTE INDICES only.
      // pony2a.R is NOT an alpha mask. Alpha comes solely from the palette
      // color (RRGGBBAA), exactly like the game's palette lookup.
      const color = palette[index] >>> 0;
      const shade = sp.type < 3 && img2Pixels ? img2Pixels.data[(sy * img2Pixels.width + sx) * 4 + 1] / 255 : 1;
      dst[di]   = Math.round(((color >>> 24) & 255) * shade);
      dst[di+1] = Math.round(((color >>> 16) & 255) * shade);
      dst[di+2] = Math.round(((color >>> 8) & 255) * shade);
      dst[di+3] = color & 255;
    }
  }

  cx.putImageData(out, 0, 0);
  c._packedSource = packed.label;
  c._spriteMeta = { w: sp.w, h: sp.h, ox: -(Number(sp.ox) || 0), oy: -(Number(sp.oy) || 0) };
  return c;
}

function renderPackedFallback(sp){
  // pony2.png is an INDEXED atlas: its pixel values are palette indices
  // (stored in R), not real colors. Drawing it directly (as this function
  // used to do) produces garbage/noise wherever a palette lookup failed
  // (e.g. missing/out-of-range palette id), which looked like small extra
  // junk drawn on top of sprites. Instead we return a blank transparent
  // placeholder and log why, so a missing palette is silent/obvious rather
  // than rendering noise.
  if(!sp) return null;
  console.warn('No palette available for sprite, skipping raw fallback render', sp);
  const c = document.createElement('canvas');
  c.width = Math.max(1, sp.w || 1);
  c.height = Math.max(1, sp.h || 1);
  c._spriteMeta = { w: c.width, h: c.height, ox: -(Number(sp.ox) || 0), oy: -(Number(sp.oy) || 0) };
  return c;
}

function getPaletteForSprite(s, slot=0){
  const ids = s && Array.isArray(s.paletteIds) && s.paletteIds.length ? s.paletteIds : null;
  if(ids){
    const actual = ids[Math.max(0, Math.min(ids.length - 1, slot))];
    return palettes[actual] || null;
  }
  return palettes[Math.max(0, slot)] || null;
}

function composeLayers(layers){
  // The engine places every sprite at (x + sprite.ox, y + sprite.oy).
  // Keep exactly that convention here. The previous version SUBTRACTED
  // ox/oy, which made layered sprites drift apart and clip.
  const valid = layers.filter(l =>
    l && l.sprite && l.canvas &&
    Number.isFinite(Number(l.x)) && Number.isFinite(Number(l.y))
  );
  if(!valid.length) return null;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  for(const l of valid){
    const sp = l.sprite;
    const ox = Number(sp.ox) || 0;
    const oy = Number(sp.oy) || 0;
    const x = Number(l.x) || 0;
    const y = Number(l.y) || 0;

    minX = Math.min(minX, x + ox);
    minY = Math.min(minY, y + oy);
    maxX = Math.max(maxX, x + ox + l.canvas.width);
    maxY = Math.max(maxY, y + oy + l.canvas.height);
  }

  minX = Math.floor(minX);
  minY = Math.floor(minY);
  maxX = Math.ceil(maxX);
  maxY = Math.ceil(maxY);

  const c = document.createElement('canvas');
  c.width = Math.max(1, maxX - minX);
  c.height = Math.max(1, maxY - minY);

  const dctx = c.getContext('2d');
  if(!dctx) return null;
  dctx.imageSmoothingEnabled = false;

  for(const l of valid){
    const sp = l.sprite;
    const ox = Number(sp.ox) || 0;
    const oy = Number(sp.oy) || 0;
    const x = Number(l.x) || 0;
    const y = Number(l.y) || 0;
    dctx.drawImage(l.canvas, x + ox - minX, y + oy - minY);
  }

  // draw() uses dx = anchor - meta.ox, so this meta value is deliberately
  // negative: anchor - (-minX) = anchor + minX.
  c._spriteMeta = {
    w: c.width,
    h: c.height,
    ox: -minX,
    oy: -minY
  };
  return c;
}

function composeSpriteCanvas(s, paletteSlot=0){
  if(!s) return null;

  // Normal atlas sprite / normal animation.
  if(s.sheet === 0){
    const index = Array.isArray(s.animation) ? s.animation[0] : s.index;
    const sp = sprites[index];
    if(!sp){
      console.warn('[editor] Missing normal sprite record', {
        name: s.name, index, spritesLength: sprites.length
      });
      return null;
    }
    return renderNormalSprite(s, sp);
  }

  const palette = getPaletteForSprite(s, paletteSlot);

  // createShadow() is not palette-coloured in the original API: it is a
  // mask rendered with the engine shadow colour.
  if(s.kind === 'shadowOnly'){
    const sp = sprites2[s.index];
    return renderShadowSprite(sp) || renderPackedFallback(sp);
  }

  // createAnimationShadow(frames, shadow, palette): first frame + independent
  // shadow layer, exactly the same composition model as static shadow sprites.
  if(s.kind === 'animationShadow'){
    const colorSp = sprites2[s.animation?.[0] ?? s.index];
    const shadowSp = sprites2[s.shadowIndex];
    if(!colorSp) return null;
    if(!palette) return renderPackedFallback(colorSp);
    const colorCanvas = renderColorSprite(colorSp, palette);
    const shadowCanvas = shadowSp ? renderShadowSprite(shadowSp) : null;
    return composeLayers([
      {sprite:shadowSp, canvas:shadowCanvas, x:0, y:0},
      {sprite:colorSp, canvas:colorCanvas, x:0, y:0}
    ]) || renderColorSprite(colorSp, palette);
  }

  // createColorShadowPalette(color, shadow, palettes)
  if(s.kind === 'shadowPalette' && s.shadowIndex != null){
    const colorSp = sprites2[s.index];
    const shadowSp = sprites2[s.shadowIndex];
    if(!colorSp) return null;
    if(!palette) return renderPackedFallback(colorSp);
    const colorCanvas = renderColorSprite(colorSp, palette);
    const shadowCanvas = shadowSp ? renderShadowSprite(shadowSp) : null;
    return composeLayers([
      {sprite:shadowSp, canvas:shadowCanvas, x:0, y:0},
      {sprite:colorSp, canvas:colorCanvas, x:0, y:0}
    ]) || renderColorSprite(colorSp, palette);
  }

  // createAnimationPalette(frames, palette)
  if(s.kind === 'animation' && Array.isArray(s.animation)){
    const frameSp = sprites2[s.animation[0]];
    return palette && frameSp
      ? renderColorSprite(frameSp, palette)
      : renderPackedFallback(frameSp);
  }

  if(s.kind === 'colorExtraPal'){
    const sp=sprites2[s.index];
    return palette && sp ? renderColorSprite(sp,palette) : null;
  }

  if(s.kind === 'spritesPalette' && Array.isArray(s.spriteIndexes)){
    const sp=sprites2[s.spriteIndexes[0]];
    return palette && sp ? renderColorSprite(sp,palette) : null;
  }

  // createColorPalette(color, palettes) and raw sprites2 exports.
  const sp = sprites2[s.index];
  if(!sp) return null;
  return palette ? renderColorSprite(sp, palette) : renderPackedFallback(sp);
}


/* =========================================================
   PARSE EXPORTS
========================================================= */

function addExport(map, item){
  if(!item || !item.name || !Number.isFinite(item.index)) return;
  map.push(item);
}

function parsePaletteIds(text){
  return text.split(',').map(v => Number(v.trim())).filter(Number.isFinite);
}

function parseTS(text){
  sprites = [];
  sprites2 = [];
  exportsMap = [];
  palettes = [];

  const m1 = text.match(/(?:const|let|var)\s+sprites\s*=\s*createSprites\(\s*['"]([0-9a-fA-F\s]+)['"]\s*\)/);
  const m2 = text.match(/(?:const|let|var)\s+sprites2\s*=\s*createSprites\(\s*['"]([0-9a-fA-F\s]+)['"]\s*\)/);
  if(m1) sprites = decodeSprites(m1[1]);
  if(m2) sprites2 = decodeSprites(m2[1]);
  parsePalettes(text);

  const map = [];
  let m;

  const normalRe = /export\s+(?:const|let|var)\s+([\w$]+)\s*=\s*sprites\s*\[\s*(\d+)\s*\]/g;
  while((m = normalRe.exec(text))) addExport(map, {name:m[1], index:Number(m[2]), sheet:0, kind:'static'});

  const sprite2Re = /export\s+(?:const|let|var)\s+([\w$]+)\s*=\s*sprites2\s*\[\s*(\d+)\s*\]/g;
  while((m = sprite2Re.exec(text))) addExport(map, {name:m[1], index:Number(m[2]), sheet:1, kind:'static'});

  const colorRe = /export\s+(?:const|let|var)\s+([\w$]+)\s*=\s*createColorPalette\(\s*(\d+)\s*,\s*\[([^\]]*)\]\s*\)/g;
  while((m = colorRe.exec(text))) addExport(map, {name:m[1], index:Number(m[2]), sheet:1, kind:'palette', paletteIds:parsePaletteIds(m[3])});

  const shadowRe = /export\s+(?:const|let|var)\s+([\w$]+)\s*=\s*createColorShadowPalette\(\s*(\d+)\s*,\s*(\d+)\s*,\s*\[([^\]]*)\]\s*\)/g;
  while((m = shadowRe.exec(text))) addExport(map, {name:m[1], index:Number(m[2]), shadowIndex:Number(m[3]), sheet:1, kind:'shadowPalette', paletteIds:parsePaletteIds(m[4])});

  const shadowOnlyRe = /export\s+(?:const|let|var)\s+([\w$]+)\s*=\s*createShadow\(\s*(\d+)\s*\)/g;
  while((m = shadowOnlyRe.exec(text))) addExport(map, {name:m[1], index:Number(m[2]), sheet:1, kind:'shadowOnly', paletteIds:[0]});

  const animRe = /export\s+(?:const|let|var)\s+([\w$]+)\s*=\s*createAnimationPalette\(\s*\[([^\]]+)\]\s*,\s*(\d+)\s*\)/g;
  while((m = animRe.exec(text))){
    const frames = m[2].split(',').map(v => Number(v.trim())).filter(Number.isFinite);
    if(frames.length) addExport(map, {name:m[1], index:frames[0], sheet:1, kind:'animation', animation:frames, paletteIds:[Number(m[3])]});
  }

  const animShadowRe = /export\s+(?:const|let|var)\s+([\w$]+)\s*=\s*createAnimationShadow\(\s*\[([^\]]+)\]\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/g;
  while((m = animShadowRe.exec(text))){
    const frames = m[2].split(',').map(v => Number(v.trim())).filter(Number.isFinite);
    if(frames.length) addExport(map, {name:m[1], index:frames[0], sheet:1, kind:'animationShadow', animation:frames, shadowIndex:Number(m[3]), paletteIds:[Number(m[4])]});
  }

  const animNormalRe = /export\s+(?:const|let|var)\s+([\w$]+)\s*=\s*createAnimation\(\s*\[([^\]]+)\]\s*\)/g;
  while((m = animNormalRe.exec(text))){
    const frames = m[2].split(',').map(v => Number(v.trim())).filter(Number.isFinite);
    if(frames.length) addExport(map, {name:m[1], index:frames[0], sheet:0, kind:'animation', animation:frames});
  }

  const colorExtraRe = /export\s+(?:const|let|var)\s+([\w$]+)\s*=\s*createColorExtraPal\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*\[([^\]]*)\]\s*\)/g;
  while((m = colorExtraRe.exec(text))) addExport(map, {
    name:m[1], index:Number(m[2]), sheet:1, kind:'colorExtraPal',
    colors:Number(m[3]), extraIndex:Number(m[4]), paletteIds:parsePaletteIds(m[5])
  });

  const spritesPaletteRe = /export\s+(?:const|let|var)\s+([\w$]+)\s*=\s*createSpritesPalette\(\s*\[([^\]]*)\]\s*,\s*\[([^\]]*)\]\s*\)/g;
  while((m = spritesPaletteRe.exec(text))) addExport(map, {
    name:m[1], index:Number((m[2].match(/\d+/)||['0'])[0]), sheet:1,
    kind:'spritesPalette', spriteIndexes:m[2].split(',').map(v=>Number(v.trim())).filter(Number.isFinite),
    paletteIds:parsePaletteIds(m[3])
  });

  const unique = new Map();
  for(const item of map){
    const key = `${item.name}|${item.sheet}|${item.index}|${item.kind}`;
    if(!unique.has(key)) unique.set(key, item);
  }
  exportsMap = Array.from(unique.values()).sort((a,b) => a.name.localeCompare(b.name, undefined, {numeric:true}));

  const maxPaletteSlot = Math.max(0, ...exportsMap.map(s => Array.isArray(s.paletteIds) ? s.paletteIds.length - 1 : 0));
  $('paletteIdx').max = String(Math.max(maxPaletteSlot, palettes.length - 1));
  $('tsStatus').textContent = `sprites=${Math.max(0,sprites.length-1)}, sprites2=${Math.max(0,sprites2.length-1)}, exports=${exportsMap.length}, palettes=${palettes.length}`;
  $('status').textContent = `sprites: ${Math.max(0,sprites.length-1)} | sprites2: ${Math.max(0,sprites2.length-1)} | exports: ${exportsMap.length} | palettes: ${palettes.length}`;

  invalidateSpriteCache();
  renderList();
  draw();
}


/* =========================================================
   CURRENT SPRITE
========================================================= */

function currentSprite(){
  return selectedSprite ? getSpriteData(selectedSprite) : null;
}


/* =========================================================
   CANVAS RESIZE
========================================================= */

function resize(){
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  canvas.width = w;
  canvas.height = h;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw();
}


/* =========================================================
   WORLD / SCREEN
========================================================= */

function worldToScreen(x,y){
  const cx = canvas.clientWidth / 2 + panX;
  const cy = canvas.clientHeight / 2 + panY;
  return [ cx + x * zoom, cy + y * zoom ];
}

function screenToWorld(x,y){
  const cx = canvas.clientWidth / 2 + panX;
  const cy = canvas.clientHeight / 2 + panY;
  return [ (x - cx) / zoom, (y - cy) / zoom ];
}


/* =========================================================
   HIT TEST
========================================================= */

function hitSprite(wx, wy){
  if(!selectedSprite || !cachedSpriteCanvas) return false;
  const sp = currentSprite();
  if(!sp) return false;

  const meta = cachedSpriteCanvas._spriteMeta;
  const w = meta ? meta.w : Number(sp.w) || 0;
  const h = meta ? meta.h : Number(sp.h) || 0;
  const metaOx = meta ? meta.ox : -(Number(sp.ox) || 0);
  const metaOy = meta ? meta.oy : -(Number(sp.oy) || 0);
  const editorOx = Number($('ox').value) || 0;
  const editorOy = Number($('oy').value) || 0;

  const left = -editorOx - metaOx;
  const top = -editorOy - metaOy;
  return wx >= left && wx <= left + w && wy >= top && wy <= top + h;
}

function handleHit(b,wx,wy,touch=false){
  // A finger needs more room: the corner is caught further away, but only outside the region.
  const e = 7 / zoom, far = (touch ? 22 : 7) / zoom;
  const left = b.x - wx, right = wx - b.x - b.w, top = b.y - wy, bottom = wy - b.y - b.h;
  const near = d => d > -e && d < far;
  if(near(left) && near(top)) return 'nw';
  if(near(right) && near(top)) return 'ne';
  if(near(left) && near(bottom)) return 'sw';
  if(near(right) && near(bottom)) return 'se';
  return null;
}


/* =========================================================
   POINTER EVENTS
========================================================= */

function pointer(e){
  const r = canvas.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}

canvas.addEventListener('pointerdown', e => {
  const [sx, sy] = pointer(e);
  const [wx, wy] = screenToWorld(sx, sy);

  if(space || e.button === 1){
    dragging = { kind:'pan', sx, sy, px:panX, py:panY };
    canvas.setPointerCapture(e.pointerId);
    return;
  }

  if(e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  const touch = e.pointerType === 'touch', b = e.region || hitBox(wx, wy, touch);
  if(b && b.id === 'anchor' && !$('lockSprite').checked){
    saveState();
    dragging = { kind:'anchor', ox:Number($('ox').value)||0, oy:Number($('oy').value)||0, sx:wx, sy:wy };
    selectedBox = null;
  }else{
    selectedBox = b?.id || null;
    if(b){
      saveState();
      const h = handleHit(b, wx, wy, touch);
      dragging = { kind:h ? 'resize' : 'move', b, h, sx:wx, sy:wy, ox:b.x, oy:b.y, ow:b.w, oh:b.h };
    }else if(!$('lockSprite').checked && hitSprite(wx, wy)){
      saveState();
      dragging = {
        kind:'sprite',
        sx:wx, sy:wy,
        ox:Number($('ox').value)||0,
        oy:Number($('oy').value)||0
      };
    }
  }
  renderLayers();
  renderProps();
  draw();
});

canvas.addEventListener('pointermove', e => {
  const [sx, sy] = pointer(e);
  const [wx, wy] = screenToWorld(sx, sy);
  mouseWorld = { x:Math.round(wx), y:Math.round(wy) };
  $('coords').textContent = `X: ${mouseWorld.x}, Y: ${mouseWorld.y}`;

  if(!dragging) return;

  if(dragging.kind === 'pan'){
    panX = dragging.px + (sx - dragging.sx);
    panY = dragging.py + (sy - dragging.sy);
    draw();
    return;
  }

  if(dragging.kind === 'sprite'){
    const dx = Math.round(wx - dragging.sx);
    const dy = Math.round(wy - dragging.sy);
    $('ox').value = dragging.ox - dx;
    $('oy').value = dragging.oy - dy;
    draw();
    generate();
    return;
  }

  if(dragging.kind === 'anchor'){
    const dx = Math.round(wx - dragging.sx);
    const dy = Math.round(wy - dragging.sy);
    
    $('ox').value = dragging.ox - dx;
    $('oy').value = dragging.oy - dy;
    
    draw();
    generate();
    return;
  }

  const d = dragging;
  const b = d.b;
  if(d.kind === 'move'){
    b.x = snapValue(d.ox + wx - d.sx, 'x');
    b.y = snapValue(d.oy + wy - d.sy, 'y');
  }else{
    let x = d.ox, y = d.oy, w = d.ow, h = d.oh;
    if(d.h.includes('e')) w = Math.max(1, snapValue(wx, 'x') - d.ox);
    if(d.h.includes('w')){
      const nx = Math.min(snapValue(wx, 'x'), d.ox + d.ow - 1);
      x = nx; w = d.ox + d.ow - nx;
    }
    if(d.h.includes('s')) h = Math.max(1, snapValue(wy, 'y') - d.oy);
    if(d.h.includes('n')){
      const ny = Math.min(snapValue(wy, 'y'), d.oy + d.oh - 1);
      y = ny; h = d.oy + d.oh - ny;
    }
    Object.assign(b, {x,y,w,h});
  }
  renderProps();
  draw();
  generate();
});

canvas.addEventListener('pointerup', e => {
  dragging = null;
  try{ if(canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); }catch(_){}
});
canvas.addEventListener('pointercancel', () => { dragging = null; });


/* =========================================================
   ZOOM
========================================================= */

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  if(e.shiftKey){ panX -= e.deltaY * .5; draw(); return; }
  if(e.altKey){ panY -= e.deltaY * .5; draw(); return; }

  const [sx, sy] = pointer(e);
  const [beforeX, beforeY] = screenToWorld(sx, sy);
  const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
  const newZoom = Math.max(.25, Math.min(16, zoom * factor));
  zoom = newZoom;
  const [afterSX, afterSY] = worldToScreen(beforeX, beforeY);
  panX += sx - afterSX;
  panY += sy - afterSY;
  draw();
}, { passive:false });

['ox','oy','varName','strName','regType','paletteIdx'].forEach(id => {
  $(id).addEventListener('focus', saveState);
  $(id).addEventListener('input', () => {
    if(id === 'paletteIdx'){ invalidateSpriteCache(); renderList(); }
    draw(); generate();
  });
});
$('allBtn').onclick = () => { $('search').value = ''; renderList(); };
$('clearBtn').onclick = () => { $('search').value = ''; renderList(); };


/* =========================================================
   FILE LOADING
========================================================= */

async function loadTSFile(file){
  if(!file) return;
  const text = await file.text();
  parseTS(text);
}

$('tsFile').onchange = async e => {
  const f = e.target.files[0]; if(!f) return;
  try{
    $('tsStatus').textContent = tr('чтение...');
    await loadTSFile(f);
    $('tsStatus').textContent = `${f.name} · ${(f.size/1024).toFixed(1)} KB`;
  }catch(err){
    console.error(err);
    $('tsStatus').textContent = tr('ошибка');
    alert(tr('Ошибка чтения sprites.ts:\n\n') + err.message);
  }
};

function loadImg(input, callback, statusId){
  const file = input.files[0];
  if(!file) return;
  loadImgFile(file, callback, statusId).then(() => {
    rebuildImagePixelData();
    imageLoadVersion++;
    invalidateSpriteCache();
    draw();
    renderList();
  }).catch(err => console.error(err));
}

$('png1File').onchange = e => loadImg(e.target, im => { img1 = im; }, 'png1Status');
$('png2File').onchange = e => loadImg(e.target, im => { img2 = im; }, 'png2Status');
$('png3File').onchange = e => loadImg(e.target, im => { img2a = im; }, 'png3Status');
$('projectFiles').onchange = e => loadProjectFiles(e.target.files).catch(err => {
  console.error(err);
  $('projectStatus').textContent = tr('ошибка: ') + err.message;
});


async function loadProjectFiles(fileList){
  const files = Array.from(fileList || []);
  const relative=f=>(f.webkitRelativePath||f.name).replace(/\\/g,'/');
  const ts=files.find(f=>/\/packages\/game-core\/src\/generated\/sprites\.ts$/i.test(relative(f)))||files.find(f=>/\/generated\/sprites\.ts$/i.test(relative(f)))||files.find(f=>/^sprites\.ts$/i.test(f.name));
  const image=name=>files.find(f=>relative(f).split('/').slice(1).join('/')==='assets/images/'+name)||files.find(f=>f.name.toLowerCase()===name);
  const p1=image('pony.png'),p2=image('pony2.png'),p3=image('pony2a.png');

  let loaded = 0;
  if(ts){ await loadTSFile(ts); loaded++; }
  if(p1){ await loadImgFile(p1, im => { img1 = im; }, 'png1Status'); loaded++; }
  if(p2){ await loadImgFile(p2, im => { img2 = im; }, 'png2Status'); loaded++; }
  if(p3){ await loadImgFile(p3, im => { img2a = im; }, 'png3Status'); loaded++; }
  $('projectStatus').textContent = tr`${loaded}/4 файлов загружено`;
  rebuildImagePixelData();
  imageLoadVersion++;
  invalidateSpriteCache();
  renderList();
  draw();
}

function loadImgFile(file, callback, statusId){
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      callback(im);
      $(statusId).textContent = `${file.name} · ${im.naturalWidth}×${im.naturalHeight}`;
      URL.revokeObjectURL(url);
      resolve(im);
    };
    im.onerror = () => {
      $(statusId).textContent = tr('ошибка загрузки');
      URL.revokeObjectURL(url);
      reject(new Error(tr`Не удалось загрузить ${file.name}`));
    };
    im.src = url;
  });
}

/* =========================================================
   CODE GENERATOR
========================================================= */

function expr(v){const s=String(v??'').trim();return s||'0'}
function boolExpr(v){return String(v)==='true'?'true':'false'}

function populateFunctionSelect(){
  const sel = $('functionSelect');
  if(!sel) return;
  sel.innerHTML = '';

  const collisionNames = [
    'mixColliderRect','mixColliderRounded','mixColliders',
    'taperColliderSE','taperColliderSW','taperColliderNW','taperColliderNE',
    'skewColliderNW','skewColliderNE','triangleColliderNW','triangleColliderNE',
    'mixWalkablePlatform'
  ];
  const interactionNames = [
    'mixPickable','mixTrigger','mixInteract','mixInteractAt','mixItemTrigger'
  ];
  const drawNames = [
    'mixDrawWindow','mixDraw','mixDrawSeasonal','mixDrawDirectionSign',
    'mixDrawRain','mixDrawShadow','mixBobbing','mixDrawWall','mixDrawSpider',
    'mixAnimation'
  ];
  const lightNames = ['mixLight','mixLightSprite'];
  const otherNames = ['mixMinimap'];

  const groups = [
    [tr('⚙ Коллизии / Physics'), collisionNames],
    [tr('☝ Интерактивность'), interactionNames],
    [tr('🎨 Отрисовка / Animation'), drawNames],
    [tr('💡 Освещение'), lightNames],
    [tr('🗺 Прочее'), otherNames]
  ];

  for(const [title,names] of groups){
    const og = document.createElement('optgroup');
    og.label = title;
    for(const name of names){
      const def = GAME_FUNCTIONS[name];
      if(!def || name === 'mixColliders') continue;
      const o = document.createElement('option');
      o.value = name;
      o.textContent = def.label || name;
      o.title = def.tip || '';
      o.dataset.tip = def.tip || '';
      og.appendChild(o);
    }
    sel.appendChild(og);
  }

  // Native select does not reliably show option tooltips, so mirror the
  // description onto the select itself.
  const updateTip = () => {
    const def = GAME_FUNCTIONS[sel.value];
    sel.dataset.tip = def ? def.tip : '';
  };
  sel.onchange = () => {
    updateTip();
    renderFunctionEditor();
  };
  updateTip();
}

function renderFunctionEditor(){
  const sel = $('functionSelect');
  const host = $('shapeExtra');
  // Do not reuse shapeExtra: it belongs to the collision-shape panel.
  let editor = $('functionEditor');
  if(!editor){
    editor = document.createElement('div');
    editor.id = 'functionEditor';
    editor.className = 'props';
    const row = $('functionSelect')?.parentElement;
    if(row) row.parentElement.insertBefore(editor, $('functionList'));
  }
  const name = sel?.value;
  const def = GAME_FUNCTIONS[name];
  if(!def){
    editor.innerHTML = '';
    return;
  }
  editor.innerHTML = '';

  for(const field of (def.fields || [])){
    const label = document.createElement('label');
    label.textContent = field;

    let input;
    if(field === 'tall' || field === 'exact'){
      input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = field === 'tall';
    }else if(field === 'options'){
      input = document.createElement('input');
      input.type = 'text';
      input.value = '{}';
      input.size = 12;
    }else if(field === 'anim' || field === 'sprite' ||
             field === 'summerSprite' || field === 'fullSprite' ||
             field === 'halfSprite'){
      input = document.createElement('input');
      input.type = 'text';
      input.value = 'sprites.my_sprite';
      input.size = 18;
    }else{
      input = document.createElement('input');
      input.type = 'text';
      input.value = (
        field === 'w' ? '40' :
        field === 'h' ? '8' :
        field === 'stepsCount' ? '2' :
        field === 'interactRange' ? '3' :
        field === 'color' ? '0xffffffff' :
        field === 'type' ? 'itemTriggerArea.type' :
        field === 'bobs' ? '[]' :
        field === 'summerPalette' || field === 'paletteIndex' ? '0' :
        '0'
      );
      input.size = 12;
    }

    input.dataset.field = field;
    label.appendChild(input);
    editor.appendChild(label);
  }

  if(!def.fields?.length){
    const note=document.createElement('span');note.className='muted';note.textContent=def.tip||'';editor.replaceChildren(note);
  }
}

function renderFunctionList(){
  const list = $('functionList');
  if(!list) return;
  list.innerHTML = '';

  if(!gameFunctions.length){
    list.innerHTML = tr('<div class="empty">Пока ничего не добавлено. Выбери функцию или форму коллизии выше.</div>');
    return;
  }

  for(const f of gameFunctions){
    const def = GAME_FUNCTIONS[f.name] || {tip:''};
    const item = document.createElement('div');
    item.className = 'function-item';

    const title = document.createElement('div');
    title.className = 'function-title';

    const name = document.createElement('b');
    name.textContent = f.name;
    name.dataset.tip = def.tip || '';

    const remove = document.createElement('button');
    remove.className = 'danger small';
    remove.textContent = '×';
    remove.title = tr('Удалить функцию');
    remove.onclick = () => {
      saveState();
      const linked = boxes.find(b => b.sourceFunctionId === f.id);
      if(linked && selectedBox === linked.id) selectedBox = null;
      boxes = boxes.filter(b => b.sourceFunctionId !== f.id);
      gameFunctions = gameFunctions.filter(x => x.id !== f.id);
      renderFunctionList();
      renderLayers();
      renderProps();
      draw();
      generate();
    };

    title.appendChild(name);
    title.appendChild(remove);
    item.appendChild(title);

    const desc = document.createElement('div');
    desc.className = 'muted';
    desc.textContent = def.tip || '';
    item.appendChild(desc);

    const fields = [...new Set([...(def.fields || []), ...Object.keys(f.values || {})])];
    if(fields.length){
      const props = document.createElement('div');
      props.className = 'props function-fields';
      for(const field of fields){
        const label = document.createElement('label');
        label.textContent = field;
        const input = document.createElement('input');
        input.dataset.functionId = f.id;
        input.dataset.field = field;
        input.setAttribute('aria-label', `${f.name}: ${field}`);
        input.spellcheck = false;
        const value = f.values?.[field];
        if(field === 'tall' || field === 'exact' || typeof value === 'boolean'){
          input.type = 'checkbox';
          input.checked = value === true || value === 'true';
        }else{
          // Keep text expressions (colors, sprite references and options) editable.
          input.type = 'text';
          input.value = value ?? '';
          input.autocomplete = 'off';
        }
        let editing = false;
        input.addEventListener('blur', () => { editing = false; });
        input.addEventListener('input', () => {
          if(!editing || input.type === 'checkbox') saveState();
          editing = true;
          f.values = {...f.values, [field]:input.type === 'checkbox' ? input.checked : input.value};
          const linked = boxes.find(b => b.sourceFunctionId === f.id);
          const geometry = linked && EC.functionBox(f);
          if(geometry){
            Object.assign(linked, geometry, {id:linked.id});
            renderLayers();
            renderProps();
          }
          // Do not rebuild this list while typing: keep focus and caret position.
          draw();
          generate();
        });
        label.appendChild(input);
        props.appendChild(label);
      }
      item.appendChild(props);
    }else{
      const empty = document.createElement('div');
      empty.className = 'muted';
      empty.textContent = tr('Без параметров');
      item.appendChild(empty);
    }

    list.appendChild(item);
  }
}

function initGameFunctionUI(){
  populateFunctionSelect();
  renderFunctionEditor();

  $('addFunction')?.addEventListener('click', addSelectedFunction);
  renderFunctionList();
}

function functionToCode(f){
  const v=f.values||{}, e=k=>expr(v[k]), n=f.name;
  switch(n){
    case'mixPickable':return`mixPickable(${e('x')}, ${e('y')})`;
    case'mixTrigger':return`mixTrigger(${e('tileX')}, ${e('tileY')}, ${e('tileW')}, ${e('tileH')}, ${boolExpr(v.tall)})`;
    case'mixColliderRect':return`mixColliderRect(${e('x')}, ${e('y')}, ${e('w')}, ${e('h')}, ${boolExpr(v.tall)}, ${boolExpr(v.exact)})`;
    case'mixColliderRounded':return`mixColliderRounded(${e('x')}, ${e('y')}, ${e('w')}, ${e('h')}, ${e('stepsCount')}, ${boolExpr(v.tall)})`;
    case'mixColliders':return`mixColliders(/* Collider list */)`;
    case'taperColliderSE':case'taperColliderSW':case'taperColliderNW':case'taperColliderNE':case'skewColliderNW':case'skewColliderNE':case'triangleColliderNW':case'triangleColliderNE':return`mixColliders(${n}(${e('x')}, ${e('y')}, ${e('w')}, ${e('h')}, ${boolExpr(v.tall)}))`;
    case'mixInteract':return`mixInteract(${e('x')}, ${e('y')}, ${e('w')}, ${e('h')}, ${e('interactRange')})`;
    case'mixInteractAt':return`mixInteractAt(${e('interactRange')})`;
    case'mixItemTrigger':return`mixItemTrigger(${e('x')}, ${e('y')}, ${e('w')}, ${e('h')}, ${e('type')})`;
    case'mixMinimap':return`mixMinimap(${e('color')}, rect(${e('rectX')}, ${e('rectY')}, ${e('rectW')}, ${e('rectH')}), ${e('order')})`;
    case'mixAnimation':return`mixAnimation(${e('anim')}, ${e('fps')}, ${e('dx')}, ${e('dy')}, ${e('options')})`;
    case'mixDrawWindow':return`mixDrawWindow(${e('sprite')}, ${e('dx')}, ${e('dy')}, ${e('paletteIndex')}, ${e('padLeft')}, ${e('padTop')}, ${e('padRight')}, ${e('padBottom')})`;
    case'mixDrawSeasonal':return`mixDrawSeasonal({ summer: { sprite: ${e('summerSprite')}, dx: ${e('summerDx')}, dy: ${e('summerDy')}, palette: ${e('summerPalette')} } })`;
    case'mixDrawDirectionSign':return`mixDrawDirectionSign()`;
    case'mixDrawRain':return`mixDrawRain()`;
    case'mixDrawShadow':return`mixDrawShadow(${e('sprite')}, ${e('dx')}, ${e('dy')}, ${e('shadowColor')})`;
    case'mixBobbing':return`mixBobbing(${e('bobsFps')}, ${e('bobs')})`;
    case'mixDrawWall':return`mixDrawWall(${e('fullSprite')}, ${e('halfSprite')}, ${e('dx')}, ${e('dy')}, ${e('dy2')})`;
    case'mixWalkablePlatform':return`mixWalkablePlatform(${e('x')}, ${e('y')}, ${e('w')}, ${e('h')})`;
    case'mixDrawSpider':return`mixDrawSpider(${e('sprite')}, ${e('dx')}, ${e('dy')})`;
    case'mixLight':return`mixLight(${e('color')}, ${e('dx')}, ${e('dy')}, ${e('w')}, ${e('h')})`;
    case'mixLightSprite':return`mixLightSprite(${e('sprite')}, ${e('color')}, ${e('dx')}, ${e('dy')})`;
    default:return`/* ${n} */`;
  }
}
$('copy').onclick = async () => {
  const text = $('code').textContent;
  try{
    if(navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
    else fallbackCopy(text);
    const old = $('copy').textContent;
    $('copy').textContent = tr('✓ Скопировано');
    setTimeout(() => { $('copy').textContent = old; }, 1200);
  }catch(err){ fallbackCopy(text); }
};

function fallbackCopy(text){
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px';
  document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
}


/* =========================================================
   KEYBOARD
========================================================= */

window.addEventListener('keydown', e => {
  if(e.target.closest('input,textarea,select,[contenteditable=true]')) return;
  if(e.code === 'Space'){ space = true; e.preventDefault(); }
  if(e.key === 'Delete' && selectedBox && !boxes.find(b => b.id === selectedBox)?.locked){
    e.preventDefault(); saveState();
    boxes = boxes.filter(b => b.id !== selectedBox);
    selectedBox = null; renderLayers(); renderProps(); draw(); generate();
  }
  if(e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'z'){ e.preventDefault(); undo(); return; }
  if((e.ctrlKey && e.key.toLowerCase() === 'y') || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'z')){ e.preventDefault(); redo(); return; }
  if(e.shiftKey && !selectedBox && selectedSprite && ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();
    saveState();
    const ox = Number($('ox').value)||0;
    const oy = Number($('oy').value)||0;
    if(e.key === 'ArrowUp') $('oy').value = oy + 1;
    if(e.key === 'ArrowDown') $('oy').value = oy - 1;
    if(e.key === 'ArrowLeft') $('ox').value = ox + 1;
    if(e.key === 'ArrowRight') $('ox').value = ox - 1;
    draw(); generate();
    return;
  }
  if(e.shiftKey && selectedBox && ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();
    const b = boxes.find(x => x.id === selectedBox); if(!b || b.locked) return;
    saveState();
    if(e.key === 'ArrowUp') b.y--;
    if(e.key === 'ArrowDown') b.y++;
    if(e.key === 'ArrowLeft') b.x--;
    if(e.key === 'ArrowRight') b.x++;
    renderProps(); renderLayers(); draw(); generate();
  }
});

window.addEventListener('keyup', e => { if(e.code === 'Space') space = false; });
window.addEventListener('blur', () => { space = false; dragging = null; });
window.addEventListener('resize', resize);

(function setupTooltips(){
  const tip=document.createElement('div');tip.className='tooltip';document.body.appendChild(tip);let timer;
  document.addEventListener('pointerover',e=>{const el=e.target.closest('[data-tip]');if(!el)return;clearTimeout(timer);timer=setTimeout(()=>{tip.textContent=el.dataset.tip;tip.classList.add('show');const r=el.getBoundingClientRect();tip.style.left=Math.min(innerWidth-350,Math.max(8,r.left))+'px';tip.style.top=Math.min(innerHeight-90,r.bottom+6)+'px'},120)});
  document.addEventListener('pointerout',e=>{if(e.target.closest('[data-tip]')){clearTimeout(timer);tip.classList.remove('show')}});
})();

const API_FUNCTIONS = {
  createPalette:{tip:tr('Регистрирует Uint32Array палитры через глобальный paletteManager.'),code:'createPalette(palette)'},
  setPaletteManager:{tip:tr('Устанавливает глобальный менеджер палитр.'),code:'setPaletteManager(manager)'},
  fakePaletteManager:{tip:tr('Временно подменяет paletteManager на mockPaletteManager для тестового action.'),code:'fakePaletteManager(() => { /* test action */ })'},
  toggleWalls:{tip:tr('Переключает глобальный режим полной/половинчатой отрисовки стен.'),code:'toggleWalls()'},
  mixDraw:{tip:tr('Базовая отрисовка статичного palette sprite с тенью, палитрой, прозрачностью и outline.'),code:'mixDraw(sprites.my_sprite, dx, dy, paletteIndex)'}
};
function renderApiList(){
  const el=$('apiList'); if(!el)return; el.innerHTML='';
  for(const [name,m] of Object.entries(API_FUNCTIONS)){
    const d=document.createElement('div');d.className='function-item';d.dataset.tip=m.tip;
    const b=document.createElement('b');b.textContent=name;
    const code=document.createElement('span');code.className='muted';code.textContent=m.code;
    d.append(b,code);el.appendChild(d);
  }
}
renderApiList();



// Keep the existing atlas/file readers; replace editing and exporting with the
// engine's geometry contract. No game source files are modified by this editor.
const EC = EditorCore;
const uiColor=(name,alpha='')=>(window.ProjectTheme?.colors[name]||'#cbbfa7')+alpha;
const DRAFT_KEY = 'pony-town-sprite-collision-editor-v2';
let draftKey = null; // Известен после определения проекта: у каждой игры свои черновики.
let editorTool = 'select', drawingRegion = null, listLimit = 100;
let draftTimer = null, toastTimer = null, restoringEditor = false;
let spriteDrafts = new Map(), lastSavedDraft = null;
let animationFrame = 0, animationPlaying = false, animationStart = 0;
let draftBeforeLoad = null;
let gameEntities = [], preservedMixins = [];
const thumbnailCache = new Map();
const maskCanvas = document.createElement('canvas');
const SHAPE_NAMES = {
  colliderRect:tr('Прямоугольник'),colliderRound:tr('Скругление'),walkable:tr('Платформа'),
  interact:tr('Взаимодействие'),trigger:tr('Триггер предмета'),zone:tr('Триггер зоны'),cover:tr('Затенение'),bounds:tr('Границы отрисовки'),
  taperColliderSE:'Taper SE',taperColliderSW:'Taper SW',taperColliderNE:'Taper NE',taperColliderNW:'Taper NW',
  skewColliderNE:'Skew NE',skewColliderNW:'Skew NW',triangleColliderNE:'Triangle NE',triangleColliderNW:'Triangle NW'
};
function paletteCount(n) {return I18N.count(n,tr('палитра'),tr('палитры'),tr('палитр'));}
function toast(message) {
  $('toast').textContent=message; $('toast').hidden=false;
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('toast').hidden=true,3000);
}
function newRegionId() { return 'region_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,8); }
function snapValue(value,axis) {
  const step=$('snap').value==='tile'?(axis==='x'?32:24):Number($('snap').value)||1;
  return Math.round(value/step)*step;
}
function projectData() {
  return {version:3,sprite:selectedSprite,boxes,gameFunctions,ox:Number($('ox').value)||0,oy:Number($('oy').value)||0,
    varName:$('varName').value,strName:$('strName').value,regType:$('regType').value,palette:Number($('paletteIdx').value)||0,
    fps:Math.max(1,Math.min(60,Number($('fps').value)||8)),selectedBox,extraCode:preservedMixins,...(window.LivePreview?.available?LivePreview.getProject():{})};
}
function makeState() { return JSON.stringify(projectData()); }
function draftIdentity(data){return data.engineSource?'entity:'+data.engineSource.typeName:data.sprite?.name;}
function restoreState(state) {
  const data=typeof state==='string'?JSON.parse(state):state;
  restoringEditor=true;
  if(window.LivePreview?.available)LivePreview.setProject(data);
  selectedSprite=data.sprite?(exportsMap.find(s=>s.name===data.sprite.name)||data.sprite):null;
  boxes=data.boxes||[]; gameFunctions=data.gameFunctions||[];
  preservedMixins=data.extraCode||[];
  for(const id of ['ox','oy','varName','strName','regType']) if(data[id]!==undefined) $(id).value=data[id];
  $('paletteIdx').value=data.palette||0; $('fps').value=data.fps||8;
  selectedBox=boxes.some(b=>b.id===data.selectedBox)?data.selectedBox:null;
  animationFrame=0; stopAnimation();
  invalidateSpriteCache(); updateSpriteInfo(); renderList(); renderFunctionList(); renderLayers(); renderProps(); draw(); generate();
  restoringEditor=false; scheduleDraft();
}
function scheduleDraft() {
  if(restoringEditor||!draftKey) return;
  clearTimeout(draftTimer);
  draftTimer=setTimeout(()=> {
    try {
      const data=projectData();
      if(data.sprite) spriteDrafts.set(draftIdentity(data),data);
      const serialized=JSON.stringify({current:data,drafts:Array.from(spriteDrafts)});
      if(serialized!==lastSavedDraft) localStorage.setItem(draftKey,serialized);
      lastSavedDraft=serialized; $('saveState').textContent=tr('Сохранено в браузере');
    } catch(e) { $('saveState').textContent=tr('Для сохранения скачайте JSON'); }
  },350);
}
function updateSpriteInfo() {
  const s=selectedSprite, sp=currentSprite();
  $('spriteTitle').textContent=s?s.name:tr('Редактор коллизий');
  $('spriteMeta').textContent=sp?`${sp.w} × ${sp.h} px · ${s.sheet?tr('палитровый атлас'):tr('RGBA-атлас')} · ${paletteCount(s.paletteIds?.length||1)}`:tr('Выберите объект в библиотеке слева');
  const source=window.LivePreview?.source;
  $('entityOrigin').textContent=source?tr('Основа: entities.ts · ')+source.typeName:'';
  const max=Math.max(0,(s?.paletteIds?.length||1)-1);
  $('paletteIdx').max=String(max); $('paletteIdx').disabled=!max;
  $('paletteIdx').value=Math.max(0,Math.min(max,Number($('paletteIdx').value)||0));
  $('animationPanel').hidden=!s?.animation?.length;
  if(s?.animation) $('frameLabel').textContent=tr`Кадр ${animationFrame+1} / ${s.animation.length}`;
  if(s?.animation&&window.LivePreview?.available){$('playAnimation').textContent=LivePreview.state.playing?'Ⅱ':'▶';$('frameLabel').textContent=LivePreview.state.playing?tr('Игровая анимация'):tr('Пауза');}
  const fixed=['collectable','flatCollectable','decal'].includes($('regType').value);
  $('ox').disabled=fixed; $('oy').disabled=fixed;
}
function applyRegistrationAnchor() {
  const sp=currentSprite(); if(!sp) return;
  switch($('regType').value) {
    case 'collectable': $('ox').value=Math.floor(sp.w/2); $('oy').value=sp.h>0?sp.h-1:0; break;
    case 'flatCollectable': $('ox').value=Math.floor(sp.w/2); $('oy').value=0; break;
    case 'decal': $('ox').value=Math.floor((sp.w+sp.ox)/2); $('oy').value=sp.oy; break;
  }
  updateSpriteInfo();
}
// Объекты игры, которые используют этот спрайт. Первым идёт вариант с палитрой 0.
function entitiesOf(name) {return gameEntities.filter(e=>e.spriteName===name).sort((a,b)=>(a.palette?1:0)-(b.palette?1:0));}
const lastVariant=new Map(); // спрайт → объект игры, открытый последним ('' — новый объект)
// Общий захват семейства: у всех яблок в entities.ts одна позиция во рту.
function familyPickable(s) {
  const family=EC.spriteFamily(s.name),list=gameEntities.filter(e=>EC.spriteFamily(e.spriteName)===family),first=list[0]?.behavior?.pickable;
  return list.length>=3&&first&&list.every(e=>JSON.stringify(e.behavior?.pickable)===JSON.stringify(first))?list:null;
}
// Позиция во рту из игры для открытого спрайта: своя или общая для семейства.
function knownPickable() {
  if(!selectedSprite) return null;
  const pick=entitiesOf(selectedSprite.name).find(e=>e.behavior?.pickable)?.behavior.pickable||familyPickable(selectedSprite)?.[0].behavior.pickable;
  return pick?JSON.parse(JSON.stringify(pick)):null;
}
// Сцена (режим, ночь, пол) общая для всех: при выборе другого предмета она остаётся.
function sceneState() {
  if(!window.LivePreview?.available) return undefined;
  const {time,spriteIndex,spiderHeight,signRotation,signWest,signEast,signNorth,signSouth,...scene}=LivePreview.state;
  return scene;
}
function hasOwnSetup(d) {return !!(d.boxes?.length||d.gameFunctions?.length||d.extraCode?.length||Object.keys(d.behavior||{}).length);}
function blankSettings(s) {
  const sp=getSpriteData(s),blank={varName:s.name.replace(/[^A-Za-z0-9_$]/g,'_'),strName:s.name.replace(/_/g,'-').toLowerCase(),regType:'doodad',palette:0,
    ox:sp?Math.floor(sp.w/2)+sp.ox:0,oy:sp?sp.h+sp.oy-1:0,behavior:{}};
  const family=window.LivePreview?.available&&!entitiesOf(s.name).length?familyPickable(s):null,extent=family&&autoExtent(s,0,0);
  if(extent) {
    // Позиция во рту считается от точки (0, 0), поэтому точка берётся с того же образца.
    const near=autoSamples(s.name).filter(v=>v.extent).sort((a,b)=>Math.abs(a.extent.w-extent.w)+Math.abs(a.extent.h-extent.h)-Math.abs(b.extent.w-extent.w)-Math.abs(b.extent.h-extent.h))[0];
    if(near) {const p=EC.autoAnchor(extent,near);blank.ox=p.x;blank.oy=p.y;blank.behavior={pickable:JSON.parse(JSON.stringify(family[0].behavior.pickable))};}
  }
  return blank;
}
// Черновик создаётся и при простом просмотре; настроенным считается только изменённый.
function isUntouched(d,s) {
  if(d.boxes?.length||d.gameFunctions?.length||d.extraCode?.length) return false;
  const sp=getSpriteData(s),blank=blankSettings(s),empty=JSON.stringify(d.behavior||{})==='{}';
  const anchor=(ox,oy)=>d.ox===ox&&d.oy===oy;
  return ['varName','strName','regType'].every(k=>d[k]===blank[k])&&!d.palette&&(JSON.stringify(d.behavior||{})===JSON.stringify(blank.behavior)&&anchor(blank.ox,blank.oy)||empty&&anchor(sp?Math.floor(sp.w/2)+sp.ox:0,sp?sp.h+sp.oy-1:0));
}
// Сравнение с объектом игры: просто открытый объект не считается изменённым.
function isEditedEntity(d) {
  const e=gameEntities.find(e=>e.engineSource?.typeName===d.engineSource?.typeName);if(!e) return true;
  const key=v=>JSON.stringify([Number(v.ox)||0,Number(v.oy)||0,Number(v.palette)||0,v.behavior||{},(v.boxes||[]).map(b=>[b.type,b.x,b.y,b.w,b.h,b.tall!==false,!!b.exact,b.stepsCount??2]),v.gameFunctions?.length||0]);
  return key(d)!==key(e);
}
function rememberDraft() {if(selectedSprite){const current=JSON.parse(makeState());spriteDrafts.set(draftIdentity(current),current);}}
function openEntity(e) {
  rememberDraft();
  const draft={...e,sprite:exportsMap.find(s=>s.name===e.spriteName)};
  if(e.engineSource){draft.varName=e.varName.replace(/[^\w$]/g,'_')+'Edited';draft.strName=e.strName+'-edited';}
  const saved=spriteDrafts.get(draftIdentity(draft));
  lastVariant.set(e.spriteName,e.varName);
  const project=e.engineSource&&saved?saved:draft;
  importProject({...project,preview:{...project.preview,...sceneState()}});
}
function selectSprite(s,{blank=false}={}) {
  const own=spriteDrafts.get(s.name),variants=blank?[]:entitiesOf(s.name),last=lastVariant.get(s.name);
  // Настроенный в игре спрайт открывает свои настройки, если для него нет собственного черновика.
  if(variants.length&&last!==''&&(last||!own||own.engineSource||!hasOwnSetup(own))) {
    try{openEntity(variants.find(e=>e.varName===last)||variants[0]);return;}catch(error){toast(error.message);}
  }
  saveState(); rememberDraft();
  if(blank) lastVariant.set(s.name,'');
  stopAnimation(); animationFrame=0;
  const draft=spriteDrafts.get(s.name);
  if(draft&&!(isUntouched(draft,s))) restoreState(JSON.stringify({...draft,preview:{...draft.preview,...sceneState()}}));
  else {
    const start=blankSettings(s);
    if(window.LivePreview?.available){LivePreview.clear();Object.assign(LivePreview.behavior,start.behavior);LivePreview.invalidate();LivePreview.syncControls();}
    selectedSprite=s; selectedBox=null; boxes=[]; gameFunctions=[]; preservedMixins=[];
    for(const id of ['varName','strName','regType','ox','oy']) $(id).value=start[id];
    $('paletteIdx').value=0;
    invalidateSpriteCache(); updateSpriteInfo(); renderList(); renderLayers(); renderProps(); renderFunctionList(); draw(); generate();
  }
  fitView(); scheduleDraft();
}
function syncVariant() {
  if(!$('variantRow')) return;
  const list=selectedSprite?entitiesOf(selectedSprite.name):[],source=window.LivePreview?.available?LivePreview.source:null;
  const current=list.find(e=>e.engineSource&&e.engineSource.typeName===source?.typeName);
  const select=$('entityVariant'),key=list.map(e=>e.varName).join();
  $('variantRow').hidden=!list.length;
  if(select.dataset.key!==key) {select.dataset.key=key;select.replaceChildren(...list.map(e=>new Option(tr('Из игры: ')+e.strName,e.varName)),new Option(tr('Новый объект с этим спрайтом'),''));}
  select.value=current?.varName||''; $('gameEntity').value=current?.varName||'';
  const pick=window.LivePreview?.available?LivePreview.behavior.pickable:null;
  const known=pick?null:window.LivePreview?.available&&knownPickable();
  $('holdInfo').hidden=!pick&&!known; $('addPickable').disabled=!!pick; // Готовую позицию кнопка не затирает.
  if(pick) $('holdInfo').textContent=tr`Во рту: x ${Number(pick.x)||0}, y ${Number(pick.y)||0} — показать`;
  else if(known) $('holdInfo').textContent=tr`Взять из игры: во рту x ${known.x}, y ${known.y}`;
}
function showHeld() {
  if(!LivePreview.behavior.pickable) $('addPickable').click();
  document.querySelector('[data-inspector="behavior"]').click();
  LivePreview.setState({mode:'pony'}); LivePreview.syncControls();
  if(matchMedia('(max-width:900px)').matches) document.querySelector('.mobile-tabs [data-panel="canvas"]').click();
  fitView();
}
function renderShadowSprite(sp,color=0x0000004d) {
  const c=renderColorSprite(sp,palettes[0]);if(!c)return null;
  const cx=c.getContext('2d'),pixels=cx.getImageData(0,0,c.width,c.height),data=pixels.data;
  for(let i=0;i<data.length;i+=4) {data[i]=(color>>>24)&255;data[i+1]=(color>>>16)&255;data[i+2]=(color>>>8)&255;data[i+3]=Math.round(data[i+3]*(color&255)/255);}
  cx.putImageData(pixels,0,0);return c;
}
async function loadGameEntities() {
  try {
    let data;
    if(window.LivePreview?.available){
      data=LivePreview.catalog().filter(e=>!e.error).map(e=>{
        const record=LivePreview.snapshot(e);
        let sprite=exportsMap.find(s=>s.name===record.spriteName);
        if(!sprite){sprite={name:record.spriteName,sheet:1,index:0,kind:'runtime',runtimeRef:record.engineSource.spriteRef||'sprites.emptySprite2',runtimeBounds:record.bounds,paletteIds:[0]};exportsMap.push(sprite);}
        record.spriteName=sprite.name;return record;
      });
    }else {const response=await fetch('game-assets/entities.json');if(!response.ok)return;data=await response.json();if(!Array.isArray(data))return;}
    gameEntities=data.filter(e=>exportsMap.some(s=>s.name===e.spriteName));
    const select=$('gameEntity');
    const populate=()=>{const previous=select.value;select.replaceChildren(new Option(tr('Выберите объект игры…'),''));const query=$('entitySearch').value.toLowerCase();for(const entity of gameEntities.filter(e=>(e.varName+' '+e.strName+' '+(e.features||[]).join(' ')).toLowerCase().includes(query))) {const option=document.createElement('option');option.value=entity.varName;option.textContent=tr`${entity.strName} · ${entity.boxes.length} обл.${entity.features?.includes('light')?' · ☀':''}`;select.append(option);}select.value=previous;};populate();$('entitySearch').oninput=populate;
    $('gameEntityPanel').hidden=!gameEntities.length;$('entityCount').textContent=gameEntities.length;
    select.onchange=()=> {
      const e=gameEntities.find(e=>e.varName===select.value);if(!e)return;
      try{openEntity(e);}catch(error){toast(error.message);}
    };
  }catch(e){/* A static server can still use the bundled sprites. */}
}
// Картинка для библиотеки: составные объекты рисует игра, у анимации с пустым началом берётся самый заполненный кадр.
function spriteThumbnail(s) {
  if(s.kind==='runtime'&&window.LivePreview?.available) return LivePreview.thumbnail(entitiesOf(s.name)[0]);
  const first=composeSpriteCanvas(s,0);if(!Array.isArray(s.animation)) return first;
  const filled=c=>{if(!c) return 0;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4) if(d[i]) n++;return n;};
  if(filled(first)) return first;
  let best=first,most=0;for(const frame of new Set(s.animation)) {const c=composeSpriteCanvas({...s,animation:[frame]},0),n=filled(c);if(n>most) {best=c;most=n;}}
  // Палитра эмоций пустая: в игре их красит пони, здесь они серые.
  const wide=s.sheet===0?null:s.animation.map(i=>sprites2[i]).filter(Boolean).sort((a,b)=>b.w*b.h-a.w*a.h)[0];
  return most||!wide?best:renderColorSprite(wide,Uint32Array.from({length:256},(_,i)=>i?[0xffffffff,0xb9c4d0ff,0x7d8896ff,0x4a515cff][(i-1)%4]:0));
}
function renderList() {
  const q=$('search').value.trim().toLowerCase(), host=$('spriteList');
  const matches=exportsMap.filter(s=>!q||q.split(/\s+/).every(word=>s.name.toLowerCase().includes(word)));
  $('spriteCount').textContent=`${matches.length}`;
  host.replaceChildren();
  if(!matches.length) { const empty=document.createElement('div');empty.className='empty';empty.textContent=exportsMap.length?tr('По этому запросу спрайтов нет.'):tr('Загрузите файлы проекта или запустите start.bat.');host.append(empty);return; }
  const fragment=document.createDocumentFragment();
  const inGame=new Set(gameEntities.map(e=>e.spriteName)),edited=new Set();
  for(const d of spriteDrafts.values()) if(d.sprite&&(d.engineSource?isEditedEntity(d):inGame.has(d.sprite.name)?hasOwnSetup(d):!isUntouched(d,d.sprite))) edited.add(d.sprite.name);
  for(const s of matches.slice(0,listLimit)) {
    const d=document.createElement('div');d.className='sprite'+(selectedSprite?.name===s.name?' active':'')+(edited.has(s.name)?' edited':'');d.tabIndex=0;d.setAttribute('role','button');d.setAttribute('aria-pressed',String(selectedSprite?.name===s.name));
    const key=s.name+'|'+imageLoadVersion;
    if(!thumbnailCache.has(key)) {
      const mini=spriteThumbnail(s); thumbnailCache.set(key,mini?mini.toDataURL():null);
      if(thumbnailCache.size>1200) thumbnailCache.delete(thumbnailCache.keys().next().value);
    }
    const img=document.createElement('img');img.className='mini';img.alt='';img.loading='lazy';
    // Целый масштаб сохраняет ровные пиксели.
    img.onload=()=>{const k=Math.max(1,Math.min(4,Math.floor(Math.min(84/img.naturalWidth,60/img.naturalHeight))));img.width=img.naturalWidth*k;img.height=img.naturalHeight*k;};
    if(thumbnailCache.get(key)) img.src=thumbnailCache.get(key);
    const name=document.createElement('span');name.className='name';name.textContent=s.name;
    d.title=s.name+' · '+(s.animation?tr`${s.animation.length} кадров`:(getSpriteData(s)?.w||0)+' × '+(getSpriteData(s)?.h||0)+' px')+(edited.has(s.name)?tr(' · изменён вами'):inGame.has(s.name)?tr(' · настроен в игре'):'');
    const shelf=document.createElement('span');shelf.className='shelf';shelf.append(img);d.append(shelf,name);d.onclick=()=>selectSprite(s);d.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectSprite(s);}};
    fragment.append(d);
  }
  host.append(fragment);
  if(matches.length>listLimit) {const button=document.createElement('button');button.className='secondary list-more';button.textContent=tr`Показать ещё (${matches.length-listLimit})`;button.onclick=()=>{listLimit+=100;const top=host.scrollTop;renderList();host.scrollTop=top;};host.append(button);}
}
function boxColor(type) {
  if(EC.collisionTypes.has(type)) return '#ff8895';
  return {walkable:'#83d9bb',interact:'#79b9ff',trigger:'#c299ff',zone:'#c299ff',cover:'#e6c17b',bounds:'#a5b7c7'}[type]||'#c299ff';
}
function drawGrid(w,h) {
  const mode=$('gridMode').value; if(mode==='none') return;
  let sx=(mode==='pixel'?1:32)*zoom, sy=(mode==='pixel'?1:24)*zoom;
  if(mode==='pixel'&&zoom<4) {sx=8*zoom;sy=8*zoom;}
  if(sx<6||sy<6) {sx*=4;sy*=4;}
  const [ax,ay]=worldToScreen(0,0); ctx.lineWidth=1;ctx.strokeStyle=uiColor('mortar');ctx.beginPath();
  for(let x=((ax%sx)+sx)%sx;x<w;x+=sx){ctx.moveTo(Math.round(x)+.5,0);ctx.lineTo(Math.round(x)+.5,h);}
  for(let y=((ay%sy)+sy)%sy;y<h;y+=sy){ctx.moveTo(0,Math.round(y)+.5);ctx.lineTo(w,Math.round(y)+.5);}
  ctx.stroke();
}
function spriteRenderCanvas() {
  if(!selectedSprite) return null;
  if(selectedSprite.kind==='runtime')return null;
  const slot=Number($('paletteIdx').value)||0;
  const key=spriteCacheKey(selectedSprite,slot)+'|frame'+animationFrame;
  if(key!==lastRenderedSpriteKey) {
    const s=selectedSprite;
    if(s.animation?.length) {
      const frame=s.animation[animationFrame%s.animation.length], copy={...s,index:frame,animation:undefined,kind:s.kind==='animationShadow'?'shadowPalette':'static'};
      cachedSpriteCanvas=composeSpriteCanvas(copy,slot);
    } else cachedSpriteCanvas=composeSpriteCanvas(s,slot);
    lastRenderedSpriteKey=key;
  }
  return cachedSpriteCanvas;
}
function spriteRect() {
  if(window.LivePreview?.available&&selectedSprite){const r=LivePreview.bounds();if(r)return r;}
  const c=spriteRenderCanvas(); if(!c) return null;
  return {x:-(Number($('ox').value)||0)-(c._spriteMeta?.ox||0),y:-(Number($('oy').value)||0)-(c._spriteMeta?.oy||0),w:c.width,h:c.height};
}
function draw() {
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h) return;
  ctx.clearRect(0,0,w,h);ctx.fillStyle=window.LivePreview?.available?LivePreview.background():uiColor('ink');ctx.fillRect(0,0,w,h);drawGrid(w,h);
  const [ax,ay]=worldToScreen(0,0);
  ctx.strokeStyle=uiColor('mortar');ctx.lineWidth=1;ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(ax,0);ctx.lineTo(ax,h);ctx.moveTo(0,ay);ctx.lineTo(w,ay);ctx.stroke();
  const c=spriteRenderCanvas(),r=spriteRect();
  const rendered=window.LivePreview?.available&&LivePreview.render(ctx);
  if(!rendered&&c&&r) {const [x,y]=worldToScreen(r.x,r.y);ctx.imageSmoothingEnabled=false;ctx.drawImage(c,x,y,r.w*zoom,r.h*zoom);ctx.strokeStyle='#ffffff14';ctx.strokeRect(x,y,r.w*zoom,r.h*zoom);}
  const visible=boxes.filter(b=>b.visible!==false);
  const held=window.LivePreview?.available&&['pony','bat'].includes(LivePreview.state.mode);
  if($('showMask').checked&&!held) {
    maskCanvas.width=Math.ceil(w);maskCanvas.height=Math.ceil(h);const m=maskCanvas.getContext('2d');m.fillStyle=$('flying').checked?'#bd94ff':'#ff8895';
    for(const b of EC.maskRects(boxes,$('flying').checked)) {const [x,y]=worldToScreen(b.x,b.y);m.fillRect(x,y,b.w*zoom,b.h*zoom);}
    ctx.globalAlpha=.25;ctx.drawImage(maskCanvas,0,0);ctx.globalAlpha=1;
  }
  if($('showRegions').checked&&!held) for(const b of visible) drawBox(b,b.id===selectedBox);
  if(drawingRegion) drawBox(drawingRegion,true);
  drawRegionLabels();
  drawAnchor(Math.round(ax),Math.round(ay));
  if($('showLabels').checked)drawLabel('0, 0',ax+14,ay+10,uiColor('spark'),'12px "JetBrains Mono",Consolas,monospace');
  if($('showMask').checked) {
    const hit=EC.contains(EC.maskRects(boxes,$('flying').checked),mouseWorld.x,mouseWorld.y),[x,y]=worldToScreen(mouseWorld.x,mouseWorld.y);
    ctx.strokeStyle=hit?'#ff8895':'#83d9bb';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.stroke();
    $('status').textContent=(hit?tr('Движение заблокировано'):tr('Путь свободен'))+($('flying').checked?tr(' · полёт (tall)'):tr(' · ходьба'))+tr(' · маска включает размер персонажа; exact — без расширения');
  } else $('status').textContent=editorTool==='draw'?tr('Протяните мышью для создания формы · Esc — отменить'):tr('Space + мышь: камера · R: рисовать · V: выбор · F: вписать');
  $('status').title=$('status').textContent;$('status').classList.toggle('hint',!$('showMask').checked&&editorTool!=='draw');
  $('zoom').textContent=tr`Масштаб ${Math.round(zoom*100)}%`;
}
// Искра из логотипа отмечает точку (0, 0) объекта.
function drawAnchor(x,y) {
  for(const [color,pad] of [[uiColor('ink'),2],[uiColor('spark'),0]]) {ctx.fillStyle=color;ctx.fillRect(x-1-pad,y-9-pad,2+pad*2,18+pad*2);ctx.fillRect(x-9-pad,y-1-pad,18+pad*2,2+pad*2);ctx.fillRect(x-3-pad,y-3-pad,6+pad*2,6+pad*2);}
}
function drawLabel(text,x,y,color,font='12px "Golos Text","Segoe UI",sans-serif') {
  ctx.font=font;const w=Math.ceil(ctx.measureText(text).width)+12;x=Math.round(x);y=Math.round(y);
  ctx.fillStyle=uiColor('ink','e0');ctx.fillRect(x,y,w,20);ctx.fillStyle=color;ctx.fillText(text,x+6,y+14);
}
// Подписи рисуются поверх всех областей и не закрывают друг друга.
let regionLabels=[];
function drawRegionLabels() {
  const placed=[];
  for(const l of regionLabels.sort((a,b)=>b.selected-a.selected)) {
    let y=l.y;while(placed.some(p=>Math.abs(p.x-l.x)<120&&Math.abs(p.y-y)<21))y-=22;
    placed.push({x:l.x,y});drawLabel(l.text,l.x,y,l.color);
  }
  regionLabels=[];
}
function drawBox(b,selected) {
  const color=boxColor(b.type),segments=EC.collisionTypes.has(b.type)?EC.segments(b):[b];
  ctx.fillStyle=color+'38';ctx.strokeStyle=color;ctx.lineWidth=1;ctx.setLineDash([]);
  // Fill real strips, not an approximate rounded path or bounding rectangle.
  for(const r of segments) {if(r.w<=0||r.h<=0)continue;const [x,y]=worldToScreen(r.x,r.y);ctx.fillRect(x,y,r.w*zoom,r.h*zoom);}
  if(EC.collisionTypes.has(b.type)&&b.type!=='colliderRect') {
    ctx.fillStyle=color+'88';
    for(const r of segments) {if(r.w<=0||r.h<=0)continue;const [x,y]=worldToScreen(r.x,r.y);ctx.fillRect(x,y,Math.min(1,zoom),r.h*zoom);ctx.fillRect(x+r.w*zoom-1,y,1,r.h*zoom);}
  }
  const r=EC.bounds(segments.filter(r=>r.w>0&&r.h>0)),[rx,ry]=worldToScreen(r.x,r.y);
  ctx.setLineDash(selected?[]:[8,6]);ctx.lineWidth=2;ctx.strokeRect(rx,ry,r.w*zoom,r.h*zoom);ctx.setLineDash([]);
  if($('showLabels').checked) regionLabels.push({text:(SHAPE_NAMES[b.type]||b.type)+(b.tall===false?' · low':''),x:rx,y:ry-24,color,selected});
  if(selected) {const [x,y]=worldToScreen(b.x,b.y);ctx.strokeStyle=color;ctx.strokeRect(x,y,b.w*zoom,b.h*zoom);for(const [hx,hy] of [[x,y],[x+b.w*zoom,y],[x,y+b.h*zoom],[x+b.w*zoom,y+b.h*zoom]]) {ctx.fillStyle=uiColor('ink');ctx.fillRect(hx-6,hy-6,12,12);ctx.fillStyle=color;ctx.fillRect(hx-4,hy-4,8,8);}}
}
function hitBox(wx,wy,touch=false) {
  if(!$('showRegions').checked) return null;
  const selected=boxes.find(b=>b.id===selectedBox&&b.visible!==false&&!b.locked);
  if(selected&&handleHit(selected,wx,wy,touch)) return selected;
  for(let i=boxes.length-1;i>=0;i--) {
    const b=boxes[i];if(b.visible===false||b.locked)continue;
    const rs=EC.collisionTypes.has(b.type)?EC.segments(b):[b];
    if(EC.contains(rs,wx,wy)) return b;
  }
  return null;
}
function fitView() {
  const r=spriteRect(), parts=boxes.flatMap(b=>EC.collisionTypes.has(b.type)?EC.segments(b):[b]).filter(r=>r.w>0&&r.h>0);
  if(r)parts.push(r); parts.push({x:-8,y:-8,w:16,h:16});
  const b=EC.bounds(parts),w=canvas.clientWidth,h=canvas.clientHeight;
  zoom=Math.min(8,Math.max(.25,Math.min((w-56)/Math.max(1,b.w),(h-96)/Math.max(1,b.h))));
  panX=-(b.x+b.w/2)*zoom;panY=-(b.y+b.h/2)*zoom;draw();
}
function renderLayers() {
  const host=$('layers');host.replaceChildren();
  $('duplicateRegion').disabled=!selectedBox;$('deleteRegion').disabled=!selectedBox||!!boxes.find(b=>b.id===selectedBox)?.locked;
  if(!boxes.length) {const d=document.createElement('div');d.className='empty';d.textContent=tr('Областей пока нет. Добавьте форму ниже или нарисуйте её на холсте.');host.append(d);return;}
  for(const [i,b] of boxes.entries()) {
    const d=document.createElement('div');d.className='layer'+(selectedBox===b.id?' active':'')+(b.visible===false?' off':'');
    const sw=document.createElement('span');sw.className='swatch';sw.style.background=boxColor(b.type);
    const title=document.createElement('b');title.textContent=`${String(i+1).padStart(2,'0')} ${SHAPE_NAMES[b.type]||b.type}`;
    const info=document.createElement('span');info.className='muted';info.textContent=`${b.w}×${b.h}`;
    const hide=document.createElement('button');hide.className='eye';hide.innerHTML='<i class="icon i-eye"></i>';hide.title=tr('Видимость в редакторе (на экспорт не влияет)');hide.setAttribute('aria-label',tr('Показывать область'));hide.setAttribute('aria-pressed',String(b.visible!==false));
    hide.onclick=e=>{e.stopPropagation();saveState();b.visible=b.visible===false;renderLayers();draw();generate();};
    const lock=document.createElement('button');lock.className='lock';lock.innerHTML=`<i class="icon i-${b.locked?'lock':'unlock'}"></i>`;lock.title=tr('Закрепить область');lock.setAttribute('aria-label',tr('Закрепить область'));lock.setAttribute('aria-pressed',String(!!b.locked));lock.onclick=e=>{e.stopPropagation();saveState();b.locked=!b.locked;renderLayers();renderProps();draw();generate();};
    d.append(sw,title,info,hide,lock);d.onclick=()=>{selectedBox=b.id;renderLayers();renderProps();draw();};host.append(d);
  }
}
function renderProps() {
  const b=boxes.find(x=>x.id===selectedBox),host=$('selectedProps');host.replaceChildren();
  if(!b){host.textContent=tr('Выберите область на холсте или в списке. Угловые маркеры меняют её размер.');return;}
  const heading=document.createElement('b');heading.textContent=SHAPE_NAMES[b.type]||b.type;host.append(heading);
  const props=document.createElement('div');props.className='props';host.append(props);
  function field(name,label,value,type='number') {
    const l=document.createElement('label');l.textContent=label;if(['x','y','w','h'].includes(name))l.className='prefix';const input=document.createElement('input');input.type=type;input.dataset.prop=name;input.id='prop_'+name;input.disabled=!!b.locked;
    if(type==='checkbox') input.checked=!!value; else input.value=value;
    if(['w','h'].includes(name)) {input.min=1;input.max=2048;}
    if(name==='stepsCount') {input.min=0;input.max=7;}
    if(name==='interactRange') {input.min=0;input.step=.1;}
    l.append(input);props.append(l);
    input.addEventListener('focus',saveState);
    input.oninput=()=> {
      let value=type==='checkbox'?input.checked:type==='number'?Number(input.value):input.value;
      if(type==='number') {if(!Number.isFinite(value))return;if(['w','h'].includes(name))value=Math.max(1,Math.min(2048,Math.round(value)));else if(name==='stepsCount')value=Math.max(0,Math.min(7,Math.round(value)));else if(name==='interactRange')value=Math.max(0,value);else value=Math.max(-8192,Math.min(8192,Math.round(value)));}
      b[name]=value;renderLayers();draw();generate();
    };
  }
  for(const k of ['x','y','w','h']) field(k,k,b[k]);
  if(EC.collisionTypes.has(b.type)||b.type==='zone') field('tall',tr('Блокирует полёт'),b.tall!==false,'checkbox');
  if(b.type==='colliderRect') field('exact','Exact',b.exact,'checkbox');
  if(b.type==='colliderRound') field('stepsCount',tr('Ступени скругления'),b.stepsCount??2);
  if(b.type==='interact') field('interactRange',tr('Дальность в тайлах'),b.interactRange??3);
  if(b.type==='trigger') field('itemType',tr('Тип предмета (выражение TS)'),b.itemType||'','text');
  const help=document.createElement('div');help.className='settings-note';help.textContent=b.locked?tr('Область закреплена. Снимите закрепление в списке.'):EC.collisionTypes.has(b.type)?tr`${EC.segments(b).length} сегм. · tall блокирует ходьбу и полёт; exact отключает расширение на размер персонажа.`:tr('Размеры и координаты заданы в пикселях от (0, 0).');host.append(help);
}
/* ---------- Автоколлизия ----------
 * Контуры и образцы считает EditorCore, здесь только пиксели, панель и отмена. */
let autoState=null;
const autoExtents=new Map(), FIXED_ANCHOR=['collectable','flatCollectable','decal'];
// Контур цветного слоя (без тени), координаты от точки (0, 0).
function autoExtent(s,ox,oy,slot=0) {
  if(!s) return null;
  if(s.kind==='runtime') return s.runtimeBounds?EC.rectExtent(s.runtimeBounds):null;
  const key=`${s.name}|${slot}|${ox}|${oy}|${imageLoadVersion}`;
  if(!autoExtents.has(key)) {
    if(autoExtents.size>1500) autoExtents.clear();
    const copy=s.sheet===0||s.kind==='shadowOnly'?s:{...s,index:s.animation?.[0]??s.spriteIndexes?.[0]??s.index,animation:undefined,kind:'static'};
    const c=composeSpriteCanvas(copy,slot),meta=c?._spriteMeta;
    let extent=null;
    if(c) {const rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;extent=EC.spriteExtent(Uint8Array.from({length:c.width*c.height},(_,i)=>rgba[i*4+3]),c.width,c.height,-(meta?.ox||0)-ox,-(meta?.oy||0)-oy);}
    autoExtents.set(key,extent);
  }
  return autoExtents.get(key);
}
function autoSamples(name) {
  const family=EC.spriteFamily(name);
  return gameEntities.filter(e=>!FIXED_ANCHOR.includes(e.regType)&&(e.spriteName===name||EC.spriteFamily(e.spriteName)===family)).map(e=>({
    label:e.strName,typeName:e.engineSource?.typeName,spriteName:e.spriteName,boxes:e.boxes,
    extent:autoExtent(exportsMap.find(s=>s.name===e.spriteName),e.ox,e.oy,e.palette)
  }));
}
function autoKey() {return JSON.stringify([boxes,$('ox').value,$('oy').value]);}
function runAuto(change={}) {
  if(!$('autoPanel')) return; // Страница без панели автоколлизии.
  if(!selectedSprite) {toast(tr('Сначала выберите спрайт.'));return;}
  const identity=draftIdentity(projectData());
  // Подстройка сразу после «Авто» продолжает тот же шаг отмены.
  if(!autoState||autoState.identity!==identity||autoState.result!==autoKey()) {
    const ox=Number($('ox').value)||0,oy=Number($('oy').value)||0,source=window.LivePreview?.source;
    let extent=autoExtent(selectedSprite,ox,oy,Number($('paletteIdx').value)||0);
    if(!extent) {toast(tr('У этого спрайта нет непрозрачных пикселей.'));return;}
    if(selectedSprite.kind==='runtime') {const r=gameEntities.find(e=>e.engineSource?.typeName===source?.typeName);if(r) extent=EC.rectExtent({...extent,x:extent.x+r.ox-ox,y:extent.y+r.oy-oy});}
    const spriteName=selectedSprite.name,found=EC.findSimilar({spriteName,typeName:source?.typeName,extent},autoSamples(spriteName));
    const same=autoState?.identity===identity?autoState:null;
    saveState();
    autoState={identity,spriteName,extent,ox,oy,boxes:JSON.parse(JSON.stringify(boxes)),samples:found.list,usuallyEmpty:found.usuallyEmpty,
      moveAnchor:!source&&!boxes.length&&!FIXED_ANCHOR.includes($('regType').value),
      sample:Math.min(same?.sample??0,found.list.length),depth:null};
  }
  Object.assign(autoState,change);
  const a=autoState,sample=a.samples[a.sample]||null,contour=document.querySelector('[name=autoShape]:checked').value==='contour';
  let extent=a.extent,ox=a.ox,oy=a.oy;
  if(a.moveAnchor) {const p=EC.autoAnchor(extent,sample);ox+=p.x;oy+=p.y;extent={...extent,x:extent.x-p.x,y:extent.y-p.y,rows:extent.rows.map(r=>r&&[r[0]-p.x,r[1]-p.x])};}
  const made=EC.autoCollision({extent,spriteName:a.spriteName,sample,contour,depth:a.depth});
  const kept=a.boxes.filter(b=>b.locked||!EC.collisionTypes.has(b.type)),extras=made.extras.filter((b,i,all)=>!kept.some(k=>k.type===b.type)&&all.findIndex(v=>v.type===b.type)===i);
  const colliders=made.colliders.map(b=>({...b,id:newRegionId()}));
  boxes=[...colliders,...kept.map(b=>({...b})),...extras.map(b=>({...b,id:newRegionId()}))];
  selectedBox=colliders[0].id; $('ox').value=ox; $('oy').value=oy; $('showRegions').checked=true;
  a.result=autoKey();
  $('autoSample').replaceChildren(...a.samples.map((s,i)=>new Option(s.label,i)),new Option(tr('Только пиксели'),a.samples.length));
  $('autoSample').value=a.sample;
  $('autoDepth').max=made.maxDepth; $('autoDepth').value=made.depth; $('autoDepthValue').textContent=made.depth+' px';
  a.note=(sample?tr`По образцу ${sample.label}.`:a.samples.length||a.usuallyEmpty?tr('По пикселям спрайта.'):tr('По пикселям спрайта: похожих объектов с коллизией в игре нет.'))+(a.usuallyEmpty?tr(' У большинства похожих объектов коллизии нет — возможно, она не нужна.'):'')+tr(' Проверьте глубину основания.');
  updateSpriteInfo(); refreshEditor();
}
function pressAuto() {
  runAuto(autoState?.result===autoKey()?{sample:0,depth:null}:{});
  if(autoState?.result===autoKey()) toast(autoState.samples[autoState.sample]?tr('Коллизия по образцу ')+autoState.samples[autoState.sample].label:tr('Коллизия по пикселям спрайта'));
}
function syncAutoPanel() {
  if(!$('autoPanel')) return;
  const active=!!autoState&&autoState.identity===draftIdentity(projectData());
  $('autoPanel').hidden=!active;
  $('autoNote').textContent=active?autoState.note||'':tr('Заменит формы коллизии, кроме закрытых на замок. Клавиша A.');
}
function duplicateRegion() {
  const b=boxes.find(x=>x.id===selectedBox);if(!b)return;saveState();
  const clone={...b,id:newRegionId(),x:b.x+4,y:b.y+4,locked:false};delete clone.sourceFunctionId;boxes.push(clone);selectedBox=clone.id;refreshEditor();
}
function deleteRegion() {
  const b=boxes.find(x=>x.id===selectedBox);if(!b||b.locked)return;saveState();boxes=boxes.filter(x=>x!==b);selectedBox=null;refreshEditor();
}
function refreshEditor() {renderLayers();renderProps();draw();generate();}
function regionFromControls() {
  const type=$('collisionShape').value;
  return {id:newRegionId(),type,x:Math.round(Number($('shapeX').value)||0),y:Math.round(Number($('shapeY').value)||0),
    w:Math.max(1,Math.min(2048,Math.round(Number($('shapeW').value)||1))),h:Math.max(1,Math.min(2048,Math.round(Number($('shapeH').value)||1))),
    tall:$('shapeTall')?.checked!==false,exact:$('shapeExact')?.checked===true,stepsCount:Math.max(0,Math.min(7,Number($('shapeSteps')?.value??2))),
    interactRange:Math.max(0,Number($('shapeRange')?.value??3)),itemType:$('shapeType')?.value||''};
}
function addShape() {saveState();const b=regionFromControls();boxes.push(b);selectedBox=b.id;refreshEditor();}
function renderShapeExtra() {
  const type=$('collisionShape').value,host=$('shapeExtra');host.replaceChildren();
  function field(id,title,value,checkbox=false) {const label=document.createElement('label');label.textContent=title;const input=document.createElement('input');input.id=id;input.type=checkbox?'checkbox':typeof value==='number'?'number':'text';if(checkbox)input.checked=value;else input.value=value;if(id==='shapeSteps'){input.min=0;input.max=7;}label.append(input);host.append(label);}
  if(EC.collisionTypes.has(type)||type==='zone') field('shapeTall',tr('Блокирует полёт'),true,true);
  if(type==='colliderRect') field('shapeExact','Exact',false,true);
  if(type==='colliderRound') field('shapeSteps',tr('Ступени (0–7)'),2);
  if(type==='interact') field('shapeRange',tr('Дальность в тайлах'),3);
  if(type==='trigger') field('shapeType',tr('Тип предмета (необязательно)'),'');
}
function addSelectedFunction() {
  const name=$('functionSelect').value,values={};document.querySelectorAll('#functionEditor [data-field]').forEach(input=>values[input.dataset.field]=input.type==='checkbox'?input.checked:input.value);
  const f={id:'fn'+Date.now().toString(36)+(nextFunctionId++),name,values},b=EC.functionBox(f);
  if(EC.functionBox({name,values:{}})&&!b){toast(tr('Для визуальной области укажите числовые координаты.'));return;}
  saveState();if(b){delete b.sourceFunctionId;boxes.push(b);selectedBox=b.id;}else gameFunctions.push(f);
  renderFunctionList();refreshEditor();
}
function exportFunctions() {
  // Migrate old linked function previews once; edited boxes are authoritative.
  const linked=new Set(boxes.map(b=>b.sourceFunctionId).filter(Boolean));
  return gameFunctions.filter(f=>!linked.has(f.id));
}
function generate() {
  applyRegistrationAnchor();
  const data=projectData(),functions=exportFunctions(),extra=[];
  const shapeExtras=[];
  for(const f of functions) {const b=EC.functionBox(f);if(b)shapeExtras.push(b);else extra.push(functionToCode(f));}
  const output={...data,boxes:[...data.boxes,...shapeExtras]};
  $('code').textContent=EC.generate(output,[...preservedMixins,...extra]);
  const warnings=EC.validate(output);
  const nativeRecord=window.LivePreview?.available?LivePreview.recordFor(data.engineSource):null;
  const duplicateSourceName=!!nativeRecord&&data.varName===nativeRecord.varName;
  if(duplicateSourceName)warnings.push(tr('Для нового варианта задайте имя переменной, отличающееся от исходного объекта.'));
  const dynamicGeometry=functions.some(f=>EC.functionBox({name:f.name,values:{}})&&!EC.functionBox(f));
  if(dynamicGeometry) warnings.push(tr('Для отображения и экспорта импортированной области замените выражения координат числовыми значениями.'));
  if(preservedMixins.length&&!window.LivePreview?.available) warnings.push(tr('Для полного предпросмотра запустите start.bat.'));
  if(window.LivePreview?.available){$('code').textContent=LivePreview.exportCode(output,$('code').textContent);if(LivePreview.error)warnings.push(LivePreview.error);}
  $('warnings').textContent=warnings.join('\n');
  const invalid=!data.sprite||duplicateSourceName||dynamicGeometry||warnings.some(s=>/пустые|идентификатор|empty|identifier/.test(s));
  $('copy').disabled=invalid;syncAutoPanel();syncVariant();
  $('undoBtn').disabled=!history.length;$('redoBtn').disabled=!future.length;
  scheduleDraft();
}
function downloadProject() {
  const data=projectData(); const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob);
  const link=document.createElement('a');link.href=url;link.download=($('varName').value||'entity').replace(/[^A-Za-z0-9_$-]/g,'_')+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(tr('Настройки сохранены в JSON'));
}
function importProject(data) {
  const normalized=EC.normalize(data);
  if(normalized.engineSource&&window.LivePreview?.available&&!LivePreview.recordFor(normalized.engineSource))throw Error(tr('Исходный игровой объект отсутствует в текущей сборке: ')+normalized.engineSource.typeName);
  if(normalized.sprite) {
    const actual=exportsMap.find(s=>s.name===normalized.sprite.name);
    if(!actual) throw Error(tr('Спрайт ')+normalized.sprite.name+tr(' отсутствует в загруженном sprites.ts. Сначала загрузите нужные файлы проекта.'));
    normalized.sprite=actual;
  }
  saveState();restoreState(JSON.stringify(normalized));fitView();toast(tr('Настройки объекта загружены'));
}
function setTool(tool) {
  editorTool=tool;drawingRegion=null;canvas.style.cursor=tool==='draw'?'crosshair':'default';
  $('selectTool').classList.toggle('active',tool==='select');$('drawTool').classList.toggle('active',tool==='draw');draw();
}
function stopAnimation() {animationPlaying=false;$('playAnimation').textContent='▶';}
function animate(now) {
  if(!animationPlaying||!selectedSprite?.animation)return;
  const next=Math.floor((now-animationStart)/1000*projectData().fps)%selectedSprite.animation.length;
  if(next!==animationFrame){animationFrame=next;updateSpriteInfo();draw();}requestAnimationFrame(animate);
}
/* ---------- Проект: оформление и черновики ---------- */
let serverProject=null;
const counted=I18N.count;
let pickedFiles=false; // Файлы выбраны вручную: после перезагрузки их придётся выбрать снова.
function useDrafts(project) {
  clearTimeout(draftTimer);
  draftKey=!project||project.builtin?DRAFT_KEY:DRAFT_KEY+':'+project.id;
  try{draftBeforeLoad=JSON.parse(localStorage.getItem(draftKey));}catch(e){draftBeforeLoad=null;}
}
async function loadServerProject() {
  try {const response=await fetch('game-assets/project.json');if(response.ok)serverProject=await response.json();} catch(e) {/* Старый релиз без описания проекта. */}
  useDrafts(serverProject);
  if(window.ProjectTheme) await ProjectTheme.use(serverProject,true);
}
// Папка другого проекта, выбранная на странице: файлы читаются только в браузере.
async function readFolderProject(files) {
  const byPath=new Map(),top=(files[0]?.webkitRelativePath||'').split('/')[0];
  for(const f of files) byPath.set((f.webkitRelativePath||f.name).split('/').slice(1).join('/'),f);
  const json=new Map();
  for(const name of ProjectTheme.candidates) if(/\.json$/.test(name)&&byPath.has(name)) try{json.set(name,JSON.parse((await byPath.get(name).text()).replace(/^\uFEFF/,'')));}catch(e){/* Неверный JSON не мешает загрузке. */}
  const info=ProjectTheme.describe(name=>byPath.has(name),name=>json.get(name)||null,top);
  if(info.logo&&!Object.keys(info.colors).length) {
    const digest=await window.crypto?.subtle?.digest('SHA-256',await byPath.get(info.logo).arrayBuffer());
    info.builtin=!!digest&&Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')===ProjectTheme.STOCK_LOGO;
  }
  for(const kind of ['logo','icon']) if(info[kind]) info[kind]=URL.createObjectURL(byPath.get(info[kind]));
  return info;
}
async function openProjectFolder(fileList) {
  const files=Array.from(fileList||[]);if(!files.length) return;
  const info=window.ProjectTheme&&files[0].webkitRelativePath?await readFolderProject(files):null;
  await loadProjectFiles(files);thumbnailCache.clear();autoExtents.clear();lastVariant.clear();
  const same=!info||(info.builtin?!serverProject||serverProject.builtin:info.id===serverProject?.id);
  if(!same) {
    // Объекты и отрисовка сервера относятся к другой игре.
    rememberDraft();if(draftKey)localStorage.setItem(draftKey,JSON.stringify({current:projectData(),drafts:Array.from(spriteDrafts)}));
    useDrafts(info);spriteDrafts=new Map(draftBeforeLoad?.drafts||[]);
    if(window.LivePreview?.available){LivePreview.clear();LivePreview.available=false;}
    gameEntities=[];$('gameEntityPanel').hidden=true;
    selectedSprite=null;history=[];future=[];
  }
  if(info) await ProjectTheme.use(info);
  $('sourceState').textContent=`● ${info?.folder||tr('Папка проекта')} · ${counted(exportsMap.length,tr('спрайт'),tr('спрайта'),tr('спрайтов'))}`;
  if(exportsMap.length) selectSprite(exportsMap.find(s=>s.name===draftBeforeLoad?.current?.sprite?.name)||exportsMap.find(s=>/bench/.test(s.name))||exportsMap[0]);
}
async function tryAutoLoadProject() {
  if(location.protocol==='file:') {useDrafts(null);$('sourceState').textContent=tr('Запустите start.bat для автозагрузки. Или выберите папку проекта вручную.');return;}
  await loadServerProject();
  const local={label:tr('Локальные файлы praca'),ts:'praca/sprites.ts',path:'praca/'};
  for(const source of [{label:serverProject?.folder||tr('Папка проекта'),ts:'game-assets/sprites.ts',path:'game-assets/'},...(!serverProject||serverProject.builtin?[local]:[])]) {
    try {
      const responses=await Promise.all([source.ts,...['pony.png','pony2.png','pony2a.png'].map(n=>source.path+n)].map(url=>fetch(url)));
      if(responses.some(r=>!r.ok))continue;
      const text=await responses[0].text();if(!/createSprites\(/.test(text))continue;
      const images=await Promise.all(responses.slice(1).map(async response=> {
        const blob=await response.blob();return new Promise((resolve,reject)=>{const image=new Image(),url=URL.createObjectURL(blob);image.onload=()=>{URL.revokeObjectURL(url);resolve(image);};image.onerror=()=>{URL.revokeObjectURL(url);reject(Error(tr('Ошибка атласа')));};image.src=url;});
      }));
      [img1,img2,img2a]=images;rebuildImagePixelData();imageLoadVersion++;parseTS(text);
      if(!exportsMap.length)throw Error(tr('Нет спрайтов'));
      $('png1Status').textContent=`pony.png · ${img1.width}×${img1.height}`;$('png2Status').textContent=`pony2.png · ${img2.width}×${img2.height}`;$('png3Status').textContent=`pony2a.png · ${img2a.width}×${img2a.height}`;
      $('sourceState').textContent=`● ${source.label} · ${counted(exportsMap.length,tr('спрайт'),tr('спрайта'),tr('спрайтов'))}`;$('projectStatus').textContent=tr('Атласы загружены автоматически');
      await loadGameEntities();
      $('sourceState').textContent=`● ${source.label} · ${gameEntities.length?counted(gameEntities.length,tr('объект'),tr('объекта'),tr('объектов'))+' · ':''}${counted(exportsMap.length,tr('спрайт'),tr('спрайта'),tr('спрайтов'))}`;
      if(draftBeforeLoad?.current?.sprite) {
        try {spriteDrafts=new Map(draftBeforeLoad.drafts||[]);importProject(draftBeforeLoad.current);if(selectedSprite&&!draftBeforeLoad.current.engineSource&&isUntouched(draftBeforeLoad.current,selectedSprite))selectSprite(selectedSprite);history=[];future=[];generate();}
        catch(e){toast(tr('Черновик не восстановлен: ')+e.message);selectSprite(exportsMap.find(s=>/bench/.test(s.name))||exportsMap[0]);}
      } else {
        const initial=gameEntities.find(e=>e.varName==='bench1');
        if(initial) {$('gameEntity').value=initial.varName;importProject({...initial,varName:initial.engineSource?initial.varName.replace(/[^\w$]/g,'_')+'Edited':initial.varName,strName:initial.engineSource?initial.strName+'-edited':initial.strName,sprite:exportsMap.find(s=>s.name===initial.spriteName)});history=[];future=[];generate();}
        else selectSprite(exportsMap.find(s=>/bench/.test(s.name))||exportsMap[0]);
      }
      return;
    }catch(e) {console.warn(tr('Не удалось загрузить ')+source.label,e.message);}
  }
  $('sourceState').textContent=tr('Выберите папку проекта в разделе «Файлы» или запустите start.bat.');
  $('projectFiles').closest('details').open=true;
}

// Capture drawing gestures before the original selection/drag handlers.
canvas.addEventListener('pointerdown',e=> {
  if(editorTool!=='draw'||space||e.button!==0)return;
  e.stopImmediatePropagation();e.preventDefault();const p=pointer(e),w=screenToWorld(...p);
  const x=snapValue(w[0],'x'),y=snapValue(w[1],'y');
  drawingRegion={...regionFromControls(),x,y,w:1,h:1,startX:x,startY:y};
  canvas.setPointerCapture(e.pointerId);draw();
},true);
canvas.addEventListener('pointermove',e=> {
  if(!drawingRegion){if($('showMask').checked&&!dragging){const w=screenToWorld(...pointer(e));mouseWorld={x:Math.floor(w[0]),y:Math.floor(w[1])};draw();}return;}
  e.stopImmediatePropagation();const [wx,wy]=screenToWorld(...pointer(e)),x=snapValue(wx,'x'),y=snapValue(wy,'y'),b=drawingRegion;
  b.x=Math.min(b.startX,x);b.y=Math.min(b.startY,y);b.w=Math.min(2048,Math.max(1,Math.abs(x-b.startX)));b.h=Math.min(2048,Math.max(1,Math.abs(y-b.startY)));draw();
},true);
canvas.addEventListener('pointerup',e=> {
  if(!drawingRegion)return;e.stopImmediatePropagation();saveState();const b=drawingRegion;delete b.startX;delete b.startY;boxes.push(b);selectedBox=b.id;drawingRegion=null;
  if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);setTool('select');refreshEditor();
},true);
canvas.addEventListener('pointercancel',()=>{drawingRegion=null;draw();},true);
canvas.addEventListener('contextmenu',e=>e.preventDefault());
window.addEventListener('pointerup',()=>{renderLayers();scheduleDraft();});

function initEditor() {
  initGameFunctionUI();renderApiList();renderShapeExtra();renderLayers();renderProps();resize();generate();
  if($('autoPanel')) {
  $('autoBtn').onclick=pressAuto;$('autoRun').onclick=pressAuto;
  $('autoSample').onchange=()=>runAuto({sample:Number($('autoSample').value),depth:null});
  $('autoDepth').oninput=()=>runAuto({depth:Number($('autoDepth').value)});
  document.querySelectorAll('[name=autoShape]').forEach(input=>input.onchange=()=>runAuto());
  }
  if($('variantRow')) {
    $('entityVariant').onchange=()=>{const e=gameEntities.find(e=>e.varName===$('entityVariant').value);if(e)try{openEntity(e);}catch(error){toast(error.message);}else if(selectedSprite)selectSprite(selectedSprite,{blank:true});};
    $('holdInfo').onclick=showHeld;
  }
  $('addShape').onclick=addShape;$('collisionShape').onchange=renderShapeExtra;
  $('selectTool').onclick=()=>setTool('select');$('drawTool').onclick=()=>setTool('draw');
  $('fitView').onclick=fitView;$('zoomOut').onclick=()=>{zoom=Math.max(.25,zoom/1.25);draw();};$('zoomIn').onclick=()=>{zoom=Math.min(16,zoom*1.25);draw();};$('zoomReset').onclick=()=>{zoom=1;panX=panY=0;draw();};
  ['gridMode','showRegions','showLabels','showMask','flying'].forEach(id=>$(id).onchange=draw);
  $('undoBtn').onclick=undo;$('redoBtn').onclick=redo;$('duplicateRegion').onclick=duplicateRegion;$('deleteRegion').onclick=deleteRegion;
  $('saveBtn').onclick=downloadProject;$('download').onclick=downloadProject;$('importBtn').onclick=()=>$('jsonFile').click();
  $('jsonFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{importProject(JSON.parse(await file.text()));}catch(error){toast(error.message);}finally{e.target.value='';}};
  $('search').oninput=()=>{listLimit=100;renderList();};
  $('regType').addEventListener('change',()=>{applyRegistrationAnchor();draw();generate();});
  $('paletteIdx').addEventListener('change',()=>{updateSpriteInfo();invalidateSpriteCache();draw();generate();});
  for(const id of ['anchorCenter','anchorBottom','anchorReset','spriteNudgeLeft','spriteNudgeRight']) {
    $(id).onclick=()=>{const sp=currentSprite();if(!sp)return;saveState();
      if(['collectable','flatCollectable','decal'].includes($('regType').value))$('regType').value=$('regType').value==='decal'?'decalOffset':'doodad';
      const r=spriteRect();
      if(id==='anchorCenter')$('ox').value=(Number($('ox').value)||0)+Math.round(r.x+r.w/2);
      if(id==='anchorBottom'){$('ox').value=(Number($('ox').value)||0)+Math.round(r.x+r.w/2);$('oy').value=(Number($('oy').value)||0)+Math.round(r.y+r.h-1);}
      if(id==='anchorReset'){$('ox').value=sp.ox;$('oy').value=sp.oy;}
      if(id==='spriteNudgeLeft')$('ox').value=(Number($('ox').value)||0)+1;
      if(id==='spriteNudgeRight')$('ox').value=(Number($('ox').value)||0)-1;
      updateSpriteInfo();draw();generate();};
  }
  $('playAnimation').onclick=()=>{if(window.LivePreview?.available){LivePreview.setState({playing:!LivePreview.state.playing});$('playAnimation').textContent=LivePreview.state.playing?'Ⅱ':'▶';return;}if(animationPlaying){stopAnimation();return;}animationPlaying=true;animationStart=performance.now();$('playAnimation').textContent='Ⅱ';requestAnimationFrame(animate);};
  // События из окна справки не доходят до горячих клавиш редактора.
  $('helpDialog').addEventListener('keydown',e=>e.stopPropagation());
  $('helpDialog').addEventListener('click',e=>{if(e.target===$('helpDialog'))$('helpDialog').close();});
  $('helpBtn').onclick=()=>$('helpDialog').showModal();
  $('viewToggle').onclick=()=>$('viewToggle').setAttribute('aria-expanded',String($('viewToggle').getAttribute('aria-expanded')!=='true'));
  $('fps').oninput=()=>{animationStart=performance.now();generate();};
  // File inputs continue to work even without the local server.
  $('projectFiles').onchange=async e=>{try{await openProjectFolder(e.target.files);}catch(error){toast(error.message);}};
  new ResizeObserver(()=>resize()).observe(canvas);
  document.addEventListener('click',e=>{const button=e.target.closest('.mobile-tabs [data-panel]');if(!button)return;document.querySelector('.app').dataset.panel=button.dataset.panel;document.querySelectorAll('.mobile-tabs button').forEach(b=>b.classList.toggle('active',b===button));requestAnimationFrame(()=>{resize();if(button.dataset.panel==='canvas')fitView();});});
  window.addEventListener('keydown',e=> {
    if(e.target.closest('input,textarea,select,[contenteditable=true]'))return;
    const key=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey;
    if(ctrl&&key==='s'){e.preventDefault();downloadProject();return;}
    if(ctrl&&key==='d'){e.preventDefault();duplicateRegion();return;}
    if(key==='escape'){drawingRegion=null;dragging=null;setTool('select');return;}
    if(ctrl||e.altKey)return;
    if(e.key==='?'){e.preventDefault();$('helpDialog').showModal();return;}
    if(e.code==='KeyA'&&!e.repeat&&window.LivePreview?.state?.mode!=='walk'){pressAuto();return;}
    if(key==='r')setTool('draw');if(key==='v')setTool('select');if(key==='f')fitView();
    if(!e.shiftKey&&selectedBox&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){
      const b=boxes.find(b=>b.id===selectedBox);if(!b||b.locked)return;e.preventDefault();saveState();b.x+=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;b.y+=e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0;refreshEditor();
    }
  });
  // Save synchronously on close: debounced changes must survive an immediate reload.
  window.addEventListener('beforeunload',()=>{if(!draftKey)return;try{const current=projectData();if(current.sprite)spriteDrafts.set(draftIdentity(current),current);localStorage.setItem(draftKey,JSON.stringify({current,drafts:Array.from(spriteDrafts)}));}catch(e){}});
  document.fonts?.ready.then(()=>draw());
  document.addEventListener('projecttheme',()=>draw());
  $('langChoice').value=I18N.lang;$('langBtn').textContent=I18N.lang==='ru'?'EN':'RU';
  const chooseLang=value=>{if(pickedFiles&&!confirm(tr('Страница перезагрузится, и папку проекта нужно будет выбрать снова. Продолжить?'))){$('langChoice').value=I18N.lang;return;}I18N.choose(value);};
  $('langChoice').onchange=()=>chooseLang($('langChoice').value);$('langBtn').onclick=()=>chooseLang(I18N.lang==='ru'?'en':'ru');
  for(const input of document.querySelectorAll('.library-foot input[type=file]')) input.addEventListener('change',()=>{pickedFiles=true;});
  if(window.ProjectTheme&&$('themeChoice')) {$('themeChoice').value=ProjectTheme.choice();$('themeChoice').onchange=()=>ProjectTheme.choose($('themeChoice').value);}
  tryAutoLoadProject();
  if(window.LivePreview?.available)LivePreview.init();
  document.querySelectorAll('[data-inspector]').forEach(button=>button.onclick=()=>{document.querySelectorAll('[data-inspector-panel]').forEach(panel=>panel.hidden=panel.dataset.inspectorPanel!==button.dataset.inspector);document.querySelectorAll('[data-inspector]').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-selected',String(b===button));});document.querySelector('.right').scrollTop=0;});
}
initEditor();
