---
name: photocraft-colorway
description: >-
  PhotoCraft MCP를 사용해 원단·텍스타일 디자인(.tif/.psd/.pcraft 등)의 컬러웨이(cw-1, cw-2, ...)를
  우리회사 실무 무드와 수출 국가별·업체(바이어)별 선호 프로파일에 맞춰 일관되게 생성·검증합니다.
  사용자가 "컬러웨이 만들어줘", "배색 뽑아줘", "포토크래프트로 컬러 변형", 또는 특정 국가/업체 스타일의
  컬러웨이 제작이나 바이어 프리셋 등록을 요청할 때 사용합니다.
---

# PhotoCraft 텍스타일 컬러웨이 제작 스킬

원단·프린팅 실무 기준에 맞춰 **PhotoCraft MCP (`photocraft-cli mcp`)**로 고해상도 TIFF/PSD 디자인의 컬러웨이를 생성하고 시각적으로 검증하는 표준 절차입니다.

---

## 1. 작업 전 확인 절차

1. **원본 확인 (필수)**:
   - 먼저 입력 파일의 해상도·모드·레이어 구조(`photocraft-cli info --approve-high-memory "<파일>"`)와 **원본 이미지 시각 미리보기**를 확인합니다.
   - 대용량 레이어드 TIFF/PSD(2.9GB 메모리 초과)는 기본 `photocraft-cli info`가 거부하므로 반드시 `--approve-high-memory`를 붙입니다.
   - 8192×8192px 초과 대용량 파일은 PhotoCraft MCP `render_preview` 상한을 넘으므로, `scripts/run_colorway.py --preview-only`로 썸네일을 생성해 눈으로 확인합니다.
   - 원본의 **패턴 유형**(원보더/양보더 그라데이션, 올오버 플로럴, 회화·추상 다색 패턴)과 **원래 주조색(Base Hue)**을 파악합니다.
2. **프로파일(무드 / 국가 / 업체) 선택**:
   - 사용자가 국가(예: 유럽, 일본, 중동, 동남아, 미국, 국내)나 특정 업체(바이어)를 지정한 경우 [market_profiles.md](./references/market_profiles.md)와 [style_presets.json](./references/style_presets.json)에서 해당 프로파일을 선택합니다.
   - 지정이 없으면 원본 패턴 성격에 맞는 기본 무드를 선택하거나, 필요 시 1줄로 확인합니다:
     - 화려한 플로럴·스카프·원보더 → `vivid-floral` (6종)
     - 양보더·포인트 컬러·다크 그라운드 변주 → `border-dual-tone` (6종)
     - 미스트·추상·고급 어패럴/유럽 무드 → `modern-muted` (6종)
     - 다색 회화/브러시 올오버(크림 바탕 보호) → `natural-earth` (5~6종)
3. **네이밍 & 출력 경로 확인**:
   - 기본 출력 폴더: 작업 워크스페이스 내 `Output` (사용자가 지정한 경로 우선).
   - 기본 파일명: `<원본코드> cw-1.tif`, `<원본코드> cw-2.tif`, ... (괄호 속 원단/프린트 사양 `(W2-50g-IN2p-P3)` 등은 사용자 요청에 따라 생략하거나 유지).
   - **원본 사양 유지**: 8-bit RGB, 원본 DPI·해상도 유지, 인쇄/RIP 호환을 위해 `tiffCompression: "none"` 기본 적용.

---

## 2. 컬러 조정 원칙 (우리회사 하우스 무드)

단순한 전체 Hue 회전만 하면 바탕의 크림/아이보리가 탁해지거나 촌스러운 형광 톤이 나옵니다. 다음 원칙을 지킵니다.

1. **원본 주조색 기준 상대 이동 (Hue Anchor)**:
   - 프리셋은 기준 원본 색상을 기준으로 설계되어 있으므로, 원본의 주조색(예: 레드 계열 vs 블루 계열 vs 옐로우/골드 계열)에 따라 Hue 오프셋을 보정합니다.
