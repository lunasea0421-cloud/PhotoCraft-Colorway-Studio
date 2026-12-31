const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

const state = {
  appVersion: "0.1.4",
  workspaceRoot: "",
  presets: null,
  photocraftCliPath: "",
  photocraftStatus: null,
  agyStatus: null,
  pendingUpdate: null,
  inputFiles: [],
  customInputFile: null,
  selectedInputEntry: null,
  selectedOriginalUrl: null,
  origLiveImageData: null,
  origDominantRgb: null,
  customOutputDir: null,
  outputFiles: [],
  recentCreatedPaths: new Set(),
  mode: "ai",
  referencePath: null,
  targetColors: [],
  colorIntensity: 100,
  livePreviewIdx: 0,
  isLayeredInput: false,
  layerMode: "keep",
  savedPresets: [],
  lightboxItems: [],
  lightboxIndex: -1,
  lightboxComparingOrig: false,
  lightboxCurrentSrc: "",
  running: false,
  lastConversationId: null,
  refineTargetFile: null,
  previewCache: new Map(),
  previewInFlight: new Map(),
  galleryRenderGen: 0,
};

const els = {
  workspacePath: document.getElementById("workspacePath"),
  btnCheckUpdate: document.getElementById("btnCheckUpdate"),
  appVersionText: document.getElementById("appVersionText"),
  pcStatusPill: document.getElementById("pcStatusPill"),
  pcStatusText: document.getElementById("pcStatusText"),
  agyStatusPill: document.getElementById("agyStatusPill"),
  agyStatusText: document.getElementById("agyStatusText"),
  btnOpenOutput: document.getElementById("btnOpenOutput"),
  updateBanner: document.getElementById("updateBanner"),
  updateBannerMsg: document.getElementById("updateBannerMsg"),
  btnOpenUpdateModal: document.getElementById("btnOpenUpdateModal"),
  btnDismissUpdateBanner: document.getElementById("btnDismissUpdateBanner"),
  envModal: document.getElementById("envModal"),
  envBackdrop: document.getElementById("envBackdrop"),
  btnCloseEnv: document.getElementById("btnCloseEnv"),
  btnDoneEnv: document.getElementById("btnDoneEnv"),
  btnRecheckEnv: document.getElementById("btnRecheckEnv"),
  envPcBadge: document.getElementById("envPcBadge"),
  envPcDesc: document.getElementById("envPcDesc"),
  envPcPathInput: document.getElementById("envPcPathInput"),
  btnPickPcCli: document.getElementById("btnPickPcCli"),
  envAgyBadge: document.getElementById("envAgyBadge"),
  envAgyDesc: document.getElementById("envAgyDesc"),
  btnAgyLogin: document.getElementById("btnAgyLogin"),
  updateModal: document.getElementById("updateModal"),
  updateBackdrop: document.getElementById("updateBackdrop"),
  btnCloseUpdateModal: document.getElementById("btnCloseUpdateModal"),
  btnLaterUpdate: document.getElementById("btnLaterUpdate"),
  btnInstallUpdate: document.getElementById("btnInstallUpdate"),
  updateModalTitle: document.getElementById("updateModalTitle"),
  updateModalDesc: document.getElementById("updateModalDesc"),
  updateModalNotes: document.getElementById("updateModalNotes"),
  updateProgressTrack: document.getElementById("updateProgressTrack"),
  updateProgressFill: document.getElementById("updateProgressFill"),
  updateProgressLabel: document.getElementById("updateProgressLabel"),
  userPresetSelect: document.getElementById("userPresetSelect"),
  btnSaveUserPreset: document.getElementById("btnSaveUserPreset"),
  btnDeleteUserPreset: document.getElementById("btnDeleteUserPreset"),
  savePresetModal: document.getElementById("savePresetModal"),
  savePresetBackdrop: document.getElementById("savePresetBackdrop"),
  btnCloseSavePreset: document.getElementById("btnCloseSavePreset"),
  btnCancelSavePreset: document.getElementById("btnCancelSavePreset"),
  btnConfirmSavePreset: document.getElementById("btnConfirmSavePreset"),
  presetNameInput: document.getElementById("presetNameInput"),
  inputSelect: document.getElementById("inputSelect"),
  btnBrowseInput: document.getElementById("btnBrowseInput"),
  btnClearInput: document.getElementById("btnClearInput"),
  btnRefreshInputs: document.getElementById("btnRefreshInputs"),
  originalPreviewBox: document.getElementById("originalPreviewBox"),
  originalFileMeta: document.getElementById("originalFileMeta"),
  layerModeBox: document.getElementById("layerModeBox"),
  layerSummaryBadge: document.getElementById("layerSummaryBadge"),
  layerModeToggle: document.getElementById("layerModeToggle"),
  refSection: document.getElementById("refSection"),
  refMutexBadge: document.getElementById("refMutexBadge"),
  refDropzone: document.getElementById("refDropzone"),
  refFileInput: document.getElementById("refFileInput"),
  refPlaceholder: document.getElementById("refPlaceholder"),
  refPreviewImg: document.getElementById("refPreviewImg"),
  btnPasteRef: document.getElementById("btnPasteRef"),
  btnClearRef: document.getElementById("btnClearRef"),
  paletteSection: document.getElementById("paletteSection"),
  paletteMutexBadge: document.getElementById("paletteMutexBadge"),
  btnAddColor: document.getElementById("btnAddColor"),
  btnClearColors: document.getElementById("btnClearColors"),
  targetColorList: document.getElementById("targetColorList"),
  paletteIntensityBox: document.getElementById("paletteIntensityBox"),
  colorIntensitySlider: document.getElementById("colorIntensitySlider"),
  colorIntensityValue: document.getElementById("colorIntensityValue"),
  btnResetIntensity: document.getElementById("btnResetIntensity"),
  paletteLivePreviewWrap: document.getElementById("paletteLivePreviewWrap"),
  livePreviewTabs: document.getElementById("livePreviewTabs"),
  paletteLiveCanvas: document.getElementById("paletteLiveCanvas"),
  countLockBadge: document.getElementById("countLockBadge"),
  modeToggle: document.getElementById("modeToggle"),
  moodSection: document.getElementById("moodSection"),
  moodMutexBadge: document.getElementById("moodMutexBadge"),
  marketSelect: document.getElementById("marketSelect"),
  profileSelect: document.getElementById("profileSelect"),
  profileAutoOption: document.getElementById("profileAutoOption"),
  prefixInput: document.getElementById("prefixInput"),
  countInput: document.getElementById("countInput"),
  outputDirDisplay: document.getElementById("outputDirDisplay"),
  btnBrowseOutputDir: document.getElementById("btnBrowseOutputDir"),
  btnResetOutputDir: document.getElementById("btnResetOutputDir"),
  chkPreserveLightGround: document.getElementById("chkPreserveLightGround"),
  chkCleanExisting: document.getElementById("chkCleanExisting"),
  aiOptionsSection: document.getElementById("aiOptionsSection"),
  modelSelect: document.getElementById("modelSelect"),
  extraPrompt: document.getElementById("extraPrompt"),
  btnStart: document.getElementById("btnStart"),
  btnCancel: document.getElementById("btnCancel"),
  chkFilterPrefix: document.getElementById("chkFilterPrefix"),
  btnContactSheet: document.getElementById("btnContactSheet"),
  btnRefreshOutputs: document.getElementById("btnRefreshOutputs"),
  gallerySummary: document.getElementById("gallerySummary"),
  galleryGrid: document.getElementById("galleryGrid"),
  stageTimeline: document.getElementById("stageTimeline"),
  progressText: document.getElementById("progressText"),
  progressTrack: document.getElementById("progressTrack"),
  progressFill: document.getElementById("progressFill"),
  convBadge: document.getElementById("convBadge"),
  btnClearLog: document.getElementById("btnClearLog"),
  logOutput: document.getElementById("logOutput"),
  lightboxModal: document.getElementById("lightboxModal"),
  lightboxBackdrop: document.getElementById("lightboxBackdrop"),
  lightboxTitle: document.getElementById("lightboxTitle"),
  lightboxCounter: document.getElementById("lightboxCounter"),
  lightboxOrigBadge: document.getElementById("lightboxOrigBadge"),
  btnCompareOriginal: document.getElementById("btnCompareOriginal"),
  lightboxImg: document.getElementById("lightboxImg"),
  btnLightboxPrev: document.getElementById("btnLightboxPrev"),
  btnLightboxNext: document.getElementById("btnLightboxNext"),
  btnCloseLightbox: document.getElementById("btnCloseLightbox"),
  refineModal: document.getElementById("refineModal"),
  refineBackdrop: document.getElementById("refineBackdrop"),
  refineTitle: document.getElementById("refineTitle"),
  refineDesc: document.getElementById("refineDesc"),
  refinePrompt: document.getElementById("refinePrompt"),
  btnCloseRefine: document.getElementById("btnCloseRefine"),
  btnCancelRefine: document.getElementById("btnCancelRefine"),
  btnSubmitRefine: document.getElementById("btnSubmitRefine"),
};

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${(bytes / 1024).toFixed(0)} KB`;
}

function appendLog(text, newline = true) {
  els.logOutput.textContent += text + (newline ? "\n" : "");
  els.logOutput.scrollTop = els.logOutput.scrollHeight;
}

function setStage(stage) {
  const order = ["init", "analyzing", "generating", "done"];
  const idx = order.indexOf(stage);
  els.stageTimeline.querySelectorAll(".step").forEach((el) => {
    const s = el.dataset.stage;
    const sIdx = order.indexOf(s);
    el.classList.remove("active", "done");
    if (idx === -1) return;
    if (sIdx < idx || stage === "done") {
      el.classList.add("done");
    } else if (sIdx === idx) {
      el.classList.add("active");
    }
  });
}

function setRunning(isRunning) {
  state.running = isRunning;
  els.btnStart.disabled = isRunning;
  els.btnCancel.classList.toggle("hidden", !isRunning);
  if (!isRunning) {
    setTimeout(() => {
      if (!state.running) {
        els.progressTrack.classList.add("hidden");
        els.progressText.classList.add("hidden");
      }
    }, 1800);
  }
}

function setProgress(done, total) {
  if (!total || total <= 0) {
    els.progressTrack.classList.add("hidden");
    els.progressText.classList.add("hidden");
    return;
  }
  const pct = Math.max(0, Math.min(100, Math.round((done / total) * 100)));
  els.progressTrack.classList.remove("hidden");
  els.progressText.classList.remove("hidden");
  els.progressFill.style.width = `${pct}%`;
  els.progressText.textContent = `${done} / ${total} (${pct}%)`;
}

function resetConversationSession() {
  state.lastConversationId = null;
  els.convBadge.textContent = "";
  els.convBadge.classList.add("hidden");
}

function updateModeUiLabels() {
  if (els.profileAutoOption) {
    els.profileAutoOption.textContent =
      state.mode === "preset" ? "기본 무드 (modern-muted)" : "자동 선택 (AI 판단)";
  }
}

function updateOutputDirDisplay() {
  if (state.customOutputDir) {
    els.outputDirDisplay.value = state.customOutputDir;
    els.outputDirDisplay.title = state.customOutputDir;
    els.btnResetOutputDir.classList.remove("hidden");
  } else {
    els.outputDirDisplay.value = "Output/ (기본 폴더)";
    els.outputDirDisplay.title = `${state.workspaceRoot}\\Output`;
    els.btnResetOutputDir.classList.add("hidden");
  }
}

function previewKeyForEntry(file) {
  if (!file) return "";
  return `${file.path}::${file.size_bytes || 0}::${file.modified_epoch || 0}`;
}

function invalidatePreviewPath(filePath) {
  if (!filePath) return;
  const target = filePath.toLowerCase();
  for (const k of [...state.previewCache.keys()]) {
    if (k.toLowerCase() === target || k.toLowerCase().startsWith(`${target}::`)) {
      state.previewCache.delete(k);
    }
  }
  for (const k of [...state.previewInFlight.keys()]) {
    if (k.toLowerCase() === target || k.toLowerCase().startsWith(`${target}::`)) {
      state.previewInFlight.delete(k);
    }
  }
}

async function loadPreview(filePath, cacheKey = null) {
  const key = cacheKey || filePath;
  if (state.previewCache.has(key)) {
    return state.previewCache.get(key);
  }
  if (state.previewInFlight.has(key)) {
    return state.previewInFlight.get(key);
  }
  const p = invoke("get_image_preview", { path: filePath })
    .then((dataUrl) => {
      state.previewCache.set(key, dataUrl);
      return dataUrl;
    })
    .finally(() => {
      state.previewInFlight.delete(key);
    });
  state.previewInFlight.set(key, p);
  return p;
}

function clearSelectedInput(refreshGallery = true) {
  state.selectedInputEntry = null;
  state.selectedOriginalUrl = null;
  state.origLiveImageData = null;
  state.origDominantRgb = null;
  renderPaletteLivePreview();
  state.customInputFile = null;
  state.isLayeredInput = false;
  state.recentCreatedPaths.clear();
  resetConversationSession();
  els.layerModeBox.classList.add("hidden");
  els.inputSelect.value = "";
  els.prefixInput.value = "";
  els.originalFileMeta.textContent = "";
  els.originalFileMeta.title = "";
  els.btnClearInput.classList.add("hidden");
  els.originalPreviewBox.innerHTML = `<span class="placeholder">원본 파일을 선택하거나 클릭해 찾아보세요.</span>`;
  els.originalPreviewBox.onclick = () => browseInputFile();
  if (refreshGallery) {
    refreshOutputs();
  }
}

async function checkInputLayers(filePath) {
  state.isLayeredInput = false;
  els.layerModeBox.classList.add("hidden");
  try {
    const info = await invoke("inspect_input_layers", { path: filePath });
    // Ensure selection didn't change while inspecting
    if (!state.selectedInputEntry || state.selectedInputEntry.path !== filePath) return;
    if (info && info.is_layered) {
      state.isLayeredInput = true;
      els.layerSummaryBadge.textContent = `멀티레이어 감지 (${info.summary})`;
      els.layerModeBox.classList.remove("hidden");
    }
  } catch (_) {
    // Ignore inspect failures silently
  }
}

async function applySelectedInput(entry) {
  if (!entry) {
    clearSelectedInput(true);
    return;
  }

  if (state.selectedInputEntry?.path !== entry.path) {
    resetConversationSession();
    state.recentCreatedPaths.clear();
  }
  state.selectedInputEntry = entry;
  state.selectedOriginalUrl = null;
  els.prefixInput.value = entry.suggested_prefix;
  els.originalFileMeta.textContent = `${entry.name} (${formatBytes(entry.size_bytes)})`;
  els.originalFileMeta.title = entry.path;
  els.btnClearInput.classList.remove("hidden");
  els.originalPreviewBox.innerHTML = `<span class="placeholder">썸네일 생성 중...</span>`;
  els.originalPreviewBox.onclick = null;

  // Check layer structure in parallel with thumbnail loading
  checkInputLayers(entry.path);

  try {
    const url = await loadPreview(entry.path);
    state.selectedOriginalUrl = url;
    els.originalPreviewBox.innerHTML = `<img src="${url}" alt="${entry.name}" />`;
    els.originalPreviewBox.onclick = () => openLightboxSingle(entry.name, url);
    loadOrigThumbForLivePreview(url);
  } catch (err) {
    els.originalPreviewBox.innerHTML = `<span class="placeholder">미리보기 실패: ${err}</span>`;
    els.originalPreviewBox.onclick = () => browseInputFile();
  }

  await refreshOutputs();
}

async function onSelectInputFile() {
  const path = els.inputSelect.value;
  if (!path) {
    clearSelectedInput(true);
    return;
  }
  const entry =
    (state.customInputFile && state.customInputFile.path === path ? state.customInputFile : null) ||
    state.inputFiles.find((f) => f.path === path);
  if (!entry) {
    clearSelectedInput(true);
    return;
  }
  await applySelectedInput(entry);
}

async function browseInputFile() {
  try {
    const entry = await invoke("pick_input_file");
    if (!entry) return;

    const existing = state.inputFiles.find((f) => f.path === entry.path);
    if (!existing) {
      state.customInputFile = entry;
    } else {
      state.customInputFile = null;
    }
    populateInputs(state.inputFiles, entry.path);
    await applySelectedInput(entry);
  } catch (err) {
    appendLog(`[오류] 파일 선택 실패: ${err}`);
  }
}

function populateInputs(files, selectedPath = "") {
  state.inputFiles = files;
  els.inputSelect.innerHTML = "";

  const placeholderOpt = document.createElement("option");
  placeholderOpt.value = "";
  placeholderOpt.textContent = "-- 원본 파일을 선택하거나 찾아보세요 --";
  els.inputSelect.appendChild(placeholderOpt);

  if (state.customInputFile && !files.some((f) => f.path === state.customInputFile.path)) {
    const customOpt = document.createElement("option");
    customOpt.value = state.customInputFile.path;
    customOpt.textContent = `[외부] ${state.customInputFile.name}`;
    els.inputSelect.appendChild(customOpt);
  }

  files.forEach((f) => {
    const opt = document.createElement("option");
    opt.value = f.path;
    opt.textContent = f.name;
    els.inputSelect.appendChild(opt);
  });

  els.inputSelect.value = selectedPath || "";
}

async function refreshOutputs() {
  const gen = ++state.galleryRenderGen;
  const prefix = els.prefixInput.value.trim();
  const filterByCurrent = els.chkFilterPrefix.checked;

  // When "현재 코드만 보기" is checked and no input file/prefix is selected, keep gallery empty
  if (filterByCurrent && !prefix) {
    state.outputFiles = [];
    renderGallery(gen);
    return;
  }

  const files = await invoke("list_output_files", {
    outputDir: state.customOutputDir,
    prefixFilter: filterByCurrent ? prefix : null,
  });
  if (gen !== state.galleryRenderGen) return;
  state.outputFiles = files;
  renderGallery(gen);
}

function renderGallery(gen = state.galleryRenderGen) {
  els.galleryGrid.innerHTML = "";
  const prefix = els.prefixInput.value.trim();

  if (!state.outputFiles.length) {
    els.gallerySummary.textContent =
      els.chkFilterPrefix.checked && !prefix
        ? "원본 파일을 선택하면 해당 파일의 컬러웨이가 표시됩니다."
        : "표시할 컬러웨이 결과 파일이 0개입니다.";
    const msg =
      els.chkFilterPrefix.checked && !prefix
        ? "원본 원단 파일을 선택해 주세요. 해당 파일의 기존 컬러웨이가 있으면 여기에 표시됩니다."
        : "이 파일의 컬러웨이 결과가 아직 없습니다.";
    els.galleryGrid.innerHTML = `<div class="empty-state">${msg}</div>`;
    return;
  }

  els.gallerySummary.textContent = `총 ${state.outputFiles.length}개 파일 표시 중`;

  state.outputFiles.forEach((file, idx) => {
    const isNew = state.recentCreatedPaths.has(file.path.toLowerCase());
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div class="card-thumb"><span class="placeholder">로딩 중...</span></div>
      <div class="card-body">
        <div class="card-title-row">
          <div class="card-title" title="${file.name}">${file.name}</div>
          ${isNew ? '<span class="new-badge">NEW</span>' : ""}
        </div>
        <div class="card-footer">
          <span class="card-size">${formatBytes(file.size_bytes)}</span>
          <div class="card-actions">
            <button class="btn btn-ghost btn-sm btn-icon btn-reveal" type="button" title="탐색기에서 위치 열기">📂</button>
            <button class="btn btn-ghost btn-sm btn-icon btn-icon-danger btn-del" type="button" title="이 컬러웨이 파일 삭제">🗑</button>
            <button class="btn btn-ghost btn-sm btn-refine" type="button">수정 요청</button>
          </div>
        </div>
      </div>
    `;

    const thumbEl = card.querySelector(".card-thumb");
    card.querySelector(".btn-refine").onclick = () => openRefineModal(file);
    card.querySelector(".btn-reveal").onclick = async () => {
      try {
        await invoke("reveal_output_file", { path: file.path });
      } catch (err) {
        appendLog(`[오류] 탐색기 열기 실패: ${err}`);
      }
    };
    card.querySelector(".btn-del").onclick = async () => {
      if (!window.confirm(`"${file.name}" 파일을 삭제할까요?`)) return;
      try {
        await invoke("delete_output_file", { path: file.path });
        invalidatePreviewPath(file.path);
        state.recentCreatedPaths.delete(file.path.toLowerCase());
        appendLog(`[삭제 완료] ${file.name}`);
        await refreshOutputs();
      } catch (err) {
        appendLog(`[오류] 파일 삭제 실패: ${err}`);
      }
    };

    const pKey = previewKeyForEntry(file);
    const attachThumb = (allowRetry) => {
      loadPreview(file.path, pKey)
        .then((url) => {
          if (gen !== state.galleryRenderGen) return;
          const img = document.createElement("img");
          img.alt = file.name;
          img.onerror = () => {
            if (allowRetry && gen === state.galleryRenderGen) {
              invalidatePreviewPath(file.path);
              setTimeout(() => attachThumb(false), 250);
            }
          };
          img.src = url;
          thumbEl.innerHTML = "";
          thumbEl.appendChild(img);
          thumbEl.onclick = () => openLightboxGallery(idx);
        })
        .catch(() => {
          if (gen !== state.galleryRenderGen) return;
          if (allowRetry) {
            invalidatePreviewPath(file.path);
            setTimeout(() => attachThumb(false), 300);
          } else {
            thumbEl.innerHTML = `<span class="placeholder">썸네일 오류</span>`;
          }
        });
    };
    attachThumb(true);

    els.galleryGrid.appendChild(card);
  });
}

