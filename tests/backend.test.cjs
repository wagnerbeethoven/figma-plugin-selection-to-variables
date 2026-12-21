const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const esbuild = require('esbuild');
const bundle = esbuild.buildSync({ entryPoints: ['src/code.ts'], bundle: true, write: false, format: 'iife', target: 'es2018' }).outputFiles[0].text;

function backend() {
  const messages = [], created = [], events = [];
  const frame = { id: 'frame', type: 'FRAME', name: 'Frame', children: [
    { id: 'red', type: 'RECTANGLE', name: 'Red', fills: [{ type: 'SOLID', color: { r: 1, g: 0, b: 0 } }] },
    { id: 'blue', type: 'RECTANGLE', name: 'Blue', fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 1 } }] }
  ] };
  const figma = {
    currentPage: { selection: [frame] }, mixed: Symbol('mixed'),
    showUI() {}, on() {}, notify() {},
    ui: { postMessage(message) { messages.push(message); } },
    clientStorage: { async getAsync() { return {}; } },
    variables: { async getLocalVariableCollectionsAsync() { return []; }, async getLocalVariablesAsync() { return []; } },
    async getLocalPaintStylesAsync() { events.push('start'); await new Promise(resolve => setTimeout(resolve, 5)); events.push('end'); return []; },
    createPaintStyle() { const style = {}; created.push(style); return style; }
  };
  vm.runInNewContext(bundle, { figma, __html__: '', setTimeout, clearTimeout, console });
  let requestId = 0;
  function send(message) {
    const id = ++requestId;
    figma.ui.onmessage({ ...message, requestId: id });
    return new Promise((resolve, reject) => {
      const deadline = Date.now() + 2000;
      function poll() {
        if (messages.some(m => m.type === 'operation-complete' && m.requestId === id)) return resolve();
        if (Date.now() > deadline) return reject(new Error('Operation timed out'));
        setTimeout(poll, 2);
      }
      poll();
    });
  }
  return { frame, figma, messages, created, events, send };
}

test('scan emits a single consolidated result', async () => {
  const b = backend();
  await b.send({ type: 'scan-selection' });
  assert.equal(b.messages.filter(m => m.type === 'scan-result').length, 1);
  assert.equal(b.messages.filter(m => /^(color|text|effect)-styles-result$/.test(m.type)).length, 0);
});

test('page scope scans every top-level layer and stays until a selection scan', async () => {
  const b = backend();
  const other = { id: 'other', type: 'FRAME', name: 'Other', children: [{ id: 'green', type: 'RECTANGLE', name: 'Green', fills: [{ type: 'SOLID', color: { r: 0, g: 1, b: 0 } }] }] };
  b.figma.currentPage.children = [b.frame, other];
  await b.send({ type: 'scan-selection', scope: 'page' });
  const page = b.messages.filter(m => m.type === 'scan-result').pop();
  assert.equal(page.selectionCount, 2);
  assert.ok(page.items.some(i => i.type === 'COLOR' && i.value.g === 1));
  await b.send({ type: 'scan-selection' });
  assert.equal(b.messages.filter(m => m.type === 'scan-result').pop().selectionCount, 2, 'scope kept when omitted');
  await b.send({ type: 'scan-selection', scope: 'selection' });
  const sel = b.messages.filter(m => m.type === 'scan-result').pop();
  assert.equal(sel.selectionCount, 1);
  assert.ok(!sel.items.some(i => i.type === 'COLOR' && i.value.g === 1));
});

test('a very large page asks for confirmation and keeps the previous scope until confirmed', async () => {
  const b = backend();
  const many = Array.from({ length: 3100 }, (_, i) => ({ id: 'n' + i, type: 'RECTANGLE', name: 'R' + i, fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 1 } }] }));
  b.figma.currentPage.children = [{ id: 'big', type: 'FRAME', name: 'Big', children: many }];
  await b.send({ type: 'scan-selection' });
  const before = b.messages.filter(m => m.type === 'scan-result').length;
  await b.send({ type: 'scan-selection', scope: 'page' });
  const warning = b.messages.find(m => m.type === 'scan-large');
  assert.ok(warning && warning.layers > 3000);
  assert.equal(b.messages.filter(m => m.type === 'scan-result').length, before, 'nothing scanned yet');
  await b.send({ type: 'scan-selection' });
  assert.equal(b.messages.filter(m => m.type === 'scan-result').pop().selectionCount, 1, 'scope reverted to the scanned one');
  await b.send({ type: 'scan-selection', scope: 'page', confirmed: true });
  assert.equal(b.messages.filter(m => m.type === 'scan-result').pop().selectionCount, 1);
  assert.equal(b.messages.filter(m => m.type === 'scan-result').length, before + 2);
});

test('a stalled read-only preview does not block a selection scan',async()=>{
  const b=backend();
  b.figma.variables.getLocalVariableCollectionsAsync=()=>new Promise(()=>{});
  b.figma.ui.onmessage({type:'preview-variables',requestId:100,collectionName:'Target',modeName:'Base',items:[]});
  await b.send({type:'scan-selection'});
  assert.equal(b.messages.filter(m=>m.type==='scan-result').length,1);
});

