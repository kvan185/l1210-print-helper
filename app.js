import { TEXT } from "./app-text.js";
import { createBusyOverlayController, initStepCards, initThemeToggle } from "./ui-controller.js";

const {
  PAPER_SIZES,
  parsePageRange,
  getSheetDimensions,
  getLayoutGrid,
  buildDuplexPassPlan,
  shouldRotateSecondPassForLayout
} = window.PrintLogic;

const STORAGE_KEY = "l1210-print-helper:last-config";
const PRESETS = {
  "a4-duplex-color": {
    paperSize: "A4",
    copies: 1,
    pagesPerSheet: 1,
    orientation: "portrait",
    colorMode: "color",
    scale: "fit",
    subset: "all",
    duplexEdge: "short",
    printMode: "duplex",
    firstPassMode: "even"
  },
  "a4-single-color": {
    paperSize: "A4",
    copies: 1,
    pagesPerSheet: 1,
    orientation: "portrait",
    colorMode: "color",
    scale: "fit",
    subset: "all",
    duplexEdge: "short",
    printMode: "single",
    firstPassMode: "even"
  },
  "a4-single-mono": {
    paperSize: "A4",
    copies: 1,
    pagesPerSheet: 1,
    orientation: "portrait",
    colorMode: "mono",
    scale: "fit",
    subset: "all",
    duplexEdge: "short",
    printMode: "single",
    firstPassMode: "even"
  },
  "a4-duplex-mono": {
    paperSize: "A4",
    copies: 1,
    pagesPerSheet: 1,
    orientation: "portrait",
    colorMode: "mono",
    scale: "fit",
    subset: "all",
    duplexEdge: "short",
    printMode: "duplex",
    firstPassMode: "even"
  }
};
const DEFAULT_PAPER_SIZES = ["A4", "A5", "Letter", "Legal", "A3"];
const SHEET_MARGIN = 24;
const SLOT_GAP = 12;

const fileInput = document.getElementById("fileInput");
const dropzone = document.getElementById("dropzone");
const fileInfo = document.getElementById("fileInfo");
const printerSelect = document.getElementById("printerSelect");
const paperSizeSelect = document.getElementById("paperSizeSelect");
const copiesInput = document.getElementById("copiesInput");
const pagesPerSheetSelect = document.getElementById("pagesPerSheetSelect");
const scaleSelect = document.getElementById("scaleSelect");
const subsetSelect = document.getElementById("subsetSelect");
const duplexEdgeSelect = document.getElementById("duplexEdgeSelect");
const presetSelect = document.getElementById("presetSelect");
const applyPresetBtn = document.getElementById("applyPresetBtn");
const refreshPrintersBtn = document.getElementById("refreshPrintersBtn");
const pageRangeInput = document.getElementById("pageRange");
const statusEl = document.getElementById("status");
const downloadLink = document.getElementById("downloadLink");
const printBtn = document.getElementById("printBtn");
const prepareBtn = document.getElementById("prepareBtn");
const continueBtn = document.getElementById("continueBtn");
const planBox = document.getElementById("planBox");
const duplexOptions = document.getElementById("duplexOptions");
const firstPassMode = document.getElementById("firstPassMode");
const guideContent = document.getElementById("guideContent");
const viewerFileName = document.getElementById("viewerFileName");
const viewerPageMeta = document.getElementById("viewerPageMeta");
const thumbnailList = document.getElementById("thumbnailList");
const pageStage = document.getElementById("pageStage");
const zoomOutBtn = document.getElementById("zoomOutBtn");
const zoomFitBtn = document.getElementById("zoomFitBtn");
const zoomInBtn = document.getElementById("zoomInBtn");
const detailFileName = document.getElementById("detailFileName");
const detailPageMeta = document.getElementById("detailPageMeta");
const detailPageRange = document.getElementById("detailPageRange");
const detailPrinter = document.getElementById("detailPrinter");
const detailPaper = document.getElementById("detailPaper");
const detailLayout = document.getElementById("detailLayout");
const detailColor = document.getElementById("detailColor");
const detailCopies = document.getElementById("detailCopies");
const detailPass = document.getElementById("detailPass");
const splitterLeft = document.getElementById("splitterLeft");
const themeToggleBtn = document.getElementById("themeToggleBtn");
const themeToggleLabel = document.getElementById("themeToggleLabel");
const viewerBusyOverlay = document.getElementById("viewerBusyOverlay");
const busyTitle = document.getElementById("busyTitle");
const busyMessage = document.getElementById("busyMessage");
const toastViewport = document.getElementById("toastViewport");
const printModeInputs = Array.from(document.querySelectorAll('input[name="printMode"]'));
const orientationInputs = Array.from(document.querySelectorAll('input[name="paperOrientation"]'));
const colorModeInputs = Array.from(document.querySelectorAll('input[name="colorMode"]'));
const SUPPORTED_DOCUMENT_EXTENSIONS = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".docm",
  ".dot",
  ".dotx",
  ".rtf",
  ".txt",
  ".odt",
  ".ppt",
  ".pptx",
  ".pptm",
  ".pps",
  ".ppsx",
  ".odp",
  ".xls",
  ".xlsx",
  ".xlsm",
  ".csv",
  ".ods"
]);

let currentFile = null;
let currentBytes = null;
let currentPreviewUrl = null;
let pdfjsLibPromise = null;
let currentViewerTask = 0;
let viewerDoc = null;
let viewerPages = [];
let currentViewerLabel = "";
let currentViewerSizeLabel = "-";
let currentPdfName = "";
let activeViewerPage = 1;
let manualPageSelectionUntil = 0;
let stagedPasses = [];
let currentPassIndex = -1;
let isPreparing = false;
let isPrinting = false;
let isLoadingPrinters = false;
let isResolvingFile = false;
let isWaitingForPdfPreview = false;
let availablePrinters = [];
let savedConfig = loadSavedConfig();
const busyOverlay = createBusyOverlayController(viewerBusyOverlay, busyTitle, busyMessage);
let initialFileLoadPromise = null;

function log(scope, message, details) {
  const timestamp = new Date().toISOString();
  if (details === undefined) {
    console.log(`[${timestamp}] [${scope}] ${message}`);
    return;
  }
  console.log(`[${timestamp}] [${scope}] ${message}`, details);
}

function loadSavedConfig() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function persistConfig() {
  const config = {
    printerName: printerSelect.value,
    paperSize: paperSizeSelect.value,
    copies: Number(copiesInput.value) || 1,
    pagesPerSheet: Number(pagesPerSheetSelect.value) || 1,
    scale: scaleSelect.value,
    subset: subsetSelect.value,
    duplexEdge: duplexEdgeSelect.value,
    pageRange: pageRangeInput.value,
    orientation: getSelectedOrientation(),
    colorMode: getSelectedColorMode(),
    printMode: getSelectedMode(),
    firstPassMode: firstPassMode.value
  };
  savedConfig = config;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.style.color = isError ? "#b42318" : "#667085";
  updateDetailPanel();
  updateGuide();
}

function revokePreviewUrl() {
  if (currentPreviewUrl) {
    URL.revokeObjectURL(currentPreviewUrl);
    currentPreviewUrl = null;
  }
}

function hasResolvedPdf() {
  return currentBytes instanceof ArrayBuffer && currentBytes.byteLength > 0;
}

