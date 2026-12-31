import {site,authenticate} from './session.mjs'
import {chromium} from 'playwright-core'
const browser=await chromium.launch({channel:'chrome'})
const page=await browser.newPage()
await authenticate(page)
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
try{
await page.goto(site+'/courses')
const search=page.getByLabel('Search courses')
await page.getByRole('button',{name:'Import playlist'}).click()
await page.getByRole('dialog').waitFor()
await page.keyboard.press('Escape')
await page.getByLabel('Grid view').click()
await page.locator('.shelves').waitFor({state:'attached'})
await page.getByLabel('List view').click()
await page.locator('.catalogList').waitFor({state:'attached'})
await search.fill('unmatched-query-674539123')
await page.getByText('No matching courses').waitFor()
await page.getByText('Clear filters').click()
await page.getByLabel('Compact navigation').click()
await page.reload()
await page.locator('.studio.compact').waitFor()
await page.getByLabel('Compact navigation').click()
for(const path of ['courses','dashboard','analytics','knowledge','settings']){
 await page.goto(site+'/'+path)
 await page.locator('main h1').first().waitFor({timeout:10000})
 for(const mode of ['dark','light']){
 await page.getByLabel('Toggle theme').click()
 for(const width of [1440,1024,961,820,390,320]){
 await page.setViewportSize({width,height:900})
 const result=await page.evaluate(()=>{
 const rect=s=>document.querySelector(s)?.getBoundingClientRect()
 const hits=[...document.querySelectorAll('main,header,nav,.insCard,.kgPanel,.libraryTitle,.importBand,.insMetrics,.kgBar,.settingsBox,.tile,.navPages')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.className)
 const brand=rect('.brand strong span'),toggle=rect('.railToggle')
 return [document.documentElement.scrollWidth-innerWidth,hits,brand.right>toggle.left&&toggle.width&&brand.bottom>toggle.top?'overlap':'',Math.round(rect('main').width)]
 })
 if(result[0]||result[1].length||result[2])errors.push([path,mode,width,result])
 }
 }
}
if(errors.length)throw Error(JSON.stringify(errors))
console.log('Search, compact sidebar and light/dark layouts passed at six widths')
}finally{await browser.close()}