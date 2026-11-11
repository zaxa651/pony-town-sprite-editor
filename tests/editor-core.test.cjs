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
