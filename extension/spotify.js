const local = chrome.storage.local
const redirect = chrome.identity.getRedirectURL('spotify')
const base64 = data => btoa(String.fromCharCode(...new Uint8Array(data)))
  .replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
const random = () => base64(crypto.getRandomValues(new Uint8Array(48)))
let generation = 0
let refreshing

export async function disconnect() {
  generation++
  refreshing = null
  await local.remove('auth')
}

async function exchange(clientId, params, version) {
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method:'POST', body:new URLSearchParams({client_id:clientId,...params}),
    credentials:'omit', redirect:'error', signal:AbortSignal.timeout(15000)
  })
  if (version !== generation) throw Error('Connection changed. Try again.')
  if (!response.ok) {
    if (response.status === 400 || response.status === 401) await disconnect()
    throw Error('Connect Spotify again. Check the Client ID and redirect address.')
  }
  const data = await response.json()
  const refresh = data.refresh_token || params.refresh_token
  if (!data.access_token || !refresh || version !== generation) throw Error('Please reconnect Spotify.')
  const auth = {clientId,refresh,token:data.access_token,expires:Date.now()+data.expires_in*1000}
  await local.set({auth,clientId})
  return auth
}

export async function connect(clientId) {
  if (!/^[a-f\d]{32}$/i.test(clientId)) throw Error('Enter the 32 character Client ID from Spotify.')
  const version = ++generation
  const verifier = random(), state = random()
  const challenge = base64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)))
  const query = new URLSearchParams({
    client_id:clientId, response_type:'code', redirect_uri:redirect,
    code_challenge_method:'S256', code_challenge:challenge, state,
    scope:'playlist-read-private playlist-modify-private playlist-modify-public'
  })
  let result
  try {
    result = new URL(await chrome.identity.launchWebAuthFlow({
      url:'https://accounts.spotify.com/authorize?'+query,interactive:true
    }))
  } catch {
    throw Error('Connection closed. Check your Spotify app settings and try again.')
  }
  const code = result.searchParams.get('code')
  if (result.origin+result.pathname !== redirect || result.searchParams.get('state') !== state || !code)
    throw Error('Spotify did not authorize this connection.')
  await exchange(clientId,{grant_type:'authorization_code',code,redirect_uri:redirect,code_verifier:verifier},version)
}

async function api(path,body,retry=true) {
  let {auth} = await local.get('auth')
  if (!auth) throw Error('Connect Spotify in settings to use playlists.')
  if (auth.expires < Date.now()+60000 || !retry) {
    refreshing ??= exchange(auth.clientId,{grant_type:'refresh_token',refresh_token:auth.refresh},generation)
      .finally(()=>{refreshing = null})
    auth = await refreshing
  }
  const response = await fetch('https://api.spotify.com/v1/'+path,{
    headers:{Authorization:'Bearer '+auth.token, ...(body && {'Content-Type':'application/json'})},
    method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
    signal:AbortSignal.timeout(15000),credentials:'omit',redirect:'error'
  })
  if (response.status === 401 && retry) return api(path,body,false)
  if (response.status === 401) { await disconnect(); throw Error('Your connection expired. Reconnect Spotify in settings.') }
  if (response.status === 403) throw Error('Spotify denied access. Check your app permissions and account.')
  if (response.status === 429) throw Error('Spotify is busy. Try again later.')
  if (!response.ok) throw Error('Spotify could not complete this request. Try again.')
  return response.json()
}

function valid(id) {return typeof id === 'string' && /^[a-zA-Z0-9]{22}$/.test(id)}
export async function search(query) {
  if (typeof query !== 'string' || !query.trim() || query.length > 265) throw Error('Enter a song or artist.')
  const data = await api('search?'+new URLSearchParams({q:query,type:'track',limit:6}))
  return data.tracks.items.filter(t=>valid(t?.id)).map(t=>({
    id:t.id,title:t.name,artist:t.artists.map(a=>a.name).join(', '),duration:t.duration_ms
  }))
}

export async function playlists() {
  const profile = await api('me')
  if (!profile.id) throw Error('Unable to load your Spotify account.')
  const lists = []
  for (let offset=0;offset<10000;offset+=50) {
    const page = await api('me/playlists?limit=50&offset='+offset)
    for (const item of page.items) {
      if (valid(item?.id) && item.owner?.id===profile.id)
        lists.push({name:item.name,id:item.id,public:item.public===true})
    }
    if (!page.next || !page.items.length) break
  }
  return lists
}

export async function create(name) {
  if (typeof name !== 'string' || !name.trim() || name.length > 90) throw Error('Enter a playlist name.')
  const item = await api('me/playlists',{name:name.trim(),public:false})
  if (!valid(item.id)) throw Error('Check your new playlist in Spotify.')
  return {id:item.id,name:item.name,public:false}
}

const adding = new Set()
export async function add(playlist,track) {
  if (!valid(playlist) || !valid(track)) throw Error('Choose a track and playlist.')
  const key = playlist+track
  if (adding.has(key)) throw Error('This song is already being added.')
  adding.add(key)
  try {
    await api('playlists/'+playlist+'/items',{uris:['spotify:track:'+track]})
  } finally { adding.delete(key) }
}
