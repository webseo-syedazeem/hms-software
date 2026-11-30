const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
test('all hospital routes render from empty storage without fabricated results',()=>{
 const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 assert.doesNotMatch(html,/Sample queue|Simulated data|Amina Shah|Demo access code|Code Blue simulation/);
 const script=html.match(/<script>([\s\S]+)<\/script>/)[1];
 const views=new Map();
 const get=id=>{
  if(!views.has(id))views.set(id,{selectedOptions:[{textContent:'Meridian General'}],matches:()=>false,addEventListener(){}});
  return views.get(id);
 };
 const context=vm.createContext({document:{getElementById:get,querySelectorAll:()=>[],addEventListener(){}},window:{location:{hash:''},scrollTo(){}},fetch:()=>new Promise(()=>{})});
 vm.runInContext(script,context);
 for(let page=0;page<=30;page++){
  vm.runInContext('go('+page+')',context);
  assert.match(get('main').innerHTML,/<h1>.+?<\/h1>/);
  if(page<29)assert.match(get('tableRows').innerHTML,/No records in this queue yet/);
 }
 assert.match(get('main').innerHTML,/Saved records<\/span><strong>0<\/strong>/);
});
