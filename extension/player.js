// Spotify handles its own account and menus. Never read cookies or account data.
;(async () => {
  const path = location.pathname
  const {data: song} = await chrome.runtime.sendMessage({type:'playlistMenu'})
  if (!song?.artist) return
  const normalize = text => text.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase()
  const deadline = performance.now()+10000
  const cancel = new AbortController()
  const stop = () => cancel.abort()
  for (const event of ['pointerdown','keydown','wheel','pagehide']) {
    window.addEventListener(event,stop,{capture:true,once:true,signal:cancel.signal})
  }
  try {
    while (!cancel.signal.aborted && location.pathname===path && performance.now()<deadline) {
      // Leave ambiguous matches, modals and manual searches to the listener.
      if ([...document.querySelectorAll('[role="dialog"][aria-modal="true"],[role="menu"]')].some(el=>el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}) && el.getBoundingClientRect().height>0)) return
      for (const row of document.querySelectorAll('main [data-testid="tracklist-row"]')) {
        const title = row.querySelector('a[href^="/track/"]')
        const artist = [...row.querySelectorAll('a[href^="/artist/"]')].map(a=>a.innerText).join(', ')
        if (!title || normalize(title.innerText)!==normalize(song.title) ||
            normalize(artist)!==normalize(song.artist)) continue
        const more = row.querySelector('button[data-testid="more-button"]')
        const rect = row.getBoundingClientRect()
        if (more && !more.disabled && rect.height>0 && rect.top>=0 && rect.bottom<=innerHeight) {
          // Only open More options. The user chooses the playlist inside Spotify.
          more.click()
          return
        }
      }
      await new Promise(resolve=>setTimeout(resolve,250))
    }
  } finally { stop() }
})()
