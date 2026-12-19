const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),esbuild=require('esbuild');

// Small DOM double for exercising the real UI message/navigation handlers.
function fixture({ legacyStrings = false } = {}) {
  let document;
  class Element {
    constructor(tag='div'){this.tagName=tag;this.attrs={};this.dataset={};this.style={};this.children=[];this.listeners={};this.value='';this.checked=false;this.disabled=false;}
    setAttribute(k,v){this.attrs[k]=String(v);if(k==='id')this.id=v;if(k==='class')this.className=v;if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=String(v);}
    removeAttribute(k){delete this.attrs[k];}
    get classList(){return {toggle:(c,force)=>{const set=new Set((this.className??'').split(' '));const add=force??!set.has(c);add?set.add(c):set.delete(c);this.className=[...set].join(' ');return add;}};}
    append(...els){this.children.push(...els);} appendChild(el){this.append(el);return el;} insertBefore(el){this.children.unshift(el);} replaceChildren(...els){this.children=els;}
    addEventListener(k,fn){(this.listeners[k]??=[]).push(fn);} fire(k){for(const fn of this.listeners[k]??[])fn({target:this,preventDefault(){}});}
    focus(){document.activeElement=this;} remove(){} showModal(){} close(){}
    contains(el){return this===el||this.children.some(child=>child.contains(el));}
    get firstChild(){return this.children[0];}
    set innerHTML(html){this.children=parse(html);} get innerHTML(){return '';}
    set textContent(text){this.text=String(text);this.children=[];} get textContent(){return this.text??'';}
    querySelectorAll(selector){const result=[];const walk=n=>{for(const c of n.children){if(match(c,selector))result.push(c);walk(c);}};walk(this);return result;}
    querySelector(s){return this.querySelectorAll(s)[0]??null;}
  }
  function match(el,s){const cls=s.match(/\.([\w-]+)/);if(cls&&!(el.className??'').split(' ').includes(cls[1]))return false;const tag=s.match(/^([a-z]+)/);if(tag&&el.tagName!==tag[1])return false;for(const m of s.matchAll(/\[([\w-]+)(?:=["']?([^"'\]]+)["']?)?\]/g)){if(!(m[1] in el.attrs))return false;if(m[2]&&el.attrs[m[1]]!==m[2])return false;}return true;}
  function parse(html){const root=new Element(),stack=[root];for(const m of html.matchAll(/<\/?([\w-]+)([^>]*)>/g)){const tag=m[1];if(['style','script','svg','path'].includes(tag))continue;if(m[0].startsWith('</')){if(stack.length>1)stack.pop();continue;}const el=new Element(tag);for(const a of m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g))el.setAttribute(a[1],a[2]??'');el.checked='checked'in el.attrs;el.value=el.attrs.value??'';stack.at(-1).append(el);if(!['input','br','meta','link','hr'].includes(tag)&&!m[0].endsWith('/>'))stack.push(el);}return root.children;}
  const body=new Element('body');body.innerHTML=fs.readFileSync('src/ui.html','utf8').replace(/<style>[\s\S]*?<\/style>/,'');
  document={body,documentElement:new Element('html'),createElement:tag=>new Element(tag),createTextNode:text=>{const el=new Element('#text');el.textContent=text;return el;},getElementById:id=>{const walk=n=>n.id===id?n:n.children.map(walk).find(Boolean);return walk(body)??null;},querySelectorAll:s=>body.querySelectorAll(s),querySelector:s=>body.querySelector(s)};
  const sent=[],listeners={},timers=new Map();let timerId=0;
  const window={parent:{postMessage:({pluginMessage})=>sent.push(pluginMessage)},addEventListener:(k,fn)=>(listeners[k]??=[]).push(fn),setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId;},clearTimeout:id=>timers.delete(id)};
  const source=esbuild.buildSync({entryPoints:['src/ui.ts'],bundle:true,write:false,format:'iife',define:{PLUGIN_VERSION:'"test"',PLUGIN_BUILD_DATE:'"2026-10-10"'}}).outputFiles[0].text;
  const context = vm.createContext({document,window,navigator:{language:'pt-BR'},console,setTimeout,clearTimeout});
  if (legacyStrings) vm.runInContext('String.prototype.replaceAll = undefined', context);
  vm.runInContext(source, context);
  return {document,sent,timers,receive:message=>{for(const fn of listeners.message??[])fn({data:{pluginMessage:message}});}};
}