async function ensurePdfJs() {
  if (!pdfjsLibPromise) {
    if (!Uint8Array.prototype.toHex) {
      Object.defineProperty(Uint8Array.prototype, "toHex", {
        value() {
          return Array.from(this, (byte) => byte.toString(16).padStart(2, "0")).join("");
        }
      });
    }
    pdfjsLibPromise = import("./node_modules/pdfjs-dist/legacy/build/pdf.mjs").then((module) => {
      module.GlobalWorkerOptions.workerSrc = "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs";
      return module;
    });
  }
  return pdfjsLibPromise;
}

function toPdfJsBytes(bytes) {
  if (bytes instanceof Uint8Array) {
    return new Uint8Array(bytes);
  }
  if (bytes instanceof ArrayBuffer) {
    return new Uint8Array(bytes.slice(0));
  }
  if (ArrayBuffer.isView(bytes)) {
    return new Uint8Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  }
  throw new Error(TEXT.pdfProcessFailed);
}

function setDownloadLink(blob, filename) {
  revokePreviewUrl();
  currentPreviewUrl = URL.createObjectURL(blob);
  downloadLink.href = currentPreviewUrl;
  downloadLink.download = filename;
  downloadLink.classList.remove("hidden");
}

function resetViewerSurface() {
  viewerDoc = null;
  viewerPages = [];
  activeViewerPage = 1;
  viewerFileName.textContent = TEXT.noFile;
  viewerPageMeta.textContent = TEXT.noPageData;
  detailPageMeta.textContent = TEXT.viewerPagePosition(0, 0);
  thumbnailList.innerHTML = "";
  pageStage.innerHTML = `<div class="emptyViewer">${TEXT.viewerEmptyGeneric || TEXT.viewerEmpty}</div>`;
  updateZoomControls();
}

function showWaitingForPdfSurface(fileLabel) {
  if (pageObserver) {
    pageObserver.disconnect();
  }
  viewerDoc = null;
  viewerPages = [];
  activeViewerPage = 1;
  currentViewerLabel = fileLabel || currentViewerLabel || TEXT.noFile;
  currentViewerSizeLabel = "-";
  viewerFileName.textContent = currentViewerLabel;
  detailFileName.textContent = currentViewerLabel;
  viewerPageMeta.textContent = TEXT.previewWaitingForPdfShort;
  detailPageMeta.textContent = TEXT.viewerPagePosition(0, 0);
  thumbnailList.innerHTML = `<div class="emptyViewer">${TEXT.viewerListWaitingForPdf}</div>`;
  pageStage.innerHTML = `<div class="emptyViewer">${TEXT.viewerWaitingForPdf}</div>`;
  updateDetailPanel();
  updateZoomControls();
}

function makeCanvas(viewport) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  return { canvas, context };
}

let currentViewerZoom = 1.0;
let pageObserver = null;
let toastIdCounter = 0;

function updateViewerZoomStyles() {
  pageStage.style.setProperty("--viewer-zoom", String(currentViewerZoom));
  pageStage.querySelectorAll(".pageCanvasWrap").forEach((wrap) => {
    const baseWidth = Number(wrap.dataset.baseWidth);
    if (baseWidth > 0) {
      wrap.style.width = `${Math.round(baseWidth * currentViewerZoom)}px`;
    }
  });
}

function updateZoomControls() {
  const hasDocument = Boolean(viewerDoc || isWaitingForPdfPreview);
  zoomOutBtn.disabled = !hasDocument || currentViewerZoom <= 0.2;
  zoomInBtn.disabled = !hasDocument || currentViewerZoom >= 3.0;
  zoomFitBtn.disabled = !hasDocument || currentViewerZoom === 1.0;
}

function handleZoom(delta) {
  if (delta < 0) {
    currentViewerZoom = Math.min(3.0, currentViewerZoom + 0.1);
  } else if (delta > 0) {
    currentViewerZoom = Math.max(0.2, currentViewerZoom - 0.1);
  } else {
    currentViewerZoom = 1.0;
  }
  updateViewerZoomStyles();
  updateZoomControls();
}

function showToast(title, message, tone = "success") {
  if (!toastViewport) {
    return;
  }
  const toast = document.createElement("div");
  toast.id = `toast-${++toastIdCounter}`;
  toast.className = "toast";
  toast.dataset.tone = tone;
  toast.innerHTML = `
    <div class="toastTitle">${title}</div>
    <div class="toastMessage">${message}</div>
  `;
  toastViewport.appendChild(toast);

  window.setTimeout(() => {
    toast.classList.add("is-hiding");
    window.setTimeout(() => {
      toast.remove();
    }, 160);
  }, 3200);
}

pageStage.addEventListener("wheel", (e) => {
  if (e.ctrlKey) {
    e.preventDefault();
    handleZoom(e.deltaY);
  }
});

zoomOutBtn.addEventListener("click", () => {
  handleZoom(1);
});

zoomFitBtn.addEventListener("click", () => {
  handleZoom(0);
});

zoomInBtn.addEventListener("click", () => {
  handleZoom(-1);
});

function syncActiveViewerPage(pageNumber, { scrollThumb = true } = {}) {
  if (!viewerDoc || !viewerPages.length) {
    return;
  }
  activeViewerPage = pageNumber;
  const item = viewerPages[pageNumber - 1];
  if (!item) {
    return;
  }
  viewerPages.forEach((pageItem) => {
    pageItem.element.classList.toggle("is-active", pageItem.pageNumber === pageNumber);
  });
  if (scrollThumb) {
    item.element.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  detailPageMeta.textContent = TEXT.viewerPagePosition(pageNumber, viewerDoc.numPages);
}

function scrollToViewerPage(pageNumber) {
  const targetWrap = pageStage.querySelector(`.pageCanvasWrap[data-page="${pageNumber}"]`);
  if (!targetWrap) {
    return;
  }
  const stageRect = pageStage.getBoundingClientRect();
  const targetRect = targetWrap.getBoundingClientRect();
  const top = pageStage.scrollTop + targetRect.top - stageRect.top;
  manualPageSelectionUntil = Date.now() + 500;
  pageStage.scrollTo({ top, behavior: "auto" });
  syncActiveViewerPage(pageNumber, { scrollThumb: false });
}

async function renderPageContent(pageNumber, container) {
  if (container.dataset.rendered === "true") return;
  container.dataset.rendered = "true";
  try {
    const page = await viewerDoc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 2.0 });
    const { canvas, context } = makeCanvas(viewport);
    container.innerHTML = "";
    container.appendChild(canvas);
    await page.render({ canvasContext: context, viewport }).promise;
  } catch (error) {
    console.error("Render error", error);
  }
}