function setLightboxCompareOriginal(showOrig) {
  if (!state.selectedOriginalUrl || els.lightboxModal.classList.contains("hidden")) return;
  if (state.lightboxItems.length === 1 && state.lightboxItems[0].isOriginal) return;
  state.lightboxComparingOrig = showOrig;
  els.lightboxOrigBadge.classList.toggle("hidden", !showOrig);
  els.lightboxImg.src = showOrig ? state.selectedOriginalUrl : state.lightboxCurrentSrc;
}

function openLightboxSingle(title, src, isOriginal = true) {
  state.lightboxItems = [{ name: title, src, isOriginal }];
  state.lightboxIndex = 0;
  state.lightboxCurrentSrc = src;
  state.lightboxComparingOrig = false;
  els.lightboxTitle.textContent = title;
  els.lightboxCounter.textContent = "";
  els.lightboxOrigBadge.classList.add("hidden");
  els.btnCompareOriginal.classList.toggle("hidden", isOriginal || !state.selectedOriginalUrl);
  els.lightboxImg.src = src;
  els.btnLightboxPrev.classList.add("hidden");
  els.btnLightboxNext.classList.add("hidden");
  els.lightboxModal.classList.remove("hidden");
}

async function openLightboxGallery(index) {
  if (!state.outputFiles.length) return;
  state.lightboxItems = state.outputFiles.map((f) => ({
    name: f.name,
    path: f.path,
    previewKey: previewKeyForEntry(f),
    isOriginal: false,
  }));
  state.lightboxIndex = Math.max(0, Math.min(index, state.lightboxItems.length - 1));
  state.lightboxComparingOrig = false;
  els.lightboxOrigBadge.classList.add("hidden");
  els.btnCompareOriginal.classList.toggle("hidden", !state.selectedOriginalUrl);
  els.lightboxModal.classList.remove("hidden");
  await showLightboxItem(state.lightboxIndex);
}

