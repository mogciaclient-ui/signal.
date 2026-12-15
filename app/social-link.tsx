"use client";
import Link from "next/link";
import {useRouter} from 'next/navigation';
import { createContext, useContext, type ComponentProps } from "react";
import type { SocialPlatform } from "../lib/accounts";
import { socialUrl } from "../lib/social-routing";
export const SocialNavigationContext = createContext<{platform:SocialPlatform;accountId?:string;beforeNavigate?:()=>Promise<boolean>}>({platform:"instagram"});
export default function SocialLink({href,onClick,...props}:ComponentProps<typeof Link>){
 const {platform,accountId,beforeNavigate}=useContext(SocialNavigationContext),router=useRouter();
 const target=typeof href==='string'?socialUrl(platform,href,accountId):href;
 return <Link prefetch={false} {...props} href={target} onClick={event=>{
  onClick?.(event);
  if(event.defaultPrevented||!beforeNavigate||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey||event.button!==0||props.target==='_blank'||typeof target!=='string'||!target.startsWith('/')||target.startsWith('//'))return;
  event.preventDefault();void beforeNavigate().then(ok=>{if(ok)router.push(target)});
 }}/>;
}
