import {site,authenticate} from './session.mjs'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'

const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',headless:true})
try{
  const page=await browser.newPage({viewport:{width:1200,height:850}})
  await authenticate(page)
  const root=site
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.setDefaultTimeout(15000)
  let gets=0,patches=0,fail=false
  const rows=Array.from({length:30},(_,i)=>({id:i+1,title:'Lesson '+(i+1),duration:120,complete:false,video_id:'fixture'}))
  const modules=[20,30].map(end=>({end,title:'Module '+end,description:'Practice',objectives:'Review',milestone:'Create an example'}))
  const course={id:9123,title:'Browser fixture',channel:'CourseForge',thumbnail:'',skipped:0,lessons:rows,roadmap:{modules,revision:1},pending:20,exercises:[],status:'In progress'}
  // All data requests are intercepted. No real course or provider is touched.
  await page.route('**/api/**',async route=>{
    const req=route.request(),path=new URL(req.url()).pathname
    if(path==='/api/ai')return route.fulfill({json:{active:'groq',configured:[],verified:[],models:{}}})
    if(req.method()==='PATCH'&&path.includes('/lessons/')){
      patches++
      const reject=fail
      await delay(800)
      if(reject)return route.fulfill({status:500,json:{detail:'Test save failure'}})
      rows[Number(path.split('/').at(-1))-1].complete=req.postDataJSON().complete
      return route.fulfill({json:req.postDataJSON()})
    }
    if(req.method()!=='GET')return route.abort()
    gets++
    if(path==='/api/courses/insights')return route.fulfill({json:{
      courses:[{...course,done:rows.filter(l=>l.complete).length,total:30,passed:0,checkpoints:2,
        step:'learn/1',position:1,checkpoint:20,milestone:'Create an example'}],
      seconds:0,events:[],nodes:[],edges:[],goal:null
    }})
    if(path==='/api/courses')return route.fulfill({json:[{...course,done:rows.filter(l=>l.complete).length,total:30,passed:0,checkpoints:2,seconds:3600}]})
    if(path==='/api/courses/9123')return route.fulfill({json:course})
    return route.fulfill({status:404,json:{detail:'Course not found.'}})
  })
  await page.goto(root)
  await page.locator('.card').click()
  await page.waitForURL('**/courses/9123')
  const summary=page.locator('details.module summary').first()
  await summary.click()
  const box=n=>page.getByRole('checkbox',{name:'Complete Lesson '+n,exact:true})
  await box(11).evaluate(el=>el.scrollIntoView({block:'center'}))
  await delay(350)
  const scroll=()=>page.evaluate(()=>window.scrollY)
  const start=await scroll(),initial=gets
  await box(11).click()
  assert.ok(await box(11).isChecked())
  assert.ok(await box(12).isEnabled())
  assert.equal(await page.locator('progress').first().getAttribute('value'),'1')
  assert.equal(await scroll(),start)
  await page.waitForFunction(()=>!document.querySelector('[aria-busy=true]'))
  assert.equal(gets,initial)
  assert.equal(patches,1)
  assert.equal(await scroll(),start)
  console.log('Immediate update, stable scroll, one PATCH and no refetch')
  fail=true
  await box(12).click()
  assert.ok(await box(12).isChecked())
  await page.getByText(/Progress was not saved/).waitFor()
  await page.waitForFunction(()=>!document.querySelector('[aria-busy=true]'))
  assert.ok(!await box(12).isChecked())
  assert.ok(await box(11).isChecked())
  fail=false
  await page.getByRole('button',{name:'Retry',exact:true}).click()
  await page.waitForFunction(()=>!document.querySelector('[aria-busy=true]'))
  assert.ok(await box(12).isChecked())
  console.log('Failure rollback and retry passed')
  const countBefore = patches
  await box(13).click()
  await box(14).click()
  assert.ok(await box(13).isChecked() && await box(14).isChecked())
  await page.waitForFunction(()=>!document.querySelector('[aria-busy=true]'))
  assert.equal(patches,countBefore+2)
  assert.ok(rows[12].complete && rows[13].complete)
  assert.equal(await page.locator('progress').first().getAttribute('value'),'4')
  assert.equal(gets,initial)
  console.log('Rapid lesson changes persisted in order')
  await page.getByLabel('Toggle theme').click()
  await page.reload()
  await box(11).waitFor()
  assert.ok(await box(11).isChecked())
  assert.ok(await page.locator('html').evaluate(el=>el.classList.contains('dark')))
  await page.locator('#lesson-11 a').first().click()
  await page.waitForURL('**/learn/11')
  await page.reload()
  await page.getByText('Watch on YouTube').waitFor()
  await page.goBack()
  await box(11).waitFor()
  await page.goForward()
  await page.getByText('Watch on YouTube').waitFor()
  console.log('Reload, module, theme, back and forward passed')
  await page.goto(root+'/courses/9123/learn/21')
  await page.getByText(/unlock this lesson/).waitFor()
  await page.goto(root+'/courses/9123/exercise/20')
  await page.getByRole('button',{name:'Generate exercise'}).waitFor()
  await page.setViewportSize({width:375,height:812})
  for(const path of ['dashboard','analytics','settings','courses','courses/9123']){
    await page.goto(root+'/'+path)
    await page.locator('main h1').waitFor()
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path)
  }
  await page.goto(root+'/courses/999')
  await page.getByText('Course not found.').waitFor()
  await page.goto(root+'/courses')
  await page.getByRole('button',{name:/In progress/}).click()
  await page.waitForURL('**/courses?status=In%20progress')
  await page.reload()
  await page.locator('.tabs button[aria-pressed=true]').filter({hasText:'In progress'}).waitFor()
  assert.deepEqual(errors,[])
  console.log('Locked routes, exercise, mobile widths, invalid ID and console checks passed')
}finally{await browser.close()}