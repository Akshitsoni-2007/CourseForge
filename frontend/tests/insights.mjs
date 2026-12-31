import {site,authenticate} from './session.mjs'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  await authenticate(page)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  const root=site
  for(const path of ['/dashboard','/analytics']){
    await page.goto(root+path)
    await page.locator('.insMetrics').waitFor()
    console.log(path,'real API loaded')
  }
  const row={id:1,title:'Practice',status:'In progress',step:'exercise/5',checkpoint:5,milestone:'Write a program',total:6,done:5,passed:0,checkpoints:1}
  const report={courses:[row,{...row,id:2,title:'Intro',status:'Planned'}],goal:null,seconds:7200,
    edges:[{source:'c1',target:'n1',relation:'requires'},{source:'c2',target:'n1',relation:'covers'}],
    nodes:[{id:'n1',kind:'Skill',name:'Python',level:0}],
    events:Array.from({length:16},(_,i)=>({at:Math.floor(Date.now()/1000)-i*86400,kind:i===3?'exercise':'lesson',seconds:300,course_id:1}))}
  await page.route('**/api/courses/insights**',r=>{
    if(r.request().method()==='PUT')report.goal=r.request().postDataJSON().target
    return r.fulfill({json:report})
  })
  await page.goto(root+'/dashboard')
  assert.equal(await page.locator('.insResume').getAttribute('href'),'/courses/1/exercise/5')
  await page.getByText('Covers Python').waitFor()
  await page.getByText('Set goal').click()
  await page.getByLabel('Weekly target').fill('12')
  await page.getByRole('button',{name:'Save',exact:true}).click()
  await page.locator('.insGoal>strong').filter({hasText:'/ 12'}).waitFor()
  await page.goto(root+'/analytics')
  await page.getByText(/16 day streak/).waitFor()
  for(const width of [1280,375]){
    await page.setViewportSize({width,height:850})
    const aligned=await page.locator('.insHeat').evaluate(grid=>{
      const weeks=Array.from(grid.children,w=>Array.from(w.querySelectorAll('i'),cell=>cell.getBoundingClientRect()))
      return weeks.length===53&&weeks[0].length===7&&weeks.every(week=>week.every((cell,i)=>
        Math.abs(cell.top-weeks[0][i].top)<1&&Math.abs(cell.width-weeks[0][0].width)<1&&
        Math.abs(cell.width-cell.height)<1))
    })
    assert.ok(aligned,'Heatmap alignment at '+width)
    for(const [name,n] of [['7 days',7],['30 days',30],['12 months',12]]){
      await page.getByText(name,{exact:true}).click()
      assert.equal(await page.locator('.insPlot>div').count(),n)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    }
  }
  assert.deepEqual(errors,[])
  console.log('Analytics and dashboard passed')
}finally{await browser.close()}