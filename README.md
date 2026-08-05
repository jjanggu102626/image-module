# 설비 사진 검사 앱

사진과 판정 기준을 제출하면 NVIDIA OCR·Vision 모델로 검사하고, 로그인한 사용자별 이력을 저장합니다.

## 실행

1. `npm install`
2. `.env.example`을 `.env.local`로 복사해 값을 입력합니다.
3. Neon에서 `db/schema.sql`을 실행합니다.
4. `npm run dev`

```dotenv
DATABASE_URL=
NVIDIA_API_KEY=
SESSION_SECRET=
```

## 휴대폰 접속

같은 Wi-Fi에서 `npm run dev:lan`을 실행한 뒤, 휴대폰에서 `http://<PC-IP>:3000`으로 접속합니다.

## 검증

```bash
npm test
npm run lint
npm run build
```

사진은 서버 전용 `uploads/`에 저장되며 검사 소유자만 볼 수 있습니다.