for (const stalled of ['storage', 'collections']) {
  test(`opening with selected frames can scan while startup ${stalled} is pending`, async () => {
    const b = backend();
    if (stalled === 'storage') b.figma.clientStorage.getAsync = () => new Promise(() => {});
    else b.figma.variables.getLocalVariableCollectionsAsync = () => new Promise(() => {});
    b.figma.ui.onmessage({ type: 'load-prefs' });
    await b.send({ type: 'scan-selection', namingMode: 'semantic', locale: 'pt-BR' });
    assert.equal(b.messages.filter(m => m.type === 'scan-result').length, 1);
    assert.ok(b.messages.find(m => m.type === 'scan-result').items.length > 0);
  });
}

test('backend creates only checked styles and creates none for empty review', async () => {
  const b = backend();
  await b.send({ type: 'scan-selection' });
  const selected = b.messages.find(m => m.type === 'scan-result').colorStyles[0];
  await b.send({ type: 'create-color-styles', applyToSelection: false, styles: [{ key: selected.key, name: 'Reviewed' }] });
  assert.equal(b.created.length, 1);
  assert.equal(b.created[0].name, 'Reviewed');
  await b.send({ type: 'create-color-styles', applyToSelection: false, styles: [] });
  assert.equal(b.created.length, 1);
});

test('backend serializes asynchronous creation requests', async () => {
  const b = backend();
  await Promise.all([b.send({ type: 'create-color-styles', applyToSelection: false }), b.send({ type: 'create-color-styles', applyToSelection: false })]);
  assert.deepEqual(b.events, ['start', 'end', 'start', 'end']);
});

test('watch regenerates final HTML for script and template changes', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { spawn } = require('node:child_process');
  const fixture = fs.mkdtempSync(path.resolve('.tmp-tests/watch-'));
  fs.mkdirSync(path.join(fixture, 'src'));
  const script = fs.readFileSync('build.js', 'utf8').replace('require("esbuild")', `require(${JSON.stringify(require.resolve('esbuild'))})`);
  fs.writeFileSync(path.join(fixture, 'build.js'), script);
  fs.writeFileSync(path.join(fixture, 'package.json'), '{"version":"test"}');
  fs.writeFileSync(path.join(fixture, 'src/code.ts'), 'console.log("backend");');
  fs.writeFileSync(path.join(fixture, 'src/ui.ts'), 'console.log("first-script");');
  fs.writeFileSync(path.join(fixture, 'src/ui.html'), '<!-- UI_STYLE --><!-- UI_SCRIPT -->');
  fs.writeFileSync(path.join(fixture, 'src/ui.css'), 'body{color:first-style}');
  const child = spawn(process.execPath, ['build.js', '--watch'], { cwd: fixture, windowsHide: true, stdio: 'ignore' });
  const output = path.join(fixture, 'dist/ui.html');
  async function waitFor(text) {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if (fs.existsSync(output) && fs.readFileSync(output, 'utf8').includes(text)) return;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    throw new Error(`Watch did not produce ${text}`);
  }
  try {
    await waitFor('first-script');
    fs.writeFileSync(path.join(fixture, 'src/ui.ts'), 'console.log("updated-script");');
    await waitFor('updated-script');
    fs.writeFileSync(path.join(fixture, 'src/ui.css'), 'body{color:updated-style}');
    await waitFor('updated-style');
    fs.writeFileSync(path.join(fixture, 'src/ui.html'), '<div>updated-template</div><!-- UI_STYLE --><!-- UI_SCRIPT -->');
    await waitFor('updated-template');
    assert.match(fs.readFileSync(output, 'utf8'), /updated-script/);
    assert.match(fs.readFileSync(output, 'utf8'), /updated-style/);
  } finally {
    const stopped = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await stopped;
    // Only the fixture created by this test is removed.
    fs.rmSync(fixture, { recursive: true, force: true });
  }
});

test('variables reuse only the chosen collection and mode', async () => {
  const b = backend();
  const target = { id: 'target', name: 'Target', modes: [{ modeId: 'base', name: 'Base' }, { modeId: 'dark', name: 'Dark' }] };
  const other = { id: 'other', name: 'Other', modes: [{ modeId: 'other-base', name: 'Base' }] };
  const writes = [], created = [];
  const variables = [
    { id: 'wrong-name', name: 'size/gap', resolvedType: 'FLOAT', variableCollectionId: 'other', valuesByMode: { 'other-base': 99 } },
    { id: 'wrong-mode', name: 'custom', resolvedType: 'FLOAT', variableCollectionId: 'target', valuesByMode: { base: 16, dark: 24 } },
    { id: 'right-mode', name: 'custom-dark', resolvedType: 'FLOAT', variableCollectionId: 'target', valuesByMode: { base: 24, dark: 16 } }
  ];
  b.figma.variables.getLocalVariableCollectionsAsync = async () => [target, other];
  b.figma.variables.getLocalVariablesAsync = async () => variables;
  b.figma.variables.createVariable = (name, collection, type) => {
    const v = { id: 'new', name, resolvedType: type, variableCollectionId: collection.id, valuesByMode: {}, setValueForMode(mode, value) { writes.push([mode, value]); } };
    created.push(v); return v;
  };
  await b.send({ type: 'create-variables', collectionName: 'Target', modeName: 'Dark', bindToSelection: false, items: [{ id: 'gap', name: 'size/gap', type: 'FLOAT', group: 'sizes', include: true, value: 16 }] });
  assert.equal(created.length, 1, 'same values do not merge different token identities');
  assert.deepEqual(writes, [['dark', 16]]);
  await b.send({ type: 'create-variables', collectionName: 'Target', modeName: 'Dark', bindToSelection: false, items: [{ id: 'gap', name: 'size/gap', type: 'FLOAT', group: 'sizes', include: true, value: 32 }] });
  assert.equal(created.length, 2, 'same name in another collection does not prevent creation');
  assert.equal(created[0].variableCollectionId, 'target');
  assert.deepEqual(writes, [['dark', 16], ['dark', 32]]);
});