async function renderViewerFromBytes(bytes, fileLabel, sizeLabel = "-") {
  const taskId = ++currentViewerTask;
  currentViewerLabel = fileLabel;
  currentViewerSizeLabel = sizeLabel;
  pageStage.scrollTop = 0;
  thumbnailList.scrollTop = 0;
  viewerFileName.textContent = fileLabel;
  detailFileName.textContent = fileLabel;
  viewerPageMeta.textContent = TEXT.loadingViewerPages;
  detailPageMeta.textContent = TEXT.loadingViewerMeta;
  thumbnailList.innerHTML = `<div class="emptyViewer">${TEXT.loadingThumbnails}</div>`;
  pageStage.innerHTML = `<div class="emptyViewer">${TEXT.loadingPagePreview}</div>`;
  busyOverlay.show();

  try {
    const pdfjsLib = await ensurePdfJs();
    const loadingTask = pdfjsLib.getDocument({
      data: toPdfJsBytes(bytes),
      disableAutoFetch: true,
      disableStream: true,
      isEvalSupported: false
    });
    const pdfDocument = await loadingTask.promise;
    if (taskId !== currentViewerTask) {
      return;
    }

    viewerDoc = pdfDocument;
    viewerPages = [];
    activeViewerPage = 1;
    viewerPageMeta.textContent = TEXT.viewerPageCount(pdfDocument.numPages);
    thumbnailList.innerHTML = "";
    pageStage.innerHTML = `<div class="emptyViewer">${TEXT.loadingPagePreview}</div>`;
    const pageSizes = [];

    for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
      if (taskId !== currentViewerTask) {
        return;
      }
      const page = await pdfDocument.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      pageSizes[pageNumber] = {
        width: baseViewport.width,
        height: baseViewport.height
      };
      const thumbnailMaxWidth = 96;
      const thumbnailMaxHeight = 140;
      const thumbnailScale = Math.min(
        thumbnailMaxWidth / baseViewport.width,
        thumbnailMaxHeight / baseViewport.height
      );
      const viewport = page.getViewport({ scale: thumbnailScale });
      const { canvas, context } = makeCanvas(viewport);
      const element = document.createElement("div");
      element.role = "button";
      element.tabIndex = 0;
      element.className = "thumbnailItem";
      element.innerHTML = `
        <div class="thumbnailCanvasWrap"></div>
        <div class="thumbnailMeta">${pageNumber}</div>
      `;
      element.querySelector(".thumbnailCanvasWrap").appendChild(canvas);
      element.addEventListener("click", () => {
        scrollToViewerPage(pageNumber);
      });
      thumbnailList.appendChild(element);
      viewerPages.push({ pageNumber, element });
      await page.render({ canvasContext: context, viewport }).promise;
    }

    pageStage.innerHTML = "";
    if (pageObserver) pageObserver.disconnect();
    pageObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const pNum = Number(entry.target.dataset.page);
          renderPageContent(pNum, entry.target);
          if (entry.intersectionRatio >= 0.5 && Date.now() > manualPageSelectionUntil) {
            syncActiveViewerPage(pNum, { scrollThumb: true });
          }
        }
      });
    }, { root: pageStage, rootMargin: "200px 0px", threshold: [0.1, 0.51] });

    for (let i = 1; i <= pdfDocument.numPages; i++) {
      const wrap = document.createElement("div");
      wrap.className = "pageCanvasWrap";
      wrap.dataset.page = i;
      const pageSize = pageSizes[i];
      if (pageSize) {
        wrap.dataset.baseWidth = String(pageSize.width);
        wrap.style.aspectRatio = `${pageSize.width} / ${pageSize.height}`;
      }
      pageStage.appendChild(wrap);
      pageObserver.observe(wrap);
    }

    const firstWrap = pageStage.querySelector('.pageCanvasWrap[data-page="1"]');
    if (firstWrap) {
      await renderPageContent(1, firstWrap);
      syncActiveViewerPage(1, { scrollThumb: false });
    }

    currentViewerZoom = 1.0;
    updateViewerZoomStyles();
    updateZoomControls();
    updateDetailPanel();
  } catch (error) {
    if (taskId !== currentViewerTask) {
      return;
    }
    thumbnailList.innerHTML = "";
    pageStage.innerHTML = `<div class="emptyViewer">${TEXT.viewerError}</div>`;
    throw normalizePdfError(error);
  } finally {
    if (taskId === currentViewerTask) {
      busyOverlay.hide();
    }
  }
}

function setCheckedValue(inputs, value, fallback) {
  const target = inputs.find((input) => input.value === value) || inputs.find((input) => input.value === fallback);
  if (target) {
    target.checked = true;
  }
}

function getSelectedOrientation() {
  return orientationInputs.find((input) => input.checked)?.value === "landscape" ? "landscape" : "portrait";
}

function getSelectedColorMode() {
  return colorModeInputs.find((input) => input.checked)?.value === "mono" ? "mono" : "color";
}

function getSelectedMode() {
  return printModeInputs.find((input) => input.checked)?.value || "single";
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatMegabytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "-";
  }
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function getFileExtension(fileName) {
  const match = /\.([^.]+)$/.exec(String(fileName || "").trim());
  return match ? `.${match[1].toLowerCase()}` : "";
}

function getInputFileName(fileLike) {
  if (!fileLike || typeof fileLike !== "object") {
    return "";
  }
  if (typeof fileLike.name === "string" && fileLike.name.trim()) {
    return fileLike.name.trim();
  }
  if (typeof fileLike.fileName === "string" && fileLike.fileName.trim()) {
    return fileLike.fileName.trim();
  }
  if (typeof fileLike.path === "string" && fileLike.path.trim()) {
    return fileLike.path.trim().split(/[\\/]/).pop() || "";
  }
  return "";
}

function getInputFileSize(fileLike) {
  if (!fileLike || typeof fileLike !== "object") {
    return 0;
  }
  if (Number.isFinite(fileLike.size)) {
    return fileLike.size;
  }
  if (fileLike.buffer instanceof ArrayBuffer) {
    return fileLike.buffer.byteLength;
  }
  if (ArrayBuffer.isView(fileLike.buffer)) {
    return fileLike.buffer.byteLength;
  }
  return 0;
}

function isPdfFile(file) {
  if (!file) {
    return false;
  }
  return file.type === "application/pdf" || getFileExtension(getInputFileName(file)) === ".pdf";
}

function isSupportedInputFile(file) {
  return SUPPORTED_DOCUMENT_EXTENSIONS.has(getFileExtension(getInputFileName(file)));
}

async function readInputFileBuffer(file) {
  if (!file) {
    throw new Error(TEXT.loadingFileBytesGeneric || TEXT.loadingFileBytes);
  }
  if (file.buffer instanceof ArrayBuffer) {
    return file.buffer.slice(0);
  }
  if (ArrayBuffer.isView(file.buffer)) {
    return file.buffer.buffer.slice(file.buffer.byteOffset, file.buffer.byteOffset + file.buffer.byteLength);
  }
  if (typeof file.arrayBuffer === "function") {
    return file.arrayBuffer();
  }
  throw new Error(TEXT.loadingFileBytesGeneric || TEXT.loadingFileBytes);
}

function getPrintLayoutSettings() {
  const copies = Number(copiesInput.value);
  const pagesPerSheet = Number(pagesPerSheetSelect.value);
  return {
    paperSize: paperSizeSelect.value || "A4",
    orientation: getSelectedOrientation(),
    monochrome: getSelectedColorMode() === "mono",
    copies: Number.isFinite(copies) && copies > 0 ? Math.floor(copies) : 1,
    pagesPerSheet: [1, 2, 4, 8, 16].includes(pagesPerSheet) ? pagesPerSheet : 1,
    scale: ["fit", "shrink", "noscale"].includes(scaleSelect.value) ? scaleSelect.value : "fit",
    subset: ["odd", "even"].includes(subsetSelect.value) ? subsetSelect.value : "all",
    duplexEdge: duplexEdgeSelect.value === "short" ? "short" : "long"
  };
}

