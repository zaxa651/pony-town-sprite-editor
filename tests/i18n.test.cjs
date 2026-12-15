const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const i18n=require('../i18n.js');
const root=path.resolve(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8'),cyrillic=/[А-Яа-яЁё]/;

// Ключ шаблона tr`…${x}…` такой же, как в самой функции: «…{0}…».
function templateKey(source,at) {
  let key='',index=0;
  for(let i=at;source[i]!=='`';i++) {
    if(source[i]==='\\') {key+=source.slice(i,++i+1);continue;}
    if(source[i]!=='$'||source[i+1]!=='{') {key+=source[i];continue;}
    let depth=1;i++;while(depth) {i++;if(source[i]==='{')depth++;if(source[i]==='}')depth--;}
    key+='{'+index+++'}';
  }
  return key;
}
function keysOf(source) {
  const keys=[];
  for(const m of source.matchAll(/\btr\(('(?:[^'\\]|\\.)*')\)/g)) keys.push(Function('return '+m[1])());
  for(const m of source.matchAll(/\btr`/g)) keys.push(templateKey(source,m.index+3));
  return keys.filter(key=>cyrillic.test(key));
}

test('every Russian string in the code has an English translation',()=>{
  let total=0;
  for(const file of ['editor.js','engine-preview.js','editor-core.js','project-theme.js']) for(const key of keysOf(read(file))) {total++;assert.ok(Object.hasOwn(i18n.EN,key),file+': '+key);}
  assert.ok(total>150);
});

test('every Russian label in the page has an English translation',()=>{
  const html=read('index.html'),keys=[];
  const text=html.replace(/<[^>]+>/g,tag=>{for(const m of tag.matchAll(/(?:title|aria-label|placeholder|alt|data-tip)="([^"]*)"/g)) keys.push(m[1]);return '\n';});
  keys.push(...text.split('\n').map(line=>line.replace(/\s+/g,' ').trim()));
  for(const key of keys) if(cyrillic.test(key)&&!key.startsWith('Русский')) assert.ok(Object.hasOwn(i18n.EN,key),key);
});

test('translations keep placeholders and contain no Russian text',()=>{
  for(const [ru,en] of Object.entries(i18n.EN)) {
    assert.ok(en.trim()&&!cyrillic.test(en),ru);
    assert.deepEqual((en.match(/\{\d+\}/g)||[]).sort(),(ru.match(/\{\d+\}/g)||[]).sort(),ru);
  }
});

test('strings follow the chosen language',()=>{
  const {tr}=globalThis;
  assert.equal(tr`Кадр ${2} / ${5}`,'Кадр 2 / 5');assert.equal(i18n.count(3,'спрайт','спрайта','спрайтов'),'3 спрайта');
  i18n.lang='en';
  try {assert.equal(tr`Кадр ${2} / ${5}`,'Frame 2 / 5');assert.equal(tr('Сохранить'),'Save');assert.equal(i18n.count(1,'object','objects','objects'),'1 object');assert.equal(i18n.count(3,'object','objects','objects'),'3 objects');}
  finally {i18n.lang='ru';}
});