async function showLightboxItem(index) {
  const total = state.lightboxItems.length;
  if (!total) return;
  const wrapped = ((index % total) + total) % total;
  state.lightboxIndex = wrapped;
  state.lightboxComparingOrig = false;
  els.lightboxOrigBadge.classList.add("hidden");
  const item = state.lightboxItems[wrapped];

  els.lightboxTitle.textContent = item.name;
  els.lightboxCounter.textContent = total > 1 ? `(${wrapped + 1} / ${total})` : "";
  els.btnLightboxPrev.classList.toggle("hidden", total <= 1);
  els.btnLightboxNext.classList.toggle("hidden", total <= 1);

  if (item.src) {
    state.lightboxCurrentSrc = item.src;
    els.lightboxImg.src = item.src;
  } else if (item.path) {
    try {
      const url = await loadPreview(item.path, item.previewKey || item.path);
      if (state.lightboxIndex === wrapped) {
        state.lightboxCurrentSrc = url;
        els.lightboxImg.src = url;
      }
    } catch (_) {
      // Ignore load error
    }
  }
}

function stepLightbox(delta) {
  if (els.lightboxModal.classList.contains("hidden")) return;
  if (state.lightboxItems.length <= 1) return;
  showLightboxItem(state.lightboxIndex + delta);
}

function closeLightbox() {
  els.lightboxModal.classList.add("hidden");
  state.lightboxItems = [];
  state.lightboxIndex = -1;
  state.lightboxComparingOrig = false;
  els.lightboxOrigBadge.classList.add("hidden");
}

function openRefineModal(file) {
  state.refineTargetFile = file;
  els.refineTitle.textContent = `수정 요청: ${file.name}`;
  els.refineDesc.textContent = state.lastConversationId
    ? `이전 AI 세션(${state.lastConversationId.slice(0, 8)}...)을 이어서 이 컬러웨이만 부분 수정합니다.`
    : `새 AI 세션으로 이 컬러웨이의 수정 작업을 요청합니다.`;
  els.refinePrompt.value = "";
  els.refineModal.classList.remove("hidden");
  els.refinePrompt.focus();
}

function closeRefineModal() {
  els.refineModal.classList.add("hidden");
  state.refineTargetFile = null;
}

function getActiveColorSource() {
  if (state.targetColors.length > 0) return "palette";
  if (state.referencePath) return "reference";
  const hasMarket = !!els.marketSelect.value;
  const hasProfile = !!els.profileSelect.value && els.profileSelect.value !== "auto";
  if (hasMarket || hasProfile) return "mood";
  return "none";
}

