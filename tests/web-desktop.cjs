const {chromium}=require('playwright-core')
const fs=require('node:fs')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try {
 const page=await browser.newPage({viewport:{width:2048,height:1112}})
 page.setDefaultTimeout(10000)
 page.on('pageerror',e=>console.log('Page error',e.stack?.slice(0,350)))
 const apps=Array.from({length:16},(_,i)=>({id:'demo'+i,name:'Sample Game '+i,repo:'test/game'+i,systems:['windows'],console:'N64',description:'Game description',cover:'https://example.org/cover.png',hero:'https://example.org/hero.png'}))
 const library={demo0:{id:'demo0',name:apps[0].name,path:'G:/Games/demo0',version:'1.0',repo:apps[0].repo,play_time:0}}
 const data={get_state:{os:'windows',arch:'x86_64',site:'https://example.org',steam:true,library,settings:{ui:{},setup_done:true}},get_catalog:{data:{apps,origins:[]}},list:{games:[{id:'demo0',group:'N64'}],root:'G:/Games'},news:[],download_history:[],install_jobs:[],get_releases:{data:[]},game_setup:null,home_layout:null,game_info:null,game_size:12345}
 await page.route('**/*',route=>{
  const url=new URL(route.request().url())
  if(url.hostname!=='host.test')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#285775"/></svg>'})
  if(url.pathname==='/api') {
   const op=url.searchParams.get('op')
   return route.fulfill({json:Object.hasOwn(data,op)?data[op]:{}})
  }
  if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:fs.readFileSync('ui/index.html','utf8').replace('<head>','<head><script src="/web-host.js"></script><style>.win,#star-cta,#acc-btn{display:none!important}</style>')})
  const path=url.pathname==='/web-host.js'?'src-tauri/src/web-host.js':'ui'+url.pathname
  return fs.existsSync(path)?route.fulfill({path}):route.abort()
 })
 await page.goto('https://host.test/')
 await page.waitForFunction(()=>typeof S!=='undefined' && S.cat?.apps?.length===16)
 for(const view of ['home','discover','library']){
   await page.locator('#side [data-go="'+view+'"]').first().click()
   await page.waitForFunction(v=>S.view===v,view)
   await page.waitForTimeout(1100)
   console.log('Dialogs',await page.locator('.scrim h2').allTextContents())
   console.log(view,(await page.locator('#main').innerText()).slice(0,210))
   assert.ok(await page.locator('#main').evaluate(el=>el.innerText.length>10))
 }
 const item=page.locator('#main [data-id="demo0"]').first()
 await item.click({button:'right'})
 await page.locator('.menu').first().waitFor()
 await page.evaluate(()=>{closeMenu();go('game','demo0')})
 await page.locator('[data-act="web-files"]').first().click()
 await page.locator('dialog input[type=file]').waitFor()
 console.log('Desktop pages, menu and file dialog passed')
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
