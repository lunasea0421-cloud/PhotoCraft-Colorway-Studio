use crate::colorway_engine::{
    self, apply_preserve_light_ground, apply_reference_mood, build_lut_colorways_from_targets,
    build_recolor_colorways_from_variants, expand_colorways, to_adjustment_layer_steps,
    ColorwaySpec, PhotoCraftMcpClient, RecolorVariantSpec,
};
use crate::presets::load_style_presets;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::Mutex;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn default_color_intensity() -> u32 {
    100
}

fn default_recolor_softness() -> u32 {
    55
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PhotoCraftStatus {
    pub available: bool,
    pub path: String,
    pub version: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgyStatus {
    pub available: bool,
    pub path: String,
    pub version: String,
    pub logged_in: bool,
    pub account_info: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunJobRequest {
    pub mode: String, // "ai" | "preset"
    pub input_file: String,
    #[serde(default)]
    pub output_dir: Option<String>,
    pub prefix: String,
    pub profile: String,
    pub market: String,
    pub buyer: String,
    pub count: u32,
    pub extra_prompt: String,
    pub reference_image_path: Option<String>,
    #[serde(default)]
    pub target_colors: Vec<String>,
    #[serde(default)]
    pub palette_mode: String, // "" | "individual" | "recolor"
    #[serde(default)]
    pub recolor_variants: Vec<RecolorVariantSpec>,
    #[serde(default = "default_color_intensity")]
    pub color_intensity: u32,
    #[serde(default = "default_recolor_softness")]
    pub recolor_softness: u32,
    #[serde(default)]
    pub layer_mode: String, // "" | "flatten" | "keep"
    #[serde(default)]
    pub preserve_light_ground: bool,
    #[serde(default)]
    pub clean_existing: bool,
    #[serde(default)]
    pub photocraft_cli_path: Option<String>,
    pub model: String,
    pub conversation_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JobEvent {
    pub kind: String, // "started" | "init" | "stage" | "progress" | "log" | "delta" | "completed" | "error" | "cancelled"
    pub stage: Option<String>,
    pub message: String,
    pub conversation_id: Option<String>,
    pub raw_json: Option<String>,
    #[serde(default)]
    pub progress: Option<(u32, u32)>,
    #[serde(default)]
    pub created_file: Option<String>,
}

#[derive(Default)]
pub struct RunnerState {
    pub active_pid: Arc<Mutex<Option<u32>>>,
}

pub fn find_photocraft_binary(custom_path: Option<&str>) -> Option<PathBuf> {
    if let Some(c) = custom_path {
        let p = PathBuf::from(c.trim());
        if !c.trim().is_empty() && p.is_file() {
            return Some(p);
        }
    }

    let default_pf = PathBuf::from(r"C:\Program Files\PhotoCraft\photocraft-cli.exe");
    if default_pf.is_file() {
        return Some(default_pf);
    }

    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let candidate = PathBuf::from(local)
            .join("PhotoCraft")
            .join("photocraft-cli.exe");
        if candidate.is_file() {
            return Some(candidate);
        }
    }

    if let Ok(pf86) = std::env::var("ProgramFiles(x86)") {
        let candidate = PathBuf::from(pf86)
            .join("PhotoCraft")
            .join("photocraft-cli.exe");
        if candidate.is_file() {
            return Some(candidate);
        }
    }

    // Check PATH via `where`
    let mut where_cmd = std::process::Command::new("where");
    where_cmd.arg("photocraft-cli.exe");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        where_cmd.creation_flags(CREATE_NO_WINDOW);
    }
    if let Ok(out) = where_cmd.output() {
        if out.status.success() {
            let s = String::from_utf8_lossy(&out.stdout);
            if let Some(first) = s.lines().find(|l| !l.trim().is_empty()) {
                let p = PathBuf::from(first.trim());
                if p.is_file() {
                    return Some(p);
                }
            }
        }
    }

    None
}

pub async fn check_photocraft_status(custom_path: Option<&str>) -> PhotoCraftStatus {
    let Some(bin) = find_photocraft_binary(custom_path) else {
        return PhotoCraftStatus {
            available: false,
            path: String::new(),
            version: String::new(),
            message: "PhotoCraft가 설치되어 있지 않거나 기본 경로에서 찾을 수 없습니다.".to_string(),
        };
    };

    let bin_str = bin.to_string_lossy().to_string();
    let mut ver_cmd = Command::new(&bin);
    ver_cmd.arg("--version");
    #[cfg(windows)]
    ver_cmd.creation_flags(CREATE_NO_WINDOW);

    let version = match ver_cmd.output().await {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).trim().to_string(),
        _ => "설치됨".to_string(),
    };

    PhotoCraftStatus {
        available: true,
        path: bin_str.clone(),
        version: version.clone(),
        message: format!("PhotoCraft 연결 준비 완료 ({})", version),
    }
}

pub fn find_agy_binary() -> Option<PathBuf> {
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let candidate = PathBuf::from(local_app_data)
            .join("agy")
            .join("bin")
            .join("agy.exe");
        if candidate.exists() {
            return Some(candidate);
        }
    }
    // Fallback to PATH lookup
    Some(PathBuf::from("agy"))
}

