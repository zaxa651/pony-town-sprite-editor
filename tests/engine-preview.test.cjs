const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..'),game=path.resolve(root,process.env.GAME_PROJECT_PATH||'../game');
const context=vm.createContext({console,setTimeout,clearTimeout,TextEncoder,TextDecoder,process,performance,navigator:{userAgent:''},EditorCore:require('../editor-core.js')});
context.self=context;
vm.runInContext(fs.readFileSync(path.join(root,'generated/game-engine.js'),'utf8'),context);
context.window=context;context.document={createElement:()=>({getContext:()=>({})})};
vm.runInContext(fs.readFileSync(path.join(root,'engine-preview.js'),'utf8'),context);
const live=context.LivePreview,records=live.catalog();

test('the complete registry and composite trees initialize from the actual game',()=>{
  assert.equal(context.BatsGame.entities.editorRegistry.length-1,821);
  assert.ok(records.length>821);
  assert.equal(records.filter(r=>r.error).length,0);
  assert.ok(records.some(r=>r.engineSource.composite?.alias==='tree4'));
});
test('animated source offsets use dx/dy rather than FPS',()=>{
  const lantern=records.find(r=>r.strName==='lantern-on');
  assert.equal(lantern.ox,4);assert.equal(lantern.oy,13);assert.equal(lantern.fps,12);
  assert.ok(lantern.features.includes('light'));assert.ok(lantern.features.includes('hold'));
});
test('mixin fields resolve without evaluating JavaScript',()=>{
  assert.equal(live.expression('12 * 2 + 3'),27);
  assert.deepEqual(JSON.parse(JSON.stringify(live.expression('{x: 1, y: -2, options: [true, false]}'))),{x:1,y:-2,options:[true,false]});
  assert.equal(live.expression('sprites.lantern'),context.BatsGame.sprites.lantern);
  assert.equal(live.expression('WATER_FPS'),context.BatsGame.constants.WATER_FPS);
  assert.throws(()=>live.expression('window.fetch("https://example.com")'));
  assert.throws(()=>live.expression('{__proto__: {x: 1}}'));
});
test('export keeps original renderers and includes edited light and bat grip',()=>{
  const record=live.snapshot(records.find(r=>r.strName==='lantern-on'));
  Object.assign(record,{sprite:{name:'lantern',sheet:1},varName:'myLanternEdited',strName:'my-lantern-edited'});
  record.behavior.pickable.batGrip={x:5,y:-3};record.behavior.light.color=0x00ff00ff;record.behavior.autoLight=true;
  const code=live.exportCode(record,'');
  assert.ok(code.includes('entities[lanternOn.type].create'));
  assert.ok(code.includes('0x00ff00ff'));assert.ok(code.includes('"x":5'));
  assert.ok(code.includes('mixColliders('));
  assert.ok(code.includes('base.flags |= EntityFlags.OnOff'));
});
test('native and palette-override exports typecheck in the actual entities module',()=>{
  const ts=require(path.join(game,'node_modules/typescript'));
  const basePath=path.join(game,'packages/game-core/src/common/entities.ts');
  const original=fs.readFileSync(basePath,'utf8');
  const native=live.snapshot(records.find(r=>r.strName==='lantern-on'));
  Object.assign(native,{sprite:{name:'lantern',sheet:1},varName:'myTestLanternEdited',strName:'my-test-lantern-edited',ox:5});
  const recolor=live.snapshot(records.find(r=>r._primary.sprite?.palettes?.length>1));
  Object.assign(recolor,{sprite:{name:'palette_sprite',sheet:1},varName:'myTestPaletteEdited',strName:'my-test-palette-edited',palette:recolor.palette===0?1:0});
  const compound=live.snapshot(records.find(r=>r.engineSource.composite));
  Object.assign(compound,{sprite:{name:compound.spriteName,sheet:1},varName:'myTestTreeEdited',strName:'my-test-tree-edited'});
  const output=original+'\n'+live.exportCode(native,'')+'\n'+live.exportCode(recolor,'')+'\n'+live.exportCode(compound,'');
  const config=ts.readConfigFile(path.join(game,'tsconfig.core.json'),ts.sys.readFile);
  const parsed=ts.parseJsonConfigFileContent(config.config,ts.sys,game);
  const host=ts.createCompilerHost({...parsed.options,noEmit:true});const read=host.readFile.bind(host);
  host.readFile=file=>path.resolve(file)===path.resolve(basePath)?output:read(file);
  const program=ts.createProgram([basePath,...parsed.fileNames.filter(f=>f.endsWith('.d.ts'))],{...parsed.options,noEmit:true},host);
  const errors=ts.getPreEmitDiagnostics(program).filter(d=>d.file&&path.resolve(d.file.fileName)===path.resolve(basePath)&&d.start>=original.length);
  assert.deepEqual(errors.map(d=>ts.flattenDiagnosticMessageText(d.messageText,'\n')),[]);
});
