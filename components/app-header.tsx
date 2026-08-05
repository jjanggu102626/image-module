"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function AppHeader({ email }: { email: string }) {
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <header className="app-header">
      <Link className="app-brand" href="/">설비 검사</Link>
      <nav aria-label="주요 메뉴">
        <Link href="/">새 검사</Link>
        <Link href="/history">검사 이력</Link>
      </nav>
      <div className="account-actions">
        <span className="account-email">{email}</span>
        <button className="text-button" type="button" onClick={handleLogout} disabled={isLoggingOut}>
          {isLoggingOut ? "로그아웃 중" : "로그아웃"}
        </button>
      </div>
    </header>
  );
}
