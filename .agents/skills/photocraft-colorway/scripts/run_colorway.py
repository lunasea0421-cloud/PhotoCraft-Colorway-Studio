#!/usr/bin/env python3
"""PhotoCraft MCP 기반 텍스타일 컬러웨이 일괄 생성 및 검증 스크립트."""

import argparse
import colorsys
import copy
import io
import json
import math
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

Image.MAX_IMAGE_PIXELS = None
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

DEFAULT_PHOTOCRAFT_CLI = r"C:\Program Files\PhotoCraft\photocraft-cli.exe"
SKILL_DIR = Path(__file__).resolve().parent.parent
PRESETS_PATH = SKILL_DIR / "references" / "style_presets.json"
# replaceColor는 픽셀당 ~62B를 요구하며 PhotoCraft 단일 작업 한계는 8192MB.
# 1.1억 픽셀(~6.8GB) 초과 시 자동으로 상하 N분할 무손실 타일 파이프라인으로 전환.
MAX_REPLACE_COLOR_PIXELS = 110_000_000
ADJUSTMENT_LAYER_UNSUPPORTED = {
    "image.adjustments.replaceColor",
}


def load_presets() -> dict:
    with open(PRESETS_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def list_profiles(data: dict) -> None:
    print("=== Base Mood Profiles ===")
    for pid, info in data.get("profiles", {}).items():
        markets = ", ".join(info.get("recommended_markets", []))
        print(f"- {pid}: {info.get('label', '')} [{len(info.get('colorways', []))}종] (추천: {markets})")
    print("\n=== Export Market Defaults ===")
    for m, cfg in data.get("markets", {}).items():
        print(f"- {m}: 기본={cfg.get('default_profile')} / 대안={cfg.get('alt_profile')}")
    buyers = data.get("buyers", {})
    print(f"\n=== Registered Buyers ({len(buyers)}) ===")
    if not buyers:
        print("- (등록된 업체 없음 — references/style_presets.json 의 buyers 에 추가 가능)")
    else:
        for b, cfg in buyers.items():
            print(f"- {b}: {json.dumps(cfg, ensure_ascii=False)}")


def make_thumbnail(src_path: Path, dst_path: Path, max_side: int = 1200) -> tuple[int, int]:
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src_path) as im:
        im.thumbnail((max_side, max_side))
        im.save(dst_path)
        return im.size


def make_thumbnail_bytes(src_path: Path, max_side: int = 1400) -> bytes:
    """디스크에 임시 파일을 생성하지 않고 메모리 버퍼로 썸네일 PNG 바이트를 반환."""
    buf = io.BytesIO()
    with Image.open(src_path) as im:
        im.thumbnail((max_side, max_side))
        if im.mode not in ("RGB", "RGBA", "L"):
            im = im.convert("RGB")
        im.save(buf, format="PNG", compress_level=3)
    return buf.getvalue()


def build_contact_sheet(items: list[tuple[str, Path]], out_path: Path, cols: int = 2) -> None:
    if not items:
        return
    thumbs = []
    for label, p in items:
        with Image.open(p) as im:
            cp = im.convert("RGB")
            cp.thumbnail((640, 420))
            thumbs.append((label, cp))

    cell_w = max(im.width for _, im in thumbs) + 40
    cell_h = max(im.height for _, im in thumbs) + 64
    rows = (len(thumbs) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell_w + 40, rows * cell_h + 40), (255, 255, 255))
    draw = ImageDraw.Draw(sheet)

    for idx, (label, im) in enumerate(thumbs):
        r, c = divmod(idx, cols)
        x = 20 + c * cell_w + (cell_w - im.width) // 2
        y = 20 + r * cell_h + 10
        sheet.paste(im, (x, y))
        draw.text((x, y + im.height + 10), label, fill=(30, 30, 30))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)


def infer_prefix(input_path: Path) -> str:
    stem = input_path.stem
    cleaned = re.sub(r"\s*\([^)]*\)\s*$", "", stem).strip()
    return cleaned or stem


class PhotoCraftMCPClient:
    def __init__(self, cli_path: str, read_root: Path, write_root: Path):
        self.proc = subprocess.Popen(
            [
                cli_path,
                "mcp",
                "--headless",
                "--automation-read-root",
                str(read_root),
                "--automation-write-root",
                str(write_root),
            ],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
        )
        self.req_id = 0
        self.rpc(
            "initialize",
            {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": {"name": "photocraft-colorway-skill", "version": "1.0"},
            },
        )
        self.rpc("notifications/initialized", notify=True)

    def rpc(self, method: str, params: dict | None = None, notify: bool = False) -> dict | None:
        msg: dict = {"jsonrpc": "2.0", "method": method}
        if params is not None:
            msg["params"] = params
        if not notify:
            self.req_id += 1
            msg["id"] = self.req_id
        assert self.proc.stdin is not None and self.proc.stdout is not None
        self.proc.stdin.write(json.dumps(msg) + "\n")
        self.proc.stdin.flush()
        if not notify:
            line = self.proc.stdout.readline()
            if not line:
                err = self.proc.stderr.read() if self.proc.stderr else ""
                raise RuntimeError(f"PhotoCraft MCP closed unexpectedly: {err}")
            return json.loads(line)
        return None

    def call_tool(self, name: str, arguments: dict) -> dict:
        res = self.rpc("tools/call", {"name": name, "arguments": arguments})
        assert res is not None
        if res.get("result", {}).get("isError"):
            raise RuntimeError(f"MCP tool '{name}' failed: {res}")
        return res

    def close(self) -> None:
        self.proc.terminate()
        try:
            self.proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self.proc.kill()


