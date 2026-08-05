# Equipment Inspection App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Next.js application where authenticated users capture or upload equipment photos, receive OCR and visual inspection results from NVIDIA models, and securely review their inspection history.

**Architecture:** Keep UI pages and server APIs in the existing Next.js App Router application. Route Handlers run in the Node.js runtime, own all filesystem, Neon, authentication, and NVIDIA work, and return typed JSON to client components. A small `lib/` layer separates validation, image processing, database access, sessions, model parsing, and authorization so handlers remain thin.

**Tech Stack:** Next.js 16.3 App Router, React 19, TypeScript, Tailwind CSS 4, Neon Postgres via `@neondatabase/serverless`, `bcryptjs`, `sharp`, `zod`, `vitest`.

## Global Constraints

- Keep `NVIDIA_API_KEY`, `DATABASE_URL`, and `SESSION_SECRET` server-only; do not prefix any with `NEXT_PUBLIC_`.
- Use `nemotron-ocr-v2` for OCR normalization and `nvidia/nemotron-nano-12b-v2-vl` for the final visual inspection.
- Resize every submitted image so its longest edge is at most 640px before model calls and storage.
- Store photos in a server-private `uploads/` directory, never `public/uploads`; return them only after ownership checks.
- Use `accept="image/*"` and `capture="environment"` in the mobile file input.
- Inspection results must contain `normal|defective`, a 0–100 integer confidence, a summary, anomalies, and OCR evidence.
- Persist only complete inspections: if OCR, vision validation, or database creation fails, do not retain the record or image file.
- Every inspection query and photo request must be scoped to the current user.
- The home page shows the six newest records; `/history` uses cursor-based additional loading.
- Use `next dev --hostname 0.0.0.0` and document same-Wi-Fi access in the README.

---

## Planned File Structure

| Path | Responsibility |
| --- | --- |
| `package.json` | Scripts and runtime/test dependencies. |
| `.env.example` | Names of all required server environment variables. |
| `db/schema.sql` | Neon schema, constraints, indexes, and UUID defaults. |
| `lib/types.ts` | Shared domain types returned by APIs. |
| `lib/env.ts` | Server-only environment validation. |
| `lib/db.ts` | Neon SQL client creation. |
| `lib/auth.ts` | Password hashing, session creation, lookup, and revocation. |
| `lib/inspection.ts` | Image validation/resizing, private-file lifecycle, NVIDIA calls, JSON normalization, and inspection persistence orchestration. |
| `lib/validators.ts` | Zod request and model-response schemas. |
| `app/api/auth/*/route.ts` | Signup, login, logout, and current-user HTTP endpoints. |
| `app/api/inspections/route.ts` | Authenticated inspection creation and six-item listing. |
| `app/api/inspections/history/route.ts` | Authenticated cursor-paginated history listing. |
| `app/api/inspections/[id]/image/route.ts` | Authenticated, owner-only image streaming. |
| `app/(auth)/login/page.tsx`, `app/(auth)/signup/page.tsx` | Client-side forms for email/password authentication. |
| `app/page.tsx`, `app/history/page.tsx` | Authenticated server-rendered pages. |
| `components/*` | Focused form, card, history, and navigation UI components. |
| `tests/**/*.test.ts` | Unit and handler-level tests using mocked external boundaries. |
| `README.md` | Setup, schema, local network, and security notes. |

## Task 1: Establish dependencies, test runner, environment contract, and Neon schema

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `vitest.config.ts`
- Create: `.env.example`
- Create: `db/schema.sql`
- Create: `tests/env.test.ts`
- Create: `lib/env.ts`

**Interfaces:**
- Produces `getServerEnv(): { DATABASE_URL: string; NVIDIA_API_KEY: string; SESSION_SECRET: string; UPLOAD_DIR: string }`.
- Produces `npm test` for the remaining tasks.
- Provides schema tables `users`, `sessions`, and `inspections` with the columns in the approved design.

- [ ] **Step 1: Write the failing environment tests**

```ts
import { beforeEach, expect, it } from "vitest";
import { getServerEnv } from "@/lib/env";

beforeEach(() => {
  delete process.env.DATABASE_URL;
  delete process.env.NVIDIA_API_KEY;
  delete process.env.SESSION_SECRET;
});

it("rejects a missing required server variable", () => {
  expect(() => getServerEnv()).toThrow("DATABASE_URL");
});

it("returns complete server configuration", () => {
  process.env.DATABASE_URL = "postgresql://example";
  process.env.NVIDIA_API_KEY = "key";
  process.env.SESSION_SECRET = "a-long-test-secret";
  expect(getServerEnv().UPLOAD_DIR).toContain("uploads");
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/env.test.ts`

