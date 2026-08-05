"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- tabs use full document navigation on LAN devices. */

import { useRouter } from "next/navigation";
import { useState } from "react";

export function AppHeader({ email }: { email: string }) {
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogout() {
    setError(null);
    setIsLoggingOut(true);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        throw new Error("Logout request failed");
      }
      router.replace("/login");
      router.refresh();
    } catch {
      setError("로그아웃하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <header className="app-header">
      <a className="app-brand" href="/">설비 검사</a>
      <nav aria-label="주요 메뉴">
        <a href="/">새 검사</a>
        <a href="/history">검사 이력</a>
      </nav>
      <div className="account-actions">
        <span className="account-email">{email}</span>
        <button className="text-button" type="button" onClick={handleLogout} disabled={isLoggingOut}>
          {isLoggingOut ? "로그아웃 중" : "로그아웃"}
        </button>
        {error ? <p className="logout-error" role="alert">{error}</p> : null}
      </div>
    </header>
  );
}