function variableStore(b) {
  const collections = [{ id: 'target', name: 'Target', modes: [{ modeId: 'base', name: 'Base' }] }];
  const variables = [];
  b.figma.variables.getLocalVariableCollectionsAsync = async () => collections;
  b.figma.variables.getLocalVariablesAsync = async () => variables;
  b.figma.variables.createVariableCollection = name => {
    const c = { id: name, name, modes: [{ modeId: name + '-value', name: 'Value' }], renameMode(id, name) { this.modes.find(m => m.modeId === id).name = name; } };
    collections.push(c); return c;
  };
  b.figma.variables.createVariable = (name, collection, resolvedType) => {
    const v = { id: 'v' + variables.length, name, variableCollectionId: collection.id, resolvedType, valuesByMode: {}, setValueForMode(mode, value) { this.valuesByMode[mode] = value; } };
    variables.push(v); return v;
  };
  return variables;
}

test('numeric scan separates purposes and binds properties through source metadata', async () => {
  const b = backend(), bindings = [];
  Object.assign(b.frame, { name: 'Button', width:16, height:16, cornerRadius:16, topLeftRadius:16, topRightRadius:16, bottomLeftRadius:16, bottomRightRadius:16, layoutMode:'HORIZONTAL', itemSpacing:16, paddingTop:16, paddingRight:16, paddingBottom:16, paddingLeft:16, setBoundVariable(field, variable) { bindings.push([field, variable.name]); } });
  b.frame.children = [{ id:'text', type:'TEXT', name:'Label', characters:'Save', fontName:{family:'Inter',style:'Regular'}, fontSize:16, lineHeight:{unit:'PIXELS',value:16}, letterSpacing:{unit:'PIXELS',value:0}, paragraphSpacing:0, textCase:'ORIGINAL', textDecoration:'NONE', setRangeBoundVariable(start,end,field,variable) { bindings.push([field,variable.name]); }, setBoundVariable() {} }];
  variableStore(b);
  await b.send({type:'scan-selection', namingMode:'primitive'});
  const items = b.messages.find(m => m.type === 'scan-result').items;
  assert.equal(items.filter(i => i.type === 'FLOAT').length,5);
  await b.send({type:'create-variables', namingMode:'primitive', collectionName:'Target',modeName:'Base',bindToSelection:true,items:items.map(i=>({...i,include:true}))});
  assert.ok(bindings.some(([field,name])=>field==='fontSize' && name==='primitive/typography/font-size/16'));
  assert.ok(bindings.some(([field,name])=>field==='paddingTop' && name==='primitive/spacing/16'));
  assert.ok(bindings.some(([field,name])=>field==='topLeftRadius' && name==='primitive/radius/16'));
  assert.equal(b.messages.filter(m=>m.type==='action-feedback' && m.level==='error').length,0);
});

test('created variables get scopes and code syntax; primitives are hidden from publishing', async () => {
  const b = backend();
  b.frame.children[0].name='Primary Button';
  b.frame.children[1].name='Card';
  const variables=variableStore(b);
  for (const v of variables) v.setVariableCodeSyntax=function(platform,value){ (this.codeSyntax??={})[platform]=value; };
  const origCreate=b.figma.variables.createVariable;
  b.figma.variables.createVariable=(...args)=>{ const v=origCreate(...args); v.setVariableCodeSyntax=function(platform,value){ (this.codeSyntax??={})[platform]=value; }; return v; };
  await b.send({type:'scan-selection',namingMode:'semantic'});
  const items=b.messages.find(m=>m.type==='scan-result').items;
  await b.send({type:'create-variables',namingMode:'semantic',collectionName:'Target',modeName:'Base',bindToSelection:false,items:items.map(i=>({...i,include:true}))});
  const primitives=variables.filter(v=>v.variableCollectionId==='Primitives');
  const aliases=variables.filter(v=>v.variableCollectionId==='target');
  assert.ok(primitives.length>0 && aliases.length>0);
  assert.ok(primitives.every(v=>v.hiddenFromPublishing===true));
  assert.ok(aliases.every(v=>Array.isArray(v.scopes) && v.scopes.length>0 && !v.scopes.includes('ALL_SCOPES')));
  assert.ok(aliases.every(v=>/^var\(--[a-z0-9-]+\)$/.test(v.codeSyntax?.WEB??'')));
  assert.ok(aliases.every(v=>/^Seen in: .+\. \d+ use\(s\)\.$/.test(v.description??'')), 'new variables say where they were seen');
  assert.ok(primitives.every(v=>/Shared value/.test(v.description??'')), 'primitives say they are shared values');
});

test('semantic colors preserve different roles and share an exact primitive', async () => {
  const b = backend();
  b.frame.children[0].name='Primary Button';
  b.frame.children[1].name='Card';
  b.frame.children[1].fills=b.frame.children[0].fills;
  const variables=variableStore(b);
  await b.send({type:'scan-selection',namingMode:'semantic'});
  const items=b.messages.find(m=>m.type==='scan-result').items;
  assert.equal(items.length,2);
  await b.send({type:'create-variables',namingMode:'semantic',collectionName:'Target',modeName:'Base',bindToSelection:false,items:items.map(i=>({...i,include:true}))});
  assert.equal(variables.filter(v=>v.variableCollectionId==='Primitives').length,1);
  const aliases=variables.filter(v=>v.variableCollectionId==='target');
  assert.equal(aliases.length,2);
  assert.equal(aliases[0].valuesByMode.base.id, aliases[1].valuesByMode.base.id);
  assert.equal(aliases[0].valuesByMode.base.type,'VARIABLE_ALIAS');
});

