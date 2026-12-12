import KagimoLoginForm from './login';
export const metadata={title:'ログイン | Signal.',robots:{index:false,follow:false}};
export default async function KagimoLogin({searchParams}:{searchParams:Promise<{error?:string}>}){
 return <KagimoLoginForm failed={Boolean((await searchParams).error)}/>;
}
