import vm from 'node:vm'
import fs from 'node:fs'
import assert from 'node:assert/strict'
class Element {
 children=[]; value=''
 append(...x){this.children.push(...x)}
 replaceChildren(...x){this.children=x;this.value=x[0]?.textContent||''}
 setAttribute(){}
}
const elements={},getElementById=k=>elements[k]??=new Element()
const document={getElementById,createElement:()=>new Element(),body:{classList:{add(){},remove(){}}},querySelectorAll:()=>[elements.rows.children[0].children[0]]}
getElementById('view').value='Installed'
const calls=[]
const fetch=async (url,options)=>{
 assert.deepEqual(Object.keys(options.headers),['X-Recomp-Request'])
 assert.equal(options.headers['X-Recomp-Request'],'1')
 const op=new URL(url,'http://localhost').searchParams.get('op')
 calls.push(op)
 return {ok:true,json:async()=>op==='list'?{games:[{id:'a',group:'N64',path:'dir'},{id:'b'}]}:'ok'}
}
const ctx=vm.createContext({window:{addEventListener(){}},document,fetch,URLSearchParams})
vm.runInContext(fs.readFileSync(new URL('../src-tauri/src/companion.js',import.meta.url),'utf8'),ctx)
await ctx.load()
await elements.batch.onclick()
const d=elements.rows.children[0].children.at(-1)
d.children[2].files=[{name:'game.iso'}]
await d.children[4].onclick()
elements.view.value='Catalog'
ctx.render()
await elements.rows.children[0].children.at(-1).onclick()
assert.deepEqual(calls,['list','steam','list','upload','list','install','list'])
console.log('Mock interface checks passed')
