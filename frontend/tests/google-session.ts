import {betterAuth} from 'better-auth'
import {testUtils} from 'better-auth/plugins'
import {auth,pool} from '../lib/auth'
import {randomUUID} from 'node:crypto'

async function run(){
  const url=new URL(process.env.AUTH_DATABASE_URL!)
  if(url.hostname!=='127.0.0.1'||!/^\/cf_test_[a-f0-9]{12}$/.test(url.pathname))throw Error('Disposable local database required')
  const instance=betterAuth({...auth.options,plugins:[testUtils()]})
  const {test}=await instance.$context
  const email=process.argv[2]
  const existing=await pool.query('SELECT id FROM public."user" WHERE email=$1',[email])
  let user=existing.rows[0]
  if(!user){
    user=await test.saveUser(test.createUser({email,emailVerified:true,name:'Tester'}))
    await pool.query(`INSERT INTO public.account (id,"userId","providerId","accountId","createdAt","updatedAt")
      VALUES ($1,$2,'google',$3,now(),now())`,[randomUUID(),user.id,randomUUID()])
  }
  const {cookies}=await test.login({userId:user.id})
  process.stdout.write(JSON.stringify(Object.fromEntries(cookies.map(c=>[c.name,c.value]))))
}
run().finally(()=>pool.end()).then(()=>process.exit(0))