function normalizePdfError(error) {
  const message = String(error?.message || error || "");
  const lower = message.toLowerCase();
  if (lower.includes("password") || lower.includes("encrypted")) {
    return new Error(TEXT.encryptedPdf);
  }
  if (lower.includes("parse") || lower.includes("invalid pdf") || lower.includes("no pdf header")) {
    return new Error(TEXT.invalidPdf);
  }
  return error instanceof Error ? error : new Error(TEXT.pdfProcessFailed);
}

function updateActionState() {
  const hasPreparedPass = currentPassIndex >= 0 && Boolean(stagedPasses[currentPassIndex]);
  const hasNextPass = currentPassIndex >= 0 && currentPassIndex < stagedPasses.length - 1;
  const isBusy = isPreparing || isPrinting || isLoadingPrinters;
  const canPrepare = Boolean(currentFile) && hasResolvedPdf() && !isResolvingFile;

  fileInput.disabled = isPreparing || isPrinting || isResolvingFile;
  printerSelect.disabled = isBusy || !printerSelect.options.length || !printerSelect.value;
  paperSizeSelect.disabled = isBusy;
  copiesInput.disabled = isBusy;
  pagesPerSheetSelect.disabled = isBusy;
  scaleSelect.disabled = isBusy;
  subsetSelect.disabled = isBusy;
  duplexEdgeSelect.disabled = isBusy;
  presetSelect.disabled = isBusy;
  applyPresetBtn.disabled = isBusy;
  pageRangeInput.disabled = isBusy;
  firstPassMode.disabled = isBusy;
  refreshPrintersBtn.disabled = isBusy;
  prepareBtn.disabled = isBusy || !canPrepare;
  printBtn.disabled = isBusy || isResolvingFile || !hasPreparedPass || !printerSelect.value;
  continueBtn.disabled = isBusy || isResolvingFile || !hasNextPass;

  printModeInputs.forEach((input) => { input.disabled = isBusy; });
  orientationInputs.forEach((input) => { input.disabled = isBusy; });
  colorModeInputs.forEach((input) => { input.disabled = isBusy; });
  updateDetailPanel();
  updateZoomControls();
}

function resetPreparedState() {
  stagedPasses = [];
  currentPassIndex = -1;
  continueBtn.classList.add("hidden");
  continueBtn.textContent = TEXT.continueReady;
  planBox.classList.add("hidden");
  planBox.innerHTML = "";
  updateActionState();
}

function updateModeVisibility() {
  duplexOptions.classList.toggle("hidden", getSelectedMode() !== "duplex");
  updateDetailPanel();
}

function updateGuide() {
  const mode = getSelectedMode();
  const settings = getPrintLayoutSettings();
  const printerName = printerSelect.value || TEXT.selectedPrinterFallback;
  
  const iconFlipLong = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v16H4z"/><path d="M4 12h16"/><path d="M12 4v16"/><path d="M9 9l3-3 3 3"/><path d="M9 15l3 3 3-3"/></svg>`;
  const iconFlipShort = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v16H4z"/><path d="M4 12h16"/><path d="M12 4v16"/><path d="M15 9l3 3-3 3"/><path d="M9 9l-3 3 3 3"/></svg>`;
  const flipIcon = settings.duplexEdge === "short" ? iconFlipShort : iconFlipLong;
  
  if (mode === "single") {
    guideContent.innerHTML = `
      <div class="guideStepper">
        <div class="guideStep" data-step="1">
          Xử lý file rồi <strong>kiểm tra preview</strong> trước khi in.
        </div>
        <div class="guideStep" data-step="2">
          Gửi lệnh in đến <strong>${printerName}</strong> với <strong>${settings.copies}</strong> bản.
        </div>
        <div class="guideStep" data-step="3">
          Lưu ý: Ứng dụng chỉ gửi <strong>${settings.subset === "all" ? "tất cả trang" : settings.subset === "odd" ? "trang lẻ" : "trang chẵn"}</strong>.
        </div>
      </div>
    `;
    return;
  }
  
  const isOddFirst = firstPassMode.value === "odd";
  guideContent.innerHTML = `
    <div class="guideStepper">
      <div class="guideStep" data-step="1">
        <strong>In lượt 1:</strong> Gửi in các trang ${isOddFirst ? "lẻ" : "chẵn"} trước và chờ máy in chạy xong.
      </div>
      <div class="guideStep" data-step="2">
        <strong>Lấy giấy ra:</strong> Rút toàn bộ tệp giấy ra khỏi khay ra. <em>Chú ý: Giữ nguyên thứ tự và chiều xếp giấy.</em>
      </div>
      <div class="guideStep" data-step="3">
        <strong>Đảo giấy:</strong> Lật tệp giấy theo <strong>cạnh ${settings.duplexEdge === "short" ? "ngắn" : "dài"}</strong> rồi đặt lại vào khay nạp giấy.
        <div class="guideStepIcon">${flipIcon}</div>
      </div>
      <div class="guideStep" data-step="4">
        <strong>In lượt 2:</strong> Bấm "Mở lượt tiếp theo", kiểm tra kỹ rồi bấm In.
      </div>
    </div>
  `;
}

function describeCurrentPass() {
  const pass = stagedPasses[currentPassIndex];
  if (!pass) {
    return TEXT.currentPassFallback;
  }
  const prefix = stagedPasses.length === 1 ? TEXT.currentPassLabel : `Lượt ${currentPassIndex + 1}/${stagedPasses.length}`;
  return `${prefix}: ${pass.description}. Tệp ${pass.fileLabel}, gồm ${pass.pageCount} tờ đã dàn trang.`;
}

function updateDetailPanel() {
  const settings = getPrintLayoutSettings();
  const selectedName = currentViewerLabel || getInputFileName(currentFile) || TEXT.noFile;
  detailFileName.textContent = selectedName;
  viewerFileName.textContent = selectedName;
  detailPageRange.textContent = pageRangeInput.value.trim() || TEXT.allPages;
  detailPrinter.textContent = printerSelect.value || TEXT.noPrinterSelected;
  detailPaper.textContent = `${settings.paperSize} | ${settings.orientation === "landscape" ? TEXT.landscape : TEXT.portrait}`;
  detailLayout.textContent = `${settings.pagesPerSheet} trang / tờ | scale ${settings.scale} | subset ${
    settings.subset === "all" ? TEXT.allSubset : settings.subset === "odd" ? TEXT.oddSubset : TEXT.evenSubset
  }`;
  detailColor.textContent = `${settings.monochrome ? TEXT.mono : TEXT.color} | ${currentViewerSizeLabel}`;
  detailCopies.textContent = `${settings.copies} ${TEXT.copies}`;
  detailPass.textContent = describeCurrentPass();
  if (viewerDoc) {
    viewerPageMeta.textContent = TEXT.viewerPageCount(viewerDoc.numPages);
    detailPageMeta.textContent = TEXT.viewerPagePosition(activeViewerPage, viewerDoc.numPages);
  } else if (isWaitingForPdfPreview) {
    viewerPageMeta.textContent = TEXT.previewWaitingForPdfShort;
    detailPageMeta.textContent = TEXT.viewerPagePosition(0, 0);
  } else {
    viewerPageMeta.textContent = TEXT.noPageData;
    detailPageMeta.textContent = TEXT.viewerPagePosition(0, 0);
  }
}

