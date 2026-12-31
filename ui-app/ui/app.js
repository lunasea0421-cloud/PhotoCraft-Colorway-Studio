const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

const state = {
  appVersion: "0.1.6",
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
  origRecolorClustersCache: null,
  customOutputDir: null,
  outputFiles: [],
  recentCreatedPaths: new Set(),
  mode: "ai",
  referencePath: null,
  targetColors: [],
  paletteMode: "individual", // "individual" | "recolor"
  recolorMainColor: "",
  recolorLockMain: true,
  recolorSets: [], // [{ colors: ["#85CED1", "#F8C4C9", "#573C34"], mappingOffset: 0 }]
  recolorRatiosByK: {
    2: [70, 30],
    3: [60, 30, 10],
    4: [50, 25, 15, 10],
    5: [45, 22, 15, 10, 8],
  },
  activeRecolorSetIdx: 0,
  colorPickerContext: null, // null | { type: "main" } | { type: "slot", setIdx, slotIdx } | { type: "addSlot", setIdx }
  dragPayload: null,
  colorIntensity: 100,
  recolorSoftness: 55,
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
  paletteModeToggle: document.getElementById("paletteModeToggle"),
  btnAddColor: document.getElementById("btnAddColor"),
  btnClearColors: document.getElementById("btnClearColors"),
  targetColorList: document.getElementById("targetColorList"),
  recolorConfigBox: document.getElementById("recolorConfigBox"),
  recolorMainDropSlot: document.getElementById("recolorMainDropSlot"),
  recolorMainSlotView: document.getElementById("recolorMainSlotView"),
  btnLockMainColor: document.getElementById("btnLockMainColor"),
  btnAddRecolorSet: document.getElementById("btnAddRecolorSet"),
  btnAutoCrossSets: document.getElementById("btnAutoCrossSets"),
  btnAutoRotateSet: document.getElementById("btnAutoRotateSet"),
  recolorSetsList: document.getElementById("recolorSetsList"),
  recolorPresetBtns: document.getElementById("recolorPresetBtns"),
  btnShuffleMapping: document.getElementById("btnShuffleMapping"),
  recolorRatioBar: document.getElementById("recolorRatioBar"),
  recolorMappingHints: document.getElementById("recolorMappingHints"),
  paletteIntensityBox: document.getElementById("paletteIntensityBox"),
  colorIntensitySlider: document.getElementById("colorIntensitySlider"),
  colorIntensityValue: document.getElementById("colorIntensityValue"),
  btnResetIntensity: document.getElementById("btnResetIntensity"),
  recolorSoftnessWrap: document.getElementById("recolorSoftnessWrap"),
  recolorSoftnessSlider: document.getElementById("recolorSoftnessSlider"),
  recolorSoftnessValue: document.getElementById("recolorSoftnessValue"),
  btnResetSoftness: document.getElementById("btnResetSoftness"),
  paletteLivePreviewWrap: document.getElementById("paletteLivePreviewWrap"),
  livePreviewTabs: document.getElementById("livePreviewTabs"),
  livePreviewSubinfo: document.getElementById("livePreviewSubinfo"),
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
  const hasRecolorSets = state.paletteMode === "recolor" && state.recolorSets.some((s) => s.colors && s.colors.length > 0);
  if (state.targetColors.length > 0 || hasRecolorSets) return "palette";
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
    palette_mode: state.paletteMode,
    recolor_main_color: state.recolorMainColor,
    recolor_lock_main: state.recolorLockMain,
    recolor_sets: state.recolorSets.map((s) => ({
      colors: [...s.colors],
      mappingOffset: s.mappingOffset || 0,
    })),
    recolor_ratios_by_k: JSON.parse(JSON.stringify(state.recolorRatiosByK)),
    color_intensity: state.colorIntensity,
    recolor_softness: state.recolorSoftness,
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
  state.paletteMode = snap.palette_mode === "recolor" ? "recolor" : "individual";
  state.recolorLockMain = typeof snap.recolor_lock_main === "boolean" ? snap.recolor_lock_main : true;
  state.recolorMainColor = typeof snap.recolor_main_color === "string" ? snap.recolor_main_color.trim() : "";
  if (Array.isArray(snap.recolor_sets)) {
    state.recolorSets = snap.recolor_sets
      .filter((s) => s && Array.isArray(s.colors))
      .map((s) => ({
        colors: s.colors.filter((c) => typeof c === "string" && c.trim()).slice(0, 5),
        mappingOffset: Math.max(0, Math.round(Number(s.mappingOffset) || 0)),
      }))
      .slice(0, 12);
  } else {
    state.recolorSets = [];
  }
  if (snap.recolor_ratios_by_k && typeof snap.recolor_ratios_by_k === "object") {
    for (const k of [2, 3, 4, 5]) {
      const arr = snap.recolor_ratios_by_k[k] || snap.recolor_ratios_by_k[String(k)];
      if (Array.isArray(arr) && arr.length === k) {
        state.recolorRatiosByK[k] = arr.map((n) => Math.max(5, Math.round(Number(n) || 10)));
      }
    }
  }
  state.activeRecolorSetIdx = 0;
  if (els.paletteModeToggle) {
    els.paletteModeToggle.querySelectorAll(".seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.paletteMode === state.paletteMode);
    });
  }
  if (typeof snap.color_intensity === "number" && snap.color_intensity >= 30 && snap.color_intensity <= 200) {
    state.colorIntensity = Math.round(snap.color_intensity);
  } else {
    state.colorIntensity = 100;
  }
  if (typeof snap.recolor_softness === "number" && snap.recolor_softness >= 0 && snap.recolor_softness <= 100) {
    state.recolorSoftness = Math.round(snap.recolor_softness);
  } else {
    state.recolorSoftness = 55;
  }
  updateIntensityDisplay();
  updateSoftnessDisplay();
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

function defaultRatiosForK(k, preset = "golden") {
  if (k <= 1) return [100];
  if (preset === "even") {
    const base = Math.floor(100 / k);
    const arr = Array(k).fill(base);
    arr[0] += 100 - base * k;
    return arr;
  }
  if (preset === "hero") {
    if (k === 2) return [75, 25];
    if (k === 3) return [70, 20, 10];
    if (k === 4) return [60, 20, 12, 8];
    return [55, 18, 12, 9, 6];
  }
  // golden (default)
  if (k === 2) return [70, 30];
  if (k === 3) return [60, 30, 10];
  if (k === 4) return [50, 25, 15, 10];
  return [45, 22, 15, 10, 8];
}

function getRatiosForK(k) {
  if (k <= 1) return [100];
  const ck = Math.max(2, Math.min(5, k));
  let arr = state.recolorRatiosByK[ck];
  if (!Array.isArray(arr) || arr.length !== ck) {
    arr = defaultRatiosForK(ck, "golden");
    state.recolorRatiosByK[ck] = arr;
    return arr;
  }
  const clamped = arr.map((v) => Math.max(5, Math.round(Number(v) || 10)));
  const sum = clamped.reduce((a, b) => a + b, 0);
  if (sum !== 100) {
    const scaled = clamped.map((v) => Math.max(5, Math.round((v * 100) / sum)));
    const diff = 100 - scaled.reduce((a, b) => a + b, 0);
    scaled[0] = Math.max(5, scaled[0] + diff);
    state.recolorRatiosByK[ck] = scaled;
    return scaled;
  }
  state.recolorRatiosByK[ck] = clamped;
  return clamped;
}