test('UI locale and selection order do not change suggested variable names', async () => {
  const b=backend();
  await b.send({type:'scan-selection',locale:'en',namingMode:'primitive'});
  const first=b.messages.filter(m=>m.type==='scan-result').at(-1).items.map(i=>i.name).sort();
  b.frame.children.reverse();
  await b.send({type:'scan-selection',locale:'pt-BR',namingMode:'primitive'});
  const second=b.messages.filter(m=>m.type==='scan-result').at(-1).items.map(i=>i.name).sort();
  assert.deepEqual(first,second);
});

test('border colors are collected and bound without replacing fills', async () => {
  const b=backend();const variables=variableStore(b);
  b.frame.children=[{id:'border',type:'RECTANGLE',name:'Card',strokes:[{type:'SOLID',color:{r:0,g:0,b:1}}],fills:[{type:'SOLID',color:{r:1,g:0,b:0}}]}];
  b.figma.variables.setBoundVariableForPaint=(paint,field,variable)=>({...paint,boundVariables:{[field]:{id:variable.id}}});
  await b.send({type:'scan-selection',namingMode:'semantic'});
  const items=b.messages.find(m=>m.type==='scan-result').items;
  assert.ok(items.some(item=>item.category.startsWith('border/')));
  await b.send({type:'create-variables',namingMode:'semantic',collectionName:'Target',modeName:'Base',bindToSelection:true,items:items.map(item=>({...item,include:true}))});
  assert.ok(b.frame.children[0].strokes[0].boundVariables.color.id);
  assert.equal(b.frame.children[0].fills[0].color.r,1);
});

test('preview is read-only and a late conflict leaves no earlier creations', async () => {
  const b=backend(),vars=variableStore(b);
  const items=[{id:'a',name:'new/first',type:'FLOAT',value:16,include:true},{id:'b',name:'new/second',type:'FLOAT',value:NaN,include:true}];
  await b.send({type:'preview-variables',collectionName:'Target',modeName:'Base',bindToSelection:false,items});
  assert.equal(vars.length,0);
  assert.match(b.messages.find(m=>m.type==='creation-preview').error,/Invalid/);
  await b.send({type:'create-variables',collectionName:'Target',modeName:'Base',bindToSelection:false,items});
  assert.equal(vars.length,0);
});

test('preview returns structured localized validation without changing variables',async()=>{
  const b=backend(),vars=variableStore(b);
  await b.send({type:'scan-selection',locale:'pt-BR'});
  await b.send({type:'preview-variables',collectionName:'Target',modeName:'Base',items:[{id:'a',name:'spacing/16',type:'FLOAT',value:16,include:true},{id:'b',name:'spacing/16',type:'FLOAT',value:24,include:true}]});
  const response=b.messages.find(m=>m.type==='creation-preview');
  assert.equal(response.errorDetail.code,'duplicate_name');assert.equal(response.errorDetail.params.name,'spacing/16');
  assert.match(response.error,/Nome de variável duplicado/);assert.equal(vars.length,0);
});

test('application failures contain layer, field and reason', async () => {
  const b=backend();variableStore(b);
  b.frame.children=[];b.frame.name='Button';b.frame.layoutMode='HORIZONTAL';b.frame.itemSpacing=16;
  b.frame.setBoundVariable=()=>{throw new Error('Binding unavailable');};
  await b.send({type:'scan-selection'});
  const items=b.messages.find(m=>m.type==='scan-result').items;
  await b.send({type:'create-variables',collectionName:'Target',modeName:'Base',bindToSelection:true,items:items.map(i=>({...i,include:true}))});
  const result=b.messages.filter(m=>m.type==='operation-complete').at(-1);
  assert.equal(result.failures.length,1);
  assert.equal(result.failures[0].field,'itemSpacing');
  assert.equal(result.failures[0].target,'Button');
  assert.match(result.failures[0].reason,/Binding unavailable/);
});

test('paint styles prefer the semantic alias for their role', async () => {
  const b=backend(),vars=variableStore(b);
  b.frame.children=[b.frame.children[0]];b.frame.children[0].name='Primary Button';
  const paints=[];
  b.figma.clientStorage.getAsync=async()=>({collectionName:'Target',modeName:'Base'});
  b.figma.variables.setBoundVariableForPaint=(paint,field,variable)=>{paints.push(variable.name);return paint;};
  await b.send({type:'scan-selection',namingMode:'semantic'});
  const items=b.messages.find(m=>m.type==='scan-result').items;
  await b.send({type:'create-variables',namingMode:'semantic',collectionName:'Target',modeName:'Base',bindToSelection:false,items:items.map(item=>({...item,include:true}))});
  await b.send({type:'create-color-styles',applyToSelection:false});
  assert.ok(paints.some(name=>name.startsWith('semantic/color/action/button/primary/')));
  assert.equal(b.messages.filter(m=>m.type==='action-feedback'&&m.level==='error').length,0);
});

