# PhotoCraft Colorway Studio

원단·텍스타일 디자인(`.tif`, `.psd`, `.pcraft`)의 컬러웨이(`cw-1`, `cw-2`, ...)를 **PhotoCraft MCP** 기반으로 빠르고 일관되게 생성·검수하는 초경량 Rust + Tauri v2 데스크톱 애플리케이션입니다.

## 다운로드 (Windows x64)
- [최신 릴리즈 페이지에서 설치 파일(`*-setup.exe`) 다운로드](https://github.com/lunasea0421-cloud/PhotoCraft-Colorway-Studio/releases/latest)
- 설치 시 기본 경로가 제공되며 원하는 설치 폴더를 직접 지정할 수 있습니다.
- 실행 파일 및 단일 설치 파일에 Rust 네이티브 엔진과 프리셋이 모두 내장되어 있어 **Python 설치가 필요 없습니다.**

## 주요 기능
- **빠른 프리셋 (직접 실행)**: AI 에이전트 없이도 하우스 무드 4종(`vivid-floral`, `modern-muted`, `border-dual-tone`, `natural-earth`), 수출 시장별 기본값, 레퍼런스 무드 이미지, 주 색상 팔레트(포토샵 스타일 색상 피커/색상환/스포이드) 기반 컬러웨이 일괄 생성
- **AI 에이전트 모드 (`agy`)**: Antigravity CLI와 연동한 자연어 컬러웨이 생성 및 개별 컬러웨이 부분 수정
- **멀티레이어 자동 감지**: 레이어 유지(비파괴 조정 레이어 + `tiffLayers: true`) 또는 레이어 병합 선택 지원
- **순수 메모리 썸네일 & 비교 시트**: 디스크 캐시 없이 메모리에서 즉시 미리보기, 확대창 좌우 이동 및 `Space` 홀드 원본 비교, 비교 시트 PNG 원클릭 생성
- **자동 업데이트**: 새 릴리즈 배포 시 자동 알림 및 사용자 승인 후 원클릭 업데이트

## 필수 / 선택 요구사항
- **필수**: [PhotoCraft](https://photocraft.app) (`photocraft-cli.exe` — 앱 내 상단 상태 배지에서 경로 직접 지정 가능)
- **선택 (AI 모드용)**: Antigravity CLI (`agy`) — 미설치 시에도 **빠른 프리셋 모드**는 제한 없이 동작합니다.

## 배포 및 빌드 가이드
자세한 빌드·서명·자동 업데이트 배포 절차는 [ui-app/RELEASE_GUIDE.md](ui-app/RELEASE_GUIDE.md)를 참고하세요.
