use image::imageops::FilterType;
use image::{DynamicImage, GenericImage, GenericImageView, ImageFormat, Rgb, RgbImage};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, ChildStdout, Command};
use tokio::sync::Mutex;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LayerInspectResult {
    pub is_layered: bool,
    pub total_layers: u32,
    pub group_count: u32,
    pub summary: String,
}

#[derive(Debug, Clone)]
pub struct ColorwaySpec {
    pub name: String,
    pub steps: Vec<Value>,
}

#[derive(Debug, Clone)]
pub struct RefMood {
    pub avg_s: f64,
    pub sat_offset: i32,
    pub light_offset: i32,
    pub cb_offset: [i32; 3],
    pub summary: String,
}

pub struct PhotoCraftMcpClient {
    child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
    req_id: u64,
}

impl PhotoCraftMcpClient {
    pub async fn spawn(
        cli_path: &Path,
        read_root: &Path,
        write_root: &Path,
        active_pid: Option<Arc<Mutex<Option<u32>>>>,
    ) -> Result<Self, String> {
        let mut cmd = Command::new(cli_path);
        cmd.arg("mcp")
            .arg("--headless")
            .arg("--automation-read-root")
            .arg(read_root)
            .arg("--automation-write-root")
            .arg(write_root)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());

        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("PhotoCraft CLI 실행 실패 ({}): {}", cli_path.display(), e))?;

        if let (Some(pid_lock), Some(pid)) = (active_pid, child.id()) {
            *pid_lock.lock().await = Some(pid);
        }

        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "PhotoCraft MCP stdin 열기 실패".to_string())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "PhotoCraft MCP stdout 열기 실패".to_string())?;

        let mut client = Self {
            child,
            stdin,
            stdout: BufReader::new(stdout),
            req_id: 0,
        };

        client
            .rpc(
                "initialize",
                Some(json!({
                    "protocolVersion": "2024-11-05",
                    "capabilities": {},
                    "clientInfo": {"name": "photocraft-colorway-studio", "version": "1.0"}
                })),
                false,
            )
            .await?;
        client
            .rpc("notifications/initialized", None, true)
            .await?;

        Ok(client)
    }

    async fn rpc(
        &mut self,
        method: &str,
        params: Option<Value>,
        notify: bool,
    ) -> Result<Option<Value>, String> {
        let mut msg = json!({
            "jsonrpc": "2.0",
            "method": method
        });
        if let Some(p) = params {
            msg["params"] = p;
        }
        if !notify {
            self.req_id += 1;
            msg["id"] = json!(self.req_id);
        }

        let line = format!("{}\n", msg);
        self.stdin
            .write_all(line.as_bytes())
            .await
            .map_err(|e| format!("MCP 요청 전송 실패: {}", e))?;
        self.stdin
            .flush()
            .await
            .map_err(|e| format!("MCP flush 실패: {}", e))?;

        if notify {
            return Ok(None);
        }

        let mut resp_line = String::new();
        let n = self
            .stdout
            .read_line(&mut resp_line)
            .await
            .map_err(|e| format!("MCP 응답 읽기 실패: {}", e))?;
        if n == 0 {
            return Err("PhotoCraft MCP 프로세스가 예기치 않게 종료되었습니다.".to_string());
        }
        let val: Value = serde_json::from_str(resp_line.trim())
            .map_err(|e| format!("MCP JSON 파싱 실패: {}", e))?;
        Ok(Some(val))
    }

    pub async fn call_tool(&mut self, name: &str, arguments: Value) -> Result<Value, String> {
        let res = self
            .rpc(
                "tools/call",
                Some(json!({ "name": name, "arguments": arguments })),
                false,
            )
            .await?
            .ok_or_else(|| format!("MCP tool '{}' 응답 없음", name))?;

        if let Some(rpc_err) = res.get("error") {
            return Err(format!("PhotoCraft '{}' RPC 오류: {}", name, rpc_err));
        }

        if res
            .get("result")
            .and_then(|r| r.get("isError"))
            .and_then(|b| b.as_bool())
            .unwrap_or(false)
        {
            let err_txt = res
                .pointer("/result/content/0/text")
                .and_then(|v| v.as_str())
                .unwrap_or("알 수 없는 오류");
            return Err(format!("PhotoCraft '{}' 오류: {}", name, err_txt));
        }
        Ok(res)
    }

    pub async fn close(mut self) {
        let _ = self.child.kill().await;
        let _ = self.child.wait().await;
    }
}

fn clamp_i32(val: f64, lo: i32, hi: i32) -> i32 {
    (val.round() as i32).clamp(lo, hi)
}

fn rgb_to_hsv(r: f64, g: f64, b: f64) -> (f64, f64, f64) {
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let delta = max - min;
    let h = if delta <= 1e-6 {
        0.0
    } else if (max - r).abs() <= 1e-6 {
        ((g - b) / delta).rem_euclid(6.0) / 6.0
    } else if (max - g).abs() <= 1e-6 {
        (((b - r) / delta) + 2.0) / 6.0
    } else {
        (((r - g) / delta) + 4.0) / 6.0
    };
    let s = if max <= 1e-6 { 0.0 } else { delta / max };
    (h, s, max)
}

fn parse_hex_hsv(hex_str: &str) -> Result<(f64, f64, f64), String> {
    let s = hex_str.trim().trim_start_matches('#');
    let expanded = if s.len() == 3 {
        let chars: Vec<char> = s.chars().collect();
        format!(
            "{0}{0}{1}{1}{2}{2}",
            chars[0], chars[1], chars[2]
        )
    } else {
        s.to_string()
    };
    if expanded.len() != 6 {
        return Err(format!("잘못된 HEX 색상 형식: {}", hex_str));
    }
    let r = u8::from_str_radix(&expanded[0..2], 16).map_err(|_| format!("잘못된 HEX: {}", hex_str))?;
    let g = u8::from_str_radix(&expanded[2..4], 16).map_err(|_| format!("잘못된 HEX: {}", hex_str))?;
    let b = u8::from_str_radix(&expanded[4..6], 16).map_err(|_| format!("잘못된 HEX: {}", hex_str))?;
    let (h, sat, v) = rgb_to_hsv(r as f64 / 255.0, g as f64 / 255.0, b as f64 / 255.0);
    Ok((h * 360.0, sat, v))
}

fn open_image_unlimited(path: &Path) -> Result<DynamicImage, String> {
    let mut reader = image::ImageReader::open(path)
        .map_err(|e| format!("이미지 열기 실패 ({}): {}", path.display(), e))?;
    reader.no_limits();
    reader
        .decode()
        .map_err(|e| format!("이미지 디코딩 실패 ({}): {}", path.display(), e))
}

pub fn make_thumbnail_png_bytes_native(path: &Path, max_side: u32) -> Result<Vec<u8>, String> {
    let img = open_image_unlimited(path)?;
    let (w, h) = img.dimensions();
    let resized = if w > max_side || h > max_side {
        img.resize(max_side, max_side, FilterType::Triangle)
    } else {
        img
    };
    let mut buf = Cursor::new(Vec::new());
    resized
        .write_to(&mut buf, ImageFormat::Png)
        .map_err(|e| format!("PNG 인코딩 실패: {}", e))?;
    Ok(buf.into_inner())
}

