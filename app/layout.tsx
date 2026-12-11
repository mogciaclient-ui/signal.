import type { Metadata } from "next";
import "./style.css";
import WorkspaceHost from "./workspace-host";
import ToastCenter from "./toast";
export const metadata: Metadata = {
  title: "Signal. — Instagram運用ワークスペース",
  description: "投稿・承認・予約・分析を、ひとつの流れに。",
  icons: { icon: "/signal-mark.svg" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body><WorkspaceHost>{children}</WorkspaceHost><ToastCenter /></body>
    </html>
  );
}