2. **바탕/하이라이트 보호**:
   - 원보더/양보더 그라데이션은 흰색이 아닌 **각 컬러의 파스텔 틴트**로 자연스럽게 빠지게 유지합니다.
   - 다색 회화/올오버 패턴은 `Hue/Saturation`의 **색상대별(Per-range: `blues`, `cyans`, `reds`, `yellows`, `greens`, `magentas`)** 조정을 사용해 크림·아이보리 하이라이트와 어두운 브러시 결을 보호합니다.
3. **2~3단계 조합 (`command_batch`)**:
   - `image.adjustments.hueSaturation` (주색상 이동 및 채도 제어)
   - `image.adjustments.colorBalance` (`preserveLuminosity: true`로 Shadows/Midtones/Highlights 색온도 통일)
   - 필요 시 `image.adjustments.selectiveColor` 또는 `image.adjustments.brightnessContrast` (다크 그라운드 변주나 포인트 컬러 분리 시)
4. **이중 보색 포인트 (Dual-Tone)**:
   - `border-dual-tone` 프로파일에서는 주조색(네이비/틸/퍼플)과 대비되는 포인트 꽃(코랄 오렌지/민트 등)이 살아나도록 특정 색상대(`reds`/`yellows` 등)의 Hue를 독립적으로 유지하거나 반대로 이동합니다.

---

## 3. 실행 및 검증

### 실행 스크립트
[run_colorway.py](./scripts/run_colorway.py)를 사용해 PhotoCraft MCP(`photocraft-cli mcp`)로 컬러웨이를 일괄 생성합니다.

```powershell
# 1) 프로파일 목록 확인
python ".agents\skills\photocraft-colorway\scripts\run_colorway.py" --list-profiles

# 2) 원본 미리보기만 먼저 추출 (시각 분석용)
python ".agents\skills\photocraft-colorway\scripts\run_colorway.py" `
  --input "Input\파일명.tif" `
  --preview-only "original_preview.png"

# 3) 프로파일 기반 컬러웨이 일괄 생성 (예: modern-muted 6종, 파일명 prefix 지정)
python ".agents\skills\photocraft-colorway\scripts\run_colorway.py" `
  --input "Input\R2003001-1 (W2-50g-IN2p-P3).tif" `
  --output-dir "Output" `
  --prefix "R2003001-1" `
  --profile "modern-muted" `
  --count 6
