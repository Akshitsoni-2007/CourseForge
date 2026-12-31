import LibraryView from '../components/LibraryView'
export default async function Courses({searchParams}:{searchParams:Promise<{status?:string}>}){
  return <LibraryView filterName={(await searchParams).status??'All'}/>
}