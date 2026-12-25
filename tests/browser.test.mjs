import {test} from 'node:test'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {mkdtemp,rm,cp,readFile,writeFile,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'

async function launch(t,inspect=false) {
  const root=await mkdtemp(path.join(tmpdir(),'rifftuck-'))
  const extension=inspect?path.join(root,'extension'):path.resolve('extension')
  if(inspect) {
    // Expose the test copy's shadow tree to Playwright locators.
    await cp('extension',extension,{recursive:true})
    const src=await readFile('extension/panel.js','utf8')
    await writeFile(extension+'/panel.js',src.replace("mode:'closed'","mode:'open'"))
  }
  const ctx=await chromium.launchPersistentContext(path.join(root,'profile'),{
    executablePath:process.env.CHROME_BIN,channel:'chromium',headless:true,deviceScaleFactor:2,
    args:['--disable-extensions-except='+extension,'--load-extension='+extension]
  })
  t.after(async()=>{await ctx.close();await rm(root,{recursive:true,force:true})})
  ctx.setDefaultTimeout(5000)
  const sw=ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker')
  const id=new URL(sw.url()).host
  const page=ctx.pages()[0]
  page.on('pageerror',e=>console.log('page error',e.message))
  page.on('console',msg=>{if(msg.type()==='error') console.log(msg.text().slice(0,160))})
  await ctx.route('https://www.instagram.com/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:`
    <style>body{background:#101013;color:white;margin:0}article{height:100vh;display:grid;place-items:center}video{width:320px;height:50vh}a{color:white}</style>
    <main>
      <article><video></video><a href="/reels/audio/1234/">Beach House · Space Song</a></article>
      <article><video></video><a href="/reels/audio/2345/">The Marías • No One Noticed</a></article>
      <article><video></video><a href="/reels/audio/3456/">someone · Original audio</a></article>
    </main>`}))
  await page.goto('https://www.instagram.com/reels/')
  await page.locator('rifftuck-music').waitFor()
  await mkdir('dist',{recursive:true})
  return {sw,id,page,ctx,base:'chrome-extension://'+id+'/'}
}

test('packaged extension reads the active Instagram tab',async t=>{
  const {base,ctx,page,sw}=await launch(t)
  const popup=await ctx.newPage()
  await page.bringToFront()
  await popup.goto(base+'popup.html')
  await popup.locator('rifftuck-music').waitFor()
  await popup.waitForTimeout(300)
  await popup.locator('rifftuck-music').screenshot({path:'dist/toolbar.png'})
  const settings=await ctx.newPage()
  await settings.goto(base+'settings.html')
  assert.equal(await settings.locator('code').textContent(),await sw.evaluate(()=>chrome.identity.getRedirectURL('spotify')))
  console.log(await settings.locator('code').textContent())
  await settings.locator('main').screenshot({path:'dist/settings.png'})
  await settings.selectOption('select','left')
  await page.bringToFront()
  await page.waitForFunction(()=>document.querySelector('rifftuck-music').getBoundingClientRect().left<35)
  await page.locator('rifftuck-music').screenshot({path:'dist/panel.png'})
})

test('scrolling, compact preference, bookmark, manual search and native Spotify menu',async t=>{
  const {page,ctx,base}=await launch(t,true)
  const panel=page.locator('rifftuck-music')
  const click=name=>panel.getByRole('button',{name,exact:true}).click()
  assert.equal(await panel.getByRole('link').getAttribute('href'),'https://open.spotify.com/search/Space%20Song%20Beach%20House')
  await click('Bookmark song')
  await panel.getByText('Saved to bookmarks').waitFor()
  await page.evaluate(()=>scrollTo(0,innerHeight))
  await panel.getByText('No One Noticed').waitFor()
  await click('Minimize')
  await page.reload()
  await panel.getByRole('button',{name:'Open Rifftuck'}).waitFor()
  await panel.screenshot({path:'dist/compact.png'})
  await click('Open Rifftuck')
  await click('Bookmarks')
  await click('Space Song')
  await ctx.route('https://open.spotify.com/**',route=>route.fulfill({contentType:'text/html',body:`
    <main><div data-testid="tracklist-row"><a href="/track/1">Space Song</a>
    <a href="/artist/1">Beach House</a>
    <button data-testid="more-button" onclick="document.querySelector('nav').hidden=false">More</button>
    <nav hidden>Add to playlist</nav></div></main>`}))
  // Chrome can start a tabs.create navigation before Playwright attaches routing.
  // Defer only the test navigation until the page has been intercepted.
  await ctx.serviceWorkers()[0].evaluate(()=>{
    const create=chrome.tabs.create.bind(chrome.tabs)
    chrome.tabs.create=({url})=>{globalThis.target=url;return create({url:'about:blank'})}
  })

  const newTab=ctx.waitForEvent('page')
  await click('Add to playlist')
  const player=await newTab
  await player.goto(await ctx.serviceWorkers()[0].evaluate(()=>target))
  await player.waitForURL('https://open.spotify.com/search/Space%20Song%20Beach%20House/tracks')
  await player.locator('nav').waitFor()
  await player.reload()
  await player.waitForTimeout(400)
  assert.equal(await player.locator('nav').isVisible(),false)
  await page.bringToFront()
  await click('Back to current song')
  await page.evaluate(()=>scrollTo(0,2*innerHeight))
  await panel.getByText('Find a song').waitFor()
  await panel.locator('input').fill('R&B / Live')
  await click('Find song')
  assert.equal(await panel.getByRole('link').getAttribute('href'),'https://open.spotify.com/search/R%26B%20%2F%20Live')
  await click('Edit search')
  await panel.locator('input').fill('Halo')
  await click('Use this song')
  await panel.getByText('Halo',{exact:true}).waitFor()
})

test('connected playlist confirmation and private creation with a stubbed Spotify API',async t=>{
  const {sw,page}=await launch(t,true)
  await sw.evaluate(async()=>{
    await chrome.storage.local.set({auth:{token:'test',expires:Date.now()+3600000}})
    globalThis.calls=[]
    globalThis.fetch=async(url,options)=>{
      const path=new URL(url).pathname
      const body=options.body?JSON.parse(options.body):null
      calls.push({path,body})
      if (path==='/v1/search') return Response.json({tracks:{items:[
        {name:'Space Song',id:'a'.repeat(22),artists:[{name:'Beach House'}],duration_ms:320000},
        {name:'Space Song (Live)',id:'b'.repeat(22),artists:[{name:'Beach House'}],duration_ms:331000}
      ]}})
      if(path==='/v1/me') return Response.json({id:'user'})
      if(path==='/v1/me/playlists' && !body) return Response.json({items:[
        {id:'c'.repeat(22),name:'Late night',owner:{id:'user'}},
        {id:'x'.repeat(22),name:'Someone else',owner:{id:'other'}}]})
      if(path==='/v1/me/playlists' && body) return Response.json({id:'d'.repeat(22),name:body.name})
      if(path.endsWith('/items')) return Response.json({snapshot_id:'ok'})
      throw Error('Unexpected path')
    }
  })
  await page.reload()
  const panel=page.locator('rifftuck-music')
  const click=name=>panel.getByRole('button',{name,exact:true}).click()
  await click('Open in Spotify')
  const song=panel.getByRole('link',{name:'Space Song by Beach House'})
  assert.equal(await song.getAttribute('href'),'https://open.spotify.com/track/'+'a'.repeat(22))
  await click('Back')
  await click('Add to playlist')
  await click('Space Song by Beach House')
  await panel.getByText('Late night').waitFor()
  await panel.screenshot({path:'dist/playlists.png'})
  assert.equal(await panel.getByText('Someone else').count(),0)
  assert.equal(await sw.evaluate(()=>calls.some(c=>c.body)),false)
  await click('Add to Late night')
  await panel.getByText('Added to Late night').waitFor()
  await click('Done')
  await click('Add to playlist')
  await click('Space Song (Live) by Beach House')
  await click('New playlist')
  await click('Create and add')
  await panel.getByText('Added to Instagram finds').waitFor()
  assert.deepEqual(await sw.evaluate(()=>calls.filter(c=>c.body)),[
    {path:'/v1/playlists/'+'c'.repeat(22)+'/items',body:{uris:['spotify:track:'+'a'.repeat(22)]}},
    {path:'/v1/me/playlists',body:{name:'Instagram finds',public:false}},
    {path:'/v1/playlists/'+'d'.repeat(22)+'/items',body:{uris:['spotify:track:'+'b'.repeat(22)]}}
  ])
})

test('OAuth checks state, uses PKCE, refreshes tokens and disconnects locally',async t=>{
  const {ctx,base,sw}=await launch(t,true)
  const options=await ctx.newPage()
  await options.goto(base+'settings.html')
  const client='1234567890abcdef'.repeat(2)
  await options.locator('summary').click()
  await options.locator('input').fill(client)
  await sw.evaluate(()=>{
    globalThis.refuse=true
    globalThis.exchanges=[]
    chrome.identity.launchWebAuthFlow=async({url})=>{
      const p=new URL(url).searchParams
      globalThis.challenge=p.get('code_challenge')
      return p.get('redirect_uri')+'?code=example&state='+(refuse?'invalid':p.get('state'))
    }
    globalThis.fetch=async(url,opts)=>{
      if(url.includes('accounts.spotify.com')){
        exchanges.push(Object.fromEntries(opts.body))
        return Response.json({access_token:'dummy',refresh_token:'refresh',expires_in:exchanges.length===1?1:3600})
      }
      return Response.json({tracks:{items:[]}})
    }
  })
  await options.locator('#connect').click()
  await options.getByText('Spotify did not authorize this connection.').waitFor()
  assert.equal(await sw.evaluate(()=>exchanges.length),0)
  await sw.evaluate(()=>{globalThis.refuse=false})
  await options.locator('#connect').click()
  await options.locator('#connected').waitFor()
  const pkce=await sw.evaluate(async()=>{
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(exchanges[0].code_verifier))
    return btoa(String.fromCharCode(...new Uint8Array(hash))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')===challenge
  })
  assert.equal(pkce,true)
  const exposed=await options.evaluate(async()=>{
    await chrome.runtime.sendMessage({type:'search',query:'test'})
    return chrome.runtime.sendMessage({type:'state'})
  })
  assert.equal(exposed.data.auth,undefined)
  assert.deepEqual(await sw.evaluate(()=>exchanges[1]),{client_id:client,grant_type:'refresh_token',refresh_token:'refresh'})
  await options.locator('#disconnect').click()
  await options.getByText('Disconnected on this device.').waitFor()
  assert.deepEqual(await sw.evaluate(()=>chrome.storage.local.get('auth')),{})
})

test('compact card and original audio in a narrow window',async t=>{
  const {page}=await launch(t,true)
  await page.setViewportSize({width:360,height:620})
  const panel=page.locator('rifftuck-music')
  await panel.getByRole('button',{name:'Open Rifftuck'}).waitFor()
  await panel.getByText('Space Song').waitFor()
  await page.evaluate(()=>{
    const link=document.querySelector('article a')
    link.textContent="Bare Up•Can't Stop"
    const dialog=document.createElement('div')
    dialog.setAttribute('role','dialog')
    dialog.textContent='Log in'
    document.body.append(dialog)
  })
  await panel.getByText("Can't Stop").waitFor()
  await panel.getByRole('button',{name:'Open Rifftuck'}).click()
  const rect=await panel.boundingBox()
  assert.ok(rect.x>=0 && rect.x+rect.width<=360 && rect.y>=0)
  await page.evaluate(()=>scrollTo(0,2*innerHeight))
  await panel.getByText('No music credit in view.').waitFor()
})
