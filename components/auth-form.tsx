"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

type AuthFormProps = {
  mode: "login" | "signup";
};

type ErrorResponse = {
  error?: string;
};

const COPY = {
  login: {
    title: "로그인",
    submit: "로그인",
    endpoint: "/api/auth/login",
    prompt: "계정이 없으신가요?",
    linkLabel: "회원가입",
    linkHref: "/signup",
  },
  signup: {
    title: "회원가입",
    submit: "회원가입",
    endpoint: "/api/auth/signup",
    prompt: "이미 계정이 있으신가요?",
    linkLabel: "로그인",
    linkHref: "/login",
  },
} as const;

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const copy = COPY[mode];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsPending(true);

    const formData = new FormData(event.currentTarget);
    const response = await fetch(copy.endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: formData.get("email"),
        password: formData.get("password"),
      }),
    }).catch(() => null);

    if (!response) {
      setError("네트워크 연결을 확인한 뒤 다시 시도해 주세요.");
      setIsPending(false);
      return;
    }

    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as ErrorResponse;
      setError(payload.error ?? "요청을 처리하지 못했습니다.");
      setIsPending(false);
      return;
    }

    router.replace("/");
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <p className="auth-eyebrow">설비 사진 판정</p>
        <h1 id="auth-title">{copy.title}</h1>
        <p className="auth-description">검사 기록을 안전하게 관리하세요.</p>

        <form className="auth-form" onSubmit={handleSubmit}>
          <label htmlFor="email">이메일</label>
          <input id="email" name="email" type="email" autoComplete="email" required disabled={isPending} />

          <label htmlFor="password">비밀번호</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            minLength={12}
            required
            disabled={isPending}
          />
          <p className="auth-hint">비밀번호는 12자 이상으로 입력해 주세요.</p>

          {error ? <p className="auth-error" role="alert">{error}</p> : null}

          <button type="submit" disabled={isPending}>
            {isPending ? "처리 중…" : copy.submit}
          </button>
        </form>

        <p className="auth-switch">
          {copy.prompt} <Link href={copy.linkHref}>{copy.linkLabel}</Link>
        </p>
      </section>
    </main>
  );
}