function addColorToPoolIfMissing(hex) {
  const norm = hex.trim().toUpperCase();
  if (!norm) return;
  if (!state.targetColors.some((c) => c.toUpperCase() === norm) && state.targetColors.length < 12) {
    state.targetColors.push(norm);
  }
}

function ensureInitialRecolorSets() {
  if (state.paletteMode !== "recolor") return;
  if (!state.recolorMainColor && state.targetColors.length > 0) {
    state.recolorMainColor = state.targetColors[0];
  }
  if (state.recolorSets.length === 0 && state.targetColors.length > 0) {
    const main = state.recolorMainColor || state.targetColors[0];
    const subs = state.targetColors.filter((c) => c.toUpperCase() !== main.toUpperCase());
    if (subs.length >= 4) {
      // Auto-pair initial sets cleanly if user already picked 5+ colors before switching
      for (let i = 0; i < subs.length && state.recolorSets.length < 6; i += 2) {
        const pair = subs.slice(i, i + 2);
        state.recolorSets.push({ colors: [main, ...pair], mappingOffset: 0 });
      }
    } else {
      state.recolorSets.push({
        colors: [main, ...subs.slice(0, 2)],
        mappingOffset: 0,
      });
    }
    state.activeRecolorSetIdx = 0;
  }
  syncMainColorToSets();
}

function syncMainColorToSets() {
  if (!state.recolorLockMain || !state.recolorMainColor) return;
  for (const s of state.recolorSets) {
    if (s.colors.length === 0) {
      s.colors.push(state.recolorMainColor);
    } else {
      s.colors[0] = state.recolorMainColor;
    }
  }
}

function _combinations(arr, r) {
  const res = [];
  if (r === 0) return [[]];
  if (r > arr.length) return res;
  const helper = (start, cur) => {
    if (cur.length === r) {
      res.push([...cur]);
      return;
    }
    for (let i = start; i <= arr.length - (r - cur.length); i++) {
      cur.push(arr[i]);
      helper(i + 1, cur);
      cur.pop();
    }
  };
  helper(0, []);
  return res;
}

function buildRecolorVariants() {
  if (state.paletteMode !== "recolor") return [];
  ensureInitialRecolorSets();
  return state.recolorSets
    .filter((s) => Array.isArray(s.colors) && s.colors.length > 0)
    .map((s) => {
      const cols = s.colors.slice(0, 5);
      const ratios = [...getRatiosForK(cols.length)];
      return {
        colors: cols,
        ratios,
        mapping_offset: (s.mappingOffset || 0) % Math.max(1, cols.length),
      };
    });
}

function _contrastTextColor(hex) {
  const [r, g, b] = _hexToRgb01(hex);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum > 0.56 ? "#0f172a" : "#f8fafc";
}

