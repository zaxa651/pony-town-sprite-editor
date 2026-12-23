/* Bundle the user's actual game renderers into the local editor. */
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const defaultGame=path.resolve(root,'../game');
const game=path.resolve(root,process.env.GAME_PROJECT_PATH||defaultGame);
// Another game may be opened without its own node_modules.
const modules=[game,process.env.GAME_MODULES_PATH,defaultGame].filter(Boolean).map(folder=>path.join(folder,'node_modules')).filter(folder=>fs.existsSync(folder));
const load=name=>require(path.join(modules.find(folder=>fs.existsSync(path.join(folder,name)))||path.join(game,'node_modules'),name));
const esbuild=load('esbuild');
const ts=load('typescript');
const source=require('./pack-site.cjs').sourceRoot(game);

function instrument(source,file) {
  const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
  const changes=[],wrappers=[];
  for(const node of ast.statements) {
    if(!ts.isFunctionDeclaration(node)||!node.name||!node.body)continue;
    const name=node.name.text;
    if(!/^mix[A-Z]/.test(name))continue;
    changes.push([node.name.getStart(ast),node.name.end,'editorOriginal_'+name]);
    for(const modifier of node.modifiers||[])if(modifier.kind===ts.SyntaxKind.ExportKeyword)changes.push([modifier.getStart(ast),modifier.end,'']);
    wrappers.push(`export function ${name}(...args: any[]) { const result = editorOriginal_${name}(...args); if (typeof result === 'function') (result as any).__editor = {name: '${name}', args}; return result; }`);
  }
  for(const [a,b,text] of changes.sort((a,b)=>b[0]-a[0]))source=source.slice(0,a)+text+source.slice(b);
  if(file.endsWith('entities.ts')) {
    source=source.replace('return (DEVELOPMENT || SERVER) ? value : \'\';','return value;');
    const start=source.indexOf('function registerMix('),end=source.indexOf('\nexport function getEntityTypeName',start);
    const fn=source.slice(start,end).replace('return register(typeName,','const editorFactory = register(typeName,');
    source=source.slice(0,start)+fn.replace(/\n}\s*$/,`\n (editorFactory as any).__editorMixins = mixinsCompacted;\n (editorFactory as any).__editorName = typeName;\n editorRegistry.push(editorFactory);\n return editorFactory;\n}\n`)+source.slice(end);
    source=source.replace('const entities: EntityDescriptor[] = [];','const entities: EntityDescriptor[] = [];\nexport const editorRegistry: any[] = [];');
  }
  return source+'\n'+wrappers.join('\n');
}

async function build(){
  const result=await esbuild.build({
    entryPoints:[path.join(root,'engine-entry.ts')],nodePaths:modules,bundle:true,write:false,format:'iife',globalName:'BatsGame',platform:'browser',target:'es2020',
    // Use the same compiler semantics in the source checkout and Linux builder.
    tsconfigRaw:{compilerOptions:{target:'ES2022',experimentalDecorators:true,useDefineForClassFields:true}},
    define:{DEVELOPMENT:'false',SERVER:'false',TESTS:'false',BETA:'false',TOOL:'true',TOOLS:'false',TIMING:'false',global:'globalThis','process.env.NODE_ENV':'"production"'},
    loader:{'.glsl':'text','.png':'dataurl'},logLevel:'warning',
    plugins:[{name:'editor-game-source',setup(build){
      build.onResolve({filter:/^\.\.\/game\//},args=>{
        const file=path.join(source,args.path.slice('../game/packages/game-core/src/'.length)+'.ts');
        // Not every game has bats: the others are previewed without them.
        return file.endsWith('batDraw.ts')&&!fs.existsSync(file)?{path:'no-bats',namespace:'editor-stub'}:{path:file};
      });
      build.onLoad({filter:/./,namespace:'editor-stub'},()=>({contents:'export const drawBat=null,withBatHeldItem=null,getBatHeldItemAnchor=null;'}));
      build.onResolve({filter:/^@[\w-]+\/game-core\//},args=>({path:path.join(source,args.path.replace(/^@[\w-]+\/game-core\//,'')+'.ts')}));
      build.onLoad({filter:/[\\/]common[\\/](entities|mixins)\.ts$/},args=>({contents:instrument(fs.readFileSync(args.path,'utf8'),args.path),loader:'ts'}));
      build.onLoad({filter:/[\\/]generated[\\/]sprites\.ts$/},args=>({contents:fs.readFileSync(args.path,'utf8').replace(/import\s+\{[^;]+\}\s+from\s+['"][^'"]*(?:interfaces|headToys)['"];?/g,m=>m.replace(/^import /,'import type ')).replace(/import \{ parseSpriteColor \} from [^;]+;/,`function parseSpriteColor(str: string) { return str === '0' ? 0 : (str.length === 6 ? (((parseInt(str, 16) << 8) | 0xff) >>> 0) : (parseInt(str, 16) >>> 0)); }`),loader:'ts'}));
    }}]
  });
  const output=process.env.ENGINE_OUTPUT||path.join(root,'generated/game-engine.js');
  fs.mkdirSync(path.dirname(output),{recursive:true});
  fs.writeFileSync(output,result.outputFiles[0].contents);
  console.log('Bundled game renderers:',result.outputFiles[0].contents.length,'bytes');
}
if(require.main===module)build().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={build,instrument};