test('startup and controls work without String.replaceAll', () => {
  const ui = fixture({ legacyStrings: true });
  ui.receive({type:'prefs-loaded',prefs:{locale:'pt-BR'}});
  const get = id => ui.document.getElementById(id);
  get('aboutButton').fire('click');
  get('localeSelect').value = 'es';
  get('localeSelect').fire('change');
  get('scanButton').fire('click');
  assert.equal(ui.sent.at(-1).type, 'scan-selection');
  assert.equal(ui.sent.at(-1).locale, 'es');
});

test('scan, back, switch naming mode, scan result and completion unlock controls',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  function result(request,name){ui.receive({type:'scan-result',items:[{id:name,name,primitiveName:'primitive/spacing/16',bindings:[{nodeId:'button',field:'paddingTop'}],group:'sizes',category:'layout/padding',value:16,type:'FLOAT',sources:['Button'],description:'16px',occurrences:1}],textStyles:[],colorStyles:[],effectStyles:[],selectionCount:1,repeatedCount:0});ui.receive({type:'operation-complete',requestId:request.requestId,failures:[]});}
  get('namingMode').value='primitive';get('scanButton').fire('click');result(ui.sent.at(-1),'primitive/spacing/16');
  assert.equal(get('scanButton').disabled,false);
  get('backButton').fire('click');get('namingMode').value='semantic';get('namingMode').fire('change');
  const request=ui.sent.at(-1);assert.equal(request.type,'scan-selection');assert.equal(get('namingMode').disabled,true);
  result(request,'semantic/spacing/button/padding');
  assert.equal(get('namingMode').disabled,false);assert.equal(get('scanButton').disabled,false);assert.equal(get('nextButton').disabled,false);
});

test('scan result unlocks controls even when a backend sends no completion event',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  get('scanButton').fire('click');
  ui.receive({type:'scan-result',items:[],textStyles:[],colorStyles:[],effectStyles:[],selectionCount:1,repeatedCount:0});
  assert.equal(get('scanButton').disabled,false);assert.equal(get('namingMode').disabled,false);
  assert.equal([...ui.timers.values()].filter(t=>t.ms===15000).length,0);
});

test('unanswered scan recovers controls after the read-only timeout',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  get('scanButton').fire('click');
  assert.equal(get('scanButton').disabled,true);
  const recovery=[...ui.timers.values()].find(t=>t.ms===15000);recovery.fn();
  assert.equal(get('scanButton').disabled,false);assert.equal(get('namingMode').disabled,false);
  assert.match(get('toast').textContent,/controles foram liberados/);
});

test('large semantic result does not build thousands of hidden input cards',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  get('namingMode').value='semantic';get('scanButton').fire('click');
  const items=Array.from({length:5000},(_,i)=>({id:String(i),name:`semantic/spacing/button/padding-${i}`,primitiveName:`primitive/spacing/${i}`,bindings:[{nodeId:String(i),field:'paddingTop'}],group:'sizes',category:'layout/padding',value:i,type:'FLOAT',sources:['Button'],description:'px',occurrences:1}));
  ui.receive({type:'scan-result',items,textStyles:[],colorStyles:[],effectStyles:[],selectionCount:1,repeatedCount:0});
  assert.equal(get('scanButton').disabled,false);
  assert.equal(get('sizesItems').querySelectorAll('.item-name-input').length,0);
  assert.ok(get('sizesItems').querySelectorAll('.group-header').length>0);
});

