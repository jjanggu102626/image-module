import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const { refresh, replace } = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace }),
}));

import { AppHeader } from "@/components/app-header";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  refresh.mockReset();
  replace.mockReset();
});

it("uses browser-native navigation for the inspection tabs", () => {
  render(<AppHeader email="worker@example.com" />);

  for (const name of ["새 검사", "검사 이력"]) {
    const link = screen.getByRole("link", { name });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });

    link.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  }
});

it("keeps the user on the page and announces an error when logout fails", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 500 })));
  render(<AppHeader email="worker@example.com" />);

  fireEvent.click(screen.getByRole("button", { name: "로그아웃" }));

  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("로그아웃하지 못했습니다"));
  expect(replace).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
});

it("redirects to login after a successful logout", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 200 })));
  render(<AppHeader email="worker@example.com" />);

  fireEvent.click(screen.getByRole("button", { name: "로그아웃" }));

  await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