pub async fn check_agy_status() -> AgyStatus {
    let bin = find_agy_binary().unwrap_or_else(|| PathBuf::from("agy"));
    let bin_str = bin.to_string_lossy().to_string();

    let mut ver_cmd = Command::new(&bin);
    ver_cmd.arg("--version");
    #[cfg(windows)]
    ver_cmd.creation_flags(CREATE_NO_WINDOW);

    let ver_out = match ver_cmd.output().await {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).trim().to_string(),
        _ => {
            return AgyStatus {
                available: false,
                path: bin_str,
                version: String::new(),
                logged_in: false,
                account_info: "agy CLI가 설치되어 있지 않습니다.".to_string(),
            }
        }
    };

    let mut login_cmd = Command::new(&bin);
    login_cmd.args(["login", "--status"]);
    #[cfg(windows)]
    login_cmd.creation_flags(CREATE_NO_WINDOW);

    let (logged_in, account_info) = match login_cmd.output().await {
        Ok(o) => {
            let stdout = String::from_utf8_lossy(&o.stdout).trim().to_string();
            let stderr = String::from_utf8_lossy(&o.stderr).trim().to_string();
            let info = if !stdout.is_empty() { stdout } else { stderr };
            (o.status.success(), info)
        }
        Err(e) => (false, format!("인증 상태 확인 실패: {}", e)),
    };

    AgyStatus {
        available: true,
        path: bin_str,
        version: ver_out,
        logged_in,
        account_info,
    }
}

fn make_event(
    kind: &str,
    stage: Option<&str>,
    message: String,
    conversation_id: Option<String>,
    raw_json: Option<String>,
) -> JobEvent {
    JobEvent {
        kind: kind.into(),
        stage: stage.map(|s| s.into()),
        message,
        conversation_id,
        raw_json,
        progress: None,
        created_file: None,
    }
}

pub fn resolve_output_dir(workspace_root: &Path, custom: Option<&str>) -> PathBuf {
    if let Some(dir) = custom {
        let trimmed = dir.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    workspace_root.join("Output")
}

fn clean_existing_cw_files(out_dir: &Path, prefix: &str) -> usize {
    let mut removed = 0;
    let pref_lower = format!("{} cw-", prefix.trim().to_lowercase());
    let Ok(rd) = std::fs::read_dir(out_dir) else {
        return 0;
    };
    for item in rd.flatten() {
        let p = item.path();
        if !p.is_file() {
            continue;
        }
        let name = p
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_lowercase();
        if name.starts_with(&pref_lower) && (name.ends_with(".tif") || name.ends_with(".tiff")) {
            if std::fs::remove_file(&p).is_ok() {
                removed += 1;
            }
        }
    }
    removed
}

pub fn resolve_skill_dir(workspace_root: &Path) -> Option<PathBuf> {
    let mut candidates = Vec::new();
    candidates.push(workspace_root.join(".agents").join("skills").join("photocraft-colorway"));
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let home = PathBuf::from(profile);
        candidates.push(
            home.join("Documents")
                .join("Antigravity")
                .join("PhotoCraft_MCP")
                .join(".agents")
                .join("skills")
                .join("photocraft-colorway"),
        );
        candidates.push(
            home.join(".gemini")
                .join("config")
                .join("skills")
                .join("photocraft-colorway"),
        );
    }
    if let Ok(exe) = std::env::current_exe() {
        for ancestor in exe.ancestors().skip(1).take(5) {
            candidates.push(ancestor.join(".agents").join("skills").join("photocraft-colorway"));
        }
    }
    candidates
        .into_iter()
        .find(|p| p.join("SKILL.md").exists() && p.join("scripts").join("run_colorway.py").exists())
}