function guideCanvas(b) {
  const nodes=[],frames=[];
  function node(type) {
    const n={type,height:100,width:100,children:[],resize(w,h){this.width=w;this.height=h;},appendChild(child){this.children.push(child);}};
    nodes.push(n);return n;
  }
  b.figma.createFrame=()=>node('FRAME');b.figma.createRectangle=()=>node('RECTANGLE');b.figma.createText=()=>node('TEXT');
  b.figma.currentPage.appendChild=n=>frames.push(n);
  b.figma.viewport={center:{x:0,y:0},scrollAndZoomIntoView(){}};
  b.figma.loadFontAsync=async fn=>{if(fn.family==='Unavailable')throw Error('Font unavailable');};
  return {nodes,frames};
}

for(const [locale,title] of [['en','Colors'],['pt-BR','Cores'],['es','Colores']]) {
  test(`guide translates headings, wraps names and reports completion in ${locale}`, async()=>{
    const b=backend(),canvas=guideCanvas(b);
    const long='semantic/color/action/button/primary/default/very-long-token';
    await b.send({type:'generate-design-system',locale,colorItems:[{name:long,value:{r:1,g:0,b:0,a:1},primitiveName:'primitive/color/red/500'}],colorStyles:[],textStyles:[],sizeItems:[],effectStyles:[]});
    assert.equal(canvas.frames[0].name,title);
    const labels=canvas.nodes.filter(n=>n.type==='TEXT');
    assert.ok(labels.every(n=>n.fontSize>=12));
    assert.ok(labels.some(n=>n.characters===long&&n.textAutoResize==='HEIGHT'&&n.width<=320));
    const progress=b.messages.filter(m=>m.type==='guide-progress');assert.equal(progress.length,2);
    const summary=b.messages.find(m=>m.type==='guide-summary');assert.equal(summary.count,1);assert.equal(summary.failed,false);
  });
}

test('guide reports unavailable fonts and creates fallback samples', async()=>{
  const b=backend(),canvas=guideCanvas(b);
  await b.send({type:'generate-design-system',locale:'pt-BR',colorItems:[],colorStyles:[],sizeItems:[],effectStyles:[],textStyles:[{name:'type/body',signature:{fontName:{family:'Unavailable',style:'Regular'},fontSize:16,lineHeight:{unit:'AUTO'}}}]});
  const summary=b.messages.find(m=>m.type==='guide-summary');
  assert.equal(summary.count,1);assert.deepEqual(Array.from(summary.missingFonts),['Unavailable / Regular']);
  assert.ok(canvas.nodes.filter(n=>n.type==='TEXT').every(n=>n.fontName.family==='Inter'));
});

test('guide reports a failed essential font load with zero completed frames', async()=>{
  const b=backend();guideCanvas(b);b.figma.loadFontAsync=async()=>{throw Error('Inter unavailable');};
  await b.send({type:'generate-design-system',colorItems:[],colorStyles:[],sizeItems:[],effectStyles:[],textStyles:[]});
  const summary=b.messages.find(m=>m.type==='guide-summary');assert.equal(summary.failed,true);assert.equal(summary.count,0);
  assert.ok(b.messages.some(m=>m.type==='operation-complete'));
});

test('near-identical colors share one primitive when tolerance is set and layers stay bound', async () => {
  const b = backend();
  const paint = (r, g, bl) => [{ type: 'SOLID', color: { r: r / 255, g: g / 255, b: bl / 255 } }];
  b.frame.children = [
    { id: 'n1', type: 'RECTANGLE', name: 'A', fills: paint(26, 26, 26) },
    { id: 'n2', type: 'RECTANGLE', name: 'B', fills: paint(28, 28, 28) },
    { id: 'n3', type: 'RECTANGLE', name: 'C', fills: paint(28, 28, 28) },
    { id: 'n4', type: 'RECTANGLE', name: 'D', fills: paint(255, 0, 0) }
  ];
  const variables = variableStore(b);
  const bound = [];
  b.figma.variables.setBoundVariableForPaint = (paintValue, field, variable) => { bound.push(variable.name); return { ...paintValue, boundVariables: { color: { id: variable.id } } }; };
  await b.send({ type: 'scan-selection' });
  const items = b.messages.find(m => m.type === 'scan-result').items;
  assert.equal(items.length, 3, 'scan keeps exact values separate');
  await b.send({ type: 'create-variables', collectionName: 'Target', modeName: 'Base', bindToSelection: true, colorTolerance: 2, items: items.map(i => ({ ...i, include: true })) });
  const roots = variables.filter(v => v.variableCollectionId === 'Primitives');
  assert.equal(roots.length, 1, 'only the merged-away gray needs a shared primitive');
  assert.ok(Math.abs(Object.values(roots[0].valuesByMode)[0].r - 28 / 255) < 0.001, 'primitive holds the most used value (28), not the rarer 26');
  const target = variables.filter(v => v.variableCollectionId === 'target');
  assert.equal(target.length, 3);
  const merged = target.filter(v => v.valuesByMode.base && v.valuesByMode.base.type === 'VARIABLE_ALIAS');
  assert.equal(merged.length, 1, 'the near-duplicate gray aliases the representative');
  assert.equal(merged[0].valuesByMode.base.id, roots[0].id);
  assert.equal(bound.length, 4, 'every layer is bound');
});

