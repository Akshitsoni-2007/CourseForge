'use client'
import Link from 'next/link'
import {usePathname} from 'next/navigation'
import {Layers,Moon,Sun,Settings2} from 'lucide-react'
import {createContext,useContext,useState,useEffect,useCallback,type ReactNode} from 'react'
import type {Config} from '../types'
import {settings} from '../services/api'

type AI={config:Config|null;changed:(value:Config)=>void;settingsError:string;refreshSettings:()=>void}
const Context=createContext<AI|null>(null)
export function useAI(){return useContext(Context)!}

export default function Shell({children}:{children:ReactNode}){
  const path=usePathname()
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
    <div className="shell"><header><nav>
      <Link className="brand" href="/courses"><strong><Layers/>CourseForge</strong></Link>
      <div className="navPages">
        {['Dashboard','Courses','Knowledge','Analytics'].map(name=>{
          const href='/'+name.toLowerCase()
          return <Link key={name} href={href} aria-current={path.startsWith(href)?'page':undefined}>{name}</Link>
        })}
      </div>
      <Link className="settingsBtn" href="/settings" aria-label="AI settings" aria-current={path==='/settings'?'page':undefined}>
        <Settings2 size={18}/><span>AI settings</span>
      </Link>
      <button aria-label="Toggle theme" onClick={toggleTheme}><Moon className="moon"/><Sun className="sun"/></button>
    </nav></header>
    <main>{children}</main></div>
  </Context.Provider>
}