function updateLayoutFromLeftSplitter(pointerX) {
  const layoutRect = document.querySelector(".layout").getBoundingClientRect();
  const relativeX = pointerX - layoutRect.left;
  const totalWidth = layoutRect.width;
  const leftPercent = clamp((relativeX / totalWidth) * 100, 22, 52);
  document.documentElement.style.setProperty("--pane-left", `${leftPercent}%`);
}

function attachSplitter(splitter, onMove) {
  splitter.addEventListener("pointerdown", (event) => {
    if (window.innerWidth <= 980) {
      return;
    }
    event.preventDefault();
    splitter.classList.add("is-active");
    splitter.setPointerCapture(event.pointerId);
    const handleMove = (moveEvent) => {
      onMove(moveEvent.clientX);
    };
    const handleUp = () => {
      splitter.classList.remove("is-active");
      splitter.removeEventListener("pointermove", handleMove);
      splitter.removeEventListener("pointerup", handleUp);
      splitter.removeEventListener("pointercancel", handleUp);
    };
    splitter.addEventListener("pointermove", handleMove);
    splitter.addEventListener("pointerup", handleUp);
    splitter.addEventListener("pointercancel", handleUp);
  });
}

function normalizeName(name) {
  return (name || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function findPreferredPrinter(printers) {
  const preferred = printers.find((printer) => normalizeName(printer.name).includes("epson l1210"));
  if (preferred) {
    return preferred.name;
  }
  const defaultPrinter = printers.find((printer) => printer.isDefault);
  if (defaultPrinter) {
    return defaultPrinter.name;
  }
  return printers[0]?.name || "";
}

function getSelectedPrinter() {
  return availablePrinters.find((printer) => printer.name === printerSelect.value) || null;
}

function getSupportedPaperSizes(printer) {
  const sizes = new Set(DEFAULT_PAPER_SIZES);
  (printer?.paperSizes || []).forEach((size) => {
    const normalized = String(size || "").trim();
    if (normalized && PAPER_SIZES[normalized]) {
      sizes.add(normalized);
    }
  });
  return Array.from(sizes);
}

function updatePaperSizeOptions() {
  const previousValue = paperSizeSelect.value || savedConfig.paperSize;
  const printer = getSelectedPrinter();
  const sizes = getSupportedPaperSizes(printer);
  paperSizeSelect.innerHTML = "";
  sizes.forEach((size) => {
    const option = document.createElement("option");
    option.value = size;
    option.textContent = printer?.paperSizes?.includes(size) ? `${size} (${TEXT.supportedPaper})` : size;
    paperSizeSelect.appendChild(option);
  });
  paperSizeSelect.value = sizes.includes(previousValue) ? previousValue : (sizes.includes("A4") ? "A4" : sizes[0]);
}

function setPrinterOptions(printers) {
  const previousValue = printerSelect.value || savedConfig.printerName;
  printerSelect.innerHTML = "";
  if (!printers.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = TEXT.noPrinters;
    printerSelect.appendChild(option);
    printerSelect.disabled = true;
    updatePaperSizeOptions();
    updateActionState();
    return;
  }
  printers.forEach((printer) => {
    const option = document.createElement("option");
    option.value = printer.name;
    option.textContent = printer.isDefault ? `${printer.name} (mac dinh)` : printer.name;
    printerSelect.appendChild(option);
  });
  const hasPreviousValue = printers.some((printer) => printer.name === previousValue);
  printerSelect.value = hasPreviousValue ? previousValue : findPreferredPrinter(printers);
  updatePaperSizeOptions();
  updateActionState();
  updateDetailPanel();
}

function applyConfig(config, shouldPersist = true) {
  if (config.paperSize) { paperSizeSelect.value = config.paperSize; }
  if (config.copies) { copiesInput.value = String(config.copies); }
  if (config.pagesPerSheet) { pagesPerSheetSelect.value = String(config.pagesPerSheet); }
  if (config.scale) { scaleSelect.value = config.scale; }
  if (config.subset) { subsetSelect.value = config.subset; }
  if (config.duplexEdge) { duplexEdgeSelect.value = config.duplexEdge; }
  if (typeof config.pageRange === "string") { pageRangeInput.value = config.pageRange; }
  if (config.firstPassMode) { firstPassMode.value = config.firstPassMode; }
  setCheckedValue(printModeInputs, config.printMode, "single");
  setCheckedValue(orientationInputs, config.orientation, "portrait");
  setCheckedValue(colorModeInputs, config.colorMode, "color");
  updateModeVisibility();
  updateDetailPanel();
  if (shouldPersist) {
    persistConfig();
  }
}

function applyPreset(presetKey) {
  const preset = PRESETS[presetKey];
  if (!preset) {
    setStatus(TEXT.choosePreset, true);
    return;
  }
  applyConfig(preset, true);
  resetPreparedState();
  setStatus(TEXT.applyPreset(presetSelect.options[presetSelect.selectedIndex].textContent));
}

async function loadPrinters() {
  if (isLoadingPrinters) {
    return;
  }
  isLoadingPrinters = true;
  updateActionState();
  try {
    if (!window.desktopApi) {
      throw new Error(TEXT.openElectron);
    }
    setStatus(TEXT.loadingPrinters);
    availablePrinters = await window.desktopApi.listPrinters();
    setPrinterOptions(availablePrinters);
    log("printers", "Loaded printers in renderer", {
      count: availablePrinters.length,
      selectedPrinter: printerSelect.value || null
    });
    if (availablePrinters.length) {
      setStatus(TEXT.printersLoaded(availablePrinters.length));
    } else {
      setStatus(TEXT.noPrintersWindows, true);
    }
  } catch (error) {
    setStatus(error.message || TEXT.loadPrintersFailed, true);
  } finally {
    isLoadingPrinters = false;
    updateActionState();
  }
}

async function getCurrentBytes() {
  if (!currentFile) {
    throw new Error(TEXT.loadingFileBytesGeneric || TEXT.loadingFileBytes);
  }
  if (!window.PDFLib) {
    throw new Error(TEXT.missingPdfLib);
  }
  if (currentFile.size > 100 * 1024 * 1024) {
    throw new Error(TEXT.oversizedPdf);
  }
  if (!currentBytes) {
    currentBytes = await currentFile.arrayBuffer();
    log("pdf", "Loaded PDF bytes from selected file", {
      fileName: currentPdfName || currentFile.name,
      bytes: currentBytes.byteLength
    });
  }
  return currentBytes;
}

async function loadPdf(bytesOverride = null) {
  const bytes = bytesOverride || await getCurrentBytes();
  return window.PDFLib.PDFDocument.load(bytes);
}

async function applyPdfDefaults(bytes) {
  const pdfDoc = await loadPdf(bytes);
  const totalPages = pdfDoc.getPageCount();
  pageRangeInput.value = totalPages > 0 ? `1-${totalPages}` : "";
  firstPassMode.value = "even";
  duplexEdgeSelect.value = "short";

  const firstPage = totalPages > 0 ? pdfDoc.getPage(0) : null;
  if (firstPage) {
    let { width, height } = firstPage.getSize();
    const angle = Math.abs(firstPage.getRotation().angle || 0) % 180;
    if (angle === 90) {
      [width, height] = [height, width];
    }
    setCheckedValue(orientationInputs, width > height ? "landscape" : "portrait", "portrait");
  }
  updateDetailPanel();
}

function fitIntoBox(sourceWidth, sourceHeight, maxWidth, maxHeight) {
  const scale = Math.min(maxWidth / sourceWidth, maxHeight / sourceHeight);
  return { width: sourceWidth * scale, height: sourceHeight * scale };
}

async function buildPrintableDocument(sourcePdf, selectedPages, layoutSettings) {
  const out = await window.PDFLib.PDFDocument.create();
  const sourcePageObjects = selectedPages.map((pageIndex) => sourcePdf.getPage(pageIndex));
  const embeddedPages = sourcePageObjects.length ? await out.embedPages(sourcePageObjects) : [];
  const { width: sheetWidth, height: sheetHeight } = getSheetDimensions(layoutSettings.paperSize, layoutSettings.orientation);
  const { columns, rows } = getLayoutGrid(layoutSettings.pagesPerSheet, layoutSettings.orientation);
  const drawableWidth = sheetWidth - SHEET_MARGIN * 2;
  const drawableHeight = sheetHeight - SHEET_MARGIN * 2;
  const slotWidth = (drawableWidth - SLOT_GAP * (columns - 1)) / columns;
  const slotHeight = (drawableHeight - SLOT_GAP * (rows - 1)) / rows;

  for (let startIndex = 0; startIndex < embeddedPages.length; startIndex += layoutSettings.pagesPerSheet) {
    const sheet = out.addPage([sheetWidth, sheetHeight]);
    const chunk = embeddedPages.slice(startIndex, startIndex + layoutSettings.pagesPerSheet);
    chunk.forEach((embeddedPage, slotIndex) => {
      const column = slotIndex % columns;
      const row = Math.floor(slotIndex / columns);
      const fit = fitIntoBox(embeddedPage.width, embeddedPage.height, slotWidth, slotHeight);
      const cellX = SHEET_MARGIN + column * (slotWidth + SLOT_GAP);
      const cellTop = sheetHeight - SHEET_MARGIN - row * (slotHeight + SLOT_GAP);
      const x = cellX + (slotWidth - fit.width) / 2;
      const y = cellTop - slotHeight + (slotHeight - fit.height) / 2;
      sheet.drawPage(embeddedPage, { x, y, width: fit.width, height: fit.height });
    });
  }
  return out;
}

async function savePdfDocument(pdfDoc, fileLabel) {
  const bytes = await pdfDoc.save();
  const blob = new Blob([bytes], { type: "application/pdf" });
  return {
    fileLabel,
    pageCount: pdfDoc.getPageCount(),
    blob,
    buffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  };
}

async function buildPassFromDocument(pdfDoc, pageIndexes, fileLabel, description) {
  if (!pageIndexes.length) return null;
  if (!pageIndexes.some((idx) => idx >= 0)) return null;
  
  const out = await window.PDFLib.PDFDocument.create();
  const validIndexes = [...new Set(pageIndexes.filter(i => i >= 0))];
  const copiedPages = validIndexes.length ? await out.copyPages(pdfDoc, validIndexes) : [];
  
  const pageMap = new Map();
  validIndexes.forEach((idx, i) => pageMap.set(idx, copiedPages[i]));
  
  let defaultWidth = 595.28, defaultHeight = 841.89;
  if (copiedPages.length > 0) {
    const size = copiedPages[0].getSize();
    defaultWidth = size.width;
    defaultHeight = size.height;
  }

  for (const idx of pageIndexes) {
    if (idx >= 0) {
      out.addPage(pageMap.get(idx));
    } else {
      const blankPage = out.addPage([defaultWidth, defaultHeight]);
      // Draw a tiny but non-zero printable mark so Windows drivers won't drop the sheet.
      blankPage.drawRectangle({
        x: (defaultWidth / 2) - 1,
        y: (defaultHeight / 2) - 1,
        width: 2,
        height: 2,
        color: window.PDFLib.rgb(0.96, 0.96, 0.96)
      });
      blankPage.drawRectangle({
        x: 6,
        y: 6,
        width: 1,
        height: 1,
        color: window.PDFLib.rgb(0.96, 0.96, 0.96)
      });
    }
  }

  const saved = await savePdfDocument(out, fileLabel);
  return { ...saved, description: typeof description === "function" ? description(saved) : description };
}

async function rotateSecondPassForLongEdge(pass) {
  const pdfDoc = await window.PDFLib.PDFDocument.load(pass.buffer);
  const pages = pdfDoc.getPages();
  pages.forEach((page) => {
    const currentAngle = page.getRotation().angle || 0;
    page.setRotation(window.PDFLib.degrees((currentAngle + 180) % 360));
  });
  const saved = await savePdfDocument(pdfDoc, pass.fileLabel);
  return {
    ...saved,
    description: pass.description
  };
}

async function buildSinglePassPlan(printablePdf, baseName) {
  const pass = await savePdfDocument(printablePdf, `${baseName}-san-sang-in.pdf`);
  return [{ ...pass, description: TEXT.currentPlanSingle }];
}

async function buildDuplexPlan(printablePdf, baseName, firstPassChoice, layoutSettings) {
  const plan = buildDuplexPassPlan(printablePdf.getPageCount(), firstPassChoice);
  const passes = [];
  const firstPass = await buildPassFromDocument(
    printablePdf,
    plan.firstIndexes,
    `${baseName}-${plan.oddFirst ? "luot-1-to-le" : "luot-1-to-chan"}.pdf`,
    plan.oddFirst ? TEXT.firstOdd : TEXT.firstEven
  );
  if (firstPass) { passes.push(firstPass); }
  let secondPass = await buildPassFromDocument(
    printablePdf,
    plan.secondIndexes,
    `${baseName}-${plan.oddFirst ? "luot-2-to-chan" : "luot-2-to-le"}.pdf`,
    plan.oddFirst ? TEXT.secondEven : TEXT.secondOdd
  );
  if (secondPass && shouldRotateSecondPassForLayout(layoutSettings.pagesPerSheet, layoutSettings.duplexEdge)) {
    secondPass = await rotateSecondPassForLongEdge(secondPass);
  }
  if (secondPass) { passes.push(secondPass); }
  return passes;
}

function renderPlan() {
  if (!stagedPasses.length) {
    planBox.classList.add("hidden");
    planBox.innerHTML = "";
    return;
  }
  const lines = stagedPasses
    .map((pass, index) => {
      const label = stagedPasses.length === 1 ? "Lượt in duy nhất" : `Lượt ${index + 1} / ${stagedPasses.length}`;
      const activeClass = index === currentPassIndex ? "plan-active" : "";
      const statusIcon = index < currentPassIndex ? "✅" : index === currentPassIndex ? "🔄" : "⏳";
      return `<div class="planPass ${activeClass}">
        <strong>${statusIcon} ${label}:</strong> ${pass.description} <br>
        <small style="color:var(--muted)">📄 Số tờ: ${pass.pageCount} tờ</small>
      </div>`;
    })
    .join("");
  const settings = getPrintLayoutSettings();
  const summary = `<div class="plan-note" style="margin-top:12px; font-size:0.85rem">⚙️ <strong>Cấu hình:</strong> ${settings.paperSize} ${settings.orientation === "landscape" ? "ngang" : "đứng"}, ${settings.pagesPerSheet} trang/tờ, ${settings.copies} bản.</div>`;
  planBox.innerHTML = lines + summary;
  planBox.classList.remove("hidden");
}

function openPass(index) {
  const pass = stagedPasses[index];
  if (!pass) {
    return;
  }
  currentPassIndex = index;
  setDownloadLink(pass.blob, pass.fileLabel);
  renderViewerFromBytes(pass.buffer, pass.fileLabel, formatMegabytes(pass.buffer.byteLength)).catch((error) => {
    setStatus(error.message || TEXT.pdfProcessFailed, true);
  });
  renderPlan();
  continueBtn.classList.toggle("hidden", index >= stagedPasses.length - 1);
  log("plan", "Opened prepared pass", { index, fileLabel: pass.fileLabel, pageCount: pass.pageCount });
  setStatus(TEXT.passReady(pass.description));
  updateActionState();
}

async function printCurrentPass() {
  if (isPrinting) {
    return;
  }
  isPrinting = true;
  updateActionState();
  try {
    if (!window.desktopApi) {
      throw new Error(TEXT.directPrintOnly);
    }
    if (currentPassIndex < 0 || !stagedPasses[currentPassIndex]) {
      throw new Error(TEXT.noPreparedPass);
    }
    if (!printerSelect.value) {
      throw new Error(TEXT.choosePrinter);
    }
    const pass = stagedPasses[currentPassIndex];
    const layoutSettings = getPrintLayoutSettings();
    log("print", "Sending pass to main process", {
      printerName: printerSelect.value,
      fileLabel: pass.fileLabel,
      sheetCount: pass.pageCount,
      layoutSettings
    });
    setStatus(TEXT.sendingPass(pass.description, printerSelect.value));
    await window.desktopApi.printPdf({
      printerName: printerSelect.value,
      buffer: pass.buffer,
      fileName: pass.fileLabel,
      printOptions: {
        paperSize: layoutSettings.paperSize,
        orientation: layoutSettings.orientation,
        monochrome: layoutSettings.monochrome,
        copies: layoutSettings.copies,
        scale: layoutSettings.scale,
        subset: "all",
        duplexEdge: layoutSettings.duplexEdge
      }
    });
    if (currentPassIndex < stagedPasses.length - 1) {
      continueBtn.classList.remove("hidden");
      setStatus(TEXT.printedCurrent);
      showToast("Da gui lenh in", `Da gui ${pass.description.toLowerCase()} den ${printerSelect.value}.`, "success");
    } else {
      continueBtn.classList.add("hidden");
      setStatus(TEXT.printedSuccess);
      showToast("Da gui lenh in", `Da gui ${pass.description.toLowerCase()} den ${printerSelect.value}.`, "success");
    }
  } catch (error) {
    setStatus(error.message || TEXT.printFailed, true);
    showToast("In that bai", error.message || TEXT.printFailed, "error");
  } finally {
    isPrinting = false;
    updateActionState();
  }
}

function resetCurrentPreview() {
  revokePreviewUrl();
  downloadLink.classList.add("hidden");
  currentViewerLabel = "";
  currentViewerSizeLabel = "-";
  currentPdfName = "";
  currentViewerTask += 1;
  resetViewerSurface();
  updateDetailPanel();
}

function setWindowDragState(isActive) {
  document.body.classList.toggle("app-dragover", isActive);
}

function clearDropzoneState() {
  dropzone.classList.remove("is-dragover");
  setWindowDragState(false);
}

async function resolveSelectedFileToPdf(file) {
  if (!file) {
    throw new Error(TEXT.loadingFileBytesGeneric || TEXT.loadingFileBytes);
  }

  const inputName = getInputFileName(file);
  const inputSize = getInputFileSize(file);

  if (isPdfFile(file)) {
    const bytes = await readInputFileBuffer(file);
    return {
      bytes: bytes.slice(0),
      pdfName: inputName,
      sizeLabel: formatMegabytes(inputSize),
      infoLabel: `${inputName} - ${(inputSize / 1024 / 1024).toFixed(2)} MB`,
      loadedMessage: TEXT.fileLoaded
    };
  }

  if (!isSupportedInputFile(file)) {
    throw new Error(TEXT.unsupportedFile || TEXT.nonPdf);
  }

  if (!window.desktopApi?.convertDocumentToPdf) {
    throw new Error(TEXT.openElectron);
  }

  const sourcePath = typeof file.path === "string" ? file.path.trim() : "";
  const sourceBuffer = await readInputFileBuffer(file);
  if (!sourcePath) {
    log("file", "Selected document has no direct file path, falling back to uploaded bytes", {
      fileName: inputName,
      bytes: sourceBuffer.byteLength
    });
  }

  const converted = await window.desktopApi.convertDocumentToPdf({
    sourcePath,
    buffer: sourceBuffer,
    fileName: inputName
  });
  const bytes = converted?.buffer;
  if (!(bytes instanceof ArrayBuffer)) {
    throw new Error(TEXT.convertDocumentFailed);
  }

  const pdfName = typeof converted?.pdfFileName === "string" && converted.pdfFileName.trim()
    ? converted.pdfFileName.trim()
    : `${inputName.replace(/\.[^.]+$/u, "")}.pdf`;

  return {
    bytes,
    pdfName,
    sizeLabel: formatMegabytes(bytes.byteLength),
    infoLabel: `${inputName} -> ${pdfName} - ${formatMegabytes(bytes.byteLength)}`,
    loadedMessage: TEXT.fileLoadedConverted || TEXT.fileLoaded
  };
}

async function handleSelectedFile(file) {
  if (isPreparing || isPrinting || isResolvingFile) {
    return;
  }

  isResolvingFile = true;
  isWaitingForPdfPreview = false;
  updateActionState();
  currentFile = file || null;
  currentBytes = null;
  resetPreparedState();
  resetCurrentPreview();

  try {
    if (!currentFile) {
      fileInfo.textContent = TEXT.noFile;
      setStatus(TEXT.ready);
      return;
    }

    if (isPdfFile(currentFile)) {
      setStatus(TEXT.fileLoaded);
    } else {
      isWaitingForPdfPreview = true;
      fileInfo.textContent = `${getInputFileName(currentFile)} - ${formatMegabytes(getInputFileSize(currentFile))}`;
      showWaitingForPdfSurface(getInputFileName(currentFile));
      setStatus(TEXT.fileQueuedForConversion);
    }
    const resolved = await resolveSelectedFileToPdf(currentFile);
    isWaitingForPdfPreview = false;
    currentBytes = resolved.bytes.slice(0);
    currentPdfName = resolved.pdfName;

    const initialBlob = new Blob([currentBytes], { type: "application/pdf" });
    setDownloadLink(initialBlob, currentPdfName);
    fileInfo.textContent = resolved.infoLabel;
    log("file", "Selected input file", {
      sourceFileName: getInputFileName(currentFile),
      pdfFileName: currentPdfName,
      sourceBytes: getInputFileSize(currentFile),
      pdfBytes: currentBytes.byteLength
    });

    await applyPdfDefaults(currentBytes);
    await renderViewerFromBytes(currentBytes, currentPdfName, resolved.sizeLabel);
    setStatus(resolved.loadedMessage);
    showToast("Da nap file", resolved.infoLabel, "success");
    updateDetailPanel();
  } catch (error) {
    currentFile = null;
    currentBytes = null;
    currentPdfName = "";
    isWaitingForPdfPreview = false;
    fileInput.value = "";
    fileInfo.textContent = TEXT.noFile;
    const normalizedError = isPdfFile(file)
      ? normalizePdfError(error)
      : (error instanceof Error ? error : new Error(TEXT.convertDocumentFailed));
    setStatus(normalizedError.message || TEXT.pdfProcessFailed, true);
    showToast("Co loi", normalizedError.message || TEXT.pdfProcessFailed, "error");
    resetCurrentPreview();
  } finally {
    isResolvingFile = false;
    updateActionState();
  }
}

async function loadInitialFileFromMain() {
  if (!window.desktopApi?.getInitialFile) {
    return;
  }
  const initialFile = await window.desktopApi.getInitialFile();
  if (!initialFile?.buffer || !getInputFileName(initialFile)) {
    return;
  }
  await handleSelectedFile(initialFile);
}

function queueInitialFileLoad() {
  if (initialFileLoadPromise) {
    return initialFileLoadPromise;
  }
  initialFileLoadPromise = loadInitialFileFromMain()
    .catch((error) => {
      setStatus(error?.message || TEXT.loadingFileBytes, true);
    })
    .finally(() => {
      initialFileLoadPromise = null;
    });
  return initialFileLoadPromise;
}

function handleConfigChanged(message) {
  resetPreparedState();
  persistConfig();
  updateDetailPanel();
  if (currentFile) {
    setStatus(message);
  }
}

function refreshPreviewAfterOrientationChange() {
  handleConfigChanged(TEXT.changeOrientation);
  if (currentFile && !isPreparing && !isPrinting) {
    prepareCurrentFile();
  }
}

async function prepareCurrentFile() {
  if (isPreparing) {
    return;
  }
  isPreparing = true;
  updateActionState();
  try {
    resetPreparedState();
    if (!hasResolvedPdf()) {
      throw new Error(isResolvingFile ? TEXT.prepareAfterConversion : TEXT.loadingFileBytes);
    }
    setStatus(TEXT.processingPdf);
    if (!currentFile) {
      throw new Error(TEXT.loadingFileBytes);
    }
    const sourcePdf = await loadPdf();
    const totalPages = sourcePdf.getPageCount();
    const selectedPages = parsePageRange(pageRangeInput.value, totalPages);
    const baseName = (currentPdfName || currentFile.name).replace(/\.[^.]+$/u, "");
    const layoutSettings = getPrintLayoutSettings();
    log("plan", "Building print plan", {
      mode: getSelectedMode(),
      totalPages,
      selectedPages,
      firstPassMode: firstPassMode.value,
      layoutSettings
    });
    const printablePdf = await buildPrintableDocument(sourcePdf, selectedPages, layoutSettings);
    stagedPasses = getSelectedMode() === "single"
      ? await buildSinglePassPlan(printablePdf, baseName)
      : await buildDuplexPlan(printablePdf, baseName, firstPassMode.value, layoutSettings);
    if (!stagedPasses.length) {
      throw new Error(TEXT.noPrintPass);
    }
    persistConfig();
    openPass(0);
  } catch (error) {
    const normalizedError = normalizePdfError(error);
    setStatus(normalizedError.message || TEXT.pdfProcessFailed, true);
  } finally {
    isPreparing = false;
    updateActionState();
  }
}

fileInput.addEventListener("change", () => {
  handleSelectedFile(fileInput.files[0] || null);
});

["dragenter", "dragover"].forEach((eventName) => {
  window.addEventListener(eventName, (event) => {
    event.preventDefault();
    event.stopPropagation();
    setWindowDragState(true);
  });
});

window.addEventListener("dragleave", (event) => {
  if (event.target === document.documentElement || event.target === document.body) {
    clearDropzoneState();
  }
});

window.addEventListener("drop", (event) => {
  event.preventDefault();
  event.stopPropagation();
  clearDropzoneState();
  const file = event.dataTransfer?.files?.[0];
  if (file) {
    handleSelectedFile(file);
  }
});

dropzone.addEventListener("dragenter", () => {
  if (!isPreparing && !isPrinting) {
    dropzone.classList.add("is-dragover");
  }
});

dropzone.addEventListener("dragover", () => {
  if (!isPreparing && !isPrinting) {
    dropzone.classList.add("is-dragover");
  }
});

dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("is-dragover");
});