test('design guide uses final spacing and allows excluding its section', () => {
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  get('namingMode').value='semantic';
  get('gridEnabled').checked=true;get('gridSnapModeSelect').value='grid';get('gridBaseUnitSelect').value='8';
  ui.receive({type:'scan-result',items:[{id:'gap',name:'semantic/spacing/button/gap',primitiveName:'primitive/spacing/19',bindings:[],group:'sizes',category:'layout/gap',value:19,type:'FLOAT',sources:[],description:'',occurrences:1}],textStyles:[],colorStyles:[],effectStyles:[],selectionCount:1,repeatedCount:0});
  get('step4Indicator').fire('click');
  get('generateButton').fire('click');
  const request=ui.sent.at(-1);
  assert.equal(request.type,'generate-design-system');assert.equal(request.sizeItems[0].value,16);
  assert.equal(get('generateButton').dataset.loading,'true');
  assert.equal(get('generateButton').textContent,'Gerando guia…');
  assert.equal(request.sizeItems[0].primitiveName,'primitive/spacing/16');
  ui.receive({type:'guide-progress',requestId:request.requestId,message:'Gerando: Espaçamento…'});
  assert.equal(get('guideStatus').textContent,'Gerando: Espaçamento…');
  ui.receive({type:'guide-summary',requestId:request.requestId,count:1,failed:false,missingFonts:['Missing / Regular']});
  assert.equal(get('guideStatus').textContent,'');
  assert.match(get('guideResult').children[0].textContent,/1 frames/);
  assert.match(get('guideResult').children[1].textContent,/Fontes indisponíveis/);
  ui.receive({type:'operation-complete',requestId:request.requestId,failures:[]});
  assert.equal(get('generateButton').dataset.loading,'false');
  const spacing=get('designGuidePanel').querySelectorAll('input')[2];spacing.checked=false;spacing.fire('change');
  assert.equal(get('generateButton').disabled,true);
  assert.ok(get('localeSelect').children.length>=3);
});

function scanFixture(ui,items,textStyles=[]) {
  ui.receive({type:'scan-result',items,textStyles,colorStyles:[],effectStyles:[],selectionCount:1,repeatedCount:0});
}
function spacingItem(id,name='primitive/spacing/16') {
  return {id,name,primitiveName:'primitive/spacing/16',bindings:[],group:'sizes',category:'layout/gap',value:16,type:'FLOAT',sources:['按钮 🔎'],description:'',occurrences:1};
}
function flushSearch(ui) {
  for (const [id,timer] of [...ui.timers]) if (timer.ms===180) { ui.timers.delete(id); timer.fn(); }
}

test('token search filters names and sources without losing review edits or inclusion',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  scanFixture(ui,[spacingItem('a')]);
  let name=get('sizesItems').querySelector('.item-name-input');name.value='primitive/spacing/16-🎨';name.fire('input');
  const inputs=get('sizesItems').querySelectorAll('input');inputs.at(-1).checked=false;inputs.at(-1).fire('change');
  get('reviewSearch').value='nothing matches';get('reviewSearch').fire('input');flushSearch(ui);
  assert.equal(get('sizesItems').querySelectorAll('.item-name-input').length,0);
  assert.match(get('sizesItems').children[0].textContent,/Nenhum token/);
  get('reviewSearch').value='按钮';get('reviewSearch').fire('input');flushSearch(ui);
  assert.equal(get('sizesItems').querySelectorAll('.item-name-input').length,1);
  assert.equal(get('sizesItems').querySelector('.item-name-input').value,'primitive/spacing/16-🎨');
  assert.equal(get('sizesItems').querySelectorAll('input').at(-1).checked,false);
});

test('guide preserves keyboard focus and preview expansion while excluding invalid sections',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  const color=id=>({...spacingItem(id,'duplicate/color'),group:'colors',type:'COLOR',category:'background/neutral',value:{r:1,g:0,b:0,a:1}});
  scanFixture(ui,[color('a'),color('b')],[{key:'body',name:'type/body',occurrences:1,signature:{fontName:{family:'Inter',style:'Regular'},fontSize:16,lineHeight:{unit:'AUTO'}}}]);
  get('step4Indicator').fire('click');assert.equal(get('generateButton').disabled,true);
  get('guide-preview').open=true;
  const checkbox=get('guide-section-colors');checkbox.focus();checkbox.checked=false;checkbox.fire('change');
  assert.equal(ui.document.activeElement,get('guide-section-colors'));
  assert.equal(get('guide-preview').open,true);
  assert.equal(get('generateButton').disabled,false);
  get('generateButton').fire('click');
  const request=ui.sent.at(-1);assert.equal(request.colorItems.length,0);assert.equal(request.textStyles.length,1);
});