function syncColorSourceMutex() {
  const active = getActiveColorSource();

  const refDisabled = active !== "none" && active !== "reference";
  const paletteDisabled = active !== "none" && active !== "palette";
  const moodDisabled = active !== "none" && active !== "mood";

  els.refSection.classList.toggle("section-disabled", refDisabled);
  els.refMutexBadge.classList.toggle("hidden", !refDisabled);
  els.btnPasteRef.disabled = refDisabled;

  els.paletteSection.classList.toggle("section-disabled", paletteDisabled);
  els.paletteMutexBadge.classList.toggle("hidden", !paletteDisabled);
  els.btnAddColor.disabled = paletteDisabled;

  els.moodSection.classList.toggle("section-disabled", moodDisabled);
  els.moodMutexBadge.classList.toggle("hidden", !moodDisabled);
  els.marketSelect.disabled = moodDisabled;
  els.profileSelect.disabled = moodDisabled;
}

async function handleReferenceFile(file, fallbackName = null) {
  if (!file || !file.type.startsWith("image/")) return;
  const active = getActiveColorSource();
  if (active !== "none" && active !== "reference") {
    appendLog("[안내] 다른 색상 기준(주 색상 팔레트 또는 하우스 무드)이 선택되어 있어 레퍼런스 첨부가 비활성화되어 있습니다.");
    return;
  }
  const ext = (file.type.split("/")[1] || "png").replace("jpeg", "jpg");
  const name = fallbackName || file.name || `clipboard_${Date.now()}.${ext}`;
  const reader = new FileReader();
  reader.onload = async () => {
    const dataUrl = reader.result;
    try {
      const savedPath = await invoke("save_reference_image", {
        filename: name,
        dataBase64: dataUrl,
      });
      state.referencePath = savedPath;
      els.refPreviewImg.src = dataUrl;
      els.refPreviewImg.classList.remove("hidden");
      els.refPlaceholder.classList.add("hidden");
      els.btnClearRef.classList.remove("hidden");
      syncColorSourceMutex();
      appendLog(`[레퍼런스 첨부] ${name}`);
    } catch (err) {
      appendLog(`[오류] 레퍼런스 이미지 저장 실패: ${err}`);
    }
  };
  reader.readAsDataURL(file);
}

async function pasteReferenceFromClipboard() {
  if (!navigator.clipboard || !navigator.clipboard.read) {
    appendLog("[안내] 앱 화면에서 Ctrl+V를 눌러 클립보드 이미지를 바로 붙여넣어 주세요.");
    return;
  }
  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const imgType = item.types.find((t) => t.startsWith("image/"));
      if (imgType) {
        const blob = await item.getType(imgType);
        const ext = (imgType.split("/")[1] || "png").replace("jpeg", "jpg");
        await handleReferenceFile(blob, `clipboard_${Date.now()}.${ext}`);
        return;
      }
    }
    appendLog("[안내] 클립보드에 이미지가 없습니다. 이미지를 복사한 뒤 다시 시도해 주세요.");
  } catch (err) {
    appendLog(`[안내] 버튼 읽기가 차단된 경우 앱 화면에서 Ctrl+V를 눌러 붙여넣어 주세요. (${err})`);
  }
}

function clearReference() {
  state.referencePath = null;
  els.refPreviewImg.src = "";
  els.refPreviewImg.classList.add("hidden");
  els.refPlaceholder.classList.remove("hidden");
  els.btnClearRef.classList.add("hidden");
  els.refFileInput.value = "";
  syncColorSourceMutex();
}

let _saveTimer = null;

function captureCurrentSettings() {
  return {
    mode: state.mode,
    market: els.marketSelect.value,
    profile: els.profileSelect.value,
    target_colors: [...state.targetColors],
    color_intensity: state.colorIntensity,
    count: parseInt(els.countInput.value, 10) || 5,
    layer_mode: state.layerMode,
    output_dir: state.customOutputDir || "",
    preserve_light_ground: els.chkPreserveLightGround.checked,
    clean_existing: els.chkCleanExisting.checked,
    photocraft_cli_path: state.photocraftCliPath || "",
    model: els.modelSelect.value,
    extra_prompt: els.extraPrompt.value,
    filter_prefix: els.chkFilterPrefix.checked,
  };
}

function applySettingsSnapshot(snap) {
  if (!snap || typeof snap !== "object") return;

  if (snap.mode === "ai" || snap.mode === "preset") {
    state.mode = snap.mode;
    els.modeToggle.querySelectorAll(".seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === state.mode);
    });
    els.aiOptionsSection.classList.toggle("hidden", state.mode === "preset");
    updateModeUiLabels();
  }

  if (typeof snap.market === "string") {
    els.marketSelect.value = snap.market;
  }
  if (typeof snap.profile === "string") {
    els.profileSelect.value = snap.profile;
  }
  if (typeof snap.output_dir === "string") {
    state.customOutputDir = snap.output_dir.trim() || null;
    updateOutputDirDisplay();
  }
  if (typeof snap.preserve_light_ground === "boolean") {
    els.chkPreserveLightGround.checked = snap.preserve_light_ground;
  }
  if (typeof snap.clean_existing === "boolean") {
    els.chkCleanExisting.checked = snap.clean_existing;
  }
  if (typeof snap.photocraft_cli_path === "string") {
    state.photocraftCliPath = snap.photocraft_cli_path.trim();
  }
  if (typeof snap.model === "string" && [...els.modelSelect.options].some((o) => o.value === snap.model)) {
    els.modelSelect.value = snap.model;
  }
  if (typeof snap.extra_prompt === "string") {
    els.extraPrompt.value = snap.extra_prompt;
  }
  if (typeof snap.filter_prefix === "boolean") {
    els.chkFilterPrefix.checked = snap.filter_prefix;
  }
  if (snap.layer_mode === "keep" || snap.layer_mode === "flatten") {
    state.layerMode = snap.layer_mode;
    els.layerModeToggle.querySelectorAll(".seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.layerMode === state.layerMode);
    });
  }
  if (Array.isArray(snap.target_colors)) {
    state.targetColors = snap.target_colors.filter((c) => typeof c === "string" && c.trim());
  } else {
    state.targetColors = [];
  }
  if (typeof snap.color_intensity === "number" && snap.color_intensity >= 30 && snap.color_intensity <= 200) {
    state.colorIntensity = Math.round(snap.color_intensity);
  } else {
    state.colorIntensity = 100;
  }
  updateIntensityDisplay();
  if (typeof snap.count === "number" && snap.count >= 1 && snap.count <= 12) {
    els.countInput.value = String(snap.count);
  }
  renderTargetColors();
  syncColorSourceMutex();
}

function scheduleSaveSettings() {
  if (_saveTimer) clearTimeout(_saveTimer);
  _saveTimer = setTimeout(async () => {
    try {
      await invoke("save_studio_settings", {
        settings: {
          last_state: captureCurrentSettings(),
          saved_presets: state.savedPresets,
        },
      });
    } catch (_) {
      // Ignore silent persistence error
    }
  }, 200);
}

function renderUserPresetsDropdown(selectedName = "") {
  els.userPresetSelect.innerHTML = "";
  const def = document.createElement("option");
  def.value = "";
  def.textContent = state.savedPresets.length
    ? `-- 저장된 프리셋 불러오기 (${state.savedPresets.length}개) --`
    : "-- 저장된 프리셋 없음 --";
  els.userPresetSelect.appendChild(def);

  state.savedPresets.forEach((p) => {
    const opt = document.createElement("option");
    opt.value = p.name;
    const colorCnt = p.settings?.target_colors?.length || 0;
    const modeTag = p.settings?.mode === "preset" ? "프리셋" : "AI";
    opt.textContent = colorCnt > 0 ? `${p.name} (${modeTag} · ${colorCnt}색)` : `${p.name} (${modeTag})`;
    els.userPresetSelect.appendChild(opt);
  });

  els.userPresetSelect.value = selectedName;
  els.btnDeleteUserPreset.classList.toggle("hidden", !els.userPresetSelect.value);
}

function openSavePresetModal() {
  const currentSel = els.userPresetSelect.value;
  els.presetNameInput.value = currentSel || "";
  els.savePresetModal.classList.remove("hidden");
  els.presetNameInput.focus();
}

function closeSavePresetModal() {
  els.savePresetModal.classList.add("hidden");
}

