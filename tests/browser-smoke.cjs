/* Real Chromium interaction checks. Uses the browser already installed on Windows,
 * and the game's existing ws package; no browser dependencies are installed. */
const fs=require('node:fs/promises');
const path=require('node:path');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const WebSocket=require(path.resolve(__dirname,'..',process.env.GAME_PROJECT_PATH||'../game','node_modules/ws'));
const base=process.argv[2]||'http://127.0.0.1:8093';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
  console.log('Starting Chromium checks...');
  const dir=path.resolve(__dirname,'../.qa');await fs.mkdir(dir,{recursive:true});
  const profile=await fs.mkdtemp(path.join(dir,'chrome-'));
  const chrome=spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',['--headless=new','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--disable-gpu','--no-sandbox','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
  let socket;
  try{
    let port;for(let i=0;i<100;i++){try{port=(await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];}catch{}if(port)break;await sleep(100);}
    assert.ok(port,'Chrome did not start');
    console.log('Chromium DevTools is ready.');
    const target=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();
    socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});
    let sequence=0;const pending=new Map(),errors=[];
    socket.on('message',data=>{const m=JSON.parse(data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);});
    const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;const timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method));},15000);pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});socket.send(JSON.stringify({id,method,params}));});
    const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
    await call('Runtime.enable');await call('Page.enable');
    await call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    await call('Page.navigate',{url:base+'/?lang=ru'});
    for(let i=0;i<100;i++){if(await evaluate('typeof selectedSprite!=="undefined" && !!selectedSprite'))break;await sleep(100);}
    const state=await evaluate('({sprite:selectedSprite?.name,count:exportsMap.length,palettes:palettes.length,source:$("sourceState").textContent,api:$("apiList").children.length})');
    assert.ok(state.count>400,JSON.stringify(state));assert.ok(state.sprite);assert.ok(state.api>0);assert.equal(errors.length,0,errors.join('\n'));
    console.log('Loaded real assets:',JSON.stringify(state));
    assert.ok(await evaluate('gameEntities.length>200'));
    assert.equal(await evaluate('Number($("oy").value)'),20);
    assert.equal(await evaluate('boxes.length'),2);
    assert.ok(await evaluate('$("code").textContent.includes("entities[bench1.type]")'));
    // Added mixins stay editable, and typing retains the same focused input.
    const beforeFunctionEdits=await evaluate('JSON.stringify(projectData())');
    await evaluate(`$('functionList').closest('details').open=true;$('functionSelect').value='mixPickable';renderFunctionEditor();document.querySelector('#functionEditor [data-field="x"]').value='20';document.querySelector('#functionEditor [data-field="y"]').value='20';$('addFunction').click();window.editFunctionX=document.querySelector('#functionList [data-field="x"]');editFunctionX.scrollIntoView({block:'center'});editFunctionX.focus();editFunctionX.select();`);
    await call('Input.insertText',{text:'42'});
    assert.equal(await evaluate('document.activeElement===editFunctionX'),true);
    assert.equal(await evaluate('gameFunctions.find(f=>f.name==="mixPickable").values.x'),'42');
    assert.ok(await evaluate('$("code").textContent.includes("mixPickable(42, 20)")'));
    assert.equal(await evaluate('LivePreview.entity.pickableX'),42);
    await evaluate(`{const input=document.querySelector('#functionList [data-field="y"]');input.focus();input.select();}`);
    await call('Input.insertText',{text:'-7'});
    assert.equal(await evaluate('LivePreview.entity.pickableY'),-7);
    assert.equal(await evaluate('gameFunctions.filter(f=>f.name==="mixPickable").length'),1);
    await evaluate(`$('undoBtn').click();`);assert.equal(await evaluate('gameFunctions.find(f=>f.name==="mixPickable").values.y'),'20');
    await evaluate(`$('redoBtn').click();`);assert.equal(await evaluate('gameFunctions.find(f=>f.name==="mixPickable").values.y'),'-7');
    const editedMixinJson=await evaluate('JSON.stringify(projectData())');await evaluate(`importProject(JSON.parse(${JSON.stringify(editedMixinJson)}));`);
    assert.equal(await evaluate('document.querySelector("#functionList [data-field=x]").value'),'42');
    assert.equal(await evaluate('document.querySelector("#functionList [data-field=y]").value'),'-7');
    await evaluate(`$('functionSelect').value='mixLight';renderFunctionEditor();$('addFunction').click();{const input=document.querySelector('#functionList [data-field="color"]');input.scrollIntoView({block:'center'});input.focus();input.select();}`);
    await call('Input.insertText',{text:'0x3366ccff'});
    assert.equal(await evaluate('LivePreview.entity.lightColor'),0x3366ccff);
    assert.ok(await evaluate('$("code").textContent.includes("mixLight(0x3366ccff,")'));
    const functionShot=await call('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(dir,'function-parameters.png'),Buffer.from(functionShot.data,'base64'));
    await evaluate(`importProject(JSON.parse(${JSON.stringify(beforeFunctionEdits)}));history=[];future=[];generate();document.querySelector('.right').scrollTop=0;`);
    // A game shadow is tinted with SHADOW_COLOR (30% black), never white.
    assert.ok(await evaluate(`(()=>{const s=sprites2[selectedSprite.shadowIndex],c=renderShadowSprite(s),p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return p.every((v,i)=>i%4===3?v<=77:v===0)&&p.some((v,i)=>i%4===3&&v>0);})()`));
    await evaluate(`boxes=[]; selectedBox=null; $('collisionShape').value='colliderRound'; renderShapeExtra(); $('shapeW').value=40; $('shapeH').value=10; $('addShape').click();`);
    assert.equal(await evaluate('boxes.length'),1);
    await evaluate(`$('prop_tall').checked=false; $('prop_tall').dispatchEvent(new Event('input')); $('prop_stepsCount').value=3; $('prop_stepsCount').dispatchEvent(new Event('input'));`);
    assert.equal(await evaluate('boxes[0].tall'),false);assert.equal(await evaluate('boxes[0].stepsCount'),3);
    await evaluate(`$('duplicateRegion').click();`);assert.equal(await evaluate('boxes.length'),2);
    await evaluate(`$('undoBtn').click();`);assert.equal(await evaluate('boxes.length'),1);
    await evaluate(`$('redoBtn').click();`);assert.equal(await evaluate('boxes.length'),2);
    assert.equal(await evaluate(`($('code').textContent.match(/mixColliders\\(/g)||[]).length`),1);
    // Native text input must keep Space, Delete, and Ctrl+Z for text editing.
    await evaluate(`$('varName').focus();`);
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Delete',code:'Delete',windowsVirtualKeyCode:46});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Delete',code:'Delete',windowsVirtualKeyCode:46});
    assert.equal(await evaluate('boxes.length'),2);await evaluate(`$('varName').blur();`);
    // Actual pointer gestures exercise drawing, pointer capture, moving and resizing.
    await evaluate(`$('snap').value='4'; $('collisionShape').value='colliderRect'; renderShapeExtra(); setTool('draw');`);
    const coords=await evaluate(`(()=>{const r=canvas.getBoundingClientRect(),a=worldToScreen(-40,18),b=worldToScreen(-8,30);return {x:r.left+a[0],y:r.top+a[1],x1:r.left+b[0],y1:r.top+b[1]};})()`);
    await call('Input.dispatchMouseEvent',{type:'mousePressed',x:coords.x,y:coords.y,button:'left',buttons:1,clickCount:1});
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:coords.x1,y:coords.y1,button:'left',buttons:1});
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:coords.x1,y:coords.y1,button:'left',buttons:0,clickCount:1});
    assert.equal(await evaluate('boxes.length'),3);assert.equal(await evaluate('boxes[2].w'),32);assert.equal(await evaluate('boxes[2].h'),12);
    // Drag the selected region and resize by grabbing just outside its corner.
    const point=async(x,y)=>evaluate(`(()=>{const r=canvas.getBoundingClientRect(),p=worldToScreen(${x},${y});return {x:r.left+p[0],y:r.top+p[1]};})()`);
    const gesture=async(a,b)=>{await call('Input.dispatchMouseEvent',{type:'mousePressed',...a,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',...b,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...b,button:'left',buttons:0,clickCount:1});};
    await gesture(await point(-24,24),await point(-20,28));
    assert.equal(await evaluate('boxes[2].x'),-36);assert.equal(await evaluate('boxes[2].y'),24);
    await gesture(await point(-3.5,36.5),await point(4,44));
    assert.equal(await evaluate('boxes[2].w'),40);assert.equal(await evaluate('boxes[2].h'),20);
    const snapshot=await evaluate('JSON.stringify(projectData())');await evaluate(`importProject(JSON.parse(${JSON.stringify(snapshot)}));`);assert.equal(await evaluate('boxes.length'),3);
    // Local palette slots and automatic collectable anchors match game helpers.
    await evaluate(`selectSprite(exportsMap.find(s=>s.sheet===1&&s.paletteIds?.length>1&&!s.animation&&s.kind!=='spritesPalette'),{blank:true}); $('paletteIdx').value=1; generate();`);
    assert.equal(await evaluate('projectData().palette'),1);
    await evaluate(`$('regType').value='collectable'; $('regType').dispatchEvent(new Event('change'));`);
    assert.equal(await evaluate('Number($("oy").value)'),await evaluate('currentSprite().h-1'));
    await evaluate(`selectSprite(exportsMap.find(s=>s.sheet===1&&s.animation?.length>1),{blank:true}); $('playAnimation').click(); $('playAnimation').click();`);await sleep(180);
    assert.ok(await evaluate('LivePreview.time>0'));await evaluate('stopAnimation();');
    await evaluate(`importProject(JSON.parse(${JSON.stringify(snapshot)}));`);
    await evaluate(`$('showMask').checked=true;draw();`);assert.equal(await evaluate(`EC.maskRects(boxes,true).length>0`),true);
    await evaluate(`fitView();`);
    const shot=await call('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(dir,'editor-desktop.png'),Buffer.from(shot.data,'base64'));
    // Drafts survive switching sprites and reloading the page.
    const sprite=await evaluate('selectedSprite.name');
    const sourceType=await evaluate('projectData().engineSource?.typeName');
    await evaluate('selectSprite(exportsMap.find(s=>s.name!==selectedSprite.name && s.sheet===1),{blank:true});');assert.equal(await evaluate('boxes.length'),0);
    if(sourceType)await evaluate(`$('gameEntity').value=gameEntities.find(e=>e.engineSource?.typeName===${JSON.stringify(sourceType)}).varName;$('gameEntity').dispatchEvent(new Event('change'));`);
    else await evaluate(`selectSprite(exportsMap.find(s=>s.name===${JSON.stringify(sprite)}));`);assert.equal(await evaluate('boxes.length'),3);
    await sleep(500);await call('Page.reload');await sleep(250);
    for(let i=0;i<100;i++){if(await evaluate(`typeof selectedSprite!=='undefined' && selectedSprite?.name===${JSON.stringify(sprite)} && boxes.length===3`))break;await sleep(100);}
    assert.equal(await evaluate('boxes.length'),3);
    // Compact layout fits the viewport and keeps every panel reachable.
    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await sleep(150);
    assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
    await evaluate(`document.querySelector('.mobile-tabs [data-panel="settings"]').click();`);assert.equal(await evaluate(`document.querySelector('.right').getBoundingClientRect().width`),390);
    await evaluate(`document.querySelector('.mobile-tabs [data-panel="canvas"]').click();`);
    await sleep(100);
    const mobile=await call('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(dir,'editor-mobile.png'),Buffer.from(mobile.data,'base64'));
    // Every registered game renderer must work through the Canvas batch adapter.
    const allRenderers=await evaluate(`(()=>{
      const c=document.createElement('canvas');c.width=c.height=256;const cx=c.getContext('2d');const failures=[];let count=0;
      for(const record of LivePreview.catalog()){
        try{const e=LivePreview.create(record._factory),batch=new LivePreview.CanvasBatch(cx),normal=new LivePreview.CanvasBatch(cx,'normal'),options={...BatsGame.interfaces.defaultDrawOptions,gameTime:1200,season:1};
          e.state=20;e.update?.(.1,1200);e.draw?.(batch,options);e.drawLight?.(normal,options);e.drawLightSprite?.(normal,options);count++;
        }catch(error){failures.push([record.strName,error.message]);}
      }
      return {count,failures};
    })()`);
    assert.ok(allRenderers.count>=821);assert.deepEqual(allRenderers.failures,[]);console.log('Actual game renderers verified:',allRenderers.count);
    await call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    await evaluate(`document.querySelector('.mobile-tabs [data-panel="canvas"]').click();`);
    const preset=async name=>evaluate(`(()=>{const e=gameEntities.find(e=>e.strName===${JSON.stringify(name)});if(!e)throw Error('Missing preset '+${JSON.stringify(name)});$('gameEntity').value=e.varName;$('gameEntity').dispatchEvent(new Event('change'));LivePreview.setState({playing:false,mode:'object',night:.95});draw();return LivePreview.error;})()`);
    assert.equal(await preset('lantern-on'),'');
    assert.ok(await evaluate('LivePreview.render.lastStats.lights>0'));
    await evaluate('LivePreview.setState({light:false});draw();');assert.equal(await evaluate('LivePreview.render.lastStats.lights'),0);assert.equal(await evaluate('LivePreview.render.lastStats.glows'),0);
    await evaluate(`LivePreview.setState({light:true,mode:'pony',night:.85});fitView();draw();`);
    assert.equal(await evaluate('LivePreview.error'),'');assert.ok(await evaluate('LivePreview.render.lastStats.sprites>10'));
    const heldPony=await call('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(dir,'preview-held-pony.png'),Buffer.from(heldPony.data,'base64'));
    await evaluate(`LivePreview.setState({mode:'bat',itemScale:1.4});fitView();draw();`);
    assert.equal(await evaluate('LivePreview.error'),'');assert.ok(await evaluate('LivePreview.render.lastStats.rects>10'));assert.ok(await evaluate('LivePreview.render.lastStats.glows>0'));
    const heldBat=await call('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(dir,'preview-held-bat.png'),Buffer.from(heldBat.data,'base64'));
    await evaluate(`const lightColorInput=document.querySelector('[data-behavior="light.color"]');lightColorInput.value='#00ff00';lightColorInput.dispatchEvent(new Event('change'));`);
    assert.ok(await evaluate('$("code").textContent.includes("0x00ff00ff")'));assert.equal(await evaluate('projectData().behavior.light.color'),0x00ff00ff);
    await evaluate(`const autoLightInput=document.querySelector('[data-behavior="autoLight"]');autoLightInput.checked=true;autoLightInput.dispatchEvent(new Event('change'));`);assert.ok(await evaluate('(LivePreview.entity.flags & 1024)!==0'));assert.ok(await evaluate('$("code").textContent.includes("EntityFlags.OnOff")'));
    await evaluate(`LivePreview.setState({time:0,playing:false,reflection:true,water:true});$('previewStep').click();draw();`);assert.ok(await evaluate('Math.abs(LivePreview.time-1/projectData().fps)<.0001'));assert.equal(await evaluate('LivePreview.error'),'');
    const nativeSaved=await evaluate('JSON.stringify(projectData())');await evaluate(`importProject(JSON.parse(${JSON.stringify(nativeSaved)}));`);assert.equal(await evaluate('projectData().behavior.light.color'),0x00ff00ff);
    await fs.writeFile(path.join(dir,'exported-native.ts'),await evaluate('$("code").textContent'));
    await preset('torch');await evaluate('LivePreview.setState({light:false});draw();');assert.equal(await evaluate('(LivePreview.entity.state & 0xf0)>>4'),0);
    await evaluate('LivePreview.setState({light:true});draw();');assert.equal(await evaluate('(LivePreview.entity.state & 0xf0)>>4'),1);
    await preset('pine1');const summer=await evaluate('LivePreview.entity.palettes.map(p=>Array.from(p.colors).join(",")).join("|")');await evaluate('LivePreview.setState({season:4});draw();draw();');const winter=await evaluate('LivePreview.entity.palettes.map(p=>Array.from(p.colors).join(",")).join("|")');assert.notEqual(summer,winter);
    const wallName=await evaluate('LivePreview.catalog().find(r=>r._recipe?.name==="mixDrawWall").strName');await preset(wallName);
    await evaluate('LivePreview.setState({halfWalls:true});draw();');assert.equal(await evaluate('LivePreview.error'),'');
    await preset('bench-1');await evaluate('boxes=EditorCore.normalize(LivePreview.snapshot(LivePreview.catalog().find(r=>r.strName==="bench-1"))).boxes;LivePreview.setState({mode:"walk",playing:true});LivePreview.player.x=-60;LivePreview.player.y=0;');
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'d',code:'KeyD',windowsVirtualKeyCode:68});await sleep(450);await call('Input.dispatchKeyEvent',{type:'keyUp',key:'d',code:'KeyD',windowsVirtualKeyCode:68});
    assert.ok(await evaluate('LivePreview.player.x < -45'));assert.equal(await evaluate('LivePreview.player.right'),true);
    // A finger on the canvas is the game's joystick and leaves the regions alone.
    const spot=await evaluate('(()=>{const r=canvas.getBoundingClientRect();LivePreview.player.x=-70;LivePreview.player.y=60;return {left:r.left,top:r.top,x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),x0:LivePreview.player.x,boxes:JSON.stringify(boxes)};})()');
    await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:spot.x,y:spot.y}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:spot.x-90,y:spot.y}]});await sleep(300);
    assert.deepEqual(await evaluate('[$("stickBase").hidden,$("stickKnob").hidden,LivePreview.player.right]'),[false,false,false]);
    await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.ok(await evaluate(`LivePreview.player.x < ${spot.x0}-5`));assert.deepEqual(await evaluate('[$("stickBase").hidden,$("stickKnob").hidden,JSON.stringify(boxes)]'),[true,true,spot.boxes]);
    // Double tap on a region: the same finger now drags it; a tap elsewhere lets go.
    const mark=await evaluate('(()=>{const r=canvas.getBoundingClientRect(),b=boxes.at(-1),p=worldToScreen(b.x+b.w/2,b.y+b.h/2);return {x:p[0]+r.left,y:p[1]+r.top,id:b.id,by:b.y}})()');
    const touch=(type,...p)=>call('Input.dispatchTouchEvent',{type,touchPoints:p.length?[{x:p[0],y:p[1]}]:[]});
    await touch('touchStart',mark.x,mark.y);await touch('touchEnd');await touch('touchStart',mark.x,mark.y);await touch('touchMove',mark.x,mark.y+40);await touch('touchEnd');
    assert.ok(await evaluate(`selectedBox===${JSON.stringify(mark.id)}&&boxes.at(-1).y>${mark.by}`));
    await sleep(400);await touch('touchStart',spot.left+20,spot.top+20);await touch('touchEnd');assert.equal(await evaluate('selectedBox'),null);
    assert.equal(await evaluate('LivePreview.error'),'');
    // A stale cached script must not be combined with a new page.
    assert.deepEqual(await evaluate(`Promise.all(['editor.js','index.html','game-assets/sprites.ts'].map(u=>fetch(u,{cache:'no-store'}).then(r=>/no-cache|no-store/.test(r.headers.get('cache-control')||''))))`),[true,true,true]);
    // Clicking a sprite that the game already configures opens the game's own settings.
    await evaluate(`LivePreview.setState({mode:'object'});spriteDrafts.clear();lastVariant.clear();$('search').value='apple';$('search').oninput();window.clickSprite=name=>[...document.querySelectorAll('#spriteList .sprite')].find(d=>d.querySelector('.name').textContent===name).click();clickSprite('apple_1');`);
    assert.deepEqual(await evaluate('[LivePreview.source.typeName,LivePreview.behavior.pickable.x,LivePreview.behavior.pickable.y,$("holdInfo").hidden,$("entityVariant").options.length,document.querySelector(`[data-behavior="pickable.x"]`).value,$("gameEntity").value]'),['apple',29,47,false,3,'29','apple']);
    assert.equal(await evaluate('document.querySelectorAll("#spriteList .edited").length'),0);
    await evaluate(`$('holdInfo').click();clickSprite('apple_2');`);assert.deepEqual(await evaluate('[LivePreview.source.typeName,LivePreview.state.mode,LivePreview.behavior.pickable.y]'),['apple-2','pony',47]);
    await evaluate(`clickSprite('apple_1');`);assert.deepEqual(await evaluate('[LivePreview.state.mode,document.querySelector(`[data-inspector-panel="behavior"]`).hidden,LivePreview.error]'),['pony',false,'']);
    await evaluate(`{LivePreview.setState({mode:'object'});document.querySelector('[data-inspector="geometry"]').click();const input=document.querySelector('[data-behavior="pickable.x"]');input.value=33;input.dispatchEvent(new Event('change'));}`);
    assert.ok(await evaluate('$("code").textContent.includes("mixPickable(33, 47")'));
    await evaluate(`$('entityVariant').value='appleGreen';$('entityVariant').dispatchEvent(new Event('change'));`);assert.deepEqual(await evaluate('[LivePreview.source.typeName,projectData().palette,LivePreview.behavior.pickable.x]'),['apple-green',1,29]);
    await evaluate(`$('entityVariant').value='apple';$('entityVariant').dispatchEvent(new Event('change'));`);assert.equal(await evaluate('LivePreview.behavior.pickable.x'),33);
    assert.equal(await evaluate('renderList(),document.querySelectorAll("#spriteList .edited").length'),1);
    // A new object keeps its own draft; an unlisted apple inherits the grip shared by the family.
    await evaluate(`$('entityVariant').value='';$('entityVariant').dispatchEvent(new Event('change'));addShape();`);assert.equal(await evaluate('LivePreview.source'),null);
    await evaluate(`$('holdInfo').click();LivePreview.setState({mode:'object'});document.querySelector('[data-inspector="geometry"]').click();`);assert.deepEqual(await evaluate('[LivePreview.behavior.pickable.x,LivePreview.behavior.pickable.y]'),[29,47]);
    await evaluate(`selectSprite(exportsMap.find(s=>s.name==='apple_green_apple'))`);assert.deepEqual(await evaluate('[LivePreview.source,LivePreview.behavior.pickable.x,LivePreview.behavior.pickable.y,boxes.length]'),[null,29,47,0]);
    await evaluate(`selectSprite(exportsMap.find(s=>s.name==='apple_1'))`);assert.deepEqual(await evaluate('[LivePreview.source,boxes.length]'),[null,1]);
    const opened=await evaluate(`(()=>{spriteDrafts.clear();lastVariant.clear();const failed=[];let held=0,count=0;for(const name of [...new Set(gameEntities.filter(e=>e.behavior?.pickable).map(e=>e.spriteName))]){selectedSprite=null;selectSprite(exportsMap.find(s=>s.name===name));count++;const e=gameEntities.find(e=>e.engineSource.typeName===LivePreview.source?.typeName);if(!e||JSON.stringify(e.behavior)!==JSON.stringify(LivePreview.behavior)||LivePreview.error)failed.push(name);else if(LivePreview.behavior.pickable)held++;}return {count,held,failed};})()`);
    assert.deepEqual(opened.failed,[]);console.log('Game settings opened from the library:',JSON.stringify(opened));
    // Automatic collision: one undo step for the press and its fine tuning.
    await evaluate(`LivePreview.setState({mode:'object'});spriteDrafts.clear();selectSprite(exportsMap.find(s=>s.name==='barrel'),{blank:true});boxes=[];$('ox').value=1;$('oy').value=2;refreshEditor();history=[];future=[];canvas.focus();`);
    const autoBefore=await evaluate('autoKey()'),press=async(key,code,vk)=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:vk,text:key});await call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk});};
    assert.equal(await evaluate('$("autoPanel").hidden'),true);
    await press('a','KeyA',65);
    const barrel=await evaluate('(()=>{const g=gameEntities.find(e=>e.strName==="barrel"),keys=["type","x","y","w","h","tall"],f=list=>JSON.stringify(list.map(b=>keys.map(k=>b[k])));return {made:f(boxes),game:f(g.boxes),anchor:[$("ox").value,$("oy").value].join(),source:[g.ox,g.oy].join(),hidden:$("autoPanel").hidden,code:$("code").textContent}})()');
    assert.equal(barrel.made,barrel.game);assert.equal(barrel.anchor,barrel.source);assert.equal(barrel.hidden,false);assert.ok(barrel.code.includes('mixColliders('));
    await evaluate(`$('autoDepth').value=5;$('autoDepth').dispatchEvent(new Event('input'));`);assert.equal(await evaluate('boxes[0].h'),5);
    await evaluate(`$('autoSample').value=$('autoSample').options.length-1;$('autoSample').dispatchEvent(new Event('change'));`);assert.ok(await evaluate('$("autoNote").textContent.length>0 && boxes.length===1'));
    await evaluate(`document.querySelector('[name=autoShape][value=contour]').click();`);assert.ok(await evaluate('boxes.length>1 && boxes.length<=6 && boxes.every(b=>b.type==="colliderRect")'));
    const autoJson=await evaluate('JSON.stringify(projectData())');assert.equal(await evaluate('history.length'),1);
    await evaluate(`$('undoBtn').click()`);assert.equal(await evaluate('autoKey()'),autoBefore);await evaluate(`$('redoBtn').click()`);assert.ok(await evaluate('boxes.length>1'));
    await evaluate(`importProject(JSON.parse(${JSON.stringify(autoJson)}));`);assert.equal(await evaluate('boxes.length'),JSON.parse(autoJson).boxes.length);
    // Locked regions and an existing platform survive; typing "a" in a field does nothing.
    await evaluate(`document.querySelector('[name=autoShape][value=simple]').checked=true;selectSprite(exportsMap.find(s=>s.name==='bench_1'),{blank:true});boxes=[{id:'keep',type:'colliderRect',x:1,y:2,w:3,h:4,tall:true,exact:false,locked:true},{id:'plat',type:'walkable',x:5,y:6,w:7,h:8},{id:'old',type:'colliderRect',x:90,y:90,w:9,h:9}];refreshEditor();$('autoBtn').click();`);
    assert.deepEqual(await evaluate('[boxes.some(b=>b.id==="keep"&&b.locked),boxes.filter(b=>b.type==="walkable").map(b=>b.id).join(),boxes.some(b=>b.id==="old"),boxes.length]'),[true,'plat',false,3]);
    await evaluate(`$('search').value='';$('search').focus();window.autoTyped=autoKey();`);await press('a','KeyA',65);assert.equal(await evaluate('$("search").value+"|"+(autoKey()===autoTyped)'),'a|true');
    await evaluate(`$('search').value='';$('search').oninput();canvas.focus();`);
    const autoAll=await evaluate(`(()=>{const started=performance.now(),failed=[];for(const s of exportsMap){try{const extent=autoExtent(s,0,0);if(!extent)continue;const found=EC.findSimilar({spriteName:s.name,extent},autoSamples(s.name));for(const sample of [null,...found.list])for(const contour of [false,true]){const made=EC.autoCollision({extent,spriteName:s.name,sample,contour});if(!made.colliders.length||EC.validate({sprite:s,varName:'a',boxes:made.colliders}).length)failed.push(s.name);}}catch(error){failed.push(s.name+': '+error.message);}}return {count:exportsMap.length,failed,ms:Math.round(performance.now()-started)};})()`);
    assert.deepEqual(autoAll.failed,[]);console.log('Automatic collision checked on sprites:',autoAll.count,autoAll.ms+' ms');
    await preset('lantern-on');await evaluate(`LivePreview.behavior.light.color=0xffc36eff;LivePreview.invalidate();LivePreview.setState({mode:'object',playing:true,night:.9,floor:'stone',water:false,reflection:false});document.querySelector('[data-inspector="scene"]').click();fitView();`);await sleep(80);
    const lamp=await call('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(dir,'preview-light.png'),Buffer.from(lamp.data,'base64'));
    assert.deepEqual(errors,[]);console.log('PASS: automatic collision, game presets, shadows, flags, drawing, moving, resizing, undo/redo, export, palette slots, animation, JSON import, drafts, reload, mobile layout.');
  }finally{if(socket)socket.close();chrome.kill();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
