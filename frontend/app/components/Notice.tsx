import Link from 'next/link'
export default function Notice({error,retry}:{error?:string;retry?:()=>void}){
  if(!error) return <aside role="status">Loading your course data…</aside>
  return <aside role="alert"><p>{error}</p>{retry&&<button onClick={retry}>Try again</button>}<Link href="/courses">My courses</Link></aside>
}