test('undo restores layers changed by apply and keeps created variables', async () => {
  const b = backend();
  const original = [{ type: 'SOLID', color: { r: 26 / 255, g: 26 / 255, b: 26 / 255 } }];
  const rect = b.frame.children[0];
  rect.fills = JSON.parse(JSON.stringify(original)); rect.setBoundVariable = () => {}; rect.fillStyleId = '';
  b.frame.children = [rect];
  const variables = variableStore(b);
  b.figma.variables.setBoundVariableForPaint = (paint, field, variable) => ({ ...paint, color: { r: 0, g: 0, b: 0 }, boundVariables: { color: { id: variable.id } } });
  b.figma.getNodeByIdAsync = async id => (id === 'red' ? rect : null);
  await b.send({ type: 'scan-selection' });
  const items = b.messages.find(m => m.type === 'scan-result').items;
  b.figma.ui.onmessage({ type: 'begin-application' });
  await b.send({ type: 'create-variables', collectionName: 'Target', modeName: 'Base', bindToSelection: true, items: items.map(i => ({ ...i, include: true })) });
  assert.notEqual(JSON.stringify(rect.fills), JSON.stringify(original), 'apply changed the layer');
  const state = b.messages.filter(m => m.type === 'journal-state').pop();
  assert.equal(state.count, 1);
  const before = variables.length;
  await b.send({ type: 'undo-application' });
  assert.equal(JSON.stringify(rect.fills), JSON.stringify(original), 'fills restored');
  assert.equal(b.messages.find(m => m.type === 'undo-result').restored, 1);
  assert.equal(variables.length, before, 'variables are kept');
  assert.equal(b.messages.filter(m => m.type === 'journal-state').pop().count, 0);
});

test('matchExisting binds layers to an existing variable instead of creating one', async () => {
  const b = backend();
  const rect = b.frame.children[0];
  rect.fills = [{ type: 'SOLID', color: { r: 0.1, g: 0.2, b: 0.9 } }];
  b.frame.children = [rect];
  const variables = variableStore(b);
  const designerCollection = { id: 'ds', name: 'Design System', modes: [{ modeId: 'ds-m', name: 'Light' }] };
  const existing = { id: 'brand', name: 'brand/primary', variableCollectionId: 'ds', resolvedType: 'COLOR', valuesByMode: { 'ds-m': { r: 0.1, g: 0.2, b: 0.9, a: 1 } } };
  const baseCollections = await b.figma.variables.getLocalVariableCollectionsAsync();
  baseCollections.push(designerCollection); variables.push(existing);
  const bound = [];
  b.figma.variables.setBoundVariableForPaint = (paint, field, variable) => { bound.push(variable.name); return paint; };
  b.figma.getNodeByIdAsync = async () => rect;
  await b.send({ type: 'scan-selection' });
  const items = b.messages.find(m => m.type === 'scan-result').items;
  await b.send({ type: 'create-variables', collectionName: 'Target', modeName: 'Base', bindToSelection: true, matchExisting: true, items: items.map(i => ({ ...i, include: true })) });
  assert.equal(variables.length, 1, 'no new variable is created');
  assert.deepEqual(bound, ['brand/primary']);
  assert.equal(b.messages.find(m => m.type === 'creation-summary').linked, 1);
});

test('second mode takes values from matching frames for variables bound on the base layers', async () => {
  const b = backend();
  const collection = { id: 'c1', name: 'Tokens', modes: [{ modeId: 'm-light', name: 'Light' }], addMode(name) { const m = { modeId: 'm-' + name, name }; this.modes.push(m); return m.modeId; }, renameMode() {} };
  const writes = [];
  const variable = { id: 'v1', name: 'color/bg', variableCollectionId: 'c1', resolvedType: 'COLOR', valuesByMode: {}, setValueForMode(mode, value) { writes.push([mode, value]); } };
  const gap = { id: 'v2', name: 'space/gap', variableCollectionId: 'c1', resolvedType: 'FLOAT', valuesByMode: {}, setValueForMode(mode, value) { writes.push([mode, value]); } };
  b.figma.variables.getLocalVariableCollectionsAsync = async () => [collection];
  b.figma.variables.getVariableByIdAsync = async id => ({ v1: variable, v2: gap })[id];
  const light = { id: 'lf', type: 'FRAME', name: 'Card', children: [{ id: 'lr', type: 'RECTANGLE', name: 'Bg', fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 }, boundVariables: { color: { id: 'v1' } } }], boundVariables: { itemSpacing: { id: 'v2' } }, itemSpacing: 8 }] };
  const dark = { id: 'df', type: 'FRAME', name: 'Card', children: [{ id: 'dr', type: 'RECTANGLE', name: 'Bg', fills: [{ type: 'SOLID', color: { r: 0.1, g: 0.1, b: 0.1 } }], itemSpacing: 12 }] };
  b.figma.getNodeByIdAsync = async id => (id === 'lf' ? light : null);
  b.figma.currentPage.selection = [light];
  await b.send({ type: 'set-mode-base' });
  assert.equal(b.messages.find(m => m.type === 'mode-base-set').count, 1);
  b.figma.currentPage.selection = [dark];
  await b.send({ type: 'apply-mode-values', modeName: 'Dark' });
  const result = b.messages.find(m => m.type === 'mode-values-result');
  assert.equal(result.updated, 2);
  assert.equal(result.variables, 2);
  assert.ok(collection.modes.some(m => m.name === 'Dark'), 'Dark mode was added to the variable collection');
  assert.equal(writes[0][0], 'm-Dark');
  assert.equal(writes[0][1].r, 0.1);
  assert.equal(writes[1][1], 12);
});

