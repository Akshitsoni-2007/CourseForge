import './style.css'
import './roadmap.css'
import './navigation.css'
import Shell from './components/Shell'
import type { ReactNode } from 'react'

export const metadata = {title:'CourseForge'}
const initTheme = "try{document.documentElement.classList.toggle('dark',localStorage.theme==='dark')}catch{}"

export default function Layout({children}:{children:ReactNode}){
  return <html lang="en" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{__html:initTheme}}/></head>
    <body><Shell>{children}</Shell></body>
  </html>
}