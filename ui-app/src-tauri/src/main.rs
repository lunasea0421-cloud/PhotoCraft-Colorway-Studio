#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod agy_runner;
mod colorway_engine;
mod presets;
mod preview;

use agy_runner::{
    cancel_active_job, check_agy_status, check_photocraft_status, find_agy_binary,
    find_photocraft_binary, open_folder_in_explorer, resolve_output_dir, reveal_file_in_explorer,
    run_job, AgyStatus, PhotoCraftStatus, RunJobRequest, RunnerState,
};
use colorway_engine::LayerInspectResult;
use presets::{
    file_entry_from_path, find_workspace_root, is_dev_workspace, list_image_files,
    load_style_presets, FileEntry, StylePresetsFile,
};
use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State};

#[derive(Debug, Serialize)]
struct WorkspaceBootstrap {
    app_version: String,
    workspace_root: String,
    is_dev_mode: bool,
    agy_status: AgyStatus,
    photocraft_status: PhotoCraftStatus,
    presets: Option<StylePresetsFile>,
    presets_error: Option<String>,
    input_files: Vec<FileEntry>,
    output_files: Vec<FileEntry>,
    models: Vec<(String, String)>,
}

#[derive(Debug, Serialize)]
struct EnvironmentStatus {
    agy_status: AgyStatus,
    photocraft_status: PhotoCraftStatus,
}

fn resolve_data_dir(app: &AppHandle) -> PathBuf {
    let root = find_workspace_root();
    if is_dev_workspace(&root) {
        return root.join("ui-app");
    }
    if let Ok(dir) = app.path().app_data_dir() {
        let _ = std::fs::create_dir_all(&dir);
        return dir;
    }
    root
}

fn settings_file_path(app: &AppHandle) -> PathBuf {
    resolve_data_dir(app).join(".studio-settings.json")
}

fn read_saved_photocraft_path(app: &AppHandle) -> Option<String> {
    let path = settings_file_path(app);
    let text = std::fs::read_to_string(path).ok()?;
    let val: serde_json::Value = serde_json::from_str(&text).ok()?;
    val.pointer("/last_state/photocraft_cli_path")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

#[tauri::command]
async fn get_workspace_info(app: AppHandle) -> Result<WorkspaceBootstrap, String> {
    let root = find_workspace_root();
    let custom_pc = read_saved_photocraft_path(&app);
    let (agy_status, photocraft_status) = tokio::join!(
        check_agy_status(),
        check_photocraft_status(custom_pc.as_deref())
    );

    let (presets, presets_error) = match load_style_presets(&root) {
        Ok(p) => (Some(p), None),
        Err(e) => (None, Some(e)),
    };

    let input_files = list_image_files(&root.join("Input"), None);
    let output_files = list_image_files(&root.join("Output"), None);

    let models = vec![
        ("default".to_string(), "기본 모델 (CLI 설정)".to_string()),
        ("gemini-4-neon-medium".to_string(), "Gemini Neon (Medium)".to_string()),
        ("gemini-4-neon-high".to_string(), "Gemini Neon (High)".to_string()),
        ("gemini-4-carbon-medium".to_string(), "Gemini Carbon (Medium)".to_string()),
        ("gemini-helium-medium".to_string(), "Gemini Helium (Medium)".to_string()),
        ("gemini-4-hydrogen-medium".to_string(), "Gemini Hydrogen (Medium)".to_string()),
    ];

    Ok(WorkspaceBootstrap {
        app_version: app.package_info().version.to_string(),
        workspace_root: root.to_string_lossy().to_string(),
        is_dev_mode: is_dev_workspace(&root),
        agy_status,
        photocraft_status,
        presets,
        presets_error,
        input_files,
        output_files,
        models,
    })
}

#[tauri::command]
async fn check_environment_status(
    app: AppHandle,
    custom_photocraft_path: Option<String>,
) -> Result<EnvironmentStatus, String> {
    let pc_path = custom_photocraft_path
        .filter(|s| !s.trim().is_empty())
        .or_else(|| read_saved_photocraft_path(&app));
    let (agy_status, photocraft_status) = tokio::join!(
        check_agy_status(),
        check_photocraft_status(pc_path.as_deref())
    );
    Ok(EnvironmentStatus {
        agy_status,
        photocraft_status,
    })
}

#[tauri::command]
async fn pick_photocraft_cli() -> Result<Option<String>, String> {
    let picked = tokio::task::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("photocraft-cli.exe 파일 선택")
            .add_filter("실행 파일", &["exe"])
            .pick_file()
    })
    .await
    .map_err(|e| format!("파일 선택 창 오류: {}", e))?;

    Ok(picked.map(|p| p.to_string_lossy().to_string()))
}

