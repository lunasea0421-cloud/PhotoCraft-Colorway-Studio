# PhotoCraft_MCP 워크스페이스 지침

이 워크스페이스는 **PhotoCraft MCP**를 활용한 원단·텍스타일 디자인 컬러웨이 제작 전용 공간입니다.

## 기본 폴더 규칙
- **입력 파일**: `Input/`
- **출력 파일**: `Output/` (별도 지정이 없으면 `<원본코드> cw-1.tif`, `<원본코드> cw-2.tif` 형식으로 저장)

## 컬러웨이 제작 규칙
- 컬러웨이 요청 시 프로젝트 전용 스킬 **`photocraft-colorway`** (`.agents/skills/photocraft-colorway/SKILL.md`)를 최우선으로 로드하여 따릅니다.
- 작업 전 반드시 원본 미리보기를 확인하고, 요청된 수출 국가·업체(바이어) 또는 패턴 유형에 맞는 무드 프로파일(`vivid-floral`, `modern-muted`, `border-dual-tone`, `natural-earth`)을 적용합니다.
- 저장 시 원본 해상도·DPI·8-bit RGB를 유지하며, 인쇄/RIP 호환을 위해 기본 `tiffCompression: "none"`으로 저장합니다.
- 생성 완료 후 반드시 프리뷰 썸네일을 시각적으로 검수한 뒤 보고합니다.