pub fn analyze_reference_mood_native(ref_path: &Path) -> Result<RefMood, String> {
    let img = open_image_unlimited(ref_path)?;
    let small = img.resize(256, 256, FilterType::Triangle).to_rgb8();
    let pixels = small.pixels();
    let mut count = 0usize;
    let (mut s_sum, mut v_sum, mut r_sum, mut g_sum, mut b_sum) = (0.0, 0.0, 0.0, 0.0, 0.0);

    for p in pixels {
        let rf = p[0] as f64 / 255.0;
        let gf = p[1] as f64 / 255.0;
        let bf = p[2] as f64 / 255.0;
        let (_, s, v) = rgb_to_hsv(rf, gf, bf);
        s_sum += s;
        v_sum += v;
        r_sum += rf;
        g_sum += gf;
        b_sum += bf;
        count += 1;
    }

    if count == 0 {
        return Ok(RefMood {
            avg_s: 0.42,
            sat_offset: 0,
            light_offset: 0,
            cb_offset: [0, 0, 0],
            summary: "분석 불가".into(),
        });
    }

    let c = count as f64;
    let avg_s = s_sum / c;
    let avg_v = v_sum / c;
    let avg_r = r_sum / c;
    let avg_g = g_sum / c;
    let avg_b = b_sum / c;
    let mean_rgb = (avg_r + avg_g + avg_b) / 3.0;

    let sat_offset = clamp_i32((avg_s - 0.42) * 55.0, -24, 24);
    let light_offset = clamp_i32((avg_v - 0.58) * 28.0, -14, 14);
    let cb_r = clamp_i32((avg_r - mean_rgb) * 45.0, -14, 14);
    let cb_g = clamp_i32((avg_g - mean_rgb) * 45.0, -14, 14);
    let cb_b = clamp_i32((avg_b - mean_rgb) * 45.0, -14, 14);

    let summary = format!(
        "S={:.2}(채도보정 {:+}), V={:.2}(명도보정 {:+}), 색온도RGB=[{:+},{:+},{:+}]",
        avg_s, sat_offset, avg_v, light_offset, cb_r, cb_g, cb_b
    );

    Ok(RefMood {
        avg_s,
        sat_offset,
        light_offset,
        cb_offset: [cb_r, cb_g, cb_b],
        summary,
    })
}

pub fn analyze_original_dominant_hsv_native(input_path: &Path) -> (f64, f64, f64) {
    let Ok(img) = open_image_unlimited(input_path) else {
        return (0.0, 0.4, 0.55);
    };
    let small = img.resize(256, 256, FilterType::Triangle).to_rgb8();

    let (mut sin_sum, mut cos_sum, mut w_sum, mut s_wsum, mut v_wsum) = (0.0, 0.0, 0.0, 0.0, 0.0);
    for p in small.pixels() {
        let rf = p[0] as f64 / 255.0;
        let gf = p[1] as f64 / 255.0;
        let bf = p[2] as f64 / 255.0;
        let (h, s, v) = rgb_to_hsv(rf, gf, bf);
        if s >= 0.14 && (0.08..=0.96).contains(&v) {
            let w = s * s * (0.4 + 0.6 * v);
            let rad = h * std::f64::consts::TAU;
            sin_sum += rad.sin() * w;
            cos_sum += rad.cos() * w;
            s_wsum += s * w;
            v_wsum += v * w;
            w_sum += w;
        }
    }

    if w_sum <= 1e-6 {
        return (0.0, 0.25, 0.55);
    }

    let dom_h = sin_sum.atan2(cos_sum).to_degrees().rem_euclid(360.0);
    (dom_h, s_wsum / w_sum, v_wsum / w_sum)
}

#[allow(dead_code)]
#[derive(Debug, Clone)]
pub struct LutMapping {
    pub src_rgb: (f64, f64, f64),
    pub dst_rgb: Option<(f64, f64, f64)>,
    pub hue_sigma_deg: f64,
    pub l_sigma: f64,
    pub chroma_gate: f64,
}

