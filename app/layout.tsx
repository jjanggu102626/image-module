import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "설비 사진 판정",
  description: "설비 사진을 판정하고 검사 기록을 관리하는 앱입니다.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="ko"
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