def _hex_to_rgb01(hex_str: str) -> tuple[float, float, float]:
    s = hex_str.strip().lstrip("#")
    if len(s) == 3:
        s = "".join(ch * 2 for ch in s)
    if len(s) != 6:
        raise ValueError(f"잘못된 HEX 색상 형식입니다: {hex_str}")
    return (
        int(s[0:2], 16) / 255.0,
        int(s[2:4], 16) / 255.0,
        int(s[4:6], 16) / 255.0,
    )


def _rgb01_to_oklab_scalar(r: float, g: float, b: float) -> tuple[float, float, float]:
    def to_lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    rl, gl, bl = to_lin(r), to_lin(g), to_lin(b)
    l = max(0.0, 0.4122214708 * rl + 0.5363325363 * gl + 0.0514459929 * bl) ** (1.0 / 3.0)
    m = max(0.0, 0.2119034982 * rl + 0.6806995451 * gl + 0.1073969566 * bl) ** (1.0 / 3.0)
    s = max(0.0, 0.0883024619 * rl + 0.2817188376 * gl + 0.6299787005 * bl) ** (1.0 / 3.0)
    return (
        0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
    )


def build_smooth_cube_lut_text(mappings: list[dict], size: int = 33) -> str:
    """
    Oklab 연속 3D LUT(.cube) 텍스트 생성기.
    직물 조직감(하이라이트~실 틈새 그림자)을 100% 보존하면서 경계·프린징 없이 다색 치환.
    mappings 항목:
      - src_hex: 원본 대표색 HEX (필수)
      - dst_hex: 목표 HEX (None/생략 시 해당 색 보호 앵커)
      - hue_sigma_deg: 색상각 가우시안 폭 (기본 35도, 앵커 26도)
      - l_sigma: 명도 가우시안 폭 (기본 0.45, 앵커 0.25)
      - chroma_gate: 무채색 보호 임계치 (기본 0.025)
    """
    import numpy as np

    vals = np.linspace(0.0, 1.0, size)
    B, G, R = np.meshgrid(vals, vals, vals, indexing="ij")
    grid_rgb = np.stack([R, G, B], axis=-1).reshape(-1, 3)

    lin = np.where(grid_rgb <= 0.04045, grid_rgb / 12.92, ((grid_rgb + 0.055) / 1.055) ** 2.4)
    l_c = np.cbrt(np.maximum(0.4122214708 * lin[:, 0] + 0.5363325363 * lin[:, 1] + 0.0514459929 * lin[:, 2], 0.0))
    m_c = np.cbrt(np.maximum(0.2119034982 * lin[:, 0] + 0.6806995451 * lin[:, 1] + 0.1073969566 * lin[:, 2], 0.0))
    s_c = np.cbrt(np.maximum(0.0883024619 * lin[:, 0] + 0.2817188376 * lin[:, 1] + 0.6299787005 * lin[:, 2], 0.0))

    L = 0.2104542553 * l_c + 0.7936177850 * m_c - 0.0040720468 * s_c
    a = 1.9779984951 * l_c - 2.4285922050 * m_c + 0.4505937099 * s_c
    b = 0.0259040371 * l_c + 0.7827717662 * m_c - 0.8086757660 * s_c
    C = np.sqrt(a * a + b * b)
    H = np.arctan2(b, a)

    weights = []
    deltas_L = []
    target_a = []
    target_b = []

    for m in mappings:
        sr, sg, sb_rgb = _hex_to_rgb01(m["src_hex"])
        sL, sa, sb = _rgb01_to_oklab_scalar(sr, sg, sb_rgb)
        sC = math.sqrt(sa * sa + sb * sb)
        sH = math.atan2(sb, sa)
        dH = np.abs(np.arctan2(np.sin(H - sH), np.cos(H - sH)))

        dst_hex = m.get("dst_hex")
        if not dst_hex:
            h_sig = math.radians(float(m.get("hue_sigma_deg", 26.0)))
            l_sig = float(m.get("l_sigma", 0.25))
            w = np.exp(-0.5 * (dH / h_sig) ** 2) * np.exp(-0.5 * ((L - sL) / l_sig) ** 2)
            weights.append(w)
            deltas_L.append(np.zeros_like(L))
            target_a.append(a)
            target_b.append(b)
        else:
            dr, dg, db_rgb = _hex_to_rgb01(dst_hex)
            dL_val, da_val, db_val = _rgb01_to_oklab_scalar(dr, dg, db_rgb)
            h_sig = math.radians(float(m.get("hue_sigma_deg", 35.0)))
            l_sig = float(m.get("l_sigma", 0.45))
            c_gate = np.clip(C / float(m.get("chroma_gate", 0.025)), 0.0, 1.0)
            w = np.exp(-0.5 * (dH / h_sig) ** 2) * np.exp(-0.5 * ((L - sL) / l_sig) ** 2) * c_gate
            weights.append(w)

            # 0->0, sL->dL, 1->1 부드러운 감마 곡선으로 직물 하이라이트 클리핑 방지
            sL_c = max(0.05, min(0.95, sL))
            dL_c = max(0.05, min(0.92, dL_val))
            gamma = max(0.28, min(3.2, math.log(dL_c) / math.log(sL_c)))
            mapped_L = np.power(np.clip(L, 0.0, 1.0), gamma)

            c_ratio = np.clip(C / max(sC, 0.03), 0.0, 1.4)
            deltas_L.append(mapped_L - L)
            target_a.append(da_val * c_ratio)
            target_b.append(db_val * c_ratio)

    if not weights:
        out_rgb = grid_rgb
    else:
        W = np.stack(weights, axis=0)
        id_floor = 0.08
        w_sum = np.sum(W, axis=0) + id_floor
        norm_W = W / w_sum

        out_L = L.copy()
        out_a = a * (id_floor / w_sum)
        out_b = b * (id_floor / w_sum)
        for k in range(len(weights)):
            wk = norm_W[k]
            out_L += wk * deltas_L[k]
            out_a += wk * target_a[k]
            out_b += wk * target_b[k]

        out_L = np.clip(out_L, 0.0, 1.0)
        l_ = out_L + 0.3963377774 * out_a + 0.2158037573 * out_b
        m_ = out_L - 0.1055613458 * out_a - 0.0638541728 * out_b
        s_ = out_L - 0.0894841775 * out_a - 1.2914855480 * out_b
        ll, mm, ss = l_ ** 3, m_ ** 3, s_ ** 3
        rr = +4.0767416621 * ll - 3.3077115913 * mm + 0.2309699292 * ss
        gg = -1.2684380046 * ll + 2.6097574011 * mm - 0.3413193965 * ss
        bb = -0.0041960863 * ll - 0.7034186147 * mm + 1.7076147010 * ss
        lin_out = np.clip(np.stack([rr, gg, bb], axis=-1), 0.0, 1.0)
        out_rgb = np.clip(
            np.where(lin_out <= 0.0031308, 12.92 * lin_out, 1.055 * (lin_out ** (1.0 / 2.4)) - 0.055),
            0.0,
            1.0,
        )

    lines = [
        'TITLE "PhotoCraft Smooth Textile LUT"',
        f"LUT_3D_SIZE {size}",
        "DOMAIN_MIN 0.0 0.0 0.0",
        "DOMAIN_MAX 1.0 1.0 1.0",
    ]
    lines.extend(f"{r_v:.6f} {g_v:.6f} {b_v:.6f}" for r_v, g_v, b_v in out_rgb)
    return "\n".join(lines) + "\n"


