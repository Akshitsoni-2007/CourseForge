import {site,authenticate} from './session.mjs'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'

const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome'})
const page=await browser.newPage({viewport:{width:1280,height:900}})
await authenticate(page)
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.setDefaultTimeout(8000)
const courses=[{id:'c1',kind:'Course',name:'Python',status:'Planned'}]
let graph={nodes:[],positions:{},edges:[],revision:0,courses}
const button=name=>page.getByRole('button',{name,exact:true})
const save=async action=>{
  const done=page.waitForResponse(r=>r.request().method()==='PUT')
  await action()
  await done
  await page.locator('.kgPanel:enabled').waitFor()
}
try{
  await page.route('**/api/**',async route=>{
    const req=route.request()
    if(req.url().includes('/api/ai'))return route.fulfill({json:{active:'groq',models:{},configured:[]}})
    if(req.method()==='PUT'){
      graph={...req.postDataJSON(),courses,revision:graph.revision+1}
      return route.fulfill({json:{revision:graph.revision}})
    }
    if(req.method()==='POST')return route.fulfill({json:{topics:{skills:['Loops'],prerequisites:['Algebra'],subjects:['Programming'],concepts:[]},cached:true}})
    return route.fulfill({json:graph})
  })
  await page.goto(site+'/knowledge',{timeout:45000})
  await button('Analyze course').click()
  await save(()=>button('Add to graph').click())
  await page.locator('.kgDot.Skill').first().waitFor()
  await page.locator('.react-flow__edge').first().waitFor()
  assert.equal(graph.nodes.length,3)
  await button('Skill profile').click()
  await save(()=>page.getByLabel('Proficiency for Algebra').selectOption('3'))
  await button('Skill profile').click()
  const dot=page.locator('.kgDot.Course i')
  const box=await dot.boundingBox()
  const x=box.x+box.width/2,y=box.y+box.height/2
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+40,y+40,{steps:10})
  await page.mouse.up()
  assert.equal(graph.revision,2,'Dragging must not save positions')
  assert.equal(await page.locator('.react-flow__node.draggable').count(),0)
  await save(()=>button('Reset layout').click())
  const first=graph.positions
  assert.equal(Object.keys(first).length,4)
  await save(()=>button('Reset layout').click())
  assert.notDeepEqual(graph.positions,first)
  const points=Object.values(graph.positions)
  for(const [i,[x,y]] of points.entries()){
    for(const [u,v] of points.slice(i+1))assert.ok(Math.abs(x-u)>=164||Math.abs(y-v)>=120)
  }
  await page.reload()
  await dot.waitFor()
  await page.locator('.kgDot.Course').evaluate((el,p)=>{
    const matrix=new DOMMatrix(getComputedStyle(el.parentElement).transform)
    if(Math.abs(matrix.e-p[0])>.01||Math.abs(matrix.f-p[1])>.01)throw Error('Position was not restored')
  },graph.positions.c1)
  assert.equal(graph.nodes.find(n=>n.name==='Algebra').level,3)
  await button('Add node').click()
  await page.locator('input[name=name]').fill('Math')
  await page.getByLabel('Node type').selectOption('Skill')
  await save(()=>button('Create node').click())
  await page.locator('summary').click()
  page.on('dialog',d=>d.accept())
  await save(()=>button('Merge into selected').click())
  assert.equal(graph.nodes.length,3)
  await page.getByPlaceholder('Find a node').fill('Algebra')
  await page.locator('.kgResults button').first().click()
  await button('Global').click()
  await save(()=>page.getByLabel('Relationship',{exact:true}).first().selectOption('includes'))
  await page.locator('.kgPanel:enabled').waitFor()
  assert.ok(graph.edges.some(e=>e.relation==='includes'))
  await page.locator('summary').click()
  const deleted=graph.nodes.find(n=>n.name==='Algebra').id
  await save(()=>button('Delete node').click())
  assert.equal(graph.nodes.length,2)
  assert.ok(!graph.edges.some(e=>e.target===deleted||e.source===deleted))
  await page.setViewportSize({width:375,height:800})
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  assert.deepEqual(errors,[])
  console.log('Knowledge checks passed')
}catch(e){
  console.log(errors,(await page.locator('body').innerText()).slice(0,900))
  throw e
}finally{await browser.close()}