function renderTargetColors() {
  const list = state.targetColors;
  els.targetColorList.innerHTML = "";
  els.btnClearColors.classList.toggle("hidden", list.length === 0);
  if (els.paletteIntensityBox) {
    els.paletteIntensityBox.classList.toggle("hidden", list.length === 0);
  }
  if (state.livePreviewIdx >= list.length) {
    state.livePreviewIdx = Math.max(0, list.length - 1);
  }

  if (list.length > 0) {
    els.countInput.value = String(list.length);
    els.countInput.readOnly = true;
    els.countLockBadge.classList.remove("hidden");
  } else {
    els.countInput.readOnly = false;
    els.countLockBadge.classList.add("hidden");
    els.targetColorList.innerHTML = `<span class="placeholder">주 색상을 선택하면 선택한 개수만큼 컬러웨이가 생성됩니다.</span>`;
    syncColorSourceMutex();
    renderPaletteLivePreview();
    return;
  }

  list.forEach((hex, idx) => {
    const chip = document.createElement("div");
    chip.className = "color-chip";
    chip.title = `cw-${idx + 1}: ${hex} (클릭해 수정)`;
    chip.innerHTML = `
      <span class="swatch-dot" style="background:${hex}"></span>
      <span>cw-${idx + 1} ${hex}</span>
      <button type="button" class="chip-x" title="삭제">&times;</button>
    `;
    chip.addEventListener("click", () => {
      if (colorPicker) colorPicker.open(hex, idx);
    });
    chip.querySelector(".chip-x").addEventListener("click", (e) => {
      e.stopPropagation();
      state.targetColors.splice(idx, 1);
      renderTargetColors();
      scheduleSaveSettings();
    });
    els.targetColorList.appendChild(chip);
  });
  syncColorSourceMutex();
  updateIntensityDisplay();
  renderPaletteLivePreview();
}

// --- Oklch Live Palette Preview (matches Rust colorway_engine.rs formula) ---
function _srgbToLin(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function _linToSrgb(c) {
  const cl = c < 0 ? 0 : c > 1 ? 1 : c;
  return cl <= 0.0031308 ? 12.92 * cl : Math.min(1, Math.max(0, 1.055 * Math.pow(cl, 1 / 2.4) - 0.055));
}
function _rgbToOklab(r, g, b) {
  const rl = _srgbToLin(r), gl = _srgbToLin(g), bl = _srgbToLin(b);
  const l = Math.cbrt(Math.max(0, 0.4122214708 * rl + 0.5363325363 * gl + 0.0514459929 * bl));
  const m = Math.cbrt(Math.max(0, 0.2119034982 * rl + 0.6806995451 * gl + 0.1073969566 * bl));
  const s = Math.cbrt(Math.max(0, 0.0883024619 * rl + 0.2817188376 * gl + 0.6299787005 * bl));
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}
function _oklabToLinRgb(L, a, b) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}
function _oklchToSrgbGamut(L, C, H) {
  const cosH = Math.cos(H), sinH = Math.sin(H);
  let [r, g, b] = _oklabToLinRgb(L, C * cosH, C * sinH);
  if (r < 0 || r > 1 || g < 0 || g > 1 || b < 0 || b > 1) {
    let lo = 0, hi = C;
    for (let k = 0; k < 7; k++) {
      const mid = 0.5 * (lo + hi);
      const [rm, gm, bm] = _oklabToLinRgb(L, mid * cosH, mid * sinH);
      if (rm >= 0 && rm <= 1 && gm >= 0 && gm <= 1 && bm >= 0 && bm <= 1) lo = mid;
      else hi = mid;
    }
    [r, g, b] = _oklabToLinRgb(L, lo * cosH, lo * sinH);
  }
  return [_linToSrgb(r), _linToSrgb(g), _linToSrgb(b)];
}
function _hexToRgb01(hex) {
  let s = hex.trim().replace(/^#/, "");
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  return [parseInt(s.slice(0, 2), 16) / 255, parseInt(s.slice(2, 4), 16) / 255, parseInt(s.slice(4, 6), 16) / 255];
}
function _rgbToHsv(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === r) h = (((g - b) / d) % 6 + 6) % 6 / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h, max <= 1e-6 ? 0 : d / max, max];
}

function loadOrigThumbForLivePreview(url) {
  if (!url) {
    state.origLiveImageData = null;
    state.origDominantRgb = null;
    renderPaletteLivePreview();
    return;
  }
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    const maxW = 280, maxH = 140;
    const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1);
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    const ctx = off.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    state.origLiveImageData = imgData;

    // Extract dominant chromatic cluster (identical 12-bin hue logic to Rust)
    const binW = new Float64Array(12), binR = new Float64Array(12), binG = new Float64Array(12), binB = new Float64Array(12);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const rf = d[i] / 255, gf = d[i + 1] / 255, bf = d[i + 2] / 255;
      const [hh, s, v] = _rgbToHsv(rf, gf, bf);
      if (v >= 0.72 && s <= 0.34) continue;
      if (s >= 0.16 && v >= 0.06 && v <= 0.95) {
        const idx = Math.min(11, Math.floor(hh * 12));
        const wt = s * (0.35 + 0.65 * v);
        binW[idx] += wt; binR[idx] += rf * wt; binG[idx] += gf * wt; binB[idx] += bf * wt;
      }
    }
    let best = -1, bestW = 1.0;
    for (let i = 0; i < 12; i++) {
      if (binW[i] > bestW) { bestW = binW[i]; best = i; }
    }
    state.origDominantRgb = best >= 0 ? [binR[best] / bestW, binG[best] / bestW, binB[best] / bestW] : [0.6, 0.4, 0.35];
    renderPaletteLivePreview();
  };
  img.src = url;
}

function updateIntensityDisplay() {
  if (!els.colorIntensitySlider || !els.colorIntensityValue) return;
  const v = state.colorIntensity;
  els.colorIntensitySlider.value = String(v);
  let tag = "자연스럽게";
  if (v <= 55) tag = "매우 연하게";
  else if (v <= 85) tag = "연하게 · 뮤트";
  else if (v >= 165) tag = "매우 비비드";
  else if (v >= 120) tag = "비비드 · 선명";
  els.colorIntensityValue.textContent = `${v}% · ${tag}`;
}

let _livePreviewRaf = null;
function scheduleLivePreview() {
  if (_livePreviewRaf) return;
  _livePreviewRaf = requestAnimationFrame(() => {
    _livePreviewRaf = null;
    renderPaletteLivePreview();
  });
}

