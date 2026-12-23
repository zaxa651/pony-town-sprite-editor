const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const core=require('../editor-core.js');
const root=path.resolve(__dirname,'..',process.env.GAME_PROJECT_PATH||'../game');
const gameAvailable=fs.existsSync(path.join(root,'node_modules/typescript'));

test('geometry matches the actual game functions', {skip:!gameAvailable},()=>{
  const ts=require(path.join(root,'node_modules/typescript'));
  const source=fs.readFileSync(path.join(root,'packages/game-core/src/common/mixins.ts'),'utf8');
  const ast=ts.createSourceFile('mixins.ts',source,ts.ScriptTarget.Latest,true);
  const names=new Set(['collider','roundedColliderList',...core.shapeTypes.slice(2)]);
  const snippets=[];
  for(const node of ast.statements){
    if(ts.isFunctionDeclaration(node)&&names.has(node.name?.text))snippets.push(node.getText(ast).replace(/^export /,''));
    if(ts.isVariableStatement(node)&&node.declarationList.declarations.some(d=>d.name.getText(ast)==='predefinedSteps'))snippets.push(node.getText(ast));
  }
  const compiled=ts.transpileModule(snippets.join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText;
  const sandbox=vm.createContext({DEVELOPMENT:false});vm.runInContext(compiled,sandbox);
  for(const type of core.shapeTypes){
    for(const [x,y,w,h,steps,tall] of [[-20,-4,40,8,2,true],[9,12,60,24,4,false],[-3,-9,10,3,0,true]]){
      const b={type,x,y,w,h,stepsCount:steps,tall,exact:false};
      const expected=type==='colliderRect'?[sandbox.collider(x,y,w,h,tall,false)]:type==='colliderRound'?sandbox.roundedColliderList(x,y,w,h,steps,tall):sandbox[type](x,y,w,h,tall);
      assert.deepEqual(core.segments(b),JSON.parse(JSON.stringify(expected)),type);
    }
  }
});

test('collision masks respect exact, flight and exclusive pixel boundaries',()=>{
  const box={type:'colliderRect',x:0,y:0,w:10,h:4,tall:false,exact:false};
  assert.equal(core.contains(core.maskRects([box]),-12,-2),true);
  assert.equal(core.contains(core.maskRects([box]),23,0),false);
  assert.equal(core.maskRects([box],true).length,0);
  assert.equal(core.contains(core.maskRects([{...box,exact:true}]),-1,0),false);
  assert.equal(core.contains(core.maskRects([{...box,exact:true}]),9,3),true);
  assert.equal(core.contains(core.maskRects([{...box,exact:true}]),10,3),false);
  assert.equal(core.maskRects([{...box,tall:true}],true).length,core.pony.length);
});

const project={sprite:{name:'bench',sheet:1,paletteIds:[60,71]},varName:'bench',strName:'bench-1',regType:'doodad',ox:10,oy:12,palette:1,
  boxes:[{type:'colliderRect',x:-10,y:-2,w:20,h:4,tall:true},{type:'taperColliderSE',x:0,y:0,w:20,h:8,tall:false},{type:'colliderRound',x:-5,y:-5,w:20,h:10,stepsCount:2}]};
test('all collision shapes export in one mixColliders, using a local palette slot',()=>{
  const code=core.generate(project);
  assert.equal((code.match(/mixColliders\(/g)||[]).length,1);
  assert.ok(code.includes('...taperColliderSE('));
  assert.ok(code.startsWith('export const bench = doodad(n("bench-1"), sprites.bench, 10, 12, 1,'));
  assert.ok(!code.includes('71'));
  assert.ok(!code.includes('\\n'));
});
test('collectable and decal use the real game constructor signatures',()=>{
  for(const regType of ['collectable','flatCollectable','decal']) {
    const code=core.generate({...project,regType,boxes:[]});
    assert.ok(code.includes(`${regType}(n("bench-1"), sprites.bench, 1\n)`));
  }
});
test('legacy JSON linked previews are migrated once, preserving edited geometry',()=>{
  const data=core.normalize({...project,boxes:[{...project.boxes[0],id:'fnbox_fn1',sourceFunctionId:'fn1',x:-33}],gameFunctions:[{id:'fn1',name:'mixColliderRect',values:{x:100,y:0,w:10,h:10}},{id:'legacy',name:'mixColliders',values:{}}]});
  assert.equal(data.boxes.length,1);assert.equal(data.boxes[0].x,-33);assert.equal(data.gameFunctions.length,0);
  assert.throws(()=>core.normalize({...project,boxes:[{type:'colliderRect',x:0,y:0,w:Infinity,h:2}]}));
  assert.equal(core.normalize({...project,boxes:[{...project.boxes[0],y:-12.4}]}).boxes[0].y,-12.4);
});
test('unsafe rounded sizes and overwritten non-collider bounds are reported',()=>{
  assert.ok(core.validate({...project,boxes:[{type:'colliderRound',x:0,y:0,w:2,h:2,stepsCount:7}]}).length);
  assert.ok(core.validate({...project,boxes:[{type:'walkable'},{type:'walkable'}]}).some(s=>s.includes('walkable')));
});

// 'X' is an opaque pixel; (dx, dy) is the position of the top left pixel.
const extent=(rows,dx=0,dy=0)=>core.spriteExtent(Uint8Array.from(rows.join('').replace(/./g,c=>c==='X'?1:0),v=>v*255),rows[0].length,rows.length,dx,dy);
const block=(w,h,dx,dy)=>extent(Array(h).fill('X'.repeat(w)),dx,dy);
const plain=v=>JSON.parse(JSON.stringify(v));
test('sprite extent ignores transparent margins and weak shadow pixels',()=>{
  assert.deepEqual(plain(extent(['....','.XX.','.X..','....'],-2,-3)),{x:-1,y:-2,w:2,h:2,rows:[[-1,1],[-1,0]]});
  assert.equal(extent(['..','..']),null);
  assert.equal(core.spriteExtent(Uint8Array.from([80,255]),2,1).w,1);
  assert.equal(core.spriteExtent(Uint8Array.from([80,80]),2,1).w,2);
});
test('automatic collision without a sample covers the base of the sprite',()=>{
  const tall=core.autoCollision({extent:block(20,30,-10,-29)});
  assert.deepEqual(plain(tall.colliders),[{type:'colliderRect',x:-10,y:-14,w:20,h:15,tall:true,exact:false}]);
  assert.equal(core.autoCollision({extent:block(20,10,0,0)}).colliders[0].tall,false);
  const round=core.autoCollision({extent:extent([...Array(20).fill('X'.repeat(16)),'..'+'X'.repeat(12)+'..','....'+'X'.repeat(8)+'....'])}).colliders[0];
  assert.equal(round.type,'colliderRound');
  const deep=core.autoCollision({extent:block(20,30,-10,-29),depth:4});assert.equal(deep.colliders[0].h,4);assert.equal(deep.colliders[0].y+4,1);
});
test('automatic collision follows the closest game object and its extra regions',()=>{
  const boxes=[{id:'a',type:'colliderRound',x:-8,y:-6,w:16,h:8,stepsCount:2,tall:false},{id:'b',type:'walkable',x:-10,y:-20,w:20,h:18},{id:'c',type:'trigger',x:0,y:0,w:4,h:4}];
  const samples=[{label:'near',spriteName:'bench_2',extent:block(20,20,-10,-17),boxes},{label:'far',spriteName:'bench_9',extent:block(90,90,0,0),boxes},{label:'other',spriteName:'tree_1',extent:block(24,20,0,0),boxes},{label:'none',spriteName:'bench_3',extent:block(24,20,0,0),boxes:[]}];
  const target={spriteName:'bench_1',extent:block(24,20,-12,-17)},found=core.findSimilar(target,samples);
  assert.deepEqual(found.list.map(s=>s.label),['near','far']);assert.equal(found.usuallyEmpty,false);
  const made=core.autoCollision({...target,sample:found.list[0]});
  assert.deepEqual(plain(made.colliders),[{type:'colliderRound',x:-10,y:-6,w:20,h:8,stepsCount:2,tall:false}]);
  assert.deepEqual(plain(made.extras),[{type:'walkable',x:-12,y:-20,w:24,h:18}]);
  assert.deepEqual(core.autoAnchor(block(24,20,0,0),samples[0]),{x:12,y:17});
  assert.deepEqual(core.autoAnchor(block(24,20,0,0)),{x:12,y:19});
  assert.ok(core.findSimilar({spriteName:'bench_1',extent:target.extent},[samples[0],samples[3],{...samples[3]},{...samples[3]}]).usuallyEmpty);
});
test('contour collision stays within six integer rectangles',()=>{
  const rows=Array.from({length:40},(_,i)=>{const pad=(i*7)%13;return '.'.repeat(pad)+'X'.repeat(40-2*pad)+'.'.repeat(pad);});
  const e=extent(rows,-20,-30.4),made=core.autoCollision({extent:e,contour:true,depth:40});
  assert.ok(made.colliders.length>0&&made.colliders.length<=6);
  assert.ok(made.colliders.every(b=>[b.x,b.y,b.w,b.h].every(Number.isInteger)&&b.w>0&&b.h>0));
  assert.equal(core.autoCollision({extent:block(20,20,0,0),contour:true}).colliders.length,1);
  assert.deepEqual(core.validate({...project,boxes:made.colliders}),[]);
  const gaps=extent(Array.from({length:39},(_,i)=>i%2?'....':'XXXX'));assert.ok(core.autoCollision({extent:gaps,contour:true,depth:39}).colliders.length<=6);
});

test('a platform keeps the character out of the water, as in worldMap.ts',()=>{
  const plat={type:'walkable',x:-36,y:-6,w:75,h:30},wall={type:'colliderRect',x:100,y:0,w:9,h:9};
  const at=(x,y,boxes=[plat,wall])=>core.onPlatform(boxes,x,y);
  assert.deepEqual([at(0,0),at(-36,-6),at(38.9,23.9)],[true,true,true]);
  assert.deepEqual([at(39,0),at(0,24),at(-37,0),at(104,4)],[false,false,false,false]);
  assert.equal(at(0,0,[]),false);
  assert.equal(at(0,0,[plat,{...plat,x:200}]),false,'the engine keeps the last platform');
});
test('the joystick has the dead zone, directions and two speeds of the game',()=>{
  const v=(x,y)=>{const r=core.stickVector(x,y);return [r.x,r.y].map(n=>Math.round(n*1000)/1000+0);};
  assert.deepEqual([v(0,0),v(15,0),v(-9,12)],[[0,0],[0,0],[0,0]]);
  assert.deepEqual([v(16,0),v(57,0),v(58,0),v(300,0)],[[.5,0],[.5,0],[1,0],[1,0]]);
  assert.deepEqual([v(0,-90),v(0,90),v(-90,4),v(-90,-4)],[[0,-1],[0,1],[-1,0],[-1,0]]);
  assert.deepEqual([v(80,80),v(-80,-80),v(40,-90)],[[.707,.707],[-.707,-.707],[.447,-.894]]);
});
