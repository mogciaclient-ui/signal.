import { Suspense } from "react";
import { SignalLoader } from "../../components/SignalLoader";
import { redirect } from "next/navigation";
import { socialRoute } from "../../lib/social-routing";
import Workspace from "../workspace";
export default async function Page({ params, searchParams }: { params: Promise<{ screen: string[] }>; searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const { screen } = await params;
  const path = "/" + screen.join("/");
  const route = socialRoute(path);
  if (path.endsWith("/strategy/profile") || path.endsWith("/studio/campaigns") || path.endsWith("/studio/comments") || (route.platform && screen.length === 1) || (route.platform && route.platform !== "instagram" && route.page === "/inbox")) {
    const query = new URLSearchParams();
    for (const [key,value] of Object.entries(await searchParams)) {
      if (Array.isArray(value)) value.forEach(v => query.append(key,v));
      else if (value !== undefined) query.set(key,value);
    }
    const target = `${route.platform ? "/"+route.platform : ""}${route.platform && route.page === "/inbox" && route.platform !== "instagram" ? "/dashboard" : route.page}`;
    redirect(`${target}${query.size ? "?"+query : ""}`);
  }
  return <Suspense fallback={<SignalLoader size="page" />}><Workspace /></Suspense>;
}
