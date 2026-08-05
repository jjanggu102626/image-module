import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth";

export default async function Home() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <main className="protected-page">
      <p className="auth-eyebrow">설비 사진 판정</p>
      <h1>환영합니다, {user.email}</h1>
      <p>검사 기능을 준비하고 있습니다.</p>
    </main>
  );
}
