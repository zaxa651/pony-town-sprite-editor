/* Geometry and export contract from the game: packages/game-core/src/common/
 * mixins.ts, region.ts, entities.ts. Coordinates are screen pixels; tiles are 32×24. */
(function(root) {
  'use strict';
  const steps = [[], [1], [3,1], [3,2,1], [4,2,1,1], [5,3,2,1,1], [9,5,3,2,1,1], [14,9,5,3,2,1,1]];
  const shapeTypes = ['colliderRect','colliderRound','taperColliderSE','taperColliderSW','taperColliderNW','taperColliderNE','skewColliderNW','skewColliderNE','triangleColliderNW','triangleColliderNE'];
  const collisionTypes = new Set(shapeTypes);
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
  const api={steps,shapeTypes,collisionTypes,rounded,pony,segments,maskRects,contains,bounds};
  if(typeof module!=='undefined') module.exports=api;
  root.EditorCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
