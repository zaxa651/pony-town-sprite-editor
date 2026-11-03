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
