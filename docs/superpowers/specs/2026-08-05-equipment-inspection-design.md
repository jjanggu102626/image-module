# 설비 사진 검사 앱 설계

## 목적

현장 작업자가 설비 사진과 판정 기준을 제출하면, 사진 속 텍스트와 시각적 특이점을 분석해 검사 결과를 남기는 단일 화면 웹 앱을 제공한다. 휴대폰 카메라로 바로 촬영할 수 있고, 같은 Wi-Fi의 개발 PC에서 앱을 열 수 있어야 한다.

## 범위

- 사진 업로드 또는 휴대폰 카메라 촬영
- 사용자가 입력한 자유 형식의 판정 기준
- NVIDIA API를 통한 OCR 및 시각 판정
- `public/uploads`의 축소된 원본 파일 보관
- Neon Postgres의 검사 기록 영속화
- 최신 6건의 검사 카드 표시

사용자 인증, 검사 기록 수정·삭제, 다중 사진 검사, 클라우드 객체 스토리지는 이번 범위에 포함하지 않는다.

## 아키텍처

Next.js 단일 앱의 화면은 사진과 판정 기준만 서버 라우트에 전달한다. 서버는 비밀 환경 변수를 읽고 아래 순서로 처리한다.

1. 파일 형식과 크기를 검증한다.
2. 긴 변이 최대 640px가 되도록 축소하고, 고유 파일명으로 `public/uploads`에 저장한다.
3. `nemotron-ocr-v2`로 이미지 내 텍스트·표시값·읽기 어려운 영역을 추출한다.
4. `nvidia/nemotron-nano-12b-v2-vl`에 사진, 판정 기준, OCR 결과를 보내 설비 특이점과 최종 판정을 요청한다.
5. 모델 응답을 서버에서 엄격히 검증한다.
6. 사진 경로, 기준, OCR 결과, Vision 결과와 생성 시각을 Neon의 `inspections` 테이블에 한 행으로 저장한다.
7. 저장된 검사 기록을 클라이언트에 반환한다.

서버 경계 밖으로 `NVIDIA_API_KEY`와 `DATABASE_URL`을 노출하지 않는다. 클라이언트에는 어떤 키도 전달하지 않는다.

## 모델 역할과 출력 계약

### Nemotron OCR v2

OCR 단계는 설비의 라벨, 경고 문구, 계기 수치, 식별 번호처럼 사진에서 읽을 수 있는 내용을 추출한다. 서버는 아래 형태로 정규화해 저장한다.

```json
{
  "extractedText": ["P-201", "TEMP 86 C"],
  "readings": [{ "label": "TEMP", "value": "86", "unit": "C" }],
  "unreadableAreas": ["좌측 하단 라벨 일부"]
}
```

원시 모델 응답은 표시하지 않으며, 정규화에 실패하면 OCR 실패로 처리한다.

### Nemotron Nano 12B v2 VL

Vision 단계는 사진, 사용자가 적은 판정 기준, OCR 정규화 결과를 함께 검토한다. 서버는 모델에 JSON만 반환하도록 요청하고, 아래 계약을 검증한다.

```json
{
  "verdict": "normal",
  "confidence": 88,
  "summary": "외관상 누유와 균열이 보이지 않으며 온도 표시는 기준 범위 내입니다.",
  "anomalies": [
    {
      "type": "corrosion",
      "severity": "low",
      "location": "배관 연결부 주변",
      "evidence": "갈색 변색이 일부 보임"
    }
  ],
  "ocrEvidence": ["TEMP 86 C"]
}
```

- `verdict`는 `normal` 또는 `defective` 중 하나다. 화면에서는 각각 `정상`, `불량`으로 번역한다.
- `confidence`는 0부터 100 사이 정수다.
- `anomalies`의 `severity`는 `low`, `medium`, `high` 중 하나다.
- OCR 텍스트를 판정 근거로 삼을 수 없거나 이미지가 판정에 부적합하면 Vision 결과는 해당 사실을 `summary`와 `anomalies`에 명시한다. 이 경우에도 JSON 계약을 만족하면 검사 기록은 남긴다.

## 화면 동작

한 화면은 다음 두 영역으로 구성한다.

1. 검사 폼: 사진 선택, 판정 기준 입력, 검사 버튼. 파일 입력은 `accept="image/*"`와 `capture="environment"`를 사용해 휴대폰에서 후면 카메라를 우선 연다.
2. 최근 검사: 최신 6건을 카드로 표시한다. 각 카드에는 썸네일, 정상/불량 배지, 신뢰도, 특이점 요약, 주요 OCR 텍스트, 검사 시각이 있다.

검사 중에는 업로드, OCR, 판정 상태를 보여 주며 제출 버튼을 비활성화한다. 사용자가 새 사진을 선택하면 미리 보기를 제공한다.

## 데이터 모델

`inspections` 테이블은 아래 열을 가진다.

| 열 | 형식 | 설명 |
| --- | --- | --- |
| `id` | UUID | 기본 키 |
| `image_path` | text | `/uploads/...` 공개 경로 |
| `criteria` | text | 사용자가 입력한 판정 기준 |
| `verdict` | text | `normal` 또는 `defective` |
| `confidence` | integer | 0~100 신뢰도 |
| `summary` | text | 최종 판정 요약 |
| `anomalies` | jsonb | 특이점 목록 |
| `ocr_result` | jsonb | 정규화한 OCR 결과 |
| `created_at` | timestamptz | 생성 시각 |

최신 6건 조회는 `created_at DESC` 기준으로 제한한다.

## 오류 처리

- 이미지 형식, 파일 크기, 축소 처리 실패는 저장 전 오류로 반환한다.
- 환경 변수 누락은 키 이름을 노출하지 않는 설정 오류로 반환한다.
- OCR, Vision, Neon 중 어느 단계든 실패하면 데이터베이스 행을 만들지 않는다.
- OCR 결과는 있으나 Vision 판정이 불가능한 경우도 실패로 처리해, 완전한 검사 기록만 남긴다.
- Vision의 계약 위반 응답은 기록하지 않고 재시도 안내를 제공한다.

## 환경 설정과 로컬 네트워크

`.env.local`에는 `NVIDIA_API_KEY`와 `DATABASE_URL`을 둔다. `.env.example`에는 값 없이 두 키 이름만 둔다. 개발 서버는 `next dev --hostname 0.0.0.0`으로 실행하고, README에 PC의 사설 IP 주소를 사용한 휴대폰 접속 예시를 기록한다.

## 검증

- 긴 변 축소가 640px 이하인지 테스트한다.
- OCR 및 Vision JSON 정규화·검증을 테스트한다.
- 파일 저장, 모델 호출, Neon 저장의 성공 경로를 통합 테스트한다.
- 실패한 검사에서 Neon 행이 생성되지 않는지 확인한다.
- 최근 검사 조회가 최신순 여섯 건으로 제한되는지 테스트한다.
- 빌드와 린트를 실행한다.