function _rgb01ToHex(r, g, b) {
  const toHex = (x) => Math.max(0, Math.min(255, Math.round(x * 255))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function _roleNameForSlot(slotIdx, totalLen) {
  if (slotIdx === 0) return "메인";
  if (totalLen >= 3 && slotIdx === totalLen - 1) return "포인트";
  return totalLen >= 4 ? `서브${slotIdx}` : "서브";
}

function _startPointerColorDrag(e, sourceEl, payload) {
  if (e.button !== 0) return;
  if (e.target && e.target.closest("button")) return;
  const startX = e.clientX;
  const startY = e.clientY;
  let started = false;
  let ghost = null;
  let activeDropEl = null;

  const clearHover = () => {
    if (activeDropEl) {
      activeDropEl.classList.remove("drag-over");
      activeDropEl = null;
    }
  };

  const findDropTarget = (x, y) => {
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    return el.closest("[data-drop-kind]");
  };

  const onMove = (ev) => {
    const dx = ev.clientX - startX;
    const dy = ev.clientY - startY;
    if (!started) {
      if (dx * dx + dy * dy < 25) return; // 5px threshold so normal clicks still open picker
      started = true;
      sourceEl.classList.add("dragging-source");
      document.body.classList.add("is-color-dragging");
      ghost = document.createElement("div");
      ghost.className = "drag-ghost-chip";
      ghost.innerHTML = `<span class="swatch-dot" style="background:${payload.hex}"></span><span>${payload.hex}</span>`;
      document.body.appendChild(ghost);
    }
    if (ghost) {
      ghost.style.left = `${ev.clientX}px`;
      ghost.style.top = `${ev.clientY}px`;
    }
    const target = findDropTarget(ev.clientX, ev.clientY);
    if (target !== activeDropEl) {
      clearHover();
      if (target) {
        activeDropEl = target;
        activeDropEl.classList.add("drag-over");
      }
    }
  };

  const onUp = (ev) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    if (ghost) {
      ghost.remove();
      ghost = null;
    }
    sourceEl.classList.remove("dragging-source");
    document.body.classList.remove("is-color-dragging");
    const droppedEl = started ? findDropTarget(ev.clientX, ev.clientY) : null;
    clearHover();

    if (started) {
      state._justFinishedDrag = true;
      setTimeout(() => {
        state._justFinishedDrag = false;
      }, 120);
      if (droppedEl) {
        const kind = droppedEl.dataset.dropKind;
        if (kind === "main") {
          applyDropToMain(payload);
        } else if (kind === "slot") {
          applyDropToSlot(parseInt(droppedEl.dataset.setIdx, 10), parseInt(droppedEl.dataset.slotIdx, 10), payload);
        } else if (kind === "addSlot" || kind === "card") {
          applyDropAddToSet(parseInt(droppedEl.dataset.setIdx, 10), payload);
        }
      }
    }
  };

  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
}

function applyDropToMain(payload) {
  if (!payload || !payload.hex) return;
  const oldMain = state.recolorMainColor;
  if (payload.source === "slot" && payload.slotIdx > 0 && state.recolorLockMain && oldMain) {
    const srcSet = state.recolorSets[payload.setIdx];
    if (srcSet) {
      srcSet.colors[payload.slotIdx] = oldMain;
    }
  }
  state.recolorMainColor = payload.hex;
  addColorToPoolIfMissing(payload.hex);
  syncMainColorToSets();
  renderTargetColors();
  scheduleSaveSettings();
}

function applyDropToSlot(targetSetIdx, targetSlotIdx, payload) {
  if (!payload || !payload.hex) return;
  const dstSet = state.recolorSets[targetSetIdx];
  if (!dstSet) return;

  if (payload.source === "slot" && payload.setIdx === targetSetIdx) {
    // Swap two slots inside the same variant card
    if (payload.slotIdx === targetSlotIdx) return;
    const tmp = dstSet.colors[targetSlotIdx];
    dstSet.colors[targetSlotIdx] = dstSet.colors[payload.slotIdx];
    dstSet.colors[payload.slotIdx] = tmp;
    if ((targetSlotIdx === 0 || payload.slotIdx === 0) && state.recolorLockMain) {
      state.recolorMainColor = dstSet.colors[0];
      syncMainColorToSets();
    }
  } else {
    dstSet.colors[targetSlotIdx] = payload.hex;
    addColorToPoolIfMissing(payload.hex);
    if (targetSlotIdx === 0 && state.recolorLockMain) {
      state.recolorMainColor = payload.hex;
      syncMainColorToSets();
    }
  }
  state.activeRecolorSetIdx = targetSetIdx;
  state.livePreviewIdx = targetSetIdx;
  renderTargetColors();
  scheduleSaveSettings();
}

function applyDropAddToSet(targetSetIdx, payload) {
  if (!payload || !payload.hex) return;
  const dstSet = state.recolorSets[targetSetIdx];
  if (!dstSet) return;
  if (dstSet.colors.length >= 5) {
    appendLog("[안내] 한 시안에는 최대 5색까지 배치할 수 있습니다.");
    return;
  }
  dstSet.colors.push(payload.hex);
  addColorToPoolIfMissing(payload.hex);
  if (dstSet.colors.length === 1 && state.recolorLockMain) {
    state.recolorMainColor = payload.hex;
    syncMainColorToSets();
  }
  state.activeRecolorSetIdx = targetSetIdx;
  state.livePreviewIdx = targetSetIdx;
  renderTargetColors();
  scheduleSaveSettings();
}

function renderRecolorSetsBoard() {
  if (!els.recolorSetsList) return;
  // Main drop slot view
  if (els.recolorMainSlotView) {
    if (state.recolorMainColor) {
      els.recolorMainSlotView.innerHTML = `<span class="swatch-dot" style="background:${state.recolorMainColor}"></span><span>${state.recolorMainColor}</span>`;
    } else {
      els.recolorMainSlotView.textContent = "색을 드래그 또는 클릭";
    }
  }
  if (els.btnLockMainColor) {
    els.btnLockMainColor.classList.toggle("active", state.recolorLockMain);
    els.btnLockMainColor.textContent = state.recolorLockMain ? "🔒 메인 고정 ON" : "🔓 메인 고정 OFF";
  }

  if (state.activeRecolorSetIdx >= state.recolorSets.length) {
    state.activeRecolorSetIdx = Math.max(0, state.recolorSets.length - 1);
  }
  state.livePreviewIdx = state.activeRecolorSetIdx;

  els.recolorSetsList.innerHTML = "";
  if (state.recolorSets.length === 0) {
    els.recolorSetsList.innerHTML = `<div class="placeholder" style="font-size:11px;padding:4px 2px;">[+ 시안 추가]를 누르거나 위 색을 드래그해 배색 시안을 구성하세요.</div>`;
    return;
  }

  state.recolorSets.forEach((setObj, sIdx) => {
    const card = document.createElement("div");
    card.className = "recolor-set-card" + (sIdx === state.activeRecolorSetIdx ? " active" : "");
    card.dataset.dropKind = "card";
    card.dataset.setIdx = String(sIdx);
    card.addEventListener("click", () => {
      if (state._justFinishedDrag) return;
      state.activeRecolorSetIdx = sIdx;
      state.livePreviewIdx = sIdx;
      renderRecolorSetsBoard();
      renderRecolorRatioBar();
      renderPaletteLivePreview();
    });

    const head = document.createElement("div");
    head.className = "recolor-set-card-head";
    const k = setObj.colors.length;
    const ratios = getRatiosForK(k);
    const ratioSummary = k >= 2 ? ratios.join(":") : k === 1 ? "단색" : "비어있음";
    head.innerHTML = `
      <span class="recolor-set-title">cw-${sIdx + 1} <small style="font-weight:400;color:#94a3b8;">(${k}색 · ${ratioSummary})</small></span>
      <button type="button" class="recolor-set-del" title="이 시안 삭제">&times;</button>
    `;
    head.querySelector(".recolor-set-del").addEventListener("click", (e) => {
      e.stopPropagation();
      state.recolorSets.splice(sIdx, 1);
      if (state.activeRecolorSetIdx >= state.recolorSets.length) {
        state.activeRecolorSetIdx = Math.max(0, state.recolorSets.length - 1);
      }
      renderTargetColors();
      scheduleSaveSettings();
    });
    card.appendChild(head);

    const slotsRow = document.createElement("div");
    slotsRow.className = "recolor-set-slots";

    setObj.colors.forEach((hex, slotIdx) => {
      const roleLabel = _roleNameForSlot(slotIdx, k);
      const isLockedMain = slotIdx === 0 && state.recolorLockMain;
      const chip = document.createElement("div");
      chip.className = "set-slot-chip drop-slot" + (isLockedMain ? " slot-main-locked" : "");
      chip.dataset.dropKind = "slot";
      chip.dataset.setIdx = String(sIdx);
      chip.dataset.slotIdx = String(slotIdx);
      chip.title = `${roleLabel} ${hex} — 클릭해 수정, 다른 자리로 드래그해 스왑`;
      chip.innerHTML = `
        <span class="swatch-dot" style="background:${hex}"></span>
        <span class="set-slot-role">${isLockedMain ? "메인🔒" : roleLabel}</span>
        <span>${hex}</span>
        ${isLockedMain ? "" : '<button type="button" class="set-slot-x" title="이 색 제거">&times;</button>'}
      `;

      chip.addEventListener("pointerdown", (e) => {
        _startPointerColorDrag(e, chip, { source: "slot", setIdx: sIdx, slotIdx, hex });
      });

      chip.addEventListener("click", (e) => {
        e.stopPropagation();
        if (state._justFinishedDrag) return;
        state.activeRecolorSetIdx = sIdx;
        state.livePreviewIdx = sIdx;
        if (!colorPicker) return;
        state.colorPickerContext = isLockedMain
          ? { type: "main" }
          : { type: "slot", setIdx: sIdx, slotIdx };
        colorPicker.open(hex, 0);
      });

      const delBtn = chip.querySelector(".set-slot-x");
      if (delBtn) {
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          setObj.colors.splice(slotIdx, 1);
          renderTargetColors();
          scheduleSaveSettings();
        });
      }
      slotsRow.appendChild(chip);
    });

    if (k < 5) {
      const addSlot = document.createElement("button");
      addSlot.type = "button";
      addSlot.className = "set-slot-add drop-slot";
      addSlot.dataset.dropKind = "addSlot";
      addSlot.dataset.setIdx = String(sIdx);
      addSlot.title = "위 팔레트 색을 여기로 드래그하거나 클릭해 색 추가";
      addSlot.textContent = k === 0 ? "+ 메인 드롭/클릭" : "+ 서브 드롭/클릭";
      addSlot.addEventListener("click", (e) => {
        e.stopPropagation();
        if (state._justFinishedDrag) return;
        state.activeRecolorSetIdx = sIdx;
        state.livePreviewIdx = sIdx;
        if (!colorPicker) return;
        state.colorPickerContext = { type: "addSlot", setIdx: sIdx };
        colorPicker.open(null, null);
      });
      slotsRow.appendChild(addSlot);
    }

    card.appendChild(slotsRow);
    els.recolorSetsList.appendChild(card);
  });
}

