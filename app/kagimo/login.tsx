"use client";
import {useRouter} from 'next/navigation';
import Login from '../login-form';
export default function KagimoLoginForm({failed}:{failed:boolean}){
 const router=useRouter();
 return <Login initialError={failed?'認証の確認中に問題が発生しました。もう一度お試しください':''} onSuccess={async()=>{router.push('/dashboard');router.refresh();}}/>;
}