#[tauri::command]
fn launch_agy_login() -> Result<String, String> {
    let bin = find_agy_binary().unwrap_or_else(|| PathBuf::from("agy"));
    #[cfg(windows)]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "Antigravity CLI 로그인", &bin.to_string_lossy(), "login"])
            .spawn()
            .map_err(|e| format!("agy login 실행 실패: {}", e))?;
    }
    Ok("브라우저 로그인 창을 실행했습니다. 로그인 완료 후 [상태 다시 확인]을 눌러주세요.".into())
}

#[tauri::command]
fn list_input_files() -> Vec<FileEntry> {
    let root = find_workspace_root();
    list_image_files(&root.join("Input"), None)
}

#[tauri::command]
async fn pick_input_file() -> Result<Option<FileEntry>, String> {
    let root = find_workspace_root();
    let initial_dir = root.join("Input");
    let picked = tokio::task::spawn_blocking(move || {
        let mut dialog = rfd::FileDialog::new()
            .set_title("원본 원단 파일 선택")
            .add_filter(
                "원단 / 이미지 파일",
                &["tif", "tiff", "psd", "pcraft", "png", "jpg", "jpeg"],
            );
        if initial_dir.is_dir() {
            dialog = dialog.set_directory(&initial_dir);
        }
        dialog.pick_file()
    })
    .await
    .map_err(|e| format!("파일 선택 창 오류: {}", e))?;

    Ok(picked.and_then(|p| file_entry_from_path(&p)))
}

#[tauri::command]
fn list_output_files(output_dir: Option<String>, prefix_filter: Option<String>) -> Vec<FileEntry> {
    let root = find_workspace_root();
    let dir = resolve_output_dir(&root, output_dir.as_deref());
    list_image_files(&dir, prefix_filter.as_deref())
}

#[tauri::command]
async fn pick_output_folder(current_dir: Option<String>) -> Result<Option<String>, String> {
    let root = find_workspace_root();
    let initial = resolve_output_dir(&root, current_dir.as_deref());
    let picked = tokio::task::spawn_blocking(move || {
        let mut dialog = rfd::FileDialog::new().set_title("출력 폴더 선택");
        if initial.is_dir() {
            dialog = dialog.set_directory(&initial);
        }
        dialog.pick_folder()
    })
    .await
    .map_err(|e| format!("폴더 선택 창 오류: {}", e))?;

    Ok(picked.map(|p| p.to_string_lossy().to_string()))
}

#[tauri::command]
fn delete_output_file(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.exists() || !p.is_file() {
        return Err("삭제할 파일을 찾을 수 없습니다.".to_string());
    }
    std::fs::remove_file(&p).map_err(|e| format!("파일 삭제 실패: {}", e))
}

#[tauri::command]
fn reveal_output_file(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        return Err("파일을 찾을 수 없습니다.".to_string());
    }
    reveal_file_in_explorer(&p)
}

#[tauri::command]
async fn generate_contact_sheet(
    original_path: Option<String>,
    output_dir: Option<String>,
    prefix: String,
) -> Result<String, String> {
    let root = find_workspace_root();
    let out = resolve_output_dir(&root, output_dir.as_deref());
    let _ = std::fs::create_dir_all(&out);
    let sheet_path = out.join(format!("{}_contact_sheet.png", prefix.trim()));
    let orig_pb = original_path
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    let pref = prefix.trim().to_string();

    let saved = tokio::task::spawn_blocking(move || {
        colorway_engine::build_contact_sheet_native(orig_pb.as_deref(), &out, &pref, &sheet_path)
    })
    .await
    .map_err(|e| format!("비교 시트 스레드 오류: {}", e))??;

    Ok(saved.to_string_lossy().to_string())
}