Expected: FAIL because Vitest and `@/lib/env` are not configured.

- [ ] **Step 3: Add dependencies and minimal test configuration**

Install runtime packages with `npm install @neondatabase/serverless bcryptjs sharp zod` and development packages with `npm install -D vitest @types/bcryptjs`. Add a `test` script of `vitest run`. Configure the `@/*` alias in `vitest.config.ts` and use Node environment. Implement `lib/env.ts` with a Zod schema that reads only non-public environment variables and resolves `UPLOAD_DIR` to `path.join(process.cwd(), "uploads")`.

- [ ] **Step 4: Add the database and environment artifacts**

Create `.env.example` with exactly:

```dotenv
DATABASE_URL=
NVIDIA_API_KEY=
SESSION_SECRET=
```

Create `db/schema.sql` with UUID primary keys, `users.email` uniqueness, hashed session tokens, `inspections.user_id` foreign key, JSONB OCR/anomaly columns, and an index on `(user_id, created_at DESC, id DESC)` for history pagination.

- [ ] **Step 5: Run the test and static checks**

Run: `npm test -- tests/env.test.ts && npm run lint`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json vitest.config.ts .env.example db/schema.sql lib/env.ts tests/env.test.ts
git commit -m "chore: add inspection app foundations"
```

## Task 2: Build shared schemas and inspection/image utilities

**Files:**
- Create: `lib/types.ts`
- Create: `lib/validators.ts`
- Create: `lib/inspection.ts`
- Create: `tests/inspection.test.ts`

**Interfaces:**
- Produces `InspectionResult`, `OcrResult`, `VisionResult`, and `InspectionListItem` types.
- Produces `normalizeOcrResponse(value: unknown): OcrResult` and `normalizeVisionResponse(value: unknown): VisionResult`.
- Produces `resizeAndSaveImage(file: File): Promise<{ fileName: string; mimeType: string }>` and `removePrivateImage(fileName: string): Promise<void>`.

- [ ] **Step 1: Write failing schema and image tests**

```ts
import { expect, it } from "vitest";
import { normalizeVisionResponse } from "@/lib/inspection";

it("accepts a complete normalized vision result", () => {
  expect(normalizeVisionResponse({
    verdict: "defective", confidence: 91, summary: "Leak found",
    anomalies: [{ type: "leak", severity: "high", location: "valve", evidence: "wet surface" }],
    ocrEvidence: ["P-201"],
  }).verdict).toBe("defective");
});