function renderPaletteLivePreview() {
  if (!els.paletteLivePreviewWrap || !els.paletteLiveCanvas) return;
  const list = state.targetColors;
  if (!list.length || !state.origLiveImageData || !state.origDominantRgb) {
    els.paletteLivePreviewWrap.classList.add("hidden");
    return;
  }
  els.paletteLivePreviewWrap.classList.remove("hidden");

  // Render cw tabs
  els.livePreviewTabs.innerHTML = "";
  list.forEach((hex, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "live-tab-btn" + (idx === state.livePreviewIdx ? " active" : "");
    btn.innerHTML = `<span class="live-tab-dot" style="background:${hex}"></span>cw-${idx + 1}`;
    btn.addEventListener("click", () => {
      state.livePreviewIdx = idx;
      renderPaletteLivePreview();
    });
    els.livePreviewTabs.appendChild(btn);
  });

  const targetHex = list[state.livePreviewIdx] || list[0];
  const intensity = Math.max(0.3, Math.min(2.0, state.colorIntensity / 100));
  const preserveBg = els.chkPreserveLightGround.checked;

  const [sL, sa, sb] = _rgbToOklab(...state.origDominantRgb);
  const sC = Math.sqrt(sa * sa + sb * sb);
  const sH = Math.atan2(sb, sa);

  const [dL, da, db] = _rgbToOklab(..._hexToRgb01(targetHex));
  const dC = Math.sqrt(da * da + db * db);
  const dH = Math.atan2(Math.sin(Math.atan2(db, da) - sH), Math.cos(Math.atan2(db, da) - sH));

  const baseCScale = dC < 0.03 ? 0.18 : Math.max(0.45, Math.min(1.32, 1.0 + 0.28 * (dC / Math.max(sC, 0.06) - 1.0)));
  let cScale, lBlend, gMin, gMax;
  if (intensity <= 1.0) {
    cScale = baseCScale * intensity;
    lBlend = 0.55 * intensity;
    gMin = 0.82;
    gMax = 1.22;
  } else {
    const t = intensity - 1.0;
    cScale = baseCScale * (1.0 + 0.95 * t);
    lBlend = 0.55 + 0.30 * t;
    gMin = 0.82 - 0.17 * t;
    gMax = 1.22 + 0.23 * t;
  }
  const slC = Math.max(0.15, Math.min(0.85, sL));
  const dlC = Math.max(0.25, Math.min(0.85, dL));
  const gamma = Math.max(gMin, Math.min(gMax, Math.log(dlC) / Math.log(slC)));

  const src = state.origLiveImageData;
  const w = src.width, h = src.height;
  const canvas = els.paletteLiveCanvas;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d");
  const out = ctx.createImageData(w, h);
  const sArr = src.data, oArr = out.data;

  for (let i = 0; i < sArr.length; i += 4) {
    const [L, a, b] = _rgbToOklab(sArr[i] / 255, sArr[i + 1] / 255, sArr[i + 2] / 255);
    const C = Math.sqrt(a * a + b * b);
    const H = Math.atan2(b, a);
    let wt = Math.max(0, Math.min(1, (C - 0.008) / 0.025));
    if (preserveBg) {
      const bgL = Math.max(0, Math.min(1, (L - 0.78) / 0.14));
      const bgC = Math.max(0, Math.min(1, (0.08 - C) / 0.05));
      wt *= 1 - bgL * bgC;
    }
    const outH = H + wt * dH;
    const outC = C * (1 + wt * (cScale - 1));
    const targetL = Math.pow(Math.max(0, Math.min(1, L)), gamma);
    const outL = Math.max(0, Math.min(1, L + wt * lBlend * (targetL - L)));
    const [or, og, ob] = _oklchToSrgbGamut(outL, outC, outH);
    oArr[i] = Math.round(or * 255);
    oArr[i + 1] = Math.round(og * 255);
    oArr[i + 2] = Math.round(ob * 255);
    oArr[i + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
}

let colorPicker = null;
function initColorPicker() {
  if (!window.StudioColorPicker) return;
  colorPicker = new window.StudioColorPicker({
    onAdd: (hex) => {
      if (state.targetColors.length >= 12) {
        appendLog("[안내] 주 색상은 최대 12개까지 추가할 수 있습니다.");
        return;
      }
      state.targetColors.push(hex);
      renderTargetColors();
      scheduleSaveSettings();
    },
    onUpdate: (idx, hex) => {
      state.targetColors[idx] = hex;
      renderTargetColors();
      scheduleSaveSettings();
    },
    getPalette: () => state.targetColors,
    onRemovePaletteItem: (idx) => {
      state.targetColors.splice(idx, 1);
      renderTargetColors();
      scheduleSaveSettings();
    },
  });
}

async function startJob(customReq = null) {
  const inputFile = els.inputSelect.value;
  const prefix = els.prefixInput.value.trim();
  if (!customReq && !inputFile) {
    appendLog("[경고] 먼저 원본 파일을 선택해 주세요.");
    return;
  }
  if (!customReq && !prefix) {
    appendLog("[경고] 출력 파일 접두사를 입력해 주세요.");
    return;
  }

  const activeSource = getActiveColorSource();
  const req = customReq || {
    mode: state.mode,
    input_file: inputFile,
    output_dir: state.customOutputDir,
    prefix,
    profile: activeSource === "mood" ? els.profileSelect.value : "auto",
    market: activeSource === "mood" ? els.marketSelect.value : "",
    buyer: "",
    count: state.targetColors.length > 0 ? state.targetColors.length : (parseInt(els.countInput.value, 10) || 5),
    extra_prompt: els.extraPrompt.value.trim(),
    reference_image_path: activeSource === "reference" ? state.referencePath : null,
    target_colors: activeSource === "palette" ? [...state.targetColors] : [],
    color_intensity: state.colorIntensity,
    layer_mode: state.isLayeredInput ? state.layerMode : "",
    preserve_light_ground: els.chkPreserveLightGround.checked,
    clean_existing: els.chkCleanExisting.checked,
    photocraft_cli_path: state.photocraftCliPath || null,
    model: els.modelSelect.value,
    conversation_id: null,
  };

  if (!customReq) {
    state.recentCreatedPaths.clear();
  }
  setRunning(true);
  setStage("init");
  setProgress(0, req.mode === "preset" ? req.count : 0);
  els.logOutput.textContent = "";
  appendLog(`=== 작업 시작 (${req.mode === "ai" ? "Antigravity CLI" : "빠른 프리셋"}) ===`);

  try {
    await invoke("start_colorway_job", { request: req });
  } catch (err) {
    setRunning(false);
    appendLog(`[오류] 작업 실행 실패: ${err}`);
  }
}

function renderEnvStatus(agyStatus, pcStatus) {
  state.agyStatus = agyStatus;
  state.photocraftStatus = pcStatus;

  // PhotoCraft pill
  els.pcStatusPill.classList.remove("ok", "err");
  if (pcStatus && pcStatus.available) {
    els.pcStatusPill.classList.add("ok");
    els.pcStatusText.textContent = "PhotoCraft 연결됨";
    els.pcStatusPill.title = `${pcStatus.version}\n${pcStatus.path}`;
    els.envPcBadge.textContent = "연결됨";
    els.envPcBadge.className = "env-badge ok";
    els.envPcDesc.textContent = `감지된 버전: ${pcStatus.version}`;
    els.envPcPathInput.value = pcStatus.path || "";
  } else {
    els.pcStatusPill.classList.add("err");
    els.pcStatusText.textContent = "PhotoCraft 미설치";
    els.pcStatusPill.title = pcStatus?.message || "PhotoCraft CLI를 찾을 수 없습니다.";
    els.envPcBadge.textContent = "미감지";
    els.envPcBadge.className = "env-badge err";
    els.envPcDesc.textContent =
      "PhotoCraft가 기본 경로에 설치되어 있지 않습니다. PhotoCraft를 설치하거나 아래에서 photocraft-cli.exe 경로를 직접 지정해 주세요.";
    els.envPcPathInput.value = state.photocraftCliPath || "";
  }

  // Antigravity CLI pill
  els.agyStatusPill.classList.remove("ok", "err");
  if (agyStatus && agyStatus.available && agyStatus.logged_in) {
    els.agyStatusPill.classList.add("ok");
    els.agyStatusText.textContent = `agy ${agyStatus.version} 연결됨`;
    els.agyStatusPill.title = agyStatus.account_info;
    els.envAgyBadge.textContent = "연결됨";
    els.envAgyBadge.className = "env-badge ok";
    els.envAgyDesc.textContent = `Antigravity CLI ${agyStatus.version} 로그인 완료 (${agyStatus.account_info || "정상"})`;
    els.btnAgyLogin.classList.add("hidden");
  } else if (agyStatus && agyStatus.available) {
    els.agyStatusPill.classList.add("err");
    els.agyStatusText.textContent = "agy 로그인 필요";
    els.agyStatusPill.title = agyStatus.account_info;
    els.envAgyBadge.textContent = "로그인 필요";
    els.envAgyBadge.className = "env-badge err";
    els.envAgyDesc.textContent =
      "Antigravity CLI는 설치되어 있으나 로그인이 필요합니다. 아래 버튼으로 로그인하거나, 로그인 없이 '빠른 프리셋 (직접)' 모드를 바로 사용할 수 있습니다.";
    els.btnAgyLogin.classList.remove("hidden");
  } else {
    els.agyStatusPill.classList.add("err");
    els.agyStatusText.textContent = "agy 미설치 (프리셋 가능)";
    els.agyStatusPill.title = "AI 에이전트 모드 사용 시 Antigravity CLI 설치가 필요합니다.";
    els.envAgyBadge.textContent = "미설치";
    els.envAgyBadge.className = "env-badge err";
    els.envAgyDesc.innerHTML =
      "Antigravity CLI(agy)가 설치되어 있지 않습니다. AI 에이전트 모드를 쓰려면 Antigravity CLI를 설치 후 로그인해 주세요.<br/>※ <b>빠른 프리셋 (직접)</b> 모드는 AI 없이도 지금 바로 사용 가능합니다.";
    els.btnAgyLogin.classList.add("hidden");
  }
}

async function recheckEnvironment() {
  try {
    const res = await invoke("check_environment_status", {
      customPhotocraftPath: state.photocraftCliPath || null,
    });
    renderEnvStatus(res.agy_status, res.photocraft_status);
  } catch (err) {
    appendLog(`[환경 점검 오류] ${err}`);
  }
}

function openEnvModal() {
  els.envModal.classList.remove("hidden");
}
function closeEnvModal() {
  els.envModal.classList.add("hidden");
}

async function checkForAppUpdates(manual = false) {
  const updater = window.__TAURI__?.updater;
  if (!updater || typeof updater.check !== "function") {
    if (manual) {
      appendLog("[업데이트] 현재 개발 실행 모드이거나 업데이터 플러그인이 비활성 상태입니다.");
    }
    return;
  }
  if (manual) {
    els.appVersionText.textContent = "확인 중...";
  }
  try {
    const update = await updater.check();
    if (update && update.available) {
      state.pendingUpdate = update;
      els.btnCheckUpdate.classList.add("update-avail");
      els.appVersionText.textContent = `업데이트 v${update.version}`;
      els.updateBannerMsg.textContent = `새 버전 v${update.version}이 출시되었습니다. (현재 v${state.appVersion})`;
      els.updateBanner.classList.remove("hidden");
      if (manual) {
        openUpdateModal();
      }
    } else {
      state.pendingUpdate = null;
      els.btnCheckUpdate.classList.remove("update-avail");
      els.appVersionText.textContent = `v${state.appVersion}`;
      if (manual) {
        appendLog(`[업데이트] 현재 최신 버전(v${state.appVersion})을 사용 중입니다.`);
      }
    }
  } catch (err) {
    els.appVersionText.textContent = `v${state.appVersion}`;
    if (manual) {
      appendLog(`[업데이트 확인] 릴리즈 서버에 연결할 수 없습니다. (${err})`);
    }
  }
}

function openUpdateModal() {
  const upd = state.pendingUpdate;
  if (!upd) return;
  els.updateModalTitle.textContent = `새 버전 v${upd.version} 업데이트`;
  els.updateModalDesc.textContent = `현재 v${state.appVersion} → 새 버전 v${upd.version}으로 업데이트할까요?`;
  els.updateModalNotes.textContent = upd.body || "안정성 개선 및 버그 수정이 포함되어 있습니다.";
  els.updateProgressTrack.classList.add("hidden");
  els.updateProgressFill.style.width = "0%";
  els.updateProgressLabel.textContent = "";
  els.btnInstallUpdate.disabled = false;
  els.updateModal.classList.remove("hidden");
}

function closeUpdateModal() {
  els.updateModal.classList.add("hidden");
}

async function installPendingUpdate() {
  const upd = state.pendingUpdate;
  if (!upd) return;
  els.btnInstallUpdate.disabled = true;
  els.updateProgressTrack.classList.remove("hidden");
  els.updateProgressLabel.textContent = "업데이트 다운로드 준비 중...";
  let downloaded = 0;
  let contentLen = 0;
  try {
    await upd.downloadAndInstall((ev) => {
      if (ev.event === "Started") {
        contentLen = ev.data?.contentLength || 0;
        els.updateProgressLabel.textContent = "다운로드 시작...";
      } else if (ev.event === "Progress") {
        downloaded += ev.data?.chunkLength || 0;
        if (contentLen > 0) {
          const pct = Math.min(100, Math.round((downloaded / contentLen) * 100));
          els.updateProgressFill.style.width = `${pct}%`;
          els.updateProgressLabel.textContent = `다운로드 중... ${pct}%`;
        } else {
          els.updateProgressLabel.textContent = `다운로드 중... (${formatBytes(downloaded)})`;
        }
      } else if (ev.event === "Finished") {
        els.updateProgressFill.style.width = "100%";
        els.updateProgressLabel.textContent = "설치 완료! 앱을 재시작합니다...";
      }
    });
    if (window.__TAURI__?.process?.relaunch) {
      await window.__TAURI__.process.relaunch();
    }
  } catch (err) {
    els.btnInstallUpdate.disabled = false;
    els.updateProgressLabel.textContent = `업데이트 실패: ${err}`;
  }
}

async function initApp() {
  try {
    const info = await invoke("get_workspace_info");
    state.appVersion = info.app_version || "0.1.0";
    els.appVersionText.textContent = `v${state.appVersion}`;
    state.workspaceRoot = info.workspace_root;
    state.presets = info.presets;
    els.workspacePath.textContent = info.workspace_root;

    renderEnvStatus(info.agy_status, info.photocraft_status);

    // If PhotoCraft is missing on startup, proactively notify the user once
    if (info.photocraft_status && !info.photocraft_status.available) {
      openEnvModal();
    }
    // If agy is unavailable, default to Fast Preset mode so users can work immediately
    if (info.agy_status && !info.agy_status.available) {
      state.mode = "preset";
    }

    // models
    els.modelSelect.innerHTML = "";
    info.models.forEach(([id, label]) => {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = label;
      els.modelSelect.appendChild(opt);
    });

    // profiles & markets
    if (info.presets) {
      Object.entries(info.presets.profiles).forEach(([id, prof]) => {
        const opt = document.createElement("option");
        opt.value = id;
        opt.textContent = `${id} — ${prof.label}`;
        els.profileSelect.appendChild(opt);
      });
      Object.keys(info.presets.markets).forEach((m) => {
        const opt = document.createElement("option");
        opt.value = m;
        opt.textContent = m;
        els.marketSelect.appendChild(opt);
      });
    }

    populateInputs(info.input_files, "");
    clearSelectedInput(false);

    // Restore last used settings & user presets
    try {
      const saved = await invoke("load_studio_settings");
      if (saved && Array.isArray(saved.saved_presets)) {
        state.savedPresets = saved.saved_presets;
      }
      renderUserPresetsDropdown("");
      if (saved && saved.last_state) {
        applySettingsSnapshot(saved.last_state);
      }
    } catch (_) {
      renderUserPresetsDropdown("");
    }

    updateOutputDirDisplay();
    updateModeUiLabels();
    syncColorSourceMutex();
    await refreshOutputs();

    // Lightweight background update check: 5s after startup, then every 4 hours
    setTimeout(() => checkForAppUpdates(false), 5000);
    setInterval(() => checkForAppUpdates(false), 4 * 60 * 60 * 1000);
  } catch (err) {
    appendLog(`[초기화 오류] ${err}`);
  }

  // Listen to backend job stream events
  await listen("job-event", async (event) => {
    const p = event.payload;
    if (p.conversation_id) {
      state.lastConversationId = p.conversation_id;
      els.convBadge.textContent = `세션 ${p.conversation_id.slice(0, 8)}`;
      els.convBadge.classList.remove("hidden");
    }
    if (p.stage) {
      setStage(p.stage);
    }
    if (Array.isArray(p.progress) && p.progress.length === 2) {
      setProgress(p.progress[0], p.progress[1]);
    }
    if (p.created_file) {
      state.recentCreatedPaths.add(p.created_file.toLowerCase());
      invalidatePreviewPath(p.created_file);
    }

    if (p.kind === "delta") {
      appendLog(p.message, false);
    } else if (p.kind === "progress") {
      appendLog(p.message);
      await refreshOutputs();
    } else if (p.kind === "completed") {
      appendLog(`\n✅ ${p.message}`);
      setRunning(false);
      setStage("done");
      await refreshOutputs();
    } else if (p.kind === "error" || p.kind === "cancelled") {
      appendLog(`\n⚠️ ${p.message}`);
      setRunning(false);
    } else {
      appendLog(p.message);
    }
  });
}

// Event bindings
els.btnCheckUpdate.addEventListener("click", () => {
  if (state.pendingUpdate) {
    openUpdateModal();
  } else {
    checkForAppUpdates(true);
  }
});
els.btnOpenUpdateModal.addEventListener("click", openUpdateModal);
els.btnDismissUpdateBanner.addEventListener("click", () => els.updateBanner.classList.add("hidden"));
els.btnCloseUpdateModal.addEventListener("click", closeUpdateModal);
els.btnLaterUpdate.addEventListener("click", closeUpdateModal);
els.updateBackdrop.addEventListener("click", closeUpdateModal);
els.btnInstallUpdate.addEventListener("click", installPendingUpdate);

els.pcStatusPill.addEventListener("click", openEnvModal);
els.agyStatusPill.addEventListener("click", openEnvModal);
els.btnCloseEnv.addEventListener("click", closeEnvModal);
els.btnDoneEnv.addEventListener("click", closeEnvModal);
els.envBackdrop.addEventListener("click", closeEnvModal);
els.btnRecheckEnv.addEventListener("click", recheckEnvironment);
els.btnPickPcCli.addEventListener("click", async () => {
  try {
    const p = await invoke("pick_photocraft_cli");
    if (!p) return;
    state.photocraftCliPath = p;
    scheduleSaveSettings();
    await recheckEnvironment();
    appendLog(`[환경 설정] PhotoCraft CLI 경로 지정: ${p}`);
  } catch (err) {
    appendLog(`[오류] 경로 지정 실패: ${err}`);
  }
});
els.btnAgyLogin.addEventListener("click", async () => {
  try {
    const msg = await invoke("launch_agy_login");
    appendLog(`[AI 로그인] ${msg}`);
  } catch (err) {
    appendLog(`[오류] agy login 실행 실패: ${err}`);
  }
});

els.inputSelect.addEventListener("change", onSelectInputFile);
els.btnBrowseInput.addEventListener("click", browseInputFile);
els.btnClearInput.addEventListener("click", () => {
  state.customInputFile = null;
  populateInputs(state.inputFiles, "");
  clearSelectedInput(true);
});
els.btnRefreshInputs.addEventListener("click", async () => {
  const currentPath = els.inputSelect.value;
  const files = await invoke("list_input_files");
  populateInputs(files, currentPath);
});
els.btnRefreshOutputs.addEventListener("click", () => {
  state.previewCache.clear();
  refreshOutputs();
});
els.chkFilterPrefix.addEventListener("change", () => {
  refreshOutputs();
  scheduleSaveSettings();
});
els.prefixInput.addEventListener("change", refreshOutputs);
els.btnOpenOutput.addEventListener("click", () =>
  invoke("open_output_folder", { outputDir: state.customOutputDir })
);

els.btnBrowseOutputDir.addEventListener("click", async () => {
  try {
    const dir = await invoke("pick_output_folder", { currentDir: state.customOutputDir });
    if (!dir) return;
    state.customOutputDir = dir;
    updateOutputDirDisplay();
    scheduleSaveSettings();
    await refreshOutputs();
  } catch (err) {
    appendLog(`[오류] 출력 폴더 선택 실패: ${err}`);
  }
});
els.btnResetOutputDir.addEventListener("click", async () => {
  state.customOutputDir = null;
  updateOutputDirDisplay();
  scheduleSaveSettings();
  await refreshOutputs();
});

els.chkPreserveLightGround.addEventListener("change", scheduleSaveSettings);
els.chkCleanExisting.addEventListener("change", scheduleSaveSettings);

els.btnContactSheet.addEventListener("click", async () => {
  const prefix = els.prefixInput.value.trim();
  if (!prefix) {
    appendLog("[경고] 비교 시트를 만들 원본 파일 또는 출력 접두사를 먼저 선택해 주세요.");
    return;
  }
  els.btnContactSheet.disabled = true;
  appendLog(`[비교 시트] "${prefix}" 비교 시트 PNG 생성 중...`);
  try {
    const sheetPath = await invoke("generate_contact_sheet", {
      originalPath: state.selectedInputEntry?.path || null,
      outputDir: state.customOutputDir,
      prefix,
    });
    appendLog(`✅ 비교 시트 저장 완료: ${sheetPath}`);
    const url = await loadPreview(sheetPath);
    openLightboxSingle(`${prefix}_contact_sheet.png`, url, false);
  } catch (err) {
    appendLog(`⚠️ 비교 시트 생성 실패: ${err}`);
  } finally {
    els.btnContactSheet.disabled = false;
  }
});

els.marketSelect.addEventListener("change", () => {
  const m = els.marketSelect.value;
  if (m && state.presets && state.presets.markets[m]) {
    els.profileSelect.value = state.presets.markets[m].default_profile;
  } else if (!m) {
    els.profileSelect.value = "auto";
  }
  syncColorSourceMutex();
  scheduleSaveSettings();
});
els.profileSelect.addEventListener("change", () => {
  syncColorSourceMutex();
  scheduleSaveSettings();
});
els.countInput.addEventListener("change", scheduleSaveSettings);
els.modelSelect.addEventListener("change", scheduleSaveSettings);
els.extraPrompt.addEventListener("input", scheduleSaveSettings);

els.modeToggle.querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.mode = btn.dataset.mode;
    els.modeToggle.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    els.aiOptionsSection.classList.toggle("hidden", state.mode === "preset");
    updateModeUiLabels();
    scheduleSaveSettings();
  });
});