function renderRecolorRatioBar() {
  if (!els.recolorConfigBox || !els.recolorRatioBar) return;
  const isRecolor = state.paletteMode === "recolor";
  els.recolorConfigBox.classList.toggle("hidden", !isRecolor);
  if (!isRecolor) return;

  renderRecolorSetsBoard();

  const activeSet = state.recolorSets[state.activeRecolorSetIdx] || state.recolorSets[0];
  const cols = activeSet ? activeSet.colors : [];
  const k = cols.length;

  // Update golden preset label for K=2 vs K>=3
  const goldenBtn = els.recolorPresetBtns?.querySelector('[data-ratio-preset="golden"]');
  const heroBtn = els.recolorPresetBtns?.querySelector('[data-ratio-preset="hero"]');
  if (goldenBtn) goldenBtn.textContent = k === 2 ? "70:30" : k === 3 ? "60:30:10" : "황금비";
  if (heroBtn) heroBtn.textContent = k === 2 ? "75:25" : k === 3 ? "70:20:10" : "메인강조";

  els.recolorRatioBar.innerHTML = "";
  if (els.recolorMappingHints) els.recolorMappingHints.innerHTML = "";

  if (k < 2) {
    els.recolorRatioBar.innerHTML = `<div style="width:100%;display:flex;align-items:center;justify-content:center;font-size:10.5px;color:#94a3b8;">선택된 시안에 2색 이상 배치하면 비율을 조절할 수 있습니다.</div>`;
    return;
  }

  const ratios = getRatiosForK(k);
  let cumPct = 0;
  for (let i = 0; i < k; i++) {
    const pct = ratios[i];
    const hex = cols[i] || "#888888";
    const roleName = _roleNameForSlot(i, k);
    const seg = document.createElement("div");
    seg.className = "ratio-seg";
    seg.style.width = `${pct}%`;
    seg.style.background = hex;
    seg.style.color = _contrastTextColor(hex);
    seg.title = `${roleName} ${hex} (${pct}%)`;
    seg.textContent = pct >= 14 ? `${roleName} ${pct}%` : `${pct}%`;
    els.recolorRatioBar.appendChild(seg);

    cumPct += pct;
    if (i < k - 1) {
      const handle = document.createElement("div");
      handle.className = "ratio-handle";
      handle.style.left = `${cumPct}%`;
      handle.title = "좌우로 드래그해 비율 조절";
      const leftIdx = i;
      const rightIdx = i + 1;
      handle.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        handle.classList.add("dragging");
        const barRect = els.recolorRatioBar.getBoundingClientRect();
        const startX = e.clientX;
        const curArr = getRatiosForK(k);
        const startLeft = curArr[leftIdx];
        const startRight = curArr[rightIdx];
        const pairTotal = startLeft + startRight;

        const onMove = (ev) => {
          const dx = ev.clientX - startX;
          const deltaPct = Math.round((dx / Math.max(40, barRect.width)) * 100);
          const newLeft = Math.max(5, Math.min(pairTotal - 5, startLeft + deltaPct));
          const newRight = pairTotal - newLeft;
          const targetArr = getRatiosForK(k);
          if (newLeft !== targetArr[leftIdx]) {
            targetArr[leftIdx] = newLeft;
            targetArr[rightIdx] = newRight;
            renderRecolorRatioBar();
            scheduleLivePreview();
          }
        };
        const onUp = () => {
          handle.classList.remove("dragging");
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          scheduleSaveSettings();
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });
      els.recolorRatioBar.appendChild(handle);
    }
  }

  // Render source cluster -> target color mapping hints
  if (els.recolorMappingHints) {
    const clusters = getOrComputeOrigRecolorClusters(k, els.chkPreserveLightGround.checked);
    const mapOff = activeSet.mappingOffset || 0;
    for (let i = 0; i < k; i++) {
      const dstHex = cols[i] || "#888888";
      const pct = ratios[i];
      const pill = document.createElement("span");
      pill.className = "mapping-pill";
      if (clusters && clusters.length === k) {
        const srcC = clusters[(i + mapOff) % k];
        const [sr, sg, sb] = _oklchToSrgbGamut(srcC.L, Math.sqrt(srcC.a * srcC.a + srcC.b * srcC.b), Math.atan2(srcC.b, srcC.a));
        const srcHex = _rgb01ToHex(sr, sg, sb);
        pill.innerHTML = `<span class="mapping-dot" style="background:${srcHex}" title="원본 추출 영역"></span>→<span class="mapping-dot" style="background:${dstHex}"></span><span>${pct}%</span>`;
      } else {
        pill.innerHTML = `<span class="mapping-dot" style="background:${dstHex}"></span><span>${_roleNameForSlot(i, k)} ${pct}%</span>`;
      }
      els.recolorMappingHints.appendChild(pill);
    }
  }
}