fn build_ai_prompt(req: &RunJobRequest, out_dir: &Path, workspace_root: &Path) -> String {
    // If continuing an existing conversation for targeted refinement
    if req
        .conversation_id
        .as_deref()
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false)
    {
        return format!(
            "{}\n\n수정 완료 후 출력 폴더({})의 해당 파일을 덮어쓰기(또는 요청한 파일명으로 저장)하고, 프리뷰 썸네일을 시각적으로 검수한 뒤 변경 사항을 한국어로 간결하게 보고해 주세요.",
            req.extra_prompt.trim(),
            out_dir.display()
        );
    }

    let mut lines = Vec::new();
    lines.push(format!(
        "photocraft-colorway 스킬과 AGENTS.md 규칙에 따라 아래 원본 파일의 컬러웨이 {}종을 제작해 주세요.",
        req.count
    ));
    lines.push(format!("- 원본 파일: {}", req.input_file));
    lines.push(format!(
        "- 출력 경로 및 파일명: {0}\\{1} cw-1.tif ~ {0}\\{1} cw-{2}.tif",
        out_dir.display(),
        req.prefix,
        req.count
    ));

    if !req.profile.is_empty() && req.profile != "auto" {
        lines.push(format!("- 적용 무드 프로파일: {}", req.profile));
    } else {
        lines.push("- 적용 무드 프로파일: 원본 패턴과 레퍼런스에 가장 어울리는 프로파일 자동 선택".to_string());
    }

    if !req.market.trim().is_empty() {
        lines.push(format!("- 대상 수출 시장: {}", req.market.trim()));
    }
    if !req.buyer.trim().is_empty() {
        lines.push(format!("- 대상 업체(바이어): {}", req.buyer.trim()));
    }
    if let Some(ref ref_img) = req.reference_image_path {
        if !ref_img.trim().is_empty() {
            lines.push(format!(
                "- 레퍼런스 컬러 무드 이미지(반드시 시각적으로 확인 후 이 무드를 반영): {}",
                ref_img
            ));
        }
    }
    let is_recolor = req.palette_mode == "recolor" && !req.recolor_variants.is_empty();
    if is_recolor {
        lines.push(format!(
            "- 작업 방식: **통합 리컬러링** (각 색별 개별 컬러웨이를 만드는 것이 아니라, 아래 지정된 색상 조합을 **하나의 디자인 안에 비율대로 모두 배색**하여 총 {}종 시안을 제작)",
            req.recolor_variants.len()
        ));
        for (vi, v) in req.recolor_variants.iter().enumerate() {
            let k = v.colors.len();
            let desc = v
                .colors
                .iter()
                .enumerate()
                .map(|(ci, hex)| {
                    let role = if ci == 0 {
                        "메인"
                    } else if ci == k.saturating_sub(1) && k >= 3 {
                        "포인트(가장 적게)"
                    } else {
                        "서브"
                    };
                    let pct = v.ratios.get(ci).copied().unwrap_or(0);
                    format!("{} {} (약 {}%)", role, hex, pct)
                })
                .collect::<Vec<_>>()
                .join(", ");
            lines.push(format!("  - cw-{}: {}", vi + 1, desc));
        }
        if req.color_intensity != 100 {
            let desc = if req.color_intensity <= 55 {
                "매우 연하고 은은한 파스텔·뮤트 톤으로 채도를 크게 낮춰"
            } else if req.color_intensity <= 85 {
                "연하고 차분한 뮤트 톤으로 채도를 낮춰"
            } else if req.color_intensity >= 165 {
                "매우 비비드하고 선명한 고채도 발색으로"
            } else if req.color_intensity >= 120 {
                "비비드하고 선명하게 채도를 높여"
            } else {
                "원본 결을 살려 자연스럽게"
            };
            lines.push(format!(
                "- 색상 적용 강도: {}% ({} 표현해 주세요)",
                req.color_intensity, desc
            ));
        }
        let soft_desc = if req.recolor_softness >= 75 {
            "수채화·그라데이션 번짐과 원본 어두운 음영/밝은 하이라이트 계조를 최대한 부드럽게 유지하며"
        } else if req.recolor_softness <= 25 {
            "색상 영역을 또렷하고 선명하게 구분하여"
        } else {
            "경계가 뚝 잘리지 않도록 원본 그라데이션과 음영을 자연스럽게 보존하며"
        };
        lines.push(format!(
            "- 그라데이션 부드러움: {}% ({} 배색해 주세요)",
            req.recolor_softness, soft_desc
        ));
    } else if !req.target_colors.is_empty() {
        let palette_desc = req
            .target_colors
            .iter()
            .enumerate()
            .map(|(i, c)| format!("cw-{}={}", i + 1, c))
            .collect::<Vec<_>>()
            .join(", ");
        lines.push(format!(
            "- 사용자 지정 주 색상 팔레트 (각 컬러웨이의 주 색상이 아래 HEX 색상에 정확히 맞도록 배색): {}",
            palette_desc
        ));
        if req.color_intensity != 100 {
            let desc = if req.color_intensity <= 55 {
                "매우 연하고 은은한 파스텔·뮤트 톤으로 채도를 크게 낮춰"
            } else if req.color_intensity <= 85 {
                "연하고 차분한 뮤트 톤으로 채도를 낮춰"
            } else if req.color_intensity >= 165 {
                "매우 비비드하고 선명한 고채도 발색으로"
            } else if req.color_intensity >= 120 {
                "비비드하고 선명하게 채도를 높여"
            } else {
                "원본 결을 살려 자연스럽게"
            };
            lines.push(format!(
                "- 색상 적용 강도: {}% ({} 표현해 주세요)",
                req.color_intensity, desc
            ));
        }
    }
    if let Some(skill_dir) = resolve_skill_dir(workspace_root) {
        let skill_md = skill_dir.join("SKILL.md");
        let run_script = skill_dir.join("scripts").join("run_colorway.py");
        lines.push(format!("- 스킬 지침 경로(별도 경로 탐색 금지, 바로 읽기): {}", skill_md.display()));
        lines.push(format!("- 실행 스크립트 경로: {}", run_script.display()));
    }
    if req.layer_mode == "keep" {
        lines.push("- 레이어 처리 방식: 원본 레이어 구조를 유지한 채 조정 레이어(layer.newAdjustmentLayer.*)로 색보정하고 tiffLayers: true로 저장 (`--layer-mode keep`, replaceColor 사용 금지 — lut_mappings(3D LUT) 또는 색상대별 hueSaturation/colorBalance/selectiveColor 사용)".to_string());
    } else if req.layer_mode == "flatten" {
        lines.push("- 레이어 처리 방식: 레이어를 병합(layer.flattenImage)하여 단일 레이어 TIFF로 저장 (`--layer-mode flatten`, 직물 경계·프린징 방지를 위해 replaceColor 대신 lut_mappings(Oklab 3D LUT) 우선 사용)".to_string());
    }
    if req.preserve_light_ground {
        lines.push("- 바탕 보호: 흰색/아이보리 등 밝은 바탕의 명도와 색감을 최대한 유지하고 모티브 위주로 색을 변경해 주세요.".to_string());
    }
    if !req.extra_prompt.trim().is_empty() {
        lines.push(format!("- 추가 요청사항: {}", req.extra_prompt.trim()));
    }

    lines.push(
        "- 작업 절차: 위 SKILL.md 치트시트 참고(command_list 반복 조회 금지) → 원본 미리보기 확인 → 프리뷰 튜닝은 최대 2회 이내로 확정 → run_colorway.py 실행 → 결과 썸네일 시각 검수 → 완료 보고."
            .to_string(),
    );

    lines.join("\n")
}