test('preview timeout offers retry, rejects late responses and enables creation after a valid retry',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  scanFixture(ui,[spacingItem('a')]);get('step3Indicator').fire('click');
  const first=ui.sent.at(-1);assert.equal(first.type,'preview-variables');
  [...ui.timers.values()].find(t=>t.ms===15000).fn();
  assert.equal(get('createButton').disabled,true);
  assert.match(get('creationPreview').querySelector('p').textContent,/não respondeu/);
  assert.equal(get('creationPreview').attrs['aria-busy'],'false');
  ui.receive({type:'creation-preview',requestId:first.requestId,entries:[]});
  assert.equal(get('createButton').disabled,true);
  get('creationPreview').querySelector('button').fire('click');
  const retry=ui.sent.at(-1);assert.ok(retry.requestId>first.requestId);
  assert.equal(get('creationPreview').attrs['aria-busy'],'true');
  ui.receive({type:'creation-preview',requestId:retry.requestId,entries:[{name:'primitive/spacing/16',action:'create'}]});
  assert.equal(get('createButton').disabled,false);
  assert.equal(get('creationPreview').attrs['aria-busy'],'false');
});

test('preview error keeps reviewed data and offers a repeat action',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  scanFixture(ui,[spacingItem('a')]);get('step3Indicator').fire('click');
  const request=ui.sent.at(-1);
  ui.receive({type:'creation-preview',requestId:request.requestId,error:'Duplicate variable name'});
  assert.equal(get('createButton').disabled,true);
  assert.equal(get('creationPreview').querySelector('button').textContent,'Repetir prévia');
  assert.equal([...ui.timers.values()].filter(t=>t.ms===15000).length,0);
  get('backButton').fire('click');
  assert.equal(get('sizesItems').querySelector('.item-name-input').value,'primitive/spacing/16');
});

test('5000 styles build only 50 cards and edits survive paging',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  const styles=Array.from({length:5000},(_,i)=>({key:String(i),name:`color/style-${i}`,category:'background',value:{r:1,g:0,b:0,a:1},occurrences:1}));
  ui.receive({type:'scan-result',items:[],colorStyles:styles,textStyles:[],effectStyles:[],selectionCount:1,repeatedCount:0});
  const container=get('colorsStyles');assert.equal(container.querySelectorAll('.item-name-input').length,50);
  const input=container.querySelector('.item-name-input');input.value='color/edited';input.fire('input');
  const check=container.querySelectorAll('input')[1];check.checked=false;check.fire('change');
  container.querySelectorAll('button')[1].fire('click');
  assert.equal(container.querySelector('.item-name-input').value,'color/style-50');
  assert.ok(container.contains(ui.document.activeElement));
  container.querySelectorAll('button')[0].fire('click');
  assert.equal(container.querySelector('.item-name-input').value,'color/edited');assert.equal(container.querySelectorAll('input')[1].checked,false);
});

test('5000 preview entries build zero closed rows and at most 100 per page',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  scanFixture(ui,[spacingItem('a')]);get('step3Indicator').fire('click');
  const request=ui.sent.at(-1);
  ui.receive({type:'creation-preview',requestId:request.requestId,entries:Array.from({length:5000},(_,i)=>({name:`primitive/spacing/${i}`,action:'create'}))});
  const preview=get('creationPreview');assert.equal(preview.querySelectorAll('tr').length,0);
  const details=preview.querySelector('details');details.open=true;details.fire('toggle');
  assert.equal(preview.querySelectorAll('tr').length,101);
  preview.querySelectorAll('button')[1].fire('click');assert.equal(preview.querySelectorAll('tr').length,101);
  assert.match(preview.querySelectorAll('tr')[1].children[1].textContent,/spacing\/100$/);
});

test('rapid search schedules one update using the latest query',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  scanFixture(ui,[spacingItem('a')]);
  for(const query of ['miss','another miss','按钮']) {get('reviewSearch').value=query;get('reviewSearch').fire('input');}
  assert.equal([...ui.timers.values()].filter(t=>t.ms===180).length,1);
  flushSearch(ui);assert.equal(get('sizesItems').querySelectorAll('.item-name-input').length,1);
});

test('large guide preview also bounds rows to 100 per page',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  scanFixture(ui,Array.from({length:1000},(_,i)=>({...spacingItem(String(i),`primitive/spacing/${i}`),value:i})));
  get('step4Indicator').fire('click');
  const details=get('guide-preview');assert.equal(details.querySelectorAll('tr').length,0);
  details.open=true;details.fire('toggle');assert.equal(details.querySelectorAll('tr').length,101);
  details.querySelectorAll('button')[1].fire('click');assert.equal(details.querySelectorAll('tr').length,101);
  assert.match(details.querySelectorAll('tr')[1].children[0].textContent,/spacing\/100$/);
});