function renderTargetColors() {
  const list = state.targetColors;
  const isRecolor = state.paletteMode === "recolor";
  els.targetColorList.innerHTML = "";
  els.btnClearColors.classList.toggle("hidden", list.length === 0 && state.recolorSets.length === 0);

  if (els.paletteModeToggle) {
    els.paletteModeToggle.querySelectorAll(".seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.paletteMode === state.paletteMode);
    });
  }

  if (isRecolor) {
    ensureInitialRecolorSets();
  }

  const validVariants = isRecolor ? buildRecolorVariants() : [];
  const hasAnyPaletteWork = isRecolor ? validVariants.length > 0 || list.length > 0 : list.length > 0;
  if (els.paletteIntensityBox) {
    els.paletteIntensityBox.classList.toggle("hidden", !hasAnyPaletteWork);
  }
  if (els.recolorSoftnessWrap) {
    els.recolorSoftnessWrap.classList.toggle("hidden", !(isRecolor && validVariants.some((v) => v.colors.length >= 2)));
  }

  if (!isRecolor && list.length > 0) {
    els.countInput.value = String(list.length);
    els.countInput.readOnly = true;
    els.countLockBadge.textContent = "색상 연동";
    els.countLockBadge.classList.remove("hidden");
  } else if (isRecolor && validVariants.length > 0) {
    els.countInput.value = String(validVariants.length);
    els.countInput.readOnly = true;
    els.countLockBadge.textContent = "시안 연동";
    els.countLockBadge.classList.remove("hidden");
  } else {
    els.countInput.readOnly = false;
    els.countLockBadge.classList.add("hidden");
  }

  if (list.length === 0) {
    els.targetColorList.innerHTML = isRecolor
      ? `<span class="placeholder">색상 피커로 후보 색들을 먼저 추가한 뒤, 아래 메인·시안 카드로 드래그해 배치하세요.</span>`
      : `<span class="placeholder">주 색상을 선택하면 선택한 개수만큼 컬러웨이가 생성됩니다.</span>`;
  } else {
    list.forEach((hex, idx) => {
      const chip = document.createElement("div");
      chip.className = "color-chip" + (isRecolor ? " is-draggable" : "");
      if (isRecolor) {
        chip.title = `${hex} — 아래 메인·서브 자리로 드래그해서 배치 (클릭해 색 수정)`;
        chip.innerHTML = `
          <span class="chip-grip">⠿</span>
          <span class="swatch-dot" style="background:${hex}"></span>
          <span>${hex}</span>
          <button type="button" class="chip-x" title="보관함에서 삭제">&times;</button>
        `;
        chip.addEventListener("pointerdown", (e) => {
          _startPointerColorDrag(e, chip, { source: "pool", hex });
        });
      } else {
        chip.title = `cw-${idx + 1}: ${hex} (클릭해 수정)`;
        chip.innerHTML = `
          <span class="swatch-dot" style="background:${hex}"></span>
          <span>cw-${idx + 1} ${hex}</span>
          <button type="button" class="chip-x" title="삭제">&times;</button>
        `;
      }
      chip.addEventListener("click", () => {
        if (state._justFinishedDrag) return;
        state.colorPickerContext = null;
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
  }

  if (isRecolor) {
    if (state.activeRecolorSetIdx >= state.recolorSets.length) {
      state.activeRecolorSetIdx = Math.max(0, state.recolorSets.length - 1);
    }
    state.livePreviewIdx = state.activeRecolorSetIdx;
  } else if (state.livePreviewIdx >= list.length) {
    state.livePreviewIdx = Math.max(0, list.length - 1);
  }

  syncColorSourceMutex();
  renderRecolorRatioBar();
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
  state.origRecolorClustersCache = null;
  if (!url) {
    state.origLiveImageData = null;
    state.origDominantRgb = null;
    renderRecolorRatioBar();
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

    // Extract dominant chromatic cluster (identical 12-bin hue logic + pastel fallback to Rust)
    const binW = new Float64Array(12), binR = new Float64Array(12), binG = new Float64Array(12), binB = new Float64Array(12);
    const pasW = new Float64Array(12), pasR = new Float64Array(12), pasG = new Float64Array(12), pasB = new Float64Array(12);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const rf = d[i] / 255, gf = d[i + 1] / 255, bf = d[i + 2] / 255;
      const [hh, s, v] = _rgbToHsv(rf, gf, bf);
      const idx = Math.min(11, Math.floor(hh * 12));
      if (s >= 0.06 && v >= 0.06 && v <= 0.98) {
        const pw = s * (0.35 + 0.65 * v);
        pasW[idx] += pw; pasR[idx] += rf * pw; pasG[idx] += gf * pw; pasB[idx] += bf * pw;
      }
      if (v >= 0.72 && s <= 0.34) continue;
      if (s >= 0.16 && v >= 0.06 && v <= 0.95) {
        const wt = s * (0.35 + 0.65 * v);
        binW[idx] += wt; binR[idx] += rf * wt; binG[idx] += gf * wt; binB[idx] += bf * wt;
      }
    }
    const totalPixels = w * h;
    const minPrimaryW = Math.max(1.0, totalPixels * 0.015);
    let best = -1, bestW = minPrimaryW;
    for (let i = 0; i < 12; i++) {
      if (binW[i] >= bestW) { bestW = binW[i]; best = i; }
    }
    if (best >= 0) {
      state.origDominantRgb = [binR[best] / bestW, binG[best] / bestW, binB[best] / bestW];
    } else {
      // Pastel fallback (e.g. light mint/sky-blue/baby-pink fabrics)
      let pBest = -1, pBestW = 0.5;
      for (let i = 0; i < 12; i++) {
        if (pasW[i] > pBestW) { pBestW = pasW[i]; pBest = i; }
      }
      state.origDominantRgb = pBest >= 0 ? [pasR[pBest] / pBestW, pasG[pBest] / pBestW, pasB[pBest] / pBestW] : [0.6, 0.4, 0.35];
    }
    state.origRecolorClustersCache = null;
    renderRecolorRatioBar();
    renderPaletteLivePreview();
  };
  img.src = url;
}

// Deterministic Oklab K-Means++ clustering (matches Rust extract_recolor_clusters_native 1:1)
function getOrComputeOrigRecolorClusters(k, preserveBg) {
  if (!state.origLiveImageData || k < 2) return null;
  const cache = state.origRecolorClustersCache;
  if (cache && cache.k === k && cache.preserveBg === preserveBg) {
    return cache.clusters;
  }
  const src = state.origLiveImageData;
  const d = src.data;
  const totalPx = src.width * src.height;
  // Subsample stride so clustering stays < 5ms
  const stride = Math.max(1, Math.floor(totalPx / 8000));
  let pts = [];
  for (let idx = 0; idx < totalPx; idx += stride) {
    const i = idx * 4;
    const [L, a, b] = _rgbToOklab(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
    const C = Math.sqrt(a * a + b * b);
    if (preserveBg && L >= 0.84 && C <= 0.045) continue;
    pts.push([L, a, b]);
  }
  if (pts.length < Math.max(30, totalPx / stride * 0.1)) {
    pts = [];
    for (let idx = 0; idx < totalPx; idx += stride) {
      const i = idx * 4;
      pts.push(_rgbToOklab(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255));
    }
  }
  if (!pts.length) return null;

  // 64-cell deterministic histogram (4x4x4 in Oklab) for deterministic farthest-point seeding
  const cellCnt = new Int32Array(64);
  const cellL = new Float64Array(64), cellA = new Float64Array(64), cellB = new Float64Array(64);
  for (let i = 0; i < pts.length; i++) {
    const [L, a, b] = pts[i];
    const li = Math.max(0, Math.min(3, Math.floor(L * 4)));
    const ai = Math.max(0, Math.min(3, Math.floor((a + 0.28) / 0.56 * 4)));
    const bi = Math.max(0, Math.min(3, Math.floor((b + 0.28) / 0.56 * 4)));
    const ci = (li << 4) | (ai << 2) | bi;
    cellCnt[ci]++; cellL[ci] += L; cellA[ci] += a; cellB[ci] += b;
  }
  const minCell = Math.max(2, Math.floor(pts.length * 0.004));
  const cands = [];
  for (let c = 0; c < 64; c++) {
    if (cellCnt[c] >= minCell) {
      cands.push({ cnt: cellCnt[c], L: cellL[c] / cellCnt[c], a: cellA[c] / cellCnt[c], b: cellB[c] / cellCnt[c] });
    }
  }
  cands.sort((x, y) => y.cnt - x.cnt);

  const centers = [];
  if (cands.length > 0) {
    centers.push([cands[0].L, cands[0].a, cands[0].b]);
    while (centers.length < k && centers.length < cands.length) {
      let bestCand = null, bestDist = -1;
      for (const cd of cands) {
        let minD = Infinity;
        for (const ct of centers) {
          const d2 = 0.55 * (cd.L - ct[0]) ** 2 + 2.4 * ((cd.a - ct[1]) ** 2 + (cd.b - ct[2]) ** 2);
          if (d2 < minD) minD = d2;
        }
        const ch = Math.sqrt(cd.a * cd.a + cd.b * cd.b);
        const score = minD * Math.pow(cd.cnt, 0.18) * (1.0 + 3.5 * ch);
        if (score > bestDist) { bestDist = score; bestCand = cd; }
      }
      if (!bestCand) break;
      centers.push([bestCand.L, bestCand.a, bestCand.b]);
    }
  }
  while (centers.length < k) {
    const base = centers[0] || [0.55, 0, 0];
    const off = (centers.length % 2 === 1 ? 0.14 : -0.14) * Math.ceil(centers.length / 2);
    centers.push([Math.max(0.08, Math.min(0.92, base[0] + off)), base[1] * 0.7, base[2] * 0.7]);
  }

  // 10 iterations of Oklab K-Means
  const cnt = new Int32Array(k);
  const sumL = new Float64Array(k), sumA = new Float64Array(k), sumB = new Float64Array(k);
  for (let iter = 0; iter < 10; iter++) {
    cnt.fill(0); sumL.fill(0); sumA.fill(0); sumB.fill(0);
    for (let i = 0; i < pts.length; i++) {
      const [L, a, b] = pts[i];
      let bestJ = 0, bestD = Infinity;
      for (let j = 0; j < k; j++) {
        const d2 = 0.55 * (L - centers[j][0]) ** 2 + 2.2 * ((a - centers[j][1]) ** 2 + (b - centers[j][2]) ** 2);
        if (d2 < bestD) { bestD = d2; bestJ = j; }
      }
      cnt[bestJ]++; sumL[bestJ] += L; sumA[bestJ] += a; sumB[bestJ] += b;
    }
    for (let j = 0; j < k; j++) {
      if (cnt[j] > 0) {
        centers[j][0] = sumL[j] / cnt[j];
        centers[j][1] = sumA[j] / cnt[j];
        centers[j][2] = sumB[j] / cnt[j];
      }
    }
  }

  const clusters = [];
  for (let j = 0; j < k; j++) {
    clusters.push({
      L: centers[j][0],
      a: centers[j][1],
      b: centers[j][2],
      C: Math.sqrt(centers[j][1] ** 2 + centers[j][2] ** 2),
      share: cnt[j] / pts.length,
    });
  }
  // Sort largest area first
  clusters.sort((x, y) => y.share - x.share);
  state.origRecolorClustersCache = { k, preserveBg, clusters };
  return clusters;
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

function updateSoftnessDisplay() {
  if (!els.recolorSoftnessSlider || !els.recolorSoftnessValue) return;
  const v = state.recolorSoftness;
  els.recolorSoftnessSlider.value = String(v);
  let tag = "자연스럽게";
  if (v <= 20) tag = "또렷 · 그래픽";
  else if (v <= 40) tag = "선명한 경계";
  else if (v >= 80) tag = "수채화 · 실크";
  else if (v >= 65) tag = "부드러운 번짐";
  els.recolorSoftnessValue.textContent = `${v}% · ${tag}`;
}

let _livePreviewRaf = null;
function scheduleLivePreview() {
  if (_livePreviewRaf) return;
  _livePreviewRaf = requestAnimationFrame(() => {
    _livePreviewRaf = null;
    renderPaletteLivePreview();
  });
}

function renderRecolorLivePreview() {
  const variants = buildRecolorVariants();
  if (!variants.length || !state.origLiveImageData) {
    els.paletteLivePreviewWrap.classList.add("hidden");
    return;
  }
  els.paletteLivePreviewWrap.classList.remove("hidden");
  if (state.livePreviewIdx >= variants.length) {
    state.livePreviewIdx = Math.max(0, variants.length - 1);
  }

  // Render variant tabs with multi-color dots
  els.livePreviewTabs.innerHTML = "";
  variants.forEach((v, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "live-tab-btn" + (idx === state.livePreviewIdx ? " active" : "");
    const dots = v.colors.map((h) => `<span class="live-tab-dot" style="background:${h}"></span>`).join("");
    btn.innerHTML = `<span class="live-tab-dots">${dots}</span>cw-${idx + 1}`;
    btn.addEventListener("click", () => {
      state.activeRecolorSetIdx = idx;
      state.livePreviewIdx = idx;
      renderRecolorRatioBar();
      renderPaletteLivePreview();
    });
    els.livePreviewTabs.appendChild(btn);
  });

  const activeVar = variants[state.livePreviewIdx] || variants[0];
  const k = activeVar.colors.length;
  const preserveBg = els.chkPreserveLightGround.checked;
  const intensity = Math.max(0.3, Math.min(2.0, state.colorIntensity / 100));

  if (els.livePreviewSubinfo) {
    els.livePreviewSubinfo.classList.remove("hidden");
    const descParts = activeVar.colors.map((hex, i) => {
      const role = i === 0 ? "메인" : i === k - 1 && k >= 3 ? "포인트" : `서브${k >= 4 ? i : ""}`;
      return `<span class="mapping-pill"><span class="mapping-dot" style="background:${hex}"></span>${role} ${activeVar.ratios[i] || 0}%</span>`;
    });
    els.livePreviewSubinfo.innerHTML = descParts.join("");
  }

  // Fallback to single-color preview if K == 1
  if (k < 2) {
    renderSingleTargetLiveCanvas(activeVar.colors[0], intensity, preserveBg);
    return;
  }

  const clusters = getOrComputeOrigRecolorClusters(k, preserveBg);
  if (!clusters || clusters.length < k) return;

  const mapOff = activeVar.mapping_offset || 0;
  const rAvg = 1.0 / k;
  const softness = Math.max(0, Math.min(1, (state.recolorSoftness ?? 55) / 100));
  const iScale = intensity <= 1.0 ? intensity : 1.0 + 0.80 * (intensity - 1.0);
  const lMixBase = 0.50 + 0.50 * (1.0 - 0.35 * softness);
  const lMix = intensity <= 1.0 ? lMixBase * (0.45 + 0.55 * intensity) : lMixBase;

  const wL = 0.65, wC = 2.0;
  const sepMult = 0.36 + 0.36 * softness;
  const priorExp = 0.72 - 0.32 * softness;
  const edgePow = 0.42 + 0.32 * softness;
  const cFloor = 0.78 - 0.40 * softness;
  const softCBoost = 1.0 + 0.18 * softness;

  const nnDists = new Float64Array(k);
  for (let i = 0; i < k; i++) {
    let md = Infinity;
    const c1 = clusters[i];
    for (let j = 0; j < k; j++) {
      if (i === j) continue;
      const c2 = clusters[j];
      const dist = Math.sqrt(wL * (c1.L - c2.L) ** 2 + wC * ((c1.a - c2.a) ** 2 + (c1.b - c2.b) ** 2));
      if (dist < md) md = dist;
    }
    nnDists[i] = Number.isFinite(md) ? md : 0.20;
  }

  const slots = [];
  for (let i = 0; i < k; i++) {
    const srcIdx = (i + mapOff) % k;
    const sc = clusters[srcIdx];
    const [tL, ta, tb] = _rgbToOklab(..._hexToRgb01(activeVar.colors[i]));
    const tC = Math.sqrt(ta * ta + tb * tb);
    const tH = Math.atan2(tb, ta);
    const rK = Math.max(0.05, (activeVar.ratios[i] || 10) / 100);
    const ratioRel = Math.max(0.18, Math.min(2.8, rK / rAvg));
    const baseSigI = Math.max(0.042, Math.min(0.16, nnDists[srcIdx] * sepMult));
    const sigma = baseSigI * (0.82 + 0.28 * Math.sqrt(ratioRel));
    const inv2Sig2 = 1.0 / (2.0 * sigma * sigma);
    const prior = Math.pow(ratioRel, priorExp);
    const slC = Math.max(0.18, Math.min(0.85, sc.L));
    const tlC = Math.max(0.18, Math.min(0.88, tL));
    const gamma = Math.max(0.62, Math.min(1.65, Math.log(tlC) / Math.log(slC)));
    slots.push({
      sL: sc.L, sa: sc.a, sb: sc.b, sC: Math.max(0.045, sc.C),
      tL, tC, gamma, cosH: Math.cos(tH), sinH: Math.sin(tH),
      inv2Sig2, prior,
    });
  }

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
    const lSafe = Math.max(0.001, Math.min(0.999, L));

    let wSum = 0, accL = 0, accA = 0, accB = 0;
    for (let j = 0; j < k; j++) {
      const sl = slots[j];
      const dL = L - sl.sL, da = a - sl.sa, db = b - sl.sb;
      const d2 = wL * dL * dL + wC * (da * da + db * db);
      const wj = sl.prior * Math.exp(-d2 * sl.inv2Sig2) + 1e-12;

      const curveL = Math.pow(lSafe, sl.gamma);
      const addL = Math.max(0.03, Math.min(0.97, sl.tL + dL * 0.72));
      const targetLj = addL * (1.0 - softness) + curveL * softness;
      const outLj = Math.max(0.02, Math.min(0.98, L + (targetLj - L) * lMix));

      const edgeFade = Math.pow(Math.max(0, Math.sin(Math.PI * outLj)), edgePow);
      const cRatio = Math.max(0, Math.min(1.55, C / sl.sC));
      const cMod = cFloor + (1.0 - cFloor) * Math.pow(cRatio, 0.72);
      const outCj = Math.max(0, Math.min(0.37, sl.tC * edgeFade * cMod * iScale * softCBoost));

      wSum += wj;
      accL += wj * outLj;
      accA += wj * (outCj * sl.cosH);
      accB += wj * (outCj * sl.sinH);
    }

    let mixL = accL / wSum;
    let mixA = accA / wSum;
    let mixB = accB / wSum;

    if (preserveBg) {
      const bgL = Math.max(0, Math.min(1, (L - 0.78) / 0.14));
      const bgC = Math.max(0, Math.min(1, (0.08 - C) / 0.05));
      const bgMask = bgL * bgC;
      mixL = mixL * (1 - bgMask) + L * bgMask;
      mixA = mixA * (1 - bgMask) + a * bgMask;
      mixB = mixB * (1 - bgMask) + b * bgMask;
    }

    const mixC = Math.sqrt(mixA * mixA + mixB * mixB);
    const mixH = Math.atan2(mixB, mixA);
    const [or, og, ob] = _oklchToSrgbGamut(mixL, mixC, mixH);
    oArr[i] = Math.round(or * 255);
    oArr[i + 1] = Math.round(og * 255);
    oArr[i + 2] = Math.round(ob * 255);
    oArr[i + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
}

function renderSingleTargetLiveCanvas(targetHex, intensity, preserveBg) {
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

function renderPaletteLivePreview() {
  if (!els.paletteLivePreviewWrap || !els.paletteLiveCanvas) return;
  if (!state.origLiveImageData) {
    els.paletteLivePreviewWrap.classList.add("hidden");
    return;
  }
  if (state.paletteMode === "recolor") {
    renderRecolorLivePreview();
    return;
  }
  const list = state.targetColors;
  if (!list.length || !state.origDominantRgb) {
    els.paletteLivePreviewWrap.classList.add("hidden");
    return;
  }
  els.paletteLivePreviewWrap.classList.remove("hidden");
  if (els.livePreviewSubinfo) els.livePreviewSubinfo.classList.add("hidden");

  // Render cw tabs (individual mode)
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
  renderSingleTargetLiveCanvas(targetHex, intensity, preserveBg);
}

let colorPicker = null;
function initColorPicker() {
  if (!window.StudioColorPicker) return;
  colorPicker = new window.StudioColorPicker({
    onAdd: (hex) => {
      const ctx = state.colorPickerContext;
      if (ctx && ctx.type === "addSlot") {
        const s = state.recolorSets[ctx.setIdx];
        if (s && s.colors.length < 5) {
          s.colors.push(hex);
          addColorToPoolIfMissing(hex);
          if (s.colors.length === 1 && state.recolorLockMain) {
            state.recolorMainColor = hex;
            syncMainColorToSets();
          }
          renderTargetColors();
          scheduleSaveSettings();
        }
        return;
      }
      if (ctx && ctx.type === "main") {
        state.recolorMainColor = hex;
        addColorToPoolIfMissing(hex);
        syncMainColorToSets();
        state.colorPickerContext = null;
        renderTargetColors();
        scheduleSaveSettings();
        return;
      }
      if (state.targetColors.length >= 12) {
        appendLog("[안내] 주 색상은 최대 12개까지 추가할 수 있습니다.");
        return;
      }
      state.targetColors.push(hex);
      if (state.paletteMode === "recolor") {
        if (!state.recolorMainColor) state.recolorMainColor = hex;
        if (state.recolorSets.length === 0) {
          state.recolorSets.push({ colors: [hex], mappingOffset: 0 });
        }
      }
      renderTargetColors();
      scheduleSaveSettings();
    },
    onUpdate: (idx, hex) => {
      const ctx = state.colorPickerContext;
      state.colorPickerContext = null;
      if (ctx && ctx.type === "main") {
        state.recolorMainColor = hex;
        addColorToPoolIfMissing(hex);
        syncMainColorToSets();
        renderTargetColors();
        scheduleSaveSettings();
        return;
      }
      if (ctx && ctx.type === "slot") {
        const s = state.recolorSets[ctx.setIdx];
        if (s && ctx.slotIdx < s.colors.length) {
          s.colors[ctx.slotIdx] = hex;
          addColorToPoolIfMissing(hex);
          if (ctx.slotIdx === 0 && state.recolorLockMain) {
            state.recolorMainColor = hex;
            syncMainColorToSets();
          }
          renderTargetColors();
          scheduleSaveSettings();
        }
        return;
      }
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
  const recolorVariants = activeSource === "palette" && state.paletteMode === "recolor" ? buildRecolorVariants() : [];
  const isRecolorJob = recolorVariants.length > 0;
  const effectiveCount = isRecolorJob
    ? recolorVariants.length
    : activeSource === "palette" && state.targetColors.length > 0
    ? state.targetColors.length
    : parseInt(els.countInput.value, 10) || 5;

  const req = customReq || {
    mode: state.mode,
    input_file: inputFile,
    output_dir: state.customOutputDir,
    prefix,
    profile: activeSource === "mood" ? els.profileSelect.value : "auto",
    market: activeSource === "mood" ? els.marketSelect.value : "",
    buyer: "",
    count: effectiveCount,
    extra_prompt: els.extraPrompt.value.trim(),
    reference_image_path: activeSource === "reference" ? state.referencePath : null,
    target_colors: activeSource === "palette" ? [...state.targetColors] : [],
    palette_mode: activeSource === "palette" ? state.paletteMode : "individual",
    recolor_variants: recolorVariants,
    color_intensity: state.colorIntensity,
    recolor_softness: state.recolorSoftness,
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
els.countInput.addEventListener("input", () => {
  if (state.paletteMode === "recolor" && state.targetColors.length >= 2) {
    renderRecolorRatioBar();
    scheduleLivePreview();
  }
});
els.countInput.addEventListener("change", () => {
  if (state.paletteMode === "recolor" && state.targetColors.length >= 2) {
    renderRecolorRatioBar();
    renderPaletteLivePreview();
  }
  scheduleSaveSettings();
});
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
  state.colorPickerContext = null;
  if (colorPicker) colorPicker.open();
});
els.btnClearColors.addEventListener("click", () => {
  state.targetColors = [];
  state.recolorSets = [];
  state.recolorMainColor = "";
  state.activeRecolorSetIdx = 0;
  renderTargetColors();
  scheduleSaveSettings();
});

if (els.paletteModeToggle) {
  els.paletteModeToggle.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextMode = btn.dataset.paletteMode;
      if (nextMode === state.paletteMode) return;
      state.paletteMode = nextMode;
      state.activeRecolorSetIdx = 0;
      state.livePreviewIdx = 0;
      renderTargetColors();
      scheduleSaveSettings();
    });
  });
}
if (els.recolorMainDropSlot) {
  els.recolorMainDropSlot.dataset.dropKind = "main";
  els.recolorMainDropSlot.addEventListener("click", () => {
    if (state._justFinishedDrag) return;
    if (!colorPicker) return;
    state.colorPickerContext = { type: "main" };
    colorPicker.open(state.recolorMainColor || null, state.recolorMainColor ? 0 : null);
  });
}
if (els.btnLockMainColor) {
  els.btnLockMainColor.addEventListener("click", () => {
    state.recolorLockMain = !state.recolorLockMain;
    if (state.recolorLockMain) {
      if (!state.recolorMainColor) {
        state.recolorMainColor = state.recolorSets[0]?.colors[0] || state.targetColors[0] || "";
      }
      syncMainColorToSets();
    }
    renderTargetColors();
    scheduleSaveSettings();
  });
}
if (els.btnAddRecolorSet) {
  els.btnAddRecolorSet.addEventListener("click", () => {
    if (state.recolorSets.length >= 12) {
      appendLog("[안내] 배색 시안은 최대 12개까지 추가할 수 있습니다.");
      return;
    }
    const initCols = state.recolorLockMain && state.recolorMainColor ? [state.recolorMainColor] : [];
    state.recolorSets.push({ colors: initCols, mappingOffset: 0 });
    state.activeRecolorSetIdx = state.recolorSets.length - 1;
    state.livePreviewIdx = state.activeRecolorSetIdx;
    renderTargetColors();
    scheduleSaveSettings();
  });
}
if (els.btnAutoCrossSets) {
  els.btnAutoCrossSets.addEventListener("click", () => {
    const main = state.recolorMainColor || state.targetColors[0];
    const subs = state.targetColors.filter((c) => !main || c.toUpperCase() !== main.toUpperCase());
    if (!main || subs.length < 2) {
      appendLog("[안내] 교차 조합을 만들려면 위 팔레트 보관함에 메인 외 서브 후보 색이 2개 이상 필요합니다.");
      return;
    }
    const existingKeys = new Set(state.recolorSets.map((s) => s.colors.map((c) => c.toUpperCase()).join(",")));
    const pairs = _combinations(subs, 2);
    let added = 0;
    for (const pair of pairs) {
      if (state.recolorSets.length >= 12 || added >= 3) break;
      const cols = [main, pair[0], pair[1]];
      const key = cols.map((c) => c.toUpperCase()).join(",");
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        state.recolorSets.push({ colors: cols, mappingOffset: 0 });
        added++;
      }
    }
    if (added === 0) {
      appendLog("[안내] 추가할 새로운 3색 교차 조합이 이미 모두 존재하거나 최대 12개에 도달했습니다.");
    } else {
      state.activeRecolorSetIdx = state.recolorSets.length - 1;
      state.livePreviewIdx = state.activeRecolorSetIdx;
      renderTargetColors();
      scheduleSaveSettings();
      appendLog(`[교차 조합] 새 3색 시안 ${added}개를 추가했습니다.`);
    }
  });
}
if (els.btnAutoRotateSet) {
  els.btnAutoRotateSet.addEventListener("click", () => {
    const base = state.recolorSets[state.activeRecolorSetIdx];
    if (!base || base.colors.length < 2) {
      appendLog("[안내] 역할 순환 시안을 만들려면 선택된 시안에 2색 이상 배치되어 있어야 합니다.");
      return;
    }
    state.recolorLockMain = false;
    const cols = [...base.colors];
    const k = cols.length;
    const existingKeys = new Set(state.recolorSets.map((s) => s.colors.map((c) => c.toUpperCase()).join(",")));
    let added = 0;
    for (let r = 1; r < k && state.recolorSets.length < 12; r++) {
      const rot = [...cols.slice(r), ...cols.slice(0, r)];
      const key = rot.map((c) => c.toUpperCase()).join(",");
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        state.recolorSets.push({ colors: rot, mappingOffset: base.mappingOffset || 0 });
        added++;
      }
    }
    renderTargetColors();
    scheduleSaveSettings();
    if (added > 0) {
      appendLog(`[역할 순환] 메인/서브/포인트가 순환된 시안 ${added}개를 추가했습니다 (메인 고정 OFF 전환).`);
    } else {
      appendLog("[안내] 이미 모든 역할 순환 시안이 추가되어 있습니다.");
    }
  });
}
if (els.recolorPresetBtns) {
  els.recolorPresetBtns.querySelectorAll("[data-ratio-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const activeSet = state.recolorSets[state.activeRecolorSetIdx] || state.recolorSets[0];
      const k = activeSet ? activeSet.colors.length : 3;
      if (k < 2) return;
      state.recolorRatiosByK[k] = defaultRatiosForK(k, btn.dataset.ratioPreset);
      renderRecolorRatioBar();
      renderPaletteLivePreview();
      scheduleSaveSettings();
    });
  });
}
if (els.btnShuffleMapping) {
  els.btnShuffleMapping.addEventListener("click", () => {
    const activeSet = state.recolorSets[state.activeRecolorSetIdx] || state.recolorSets[0];
    if (!activeSet || activeSet.colors.length < 2) return;
    activeSet.mappingOffset = ((activeSet.mappingOffset || 0) + 1) % activeSet.colors.length;
    renderRecolorRatioBar();
    renderPaletteLivePreview();
    scheduleSaveSettings();
  });
}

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
if (els.recolorSoftnessSlider) {
  els.recolorSoftnessSlider.addEventListener("input", () => {
    state.recolorSoftness = parseInt(els.recolorSoftnessSlider.value, 10) || 0;
    updateSoftnessDisplay();
    scheduleLivePreview();
  });
  els.recolorSoftnessSlider.addEventListener("change", () => {
    scheduleSaveSettings();
  });
}
if (els.btnResetSoftness) {
  els.btnResetSoftness.addEventListener("click", () => {
    state.recolorSoftness = 55;
    updateSoftnessDisplay();
    renderPaletteLivePreview();
    scheduleSaveSettings();
  });
}
els.chkPreserveLightGround.addEventListener("change", () => {
  state.origRecolorClustersCache = null;
  renderRecolorRatioBar();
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
