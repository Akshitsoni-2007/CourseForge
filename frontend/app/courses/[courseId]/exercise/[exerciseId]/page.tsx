import CourseView from '../../../../components/CourseView'
import {notFound} from 'next/navigation'

export default async function Page({params}:{params:Promise<{courseId:string;exerciseId:string}>}){
  const route=await params
  if(Object.values(route).some(value=>!/^[1-9]\d*$/.test(value)||!Number.isSafeInteger(Number(value)))) notFound()
  return <CourseView key={route.courseId} id={Number(route.courseId)} exerciseId={Number(route.exerciseId)}/>
}