#[tauri::command]
async fn get_image_preview(path: String) -> Result<String, String> {
    preview::get_preview_data_url(&PathBuf::from(path)).await
}

#[tauri::command]
async fn inspect_input_layers(
    app: AppHandle,
    path: String,
) -> Result<LayerInspectResult, String> {
    let p = PathBuf::from(&path);
    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    if !matches!(ext.as_str(), "tif" | "tiff" | "psd" | "psb" | "pcraft") {
        return Ok(LayerInspectResult {
            is_layered: false,
            total_layers: 1,
            group_count: 0,
            summary: "단일 레이어".to_string(),
        });
    }

    let custom_pc = read_saved_photocraft_path(&app);
    let Some(cli_path) = find_photocraft_binary(custom_pc.as_deref()) else {
        return Ok(LayerInspectResult {
            is_layered: false,
            total_layers: 1,
            group_count: 0,
            summary: "단일 레이어".to_string(),
        });
    };

    colorway_engine::inspect_layers_native(&cli_path, &p).await
}

#[tauri::command]
fn save_reference_image(
    app: AppHandle,
    filename: String,
    data_base64: String,
) -> Result<String, String> {
    let data_dir = resolve_data_dir(&app);
    preview::save_reference_image(&data_dir, &filename, &data_base64)
}

#[tauri::command]
fn load_studio_settings(app: AppHandle) -> Result<serde_json::Value, String> {
    let path = settings_file_path(&app);
    if !path.exists() {
        return Ok(serde_json::json!({ "last_state": null, "saved_presets": [] }));
    }
    let text = std::fs::read_to_string(&path)
        .map_err(|e| format!("설정 파일 읽기 실패: {}", e))?;
    serde_json::from_str(&text)
        .or_else(|_| Ok(serde_json::json!({ "last_state": null, "saved_presets": [] })))
}

#[tauri::command]
fn save_studio_settings(app: AppHandle, settings: serde_json::Value) -> Result<(), String> {
    let path = settings_file_path(&app);
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let text = serde_json::to_string_pretty(&settings)
        .map_err(|e| format!("설정 직렬화 실패: {}", e))?;
    std::fs::write(&path, text).map_err(|e| format!("설정 파일 저장 실패: {}", e))
}

#[tauri::command]
fn open_output_folder(output_dir: Option<String>) -> Result<(), String> {
    let root = find_workspace_root();
    let out = resolve_output_dir(&root, output_dir.as_deref());
    let _ = std::fs::create_dir_all(&out);
    open_folder_in_explorer(&out)
}

#[tauri::command]
async fn start_colorway_job(
    app: AppHandle,
    state: State<'_, RunnerState>,
    mut request: RunJobRequest,
) -> Result<(), String> {
    let root = find_workspace_root();
    if request
        .photocraft_cli_path
        .as_deref()
        .map(|s| s.trim().is_empty())
        .unwrap_or(true)
    {
        request.photocraft_cli_path = read_saved_photocraft_path(&app);
    }
    let active_pid = state.active_pid.clone();
    tokio::spawn(async move {
        run_job(app, root, request, active_pid).await;
    });
    Ok(())
}

#[tauri::command]
async fn cancel_colorway_job(state: State<'_, RunnerState>) -> Result<bool, String> {
    cancel_active_job(&state.active_pid).await
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(RunnerState::default())
        .invoke_handler(tauri::generate_handler![
            get_workspace_info,
            check_environment_status,
            pick_photocraft_cli,
            launch_agy_login,
            list_input_files,
            pick_input_file,
            list_output_files,
            pick_output_folder,
            delete_output_file,
            reveal_output_file,
            generate_contact_sheet,
            get_image_preview,
            inspect_input_layers,
            load_studio_settings,
            save_studio_settings,
            save_reference_image,
            open_output_folder,
            start_colorway_job,
            cancel_colorway_job
        ])
        .run(tauri::generate_context!())
        .expect("PhotoCraft Colorway Studio 실행 중 오류 발생");
}
