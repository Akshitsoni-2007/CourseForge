import {getMigrations} from "better-auth/db/migration"
import {auth,pool} from "./lib/auth"
async function run(){
  if(!process.env.AUTH_DATABASE_URL)throw Error('Missing AUTH_DATABASE_URL')
  const m=await getMigrations(auth.options)
  console.log('New authentication tables',m.toBeCreated.map(t=>t.table))
  if(m.toBeAdded.length)throw Error("Review changes to existing auth tables first")
  await m.runMigrations()
}
run().finally(()=>pool.end())