```

### 시각적 검증 및 토큰 절감 규칙 (필수)
- **프리뷰 튜닝 상한**: 프리뷰 이미지로 커스텀 JSON 파라미터를 실험할 때는 **최대 2회(초안 v1 → 보완 v2)** 이내로 마무리하고 즉시 본 생성(`run_colorway.py`)으로 넘어갑니다. 3회 이상 미세 튜닝을 반복하지 마세요.
- **대용량 파일(1억 픽셀 이상 / 수백 MB~1.5GB+) 처리 규칙**:
  - `run_colorway.py`는 `doc_open`에 `approve_high_memory: true`가 기본 적용되어 있어 1.5GB+ 파일도 바로 엽니다.
  - **`flatten` 모드(기본)**: `replaceColor`가 포함되고 원본이 **1.1억 픽셀**을 초과하면 PhotoCraft 단일 작업 메모리 상한(8,192 MB)을 넘지 않도록 **`run_colorway.py`가 자동으로 상하 N분할 무손실 타일 처리 → 원본 해상도·DPI 재결합**을 수행합니다. 에이전트가 별도 타일링 스크립트를 즉석에서 작성하지 말고 `--custom-json`으로 `run_colorway.py`에 넘기세요.
  - **`keep` 모드(레이어 유지)**: 타일 분할을 사용하지 않고 원본 레이어 위에 비파괴 조정 레이어(`layer.newAdjustmentLayer.*`)를 얹습니다. `replaceColor`는 조정 레이어를 지원하지 않으므로 **`keep` 모드에서는 반드시 `hueSaturation`(색상대별), `colorBalance`, `selectiveColor`만 사용**하세요. (이 명령어들은 1.4GB+ 파일에서도 메모리 상한 없이 1~2초 만에 동작합니다.)
- 생성이 끝나면 `--preview-dir`에 저장된 각 컬러웨이 썸네일(또는 `--contact-sheet` 비교 시트)을 **`read_file`로 직접 눈으로 확인**합니다.
- 다음 항목을 점검하고 명백한 결함이 있을 때만 해당 컬러웨이만 재생성합니다:
  - 그라데이션 밴딩·하이라이트 날림(클리핑) 여부
  - 어두운 영역 뭉개짐 여부
  - 컬러웨이 간 변별력 (비슷한 톤이 중복되지 않았는지)
  - 출력 파일 크기·해상도·파일명 규칙 준수 여부

---

## 3-1. PhotoCraft 보정 명령어 JSON 치트시트 (`command_list` 재조회 불필요)

`--custom-json` 파일 작성 시 아래 스키마를 바로 사용하세요. 매 세션마다 `mcp:command_list`를 반복 조회하지 마세요.

```json
{
  "colorways": [
    {
      "name": "cw-1 설명",
      "steps": [
        {
          "id": "image.adjustments.hueSaturation",
          "params": {
            "hue": 0, "saturation": 0, "lightness": 0,
            "reds":     { "hue": 15,  "saturation": 10, "lightness": 0 },
            "yellows":  { "hue": -10, "saturation": 0,  "lightness": 0 },
            "greens":   { "hue": 0,   "saturation": 0,  "lightness": 0 },
            "cyans":    { "hue": 20,  "saturation": 5,  "lightness": 0 },
            "blues":    { "hue": -15, "saturation": 0,  "lightness": 0 },
            "magentas": { "hue": 0,   "saturation": 0,  "lightness": 0 }
          }
        },
        {
          "id": "image.adjustments.colorBalance",
          "params": {
            "shadows": [0, 0, 0],
            "midtones": [10, 0, -10],
            "highlights": [0, 0, 0],
            "preserveLuminosity": true
          }
        },
        {
          "id": "image.adjustments.selectiveColor",
          "params": {
            "reds": [0, 0, 0, 0],
            "yellows": [0, 0, 0, 0],
            "greens": [0, 0, 0, 0],
            "cyans": [0, 0, 0, 0],
            "blues": [0, 0, 0, 0],
            "magentas": [0, 0, 0, 0],
            "whites": [0, 0, 0, 0],
            "neutrals": [0, 0, 0, 0],
            "blacks": [0, 0, 0, 0]
          }
        },
        {
          "id": "image.adjustments.replaceColor",
          "params": {
            "color": "#3A5F7D",
            "fuzziness": 45,
            "hue": 25,
            "saturation": 10,
            "lightness": 5
          }
        }
      ]
    }
  ]
}
```
> **주의**: `selectiveColor`의 각 색상대 값은 `[cyan, magenta, yellow, black]` 4원소 배열입니다. `replaceColor`는 `targetHex`가 아닌 `color` 키를 사용하며, `flatten` 모드에서만 사용할 수 있습니다.

---

## 4. 신규 국가 / 업체(바이어) 프로파일 추가 방법

사용자가 특정 업체나 수출국의 선호 컬러웨이 규칙을 알려주면:
1. [market_profiles.md](./references/market_profiles.md)의 **업체별(Buyer) 커스텀 프로파일** 표에 선호 무드·기피 색상·필수 포함 색상·기본 수량·파일명 규칙을 기록합니다.
2. [style_presets.json](./references/style_presets.json)의 `buyers` 항목에 해당 업체 키와 기본 매핑(`base_profile`, `count`, `overrides`)을 등록합니다.
3. 이후 사용자가 "○○업체 스타일로 컬러웨이 뽑아줘"라고 하면 `--buyer "업체명"`으로 즉시 재현합니다.
