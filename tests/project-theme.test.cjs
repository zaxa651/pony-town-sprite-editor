const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const theme=require('../project-theme.js');
const {readProject,packSite}=require('../scripts/pack-site.cjs');
const pixels=(...colors)=>Uint8ClampedArray.from(colors.flatMap(([r,g,b,count=100])=>Array(count).fill([r,g,b,255]).flat()));

function project(files) {
  const folder=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'bats-theme-test-')),'moon-harbor');
  for(const [name,data] of Object.entries({'src/ts/generated/sprites.ts':'// sprites','assets/images/pony.png':'1','assets/images/pony2.png':'2','assets/images/pony2a.png':'3',...files})) {
    fs.mkdirSync(path.dirname(path.join(folder,name)),{recursive:true});fs.writeFileSync(path.join(folder,name),data);
  }
  return folder;
}

test('text stays readable for a logo of any hue',()=>{
  const pairs=[['text','panel',9],['muted','panel',4.5],['muted','ivy-dark',4.5],['lime','panel',7],['ink','apple',7],['apple','panel',4.5],['ink','lime',7]];
  for(let accent=0;accent<360;accent+=5) for(const base of [null,20,140,260]) {
    const colors=theme.buildColors({accent,base,second:(accent+120)%360});
    for(const [a,b,least] of pairs) assert.ok(theme.contrast(colors[a],colors[b])>=least,`${a}/${b} при ${accent}/${base}`);
  }
});

test('accent comes from the logo, then the icon, and explicit colours win',()=>{
  const blue=pixels([40,90,230],[20,20,30]),grey=pixels([128,128,128]);
  assert.ok(Math.abs(theme.analyse(blue).accent-265)<20);
  assert.equal(theme.analyse(grey).accent,null);
  assert.deepEqual(theme.themeFrom([grey,blue]).colors.apple,theme.themeFrom([blue]).colors.apple);
  assert.deepEqual(theme.themeFrom([]).colors,theme.DEFAULTS);
  assert.equal(theme.themeFrom([blue],{apple:'#ABCDEF',panel:'url(x)'}).colors.apple,'#abcdef');
  assert.match(theme.themeFrom([blue],{panel:'url(x)'}).colors.panel,/^#[0-9a-f]{6}$/);
});

test('project files outside the folder and server configuration are never named',()=>{
  for(const name of ['../secret.png','/etc/a.png','C:\\a.png','config.json','a/../../b.png']) assert.equal(theme.isImage(name),false,name);
  assert.ok(theme.candidates.every(name=>!/config/i.test(name)));
});

test('a packed site carries the project name, logo and icon',()=>{
  const game=project({'favicons/manifest.json':'{"name":"Moon Harbor"}','config.json':'{"title":"private","secret":"private"}','assets/images/logo.png':'logo','favicons/favicon-32x32.png':'icon'});
  const output=path.join(path.dirname(game),'site');packSite({output,game});
  const text=fs.readFileSync(path.join(output,'game-assets/project.json'),'utf8'),info=JSON.parse(text);
  assert.deepEqual(info,{id:'moon-harbor',title:'Moon Harbor',folder:'moon-harbor',logo:'game-assets/project-logo.png',icon:'game-assets/project-icon.png',colors:{},builtin:false});
  assert.equal(fs.readFileSync(path.join(output,info.logo),'utf8'),'logo');assert.equal(fs.readFileSync(path.join(output,info.icon),'utf8'),'icon');
  assert.ok(!text.includes('private'));
});

test('a project without a logo uses its folder name; the known logo keeps the hand-made style',()=>{
  assert.deepEqual(readProject(project({})).info,{id:'moon-harbor',title:'moon-harbor',folder:'moon-harbor',logo:null,icon:null,colors:{},builtin:false});
  const stock=theme.STOCK_LOGO,game=project({'assets/images/logo.png':'stock logo'});
  assert.equal(readProject(game).info.builtin,false);
  try {theme.STOCK_LOGO=require('node:crypto').createHash('sha256').update('stock logo').digest('hex');assert.equal(readProject(game).info.builtin,true);}
  finally {theme.STOCK_LOGO=stock;}
});