test('5000 primitive tokens build 50 cards and preserve edits, inclusion and focus across pages',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  scanFixture(ui,Array.from({length:5000},(_,i)=>({...spacingItem(String(i),`primitive/spacing/${i}`),value:i})));
  const container=get('sizesItems');assert.equal(container.querySelectorAll('.item-name-input').length,50);
  const name=container.querySelector('.item-name-input');name.value='primitive/spacing/edited';name.fire('input');
  const itemCheck=container.querySelectorAll('input')[2];itemCheck.checked=false;itemCheck.fire('change');
  container.querySelectorAll('button')[1].fire('click');
  assert.equal(container.querySelector('.item-name-input').value,'primitive/spacing/50');
  assert.ok(container.contains(ui.document.activeElement));
  container.querySelectorAll('button')[0].fire('click');
  assert.equal(container.querySelector('.item-name-input').value,'primitive/spacing/edited');
  assert.equal(container.querySelectorAll('input')[2].checked,false);
  // A group action applies to all 5000 items, including pages not rendered.
  const group=container.querySelectorAll('input')[0];group.checked=false;group.fire('change');
  container.querySelectorAll('button')[1].fire('click');
  assert.equal(container.querySelectorAll('input')[2].checked,false);
  get('step3Indicator').fire('click');
  assert.equal(get('createButton').disabled,true);
  assert.equal(ui.sent.filter(m=>m.type==='preview-variables').length,0);
});

test('empty valid preview disables both creation buttons and explains recovery',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  scanFixture(ui,[spacingItem('a')]);get('step3Indicator').fire('click');
  const request=ui.sent.at(-1);ui.receive({type:'creation-preview',requestId:request.requestId,entries:[]});
  assert.equal(get('createButton').disabled,true);assert.equal(get('createApplyButton').disabled,true);
  assert.ok(!get('creationEmpty').className.includes('hidden'));
  get('createButton').fire('click');assert.equal(ui.sent.filter(m=>m.type==='create-variables').length,0);
  get('emptyReviewButton').fire('click');
  assert.equal(get('stepPanel2').dataset.active,'true');
  assert.equal(ui.document.activeElement,get('stepPanel2'));
});

test('empty variables do not block checked text styles or submit empty outputs',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  scanFixture(ui,[],[{key:'body',name:'type/body',occurrences:1,signature:{fontName:{family:'Inter',style:'Regular'},fontSize:16,lineHeight:{unit:'AUTO'}}}]);
  const output=ui.document.querySelectorAll('input[name=actionTarget]')[1];output.checked=true;output.fire('change');
  get('step3Indicator').fire('click');assert.equal(get('createButton').disabled,false);
  get('createButton').fire('click');
  assert.equal(ui.sent.at(-1).type,'create-text-styles');assert.equal(ui.sent.filter(m=>m.type==='create-variables').length,0);
});

for(const [locale,prefix,language] of [['en','Duplicate variable name','Language'],['pt-BR','Nome de variável duplicado','Idioma'],['es','Nombre de variable duplicado','Idioma']]) {
  test(`structured validation and accessible names use ${locale}`,()=>{
    const ui=fixture(),get=id=>ui.document.getElementById(id);
    get('localeSelect').value=locale;get('localeSelect').fire('change');
    scanFixture(ui,[spacingItem('a')]);get('step3Indicator').fire('click');
    const request=ui.sent.at(-1);
    ui.receive({type:'creation-preview',requestId:request.requestId,error:'Duplicate variable name',errorDetail:{code:'duplicate_name',params:{name:'token/按钮🎨'}}});
    assert.ok(get('creationPreview').querySelector('p').textContent.startsWith(prefix));assert.match(get('creationPreview').querySelector('p').textContent,/token\/按钮🎨/);
    assert.equal(get('localeSelect').attrs['aria-label'],language);
    assert.notEqual(ui.document.querySelector('[role=tablist]').attrs['aria-label'],'aria_token_types');
  });
}

test('group checkbox immediately reflects partial, empty and full inclusion without replacing focused controls',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  scanFixture(ui,[spacingItem('a','primitive/spacing/16'),spacingItem('b','primitive/spacing/24')]);
  const inputs=get('sizesItems').querySelectorAll('input'),group=inputs[0],first=inputs[2],second=inputs[4];
  first.focus();first.checked=false;first.fire('change');
  assert.equal(group.checked,false);assert.equal(group.indeterminate,true);assert.equal(ui.document.activeElement,first);
  second.checked=false;second.fire('change');assert.equal(group.checked,false);assert.equal(group.indeterminate,false);
  first.checked=true;first.fire('change');second.checked=true;second.fire('change');
  assert.equal(group.checked,true);assert.equal(group.indeterminate,false);
});

