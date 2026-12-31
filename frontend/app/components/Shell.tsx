'use client'
import Link from 'next/link'
import {CircleUserRound} from 'lucide-react'
import {usePathname} from 'next/navigation'
import {BookOpen,ChartNoAxesColumn,LayoutGrid,Network,Moon,Sun,Settings2,PanelLeft} from 'lucide-react'
import {createContext,useContext,useState,useEffect,useCallback,type ReactNode} from 'react'
import type {Config} from '../types'
import {settings} from '../services/api'

type AI={config:Config|null;changed:(value:Config)=>void;settingsError:string;refreshSettings:()=>void}
const Context=createContext<AI|null>(null)
export function useAI(){return useContext(Context)!}

export default function Shell({children}:{children:ReactNode}){
  const path=usePathname()
  const [compact,collapse]=useState(false)
  useEffect(()=>{try{collapse(localStorage.rail==='compact')}catch{}},[])
  const [config,set]=useState<Config|null>(null)
  const [settingsError,warn]=useState('')
  const refreshSettings=useCallback(()=>{
    void settings().then(value=>{set(value);warn('')}).catch(e=>warn(e.message))
  },[])
  useEffect(()=>{
    refreshSettings()
    window.addEventListener('focus',refreshSettings)
    return ()=>window.removeEventListener('focus',refreshSettings)
  },[refreshSettings])
  function toggleTheme(){
    const dark=document.documentElement.classList.toggle('dark')
    try{localStorage.theme=dark?'dark':'light'}catch{}
  }
  return <Context.Provider value={{config,changed:set,settingsError,refreshSettings}}>
    <div className={'shell studio'+(compact?' compact':'')}><header><nav aria-label="Workspace">
      <Link className="brand" href="/courses" aria-label="CourseForge"><strong>
        <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="var(--brand)"/>
          <path fill="#ffffff" d="M6 7q6 0 9 3v16q-3-3-9-3zM17 10q3-3 9-3v16q-6 0-9 3z"/></svg>
        <span>CourseForge</span></strong></Link>
      <button className="railToggle" aria-label="Compact navigation" aria-pressed={compact} onClick={()=>{
        collapse(!compact);try{localStorage.rail=compact?'full':'compact'}catch{}
      }}><PanelLeft size={16}/></button>
      <div className="navPages"><span className="railLabel">Workspace</span>
        {['Dashboard','Courses','Knowledge','Analytics'].map((name,i)=>{
          const Icon=[LayoutGrid,BookOpen,Network,ChartNoAxesColumn][i]
          const href='/'+name.toLowerCase()
          return <Link key={name} title={name} aria-label={name} href={href} aria-current={path.startsWith(href)?'page':undefined}><Icon size={18}/><span>{name}</span></Link>
        })}
      </div>
      <Link href="/account" className="profileLink" title="Account" aria-label="Account" aria-current={path==='/account'?'page':undefined}><CircleUserRound size={18}/><span>Account</span></Link>
      <Link className="settingsBtn" href="/settings" aria-label="AI settings" aria-current={path==='/settings'?'page':undefined}>
        <Settings2 size={18}/><span>AI settings</span>
      </Link>
      <button className="themeSwitch" aria-label="Toggle theme" title="Toggle theme" onClick={toggleTheme}><Moon size={18} className="moon"/><Sun size={18} className="sun"/><span className="moon">Dark mode</span><span className="sun">Light mode</span></button>
    </nav></header>
    <main>{children}</main></div>
  </Context.Provider>
}