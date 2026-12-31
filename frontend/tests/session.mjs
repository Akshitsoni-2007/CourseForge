export const site='http://127.0.0.1:3107'
export async function authenticate(page){
  if(!process.env.CF_TEST_SESSION)throw Error('Run backend/check_auth.py --browser against the test database')
  const cookies=JSON.parse(process.env.CF_TEST_SESSION)
  await page.context().addCookies(Object.entries(cookies).map(([name,value])=>({name,value,url:site,httpOnly:true})))
}