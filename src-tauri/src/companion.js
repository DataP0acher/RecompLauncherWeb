'use strict'
const $=id=>document.getElementById(id)
let games=[],busy=false
const systems=['N64','GameCube','Wii','Wii-U','Switch','NES','SNES','GBA','DS','3DS','PS1','PS2','PS3','PSP','Xbox','Xbox-360','Dreamcast','Saturn','Genesis','PC','Other']
function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n}
function options(el,values){el.replaceChildren(...values.map(v=>node('option',v)))}
async function api(op,args={},body){
 const r=await fetch('/api?'+new URLSearchParams({op,...args}),{method:'POST',headers:{'X-Recomp-Request':'1'},body})
 if(r.redirected)throw Error('Reload this page to sign in again.')
 if(!r.ok)throw Error(await r.text())
 return r.json()
}
async function load(){
 $('panel').hidden=false
 const data=await api('list')
 games=data.games
 $('root').textContent=data.root+(data.free==null?'':' · '+(data.free/2**30).toFixed(1)+' GiB free')
 const current=$('filter').value
 options($('filter'),['All consoles',...new Set([...systems,...games.map(g=>g.group).filter(Boolean)])])
 $('filter').value=current||'All consoles'
 render()
}
async function task(fn){
 if(busy)return
 busy=true;document.body.classList.add('busy')
 $('notice').textContent='Working…'
 try{const msg=await fn();await load();$('notice').textContent=msg||'Connected'}
 catch(e){$('notice').textContent=e.message}
 finally{busy=false;document.body.classList.remove('busy')}
}
function button(label,fn){const el=node('button',label);el.onclick=()=>task(fn);return el}
function render(){
 const root=$('rows'),group=$('filter').value
 root.replaceChildren()
 const list=games.filter(g=>g.id&&Boolean(g.path)===($('view').value==='Installed')&&
 (group==='All consoles'||(g.group||g.platform)===group)&&
 String(g.name||g.id).toLowerCase().includes($('search').value.toLowerCase()))
 list.sort((a,b)=>String(a.group||'').localeCompare(String(b.group||''))||String(a.name).localeCompare(String(b.name)))
 $('count').textContent=list.length+' games'
 $('batch').hidden=$('view').value!=='Installed'
 if(!list.length)root.append(node('p','No matches. Try Catalog or refresh the game list.'))
 for(const g of list){
 const row=node('article',''),info=node('div',''),system=node('select','')
 options(system,[...new Set([g.group,...systems].filter(Boolean))])
 system.value=g.group||(systems.includes(g.platform)?g.platform:'Other')
 system.disabled=!!g.group
 system.setAttribute('aria-label','Storage console')
 info.append(node('strong',g.name||g.id),node('p',g.path||g.id))
 const args=()=>({id:g.id,group:system.value})
 if(g.path){
 const box=node('input','');box.type='checkbox';box.setAttribute('aria-label','Select '+g.id);box.params=args;row.append(box)
 }
 row.append(info,system)
 if(!g.path)row.append(button('Install',()=>api('install',args())))
 else{
 row.append(button('Add to Steam',()=>api('steam',args())))
 const d=node('details',''),file=node('input',''),role=node('input','')
 file.type='file';role.value='game';role.setAttribute('aria-label','Input role')
 d.append(node('summary','Game files & setup'),node('p','Choose your ISO or supporting file. Use game, update or a named input ID from the game profile.'),file,role,
 button('Upload',()=>{const f=file.files[0];if(!f)throw Error('Choose a file first');return api('upload',{...args(),role:role.value,name:f.name},f)}),
 button('Run setup',()=>api('setup',args())))
 if(g.group)d.append(button('Uninstall',()=>confirm('Delete installed files for '+g.id+' and request save preservation?')?api('remove',args()):'Cancelled'))
 row.append(d)
 }
 root.append(row)
 }
}
window.addEventListener('DOMContentLoaded',()=>task(()=>Promise.resolve()))
$('refresh').onclick=()=>task(()=>api('refresh'))
$('view').onchange=$('filter').onchange=$('search').oninput=render
$('batch').onclick=()=>task(async()=>{
 const items=[...document.querySelectorAll('article input:checked')].map(el=>el.params())
 if(!items.length)throw Error('Select installed games first.')
 const results=[]
 for(const a of items){
 $('notice').textContent='Adding '+a.id+'…'
 try{results.push(a.id+' · '+await api('steam',a))}
 catch(e){results.push(a.id+' · '+e.message);if(e.message.includes('Exit Steam'))break}
 }
 return results.join('\n')
})