test('second mode aliases a primitive when the base value is an alias, creating it when missing', async () => {
  const b = backend();
  const tokens = { id: 'c1', name: 'Tokens', modes: [{ modeId: 'm-light', name: 'Light' }], addMode(name) { const m = { modeId: 'm-' + name, name }; this.modes.push(m); return m.modeId; }, renameMode() {} };
  const prims = { id: 'cp', name: 'Primitives', modes: [{ modeId: 'm-value', name: 'Value' }], addMode() {}, renameMode() {} };
  const mk = (id, name, collection, type, valuesByMode) => ({ id, name, variableCollectionId: collection, resolvedType: type, valuesByMode, setValueForMode(mode, value) { this.valuesByMode[mode] = value; } });
  const white = mk('p-white', 'primitive/color/white-ffffff', 'cp', 'COLOR', { 'm-value': { r: 1, g: 1, b: 1, a: 1 } });
  const sixteen = mk('p-16', 'primitive/spacing/16', 'cp', 'FLOAT', { 'm-value': 16 });
  const bg = mk('v1', 'semantic/color/background/default', 'c1', 'COLOR', { 'm-light': { type: 'VARIABLE_ALIAS', id: 'p-white' } });
  const gap = mk('v2', 'semantic/spacing/card/gap', 'c1', 'FLOAT', { 'm-light': { type: 'VARIABLE_ALIAS', id: 'p-16' } });
  const all = [white, sixteen, bg, gap];
  b.figma.variables.getLocalVariableCollectionsAsync = async () => [tokens, prims];
  b.figma.variables.getLocalVariablesAsync = async () => all;
  b.figma.variables.getVariableByIdAsync = async id => all.find(v => v.id === id) ?? null;
  const created = [];
  b.figma.variables.createVariable = (name, collection, type) => { const v = mk('new' + created.length, name, collection.id, type, {}); created.push(v); all.push(v); return v; };
  const light = { id: 'lf', type: 'FRAME', name: 'Card', children: [{ id: 'lr', type: 'RECTANGLE', name: 'Bg', fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 }, boundVariables: { color: { id: 'v1' } } }], boundVariables: { itemSpacing: { id: 'v2' } }, itemSpacing: 16 }] };
  const dark = { id: 'df', type: 'FRAME', name: 'Card', children: [{ id: 'dr', type: 'RECTANGLE', name: 'Bg', fills: [{ type: 'SOLID', color: { r: 0.1, g: 0.1, b: 0.1 } }], itemSpacing: 16 }] };
  b.figma.getNodeByIdAsync = async id => (id === 'lf' ? light : null);
  b.figma.currentPage.selection = [light];
  await b.send({ type: 'set-mode-base' });
  b.figma.currentPage.selection = [dark];
  await b.send({ type: 'apply-mode-values', modeName: 'Dark' });
  assert.equal(created.length, 1, 'only the changed color needs a new primitive');
  assert.match(created[0].name, /^primitive\/color\/.+1a1a1a/);
  assert.equal(created[0].variableCollectionId, 'cp');
  assert.equal(created[0].hiddenFromPublishing, true);
  assert.deepEqual(JSON.parse(JSON.stringify(bg.valuesByMode['m-Dark'])), { type: 'VARIABLE_ALIAS', id: created[0].id });
  assert.deepEqual(JSON.parse(JSON.stringify(gap.valuesByMode['m-Dark'])), { type: 'VARIABLE_ALIAS', id: 'p-16' }, 'an unchanged value reuses the existing primitive');
});

test('second mode follows scale naming when the base primitive has no hex suffix', async () => {
  const b = backend();
  const tokens = { id: 'c1', name: 'Tokens', modes: [{ modeId: 'm-light', name: 'Light' }], addMode(name) { const m = { modeId: 'm-' + name, name }; this.modes.push(m); return m.modeId; }, renameMode() {} };
  const prims = { id: 'cp', name: 'Primitives', modes: [{ modeId: 'm-value', name: 'Value' }], addMode() {}, renameMode() {} };
  const mk = (id, name, collection, type, valuesByMode) => ({ id, name, variableCollectionId: collection, resolvedType: type, valuesByMode, setValueForMode(mode, value) { this.valuesByMode[mode] = value; } });
  const white = mk('p-white', 'primitive/color/white', 'cp', 'COLOR', { 'm-value': { r: 1, g: 1, b: 1, a: 1 } });
  const sixteen = mk('p-16', 'primitive/spacing/16', 'cp', 'FLOAT', { 'm-value': 16 });
  const bg = mk('v1', 'semantic/color/background/default', 'c1', 'COLOR', { 'm-light': { type: 'VARIABLE_ALIAS', id: 'p-white' } });
  const gap = mk('v2', 'semantic/spacing/card/gap', 'c1', 'FLOAT', { 'm-light': { type: 'VARIABLE_ALIAS', id: 'p-16' } });
  const all = [white, sixteen, bg, gap];
  b.figma.variables.getLocalVariableCollectionsAsync = async () => [tokens, prims];
  b.figma.variables.getLocalVariablesAsync = async () => all;
  b.figma.variables.getVariableByIdAsync = async id => all.find(v => v.id === id) ?? null;
  const created = [];
  b.figma.variables.createVariable = (name, collection, type) => { const v = mk('new' + created.length, name, collection.id, type, {}); created.push(v); all.push(v); return v; };
  const light = { id: 'lf', type: 'FRAME', name: 'Card', children: [{ id: 'lr', type: 'RECTANGLE', name: 'Bg', fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 }, boundVariables: { color: { id: 'v1' } } }], boundVariables: { itemSpacing: { id: 'v2' } }, itemSpacing: 16 }] };
  const dark = { id: 'df', type: 'FRAME', name: 'Card', children: [{ id: 'dr', type: 'RECTANGLE', name: 'Bg', fills: [{ type: 'SOLID', color: { r: 0.1, g: 0.1, b: 0.1 } }], itemSpacing: 16 }] };
  b.figma.getNodeByIdAsync = async id => (id === 'lf' ? light : null);
  b.figma.currentPage.selection = [light];
  await b.send({ type: 'set-mode-base' });
  b.figma.currentPage.selection = [dark];
  await b.send({ type: 'apply-mode-values', modeName: 'Dark' });
  assert.equal(created.length, 1, 'only the changed color needs a new primitive');
  assert.match(created[0].name, /^primitive\/color\/gray\/\d00$/);
  assert.equal(created[0].variableCollectionId, 'cp');
  assert.equal(created[0].hiddenFromPublishing, true);
  assert.deepEqual(JSON.parse(JSON.stringify(bg.valuesByMode['m-Dark'])), { type: 'VARIABLE_ALIAS', id: created[0].id });
  assert.deepEqual(JSON.parse(JSON.stringify(gap.valuesByMode['m-Dark'])), { type: 'VARIABLE_ALIAS', id: 'p-16' }, 'an unchanged value reuses the existing primitive');
});

