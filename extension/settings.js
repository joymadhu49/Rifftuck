const get = id=>document.getElementById(id)
const notice = text=>get('notice').textContent=text
async function request(type,data={}) {
  const result=await chrome.runtime.sendMessage({type,...data})
  if (result.error) throw Error(result.error)
  return result.data
}
async function update() {
  const state=await request('state')
  if(state.connected) get('advanced').open=true
  get('setup').hidden=state.connected
  get('connected').hidden=!state.connected
  get('side').value=state.side
  get('client').value=state.clientId
}
get('redirect').textContent=chrome.identity.getRedirectURL('spotify')
get('copy').onclick=async()=>{
  try {
    await navigator.clipboard.writeText(get('redirect').textContent)
    get('copy').textContent='Copied'
    setTimeout(()=>get('copy').textContent='Copy',1500)
  } catch {notice('Select the address and copy it manually.')}
}
get('side').onchange=()=>request('position',{side:get('side').value})
get('disconnect').onclick=async()=>{
  await request('disconnect')
  await update()
  notice('Disconnected on this device.')
}
document.querySelector('form').onsubmit=async event=>{
  event.preventDefault()
  get('connect').disabled=true
  notice('Waiting for Spotify…')
  try {
    await request('connect',{clientId:get('client').value.trim()})
    await update()
    notice('You can return to Instagram.')
  } catch(err) {notice(err.message)}
  finally {get('connect').disabled=false}
}
update()
