import * as spotify from './spotify.js'

const local = chrome.storage.local
const trusted = local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})
const cleanSong = song => {
  if (!song || typeof song.title!=='string' || typeof song.artist!=='string' ||
    !song.title.trim() || song.title.length>150 || song.artist.length>110) throw Error('Enter a song name.')
  return {title:song.title.trim(),artist:song.artist.trim()}
}
// Only assist a tab opened by the user's Add to playlist click.
// An ordinary Spotify search never receives a song or triggers a menu.
const pendingMenus = new Map()
chrome.tabs.onRemoved.addListener(id=>pendingMenus.delete(id))
async function openPlayer(song) {
  const query = [song.title,song.artist].filter(Boolean).join(' ')
  const url = 'https://open.spotify.com/search/'+encodeURIComponent(query)+'/tracks'
  const tab = await chrome.tabs.create({url})
  if (!song.artist) return
  pendingMenus.set(tab.id,{song,url,expires:Date.now()+20000})
  setTimeout(()=>pendingMenus.delete(tab.id),20000)
}

let writes = Promise.resolve()
async function request(msg,sender) {
  await trusted
  if (sender.id===chrome.runtime.id && sender.origin==='https://open.spotify.com' &&
      sender.frameId===0 && msg.type==='playlistMenu') {
    const pending = pendingMenus.get(sender.tab?.id)
    pendingMenus.delete(sender.tab?.id)
    if (pending && pending.expires>Date.now() && sender.url===pending.url) return pending.song
    return null
  }
  const settings = sender.url === chrome.runtime.getURL('settings.html')
  const extension = sender.url === chrome.runtime.getURL('popup.html') || settings
  if (sender.id !== chrome.runtime.id ||
    (!extension && !['https://www.instagram.com','https://instagram.com'].includes(sender.origin))) throw Error('Unavailable here.')
  if (settings) {
    if (msg.type==='connect') return spotify.connect(msg.clientId)
    if (msg.type==='disconnect') return spotify.disconnect()
  }
  switch(msg.type) {
    case 'state': {
      const {saved=[], auth, clientId='',side='right',compact=false} = await local.get(['saved','auth','clientId','side','compact'])
      return {saved,connected:!!auth,side,compact,...(settings && {clientId})}
    }
    case 'settings': return chrome.runtime.openOptionsPage()
    case 'position': return local.set({side:msg.side==='left'?'left':'right'})
    case 'compact': return local.set({compact:!!msg.value})
    case 'bookmark': {
      const song = cleanSong(msg.song)
      return writes = writes.catch(()=>{}).then(async()=>{
        const {saved=[]} = await local.get('saved')
        const rest = saved.filter(s=>s.title!==song.title || s.artist!==song.artist)
        if (msg.keep) rest.unshift(song)
        if (rest.length>500) throw Error('Your bookmarks are full. Remove one to make space.')
        await local.set({saved:rest})
        return rest
      })
    }
    case 'openPlayer': return openPlayer(cleanSong(msg.song))
    case 'search': return spotify.search(msg.query)
    case 'playlists': return spotify.playlists()
    case 'create': return spotify.create(msg.name)
    case 'add': return spotify.add(msg.playlist,msg.track)
    default: throw Error('Unknown action.')
  }
}

chrome.runtime.onMessage.addListener((msg,sender,send)=>{
  request(msg,sender).then(data=>send({data})).catch(err=>{
    send({error:err.name==='Error'?err.message:'Connection interrupted. Check your connection and try again.'})
  })
  return true
})

// A settings write may finish after focus has already returned to Instagram.
// Broadcast a signal only. No playlist, song or account information is sent.
chrome.storage.onChanged.addListener(async(changes,area)=>{
  if(area!=='local' || !['auth','side','saved','compact'].some(k=>k in changes)) return
  const tabs=await chrome.tabs.query({})
  for(const tab of tabs) {
    if(tab.id!=null) chrome.tabs.sendMessage(tab.id,{type:'refresh'}).catch(()=>{})
  }
})
