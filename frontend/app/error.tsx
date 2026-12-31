'use client'
import Notice from './components/Notice'
export default function ErrorPage({reset}:{reset:()=>void}){
  return <Notice error="CourseForge could not display this page." retry={reset}/>
}