// User presets save/load/delete
els.btnSaveUserPreset.addEventListener("click", openSavePresetModal);
els.btnCloseSavePreset.addEventListener("click", closeSavePresetModal);
els.btnCancelSavePreset.addEventListener("click", closeSavePresetModal);
els.savePresetBackdrop.addEventListener("click", closeSavePresetModal);
els.btnConfirmSavePreset.addEventListener("click", () => {
  const name = els.presetNameInput.value.trim();
  if (!name) return;
  const snapshot = captureCurrentSettings();
  const existingIdx = state.savedPresets.findIndex((p) => p.name === name);
  if (existingIdx >= 0) {
    state.savedPresets[existingIdx].settings = snapshot;
  } else {
    state.savedPresets.push({ name, settings: snapshot });
  }
  renderUserPresetsDropdown(name);
  scheduleSaveSettings();
  closeSavePresetModal();
  appendLog(`[프리셋 저장] "${name}" 설정을 저장했습니다.`);
});
els.presetNameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    els.btnConfirmSavePreset.click();
  }
});
els.userPresetSelect.addEventListener("change", () => {
  const name = els.userPresetSelect.value;
  els.btnDeleteUserPreset.classList.toggle("hidden", !name);
  if (!name) return;
  const found = state.savedPresets.find((p) => p.name === name);
  if (found && found.settings) {
    applySettingsSnapshot(found.settings);
    scheduleSaveSettings();
    appendLog(`[프리셋 불러옴] "${name}" 설정이 적용되었습니다.`);
  }
});
els.btnDeleteUserPreset.addEventListener("click", () => {
  const name = els.userPresetSelect.value;
  if (!name) return;
  state.savedPresets = state.savedPresets.filter((p) => p.name !== name);
  renderUserPresetsDropdown("");
  scheduleSaveSettings();
  appendLog(`[프리셋 삭제] "${name}" 설정을 삭제했습니다.`);
});

