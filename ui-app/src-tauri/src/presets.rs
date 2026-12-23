use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const EMBEDDED_STYLE_PRESETS: &str = include_str!("../../../.agents/skills/photocraft-colorway/references/style_presets.json");

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PresetColorway {
    pub name: String,
    pub mood: String,
    #[serde(default)]
    pub steps: Vec<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StyleProfile {
    pub label: String,
    #[serde(default)]
    pub recommended_markets: Vec<String>,
    #[serde(default)]
    pub colorways: Vec<PresetColorway>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MarketConfig {
    pub default_profile: String,
    #[serde(default)]
    pub alt_profile: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StylePresetsFile {
    #[serde(default)]
    pub version: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub profiles: HashMap<String, StyleProfile>,
    #[serde(default)]
    pub markets: HashMap<String, MarketConfig>,
    #[serde(default)]
    pub buyers: HashMap<String, serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub modified_epoch: u64,
    pub suggested_prefix: String,
}

/// Locate the PhotoCraft_MCP workspace root (dev mode) or fallback to user Documents/PhotoCraft Colorway (installed mode).
pub fn find_workspace_root() -> PathBuf {
    // 1. Check current_dir and ancestors for Input + .agents (dev workspace)
    if let Ok(cwd) = std::env::current_dir() {
        for anc in cwd.ancestors() {
            if anc.join("Input").is_dir() && anc.join(".agents").is_dir() {
                return anc.to_path_buf();
            }
        }
    }
    // 2. Check executable directory and ancestors (dev target/release)
    if let Ok(exe) = std::env::current_exe() {
        for anc in exe.ancestors() {
            if anc.join("Input").is_dir() && anc.join(".agents").is_dir() {
                return anc.to_path_buf();
            }
        }
    }
    // 3. Installed standalone mode: default working directory under user Documents
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let docs = PathBuf::from(profile)
            .join("Documents")
            .join("PhotoCraft Colorway");
        let _ = fs::create_dir_all(docs.join("Output"));
        return docs;
    }
    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

pub fn is_dev_workspace(root: &Path) -> bool {
    root.join("ui-app").is_dir() && root.join(".agents").is_dir()
}

pub fn load_style_presets(workspace_root: &Path) -> Result<StylePresetsFile, String> {
    let ws_path = workspace_root
        .join(".agents")
        .join("skills")
        .join("photocraft-colorway")
        .join("references")
        .join("style_presets.json");

    if ws_path.is_file() {
        if let Ok(text) = fs::read_to_string(&ws_path) {
            if let Ok(parsed) = serde_json::from_str::<StylePresetsFile>(&text) {
                return Ok(parsed);
            }
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let bundled = dir.join("resources").join("style_presets.json");
            if bundled.is_file() {
                if let Ok(text) = fs::read_to_string(&bundled) {
                    if let Ok(parsed) = serde_json::from_str::<StylePresetsFile>(&text) {
                        return Ok(parsed);
                    }
                }
            }
        }
    }

    serde_json::from_str(EMBEDDED_STYLE_PRESETS)
        .map_err(|e| format!("내장 style_presets.json 파싱 실패: {}", e))
}

/// Extract clean prefix code from textile filenames:
/// e.g. "R2106004 (W2-50g-IN2p-P3).tif" -> "R2106004"
///      "WD-022 - cw-3 (FD-F-수정A-38g-P3)zz.tif" -> "WD-022"
///      "TK 25874 cw-1 (FD F-수정A 38g P-2).tif" -> "TK 25874"
pub fn suggest_prefix(filename: &str) -> String {
    let stem = Path::new(filename)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(filename);

    // Strip anything starting from '('
    let before_paren = stem.split('(').next().unwrap_or(stem).trim();

    // Strip trailing " - cw-..." or " cw-..." (case-insensitive)
    let lower = before_paren.to_lowercase();
    let cleaned = if let Some(idx) = lower.find(" - cw-") {
        &before_paren[..idx]
    } else if let Some(idx) = lower.find(" cw-") {
        &before_paren[..idx]
    } else if let Some(idx) = lower.find("_cw") {
        &before_paren[..idx]
    } else {
        before_paren
    };

    let result = cleaned.trim().trim_end_matches('-').trim();
    if result.is_empty() {
        stem.to_string()
    } else {
        result.to_string()
    }
}

pub fn file_entry_from_path(path: &Path) -> Option<FileEntry> {
    if !path.is_file() {
        return None;
    }
    let name = path.file_name()?.to_str()?.to_string();
    let meta = fs::metadata(path).ok();
    let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
    let modified_epoch = meta
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);

    Some(FileEntry {
        suggested_prefix: suggest_prefix(&name),
        name,
        path: path.to_string_lossy().to_string(),
        size_bytes,
        modified_epoch,
    })
}

pub fn list_image_files(dir: &Path, prefix_filter: Option<&str>) -> Vec<FileEntry> {
    let mut entries = Vec::new();
    let Ok(rd) = fs::read_dir(dir) else {
        return entries;
    };

    let filter_lower = prefix_filter
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty());

    for item in rd.flatten() {
        let path = item.path();
        if !path.is_file() {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();
        if !matches!(ext.as_str(), "tif" | "tiff" | "psd" | "png" | "jpg" | "jpeg" | "pcraft") {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();

        if let Some(ref f) = filter_lower {
            if !name.to_lowercase().starts_with(f) {
                continue;
            }
        }

        let meta = item.metadata().ok();
        let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let modified_epoch = meta
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);

        entries.push(FileEntry {
            suggested_prefix: suggest_prefix(&name),
            name,
            path: path.to_string_lossy().to_string(),
            size_bytes,
            modified_epoch,
        });
    }

    // Sort newest first for Output, alphabetical for Input when unfiltered
    if prefix_filter.is_some() {
        entries.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    } else {
        entries.sort_by(|a, b| b.modified_epoch.cmp(&a.modified_epoch));
    }

    entries
}
