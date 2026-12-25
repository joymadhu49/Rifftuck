import {chromium} from 'playwright'
import path from 'node:path'
const ext=path.resolve('extension')
const ctx=await chromium.launchPersistentContext('',{
  headless:true,channel:'chromium',executablePath:process.env.CHROME_BIN,
  args:['--disable-extensions-except='+ext,'--load-extension='+ext]
})
const page=ctx.pages()[0]
page.on('console',m=>{if(m.text().includes('chrome-extension:'))console.log(m.text().slice(0,200))})
try {
for (const id of process.argv.slice(2)) {
if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw Error("Invalid reel ID")
await page.goto('https://www.instagram.com/reel/'+id+'/',{waitUntil:'domcontentloaded',timeout:18000})
await page.waitForTimeout(3200)
const close=page.locator('[role="dialog"] svg[aria-label="Close"]').first()
if(await close.isVisible()) await close.click()
await page.waitForTimeout(1400)
console.log(id,await page.evaluate(()=>({
  login:location.pathname.startsWith('/accounts/login'),dialogs:document.querySelectorAll('[role=dialog]').length,
  videos:document.querySelectorAll('video').length,articles:document.querySelectorAll('article').length,
  credits:[...document.querySelectorAll('a[href*="/audio/"]')].slice(0,3).map(n=>[n.innerText,n.getAttribute('aria-label'),n.closest('article')!==null]),
  panel:document.querySelector('rifftuck-music')?.getBoundingClientRect().toJSON()
})))
await page.screenshot({path:'dist/check-'+id+'.png'})
}
} finally {await ctx.close()}
