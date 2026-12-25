;(async () => {
  const popup = location.protocol === 'chrome-extension:'
  const url = chrome.runtime.getURL
  async function ask(type, params={}) {
    const result = await chrome.runtime.sendMessage({type,...params})
    if (result.error) throw Error(result.error)
    return result.data
  }
  const state = await ask('state')
  const host = document.createElement('rifftuck-music')
  const shadow = host.attachShadow({mode:'closed'})
  const el = (tag, cls='', text='') => {
    const node = document.createElement(tag)
    node.className = cls
    node.textContent = text
    return node
  }
  function icon(id,size=18) {
    const ns='http://www.w3.org/2000/svg'
    const svg=document.createElementNS(ns,'svg')
    for (const [key,value] of Object.entries({width:size,height:size,viewBox:'0 0 24 24',stroke:'currentColor',
      fill:'none','stroke-width':1.85,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true})) svg.setAttribute(key,value)
    for (const [tag,attrs] of riffIcons[id]) {
      const node = document.createElementNS(ns,tag)
      for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v)
      svg.append(node)
    }
    return svg
  }
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(await (await fetch(url('panel.css'))).text())
  shadow.adoptedStyleSheets=[sheet]
  const face = new FontFace('Rifftuck Sans','url("'+url('assets/sans.woff2')+'")',{weight:'100 1000'})
  document.fonts.add(face)
  face.load().catch(()=>{})
  const card=el('section',popup?'panel toolbar':'panel')
  card.setAttribute('aria-label','Rifftuck music')
  shadow.append(card)
  document.body.append(host)
  for (const event of ['click','pointerdown','pointerup','keyup','keypress','keydown']) {
    shadow.addEventListener(event,e=>e.stopPropagation())
  }
  let page='home', detected=null, override=null, minimized=state.compact, opened=popup
  let focusSong, matches=[], selected, lists=[], destination, busy=false, message='', error='', previous='home'
  let searchValue='', newName='', filter='', intent='playlist'
  const narrow=matchMedia('(max-width: 1100px)')
  const song = () => override || detected
  const query = s => [s.title,s.artist].filter(Boolean).join(' ')
  const same = (a,b) => a?.title===b?.title && a?.artist===b?.artist
  const saved = s => state.saved.some(item=>same(item,s))
  const spotifySearch = text => 'https://open.spotify.com/search/'+encodeURIComponent(text)
  const disc = (size=76) => {
    const img=el('img','disc')
    img.src=url('assets/192.png')
    img.alt=''
    img.width=img.height=size
    return img
  }
  function button(label,cls,action,...nodes) {
    const isLink = typeof action === 'string'
    const b=el(isLink?'a':'button',cls)
    b.setAttribute('aria-label',label)
    if (isLink) { b.href=action; b.target='_blank'; b.rel='noopener noreferrer' }
    else {
      b.type='button'
      b.addEventListener('click',e=>{
        if (e.isTrusted && !busy) action()
      })
      b.disabled=busy
    }
    b.append(...(nodes.length?nodes:[label]))
    return b
  }
  function tool(label,id,action,active=false) {
    const b=button(label,'tool'+(active?' active':''),action,icon(id,18))
    b.title=label
    return b
  }
  function flow(next) {
    page=next
    message=error=''
    opened=true
    render()
  }
  function minimize() {
    minimized=true
    opened=false
    override=null
    page='home'
    message=error=''
    ask('compact',{value:true}).catch(()=>{})
    render()
  }
  async function run(fn) {
    if (busy) return
    busy=true
    message=error=''
    render()
    try {await fn()} catch (e) {
      error=e.message
      try {Object.assign(state,await ask('state'))} catch {}
    } finally {busy=false; render()}
  }
  function goBack() {
    if (page==='home') {
      if (override) {override=null; flow('home')}
      else if (!popup) minimize()
      else window.close()
    } else if (page==='new') flow('lists')
    else if (page==='lists') flow('matches')
    else if (page==='matches') flow(previous)
    else {override=null;flow('home')}
  }
  shadow.addEventListener('keydown',e=>{
    if (e.key==='Escape' && !busy) {e.preventDefault();goBack()}
  })
  function stack(main,sub,cls='') {
    const column=el('div','stack '+cls)
    column.append(el('strong','',main))
    if (sub) column.append(el('span','muted',sub))
    return column
  }
  function header() {
    const bar=el('header')
    const labels={saved:'Bookmarks',edit:'Find a song',matches:'Choose a song',lists:'Add to playlist',new:'New playlist',done:'Added to playlist'}
    if (page==='home') {
      bar.append(icon('audio-lines',23),el('h1','','Rifftuck'),
        tool('Bookmarks','library',()=>flow('saved')),
        tool('Settings','settings-2',()=>ask('settings')))
    } else {
      bar.append(tool('Back','chevron-left',goBack),el('h1','',labels[page]))
    }
    if (!popup) bar.append(tool('Minimize','chevron-down',minimize))
    else if(page!=='home') bar.append(tool('Close','x',()=>window.close()))
    return bar
  }
  function toggle(item) {
    const keep=!saved(item)
    run(async()=>{
      state.saved=await ask('bookmark',{song:item,keep})
      if (page!=='saved') message=keep?'Saved to bookmarks':'Bookmark removed'
    })
  }
  function input(label,placeholder,value,maxLength,update) {
    const field=el('input')
    field.setAttribute('aria-label',label)
    field.placeholder=placeholder
    field.maxLength=maxLength
    field.value=value
    field.disabled=busy
    field.autocomplete='off'
    field.oninput=()=>update(field.value)
    return field
  }
  function edit(s) {
    searchValue=s?query(s):''
    flow('edit')
    shadow.querySelector('input')?.select()
  }
  function action(label,id,task,style='secondary') {
    return button(label,'action '+style,task,icon(id, id==='spotify'?21:18),label)
  }
  function openSong(item) {
    const target = state.connected ? ()=>pick(item,'listen') : spotifySearch(query(item))
    return button('Open in Spotify','action primary',target,icon('spotify',21),'Open in Spotify',icon('arrow-up-right',16))
  }
  function pick(item,mode='playlist') {
    intent=mode
    previous=page==='saved'?'saved':'home'
    focusSong=item
    if (!state.connected) {
      run(async()=>{
        await ask('openPlayer',{song:item})
        message='Choose Add to playlist in the song menu on Spotify.'
      })
      return
    }
    matches=[]
    page='matches'
    run(async()=>{ matches=await ask('search',{query:query(item)}) })
  }
  function track(item) {
    const row=el('div','track')
    const body=stack(item.title,item.artist,'title')
    const source=el('span','source',override?'Selected song':'From Instagram')
    source.prepend(icon(override?'music-2':'instagram',13))
    body.prepend(source)
    const keep=saved(item)
    row.append(disc(),body,tool(keep?'Remove bookmark':'Bookmark song',keep?'bookmark-check':'bookmark',()=>toggle(item),keep))
    card.append(row,openSong(item))
    const actions=el('div','actions')
    actions.append(action('Add to playlist','list-plus',()=>pick(item)),tool('Edit search','pencil',()=>edit(item)))
    card.append(actions)
    if (override) card.append(button('Back to current song','text',()=>{override=null;flow('home')}))
  }
  function searchForm() {
    const form=el('form')
    const field=input('Song or artist','Song title or artist',searchValue,150,v=>{searchValue=v})
    const submit=action('Search Spotify','spotify',()=>{},'primary')
    submit.type='submit'
    form.onsubmit=e=>{
      e.preventDefault()
      if (!e.isTrusted || busy) return
      const title=field.value.trim()
      if (!title) {field.focus();return}
      override={title,artist:''}
      window.open(spotifySearch(title),'_blank','noopener,noreferrer')
      flow('home')
    }
    const use=action('Use this song','check',()=>{
      if (!field.value.trim()) {field.focus();return}
      override={title:field.value.trim(),artist:''}
      flow('home')
    })
    form.append(field,submit,use)
    card.append(form)
  }
  function empty() {
    const intro=el('div','track')
    intro.append(disc(68),stack('Find a song',popup?'Open a Reel or enter a title.':'No music credit in view.','title'))
    card.append(intro)
    const field=input('Song or artist','Enter a title or artist',searchValue,150,v=>{searchValue=v})
    const form=el('form')
    const use=action('Find song','search',()=>{},'secondary')
    use.type='submit'
    form.onsubmit=e=>{
      e.preventDefault()
      if (!e.isTrusted || busy || !field.value.trim()) {field.focus();return}
      override={title:field.value.trim(),artist:''}
      flow('home')
    }
    form.append(field,use)
    card.append(form)
    if (popup) card.append(action('Open Instagram','instagram','https://www.instagram.com/reels/','light'))
  }
  function savedView() {
    if (!state.saved.length) {
      const intro=el('div','track')
      intro.append(disc(64),stack('No bookmarks yet','Use the bookmark beside a song to keep it here.','title'))
      card.append(intro,action('Find a song','search',()=>edit(null)))
      return
    }
    card.append(el('p','muted','Saved on this device'))
    const rows=el('div','rows')
    for(const item of state.saved) {
      const line=el('div','line')
      line.append(button(item.title,'row',()=>{override=item;flow('home')},disc(34),stack(item.title,item.artist)),
        tool('Remove '+item.title,'bookmark-check',()=>toggle(item),true))
      rows.append(line)
    }
    card.append(rows)
  }
  function chooseTrack(item) {
    selected=item
    lists=[]
    filter=''
    page='lists'
    run(async()=>{lists=await ask('playlists')})
  }
  function matchView() {
    card.append(button('Edit search','query',()=>edit(focusSong),icon('search',16),el('span','',query(focusSong)),icon('pencil',15)))
    if (busy) return
    if (!matches.length && !error) card.append(el('p','muted','No matches. Try a shorter title or another spelling.'))
    const rows=el('div','rows')
    for (const item of matches) {
      const seconds=Math.floor(item.duration/1000)
      const time=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
      const listen=intent==='listen'
      const task=listen ? 'https://open.spotify.com/track/'+item.id : ()=>chooseTrack(item)
      rows.append(button(item.title+' by '+item.artist,'row',task,
        icon('music-2',17),stack(item.title,item.artist),el('span','time',time),icon(listen?'arrow-up-right':'chevron-right',15)))
    }
    card.append(rows)
    if(state.connected) card.append(action('Search on Spotify','spotify',spotifySearch(query(focusSong)),'text'))
  }
  function listView() {
    card.append(stack(selected.title,selected.artist,'picked'))
    if (busy || error && !lists.length) return
    const rows=el('div','rows')
    function redraw() {
      rows.replaceChildren()
      for(const list of lists.filter(p=>p.name.toLowerCase().includes(filter.toLowerCase()))) {
        rows.append(button('Add to '+list.name,'row',()=>{
          run(async()=>{
            await ask('add',{playlist:list.id,track:selected.id})
            destination=list
            page='done'
          })
        },icon('list-music'),stack(list.name,list.public?'Public':'Private'),icon('plus',16)))
      }
      if (!rows.childElementCount) rows.append(el('p','muted',filter?'No matching playlists.':'Create your first playlist below.'))
    }
    if(lists.length>5) card.append(input('Filter playlists','Filter playlists',filter,90,v=>{filter=v;redraw()}))
    redraw()
    card.append(rows,action('New playlist','plus',()=>{newName='Instagram finds';flow('new');shadow.querySelector('input')?.select()}))
  }
  function newList() {
    const field=input('Playlist name','Playlist name',newName,90,v=>{newName=v})
    card.append(stack(selected.title,selected.artist,'picked'),field,el('p','muted','This playlist will be private.'),
      action('Create and add','plus',()=>{
        if(!newName.trim()) {field.focus();return}
        run(async()=>{
          destination=await ask('create',{name:newName})
          lists.unshift(destination)
          filter=''
          page='lists'
          try {await ask('add',{playlist:destination.id,track:selected.id})}
          catch {throw Error('Playlist created. Check it in Spotify before trying to add the song again.')}
          page='done'
        })
      },'primary'))
  }
  function render() {
    const compact=!popup && page==='home' && !opened && (minimized || !detected || narrow.matches)
    host.style.cssText=popup?'display:block':[
      'all:initial!important','position:fixed!important','z-index:2147483646!important',
      state.side+':min(22px, 3vw)!important','bottom:clamp(18px, 10vh, 98px)!important',
      'width:max-content!important','height:auto!important','display:block!important','color-scheme:dark!important'
    ].join(';')
    card.classList.toggle('mini',compact)
    card.replaceChildren()
    if (compact) {
      card.append(button('Open Rifftuck','launcher',()=>{
        minimized=false
        ask('compact',{value:false}).catch(()=>{})
        flow('home')
      },disc(32),detected?stack(detected.title,detected.artist):el('strong','','Find song'),icon('chevron-up',15)))
      return
    }
    card.append(header())
    if (page==='home') song()?track(song()):empty()
    if (page==='edit') searchForm()
    if (page==='saved') savedView()
    if (page==='matches') matchView()
    if (page==='lists') listView()
    if (page==='new') newList()
    if (page==='done') {
      const row=el('div','track')
      row.append(disc(60),stack(selected.title,'Added to '+destination.name,'title'))
      card.append(row,action('Open playlist','spotify','https://open.spotify.com/playlist/'+destination.id,'primary'),
        action('Done','check',()=>flow('home')))
    }
    if (busy || error || message) {
      const note=el('p',error?'status error':'status',busy?'Working…':error||message)
      note.setAttribute('role','status')
      card.append(note)
    }
    if (error && !state.connected && page!=='home') card.append(action('Spotify settings','settings-2',()=>ask('settings')))
  }

  if (popup) {
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
    if (tab?.id) detected=await chrome.tabs.sendMessage(tab.id,{type:'credit'}).catch(()=>null)
  } else {
    function scan() {
      if (!chrome.runtime?.id) {clearInterval(timer);host.remove();return}
      if (document.hidden) return
      const next=riffDetect.current()
      if (same(next,detected)) return
      detected=next
      if (page==='home' && !override && !busy && shadow.activeElement?.tagName!=='INPUT') {
        message=error=''
        render()
      }
    }
    const timer=setInterval(scan,850)
    scan()
    chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
      if (msg.type==='refresh' && sender.id===chrome.runtime.id) sync()
      if (msg.type==='credit' && sender.id===chrome.runtime.id) reply(override||riffDetect.current())
    })
  }
  async function sync() {
    if (busy || !chrome.runtime?.id) return
    const next=await ask('state')
    if (JSON.stringify(state)===JSON.stringify(next)) return
    if (next.compact!==state.compact) {minimized=next.compact;opened=false}
    Object.assign(state,next)
    render()
  }
  if (!popup) narrow.addEventListener('change',()=>{if (page==='home' && !opened) render()})
  window.addEventListener('focus',sync)
  render()
})()
