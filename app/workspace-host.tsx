"use client";
import {Suspense,type ReactNode} from 'react';
import {usePathname} from 'next/navigation';
import dynamic from 'next/dynamic';
import {SignalLoader} from '../components/SignalLoader';
const Workspace=dynamic(()=>import('./workspace'),{loading:()=> <SignalLoader size="page"/>});
const publicPages=new Set(['/','/login','/kagimo','/terms','/privacy','/data-deletion']);
// The root layout survives client navigation. Keep the workspace in this stable
// position rather than rebuilding its session and data state on every page.
export default function WorkspaceHost({children}:{children:ReactNode}){
 const pathname=usePathname();
 if(!pathname||publicPages.has(pathname))return children;
 return <><Suspense fallback={<SignalLoader size="page"/>}><Workspace/></Suspense>{children}</>;
}