test('second mode pairs by layer path even when the dark frame has extra layers', async () => {
  const b = backend();
  const collection = { id: 'c1', name: 'Tokens', modes: [{ modeId: 'm-light', name: 'Light' }], addMode(name) { const m = { modeId: 'm-' + name, name }; this.modes.push(m); return m.modeId; }, renameMode() {} };
  const writes = [];
  const variable = { id: 'v1', name: 'color/bg', variableCollectionId: 'c1', resolvedType: 'COLOR', setValueForMode(mode, value) { writes.push([mode, value]); } };
  b.figma.variables.getLocalVariableCollectionsAsync = async () => [collection];
  b.figma.variables.getVariableByIdAsync = async () => variable;
  const rect = (id, name, color, bound) => ({ id, type: 'RECTANGLE', name, fills: [{ type: 'SOLID', color, ...(bound ? { boundVariables: { color: { id: 'v1' } } } : {}) }] });
  const light = { id: 'lf', type: 'FRAME', name: 'Card', children: [rect('l1', 'Bg', { r: 1, g: 1, b: 1 }, true)] };
  const dark = { id: 'df', type: 'FRAME', name: 'Card', children: [rect('d0', 'Extra', { r: 0, g: 0, b: 0 }), rect('d1', 'Bg', { r: 0.2, g: 0.2, b: 0.2 })] };
  b.figma.getNodeByIdAsync = async id => (id === 'lf' ? light : null);
  b.figma.currentPage.selection = [light];
  await b.send({ type: 'set-mode-base' });
  b.figma.currentPage.selection = [dark];
  await b.send({ type: 'apply-mode-values', modeName: 'Dark' });
  assert.equal(writes.length, 1);
  assert.equal(writes[0][1].r, 0.2, 'the Bg layer is paired, not the extra layer');
});

test('scan measures text contrast against a covering sibling or the nearest ancestor fill and skips what it cannot judge', async () => {
  const b = backend();
  const solid = (r, g, bl, opacity) => ({ type: 'SOLID', color: { r, g, b: bl }, ...(opacity === undefined ? {} : { opacity }) });
  const box = (x, y, w, h) => ({ x, y, width: w, height: h });
  const frame = { id: 'f', type: 'FRAME', name: 'Card', visible: true, opacity: 1, fills: [solid(1, 1, 1)], absoluteBoundingBox: box(0, 0, 300, 200), children: [] };
  const dark = { id: 'bg', type: 'RECTANGLE', name: 'Bar', visible: true, opacity: 1, fills: [solid(0.1, 0.1, 0.1)], absoluteBoundingBox: box(0, 0, 300, 60), parent: frame };
  const text = (id, fill, y, size = 14, extra = {}) => ({ id, type: 'TEXT', name: id, characters: id, visible: true, opacity: 1, fontSize: size, fontName: { family: 'Inter', style: 'Regular' }, lineHeight: { unit: 'PIXELS', value: 20 }, letterSpacing: { unit: 'PIXELS', value: 0 }, paragraphSpacing: 0, textCase: 'ORIGINAL', textDecoration: 'NONE', fills: [fill], absoluteBoundingBox: box(10, y, 100, 20), parent: frame, ...extra });
  const onDark = text('light-on-dark', solid(1, 1, 1), 10);
  const grayOnWhite = text('gray-on-white', solid(0.6, 0.6, 0.6), 100);
  const grayBig = text('gray-big', solid(0.6, 0.6, 0.6), 130, 28);
  const gradient = text('gradient-text', { type: 'GRADIENT_LINEAR' }, 160);
  frame.children = [dark, onDark, grayOnWhite, grayBig, gradient];
  b.figma.currentPage.selection = [frame];
  await b.send({ type: 'scan-selection' });
  const { contrast } = b.messages.find(m => m.type === 'scan-result');
  assert.ok(contrast, 'the scan reports contrast');
  const byKey = new Map(contrast.pairs.map(p => [`${Math.round(p.fg.r * 255)}|${Math.round(p.bg.r * 255)}|${p.large}`, p]));
  assert.ok(byKey.get('255|26|false'), 'white text is judged against the covering dark rectangle, not the white frame');
  assert.ok(byKey.get('153|255|false'), 'gray text on the white frame');
  assert.ok(byKey.get('153|255|true'), 'a 28px text counts as large');
  assert.equal(contrast.skipped, 1, 'a gradient-filled text cannot be judged');
});