els.refDropzone.addEventListener("click", () => els.refFileInput.click());
els.refFileInput.addEventListener("change", (e) => handleReferenceFile(e.target.files[0]));
els.refDropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  els.refDropzone.classList.add("dragover");
});
els.refDropzone.addEventListener("dragleave", () => els.refDropzone.classList.remove("dragover"));
els.refDropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  els.refDropzone.classList.remove("dragover");
  handleReferenceFile(e.dataTransfer.files[0]);
});
els.btnPasteRef.addEventListener("click", pasteReferenceFromClipboard);
els.btnClearRef.addEventListener("click", clearReference);

window.addEventListener("paste", (e) => {
  const items = e.clipboardData && e.clipboardData.items;
  if (!items) return;
  for (const item of items) {
    if (item.type && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) {
        e.preventDefault();
        const ext = (item.type.split("/")[1] || "png").replace("jpeg", "jpg");
        handleReferenceFile(file, `clipboard_${Date.now()}.${ext}`);
      }
      break;
    }
  }
});

els.btnAddColor.addEventListener("click", () => {
  if (colorPicker) colorPicker.open();
});
els.btnClearColors.addEventListener("click", () => {
  state.targetColors = [];
  renderTargetColors();
  scheduleSaveSettings();
});

if (els.colorIntensitySlider) {
  els.colorIntensitySlider.addEventListener("input", () => {
    state.colorIntensity = parseInt(els.colorIntensitySlider.value, 10) || 100;
    updateIntensityDisplay();
    scheduleLivePreview();
  });
  els.colorIntensitySlider.addEventListener("change", () => {
    scheduleSaveSettings();
  });
}
if (els.btnResetIntensity) {
  els.btnResetIntensity.addEventListener("click", () => {
    state.colorIntensity = 100;
    updateIntensityDisplay();
    renderPaletteLivePreview();
    scheduleSaveSettings();
  });
}
els.chkPreserveLightGround.addEventListener("change", () => {
  scheduleLivePreview();
});

els.btnStart.addEventListener("click", () => startJob());
els.btnCancel.addEventListener("click", async () => {
  await invoke("cancel_colorway_job");
});
els.btnClearLog.addEventListener("click", () => {
  els.logOutput.textContent = "";
});

els.layerModeToggle.querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.layerMode = btn.dataset.layerMode;
    els.layerModeToggle.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    scheduleSaveSettings();
  });
});

els.btnCloseLightbox.addEventListener("click", closeLightbox);
els.lightboxBackdrop.addEventListener("click", closeLightbox);
els.btnLightboxPrev.addEventListener("click", () => stepLightbox(-1));
els.btnLightboxNext.addEventListener("click", () => stepLightbox(1));

els.btnCompareOriginal.addEventListener("pointerdown", () => setLightboxCompareOriginal(true));
els.btnCompareOriginal.addEventListener("pointerup", () => setLightboxCompareOriginal(false));
els.btnCompareOriginal.addEventListener("pointerleave", () => setLightboxCompareOriginal(false));

window.addEventListener("keydown", (e) => {
  if (els.lightboxModal.classList.contains("hidden")) return;
  if (e.key === "ArrowLeft") {
    e.preventDefault();
    stepLightbox(-1);
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    stepLightbox(1);
  } else if (e.key === "Escape") {
    e.preventDefault();
    closeLightbox();
  } else if (e.code === "Space" && !e.repeat) {
    e.preventDefault();
    setLightboxCompareOriginal(true);
  }
});
window.addEventListener("keyup", (e) => {
  if (els.lightboxModal.classList.contains("hidden")) return;
  if (e.code === "Space") {
    e.preventDefault();
    setLightboxCompareOriginal(false);
  }
});

els.btnCloseRefine.addEventListener("click", closeRefineModal);
els.btnCancelRefine.addEventListener("click", closeRefineModal);
els.refineBackdrop.addEventListener("click", closeRefineModal);
els.btnSubmitRefine.addEventListener("click", async () => {
  const file = state.refineTargetFile;
  const note = els.refinePrompt.value.trim();
  if (!file || !note) return;

  const req = {
    mode: "ai",
    input_file: els.inputSelect.value,
    output_dir: state.customOutputDir,
    prefix: els.prefixInput.value.trim(),
    profile: els.profileSelect.value,
    market: els.marketSelect.value,
    buyer: "",
    count: 1,
    extra_prompt: `출력 폴더의 "${file.name}" 컬러웨이만 다음 요청대로 수정해 주세요:\n${note}`,
    reference_image_path: state.referencePath,
    target_colors: [],
    layer_mode: state.isLayeredInput ? state.layerMode : "",
    preserve_light_ground: els.chkPreserveLightGround.checked,
    clean_existing: false,
    model: els.modelSelect.value,
    conversation_id: state.lastConversationId,
  };
  closeRefineModal();
  await startJob(req);
});

initColorPicker();
renderTargetColors();
initApp();
