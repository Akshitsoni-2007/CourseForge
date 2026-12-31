'use client'
import {createAuthClient} from 'better-auth/react'
import {useState} from 'react'
import {Button} from './components/ui/button'
import {Input} from './components/ui/input'
import {BookOpen,Eye,EyeOff} from 'lucide-react'

export function PasswordField({login,name="password",label="Password"}:{login:boolean;name?:string;label?:string}){
  const [visible,reveal]=useState(false)
  return <div>
    <label htmlFor={'account-'+name}>{label}</label>
    <div className="passwordField">
      <Input id={'account-'+name} name={name} type={visible?'text':'password'}
        autoComplete={login?'current-password':'new-password'} required minLength={10} maxLength={128}/>
      <button type="button" aria-label={(visible?'Hide ':'Show ')+label.toLowerCase()}
        aria-controls={'account-'+name} onClick={()=>reveal(v=>!v)}>
        {visible?<EyeOff size={18}/>:<Eye size={18}/>}
      </button>
    </div>
  </div>
}

export const client=createAuthClient()
export default function Access({google}:{google:boolean}){
  const [pending,set]=useState(false)
  const [error,warn]=useState('')
  async function run(form:FormData){
    set(true);warn('')
    try{
      const result=await client.signIn.email({email:String(form.get('email')||'').trim(),password:String(form.get('password')||''),callbackURL:'/courses'})
      if(result.error){warn(result.error.message||'Unable to sign in.');return}
      location.replace('/courses')
    }catch{warn('Could not contact the account service.')}finally{set(false)}
  }
  return <div className="shell studio access"><main>
    <div className="flex items-center gap-2"><BookOpen size={21}/>CourseForge</div>
    <h1>Login</h1>
    {google&&<><p>Sign in or get started with your Google account.</p><Button onClick={async()=>{try{const r=await client.signIn.social({provider:'google',callbackURL:'/courses'});if(r.error)warn(r.error.message||'Google sign-in failed.')}catch{warn('Google sign-in failed.')}}}>Continue with Google</Button></>}
    <form onSubmit={e=>{e.preventDefault();void run(new FormData(e.currentTarget))}}>
      <small>Existing password accounts</small>
      <label>Email<Input name="email" type="email" autoComplete="email" required/></label>
      <PasswordField login/>
      <Button variant="outline" disabled={pending}>{pending?'Please wait...':'Login'}</Button>
    </form>
    {error&&<p role="alert">{error}</p>}
  </main></div>
}
