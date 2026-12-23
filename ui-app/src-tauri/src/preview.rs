use crate::colorway_engine;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use std::collections::{HashMap, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::UNIX_EPOCH;

const MAX_MEM_CACHE_ITEMS: usize = 64;

struct MemPreviewCache {
    map: HashMap<String, String>,
    order: VecDeque<String>,
}

impl MemPreviewCache {
    fn new() -> Self {
        Self {
            map: HashMap::new(),
            order: VecDeque::new(),
        }
    }

    fn get(&self, key: &str) -> Option<String> {
        self.map.get(key).cloned()
    }

    fn insert(&mut self, key: String, val: String) {
        if self.map.contains_key(&key) {
            self.map.insert(key, val);
            return;
        }
        while self.order.len() >= MAX_MEM_CACHE_ITEMS {
            if let Some(oldest) = self.order.pop_front() {
                self.map.remove(&oldest);
            }
        }
        self.order.push_back(key.clone());
        self.map.insert(key, val);
    }
}

fn mem_cache() -> &'static Mutex<MemPreviewCache> {
    static CACHE: OnceLock<Mutex<MemPreviewCache>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(MemPreviewCache::new()))
}

/// Generate or retrieve a PNG preview as a data URL purely in memory (Rust native, zero disk writes).
pub async fn get_preview_data_url(image_path: &Path) -> Result<String, String> {
    if !image_path.exists() {
        return Err(format!("파일을 찾을 수 없습니다: {}", image_path.display()));
    }

    let ext = image_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    // Small web-friendly formats can be encoded directly from memory
    if matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp") {
        let bytes = fs::read(image_path).map_err(|e| format!("이미지 읽기 실패: {}", e))?;
        let mime = match ext.as_str() {
            "png" => "image/png",
            "webp" => "image/webp",
            _ => "image/jpeg",
        };
        return Ok(format!("data:{};base64,{}", mime, BASE64.encode(bytes)));
    }

    // For TIFF / large formats, decode & resize natively in Rust on a blocking thread (zero disk writes)
    let meta = fs::metadata(image_path).map_err(|e| format!("파일 정보 읽기 실패: {}", e))?;
    let file_size = meta.len();
    let mtime_ms = meta
        .modified()
        .and_then(|t| {
            t.duration_since(UNIX_EPOCH)
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))
        })
        .map(|d| d.as_millis())
        .unwrap_or(0);

    let key = format!("{}::{}::{}", image_path.to_string_lossy(), file_size, mtime_ms);
    if let Ok(guard) = mem_cache().lock() {
        if let Some(hit) = guard.get(&key) {
            return Ok(hit);
        }
    }

    let p = image_path.to_path_buf();
    let png_bytes = tokio::task::spawn_blocking(move || {
        colorway_engine::make_thumbnail_png_bytes_native(&p, 1400)
    })
    .await
    .map_err(|e| format!("썸네일 스레드 오류: {}", e))??;

    let data_url = format!("data:image/png;base64,{}", BASE64.encode(&png_bytes));
    if let Ok(mut guard) = mem_cache().lock() {
        guard.insert(key, data_url.clone());
    }
    Ok(data_url)
}

/// Save a dropped/selected reference image (base64) into app_data/refs/ and auto-prune old files (keep latest 15).
pub fn save_reference_image(
    data_dir: &Path,
    filename: &str,
    data_base64: &str,
) -> Result<String, String> {
    let refs_dir = data_dir.join("refs");
    fs::create_dir_all(&refs_dir).map_err(|e| format!("레퍼런스 폴더 생성 실패: {}", e))?;

    let safe_name: String = filename
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || matches!(c, '.' | '-' | '_') {
                c
            } else {
                '_'
            }
        })
        .collect();

    let raw_b64 = data_base64
        .split_once(",")
        .map(|(_, b)| b)
        .unwrap_or(data_base64);

    let bytes = BASE64
        .decode(raw_b64)
        .map_err(|e| format!("이미지 디코딩 실패: {}", e))?;

    let ts = std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    let out_path = refs_dir.join(format!("ref_{}_{}", ts, safe_name));
    fs::write(&out_path, bytes).map_err(|e| format!("레퍼런스 이미지 저장 실패: {}", e))?;

    // Auto-prune old reference images (keep latest 15) so disk never grows unbounded
    if let Ok(rd) = fs::read_dir(&refs_dir) {
        let mut entries: Vec<(u64, PathBuf)> = rd
            .flatten()
            .filter_map(|e| {
                let p = e.path();
                if !p.is_file() {
                    return None;
                }
                let mt = e
                    .metadata()
                    .ok()
                    .and_then(|m| m.modified().ok())
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_secs())
                    .unwrap_or(0);
                Some((mt, p))
            })
            .collect();
        entries.sort_by(|a, b| b.0.cmp(&a.0));
        for (_, old_p) in entries.into_iter().skip(15) {
            let _ = fs::remove_file(old_p);
        }
    }

    Ok(out_path.to_string_lossy().to_string())
}
