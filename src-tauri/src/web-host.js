// Browser adapter for the unmodified desktop renderer. No native command forwarding.
(() => {
  'use strict'
  const read = new Set('get_state get_catalog home_layout trending recomp_games install_jobs game_support news download_history check_updates report_counts shown_scores deck_scores get_releases game_setup game_info game_size play_reports update_info'.split(' '))
  const consoles = ['N64','GameCube','Wii','Wii-U','Switch','NES','SNES','GBA','DS','3DS','PS1','PS2','PS3','PSP','Xbox','Xbox-360','Dreamcast','Saturn','Genesis','PC','Other']
  async function request(op, {id, repo, force, group, role, name} = {}, body) {
    const params = new URLSearchParams({op})
    for (const [k,v] of Object.entries({id,repo,force,group,role,name})) {
      if (v != null) params.set(k,v)
    }
    const r = await fetch('/api?' + params, {method:'POST', headers:{'X-Recomp-Request':'1'},body,redirect:'error'})
    if (!r.ok) throw Error(await r.text())
    return r.json()
  }
  const preferences = 'recomp.web.ui'
  function settings() {
    try {return JSON.parse(localStorage.getItem(preferences)) || {}} catch {return {}}
  }
  async function invoke(op,args={}) {
    if (read.has(op)) {
      const data = await request(op,args)
      if (op === 'get_state') {
        data.settings.ui = settings()
        data.settings.data_asked = true
        data.settings.share_usage = false
        data.settings.share_stats = false
      }
      return data
    }
    switch (op) {
      case 'save_settings': localStorage.setItem(preferences,JSON.stringify(args.settings.ui || {})); return
      case 'play': return request('play',{id:args.id})
      case 'add_to_steam': return request('steam',{id:args.id,group:'Other'})
      case 'install':
        if (S.library[args.id] && !args.tag && !args.file) return request('update',{id:args.id})
        throw Error('Choose a console from the game page to install the current release.')
      case 'open_url': {
        const url = new URL(args.url)
        if (url.protocol === 'https:') window.open(url.href,'_blank','noopener,noreferrer')
        return
      }
      case 'rom_matches': return {}
      case 'list_monitors': case 'controllers': case 'ultra_supporters': return []
      case 'ui_ready': case 'tray_words': case 'confirm_drawing': return
      default: throw Error('This action requires the desktop launcher on the Steam host.')
    }
  }
  const noop = async () => {}
  window.__TAURI__ = {
    core:{invoke,convertFileSrc:(url,protocol)=>protocol==='rlimg' && /^(https:|data:image)/i.test(url)?url:''},
    event:{listen:async()=>()=>{},emit:noop},
    window:{getCurrentWindow:()=>({onResized:noop,isMaximized:async()=>false,setTitle:noop})}
  }

  function manager(id,mode) {
    closeMenu()
    const game=byId(id) || S.library[id]
    if (!game) return
    const installed=!!S.library[id]
    const modal=document.createElement('dialog')
    modal.className='web-manager'
    modal.innerHTML='<form method="dialog"><button class="btn sm">Close</button></form><h2></h2><p class="location"></p><label>Console <select></select></label><section></section><p role="status"></p>'
    modal.querySelector('h2').textContent=game.name || id
    const select=modal.querySelector('select')
    const status=modal.querySelector('[role=status]')
    const main=modal.querySelector('section')
    for(const name of consoles) select.add(new Option(name,name))
    select.value=consoles.includes(game.console)?game.console:'Other'
    modal.addEventListener('close',()=>modal.remove())
    document.body.append(modal)
    modal.showModal()
    function action(label,op,extra) {
      const btn=document.createElement('button')
      btn.className='btn main'
      btn.textContent=label
      main.append(btn)
      btn.onclick=async()=>{
        if (op==='remove' && !confirm('Uninstall this game from the host? Source uploads are retained.')) return
        if (op==='upload' && !extra.file.files.length) {status.textContent='Choose a file first.';return}
        const file=extra?.file.files[0]
        const args={id,group:select.value,name:file?.name,role:extra?.role.value.trim()}
        modal.querySelectorAll('button,select,input').forEach(el=>el.disabled=true)
        status.textContent='Working…'
        try {
          const msg=await request(op,args,file)
          status.textContent=msg || 'Complete'
          if (op==='install'||op==='remove'||op==='update') {
            modal.close()
            await refreshState()
            render(true)
            toast(msg || 'Updated')
          }
        } catch(e){status.textContent=e.message}
        finally {modal.querySelectorAll('button,input').forEach(el=>el.disabled=false);select.disabled=!!select.dataset.fixed}
      }
    }
    request('list').then(data=>{
      const row=data.games.find(g=>g.id===id)
      if (row?.group){select.value=row.group;select.disabled=true;select.dataset.fixed='1'}
      modal.querySelector('.location').textContent=(row?.path||data.root)+(data.free==null?'':' · '+(data.free/2**30).toFixed(1)+' GiB free')
      if (!installed) return action('Install','install')
      if (mode==='uninstall') return action('Uninstall','remove')
      action('Add to Steam','steam')
      if(S.updates[id]) action('Update','update')
      const file=document.createElement('input'),role=document.createElement('input')
      file.type='file'
      role.value='game'
      role.setAttribute('aria-label','Input role')
      const hint=document.createElement('p')
      hint.textContent='Choose your ISO or supporting file. Enter game, update or a named input ID.'
      main.append(hint,file,role)
      action('Upload','upload',{file,role})
      action('Run setup','setup')
    }).catch(e=>status.textContent=e.message)
  }

  window.addEventListener('DOMContentLoaded',()=>{
    const style=document.createElement('style')
    style.textContent='.web-manager{background:#101929;color:#f1f7fc;border:1px solid #2d3a50;border-radius:14px;padding:24px;width:min(500px,94vw);overflow-wrap:anywhere;margin:auto}.web-manager::backdrop{background:#020712bb}.web-manager form{float:right}.web-manager section{display:flex;flex-wrap:wrap;gap:10px;margin:20px 0}.web-manager p{margin:14px 0;color:#afc1d8}.web-manager input,.web-manager select{background:#182438;color:inherit;border:1px solid #35445a;border-radius:6px;padding:9px;max-width:100%}.web-manager input{width:100%}'
    document.head.append(style)
    const link=document.createElement('button')
    link.type='button'
    link.className='nav'
    link.title='Console storage and bulk Steam shortcuts'
    link.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 13h18M7 16h3"/></svg><span class="lbl">Storage &amp; Steam</span>'
    link.onclick=()=>location.assign('/manage')
    document.querySelector('.side-foot').prepend(link)
    const original=act
    act=async function(el,event){
      const {act:command,id}=el.dataset
      if(id && ['install','setup','uninstall','web-files'].includes(command)) return manager(parentId(id),command)
      return original(el,event)
    }
    const main=document.getElementById('main')
    new MutationObserver(()=>{
      const actions=main.querySelector('.gp-acts[data-acts]')
      if(!actions || actions.querySelector('[data-act="web-files"]')) return
      const id=actions.dataset.acts
      if(!S.library[parentId(id)]) return
      const button=document.createElement('button')
      button.type='button'
      button.className='btn'
      button.dataset.act='web-files'
      button.dataset.id=id
      button.textContent='Files & Steam'
      actions.append(button)
    }).observe(main,{childList:true,subtree:true})
  })
})()
