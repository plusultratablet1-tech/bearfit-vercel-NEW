import CoachSectionPage from "../[section]/page"
export default function ClientsPage(){
 return <CoachSectionPage params={Promise.resolve({section:"clients"})} searchParams={Promise.resolve({})}/>
}
