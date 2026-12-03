import type { Metadata } from "next";
import "./style.css";
export const metadata: Metadata = {
  title: "Signal. — Instagram運用ワークスペース",
  description: "投稿・承認・予約・分析を、ひとつの流れに。",
  icons: { icon: "/signal-mark.svg" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