def expand_lut_mappings_in_colorways(colorways: list[dict]) -> list[dict]:
    """각 컬러웨이에 lut_mappings가 있으면 Oklab 3D LUT를 생성해 colorLookup step으로 자동 변환."""
    out = []
    for idx, cw in enumerate(colorways, start=1):
        item = copy.deepcopy(cw)
        mappings = item.pop("lut_mappings", None)
        if mappings:
            lut_size = int(item.pop("lut_size", 33))
            cube_text = build_smooth_cube_lut_text(mappings, size=lut_size)
            lut_step = {
                "id": "image.adjustments.colorLookup",
                "params": {
                    "data": cube_text,
                    "dataEncoding": "text",
                    "lutFormat": "cube",
                    "fileName": f"colorway_cw{idx}.cube",
                    "interpolation": "tetrahedral",
                    "dither": True,
                },
            }
            item["steps"] = [lut_step] + list(item.get("steps", []))
        out.append(item)
    return out


def _clamp(val: int, lo: int, hi: int) -> int:
    return max(lo, min(hi, int(round(val))))


def analyze_reference_mood(ref_path: Path) -> dict:
    """레퍼런스 이미지에서 평균 채도·명도·색온도(웜/쿨)를 추출해 무드 오프셋 계산."""
    with Image.open(ref_path) as im:
        rgb = im.convert("RGB")
        rgb.thumbnail((256, 256))
        pixels = list(rgb.getdata())

    if not pixels:
        return {"sat_offset": 0, "light_offset": 0, "cb_offset": [0, 0, 0], "summary": "분석 불가"}

    s_sum = 0.0
    v_sum = 0.0
    r_sum = 0.0
    g_sum = 0.0
    b_sum = 0.0
    count = len(pixels)
    for r, g, b in pixels:
        rf, gf, bf = r / 255.0, g / 255.0, b / 255.0
        _, s, v = colorsys.rgb_to_hsv(rf, gf, bf)
        s_sum += s
        v_sum += v
        r_sum += rf
        g_sum += gf
        b_sum += bf

    avg_s = s_sum / count
    avg_v = v_sum / count
    avg_r = r_sum / count
    avg_g = g_sum / count
    avg_b = b_sum / count
    mean_rgb = (avg_r + avg_g + avg_b) / 3.0

    # 기준 중립값(S=0.42, V=0.58) 대비 레퍼런스 톤 오프셋 산출
    sat_offset = _clamp((avg_s - 0.42) * 55, -24, 24)
    light_offset = _clamp((avg_v - 0.58) * 28, -14, 14)
    cb_r = _clamp((avg_r - mean_rgb) * 45, -14, 14)
    cb_g = _clamp((avg_g - mean_rgb) * 45, -14, 14)
    cb_b = _clamp((avg_b - mean_rgb) * 45, -14, 14)

    summary = (
        f"S={avg_s:.2f}(채도보정 {sat_offset:+d}), "
        f"V={avg_v:.2f}(명도보정 {light_offset:+d}), "
        f"색온도RGB=[{cb_r:+d},{cb_g:+d},{cb_b:+d}]"
    )
    return {
        "avg_s": avg_s,
        "avg_v": avg_v,
        "sat_offset": sat_offset,
        "light_offset": light_offset,
        "cb_offset": [cb_r, cb_g, cb_b],
        "summary": summary,
    }


