// Photoshop-style Color Picker (Square SV + Vertical Hue Bar, AND Hue Wheel + Inscribed SV Triangle)
(function () {
  function hsvToRgb(h, s, v) {
    h = ((h % 360) + 360) % 360;
    s = Math.max(0, Math.min(1, s));
    v = Math.max(0, Math.min(1, v));
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [
      Math.round((r + m) * 255),
      Math.round((g + m) * 255),
      Math.round((b + m) * 255),
    ];
  }

  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = 60 * (((g - b) / d) % 6);
      else if (max === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
    }
    if (h < 0) h += 360;
    const s = max === 0 ? 0 : d / max;
    const v = max;
    return [h, s, v];
  }

  function rgbToHex(r, g, b) {
    return (
      "#" +
      [r, g, b]
        .map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase()
    );
  }

  function hexToRgb(hex) {
    let clean = hex.trim().replace(/^#/, "");
    if (clean.length === 3) {
      clean = clean.split("").map((c) => c + c).join("");
    }
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }

  // Inscribed triangle vertices for wheel mode (pointing right = pure hue, top-left = white, bottom-left = black)
  function getWheelGeometry(size) {
    const cx = size / 2;
    const cy = size / 2;
    const outerR = size / 2 - 4;
    const innerR = outerR - 22;
    const triR = innerR - 4;
    // Fixed orientation like Photoshop's triangle (pure hue at right 0 deg, white at -120 deg, black at +120 deg)
    const pHue = { x: cx + triR, y: cy };
    const pWhite = { x: cx + triR * Math.cos((-120 * Math.PI) / 180), y: cy + triR * Math.sin((-120 * Math.PI) / 180) };
    const pBlack = { x: cx + triR * Math.cos((120 * Math.PI) / 180), y: cy + triR * Math.sin((120 * Math.PI) / 180) };
    return { cx, cy, outerR, innerR, triR, pHue, pWhite, pBlack };
  }

  function barycentric(px, py, a, b, c) {
    const detT = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    const l1 = ((b.y - c.y) * (px - c.x) + (c.x - b.x) * (py - c.y)) / detT;
    const l2 = ((c.y - a.y) * (px - c.x) + (a.x - c.x) * (py - c.y)) / detT;
    const l3 = 1 - l1 - l2;
    return [l1, l2, l3];
  }

  class StudioColorPicker {
    constructor(opts) {
      this.onAdd = opts.onAdd;
      this.onUpdate = opts.onUpdate;
      this.getPalette = opts.getPalette;
      this.onRemovePaletteItem = opts.onRemovePaletteItem;

      this.mode = "square"; // "square" | "wheel"
      this.h = 195;
      this.s = 0.76;
      this.v = 0.76;
      this.editIndex = null;

      this.modal = document.getElementById("colorPickerModal");
      this.backdrop = document.getElementById("cpBackdrop");
      this.btnClose = document.getElementById("btnCloseCp");
      this.btnDone = document.getElementById("btnCpDone");
      this.btnApply = document.getElementById("btnCpApply");
      this.btnEyedropper = document.getElementById("btnCpEyedropper");
      this.modeTabs = document.getElementById("cpModeTabs");
      this.squarePane = document.getElementById("cpSquarePane");
      this.wheelPane = document.getElementById("cpWheelPane");

      this.svCanvas = document.getElementById("cpSvCanvas");
      this.hueCanvas = document.getElementById("cpHueCanvas");
      this.wheelCanvas = document.getElementById("cpWheelCanvas");

      this.previewSwatch = document.getElementById("cpPreviewSwatch");
      this.hexInput = document.getElementById("cpHexInput");
      this.hRange = document.getElementById("cpHRange");
      this.sRange = document.getElementById("cpSRange");
      this.bRange = document.getElementById("cpBRange");
      this.hNum = document.getElementById("cpHNum");
      this.sNum = document.getElementById("cpSNum");
      this.bNum = document.getElementById("cpBNum");
      this.miniPalette = document.getElementById("cpMiniPalette");
      this.modalTitle = document.getElementById("cpModalTitle");

      this._wheelRingCanvas = null;
      this._bindEvents();
      this._drawHueBar();
      this._buildWheelRingCache();
      this.render();
    }

    open(initialHex = null, editIndex = null) {
      this.editIndex = editIndex;
      if (initialHex) {
        const rgb = hexToRgb(initialHex);
        if (rgb) {
          const [h, s, v] = rgbToHsv(...rgb);
          this.h = h;
          this.s = s;
          this.v = v;
        }
      }
      this.modalTitle.textContent =
        editIndex !== null ? `주 색상 수정 (cw-${editIndex + 1})` : "주 색상 선택";
      this.btnApply.textContent = editIndex !== null ? "색상 변경 저장" : "+ 팔레트에 추가";
      this.modal.classList.remove("hidden");
      this.render();
      this.renderMiniPalette();
    }

    close() {
      this.modal.classList.add("hidden");
      this.editIndex = null;
    }

    currentHex() {
      const [r, g, b] = hsvToRgb(this.h, this.s, this.v);
      return rgbToHex(r, g, b);
    }

    setMode(mode) {
      this.mode = mode;
      this.modeTabs.querySelectorAll(".seg-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.cpMode === mode);
      });
      this.squarePane.classList.toggle("hidden", mode !== "square");
      this.wheelPane.classList.toggle("hidden", mode !== "wheel");
      this.render();
    }

    _drawHueBar() {
      const ctx = this.hueCanvas.getContext("2d");
      const { width, height } = this.hueCanvas;
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0.0, "#ff0000");
      grad.addColorStop(1 / 6, "#ff00ff");
      grad.addColorStop(2 / 6, "#0000ff");
      grad.addColorStop(3 / 6, "#00ffff");
      grad.addColorStop(4 / 6, "#00ff00");
      grad.addColorStop(5 / 6, "#ffff00");
      grad.addColorStop(1.0, "#ff0000");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    _drawSquare() {
      const ctx = this.svCanvas.getContext("2d");
      const { width, height } = this.svCanvas;
      const [hr, hg, hb] = hsvToRgb(this.h, 1, 1);

      ctx.fillStyle = `rgb(${hr},${hg},${hb})`;
      ctx.fillRect(0, 0, width, height);

      const whiteGrad = ctx.createLinearGradient(0, 0, width, 0);
      whiteGrad.addColorStop(0, "rgba(255,255,255,1)");
      whiteGrad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = whiteGrad;
      ctx.fillRect(0, 0, width, height);

      const blackGrad = ctx.createLinearGradient(0, 0, 0, height);
      blackGrad.addColorStop(0, "rgba(0,0,0,0)");
      blackGrad.addColorStop(1, "rgba(0,0,0,1)");
      ctx.fillStyle = blackGrad;
      ctx.fillRect(0, 0, width, height);

      // Cursor
      const cx = this.s * width;
      const cy = (1 - this.v) * height;
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.strokeStyle = this.v > 0.5 && this.s < 0.5 ? "#111" : "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Hue bar cursor
      this._drawHueBar();
      const hCtx = this.hueCanvas.getContext("2d");
      const hy = (1 - this.h / 360) * this.hueCanvas.height;
      hCtx.strokeStyle = "#fff";
      hCtx.lineWidth = 2;
      hCtx.strokeRect(1, hy - 3, this.hueCanvas.width - 2, 6);
    }

    _buildWheelRingCache() {
      const size = this.wheelCanvas.width;
      const off = document.createElement("canvas");
      off.width = size;
      off.height = size;
      const ctx = off.getContext("2d");
      const img = ctx.createImageData(size, size);
      const { cx, cy, outerR, innerR } = getWheelGeometry(size);

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const dx = x - cx;
          const dy = y - cy;
          const dist = Math.hypot(dx, dy);
          if (dist >= innerR && dist <= outerR) {
            let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
            if (deg < 0) deg += 360;
            const [r, g, b] = hsvToRgb(deg, 1, 1);
            const idx = (y * size + x) * 4;
            img.data[idx] = r;
            img.data[idx + 1] = g;
            img.data[idx + 2] = b;
            img.data[idx + 3] = 255;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
      this._wheelRingCanvas = off;
    }

    _drawWheel() {
      const size = this.wheelCanvas.width;
      const ctx = this.wheelCanvas.getContext("2d");
      ctx.clearRect(0, 0, size, size);

      if (this._wheelRingCanvas) {
        ctx.drawImage(this._wheelRingCanvas, 0, 0);
      }

      const { cx, cy, outerR, innerR, pHue, pWhite, pBlack } = getWheelGeometry(size);
      const [hr, hg, hb] = hsvToRgb(this.h, 1, 1);

      // Draw inscribed SV triangle pixel-accurately
      const img = ctx.getImageData(0, 0, size, size);
      const minX = Math.max(0, Math.floor(Math.min(pHue.x, pWhite.x, pBlack.x)));
      const maxX = Math.min(size - 1, Math.ceil(Math.max(pHue.x, pWhite.x, pBlack.x)));
      const minY = Math.max(0, Math.floor(Math.min(pHue.y, pWhite.y, pBlack.y)));
      const maxY = Math.min(size - 1, Math.ceil(Math.max(pHue.y, pWhite.y, pBlack.y)));

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const [wH, wW, wB] = barycentric(x, y, pHue, pWhite, pBlack);
          if (wH >= -0.005 && wW >= -0.005 && wB >= -0.005) {
            const cH = Math.max(0, wH);
            const cW = Math.max(0, wW);
            const r = Math.min(255, Math.round(cH * hr + cW * 255));
            const g = Math.min(255, Math.round(cH * hg + cW * 255));
            const b = Math.min(255, Math.round(cH * hb + cW * 255));
            const idx = (y * size + x) * 4;
            img.data[idx] = r;
            img.data[idx + 1] = g;
            img.data[idx + 2] = b;
            img.data[idx + 3] = 255;
          }
        }
      }
      ctx.putImageData(img, 0, 0);

      // Hue ring indicator
      const ringR = (outerR + innerR) / 2;
      const rad = (this.h * Math.PI) / 180;
      ctx.beginPath();
      ctx.arc(cx + ringR * Math.cos(rad), cy + ringR * Math.sin(rad), 6, 0, Math.PI * 2);
      ctx.strokeStyle = "#111";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Triangle indicator (exact barycentric mapping: wH = s*v, wW = (1-s)*v, wB = 1-v)
      const wH = this.s * this.v;
      const wW = (1 - this.s) * this.v;
      const wB = 1 - this.v;
      const tx = wH * pHue.x + wW * pWhite.x + wB * pBlack.x;
      const ty = wH * pHue.y + wW * pWhite.y + wB * pBlack.y;
      ctx.beginPath();
      ctx.arc(tx, ty, 6, 0, Math.PI * 2);
      ctx.strokeStyle = this.v > 0.55 && this.s < 0.45 ? "#111" : "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    render() {
      const hex = this.currentHex();
      this.previewSwatch.style.background = hex;
      if (document.activeElement !== this.hexInput) {
        this.hexInput.value = hex;
      }

      const hInt = Math.round(this.h) % 360;
      const sInt = Math.round(this.s * 100);
      const bInt = Math.round(this.v * 100);

      this.hRange.value = hInt;
      this.sRange.value = sInt;
      this.bRange.value = bInt;
      this.hNum.value = hInt;
      this.sNum.value = sInt;
      this.bNum.value = bInt;

      // Dynamic slider backgrounds
      const [hr, hg, hb] = hsvToRgb(this.h, 1, 1);
      this.sRange.style.background = `linear-gradient(to right, #888, rgb(${hr},${hg},${hb}))`;
      const [vr, vg, vb] = hsvToRgb(this.h, this.s, 1);
      this.bRange.style.background = `linear-gradient(to right, #000, rgb(${vr},${vg},${vb}))`;

      if (this.mode === "square") {
        this._drawSquare();
      } else {
        this._drawWheel();
      }
    }

    renderMiniPalette() {
      const list = this.getPalette ? this.getPalette() : [];
      this.miniPalette.innerHTML = "";
      if (!list.length) {
        this.miniPalette.innerHTML = `<span class="muted">아직 선택된 주 색상이 없습니다.</span>`;
        return;
      }
      list.forEach((hex, idx) => {
        const chip = document.createElement("span");
        chip.className = "cp-mini-chip";
        chip.innerHTML = `
          <span class="swatch-dot" style="background:${hex}"></span>
          <span>cw-${idx + 1}</span>
          <button type="button" class="chip-x" title="삭제">&times;</button>
        `;
        chip.querySelector(".chip-x").onclick = (e) => {
          e.stopPropagation();
          if (this.onRemovePaletteItem) this.onRemovePaletteItem(idx);
          this.renderMiniPalette();
        };
        this.miniPalette.appendChild(chip);
      });
    }

    _bindEvents() {
      this.btnClose.addEventListener("click", () => this.close());
      this.btnDone.addEventListener("click", () => this.close());
      this.backdrop.addEventListener("click", () => this.close());

      this.modeTabs.querySelectorAll(".seg-btn").forEach((btn) => {
        btn.addEventListener("click", () => this.setMode(btn.dataset.cpMode));
      });

      this.btnApply.addEventListener("click", () => {
        const hex = this.currentHex();
        if (this.editIndex !== null) {
          if (this.onUpdate) this.onUpdate(this.editIndex, hex);
          this.close();
        } else {
          if (this.onAdd) this.onAdd(hex);
          this.renderMiniPalette();
        }
      });

      // EyeDropper API (Chromium / WebView2 built-in)
      if (!window.EyeDropper) {
        this.btnEyedropper.classList.add("hidden");
      } else {
        this.btnEyedropper.addEventListener("click", async () => {
          try {
            const ed = new window.EyeDropper();
            const res = await ed.open();
            const rgb = hexToRgb(res.sRGBHex);
            if (rgb) {
              [this.h, this.s, this.v] = rgbToHsv(...rgb);
              this.render();
            }
          } catch (_) {
            // Cancelled by user
          }
        });
      }

      // Square SV drag
      const handleSv = (e) => {
        const rect = this.svCanvas.getBoundingClientRect();
        const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
        this.s = x / rect.width;
        this.v = 1 - y / rect.height;
        this.render();
      };
      this._makeDraggable(this.svCanvas, handleSv);

      // Vertical Hue Bar drag
      const handleHue = (e) => {
        const rect = this.hueCanvas.getBoundingClientRect();
        const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
        this.h = (1 - y / rect.height) * 360;
        if (this.h >= 360) this.h = 359.9;
        this.render();
      };
      this._makeDraggable(this.hueCanvas, handleHue);

      // Wheel drag (ring vs triangle)
      let wheelDragPart = null;
      const updateWheelAt = (e, isDown) => {
        const rect = this.wheelCanvas.getBoundingClientRect();
        const scale = this.wheelCanvas.width / rect.width;
        const x = (e.clientX - rect.left) * scale;
        const y = (e.clientY - rect.top) * scale;
        const { cx, cy, outerR, innerR, pHue, pWhite, pBlack } = getWheelGeometry(
          this.wheelCanvas.width
        );
        const dist = Math.hypot(x - cx, y - cy);

        if (isDown) {
          wheelDragPart = dist >= innerR - 2 && dist <= outerR + 6 ? "ring" : "tri";
        }
        if (wheelDragPart === "ring") {
          let deg = (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
          if (deg < 0) deg += 360;
          this.h = deg;
          this.render();
        } else if (wheelDragPart === "tri") {
          let [wH, wW, wB] = barycentric(x, y, pHue, pWhite, pBlack);
          // Clamp inside triangle
          wH = Math.max(0, wH);
          wW = Math.max(0, wW);
          wB = Math.max(0, wB);
          const sum = wH + wW + wB || 1;
          wH /= sum; wW /= sum; wB /= sum;
          const v = Math.max(0, Math.min(1, wH + wW));
          const s = v > 1e-4 ? Math.max(0, Math.min(1, wH / v)) : 0;
          this.s = s;
          this.v = v;
          this.render();
        }
      };
      this.wheelCanvas.addEventListener("pointerdown", (e) => {
        this.wheelCanvas.setPointerCapture(e.pointerId);
        updateWheelAt(e, true);
      });
      this.wheelCanvas.addEventListener("pointermove", (e) => {
        if (e.buttons === 1 && wheelDragPart) updateWheelAt(e, false);
      });
      this.wheelCanvas.addEventListener("pointerup", () => {
        wheelDragPart = null;
      });

      // Sliders & numeric inputs
      const syncFromInputs = () => {
        this.h = Math.max(0, Math.min(359, Number(this.hNum.value) || 0));
        this.s = Math.max(0, Math.min(100, Number(this.sNum.value) || 0)) / 100;
        this.v = Math.max(0, Math.min(100, Number(this.bNum.value) || 0)) / 100;
        this.render();
      };
      this.hRange.addEventListener("input", () => { this.h = Number(this.hRange.value); this.render(); });
      this.sRange.addEventListener("input", () => { this.s = Number(this.sRange.value) / 100; this.render(); });
      this.bRange.addEventListener("input", () => { this.v = Number(this.bRange.value) / 100; this.render(); });
      this.hNum.addEventListener("input", syncFromInputs);
      this.sNum.addEventListener("input", syncFromInputs);
      this.bNum.addEventListener("input", syncFromInputs);

      this.hexInput.addEventListener("change", () => {
        const rgb = hexToRgb(this.hexInput.value);
        if (rgb) {
          [this.h, this.s, this.v] = rgbToHsv(...rgb);
          this.render();
        } else {
          this.hexInput.value = this.currentHex();
        }
      });
    }

    _makeDraggable(el, fn) {
      el.addEventListener("pointerdown", (e) => {
        el.setPointerCapture(e.pointerId);
        fn(e);
      });
      el.addEventListener("pointermove", (e) => {
        if (e.buttons === 1) fn(e);
      });
    }
  }

  window.StudioColorPicker = StudioColorPicker;
})();