printerSelect.addEventListener("change", () => {
  updatePaperSizeOptions();
  handleConfigChanged(TEXT.changePrinter);
});

[paperSizeSelect, copiesInput, pagesPerSheetSelect, firstPassMode, pageRangeInput, scaleSelect, subsetSelect, duplexEdgeSelect].forEach((element) => {
  element.addEventListener("change", () => {
    handleConfigChanged(TEXT.changeSettings);
  });
});

orientationInputs.forEach((input) => {
  input.addEventListener("change", () => {
    refreshPreviewAfterOrientationChange();
  });
});

colorModeInputs.forEach((input) => {
  input.addEventListener("change", () => {
    persistConfig();
    if (currentFile && stagedPasses.length) {
      renderPlan();
    }
    updateDetailPanel();
  });
});

refreshPrintersBtn.addEventListener("click", loadPrinters);
printBtn.addEventListener("click", printCurrentPass);
prepareBtn.addEventListener("click", prepareCurrentFile);
applyPresetBtn.addEventListener("click", () => {
  applyPreset(presetSelect.value);
});

printModeInputs.forEach((input) => {
  input.addEventListener("change", () => {
    updateModeVisibility();
    handleConfigChanged(TEXT.changeMode);
  });
});

continueBtn.addEventListener("click", () => {
  if (currentPassIndex >= stagedPasses.length - 1 || isPreparing || isPrinting) {
    return;
  }
  log("plan", "Moving to next prepared pass", {
    fromIndex: currentPassIndex,
    toIndex: currentPassIndex + 1
  });
  openPass(currentPassIndex + 1);
  setStatus(TEXT.openNextPass);
});

initThemeToggle(themeToggleBtn, themeToggleLabel);
initStepCards();
const initialConfig = { ...savedConfig };
delete initialConfig.pageRange;
delete initialConfig.orientation;
delete initialConfig.firstPassMode;
delete initialConfig.duplexEdge;
applyConfig({ ...PRESETS["a4-duplex-color"], ...initialConfig }, false);
firstPassMode.value = "even";
duplexEdgeSelect.value = "short";
attachSplitter(splitterLeft, updateLayoutFromLeftSplitter);
updateModeVisibility();
updatePaperSizeOptions();
resetViewerSurface();
updateActionState();
updateGuide();
updateDetailPanel();
fileInfo.textContent = TEXT.noFile;
setStatus(TEXT.ready);
loadPrinters();
queueInitialFileLoad();

if (window.desktopApi?.onInitialFileAvailable) {
  window.desktopApi.onInitialFileAvailable(() => {
    queueInitialFileLoad();
  });
}