fn emit_event(app: &AppHandle, event: JobEvent) {
    let _ = app.emit("job-event", event);
}

pub async fn run_job(
    app: AppHandle,
    workspace_root: PathBuf,
    req: RunJobRequest,
    active_pid: Arc<Mutex<Option<u32>>>,
) {
    {
        let guard = active_pid.lock().await;
        if guard.is_some() {
            emit_event(
                &app,
                make_event(
                    "error",
                    None,
                    "이미 다른 작업이 실행 중입니다. 완료되거나 중단 후 다시 시도해 주세요.".into(),
                    None,
                    None,
                ),
            );
            return;
        }
    }

    let out_dir = resolve_output_dir(&workspace_root, req.output_dir.as_deref());
    let _ = std::fs::create_dir_all(&out_dir);

    if req.clean_existing && req.conversation_id.as_deref().unwrap_or("").is_empty() {
        let removed = clean_existing_cw_files(&out_dir, &req.prefix);
        if removed > 0 {
            emit_event(
                &app,
                make_event(
                    "log",
                    Some("init"),
                    format!("기존 '{}' cw 파일 {}개 정리 완료", req.prefix, removed),
                    None,
                    None,
                ),
            );
        }
    }

    if req.mode == "preset" {
        run_preset_direct(app, workspace_root, out_dir, req, active_pid).await;
    } else {
        run_agy_cli(app, workspace_root, out_dir, req, active_pid).await;
    }
}