test('nested groups update their ancestors immediately',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  scanFixture(ui,[spacingItem('a','semantic/spacing/button/top'),spacingItem('b','semantic/spacing/button/bottom')]);
  get('sizesItems').querySelectorAll('.group-header')[1].fire('click');
  const inputs=get('sizesItems').querySelectorAll('input');
  inputs[3].checked=false;inputs[3].fire('change');
  assert.equal(inputs[0].indeterminate,true);assert.equal(inputs[1].indeterminate,true);
  inputs[1].checked=false;inputs[1].fire('change');
  assert.equal(inputs[0].checked,false);assert.equal(inputs[0].indeterminate,false);assert.equal(inputs[5].checked,false);
});

test('group action preserves page and focus and covers tokens on other pages',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  scanFixture(ui,Array.from({length:120},(_,i)=>spacingItem(String(i),`primitive/spacing/${i}`)));
  const container=get('sizesItems');container.querySelectorAll('button')[1].fire('click');
  const group=container.querySelectorAll('input')[0];group.focus();group.checked=false;group.fire('change');
  assert.equal(container.querySelector('.item-name-input').value,'primitive/spacing/50');assert.equal(ui.document.activeElement,group);
  assert.equal(container.querySelectorAll('input')[2].checked,false);
  container.querySelectorAll('button')[0].fire('click');assert.equal(container.querySelectorAll('input')[2].checked,false);
  const first=container.querySelectorAll('input')[2];first.checked=true;first.fire('change');
  assert.equal(group.checked,false);assert.equal(group.indeterminate,true);
});

test('select all and none act on the active tab and update the included count',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  get('scanButton').fire('click');
  const mk=(id,group)=>({id,name:`x/${id}`,primitiveName:`primitive/${id}`,bindings:[{nodeId:id,field:'fills'}],group,category:'c',value:group==='sizes'?8:{r:1,g:0,b:0,a:1},type:group==='sizes'?'FLOAT':'COLOR',sources:['A'],description:'d',occurrences:1,include:true});
  ui.receive({type:'scan-result',items:[mk('a','colors'),mk('b','colors'),mk('c','sizes')],textStyles:[],colorStyles:[],effectStyles:[],selectionCount:1,repeatedCount:0});
  assert.match(get('reviewCount').textContent,/2 de 2/);
  get('selectNoneVisible').fire('click');
  assert.match(get('reviewCount').textContent,/0 de 2/);
  get('tabSizes').fire('click');
  assert.match(get('reviewCount').textContent,/1 de 1/);
  get('selectAllVisible').fire('click');
  get('tabColors').fire('click');
  assert.match(get('reviewCount').textContent,/0 de 2/);
});

test('large page warning offers a confirmed rescan and unlocks the controls',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  get('scanPageButton').fire('click');
  const request=ui.sent.at(-1);
  assert.equal(request.scope,'page');assert.equal(request.confirmed,false);
  ui.receive({type:'scan-large',layers:5000,requestId:request.requestId});
  assert.equal(get('scanPageButton').disabled,false);
  assert.match(get('summary').children[0].textContent,/5000/);
  const proceed=get('summary').querySelector('button');proceed.fire('click');
  assert.equal(ui.sent.at(-1).confirmed,true);
});

test('creation summaries render one card per target and skip figures the step did not report',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  ui.receive({type:'creation-summary',target:'create_variables',created:0,reused:101,updated:0,linked:17,applied:536});
  ui.receive({type:'creation-summary',target:'create_text_styles',created:4,reused:0,updated:0,applied:68});
  const cards=get('operationResults').querySelectorAll('section');
  assert.equal(cards.length,2);
  assert.equal(cards[0].querySelectorAll('dd').length,5);
  assert.equal(cards[1].querySelectorAll('dd').length,4);
  assert.doesNotMatch(get('operationResults').textContent||'', /\{linked\}/);
});

