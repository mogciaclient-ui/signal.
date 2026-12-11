import type { ReactNode } from "react";
const paths: Record<string, ReactNode> = {
  "/dashboard": <path d="M3 17h18M2 21h20M7 17a5 5 0 0 1 10 0M12 3v4M4 8l2.5 2.5M20 8l-2.5 2.5" />,
  "/strategy": <><circle cx="11" cy="13" r="9" /><circle cx="11" cy="13" r="5" /><path d="m11 13 9-9m-1-3v4h4" /></>,
  "/studio/posts": <path d="M12 4H4v16h16v-8M10 14l1-4L19 2l3 3-8 8Zm7-10 3 3" />,
  "/inbox": <path d="M15 14H7l-4 4V3h16v8M9 14v5h8l4 3V10h-2" />,
  "/ads": <><path d="M3 10v5h4l11 5V5L7 10H3Zm4 5 2 6h4l-2-4M21 9v7"/></>,
  "/insight": <path d="M4 3v18h17M9 17v-5m5 5V7m5 10V4" />,
};
export function SidebarIcon({ path, fallback }: { path: string; fallback: string }) {
  return paths[path] ? <svg className="sidebar-nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[path]}</svg> : fallback;
}
