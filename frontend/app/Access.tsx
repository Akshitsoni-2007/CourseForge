'use client'
import {createAuthClient} from 'better-auth/react'
import {useState} from 'react'
import {Button} from './components/ui/button'
import {BookOpen} from 'lucide-react'

export const client=createAuthClient()
export default function Access({google}:{google:boolean}){
  const [pending,set]=useState(false)
  const [error,warn]=useState('')
  async function login(){
    set(true)
    warn('')
    try{
      const result=await client.signIn.social({provider:'google',callbackURL:'/courses',errorCallbackURL:'/?login=failed'})
      if(result.error)warn('Google sign-in failed. Please try again.')
    }catch{warn('Could not contact the account service.')}
    finally{set(false)}
  }
  return <div className="shell studio access"><main>
    <div className="flex items-center gap-2"><BookOpen size={21}/>CourseForge</div>
    <h1>Login</h1>
    <p>Use your Google account to start learning or pick up where you left off.</p>
    <Button disabled={!google||pending} onClick={login}>{pending?'Opening Google…':'Continue with Google'}</Button>
    {!google&&<p role="alert">Google sign-in is not configured on this server.</p>}
    {error&&<p role="alert">{error}</p>}
  </main></div>
}