test('changing the role of a color recategorizes it, renames the generated name and survives a rescan',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  const color={id:'c1',name:'semantic/color/background/default',primitiveName:'primitive/color/gray/100-f3f4f6',bindings:[{nodeId:'n1',field:'fills',paintIndex:0}],group:'colors',category:'background',value:{r:0.95,g:0.96,b:0.96,a:1},type:'COLOR',sources:['Title'],description:'',occurrences:1};
  ui.receive({type:'scan-result',items:[color],textStyles:[],colorStyles:[],effectStyles:[],selectionCount:1,repeatedCount:0});
  get('colorsItems').querySelectorAll('.group-header')[1].fire('click');
  const roleSelect=()=>get('colorsItems').querySelectorAll('select').find(el=>!String(el.className).includes('group-role-select'));
  assert.ok(roleSelect(),'color cards offer a role select');
  assert.equal(roleSelect().value,'background');
  roleSelect().value='text';roleSelect().fire('change');
  assert.equal(roleSelect().value,'text');
  assert.match(get('colorsItems').querySelector('.item-name-input').value,/^semantic\/color\/text\//);
  ui.receive({type:'scan-result',items:[color],textStyles:[],colorStyles:[],effectStyles:[],selectionCount:1,repeatedCount:0});
  assert.equal(roleSelect().value,'text','the role chosen by the user survives a rescan');
});

test('role suggestions group colors by evidence and apply in one click; group select sets a role for the whole group',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  const color=(id,hex,votes)=>({id,name:`semantic/color/background/${id}`,primitiveName:'primitive/color/gray/100-'+hex,bindings:[{nodeId:id,field:'fills',paintIndex:0}],group:'colors',category:'background',value:{r:0.5,g:0.5,b:0.5,a:1},type:'COLOR',sources:[id],description:'',occurrences:3,roleVotes:votes});
  ui.receive({type:'scan-result',items:[color('a','aaaaaa',{icon:9,background:1}),color('b','bbbbbb',{icon:5}),color('c','cccccc',{background:4})],textStyles:[],colorStyles:[],effectStyles:[],selectionCount:1,repeatedCount:0});
  const panel=get('colorsItems').querySelector('.role-suggestions');
  assert.ok(panel,'a suggestion panel is shown');
  assert.match(panel.querySelectorAll('span')[0].textContent,/: 2$/,'two colors look like icons; the background one is not suggested');
  panel.querySelectorAll('button')[0].fire('click');
  assert.equal(get('colorsItems').querySelector('.role-suggestions'),null,'applied suggestions disappear');
  const names=get('colorsItems').querySelectorAll('.item-name-input');
  get('colorsItems').querySelectorAll('.group-header')[1].fire('click');
  const all=get('colorsItems').querySelectorAll('.item-name-input').map(i=>i.value);
  assert.ok(all.some(n=>n.startsWith('semantic/color/icon/')));
  assert.ok(all.some(n=>n.startsWith('semantic/color/background/')));
});

test('the preview says which tokens were matched to existing variables by role',()=>{
  const ui=fixture(),get=id=>ui.document.getElementById(id);
  scanFixture(ui,[spacingItem('a')]);
  get('step3Indicator').fire('click');
  const requestId=ui.sent.filter(m=>m.type==='preview-variables').at(-1)?.requestId;
  ui.receive({type:'creation-preview',requestId,entries:[{name:'semantic/color/text/default',action:'update',matchedFrom:'semantic/color/text/default-k3j9x'}]});
  const text=get('creationPreview').querySelectorAll('p').map(p=>p.textContent).join(' ');
  assert.match(text,/: 1\./);
});

test('text content starts unchecked in semantic naming and checked in primitive naming',()=>{
  const textItem=()=>({id:'t1',name:'semantic/content/general/text',primitiveName:'primitive/content/x',bindings:[{nodeId:'n',field:'characters'}],group:'texts',category:'body',value:'Hola',type:'STRING',sources:['Card'],description:'Hola',occurrences:2});
  const semantic=fixture(),primitive=fixture();
  semantic.document.getElementById('namingMode').value='semantic';
  semantic.receive({type:'scan-result',items:[textItem()],textStyles:[],colorStyles:[],effectStyles:[],selectionCount:1,repeatedCount:1});
  primitive.receive({type:'scan-result',items:[textItem()],textStyles:[],colorStyles:[],effectStyles:[],selectionCount:1,repeatedCount:1});
  const included=ui=>ui.sent.length>=0&&ui.document.getElementById('reviewCount').textContent;
  assert.notEqual(included(semantic),included(primitive),'the included count differs between the two modes');
});
