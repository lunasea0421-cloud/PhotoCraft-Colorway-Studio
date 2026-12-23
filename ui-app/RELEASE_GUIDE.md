# PhotoCraft Colorway Studio — 배포 및 자동 업데이트 가이드

## 1. 단일 설치 파일 (NSIS) 빌드 방법
```powershell
cd ui-app
npx --yes @tauri-apps/cli@2 build --bundles nsis
```
- 생성 위치: `ui-app/src-tauri/target/release/bundle/nsis/PhotoCraft Colorway Studio_<버전>_x64-setup.exe`
- **설치 경로 선택**: 기본 경로(`%LOCALAPPDATA%\PhotoCraft Colorway Studio`)가 제공되며, 설치 마법사에서 유저가 원하는 폴더를 자유롭게 지정할 수 있습니다.
- **Python 불필요**: 컬러웨이 생성, 레퍼런스 분석, 주 색상 계산, 메모리 썸네일, 비교 시트 PNG 모두 Rust 네이티브로 통합되어 있어 별도 런타임 설치가 필요 없습니다.

---

## 2. GitHub Releases 자동 업데이트 설정

### 2-1. 서명 키페어 생성 (최초 1회)
```powershell
cd ui-app
npx --yes @tauri-apps/cli@2 signer generate -w "$env:USERPROFILE\.tauri\photocraft-studio.key"
```
- 출력된 **Public Key** 문자열을 `ui-app/src-tauri/tauri.conf.json`의 `plugins.updater.pubkey`에 붙여넣습니다.
- Private Key 파일(`photocraft-studio.key`)은 **절대 Git에 커밋하지 말고** 안전한 로컬/GitHub Secrets에 보관합니다.

### 2-2. 업데이트 배포 저장소 설정 (Private 소스코드 유지 가능)
- **권장 방식 (사내/Private 소스코드 보호)**:
  - 소스 코드 저장소는 **Private**으로 유지
  - 배포 파일(`*-setup.exe`, `*.sig`, `latest.json`)만 올리는 **별도 Public 릴리즈 전용 저장소** (또는 사내 웹서버/NAS HTTP 경로)를 만들어 `tauri.conf.json`의 `plugins.updater.endpoints`에 등록:
    ```json
    "endpoints": [
      "https://github.com/<ORG>/<RELEASE_REPO>/releases/latest/download/latest.json"
    ]
    ```

### 2-3. 새 버전 릴리즈 빌드 (서명 포함)
1. `ui-app/src-tauri/tauri.conf.json` 및 `ui-app/src-tauri/Cargo.toml`의 `version`을 올립니다 (예: `0.1.0` → `0.2.0`).
2. `tauri.conf.json`의 `bundle.createUpdaterArtifacts`를 `true`로 설정합니다.
3. 환경변수에 개인키를 넣고 빌드합니다:
   ```powershell
   $env:TAURI_SIGNING_PRIVATE_KEY = Get-Content "$env:USERPROFILE\.tauri\photocraft-studio.key" -Raw
   $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "<설정한 비밀번호>"
   cd ui-app
   npx --yes @tauri-apps/cli@2 build --bundles nsis
   ```
4. 생성된 `*-setup.exe`와 `*-setup.exe.sig`, 그리고 `latest.json`을 릴리즈에 업로드하면, 실행 중인 유저 PC들이 **자동으로(시작 5초 후 + 4시간 주기)** 새 버전을 감지해 상단 배너로 알려주고 유저 승인 시 원클릭 업데이트합니다.

---

## 3. 개발용 캐시(`target/`) 용량 정리
배포용 `*-setup.exe`를 별도 폴더로 복사한 뒤, 개발 중간 캐시(약 1~2 GB)는 언제든 아래 명령으로 안전하게 비울 수 있습니다:
```powershell
cd ui-app/src-tauri
cargo clean
```
