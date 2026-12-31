import '@fontsource-variable/geist/index.css'
import '@fontsource-variable/newsreader/index.css'
import './tokens.css'
import './style.css'
import './roadmap.css'
import './navigation.css'
import './studio.css'
import './access.css'
import Access from './Access'
import {headers} from 'next/headers'
import {auth,google} from '../lib/auth'
import Shell from './components/Shell'
import type { ReactNode } from 'react'

export const metadata = {title:'CourseForge'}
const initTheme = "try{document.documentElement.classList.toggle('dark',localStorage.theme==='dark')}catch{}"

export default async function Layout({children}:{children:ReactNode}){
  const session=await auth.api.getSession({headers:await headers()})
  return <html lang="en" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{__html:initTheme}}/></head>
    <body>{session?.user.emailVerified?<Shell>{children}</Shell>:<Access google={google}/>}</body>
  </html>
}