async fn run_agy_cli(
    app: AppHandle,
    workspace_root: PathBuf,
    out_dir: PathBuf,
    req: RunJobRequest,
    active_pid: Arc<Mutex<Option<u32>>>,
) {
    let agy_bin = find_agy_binary().unwrap_or_else(|| PathBuf::from("agy"));
    let prompt = build_ai_prompt(&req, &out_dir, &workspace_root);

    emit_event(
        &app,
        make_event(
            "started",
            Some("init"),
            format!("Antigravity CLI 호출 시작 ({})", req.prefix),
            req.conversation_id.clone(),
            None,
        ),
    );

    let mut cmd = Command::new(&agy_bin);
    cmd.arg("-p")
        .arg(&prompt)
        .args(["--output-format", "stream-json"])
        .arg("--dangerously-skip-permissions")
        .current_dir(&workspace_root)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    if !req.model.trim().is_empty() && req.model != "default" {
        cmd.args(["--model", req.model.trim()]);
    }
    if let Some(ref conv_id) = req.conversation_id {
        if !conv_id.trim().is_empty() {
            cmd.args(["--conversation", conv_id.trim()]);
        }
    }

    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            emit_event(&app, make_event("error", None, format!("agy CLI 실행 실패: {}", e), None, None));
            return;
        }
    };

    if let Some(pid) = child.id() {
        *active_pid.lock().await = Some(pid);
    }

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let app_err = app.clone();
    let stderr_task = tokio::spawn(async move {
        if let Some(err_stream) = stderr {
            let mut reader = BufReader::new(err_stream).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                if !line.trim().is_empty() {
                    emit_event(&app_err, make_event("log", None, format!("[stderr] {}", line), None, None));
                }
            }
        }
    });

    let mut final_conv_id = req.conversation_id.clone();

    if let Some(out_stream) = stdout {
        let mut reader = BufReader::new(out_stream).lines();
        while let Ok(Some(line)) = reader.next_line().await {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(trimmed) {
                let ev = val.get("event").and_then(|v| v.as_str()).unwrap_or("");
                match ev {
                    "init" => {
                        if let Some(cid) = val.get("conversation_id").and_then(|v| v.as_str()) {
                            final_conv_id = Some(cid.to_string());
                        }
                        emit_event(
                            &app,
                            make_event(
                                "init",
                                Some("analyzing"),
                                "세션 초기화 완료 — 원본 및 스킬 분석 중...".into(),
                                final_conv_id.clone(),
                                Some(trimmed.to_string()),
                            ),
                        );
                    }
                    "step_update" => {
                        if let Some(su) = val.get("step_update") {
                            let step_type = su
                                .get("step_type")
                                .and_then(|v| v.as_str())
                                .unwrap_or("step");
                            let state = su.get("state").and_then(|v| v.as_str()).unwrap_or("");
                            let delta = su
                                .get("text_delta")
                                .and_then(|v| v.as_str())
                                .unwrap_or("");

                            if !delta.is_empty() {
                                emit_event(
                                    &app,
                                    make_event("delta", Some("generating"), delta.to_string(), final_conv_id.clone(), None),
                                );
                            } else if step_type != "user_input" {
                                let inferred_stage = if step_type.contains("tool")
                                    || step_type.contains("command")
                                {
                                    "generating"
                                } else {
                                    "analyzing"
                                };
                                emit_event(
                                    &app,
                                    make_event(
                                        "stage",
                                        Some(inferred_stage),
                                        format!("[{}] {}", step_type, state),
                                        final_conv_id.clone(),
                                        Some(trimmed.to_string()),
                                    ),
                                );
                            }
                        }
                    }
                    "result" => {
                        let res = val.get("result");
                        let status = res
                            .and_then(|r| r.get("status"))
                            .and_then(|v| v.as_str())
                            .unwrap_or("DONE");
                        let duration = res
                            .and_then(|r| r.get("duration_seconds"))
                            .and_then(|v| v.as_f64())
                            .unwrap_or(0.0);
                        let resp_text = res
                            .and_then(|r| r.get("response"))
                            .and_then(|v| v.as_str())
                            .unwrap_or("");

                        emit_event(
                            &app,
                            make_event(
                                "completed",
                                Some("done"),
                                format!("완료 ({}, {:.1}초)\n{}", status, duration, resp_text),
                                final_conv_id.clone(),
                                Some(trimmed.to_string()),
                            ),
                        );
                    }
                    _ => {
                        emit_event(
                            &app,
                            make_event("log", None, trimmed.to_string(), final_conv_id.clone(), Some(trimmed.to_string())),
                        );
                    }
                }
            } else {
                emit_event(&app, make_event("log", None, trimmed.to_string(), final_conv_id.clone(), None));
            }
        }
    }

    let _ = stderr_task.await;
    let status = child.wait().await;
    let was_cleared = {
        let mut guard = active_pid.lock().await;
        let cleared = guard.is_none();
        *guard = None;
        cleared
    };

    if was_cleared {
        emit_event(
            &app,
            make_event("cancelled", Some("cancelled"), "사용자 요청으로 작업을 중단했습니다.".into(), final_conv_id, None),
        );
    } else if let Ok(st) = status {
        if !st.success() {
            emit_event(
                &app,
                make_event(
                    "error",
                    Some("error"),
                    format!("agy 프로세스가 비정상 종료되었습니다 (exit: {:?})", st.code()),
                    final_conv_id,
                    None,
                ),
            );
        }
    }
}

