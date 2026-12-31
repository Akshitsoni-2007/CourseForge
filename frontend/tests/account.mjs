import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {site,authenticate} from './session.mjs'
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage({viewport:{width:375,height:810}})
  page.setDefaultTimeout(10000)
  await page.goto(site+'/courses')
  await page.getByRole('heading',{name:'Login'}).waitFor()
  async function checkVisibility(){
    const field=page.getByLabel('Password',{exact:true})
    assert.equal(await field.getAttribute('type'),'password')
    await field.fill('sample-only')
    await page.getByRole('button',{name:'Show password'}).click()
    assert.equal(await field.getAttribute('type'),'text')
    await page.getByRole('button',{name:'Hide password'}).click()
    assert.equal(await field.getAttribute('type'),'password')
    assert.equal(await field.inputValue(),'sample-only')
  }
  await checkVisibility()
  await page.getByRole('button',{name:'Create account'}).click()
  await page.getByLabel('Name',{exact:true}).waitFor()
  await checkVisibility()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await authenticate(page)
  await page.goto(site+'/account')
  await page.getByLabel('Display name').fill('Updated profile')
  await page.getByRole('button',{name:'Save',exact:true}).click()
  await page.getByText('Name saved.').waitFor()
  await page.reload()
  await page.getByLabel('Display name').waitFor()
  assert.equal(await page.getByLabel('Display name').inputValue(),'Updated profile')
  console.log('Signed-out gate and account editing passed')
}finally{await browser.close()}