def apply_reference_mood(colorways: list[dict], ref_mood: dict) -> list[dict]:
    """추출한 레퍼런스 무드 오프셋을 각 컬러웨이의 steps에 블렌딩 적용."""
    sat_off = ref_mood["sat_offset"]
    light_off = ref_mood["light_offset"]
    cb_off = ref_mood["cb_offset"]
    adjusted = []

    for cw in colorways:
        item = copy.deepcopy(cw)
        for step in item.get("steps", []):
            sid = step.get("id", "")
            params = step.get("params", {})
            if sid == "image.adjustments.hueSaturation" and "hue" in params:
                params["saturation"] = _clamp(params.get("saturation", 0) + sat_off, -45, 45)
                params["lightness"] = _clamp(params.get("lightness", 0) + light_off, -22, 22)
            elif sid == "image.adjustments.colorBalance":
                for zone, weight in (("shadows", 0.7), ("midtones", 1.0), ("highlights", 0.6)):
                    if zone in params and isinstance(params[zone], list) and len(params[zone]) == 3:
                        params[zone] = [
                            _clamp(params[zone][i] + cb_off[i] * weight, -35, 35)
                            for i in range(3)
                        ]
        adjusted.append(item)
    return adjusted


def expand_colorways(base_cws: list[dict], target_count: int) -> list[dict]:
    """요청 수량이 프리셋 기본 개수보다 많을 때 균등 색상 스펙트럼 변주를 추가 생성."""
    if not base_cws or len(base_cws) >= target_count:
        return base_cws[:target_count]

    extra_palette = [
        ("Turquoise & Mint", 172, [-14, 10, 12]),
        ("Coral Pink & Blush", -38, [14, -8, 8]),
        ("Chartreuse & Pistachio", 78, [-4, 14, -14]),
        ("Cobalt & Periwinkle", -112, [-10, -4, 20]),
    ]

    result = copy.deepcopy(base_cws)
    # 기본 프로파일의 평균 채도/명도 성향 추출
    base_sats = []
    base_lights = []
    for cw in base_cws:
        for st in cw.get("steps", []):
            if st.get("id") == "image.adjustments.hueSaturation" and "hue" in st.get("params", {}):
                base_sats.append(st["params"].get("saturation", 0))
                base_lights.append(st["params"].get("lightness", 0))
    avg_sat = int(round(sum(base_sats) / len(base_sats))) if base_sats else 0
    avg_light = int(round(sum(base_lights) / len(base_lights))) if base_lights else 0

    idx = 0
    while len(result) < target_count:
        name, hue, cb = extra_palette[idx % len(extra_palette)]
        # 10개 초과 시 위상 오프셋 추가
        cycle_shift = (idx // len(extra_palette)) * 18
        h_val = ((hue + cycle_shift + 180) % 360) - 180
        result.append(
            {
                "name": name,
                "mood": f"확장 스펙트럼 컬러 ({name})",
                "steps": [
                    {
                        "id": "image.adjustments.hueSaturation",
                        "params": {"hue": h_val, "saturation": avg_sat, "lightness": avg_light},
                    },
                    {
                        "id": "image.adjustments.colorBalance",
                        "params": {
                            "shadows": cb,
                            "midtones": cb,
                            "highlights": [int(c * 0.5) for c in cb],
                            "preserveLuminosity": True,
                        },
                    },
                ],
            }
        )
        idx += 1
    return result


def _hex_to_hsv(hex_str: str) -> tuple[float, float, float, tuple[int, int, int]]:
    h_clean = hex_str.strip().lstrip("#")
    if len(h_clean) == 3:
        h_clean = "".join(c * 2 for c in h_clean)
    if len(h_clean) != 6:
        raise ValueError(f"유효하지 않은 HEX 색상입니다: {hex_str}")
    r = int(h_clean[0:2], 16)
    g = int(h_clean[2:4], 16)
    b = int(h_clean[4:6], 16)
    h, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
    return h * 360.0, s, v, (r, g, b)


def analyze_original_dominant_hsv(src_path: Path) -> tuple[float, float, float]:
    """원본 원단에서 유채색 픽셀의 가중 원형 평균 Hue(0~360), S(0~1), V(0~1) 추출."""
    with Image.open(src_path) as im:
        rgb = im.convert("RGB")
        rgb.thumbnail((256, 256))
        pixels = list(rgb.getdata())

    sin_sum = 0.0
    cos_sum = 0.0
    w_sum = 0.0
    s_sum = 0.0
    v_sum = 0.0
    all_v = 0.0

    for r, g, b in pixels:
        rf, gf, bf = r / 255.0, g / 255.0, b / 255.0
        h, s, v = colorsys.rgb_to_hsv(rf, gf, bf)
        all_v += v
        if s >= 0.14 and 0.08 <= v <= 0.96:
            w = s * (0.5 + 0.5 * v)
            rad = h * 2.0 * math.pi
            sin_sum += math.sin(rad) * w
            cos_sum += math.cos(rad) * w
            s_sum += s * w
            v_sum += v * w
            w_sum += w

    if w_sum > 1e-6:
        dom_h = (math.degrees(math.atan2(sin_sum, cos_sum)) + 360.0) % 360.0
        dom_s = s_sum / w_sum
        dom_v = v_sum / w_sum
        return dom_h, dom_s, dom_v

    avg_v = all_v / max(len(pixels), 1)
    return 0.0, 0.25, avg_v


def build_colorways_from_targets(
    target_hexes: list[str],
    orig_hsv: tuple[float, float, float],
    profile_sat_bias: int = 0,
) -> list[dict]:
    """사용자가 지정한 HEX 주 색상 목록에 맞춰 원본 대표 색상을 회전·보정하는 steps 생성."""
    orig_h, orig_s, orig_v = orig_hsv
    cws = []
    for hex_code in target_hexes:
        code = hex_code.strip()
        if not code:
            continue
        if not code.startswith("#"):
            code = f"#{code}"
        th, ts, tv, (tr, tg, tb) = _hex_to_hsv(code)

        # 최단 원형 Hue 회전각 (-180 ~ +180)
        dh = ((th - orig_h + 180.0) % 360.0) - 180.0
        hue_param = _clamp(dh, -180, 180)

        # 채도/명도 차이 + 프로파일 무드 바이어스 약간 반영
        sat_param = _clamp((ts - orig_s) * 70.0 + profile_sat_bias * 0.35, -55, 45)
        light_param = _clamp((tv - orig_v) * 26.0, -18, 18)

        # 목표 RGB 방향 색균형 보강 (원본이 다색이어도 목표 주 색상이 선명히 드러나도록)
        mean_rgb = (tr + tg + tb) / 3.0
        cb_r = _clamp((tr - mean_rgb) / 128.0 * 24.0, -24, 24)
        cb_g = _clamp((tg - mean_rgb) / 128.0 * 24.0, -24, 24)
        cb_b = _clamp((tb - mean_rgb) / 128.0 * 24.0, -24, 24)

        steps = [
            {
                "id": "image.adjustments.hueSaturation",
                "params": {
                    "hue": hue_param,
                    "saturation": sat_param,
                    "lightness": light_param,
                },
            },
            {
                "id": "image.adjustments.colorBalance",
                "params": {
                    "shadows": [_clamp(cb_r * 0.85, -24, 24), _clamp(cb_g * 0.85, -24, 24), _clamp(cb_b * 0.85, -24, 24)],
                    "midtones": [cb_r, cb_g, cb_b],
                    "highlights": [_clamp(cb_r * 0.25, -10, 10), _clamp(cb_g * 0.25, -10, 10), _clamp(cb_b * 0.25, -10, 10)],
                    "preserveLuminosity": True,
                },
            },
        ]
        cws.append(
            {
                "name": f"Target {code.upper()}",
                "mood": f"사용자 지정 주 색상 {code.upper()} (Hue {hue_param:+d}°, Sat {sat_param:+d})",
                "steps": steps,
            }
        )
    return cws


def apply_preserve_light_ground(colorways: list[dict]) -> list[dict]:
    """흰색/아이보리 등 밝은 바탕이 어두워지거나 물들지 않도록 명도 감소 및 하이라이트 틴트 억제."""
    adjusted = []
    for cw in colorways:
        item = copy.deepcopy(cw)
        for step in item.get("steps", []):
            sid = step.get("id", "")
            params = step.get("params", {})
            if sid == "image.adjustments.hueSaturation" and "hue" in params:
                if params.get("lightness", 0) < 0:
                    params["lightness"] = 0
            elif sid == "image.adjustments.colorBalance":
                params["highlights"] = [0, 0, 0]
                params["preserveLuminosity"] = True
        adjusted.append(item)
    return adjusted


def resolve_colorways(data: dict, args: argparse.Namespace, input_path: Path | None = None) -> list[dict]:
    ref_mood = None
    if args.reference and args.reference.exists():
        ref_mood = analyze_reference_mood(args.reference)
        print(f"REF_MOOD: {args.reference.name} -> {ref_mood['summary']}")

    if args.custom_json:
        with open(args.custom_json, "r", encoding="utf-8") as f:
            custom = json.load(f)
        cws = custom if isinstance(custom, list) else custom.get("colorways", [])
    elif args.target_colors:
        hex_list = [c.strip() for c in args.target_colors.split(",") if c.strip()]
        orig_hsv = analyze_original_dominant_hsv(input_path) if input_path else (0.0, 0.4, 0.55)
        sat_bias = 0
        prof_id = args.profile
        if not prof_id and args.market:
            prof_id = data.get("markets", {}).get(args.market, {}).get("default_profile")
        if prof_id == "vivid-floral":
            sat_bias = 14
        elif prof_id in ("modern-muted", "natural-earth"):
            sat_bias = -14
        print(
            f"ORIG_DOMINANT_HSV: H={orig_hsv[0]:.1f}°, S={orig_hsv[1]:.2f}, V={orig_hsv[2]:.2f} | Targets={len(hex_list)}"
        )
        cws = build_colorways_from_targets(hex_list, orig_hsv, profile_sat_bias=sat_bias)
    else:
        profile_id = args.profile
        if args.buyer:
            buyer_cfg = data.get("buyers", {}).get(args.buyer)
            if not buyer_cfg:
                raise SystemExit(f"등록되지 않은 업체(buyer)입니다: {args.buyer}")
            profile_id = profile_id or buyer_cfg.get("base_profile")
        elif args.market:
            market_cfg = data.get("markets", {}).get(args.market)
            if not market_cfg:
                raise SystemExit(f"등록되지 않은 시장(market)입니다: {args.market}")
            profile_id = profile_id or market_cfg.get("default_profile")
        if not profile_id:
            # 레퍼런스 단독 사용 시 레퍼런스 채도에 따라 고채도/모던 베이스 자동 판별
            if ref_mood and ref_mood.get("avg_s", 0.0) >= 0.46:
                profile_id = "vivid-floral"
            else:
                profile_id = "modern-muted"
        prof = data.get("profiles", {}).get(profile_id)
        if not prof:
            raise SystemExit(f"알 수 없는 프로파일입니다: {profile_id}")
        cws = prof.get("colorways", [])

    if args.count and not args.target_colors:
        cws = expand_colorways(cws, args.count)

    if ref_mood:
        cws = apply_reference_mood(cws, ref_mood)

    if getattr(args, "preserve_light_ground", False):
        cws = apply_preserve_light_ground(cws)

    cws = expand_lut_mappings_in_colorways(cws)
    return cws


def _count_layers_recursive(layers: list[dict]) -> tuple[int, int]:
    """(전체 레이어 수, 그룹 수) 반환."""
    total = 0
    groups = 0
    for lyr in layers:
        total += 1
        if lyr.get("kind") == "Group":
            groups += 1
        children = lyr.get("children") or []
        if children:
            c_tot, c_grp = _count_layers_recursive(children)
            total += c_tot
            groups += c_grp
    return total, groups


def inspect_document_layers(cli_path: str, input_path: Path) -> dict:
    """PhotoCraft MCP로 파일의 레이어 구조를 검사."""
    client = PhotoCraftMCPClient(cli_path, input_path.parent, input_path.parent)
    try:
        client.call_tool("doc_open", {"path": input_path.name, "approve_high_memory": True})
        insp = client.call_tool("doc_inspect", {})
        client.call_tool("doc_close", {"force": True})
    finally:
        client.close()

    doc_info = json.loads(insp["result"]["content"][0]["text"])
    layers = doc_info.get("layers", [])
    total, groups = _count_layers_recursive(layers)
    is_layered = (
        len(layers) != 1
        or (len(layers) == 1 and layers[0].get("kind") != "Pixel")
        or (len(layers) == 1 and bool(layers[0].get("children")))
    )
    if is_layered:
        summary = f"레이어 {total}개" + (f" (그룹 {groups}개 포함)" if groups else "")
    else:
        summary = "단일 레이어"
    return {
        "is_layered": is_layered,
        "total_layers": total,
        "group_count": groups,
        "summary": summary,
    }


def _to_adjustment_layer_steps(steps: list[dict]) -> list[dict]:
    """image.adjustments.* 단계를 비파괴 layer.newAdjustmentLayer.* 단계로 변환."""
    unsupported = [st.get("id", "") for st in steps if st.get("id", "") in ADJUSTMENT_LAYER_UNSUPPORTED]
    if unsupported:
        raise RuntimeError(
            f"레이어 유지(keep) 모드에서는 조정 레이어로 변환할 수 없는 명령이 포함되어 있습니다: {unsupported}. "
            "대신 색상대별 image.adjustments.hueSaturation, colorBalance, selectiveColor를 사용해 주세요."
        )
    converted = []
    for st in steps:
        sid = st.get("id", "")
        params = copy.deepcopy(st.get("params", {}))
        if sid.startswith("image.adjustments."):
            adj_name = sid.split("image.adjustments.", 1)[1]
            converted.append({"id": f"layer.newAdjustmentLayer.{adj_name}", "params": params})
        else:
            converted.append({"id": sid, "params": params})
    return converted


def _uses_replace_color(steps: list[dict]) -> bool:
    return any(st.get("id") == "image.adjustments.replaceColor" for st in steps)


def _check_batch_result(resp: dict, context: str = "") -> None:
    """command_batch 응답 내부의 개별 step 실패(failed > 0 / ok: false)를 검출."""
    try:
        txt = resp.get("result", {}).get("content", [{}])[0].get("text", "")
        data = json.loads(txt) if txt else {}
    except Exception:
        return
    if isinstance(data, dict) and data.get("failed", 0) > 0:
        errs = [
            r.get("error") or r.get("code")
            for r in data.get("results", [])
            if isinstance(r, dict) and not r.get("ok", True)
        ]
        prefix = f"[{context}] " if context else ""
        raise RuntimeError(f"{prefix}command_batch 일부 단계 실패: {errs}")


def _pil_tiff_compression(compression: str) -> str:
    return {
        "none": "raw",
        "lzw": "tiff_lzw",
        "zip": "tiff_adobe_deflate",
    }.get(compression, "raw")


def _run_tiled_colorway(
    flat_src_path: Path,
    out_path: Path,
    steps: list[dict],
    tile_client: PhotoCraftMCPClient,
    tmp_dir: Path,
    compression: str,
    width: int,
    height: int,
    dpi: tuple[float, float],
    cw_label: str,
) -> None:
    """replaceColor 메모리 한계(8192MB) 회피를 위한 무손실 상하 N분할 타일 처리 후 재결합."""
    num_tiles = max(2, math.ceil((width * height) / MAX_REPLACE_COLOR_PIXELS))
    tile_steps = [st for st in steps if st.get("id") != "layer.flattenImage"]
    print(
        f"AUTO_TILE: {cw_label} | {width}x{height} ({width * height:,}px) -> "
        f"상하 {num_tiles}분할 무손실 타일 처리"
    )

    merged = Image.new("RGB", (width, height))
    strip_h = math.ceil(height / num_tiles)

    with Image.open(flat_src_path) as src_im:
        for t_idx in range(num_tiles):
            y0 = t_idx * strip_h
            y1 = min(height, (t_idx + 1) * strip_h)
            if y0 >= y1:
                break

            tile_in_name = f"tile_{t_idx}_in.tif"
            tile_out_name = f"tile_{t_idx}_out.tif"
            tile_in_path = tmp_dir / tile_in_name
            tile_out_path = tmp_dir / tile_out_name

            crop_im = src_im.crop((0, y0, width, y1))
            if crop_im.mode != "RGB":
                crop_im = crop_im.convert("RGB")
            crop_im.save(tile_in_path, format="TIFF", compression="raw", dpi=dpi)
            crop_im.close()

            tile_client.call_tool("doc_open", {"path": tile_in_name, "approve_high_memory": True})
            batch_res = tile_client.call_tool("command_batch", {"steps": tile_steps})
            _check_batch_result(batch_res, context=f"{cw_label} tile {t_idx + 1}/{num_tiles}")
            tile_client.call_tool("doc_save", {"path": tile_out_name, "tiffCompression": "none"})
            tile_client.call_tool("doc_close", {"force": True})

            with Image.open(tile_out_path) as done_tile:
                tile_rgb = done_tile.convert("RGB") if done_tile.mode != "RGB" else done_tile
                merged.paste(tile_rgb, (0, y0))

            for p in (tile_in_path, tile_out_path):
                try:
                    p.unlink()
                except OSError:
                    pass

    merged.save(out_path, format="TIFF", compression=_pil_tiff_compression(compression), dpi=dpi)
    merged.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="PhotoCraft MCP 컬러웨이 생성기")
    parser.add_argument("--list-profiles", action="store_true", help="사용 가능한 무드·국가·업체 프로파일 목록 출력")
    parser.add_argument("--input", type=Path, help="입력 파일 경로 (.tif/.psd/.pcraft 등)")
    parser.add_argument("--inspect-layers", action="store_true", help="입력 파일의 레이어 구조 JSON 출력 후 종료")
    parser.add_argument("--preview-only", type=Path, help="원본 썸네일 PNG만 저장하고 종료")
    parser.add_argument("--preview-stdout", action="store_true", help="디스크 저장 없이 썸네일 PNG 바이트를 stdout으로 직접 출력")
    parser.add_argument("--output-dir", type=Path, help="출력 폴더 경로 (기본: 입력 폴더 상위/Output)")
    parser.add_argument("--prefix", type=str, help="출력 파일명 접두사 (기본: 괄호 제거한 원본명)")
    parser.add_argument("--suffix", type=str, default="", help="출력 파일명 접미사 (확장자 앞)")
    parser.add_argument("--start-index", type=int, default=1, help="cw 시작 번호 (기본: 1)")
    parser.add_argument("--profile", type=str, help="무드 프로파일 ID (vivid-floral, modern-muted, border-dual-tone, natural-earth)")
    parser.add_argument("--market", type=str, help="수출 시장/국가 (유럽, 일본, 중동, 동남아, 북미, 국내)")
    parser.add_argument("--buyer", type=str, help="등록된 업체(바이어) ID")
    parser.add_argument("--custom-json", type=Path, help="직접 정의한 컬러웨이 steps JSON 파일")
    parser.add_argument("--reference", type=Path, help="레퍼런스 무드 이미지 경로 (톤·채도·색온도 자동 반영)")
    parser.add_argument("--target-colors", type=str, help="쉼표 구분 목표 주 색상 HEX 목록 (예: #2f9ec3,#c84b5b)")
    parser.add_argument("--layer-mode", type=str, default="flatten", choices=["flatten", "keep"], help="멀티레이어 파일 처리 방식 (flatten: 병합, keep: 조정 레이어 유지)")
    parser.add_argument("--preserve-light-ground", action="store_true", help="흰색/아이보리 등 밝은 바탕의 명도 감소 및 하이라이트 색 번짐 억제")
    parser.add_argument("--make-sheet-only", action="store_true", help="기존 생성된 컬러웨이들과 원본을 모아 비교 시트 PNG만 생성")
    parser.add_argument("--count", type=int, help="생성할 컬러웨이 개수 제한")
    parser.add_argument("--compression", type=str, default="none", choices=["none", "lzw", "zip"], help="TIFF 압축 방식 (기본: none)")
    parser.add_argument("--preview-dir", type=Path, help="검수용 썸네일 PNG 저장 폴더")
    parser.add_argument("--contact-sheet", type=Path, help="원본+컬러웨이 비교 시트 PNG 저장 경로")
    parser.add_argument("--cli", type=str, default=DEFAULT_PHOTOCRAFT_CLI, help="photocraft-cli.exe 경로")
    args = parser.parse_args()

    data = load_presets()
    if args.list_profiles:
        list_profiles(data)
        return

    if args.make_sheet_only:
        out_dir = (args.output_dir or Path("Output")).resolve()
        prefix = args.prefix or (infer_prefix(args.input.resolve()) if args.input else "")
        if not prefix:
            raise SystemExit("비교 시트 생성을 위해 --prefix가 필요합니다.")
        sheet_out = (args.contact_sheet or (out_dir / f"{prefix}_contact_sheet.png")).resolve()
        items: list[tuple[str, Path]] = []
        if args.input and args.input.exists():
            items.append(("ORIGINAL", args.input.resolve()))
        matched = sorted(
            [
                p
                for p in out_dir.iterdir()
                if p.is_file()
                and p.suffix.lower() in (".tif", ".tiff", ".png", ".jpg", ".jpeg")
                and p.name.lower().startswith(prefix.lower())
                and "_contact_sheet" not in p.name.lower()
            ],
            key=lambda p: p.name.lower(),
        )
        for p in matched:
            items.append((p.stem, p))
        if not items:
            raise SystemExit(f"비교 시트에 포함할 파일이 없습니다: {prefix}")
        build_contact_sheet(items, sheet_out, cols=2 if len(items) <= 4 else 3)
        print(f"CONTACT_SHEET: {sheet_out}")
        return

    if not args.input or not args.input.exists():
        raise SystemExit(f"입력 파일을 찾을 수 없습니다: {args.input}")

    input_path = args.input.resolve()
    if args.inspect_layers:
        info = inspect_document_layers(args.cli, input_path)
        print(json.dumps(info, ensure_ascii=True))
        return

    if args.preview_stdout:
        data_bytes = make_thumbnail_bytes(input_path, max_side=1400)
        sys.stdout.buffer.write(data_bytes)
        sys.stdout.buffer.flush()
        return

    if args.preview_only:
        sz = make_thumbnail(input_path, args.preview_only.resolve(), max_side=1400)
        print(f"PREVIEW_SAVED: {args.preview_only.resolve()} {sz}")
        return

    output_dir = (args.output_dir or (input_path.parent.parent / "Output")).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    prefix = args.prefix or infer_prefix(input_path)
    colorways = resolve_colorways(data, args, input_path=input_path)

    read_root = input_path.parent
    write_root = output_dir

    client = PhotoCraftMCPClient(args.cli, read_root, write_root)
    tile_tmp_ctx: tempfile.TemporaryDirectory | None = None
    tile_client: PhotoCraftMCPClient | None = None
    flat_src_cache: Path | None = None
    sheet_items: list[tuple[str, Path]] = []

    try:
        if args.contact_sheet and args.preview_dir:
            orig_prev = args.preview_dir.resolve() / f"{prefix}_original.png"
            make_thumbnail(input_path, orig_prev, max_side=1000)
            sheet_items.append(("ORIGINAL", orig_prev))

        for offset, cw in enumerate(colorways):
            idx = args.start_index + offset
            out_name = f"{prefix} cw-{idx}{args.suffix}.tif"
            saved_path = output_dir / out_name
            client.call_tool("doc_open", {"path": input_path.name, "approve_high_memory": True})

            # 멀티레이어 또는 그룹 레이어가 활성화된 TIFF는 보정 명령이 무시되므로 자동 Flatten 처리
            insp = client.call_tool("doc_inspect", {})
            doc_w = doc_h = 0
            doc_dpi = (300.0, 300.0)
            try:
                doc_info = json.loads(insp["result"]["content"][0]["text"])
                doc_w = int(doc_info.get("width", 0))
                doc_h = int(doc_info.get("height", 0))
                res_val = float(doc_info.get("resolution", 300.0) or 300.0)
                doc_dpi = (res_val, res_val)
                layers = doc_info.get("layers", [])
                needs_flatten = (
                    len(layers) != 1
                    or layers[0].get("kind") != "Pixel"
                    or bool(layers[0].get("children"))
                )
            except Exception:
                needs_flatten = False

            preserve_layers = needs_flatten and args.layer_mode == "keep"
            needs_auto_tile = (
                (not preserve_layers)
                and _uses_replace_color(cw["steps"])
                and (doc_w * doc_h > MAX_REPLACE_COLOR_PIXELS)
            )

            if needs_auto_tile:
                # 대용량 + flatten + replaceColor: 상하 N분할 무손실 타일 파이프라인 자동 전환
                if tile_tmp_ctx is None:
                    tile_tmp_ctx = tempfile.TemporaryDirectory(prefix="photocraft_tiles_")
                    tmp_dir = Path(tile_tmp_ctx.name)
                    tile_client = PhotoCraftMCPClient(args.cli, tmp_dir, tmp_dir)
                else:
                    tmp_dir = Path(tile_tmp_ctx.name)

                if flat_src_cache is None:
                    if (not needs_flatten) and input_path.suffix.lower() in (".tif", ".tiff"):
                        flat_src_cache = input_path
                    else:
                        # 멀티레이어/비-TIFF는 PhotoCraft에서 1회 평탄화해 임시 TIFF로 추출
                        flat_tmp_name = f"__flat_src_{prefix}.tif"
                        flat_tmp_path = output_dir / flat_tmp_name
                        client.call_tool("command_batch", {"steps": [{"id": "layer.flattenImage", "params": {}}]})
                        client.call_tool("doc_save", {"path": flat_tmp_name, "tiffCompression": "none"})
                        flat_src_cache = tmp_dir / "__flat_src.tif"
                        flat_tmp_path.replace(flat_src_cache)

                client.call_tool("doc_close", {"force": True})
                assert tile_client is not None
                _run_tiled_colorway(
                    flat_src_path=flat_src_cache,
                    out_path=saved_path,
                    steps=list(cw["steps"]),
                    tile_client=tile_client,
                    tmp_dir=tmp_dir,
                    compression=args.compression,
                    width=doc_w,
                    height=doc_h,
                    dpi=doc_dpi,
                    cw_label=f"cw-{idx} ({cw.get('name', '')})",
                )
            else:
                if preserve_layers:
                    steps_to_run = _to_adjustment_layer_steps(cw["steps"])
                    save_args = {"path": out_name, "tiffCompression": args.compression, "tiffLayers": True}
                else:
                    steps_to_run = list(cw["steps"])
                    if needs_flatten:
                        steps_to_run.insert(0, {"id": "layer.flattenImage", "params": {}})
                    save_args = {"path": out_name, "tiffCompression": args.compression}

                batch_res = client.call_tool("command_batch", {"steps": steps_to_run})
                _check_batch_result(batch_res, context=f"cw-{idx}")
                client.call_tool("doc_save", save_args)
                client.call_tool("doc_close", {"force": True})

            print(f"DONE: {saved_path} | {cw.get('name', '')} ({saved_path.stat().st_size} bytes)")

            if args.preview_dir:
                prev_path = args.preview_dir.resolve() / f"{prefix} cw-{idx}.png"
                make_thumbnail(saved_path, prev_path, max_side=1000)
                sheet_items.append((f"cw-{idx}: {cw.get('name', '')}", prev_path))
    finally:
        client.close()
        if tile_client is not None:
            tile_client.close()
        if tile_tmp_ctx is not None:
            tile_tmp_ctx.cleanup()

    if args.contact_sheet and sheet_items:
        build_contact_sheet(sheet_items, args.contact_sheet.resolve())
        print(f"CONTACT_SHEET: {args.contact_sheet.resolve()}")


if __name__ == "__main__":
    main()
