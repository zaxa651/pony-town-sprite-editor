/* Produce the complete static site served by the VPS image. No game config,
 * source checkout, tests, local drafts or credentials enter the web root. */
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const theme=require('../project-theme.js');
const defaultGame=path.resolve(root,process.env.GAME_PROJECT_PATH||'../game');
const engineFile=editor=>process.env.ENGINE_OUTPUT||path.join(editor,'generated/game-engine.js');
const publicFiles=['index.html','editor.js','editor.css','i18n.js','editor-core.js','engine-preview.js','project-theme.js','generated/game-engine.js',
  'ui/icon.svg',
  'ui/icons.css',
  'ui/fonts/OFL-GolosText.txt',
  'ui/fonts/OFL-Handjet.txt',
  'ui/fonts/OFL-JetBrainsMono.txt',
  'ui/fonts/golos-text-cyrillic.woff2',
  'ui/fonts/golos-text-latin.woff2',
  'ui/fonts/handjet-cyrillic.woff2',
  'ui/fonts/handjet-latin.woff2',
  'ui/fonts/jetbrains-mono-cyrillic.woff2',
  'ui/fonts/jetbrains-mono-latin.woff2'];
const sourceFiles=['engine-entry.ts','scripts/build-engine-preview.cjs','scripts/pack-site.cjs',...publicFiles.filter(f=>!f.startsWith('generated/'))];
const atlases=['pony.png','pony2.png','pony2a.png'];
const hash=buffer=>crypto.createHash('sha256').update(buffer).digest('hex');

// Title, logo and icon of the packed game for project-theme.js.
function readProject(game,editor=root){
  const has=name=>{try{return fs.statSync(path.join(game,name)).isFile();}catch{return false;}};
  const json=name=>{try{return JSON.parse(fs.readFileSync(path.join(game,name),'utf8').replace(/^\uFEFF/,''));}catch{return null;}};
  const info=theme.describe(has,json,path.basename(game)),files={};
  info.builtin=!!info.logo&&!Object.keys(info.colors).length&&hash(fs.readFileSync(path.join(game,info.logo)))===theme.STOCK_LOGO;
  for(const kind of ['logo','icon'])if(info[kind]){const target=`game-assets/project-${kind}${path.extname(info[kind]).toLowerCase()}`;files[target]=info[kind];info[kind]=target;}
  return {info,files};
}

const sourceRoot=game=>path.join(game,theme.SOURCES.find(dir=>fs.existsSync(path.join(game,dir,'generated/sprites.ts')))||theme.SOURCES[0]);

function sourceSnapshot(game=defaultGame,editor=root){
  const inputs={};
  function walk(directory){for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const file=path.join(directory,entry.name);if(entry.isDirectory())walk(file);else if(entry.isFile())inputs['game/'+path.relative(game,file).replaceAll('\\','/')]=hash(fs.readFileSync(file));}}
  walk(sourceRoot(game));
  for(const name of atlases)inputs['game/assets/images/'+name]=hash(fs.readFileSync(path.join(game,'assets/images',name)));
  const project=readProject(game,editor);inputs['game/project.json']=hash(JSON.stringify(project.info));
  for(const name of Object.values(project.files))inputs['game/'+name]=hash(fs.readFileSync(path.join(game,name)));
  for(const name of sourceFiles)inputs['editor/'+name]=hash(fs.readFileSync(path.join(editor,name)));
  const sorted=Object.fromEntries(Object.entries(inputs).sort(([a],[b])=>a.localeCompare(b,'en')));
  return {sha256:hash(JSON.stringify(sorted)),files:sorted};
}

function readCatalog(editor=root,optional=false){
  const context=vm.createContext({console,performance,setTimeout,clearTimeout,TextEncoder,TextDecoder,
    process:{hrtime:process.hrtime,uptime:()=>0},navigator:{userAgent:''},EditorCore:require(path.join(editor,'editor-core.js'))});
  context.self=context;context.HTMLAnchorElement=class {};
  vm.runInContext(fs.readFileSync(engineFile(editor),'utf8'),context,{timeout:30000});
  context.window=context;context.document={createElement:()=>({getContext:()=>({})})};
  vm.runInContext(fs.readFileSync(path.join(editor,'engine-preview.js'),'utf8'),context,{timeout:30000});
  if(!context.LivePreview.available){if(optional)return [];throw Error('The game renderer is incompatible with the editor.');}
  const records=context.LivePreview.catalog();
  const failures=records.filter(record=>record.error);
  if(failures.length)throw Error('Invalid game entities: '+failures.map(r=>r.strName+': '+r.error).join('; '));
  return records.map(record=>context.LivePreview.snapshot(record));
}

function packSite({output,game=defaultGame,editor=root,version='snapshot'}){
  output=path.resolve(output);game=path.resolve(game);editor=path.resolve(editor);
  if(output===editor||output===game||output.startsWith(game+path.sep))throw Error('Output must be a separate release directory.');
  if(fs.existsSync(output)&&fs.readdirSync(output).length)throw Error('Output directory is not empty: '+output);
  const before=sourceSnapshot(game,editor);
  const project=readProject(game,editor);
  const catalog=readCatalog(editor,!project.info.builtin);
  fs.mkdirSync(output,{recursive:true});
  const copied={};
  function copy(from,to){const bytes=fs.readFileSync(from),target=path.join(output,to);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes);copied[to]=hash(bytes);}
  for(const name of publicFiles)copy(name==='generated/game-engine.js'?engineFile(editor):path.join(editor,name),name);
  copy(path.join(sourceRoot(game),'generated/sprites.ts'),'game-assets/sprites.ts');
  for(const name of atlases)copy(path.join(game,'assets/images',name),'game-assets/'+name);
  for(const [target,name] of Object.entries(project.files))copy(path.join(game,name),target);
  fs.writeFileSync(path.join(output,'game-assets/project.json'),JSON.stringify(project.info));
  fs.writeFileSync(path.join(output,'game-assets/entities.json'),JSON.stringify(catalog));
  fs.writeFileSync(path.join(output,'healthz'),'ok\n');
  const after=sourceSnapshot(game,editor);
  if(before.sha256!==after.sha256)throw Error('Project files changed while packaging. Run the release build again.');
  const manifest={version,built_at:new Date().toISOString(),source_sha256:before.sha256,
    source_files:Object.keys(before.files).length,entities:catalog.length,files:copied};
  fs.writeFileSync(path.join(output,'build-info.json'),JSON.stringify(manifest,null,2)+'\n');
  return manifest;
}

if(require.main===module){
  try{const args=process.argv.slice(2),at=args.indexOf('--output');if(at<0||!args[at+1])throw Error('Usage: node scripts/pack-site.cjs --output <directory> [--version <tag>]');const tag=args.indexOf('--version');const manifest=packSite({output:args[at+1],version:tag<0?'snapshot':args[tag+1]});console.log('Packed site:',manifest.entities,'entities; source',manifest.source_sha256);}
  catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={sourceRoot,readProject,packSite,sourceSnapshot,readCatalog,publicFiles};
