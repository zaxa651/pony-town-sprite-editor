/* Geometry and export contract from the game: packages/game-core/src/common/
 * mixins.ts, region.ts, entities.ts. Coordinates are screen pixels; tiles are 32×24. */
(function(root) {
  'use strict';
  const steps = [[], [1], [3,1], [3,2,1], [4,2,1,1], [5,3,2,1,1], [9,5,3,2,1,1], [14,9,5,3,2,1,1]];
  const shapeTypes = ['colliderRect','colliderRound'];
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
    return [];
  }
  function contains(rects,x,y) { x=Math.floor(x); y=Math.floor(y); return rects.some(r=>x>=r.x&&y>=r.y&&x<r.x+r.w&&y<r.y+r.h); }
  function bounds(rects) {
    if(!rects.length) return {x:-32,y:-24,w:64,h:48};
    const x=Math.min(...rects.map(r=>r.x)), y=Math.min(...rects.map(r=>r.y));
    return {x,y,w:Math.max(...rects.map(r=>r.x+r.w))-x,h:Math.max(...rects.map(r=>r.y+r.h))-y};
  }
  const api={steps,shapeTypes,collisionTypes,rounded,segments,contains,bounds};
  if(typeof module!=='undefined') module.exports=api;
  root.EditorCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
