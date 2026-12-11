import { redirect } from "next/navigation";
import { socialRoute } from "../../lib/social-routing";
export default async function Page({ params, searchParams }: { params: Promise<{ screen: string[] }>; searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const { screen } = await params;
  const path = "/" + screen.join("/");
  const route = socialRoute(path);
  if (path.endsWith("/insight/ads") || path.endsWith("/strategy/profile") || path.endsWith("/studio/campaigns") || path.endsWith("/studio/comments") || (route.platform && screen.length === 1) || (route.platform && route.platform !== "instagram" && ["/inbox","/ads"].includes(route.page))) {
    const query = new URLSearchParams();
    for (const [key,value] of Object.entries(await searchParams)) {
      if (Array.isArray(value)) value.forEach(v => query.append(key,v));
      else if (value !== undefined) query.set(key,value);
    }
    const target = `${route.platform ? "/"+route.platform : ""}${route.platform && ["/inbox","/ads"].includes(route.page) && route.platform !== "instagram" ? "/dashboard" : route.page}`;
    redirect(`${target}${query.size ? "?"+query : ""}`);
  }
  return null;
}
