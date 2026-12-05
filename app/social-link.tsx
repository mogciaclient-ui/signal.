"use client";
import Link from "next/link";
import { createContext, useContext, type ComponentProps } from "react";
import type { SocialPlatform } from "../lib/accounts";
import { socialUrl } from "../lib/social-routing";
export const SocialNavigationContext = createContext<{platform:SocialPlatform;accountId?:string}>({platform:"instagram"});
export default function SocialLink({href,...props}:ComponentProps<typeof Link>){
 const {platform,accountId}=useContext(SocialNavigationContext);
 return <Link {...props} href={typeof href==="string"?socialUrl(platform,href,accountId):href}/>;
}