fn srgb_to_linear(c: f64) -> f64 {
    if c <= 0.04045 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

fn linear_to_srgb(c: f64) -> f64 {
    let clamped = c.clamp(0.0, 1.0);
    if clamped <= 0.0031308 {
        12.92 * clamped
    } else {
        (1.055 * clamped.powf(1.0 / 2.4) - 0.055).clamp(0.0, 1.0)
    }
}

fn rgb01_to_oklab(r: f64, g: f64, b: f64) -> (f64, f64, f64) {
    let rl = srgb_to_linear(r);
    let gl = srgb_to_linear(g);
    let bl = srgb_to_linear(b);
    let l = (0.4122214708 * rl + 0.5363325363 * gl + 0.0514459929 * bl).max(0.0).cbrt();
    let m = (0.2119034982 * rl + 0.6806995451 * gl + 0.1073969566 * bl).max(0.0).cbrt();
    let s = (0.0883024619 * rl + 0.2817188376 * gl + 0.6299787005 * bl).max(0.0).cbrt();
    (
        0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
    )
}

fn oklab_to_lin_rgb(l_val: f64, a_val: f64, b_val: f64) -> (f64, f64, f64) {
    let l_ = l_val + 0.3963377774 * a_val + 0.2158037573 * b_val;
    let m_ = l_val - 0.1055613458 * a_val - 0.0638541728 * b_val;
    let s_ = l_val - 0.0894841775 * a_val - 1.2914855480 * b_val;
    let l = l_ * l_ * l_;
    let m = m_ * m_ * m_;
    let s = s_ * s_ * s_;
    let r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    let g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    let b = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
    (r, g, b)
}

#[allow(dead_code)]
fn oklab_to_rgb01(l_val: f64, a_val: f64, b_val: f64) -> (f64, f64, f64) {
    let (r, g, b) = oklab_to_lin_rgb(l_val, a_val, b_val);
    (linear_to_srgb(r), linear_to_srgb(g), linear_to_srgb(b))
}

/// Hue와 Lightness를 보존하면서 Chroma만 sRGB [0,1] 색역 경계 안으로 이진 탐색 매핑
fn oklch_to_srgb_gamut_mapped(l_val: f64, c_val: f64, h_val: f64) -> (f64, f64, f64) {
    let cos_h = h_val.cos();
    let sin_h = h_val.sin();
    let (r, g, b) = oklab_to_lin_rgb(l_val, c_val * cos_h, c_val * sin_h);
    let in_gamut = (0.0..=1.0).contains(&r) && (0.0..=1.0).contains(&g) && (0.0..=1.0).contains(&b);
    if in_gamut {
        return (linear_to_srgb(r), linear_to_srgb(g), linear_to_srgb(b));
    }
    let mut lo = 0.0_f64;
    let mut hi = c_val;
    for _ in 0..7 {
        let mid = 0.5 * (lo + hi);
        let (rm, gm, bm) = oklab_to_lin_rgb(l_val, mid * cos_h, mid * sin_h);
        if (0.0..=1.0).contains(&rm) && (0.0..=1.0).contains(&gm) && (0.0..=1.0).contains(&bm) {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    let (rs, gs, bs) = oklab_to_lin_rgb(l_val, lo * cos_h, lo * sin_h);
    (linear_to_srgb(rs), linear_to_srgb(gs), linear_to_srgb(bs))
}

/// Oklch 극좌표 3D LUT(.cube) 생성기: 원본 질감·채도·계조를 보존하면서 목표 HEX Hue로 정확히 회전
pub fn build_oklch_target_lut_text(
    src_rgb: (f64, f64, f64),
    dst_rgb: (f64, f64, f64),
    preserve_light_ground: bool,
    color_intensity: u32,
    size: usize,
) -> String {
    let (s_l, s_a, s_b) = rgb01_to_oklab(src_rgb.0, src_rgb.1, src_rgb.2);
    let s_c = (s_a * s_a + s_b * s_b).sqrt();
    let s_h = s_b.atan2(s_a);

    let (d_l, d_a, d_b) = rgb01_to_oklab(dst_rgb.0, dst_rgb.1, dst_rgb.2);
    let d_c = (d_a * d_a + d_b * d_b).sqrt();
    let d_h_target = d_b.atan2(d_a);
    let dh = (d_h_target - s_h).sin().atan2((d_h_target - s_h).cos());

    let intensity = (color_intensity as f64 / 100.0).clamp(0.30, 2.00);
    let base_c_scale = if d_c < 0.03 {
        0.18
    } else {
        let raw_ratio = d_c / s_c.max(0.06);
        (1.0 + 0.28 * (raw_ratio - 1.0)).clamp(0.45, 1.32)
    };
    let (c_scale, l_blend, g_min, g_max) = if intensity <= 1.0 {
        (base_c_scale * intensity, 0.55 * intensity, 0.82, 1.22)
    } else {
        let t = intensity - 1.0;
        (
            base_c_scale * (1.0 + 0.95 * t),
            0.55 + 0.30 * t,
            0.82 - 0.17 * t,
            1.22 + 0.23 * t,
        )
    };

    let sl_c = s_l.clamp(0.15, 0.85);
    let dl_c = d_l.clamp(0.25, 0.85);
    let gamma = (dl_c.ln() / sl_c.ln()).clamp(g_min, g_max);

    let n_total = size * size * size;
    let mut out = String::with_capacity(n_total * 28 + 128);
    out.push_str("TITLE \"PhotoCraft Oklch Smooth Textile LUT\"\n");
    out.push_str(&format!("LUT_3D_SIZE {}\n", size));
    out.push_str("DOMAIN_MIN 0.0 0.0 0.0\nDOMAIN_MAX 1.0 1.0 1.0\n");

    let denom = (size.saturating_sub(1)).max(1) as f64;
    for bi in 0..size {
        let bv = bi as f64 / denom;
        for gi in 0..size {
            let gv = gi as f64 / denom;
            for ri in 0..size {
                let rv = ri as f64 / denom;
                let (l_val, a_val, b_val) = rgb01_to_oklab(rv, gv, bv);
                let c_val = (a_val * a_val + b_val * b_val).sqrt();
                let h_val = b_val.atan2(a_val);

                let mut w = ((c_val - 0.008) / 0.025).clamp(0.0, 1.0);
                if preserve_light_ground {
                    let bg_l = ((l_val - 0.78) / 0.14).clamp(0.0, 1.0);
                    let bg_c = ((0.08 - c_val) / 0.05).clamp(0.0, 1.0);
                    w *= 1.0 - (bg_l * bg_c);
                }

                let out_h = h_val + w * dh;
                let out_c = c_val * (1.0 + w * (c_scale - 1.0));
                let target_l = l_val.clamp(0.0, 1.0).powf(gamma);
                let out_l = (l_val + w * l_blend * (target_l - l_val)).clamp(0.0, 1.0);

                let (or, og, ob) = oklch_to_srgb_gamut_mapped(out_l, out_c, out_h);
                out.push_str(&format!("{:.6} {:.6} {:.6}\n", or, og, ob));
            }
        }
    }
    out
}

fn parse_hex_rgb01(hex_str: &str) -> Result<(f64, f64, f64), String> {
    let s = hex_str.trim().trim_start_matches('#');
    let expanded = if s.len() == 3 {
        let cs: Vec<char> = s.chars().collect();
        format!("{0}{0}{1}{1}{2}{2}", cs[0], cs[1], cs[2])
    } else if s.len() == 6 {
        s.to_string()
    } else {
        return Err(format!("잘못된 HEX 색상 형식입니다: {}", hex_str));
    };
    let r = u8::from_str_radix(&expanded[0..2], 16).map_err(|_| format!("잘못된 HEX: {}", hex_str))?;
    let g = u8::from_str_radix(&expanded[2..4], 16).map_err(|_| format!("잘못된 HEX: {}", hex_str))?;
    let b = u8::from_str_radix(&expanded[4..6], 16).map_err(|_| format!("잘못된 HEX: {}", hex_str))?;
    Ok((r as f64 / 255.0, g as f64 / 255.0, b as f64 / 255.0))
}

/// Oklab 연속 3D LUT(.cube) 생성기 (직물 조직감 100% 보존, 경계/프린징 0%)
#[allow(dead_code)]
pub fn build_smooth_cube_lut_text(mappings: &[LutMapping], size: usize) -> String {
    struct Prepared {
        s_l: f64,
        s_c: f64,
        s_h: f64,
        h_sig: f64,
        l_sig: f64,
        c_gate: f64,
        is_anchor: bool,
        gamma: f64,
        d_a: f64,
        d_b: f64,
    }

    let prepared: Vec<Prepared> = mappings
        .iter()
        .map(|m| {
            let (s_l, s_a, s_b) = rgb01_to_oklab(m.src_rgb.0, m.src_rgb.1, m.src_rgb.2);
            let s_c = (s_a * s_a + s_b * s_b).sqrt();
            let s_h = s_b.atan2(s_a);
            if let Some((dr, dg, db)) = m.dst_rgb {
                let (d_l, d_a, d_b) = rgb01_to_oklab(dr, dg, db);
                let sl_c = s_l.clamp(0.05, 0.95);
                let dl_c = d_l.clamp(0.05, 0.92);
                let gamma = (dl_c.ln() / sl_c.ln()).clamp(0.28, 3.2);
                Prepared {
                    s_l,
                    s_c,
                    s_h,
                    h_sig: m.hue_sigma_deg.to_radians(),
                    l_sig: m.l_sigma,
                    c_gate: m.chroma_gate,
                    is_anchor: false,
                    gamma,
                    d_a,
                    d_b,
                }
            } else {
                Prepared {
                    s_l,
                    s_c,
                    s_h,
                    h_sig: m.hue_sigma_deg.to_radians(),
                    l_sig: m.l_sigma,
                    c_gate: m.chroma_gate,
                    is_anchor: true,
                    gamma: 1.0,
                    d_a: 0.0,
                    d_b: 0.0,
                }
            }
        })
        .collect();

    let n_total = size * size * size;
    let mut out = String::with_capacity(n_total * 28 + 128);
    out.push_str("TITLE \"PhotoCraft Smooth Textile LUT\"\n");
    out.push_str(&format!("LUT_3D_SIZE {}\n", size));
    out.push_str("DOMAIN_MIN 0.0 0.0 0.0\nDOMAIN_MAX 1.0 1.0 1.0\n");

    let denom = (size.saturating_sub(1)).max(1) as f64;
    let id_floor = 0.08_f64;

    for bi in 0..size {
        let bv = bi as f64 / denom;
        for gi in 0..size {
            let gv = gi as f64 / denom;
            for ri in 0..size {
                let rv = ri as f64 / denom;
                if prepared.is_empty() {
                    out.push_str(&format!("{:.6} {:.6} {:.6}\n", rv, gv, bv));
                    continue;
                }

                let (l_val, a_val, b_val) = rgb01_to_oklab(rv, gv, bv);
                let c_val = (a_val * a_val + b_val * b_val).sqrt();
                let h_val = b_val.atan2(a_val);

                let mut w_sum = id_floor;
                let mut acc_dl = 0.0_f64;
                let mut acc_a = a_val * id_floor;
                let mut acc_b = b_val * id_floor;

                for p in &prepared {
                    let dh = (h_val - p.s_h).sin().atan2((h_val - p.s_h).cos()).abs();
                    let w_h = (-0.5 * (dh / p.h_sig).powi(2)).exp();
                    let w_l = (-0.5 * ((l_val - p.s_l) / p.l_sig).powi(2)).exp();
                    if p.is_anchor {
                        let w = w_h * w_l;
                        w_sum += w;
                        acc_a += w * a_val;
                        acc_b += w * b_val;
                    } else {
                        let gate = (c_val / p.c_gate).clamp(0.0, 1.0);
                        let w = w_h * w_l * gate;
                        w_sum += w;
                        let mapped_l = l_val.clamp(0.0, 1.0).powf(p.gamma);
                        let c_ratio = (c_val / p.s_c.max(0.03)).clamp(0.0, 1.4);
                        acc_dl += w * (mapped_l - l_val);
                        acc_a += w * (p.d_a * c_ratio);
                        acc_b += w * (p.d_b * c_ratio);
                    }
                }

                let out_l = (l_val + acc_dl / w_sum).clamp(0.0, 1.0);
                let out_a = acc_a / w_sum;
                let out_b = acc_b / w_sum;
                let (or, og, ob) = oklab_to_rgb01(out_l, out_a, out_b);
                out.push_str(&format!("{:.6} {:.6} {:.6}\n", or, og, ob));
            }
        }
    }

    out
}

/// 원본 이미지에서 주요 유채색 클러스터(최대 2개)와 밝은 바탕색 앵커(최대 2개)를 자동 추출.
pub fn extract_color_clusters_native(input_path: &Path) -> (Vec<(f64, f64, f64)>, Vec<(f64, f64, f64)>) {
    let Ok(img) = open_image_unlimited(input_path) else {
        return (vec![], vec![]);
    };
    let thumb = img.resize(256, 256, FilterType::Triangle).to_rgb8();

    // 12 hue bins (30 deg each) for chromatic clusters
    let mut bin_w = [0.0_f64; 12];
    let mut bin_r = [0.0_f64; 12];
    let mut bin_g = [0.0_f64; 12];
    let mut bin_b = [0.0_f64; 12];

    let mut light_cnt = 0.0_f64;
    let mut light_r = 0.0_f64;
    let mut light_g = 0.0_f64;
    let mut light_b = 0.0_f64;

    for p in thumb.pixels() {
        let rf = p[0] as f64 / 255.0;
        let gf = p[1] as f64 / 255.0;
        let bf = p[2] as f64 / 255.0;
        let (h, s, v) = rgb_to_hsv(rf, gf, bf);
        if v >= 0.72 && s <= 0.34 {
            light_cnt += 1.0;
            light_r += rf;
            light_g += gf;
            light_b += bf;
        } else if s >= 0.16 && (0.06..=0.95).contains(&v) {
            let idx = ((h * 12.0).floor() as usize).min(11);
            let w = s * (0.35 + 0.65 * v);
            bin_w[idx] += w;
            bin_r[idx] += rf * w;
            bin_g[idx] += gf * w;
            bin_b[idx] += bf * w;
        }
    }

    let total_pixels = (thumb.width() as f64) * (thumb.height() as f64);
    let min_primary_w = (total_pixels * 0.015).max(1.0);
    let mut order: Vec<usize> = (0..12).filter(|&i| bin_w[i] >= min_primary_w).collect();
    order.sort_by(|&a, &b| bin_w[b].partial_cmp(&bin_w[a]).unwrap_or(std::cmp::Ordering::Equal));

    let mut chromatic = Vec::new();
    let mut picked_bins: Vec<usize> = Vec::new();
    for idx in order {
        let too_close = picked_bins.iter().any(|&pb| {
            let d = (idx as isize - pb as isize).abs();
            d <= 1 || d >= 11
        });
        if too_close {
            continue;
        }
        let w = bin_w[idx];
        chromatic.push((bin_r[idx] / w, bin_g[idx] / w, bin_b[idx] / w));
        picked_bins.push(idx);
        if chromatic.len() >= 2 {
            break;
        }
    }

    // 1차 탐색에서 유채색이 전혀 안 잡힌 경우(예: 파스텔 민트/스카이블루/베이비핑크 원단):
    // 밝은 바탕 제외 조건을 풀고 s >= 0.06 이상의 파스텔 유채색에서 주 색상을 추출
    if chromatic.is_empty() {
        let mut p_w = [0.0_f64; 12];
        let mut p_r = [0.0_f64; 12];
        let mut p_g = [0.0_f64; 12];
        let mut p_b = [0.0_f64; 12];
        for p in thumb.pixels() {
            let rf = p[0] as f64 / 255.0;
            let gf = p[1] as f64 / 255.0;
            let bf = p[2] as f64 / 255.0;
            let (h, s, v) = rgb_to_hsv(rf, gf, bf);
            if s >= 0.06 && (0.06..=0.98).contains(&v) {
                let idx = ((h * 12.0).floor() as usize).min(11);
                let w = s * (0.35 + 0.65 * v);
                p_w[idx] += w;
                p_r[idx] += rf * w;
                p_g[idx] += gf * w;
                p_b[idx] += bf * w;
            }
        }
        let mut p_order: Vec<usize> = (0..12).filter(|&i| p_w[i] > 0.5).collect();
        p_order.sort_by(|&a, &b| p_w[b].partial_cmp(&p_w[a]).unwrap_or(std::cmp::Ordering::Equal));
        if let Some(&idx) = p_order.first() {
            let w = p_w[idx];
            chromatic.push((p_r[idx] / w, p_g[idx] / w, p_b[idx] / w));
        }
    }

    let mut light_anchors = Vec::new();
    if light_cnt >= 30.0 {
        light_anchors.push((light_r / light_cnt, light_g / light_cnt, light_b / light_cnt));
    }

    (chromatic, light_anchors)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecolorVariantSpec {
    pub colors: Vec<String>,
    pub ratios: Vec<u32>,
    #[serde(default)]
    pub mapping_offset: usize,
}

#[derive(Debug, Clone)]
pub struct OklabCluster {
    pub l: f64,
    pub a: f64,
    pub b: f64,
    pub c: f64,
    pub share: f64,
}

/// 결정론적 Oklab K-Means++ (64셀 히스토그램 최원거리 초기화 + 10회 반복) — JS 미리보기와 1:1 동일
pub fn extract_recolor_clusters_native(
    input_path: &Path,
    k: usize,
    preserve_light_ground: bool,
) -> Vec<OklabCluster> {
    if k < 2 {
        return vec![];
    }
    let Ok(img) = open_image_unlimited(input_path) else {
        return vec![];
    };
    let thumb = img.resize(160, 160, FilterType::Triangle).to_rgb8();
    let total_px = (thumb.width() as usize) * (thumb.height() as usize);
    let stride = (total_px / 8000).max(1);

    let raw = thumb.as_raw();
    let mut pts: Vec<(f64, f64, f64)> = Vec::with_capacity(8000);
    let mut idx = 0usize;
    while idx < total_px {
        let base = idx * 3;
        let (l, a, b) = rgb01_to_oklab(
            raw[base] as f64 / 255.0,
            raw[base + 1] as f64 / 255.0,
            raw[base + 2] as f64 / 255.0,
        );
        let c = (a * a + b * b).sqrt();
        if !(preserve_light_ground && l >= 0.84 && c <= 0.045) {
            pts.push((l, a, b));
        }
        idx += stride;
    }

    let min_keep = ((total_px as f64 / stride as f64) * 0.1).max(30.0) as usize;
    if pts.len() < min_keep {
        pts.clear();
        let mut idx2 = 0usize;
        while idx2 < total_px {
            let base = idx2 * 3;
            pts.push(rgb01_to_oklab(
                raw[base] as f64 / 255.0,
                raw[base + 1] as f64 / 255.0,
                raw[base + 2] as f64 / 255.0,
            ));
            idx2 += stride;
        }
    }
    if pts.is_empty() {
        return vec![];
    }

    let mut cell_cnt = [0usize; 64];
    let mut cell_l = [0.0_f64; 64];
    let mut cell_a = [0.0_f64; 64];
    let mut cell_b = [0.0_f64; 64];
    for &(l, a, b) in &pts {
        let li = ((l * 4.0).floor() as isize).clamp(0, 3) as usize;
        let ai = (((a + 0.28) / 0.56 * 4.0).floor() as isize).clamp(0, 3) as usize;
        let bi = (((b + 0.28) / 0.56 * 4.0).floor() as isize).clamp(0, 3) as usize;
        let ci = (li << 4) | (ai << 2) | bi;
        cell_cnt[ci] += 1;
        cell_l[ci] += l;
        cell_a[ci] += a;
        cell_b[ci] += b;
    }

    let min_cell = ((pts.len() as f64 * 0.004).floor() as usize).max(2);
    let mut cands: Vec<(usize, f64, f64, f64)> = Vec::new();
    for ci in 0..64 {
        if cell_cnt[ci] >= min_cell {
            let c = cell_cnt[ci] as f64;
            cands.push((cell_cnt[ci], cell_l[ci] / c, cell_a[ci] / c, cell_b[ci] / c));
        }
    }
    cands.sort_by(|x, y| y.0.cmp(&x.0));

    let mut centers: Vec<[f64; 3]> = Vec::with_capacity(k);
    if !cands.is_empty() {
        centers.push([cands[0].1, cands[0].2, cands[0].3]);
        while centers.len() < k && centers.len() < cands.len() {
            let mut best_cand: Option<[f64; 3]> = None;
            let mut best_score = -1.0_f64;
            for &(cnt, cl, ca, cb) in &cands {
                let mut min_d = f64::INFINITY;
                for ct in &centers {
                    let d2 = 0.55 * (cl - ct[0]).powi(2)
                        + 2.4 * ((ca - ct[1]).powi(2) + (cb - ct[2]).powi(2));
                    if d2 < min_d {
                        min_d = d2;
                    }
                }
                let ch = (ca * ca + cb * cb).sqrt();
                let score = min_d * (cnt as f64).powf(0.18) * (1.0 + 3.5 * ch);
                if score > best_score {
                    best_score = score;
                    best_cand = Some([cl, ca, cb]);
                }
            }
            if let Some(bc) = best_cand {
                centers.push(bc);
            } else {
                break;
            }
        }
    }
    while centers.len() < k {
        let base = centers.first().copied().unwrap_or([0.55, 0.0, 0.0]);
        let step = ((centers.len() + 1) / 2) as f64;
        let sign = if centers.len() % 2 == 1 { 0.14 } else { -0.14 };
        centers.push([
            (base[0] + sign * step).clamp(0.08, 0.92),
            base[1] * 0.7,
            base[2] * 0.7,
        ]);
    }

    let mut cnt = vec![0usize; k];
    let mut sum_l = vec![0.0_f64; k];
    let mut sum_a = vec![0.0_f64; k];
    let mut sum_b = vec![0.0_f64; k];
    for _ in 0..10 {
        cnt.fill(0);
        sum_l.fill(0.0);
        sum_a.fill(0.0);
        sum_b.fill(0.0);
        for &(l, a, b) in &pts {
            let mut best_j = 0usize;
            let mut best_d = f64::INFINITY;
            for (j, ct) in centers.iter().enumerate() {
                let d2 = 0.55 * (l - ct[0]).powi(2)
                    + 2.2 * ((a - ct[1]).powi(2) + (b - ct[2]).powi(2));
                if d2 < best_d {
                    best_d = d2;
                    best_j = j;
                }
            }
            cnt[best_j] += 1;
            sum_l[best_j] += l;
            sum_a[best_j] += a;
            sum_b[best_j] += b;
        }
        for j in 0..k {
            if cnt[j] > 0 {
                let c = cnt[j] as f64;
                centers[j] = [sum_l[j] / c, sum_a[j] / c, sum_b[j] / c];
            }
        }
    }

    let n_pts = pts.len() as f64;
    let mut clusters: Vec<OklabCluster> = (0..k)
        .map(|j| {
            let (l, a, b) = (centers[j][0], centers[j][1], centers[j][2]);
            OklabCluster {
                l,
                a,
                b,
                c: (a * a + b * b).sqrt(),
                share: cnt[j] as f64 / n_pts,
            }
        })
        .collect();
    clusters.sort_by(|x, y| y.share.partial_cmp(&x.share).unwrap_or(std::cmp::Ordering::Equal));
    clusters
}

/// 통합 리컬러링 다중 타깃 Oklab/Oklch 3D LUT(.cube) 생성기 — JS 실시간 미리보기와 100% 동일 공식
pub fn build_multi_recolor_lut_text(
    clusters: &[OklabCluster],
    dst_rgbs: &[(f64, f64, f64)],
    ratios: &[u32],
    mapping_offset: usize,
    preserve_light_ground: bool,
    color_intensity: u32,
    recolor_softness: u32,
    size: usize,
) -> String {
    let k = clusters.len().min(dst_rgbs.len());
    let intensity = (color_intensity as f64 / 100.0).clamp(0.30, 2.00);
    let softness = (recolor_softness as f64 / 100.0).clamp(0.0, 1.0);
    let r_avg = 1.0 / (k.max(1) as f64);
    let i_scale = if intensity <= 1.0 {
        intensity
    } else {
        1.0 + 0.80 * (intensity - 1.0)
    };
    let l_mix_base = 0.50 + 0.50 * (1.0 - 0.35 * softness);
    let l_mix = if intensity <= 1.0 {
        l_mix_base * (0.45 + 0.55 * intensity)
    } else {
        l_mix_base
    };

    let w_l = 0.65_f64;
    let w_c = 2.0_f64;
    let sep_mult = 0.36 + 0.36 * softness;
    let prior_exp = 0.72 - 0.32 * softness;
    let edge_pow = 0.42 + 0.32 * softness;
    let c_floor = 0.78 - 0.40 * softness;
    let soft_c_boost = 1.0 + 0.18 * softness;

    let mut nn_dists = vec![0.20_f64; k];
    for i in 0..k {
        let mut md = f64::INFINITY;
        let c1 = &clusters[i];
        for j in 0..k {
            if i == j {
                continue;
            }
            let c2 = &clusters[j];
            let d = (w_l * (c1.l - c2.l).powi(2)
                + w_c * ((c1.a - c2.a).powi(2) + (c1.b - c2.b).powi(2)))
            .sqrt();
            if d < md {
                md = d;
            }
        }
        if md.is_finite() {
            nn_dists[i] = md;
        }
    }

    struct Slot {
        sl: f64,
        sa: f64,
        sb: f64,
        sc: f64,
        tl: f64,
        tc: f64,
        gamma: f64,
        cos_h: f64,
        sin_h: f64,
        inv_2sig2: f64,
        prior: f64,
    }

    let mut slots: Vec<Slot> = Vec::with_capacity(k);
    for i in 0..k {
        let src_idx = (i + mapping_offset) % k;
        let sc = &clusters[src_idx];
        let (tl, ta, tb) = rgb01_to_oklab(dst_rgbs[i].0, dst_rgbs[i].1, dst_rgbs[i].2);
        let tc = (ta * ta + tb * tb).sqrt();
        let th = tb.atan2(ta);
        let r_k = (ratios.get(i).copied().unwrap_or(10) as f64 / 100.0).max(0.05);
        let ratio_rel = (r_k / r_avg).clamp(0.18, 2.8);
        let base_sig_i = (nn_dists[src_idx] * sep_mult).clamp(0.042, 0.16);
        let sigma = base_sig_i * (0.82 + 0.28 * ratio_rel.sqrt());
        let inv_2sig2 = 1.0 / (2.0 * sigma * sigma);
        let prior = ratio_rel.powf(prior_exp);
        let sl_c = sc.l.clamp(0.18, 0.85);
        let tl_c = tl.clamp(0.18, 0.88);
        let gamma = (tl_c.ln() / sl_c.ln()).clamp(0.62, 1.65);
        slots.push(Slot {
            sl: sc.l,
            sa: sc.a,
            sb: sc.b,
            sc: sc.c.max(0.045),
            tl,
            tc,
            gamma,
            cos_h: th.cos(),
            sin_h: th.sin(),
            inv_2sig2,
            prior,
        });
    }

    let n_total = size * size * size;
    let mut out = String::with_capacity(n_total * 28 + 128);
    out.push_str("TITLE \"PhotoCraft Multi-Color Recolor Oklch LUT\"\n");
    out.push_str(&format!("LUT_3D_SIZE {}\n", size));
    out.push_str("DOMAIN_MIN 0.0 0.0 0.0\nDOMAIN_MAX 1.0 1.0 1.0\n");

    let denom = (size.saturating_sub(1)).max(1) as f64;
    for bi in 0..size {
        let bv = bi as f64 / denom;
        for gi in 0..size {
            let gv = gi as f64 / denom;
            for ri in 0..size {
                let rv = ri as f64 / denom;
                let (l_val, a_val, b_val) = rgb01_to_oklab(rv, gv, bv);
                let c_val = (a_val * a_val + b_val * b_val).sqrt();
                let l_safe = l_val.clamp(0.001, 0.999);

                let (mut w_sum, mut acc_l, mut acc_a, mut acc_b) = (0.0, 0.0, 0.0, 0.0);
                for sl in &slots {
                    let dl = l_val - sl.sl;
                    let da = a_val - sl.sa;
                    let db = b_val - sl.sb;
                    let d2 = w_l * dl * dl + w_c * (da * da + db * db);
                    let wj = sl.prior * (-d2 * sl.inv_2sig2).exp() + 1e-12;

                    let curve_l = l_safe.powf(sl.gamma);
                    let add_l = (sl.tl + dl * 0.72).clamp(0.03, 0.97);
                    let target_lj = add_l * (1.0 - softness) + curve_l * softness;
                    let out_lj = (l_val + (target_lj - l_val) * l_mix).clamp(0.02, 0.98);

                    let edge_fade = (std::f64::consts::PI * out_lj).sin().max(0.0).powf(edge_pow);
                    let c_ratio = (c_val / sl.sc).clamp(0.0, 1.55);
                    let c_mod = c_floor + (1.0 - c_floor) * c_ratio.powf(0.72);
                    let out_cj = (sl.tc * edge_fade * c_mod * i_scale * soft_c_boost).clamp(0.0, 0.37);

                    w_sum += wj;
                    acc_l += wj * out_lj;
                    acc_a += wj * (out_cj * sl.cos_h);
                    acc_b += wj * (out_cj * sl.sin_h);
                }

                let mut mix_l = acc_l / w_sum;
                let mut mix_a = acc_a / w_sum;
                let mut mix_b = acc_b / w_sum;

                if preserve_light_ground {
                    let bg_l = ((l_val - 0.78) / 0.14).clamp(0.0, 1.0);
                    let bg_c = ((0.08 - c_val) / 0.05).clamp(0.0, 1.0);
                    let bg_mask = bg_l * bg_c;
                    mix_l = mix_l * (1.0 - bg_mask) + l_val * bg_mask;
                    mix_a = mix_a * (1.0 - bg_mask) + a_val * bg_mask;
                    mix_b = mix_b * (1.0 - bg_mask) + b_val * bg_mask;
                }

                let mix_c = (mix_a * mix_a + mix_b * mix_b).sqrt();
                let mix_h = mix_b.atan2(mix_a);
                let (or, og, ob) = oklch_to_srgb_gamut_mapped(mix_l, mix_c, mix_h);
                out.push_str(&format!("{:.6} {:.6} {:.6}\n", or, og, ob));
            }
        }
    }
    out
}

/// 통합 리컬러링 시안 리스트를 Oklch 다중 클러스터 3D LUT 스텝으로 변환
pub fn build_recolor_colorways_from_variants(
    variants: &[RecolorVariantSpec],
    input_path: &Path,
    preserve_light_ground: bool,
    color_intensity: u32,
    recolor_softness: u32,
) -> Result<Vec<ColorwaySpec>, String> {
    if variants.is_empty() {
        return Err("리컬러링 시안 목록이 비어 있습니다.".to_string());
    }

    let mut cluster_cache: std::collections::HashMap<usize, Vec<OklabCluster>> =
        std::collections::HashMap::new();
    let mut colorways = Vec::with_capacity(variants.len());

    for (idx, var) in variants.iter().enumerate() {
        if var.colors.is_empty() {
            continue;
        }
        let parsed: Result<Vec<(f64, f64, f64)>, String> =
            var.colors.iter().map(|h| parse_hex_rgb01(h)).collect();
        let dst_rgbs = parsed?;
        let k = dst_rgbs.len();

        let cube_text = if k == 1 {
            let (chromatic, _) = extract_color_clusters_native(input_path);
            let src = chromatic.first().copied().unwrap_or((0.6, 0.4, 0.35));
            build_oklch_target_lut_text(src, dst_rgbs[0], preserve_light_ground, color_intensity, 33)
        } else {
            let clusters = cluster_cache
                .entry(k)
                .or_insert_with(|| extract_recolor_clusters_native(input_path, k, preserve_light_ground));
            if clusters.len() < k {
                return Err(format!("원본 이미지에서 {}개 색상 영역을 추출하지 못했습니다.", k));
            }
            build_multi_recolor_lut_text(
                clusters,
                &dst_rgbs,
                &var.ratios,
                var.mapping_offset,
                preserve_light_ground,
                color_intensity,
                recolor_softness,
                33,
            )
        };

        let combo_label = var
            .colors
            .iter()
            .enumerate()
            .map(|(i, h)| {
                let pct = var.ratios.get(i).copied().unwrap_or(0);
                format!("{}({}%)", h.to_uppercase(), pct)
            })
            .collect::<Vec<_>>()
            .join(" + ");

        let steps = vec![json!({
            "id": "image.adjustments.colorLookup",
            "params": {
                "data": cube_text,
                "dataEncoding": "text",
                "lutFormat": "cube",
                "fileName": format!("recolor_oklch_cw{}.cube", idx + 1),
                "interpolation": "tetrahedral",
                "dither": true
            }
        })];

        colorways.push(ColorwaySpec {
            name: format!("Recolor [{}] (Oklch {}%)", combo_label, color_intensity),
            steps,
        });
    }

    Ok(colorways)
}

/// 비-AI(빠른 프리셋) 주 색상 팔레트 모드용: Oklch 극좌표 3D LUT(colorLookup) 기반 무경계 컬러웨이 생성
pub fn build_lut_colorways_from_targets(
    hex_list: &[String],
    input_path: &Path,
    preserve_light_ground: bool,
    color_intensity: u32,
) -> Result<Vec<ColorwaySpec>, String> {
    let (chromatic, _light_anchors) = extract_color_clusters_native(input_path);
    if chromatic.is_empty() {
        let orig_hsv = analyze_original_dominant_hsv_native(input_path);
        return build_colorways_from_targets(hex_list, orig_hsv, 0);
    }

    let parsed_targets: Result<Vec<(f64, f64, f64)>, String> =
        hex_list.iter().map(|h| parse_hex_rgb01(h)).collect();
    let targets = parsed_targets?;
    let src_dominant = chromatic[0];
    let mut colorways = Vec::new();

    for (i, hex_str) in hex_list.iter().enumerate() {
        let cube_text = build_oklch_target_lut_text(src_dominant, targets[i], preserve_light_ground, color_intensity, 33);
        let steps = vec![json!({
            "id": "image.adjustments.colorLookup",
            "params": {
                "data": cube_text,
                "dataEncoding": "text",
                "lutFormat": "cube",
                "fileName": format!("preset_oklch_cw{}.cube", i + 1),
                "interpolation": "tetrahedral",
                "dither": true
            }
        })];

        colorways.push(ColorwaySpec {
            name: format!("Target {} (Oklch {}%)", hex_str.to_uppercase(), color_intensity),
            steps,
        });
    }

    Ok(colorways)
}

pub fn build_colorways_from_targets(
    hex_list: &[String],
    orig_hsv: (f64, f64, f64),
    profile_sat_bias: i32,
) -> Result<Vec<ColorwaySpec>, String> {
    let (orig_h, orig_s, orig_v) = orig_hsv;
    let mut colorways = Vec::new();

    for hex_str in hex_list {
        let (t_h, t_s, t_v) = parse_hex_hsv(hex_str)?;
        let mut dh = (t_h - orig_h + 180.0).rem_euclid(360.0) - 180.0;
        if dh < -180.0 {
            dh += 360.0;
        }
        let hue_shift = clamp_i32(dh, -180, 180);

        let sat_delta = if t_s < 0.12 {
            clamp_i32(-72.0 + (t_s * 120.0), -82, -55)
        } else {
            clamp_i32((t_s - orig_s) * 48.0 + profile_sat_bias as f64, -38, 36)
        };
        let light_delta = clamp_i32((t_v - orig_v) * 26.0, -18, 16);

        let s_clean = hex_str.trim().trim_start_matches('#');
        let exp = if s_clean.len() == 3 {
            let cs: Vec<char> = s_clean.chars().collect();
            format!("{0}{0}{1}{1}{2}{2}", cs[0], cs[1], cs[2])
        } else {
            s_clean.to_string()
        };
        let tr = u8::from_str_radix(&exp[0..2], 16).unwrap_or(128) as f64 / 255.0;
        let tg = u8::from_str_radix(&exp[2..4], 16).unwrap_or(128) as f64 / 255.0;
        let tb = u8::from_str_radix(&exp[4..6], 16).unwrap_or(128) as f64 / 255.0;
        let mean_t = (tr + tg + tb) / 3.0;
        let scale = if t_s < 0.12 { 10.0 } else { 32.0 };
        let cb_r = clamp_i32((tr - mean_t) * scale, -22, 22);
        let cb_g = clamp_i32((tg - mean_t) * scale, -22, 22);
        let cb_b = clamp_i32((tb - mean_t) * scale, -22, 22);

        let steps = vec![
            json!({
                "id": "image.adjustments.hueSaturation",
                "params": {
                    "hue": hue_shift,
                    "saturation": sat_delta,
                    "lightness": light_delta
                }
            }),
            json!({
                "id": "image.adjustments.colorBalance",
                "params": {
                    "shadows": [clamp_i32(cb_r as f64 * 0.75, -18, 18), clamp_i32(cb_g as f64 * 0.75, -18, 18), clamp_i32(cb_b as f64 * 0.75, -18, 18)],
                    "midtones": [cb_r, cb_g, cb_b],
                    "highlights": [clamp_i32(cb_r as f64 * 0.45, -12, 12), clamp_i32(cb_g as f64 * 0.45, -12, 12), clamp_i32(cb_b as f64 * 0.45, -12, 12)],
                    "preserveLuminosity": true
                }
            }),
        ];

        colorways.push(ColorwaySpec {
            name: format!("Target {}", hex_str.to_uppercase()),
            steps,
        });
    }

    Ok(colorways)
}

pub fn expand_colorways(base: &[ColorwaySpec], target_count: usize) -> Vec<ColorwaySpec> {
    if base.is_empty() || base.len() >= target_count {
        return base.iter().take(target_count).cloned().collect();
    }

    let extra_palette: [(&str, i32, [i32; 3]); 4] = [
        ("Turquoise & Mint", 172, [-14, 10, 12]),
        ("Coral Pink & Blush", -38, [14, -8, 8]),
        ("Chartreuse & Pistachio", 78, [-4, 14, -14]),
        ("Cobalt & Periwinkle", -112, [-10, -4, 20]),
    ];

    let mut sats = Vec::new();
    let mut lights = Vec::new();
    for cw in base {
        for st in &cw.steps {
            if st.get("id").and_then(|v| v.as_str()) == Some("image.adjustments.hueSaturation") {
                if let Some(p) = st.get("params") {
                    if let Some(s) = p.get("saturation").and_then(|v| v.as_i64()) {
                        sats.push(s as i32);
                    }
                    if let Some(l) = p.get("lightness").and_then(|v| v.as_i64()) {
                        lights.push(l as i32);
                    }
                }
            }
        }
    }

    let avg_sat = if sats.is_empty() {
        0
    } else {
        (sats.iter().sum::<i32>() as f64 / sats.len() as f64).round() as i32
    };
    let avg_light = if lights.is_empty() {
        0
    } else {
        (lights.iter().sum::<i32>() as f64 / lights.len() as f64).round() as i32
    };

    let mut result = base.to_vec();
    let mut idx = 0usize;
    while result.len() < target_count {
        let (name, base_hue, cb) = extra_palette[idx % extra_palette.len()];
        let shift_extra = ((idx / extra_palette.len()) as i32) * 28;
        let hue = ((base_hue + shift_extra + 180).rem_euclid(360)) - 180;
        result.push(ColorwaySpec {
            name: name.to_string(),
            steps: vec![
                json!({
                    "id": "image.adjustments.hueSaturation",
                    "params": {"hue": hue, "saturation": avg_sat, "lightness": avg_light}
                }),
                json!({
                    "id": "image.adjustments.colorBalance",
                    "params": {
                        "shadows": [clamp_i32(cb[0] as f64 * 0.8, -22, 22), clamp_i32(cb[1] as f64 * 0.8, -22, 22), clamp_i32(cb[2] as f64 * 0.8, -22, 22)],
                        "midtones": cb,
                        "highlights": [clamp_i32(cb[0] as f64 * 0.5, -14, 14), clamp_i32(cb[1] as f64 * 0.5, -14, 14), clamp_i32(cb[2] as f64 * 0.5, -14, 14)],
                        "preserveLuminosity": true
                    }
                }),
            ],
        });
        idx += 1;
    }

    result
}

pub fn apply_reference_mood(colorways: &mut [ColorwaySpec], ref_mood: &RefMood) {
    for cw in colorways.iter_mut() {
        for step in cw.steps.iter_mut() {
            let sid = step.get("id").and_then(|v| v.as_str()).unwrap_or("");
            if sid == "image.adjustments.hueSaturation" {
                if let Some(params) = step.get_mut("params").and_then(|v| v.as_object_mut()) {
                    if params.contains_key("hue") {
                        let cur_s = params.get("saturation").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                        let cur_l = params.get("lightness").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                        params.insert("saturation".into(), json!(clamp_i32((cur_s + ref_mood.sat_offset) as f64, -45, 45)));
                        params.insert("lightness".into(), json!(clamp_i32((cur_l + ref_mood.light_offset) as f64, -22, 22)));
                    }
                }
            } else if sid == "image.adjustments.colorBalance" {
                if let Some(params) = step.get_mut("params").and_then(|v| v.as_object_mut()) {
                    for (zone, weight) in [("shadows", 0.7), ("midtones", 1.0), ("highlights", 0.6)] {
                        if let Some(arr) = params.get(zone).and_then(|v| v.as_array()) {
                            if arr.len() == 3 {
                                let new_arr: Vec<Value> = (0..3)
                                    .map(|i| {
                                        let cur = arr[i].as_i64().unwrap_or(0) as f64;
                                        json!(clamp_i32(cur + ref_mood.cb_offset[i] as f64 * weight, -35, 35))
                                    })
                                    .collect();
                                params.insert(zone.into(), Value::Array(new_arr));
                            }
                        }
                    }
                }
            }
        }
    }
}

pub fn apply_preserve_light_ground(colorways: &mut [ColorwaySpec]) {
    for cw in colorways.iter_mut() {
        for step in cw.steps.iter_mut() {
            let sid = step.get("id").and_then(|v| v.as_str()).unwrap_or("");
            if sid == "image.adjustments.hueSaturation" {
                if let Some(params) = step.get_mut("params").and_then(|v| v.as_object_mut()) {
                    let cur_l = params.get("lightness").and_then(|v| v.as_i64()).unwrap_or(0);
                    if cur_l < 0 {
                        params.insert("lightness".into(), json!(0));
                    }
                }
            } else if sid == "image.adjustments.colorBalance" {
                if let Some(params) = step.get_mut("params").and_then(|v| v.as_object_mut()) {
                    params.insert("highlights".into(), json!([0, 0, 0]));
                    params.insert("preserveLuminosity".into(), json!(true));
                }
            }
        }
    }
}

pub fn to_adjustment_layer_steps(steps: &[Value]) -> Vec<Value> {
    steps
        .iter()
        .map(|st| {
            let sid = st.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let params = st.get("params").cloned().unwrap_or_else(|| json!({}));
            if let Some(adj_name) = sid.strip_prefix("image.adjustments.") {
                json!({
                    "id": format!("layer.newAdjustmentLayer.{}", adj_name),
                    "params": params
                })
            } else {
                st.clone()
            }
        })
        .collect()
}

fn count_layers_recursive(layers: &[Value]) -> (u32, u32) {
    let mut total = 0u32;
    let mut groups = 0u32;
    for lyr in layers {
        total += 1;
        if lyr.get("kind").and_then(|v| v.as_str()) == Some("Group") {
            groups += 1;
        }
        if let Some(children) = lyr.get("children").and_then(|v| v.as_array()) {
            if !children.is_empty() {
                let (ct, cg) = count_layers_recursive(children);
                total += ct;
                groups += cg;
            }
        }
    }
    (total, groups)
}

pub async fn inspect_layers_native(
    cli_path: &Path,
    input_path: &Path,
) -> Result<LayerInspectResult, String> {
    let parent = input_path
        .parent()
        .ok_or_else(|| "입력 파일의 상위 폴더를 찾을 수 없습니다.".to_string())?;
    let fname = input_path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "유효하지 않은 파일명입니다.".to_string())?;

    let mut client = PhotoCraftMcpClient::spawn(cli_path, parent, parent, None).await?;
    let res = async {
        client
            .call_tool("doc_open", json!({ "path": fname, "approve_high_memory": true }))
            .await?;
        let insp = client.call_tool("doc_inspect", json!({})).await?;
        let _ = client.call_tool("doc_close", json!({})).await;
        Ok::<Value, String>(insp)
    }
    .await;
    client.close().await;

    let insp = res?;
    let txt = insp
        .pointer("/result/content/0/text")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "doc_inspect 결과가 비어 있습니다.".to_string())?;
    let doc_info: Value =
        serde_json::from_str(txt).map_err(|e| format!("doc_inspect 파싱 실패: {}", e))?;
    let layers = doc_info
        .get("layers")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let (total, groups) = count_layers_recursive(&layers);
    let is_layered = layers.len() != 1
        || (layers.len() == 1
            && layers[0].get("kind").and_then(|v| v.as_str()) != Some("Pixel"))
        || (layers.len() == 1
            && layers[0]
                .get("children")
                .and_then(|v| v.as_array())
                .map(|a| !a.is_empty())
                .unwrap_or(false));

    let summary = if is_layered {
        if groups > 0 {
            format!("레이어 {}개 (그룹 {}개 포함)", total, groups)
        } else {
            format!("레이어 {}개", total)
        }
    } else {
        "단일 레이어".to_string()
    };

    Ok(LayerInspectResult {
        is_layered,
        total_layers: total,
        group_count: groups,
        summary,
    })
}

pub fn build_contact_sheet_native(
    original_path: Option<&Path>,
    output_dir: &Path,
    prefix: &str,
    out_sheet_path: &Path,
) -> Result<PathBuf, String> {
    let mut items: Vec<PathBuf> = Vec::new();
    if let Some(orig) = original_path {
        if orig.exists() {
            items.push(orig.to_path_buf());
        }
    }

    let pref_lower = prefix.trim().to_lowercase();
    if let Ok(rd) = std::fs::read_dir(output_dir) {
        let mut matched: Vec<PathBuf> = rd
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                if !p.is_file() {
                    return false;
                }
                let ext = p
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_lowercase();
                if !matches!(ext.as_str(), "tif" | "tiff" | "png" | "jpg" | "jpeg") {
                    return false;
                }
                let name = p
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("")
                    .to_lowercase();
                name.starts_with(&pref_lower) && !name.contains("_contact_sheet")
            })
            .collect();
        matched.sort_by(|a, b| a.file_name().cmp(&b.file_name()));
        items.extend(matched);
    }

    if items.is_empty() {
        return Err(format!("비교 시트에 포함할 파일이 없습니다: {}", prefix));
    }

    let mut thumbs: Vec<RgbImage> = Vec::new();
    for p in &items {
        let img = open_image_unlimited(p)?;
        let resized = img.resize(640, 420, FilterType::Triangle).to_rgb8();
        thumbs.push(resized);
    }

    let cols: u32 = if thumbs.len() <= 4 { 2 } else { 3 };
    let max_w = thumbs.iter().map(|im| im.width()).max().unwrap_or(320);
    let max_h = thumbs.iter().map(|im| im.height()).max().unwrap_or(240);
    let pad = 24u32;
    let cell_w = max_w + pad;
    let cell_h = max_h + pad;
    let rows = (thumbs.len() as u32 + cols - 1) / cols;

    let mut sheet = RgbImage::from_pixel(
        cols * cell_w + pad,
        rows * cell_h + pad,
        Rgb([255, 255, 255]),
    );

    for (idx, thumb) in thumbs.iter().enumerate() {
        let r = (idx as u32) / cols;
        let c = (idx as u32) % cols;
        let x = pad + c * cell_w + (max_w - thumb.width()) / 2;
        let y = pad + r * cell_h + (max_h - thumb.height()) / 2;
        let _ = sheet.copy_from(thumb, x, y);
    }

    if let Some(parent) = out_sheet_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    sheet
        .save_with_format(out_sheet_path, ImageFormat::Png)
        .map_err(|e| format!("비교 시트 저장 실패: {}", e))?;

    Ok(out_sheet_path.to_path_buf())
}
