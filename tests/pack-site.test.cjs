const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const {packSite,sourceSnapshot,publicFiles}=require('../scripts/pack-site.cjs');
const root=path.resolve(__dirname,'..'),game=path.resolve(root,process.env.GAME_PROJECT_PATH||'../game');
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');

test('VPS web root includes the fresh atlas and complete runtime, with no checkout or credentials',()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'bats-site-test-'));
  const output=path.join(temp,'site');
  const manifest=packSite({output,version:'test-release'});
  assert.equal(manifest.version,'test-release');assert.equal(manifest.entities,844);
  for(const file of publicFiles)assert.ok(fs.existsSync(path.join(output,file)),file);
  assert.equal(fs.readFileSync(path.join(output,'index.html'),'utf8'),fs.readFileSync(path.join(root,'index.html'),'utf8'));
  for(const name of ['pony.png','pony2.png','pony2a.png'])assert.equal(digest(fs.readFileSync(path.join(output,'game-assets',name))),digest(fs.readFileSync(path.join(game,'assets/images',name))));
  for(const name of ['server.py','.env','.git','praca','tests','scripts','engine-entry.ts'])assert.equal(fs.existsSync(path.join(output,name)),false,name);
  for(const[file,hash]of Object.entries(manifest.files))assert.equal(digest(fs.readFileSync(path.join(output,file))),hash,file);
  assert.equal(JSON.parse(fs.readFileSync(path.join(output,'game-assets/entities.json'))).length,844);
  assert.throws(()=>packSite({output}),/not empty/);
});

test('changed source and atlas content changes the release fingerprint and packaged bytes',()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'bats-snapshot-test-'));
  const fakeGame=path.join(temp,'game');
  fs.mkdirSync(path.join(fakeGame,'packages/game-core/src/generated'),{recursive:true});fs.mkdirSync(path.join(fakeGame,'assets/images'),{recursive:true});
  fs.writeFileSync(path.join(fakeGame,'packages/game-core/src/generated/sprites.ts'),'// current generated sprite data');
  for(const name of ['pony.png','pony2.png','pony2a.png'])fs.writeFileSync(path.join(fakeGame,'assets/images',name),'current-'+name);
  const before=sourceSnapshot(fakeGame);
  fs.writeFileSync(path.join(fakeGame,'assets/images/pony.png'),'new-atlas-version');
  const after=sourceSnapshot(fakeGame);assert.notEqual(after.sha256,before.sha256);
  const output=path.join(temp,'site');const manifest=packSite({output,game:fakeGame});
  assert.equal(fs.readFileSync(path.join(output,'game-assets/pony.png'),'utf8'),'new-atlas-version');
  assert.equal(manifest.source_sha256,after.sha256);
});

test('container build dependencies are pinned with lockfile integrity and Linux esbuild binaries',()=>{
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'docker/package.json'))),lock=JSON.parse(fs.readFileSync(path.join(root,'docker/package-lock.json')));
  for(const[name,version]of Object.entries(manifest.dependencies)){
    assert.match(version,/^\d+\.\d+\.\d+$/);const dependency=lock.packages['node_modules/'+name];assert.equal(dependency.version,version);assert.ok(dependency.integrity);
    for(const child of Object.keys({...dependency.dependencies,...dependency.optionalDependencies}))assert.ok(lock.packages['node_modules/'+child],child);
  }
  assert.ok(lock.packages['node_modules/@esbuild/linux-x64']);assert.ok(lock.packages['node_modules/@esbuild/linux-arm64']);
});