it("rejects confidence outside 0 through 100", () => {
  expect(() => normalizeVisionResponse({ verdict: "normal", confidence: 101, summary: "x", anomalies: [], ocrEvidence: [] })).toThrow();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/inspection.test.ts`

Expected: FAIL because `lib/inspection.ts` does not exist.

- [ ] **Step 3: Implement the minimal schemas and utilities**

Define Zod schemas for accepted image MIME types (`image/jpeg`, `image/png`, `image/webp`), criteria text, OCR output, and Vision output. Validate the Vision enum values and integer confidence. Use `sharp` to rotate according to EXIF, resize with `withoutEnlargement: true`, encode as JPEG, and write a crypto-random `*.jpg` file to the server-private directory. Reject empty/non-image files and enforce one explicit maximum input size (10 MB). Use `fs/promises.unlink` with `ENOENT` ignored for cleanup.

- [ ] **Step 4: Extend the tests**

Add tests for OCR normalization, malformed anomaly severity, and a generated in-memory JPEG whose stored dimensions are no greater than 640px. Use a temporary upload directory injected through `UPLOAD_DIR` during the test and remove it after the test.

- [ ] **Step 5: Run the targeted tests**

Run: `npm test -- tests/inspection.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/types.ts lib/validators.ts lib/inspection.ts tests/inspection.test.ts
git commit -m "feat: add inspection validation and image processing"
```

## Task 3: Add Neon repositories and secure session primitives

**Files:**
- Create: `lib/db.ts`
- Create: `lib/auth.ts`
- Create: `tests/auth.test.ts`

**Interfaces:**
- Produces `createUser(email: string, password: string): Promise<User>` and `verifyUser(email: string, password: string): Promise<User | null>`.
- Produces `createSession(userId: string): Promise<{ token: string; expiresAt: Date }>` and `getCurrentUser(): Promise<User | null>`.
- Produces `requireCurrentUser(): Promise<User>` that throws a typed unauthorized error.
- Produces `deleteCurrentSession(): Promise<void>`.

- [ ] **Step 1: Write failing password and session tests**

```ts
import { expect, it, vi } from "vitest";
import { hashPassword, verifyPassword, hashSessionToken } from "@/lib/auth";

it("never returns the plain password from hashing", async () => {
  const hash = await hashPassword("correct horse battery staple");
  expect(hash).not.toContain("correct horse");
  await expect(verifyPassword("correct horse battery staple", hash)).resolves.toBe(true);
});

it("hashes a session token deterministically for database lookup", () => {
  expect(hashSessionToken("token")).toBe(hashSessionToken("token"));
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/auth.test.ts`

Expected: FAIL because `lib/auth.ts` does not exist.

- [ ] **Step 3: Implement database and session behavior**

Create one Neon `neon(DATABASE_URL)` client in `lib/db.ts`. In `lib/auth.ts`, use `bcryptjs` with cost factor 12 for password hashes and SHA-256 for database session token hashes. Generate session tokens with `crypto.randomBytes(32)`, expire sessions after 7 days, and set the `inspection_session` cookie as `httpOnly`, `sameSite: "lax"`, `path: "/"`, `secure: process.env.NODE_ENV === "production"`, and `maxAge` matching the session duration. Use the asynchronous Next.js 16 `cookies()` API.

- [ ] **Step 4: Add repository tests with a mocked SQL tag**

Mock the database module to assert that user creation inserts a hash rather than a raw password, session creation stores a token hash, expired session queries return `null`, and logout deletes the current hashed token. Do not call a real Neon database in unit tests.

- [ ] **Step 5: Run the targeted tests**

Run: `npm test -- tests/auth.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/db.ts lib/auth.ts tests/auth.test.ts
git commit -m "feat: add Neon-backed authentication"
```

## Task 4: Expose authentication APIs and login/signup UI

**Files:**
- Create: `app/api/auth/signup/route.ts`
- Create: `app/api/auth/login/route.ts`
- Create: `app/api/auth/logout/route.ts`
- Create: `app/api/auth/me/route.ts`
- Create: `app/(auth)/login/page.tsx`
- Create: `app/(auth)/signup/page.tsx`
- Create: `components/auth-form.tsx`
- Create: `tests/auth-routes.test.ts`
- Modify: `app/layout.tsx`
- Modify: `app/globals.css`

**Interfaces:**
- Consumes `createUser`, `verifyUser`, `createSession`, `deleteCurrentSession`, and `getCurrentUser` from `lib/auth.ts`.
- Produces `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, and `GET /api/auth/me`.
- Produces an `AuthForm({ mode: "login" | "signup" })` client component.

- [ ] **Step 1: Write failing route tests**

```ts
import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/auth/login/route";

it("returns 401 for an invalid login without setting a session", async () => {
  vi.mocked(verifyUser).mockResolvedValue(null);
  const response = await POST(new Request("http://test/api/auth/login", {
    method: "POST", body: JSON.stringify({ email: "a@b.com", password: "wrong" }),
  }));
  expect(response.status).toBe(401);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/auth-routes.test.ts`

Expected: FAIL because the login handler does not exist.

- [ ] **Step 3: Implement handlers and forms**

Parse JSON with a shared email/password schema (email format, password minimum 12 characters). Return `201` for signup, `409` for duplicate email, `200` for successful login/logout, and the same `401` message for unknown email or wrong password. Apply a session cookie only after successful signup/login. Redirect authenticated visitors away from `/login` and `/signup`; redirect unauthenticated visitors from protected pages to `/login`. Replace starter metadata with Korean inspection-app title and description.

- [ ] **Step 4: Implement form behavior**

Make `AuthForm` submit to the matching endpoint, disable while pending, render returned errors, link between login and signup, and use `router.replace("/")` on success. Do not expose password values in error messages or logs.

- [ ] **Step 5: Run tests and lint**

Run: `npm test -- tests/auth-routes.test.ts && npm run lint`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add app/api/auth app/'(auth)' components/auth-form.tsx app/layout.tsx app/globals.css tests/auth-routes.test.ts
git commit -m "feat: add email password authentication UI"
```

## Task 5: Integrate NVIDIA inspection, private image delivery, and inspection APIs

**Files:**
- Modify: `lib/inspection.ts`
- Create: `app/api/inspections/route.ts`
- Create: `app/api/inspections/history/route.ts`
- Create: `app/api/inspections/[id]/image/route.ts`
- Create: `tests/inspection-routes.test.ts`

**Interfaces:**
- Consumes `requireCurrentUser` from `lib/auth.ts`, input/model schemas from `lib/validators.ts`, and image utilities from `lib/inspection.ts`.
- Produces `POST /api/inspections`, `GET /api/inspections?limit=6`, `GET /api/inspections/history?cursor=<createdAt,id>`, and `GET /api/inspections/:id/image`.
- Produces `runEquipmentInspection({ imagePath, criteria }): Promise<{ ocr: OcrResult; vision: VisionResult }>`.

- [ ] **Step 1: Write failing inspection route tests**

```ts
import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/inspections/route";

it("rejects an inspection request without an authenticated user", async () => {
  vi.mocked(requireCurrentUser).mockRejectedValue(new UnauthorizedError());
  const response = await POST(new Request("http://test/api/inspections", { method: "POST", body: new FormData() }));
  expect(response.status).toBe(401);
});

it("removes the stored file if Vision validation fails", async () => {
  // Mock save to return "tmp.jpg", make runEquipmentInspection reject, then expect removePrivateImage("tmp.jpg").
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/inspection-routes.test.ts`

Expected: FAIL because inspection handlers do not exist.

- [ ] **Step 3: Implement NVIDIA orchestration**

Use `fetch` from the server only with `Authorization: Bearer ${NVIDIA_API_KEY}`. First call the `nemotron-ocr-v2` endpoint with the resized image encoded as a data URL; normalize to `OcrResult`. Then call `https://integrate.api.nvidia.com/v1/chat/completions` with model `nvidia/nemotron-nano-12b-v2-vl`, the image data URL, the Korean user criterion, and normalized OCR evidence. Instruct it to return only the approved JSON contract. Extract the message content, remove a Markdown JSON fence if returned, parse it, and validate it with Zod. Set `runtime = "nodejs"` on file-system handlers.

- [ ] **Step 4: Implement persistence and access handlers**

Require the user before parsing an upload. Store `image_file`, criterion, normalized JSON, and user ID in one insert after both model stages pass. On any later failure, call `removePrivateImage` before returning a non-sensitive `502`/`500` response. The six-item and history queries must select only the current `user_id`. Encode the history cursor as base64 JSON containing `createdAt` and `id`; return `items` and `nextCursor`. The image route queries `id` and `user_id`, returns `404` for absent/not-owned records, and streams the private file with its stored image MIME type.

- [ ] **Step 5: Extend tests for boundary cases**

Mock `fetch`, filesystem functions, SQL queries, and authentication. Cover successful create order (resize → OCR → Vision → insert), malformed model JSON, a model 500 response, another user's history/image request, six-item query limit, and cursor continuation. Assert no API key appears in any JSON response.

- [ ] **Step 6: Run the targeted tests**

Run: `npm test -- tests/inspection-routes.test.ts`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add lib/inspection.ts app/api/inspections tests/inspection-routes.test.ts
git commit -m "feat: add secure NVIDIA inspection APIs"
```

## Task 6: Build the authenticated inspection and history experience

**Files:**
- Modify: `app/page.tsx`
- Create: `app/history/page.tsx`
- Create: `components/app-header.tsx`
- Create: `components/inspection-form.tsx`
- Create: `components/inspection-card.tsx`
- Create: `components/inspection-list.tsx`
- Create: `components/history-list.tsx`
- Modify: `app/globals.css`

**Interfaces:**
- Consumes `/api/inspections`, `/api/inspections/history`, and authenticated image URLs.
- Produces an `InspectionForm` that creates an inspection and prepends its returned item to the recent list.
- Produces `InspectionCard({ inspection: InspectionListItem })` and `HistoryList({ initialItems, initialNextCursor })`.

- [ ] **Step 1: Write failing component tests**

```tsx
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { InspectionCard } from "@/components/inspection-card";

it("renders a defective inspection with its Korean status and confidence", () => {
  render(<InspectionCard inspection={{ id: "1", verdict: "defective", confidence: 91, summary: "Leak", anomalies: [], ocrResult: { extractedText: [], readings: [], unreadableAreas: [] }, createdAt: "2026-08-05T00:00:00.000Z" }} />);
  expect(screen.getByText("불량")).toBeInTheDocument();
  expect(screen.getByText("91%")).toBeInTheDocument();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tests/components/inspection-card.test.tsx`

Expected: FAIL because the component and browser test environment are absent.

- [ ] **Step 3: Add UI test support and implement focused components**

Install `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, and `@types/testing-library__jest-dom` as development dependencies; configure a jsdom test project for component tests. The authenticated home server page loads six records and passes them to client components. `InspectionForm` uses a file input with `accept="image/*" capture="environment"`, validates that a photo and criterion are present, previews the selected image locally, sends `FormData`, shows upload/OCR/판정 progress, and disables duplicate submissions. Do not use a public file URL.

- [ ] **Step 4: Implement cards and history pagination**

Use `InspectionCard` for thumbnail, Korean verdict label, confidence, summary, anomalies, OCR text, and localized time. Add a logout button. `/history` loads the first page server-side; `HistoryList` requests the next page only after a user click and appends returned cards. Render empty, pending, and request-failure states accessibly.

- [ ] **Step 5: Run component and lint checks**

Run: `npm test -- tests/components/inspection-card.test.tsx && npm run lint`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add app/page.tsx app/history/page.tsx components app/globals.css package.json package-lock.json vitest.config.ts tests/components
git commit -m "feat: add inspection and history interfaces"
```

## Task 7: Finish documentation, build verification, and local-network handoff

**Files:**
- Modify: `README.md`
- Modify: `package.json`
- Modify: `.gitignore`
- Test: entire `tests/` suite

**Interfaces:**
- Produces `npm run dev:lan` that runs `next dev --hostname 0.0.0.0`.
- Documents the exact prerequisites for a new developer without committing secrets or private images.

- [ ] **Step 1: Write a failing script expectation**

```ts
import pkg from "../package.json";
import { expect, it } from "vitest";

it("exposes a LAN development command", () => {
  expect(pkg.scripts["dev:lan"]).toBe("next dev --hostname 0.0.0.0");
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test -- tests/package-scripts.test.ts`

Expected: FAIL because the test and script do not exist.

- [ ] **Step 3: Implement the documentation and command**

Add `dev:lan` to `package.json`. Ensure `.gitignore` excludes `.env*` except `.env.example` and `uploads/`. Replace the starter README with setup steps: install dependencies, copy `.env.example` to `.env.local`, execute `db/schema.sql` in Neon, create an NVIDIA API key, run `npm run dev:lan`, find the PC's private IPv4 address, and open `http://<private-ip>:3000` from a phone on the same Wi-Fi. State that local private-file storage requires a persistent Node server and is not suitable for serverless hosts without a mounted volume.

- [ ] **Step 4: Run the complete verification set**

Run: `npm test && npm run lint && npm run build`

Expected: all commands exit 0.

- [ ] **Step 5: Perform a manual smoke test**

Run: `npm run dev:lan`

Expected: Next.js listens on `0.0.0.0:3000`. In a browser, verify signup → login → camera/file selection → rejected missing configuration message → history page → logout. With real environment variables configured, additionally verify a test photo creates a record and its image URL returns `404` when requested from another account.

- [ ] **Step 6: Commit**

```bash
git add README.md package.json package-lock.json .gitignore tests/package-scripts.test.ts
git commit -m "docs: add setup and LAN usage guide"
```

## Plan Self-Review

- **Spec coverage:** Tasks 1–3 provide Neon, secure sessions, model data contracts, image resizing, and private storage. Task 4 implements email/password access. Task 5 implements both NVIDIA models, protected persistence, six-item listing, image access, and history cursor APIs. Task 6 supplies camera capture, recent cards, and full history UI. Task 7 documents LAN use and validates the complete project.
- **Completeness check:** All model outputs, API routes, data fields, and verification commands are named.
- **Type consistency:** `OcrResult`, `VisionResult`, `InspectionListItem`, `requireCurrentUser`, `runEquipmentInspection`, and the inspection routes are defined once and consumed under the same names across their dependent tasks.