async fn run_preset_direct(
    app: AppHandle,
    workspace_root: PathBuf,
    out_dir: PathBuf,
    req: RunJobRequest,
    active_pid: Arc<Mutex<Option<u32>>>,
) {
    let Some(cli_path) = find_photocraft_binary(req.photocraft_cli_path.as_deref()) else {
        emit_event(
            &app,
            make_event(
                "error",
                Some("error"),
                "PhotoCraft CLI(photocraft-cli.exe)를 찾을 수 없습니다. 상단의 [PhotoCraft 미설치] 배지를 눌러 설치 안내 또는 경로를 지정해 주세요.".into(),
                None,
                None,
            ),
        );
        return;
    };

    let input_path = PathBuf::from(&req.input_file);
    if !input_path.is_file() {
        emit_event(
            &app,
            make_event(
                "error",
                Some("error"),
                format!("원본 파일을 찾을 수 없습니다: {}", req.input_file),
                None,
                None,
            ),
        );
        return;
    }

    let presets = match load_style_presets(&workspace_root) {
        Ok(p) => p,
        Err(e) => {
            emit_event(&app, make_event("error", Some("error"), e, None, None));
            return;
        }
    };

    let has_explicit_profile = !req.profile.is_empty() && req.profile != "auto";
    let has_market = !req.market.trim().is_empty();
    let is_recolor = req.palette_mode == "recolor" && !req.recolor_variants.is_empty();
    let has_targets = !req.target_colors.is_empty();
    let ref_path_opt = req
        .reference_image_path
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    let has_ref = ref_path_opt.as_ref().map(|p| p.is_file()).unwrap_or(false);

    let desc = if is_recolor {
        format!("통합 리컬러링 {}종 (다중 Oklch 3D LUT)", req.recolor_variants.len())
    } else if has_targets {
        format!("지정 주 색상 {}종 ({})", req.target_colors.len(), req.target_colors.join(", "))
    } else if has_ref {
        "레퍼런스 무드 자동 매칭".to_string()
    } else if has_explicit_profile {
        format!("프로파일: {}", req.profile)
    } else if has_market {
        format!("수출 시장 기본값: {}", req.market.trim())
    } else {
        "프로파일: modern-muted (기본값)".to_string()
    };

    let effective_count = if is_recolor {
        req.recolor_variants.len() as u32
    } else if has_targets {
        req.target_colors.len() as u32
    } else {
        req.count.max(1)
    };

    emit_event(
        &app,
        JobEvent {
            kind: "started".into(),
            stage: Some("analyzing".into()),
            message: format!("빠른 프리셋 실행 시작 (Rust 네이티브) — {}, 수량: {}종", desc, effective_count),
            conversation_id: None,
            raw_json: None,
            progress: Some((0, effective_count)),
            created_file: None,
        },
    );

    // 1. Analyze reference mood if provided
    let ref_mood = if let Some(ref rp) = ref_path_opt {
        if rp.is_file() {
            let rp_clone = rp.clone();
            match tokio::task::spawn_blocking(move || colorway_engine::analyze_reference_mood_native(&rp_clone)).await {
                Ok(Ok(mood)) => {
                    emit_event(
                        &app,
                        make_event(
                            "log",
                            Some("analyzing"),
                            format!("레퍼런스 분석: {} -> {}", rp.file_name().and_then(|n| n.to_str()).unwrap_or(""), mood.summary),
                            None,
                            None,
                        ),
                    );
                    Some(mood)
                }
                Ok(Err(e)) => {
                    emit_event(&app, make_event("log", Some("analyzing"), format!("레퍼런스 분석 경고: {}", e), None, None));
                    None
                }
                Err(_) => None,
            }
        } else {
            None
        }
    } else {
        None
    };

    // 2. Resolve colorways list
    let mut colorways: Vec<ColorwaySpec> = if is_recolor {
        let inp_clone = input_path.clone();
        let vars_clone = req.recolor_variants.clone();
        let preserve_bg = req.preserve_light_ground;
        let intensity = req.color_intensity;
        let softness = req.recolor_softness;

        emit_event(
            &app,
            make_event(
                "log",
                Some("analyzing"),
                format!("원본 다중 색상 클러스터(Oklab K-Means) 분석 및 통합 리컬러링 3D LUT 생성 중... (시안 {}종, 강도 {}%, 부드러움 {}%)", vars_clone.len(), intensity, softness),
                None,
                None,
            ),
        );

        let lut_res = tokio::task::spawn_blocking(move || {
            build_recolor_colorways_from_variants(&vars_clone, &inp_clone, preserve_bg, intensity, softness)
        })
        .await
        .map_err(|e| format!("통합 리컬러링 3D LUT 생성 스레드 오류: {}", e))
        .and_then(|r| r);

        match lut_res {
            Ok(list) => list,
            Err(e) => {
                emit_event(&app, make_event("error", Some("error"), e, None, None));
                return;
            }
        }
    } else if has_targets {
        let inp_clone = input_path.clone();
        let targets_clone = req.target_colors.clone();
        let preserve_bg = req.preserve_light_ground;
        let intensity = req.color_intensity;

        emit_event(
            &app,
            make_event(
                "log",
                Some("analyzing"),
                format!("원본 색상 클러스터 분석 및 Oklch 3D LUT 생성 중... (목표 {}종, 강도 {}%)", targets_clone.len(), intensity),
                None,
                None,
            ),
        );

        let lut_res = tokio::task::spawn_blocking(move || {
            build_lut_colorways_from_targets(&targets_clone, &inp_clone, preserve_bg, intensity)
        })
        .await
        .map_err(|e| format!("3D LUT 생성 스레드 오류: {}", e))
        .and_then(|r| r);

        match lut_res {
            Ok(list) => list,
            Err(e) => {
                emit_event(&app, make_event("error", Some("error"), e, None, None));
                return;
            }
        }
    } else {
        let profile_id = if has_explicit_profile {
            req.profile.clone()
        } else if has_market {
            presets
                .markets
                .get(req.market.trim())
                .map(|m| m.default_profile.clone())
                .unwrap_or_else(|| "modern-muted".to_string())
        } else if let Some(ref rm) = ref_mood {
            if rm.avg_s >= 0.46 {
                "vivid-floral".to_string()
            } else {
                "modern-muted".to_string()
            }
        } else {
            "modern-muted".to_string()
        };

        let Some(prof) = presets.profiles.get(&profile_id) else {
            emit_event(
                &app,
                make_event("error", Some("error"), format!("알 수 없는 프로파일: {}", profile_id), None, None),
            );
            return;
        };

        let base: Vec<ColorwaySpec> = prof
            .colorways
            .iter()
            .map(|c| ColorwaySpec {
                name: c.name.clone(),
                steps: c.steps.clone(),
            })
            .collect();
        expand_colorways(&base, effective_count as usize)
    };

    if let Some(ref rm) = ref_mood {
        apply_reference_mood(&mut colorways, rm);
    }
    if req.preserve_light_ground {
        apply_preserve_light_ground(&mut colorways);
    }

    // 3. Connect to PhotoCraft MCP directly
    let read_root = input_path.parent().unwrap_or_else(|| Path::new("."));
    let input_name = input_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");

    let mut client = match PhotoCraftMcpClient::spawn(&cli_path, read_root, &out_dir, Some(active_pid.clone())).await {
        Ok(c) => c,
        Err(e) => {
            *active_pid.lock().await = None;
            emit_event(&app, make_event("error", Some("error"), e, None, None));
            return;
        }
    };

    let mut done_count: u32 = 0;
    let total = colorways.len() as u32;
    let mut job_err: Option<String> = None;

    for (idx, cw) in colorways.iter().enumerate() {
        // Check if cancelled by user
        if active_pid.lock().await.is_none() {
            break;
        }

        let cw_num = idx + 1;
        let out_name = format!("{} cw-{}.tif", req.prefix.trim(), cw_num);
        let out_full = out_dir.join(&out_name);

        let step_res: Result<(), String> = async {
            client
                .call_tool("doc_open", json!({ "path": input_name, "approve_high_memory": true }))
                .await?;

            // Detect multi-layer structure
            let insp = client.call_tool("doc_inspect", json!({})).await?;
            let insp_txt = insp
                .pointer("/result/content/0/text")
                .and_then(|v| v.as_str())
                .unwrap_or("{}");
            let doc_info: serde_json::Value = serde_json::from_str(insp_txt).unwrap_or_else(|_| json!({}));
            let layers = doc_info
                .get("layers")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            let is_layered = layers.len() != 1
                || (layers.len() == 1 && layers[0].get("kind").and_then(|v| v.as_str()) != Some("Pixel"))
                || (layers.len() == 1
                    && layers[0]
                        .get("children")
                        .and_then(|v| v.as_array())
                        .map(|a| !a.is_empty())
                        .unwrap_or(false));

            let (commands, preserve_layers) = if is_layered && req.layer_mode == "keep" {
                (to_adjustment_layer_steps(&cw.steps), true)
            } else if is_layered {
                let mut cmds = vec![json!({ "id": "layer.flattenImage", "params": {} })];
                cmds.extend(cw.steps.clone());
                (cmds, false)
            } else {
                (cw.steps.clone(), false)
            };

            client
                .call_tool("command_batch", json!({ "steps": commands }))
                .await?;

            let mut save_args = json!({
                "path": out_name,
                "tiffCompression": "none"
            });
            if preserve_layers {
                save_args["tiffLayers"] = json!(true);
            }
            client.call_tool("doc_save", save_args).await?;
            client.call_tool("doc_close", json!({})).await?;

            let saved_size = std::fs::metadata(&out_full).map(|m| m.len()).unwrap_or(0);
            if saved_size == 0 {
                return Err(format!("출력 파일이 저장되지 않았습니다: {}", out_full.display()));
            }
            Ok(())
        }
        .await;

        match step_res {
            Ok(()) => {
                done_count += 1;
                let size_b = std::fs::metadata(&out_full).map(|m| m.len()).unwrap_or(0);
                emit_event(
                    &app,
                    JobEvent {
                        kind: "progress".into(),
                        stage: Some("generating".into()),
                        message: format!("DONE: {} | {} ({} bytes)", out_full.display(), cw.name, size_b),
                        conversation_id: None,
                        raw_json: None,
                        progress: Some((done_count, total)),
                        created_file: Some(out_full.to_string_lossy().to_string()),
                    },
                );
            }
            Err(e) => {
                job_err = Some(e);
                break;
            }
        }
    }

    client.close().await;

    let was_cancelled = {
        let mut guard = active_pid.lock().await;
        let cleared = guard.is_none();
        *guard = None;
        cleared
    };

    if was_cancelled {
        emit_event(
            &app,
            make_event(
                "cancelled",
                Some("cancelled"),
                "사용자 요청으로 프리셋 작업을 중단했습니다.".into(),
                None,
                None,
            ),
        );
    } else if let Some(err_msg) = job_err {
        emit_event(
            &app,
            make_event("error", Some("error"), err_msg, None, None),
        );
    } else {
        emit_event(
            &app,
            JobEvent {
                kind: "completed".into(),
                stage: Some("done".into()),
                message: format!("프리셋 컬러웨이 {}종 생성 완료!", done_count),
                conversation_id: None,
                raw_json: None,
                progress: Some((done_count, total)),
                created_file: None,
            },
        );
    }
}

pub async fn cancel_active_job(active_pid: &Arc<Mutex<Option<u32>>>) -> Result<bool, String> {
    let pid_opt = {
        let mut guard = active_pid.lock().await;
        guard.take()
    };

    if let Some(pid) = pid_opt {
        #[cfg(windows)]
        {
            let mut cmd = Command::new("taskkill");
            cmd.args(["/PID", &pid.to_string(), "/T", "/F"])
                .creation_flags(CREATE_NO_WINDOW);
            let _ = cmd.output().await;
        }
        Ok(true)
    } else {
        Ok(false)
    }
}

pub fn open_folder_in_explorer(dir: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("explorer")
            .arg(dir)
            .spawn()
            .map_err(|e| format!("탐색기 열기 실패: {}", e))?;
    }
    Ok(())
}

pub fn reveal_file_in_explorer(file_path: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("explorer")
            .arg(format!("/select,{}", file_path.display()))
            .spawn()
            .map_err(|e| format!("탐색기에서 파일 열기 실패: {}", e))?;
    }
    Ok(())
}
