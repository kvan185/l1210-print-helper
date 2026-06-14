const path = require("node:path");
const fs = require("node:fs/promises");
const os = require("node:os");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const { print, getPrinters, getDefaultPrinter } = require("pdf-to-printer");

const execFileAsync = promisify(execFile);
const PROJECT_TEMP_PDF_PREFIX = "l1210-temp";
const SUPPORTED_INPUT_EXTENSIONS = new Set([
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
const CONVERTIBLE_DOCUMENT_KINDS = {
  ".doc": "word",
  ".docx": "word",
  ".docm": "word",
  ".dot": "word",
  ".dotx": "word",
  ".rtf": "word",
  ".txt": "word",
  ".odt": "libreoffice",
  ".ppt": "powerpoint",
  ".pptx": "powerpoint",
  ".pptm": "powerpoint",
  ".pps": "powerpoint",
  ".ppsx": "powerpoint",
  ".odp": "libreoffice",
  ".xls": "excel",
  ".xlsx": "excel",
  ".xlsm": "excel",
  ".csv": "excel",
  ".ods": "libreoffice"
};

app.disableHardwareAcceleration();
// Keep runtime data outside the packaged app so the built executable can write normally.
app.setPath("userData", path.join(app.getPath("userData"), "l1210-print-helper"));
app.commandLine.appendSwitch("disable-gpu");
app.commandLine.appendSwitch("disable-gpu-compositing");
app.commandLine.appendSwitch("disable-gpu-sandbox");
app.commandLine.appendSwitch("disable-http-cache");
app.commandLine.appendSwitch("disable-features", "VizDisplayCompositor");

let mainWindow = null;
let pendingLaunchFilePath = null;
let initialFileSelectionStarted = false;

function log(scope, message, details) {
  const timestamp = new Date().toISOString();
  if (details === undefined) {
    console.log(`[${timestamp}] [${scope}] ${message}`);
    return;
  }

  console.log(`[${timestamp}] [${scope}] ${message}`, details);
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1180,
    minHeight: 760,
    backgroundColor: "#26282c",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  win.loadFile("index.html");
  win.on("closed", () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });
  mainWindow = win;
  return win;
}

function isSupportedInputPath(filePath) {
  const extension = path.extname(String(filePath || "")).toLowerCase();
  return SUPPORTED_INPUT_EXTENSIONS.has(extension);
}

function extractLaunchFilePath(argv = []) {
  for (const arg of argv) {
    if (!arg || typeof arg !== "string") {
      continue;
    }
    const trimmed = arg.trim();
    if (!trimmed || trimmed.startsWith("--")) {
      continue;
    }
    if (isSupportedInputPath(trimmed)) {
      return trimmed;
    }
  }
  return null;
}

async function promptForInitialFile() {
  try {
    const result = await dialog.showOpenDialog({
      title: "Chọn file để in",
      properties: ["openFile"],
      filters: [
        {
          name: "Tài liệu hỗ trợ",
          extensions: Array.from(SUPPORTED_INPUT_EXTENSIONS, (extension) => extension.slice(1))
        }
      ]
    });
    if (!result.canceled && result.filePaths[0]) {
      deliverLaunchFile(result.filePaths[0]);
    }
  } catch (error) {
    log("startup", "Initial file dialog failed", {
      message: error?.message || String(error)
    });
  }
}

async function startInitialFileSelection() {
  if (initialFileSelectionStarted) {
    return;
  }
  initialFileSelectionStarted = true;
  if (pendingLaunchFilePath) {
    return;
  }
  await promptForInitialFile();
}

function focusMainWindow() {
  if (!mainWindow) {
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.focus();
}

function deliverLaunchFile(filePath) {
  pendingLaunchFilePath = filePath;
  focusMainWindow();
  if (mainWindow?.webContents) {
    mainWindow.webContents.send("initial-file-available");
  }
}

function sanitizeFileLabel(fileName) {
  const normalized = typeof fileName === "string" ? fileName.trim() : "";
  const baseName = path.basename(normalized || "job", ".pdf");
  const safeName = baseName
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");

  return safeName || "job";
}

function toArrayBuffer(buffer) {
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
}

function getConvertibleDocumentKind(filePath) {
  const extension = path.extname(String(filePath || "")).toLowerCase();
  return CONVERTIBLE_DOCUMENT_KINDS[extension] || null;
}

function toNodeBuffer(bufferLike) {
  if (bufferLike instanceof ArrayBuffer) {
    return Buffer.from(bufferLike);
  }
  if (ArrayBuffer.isView(bufferLike)) {
    return Buffer.from(bufferLike.buffer, bufferLike.byteOffset, bufferLike.byteLength);
  }
  return null;
}

function buildProjectTempPdfPath(sourcePath) {
  const sourceName = path.basename(sourcePath, path.extname(sourcePath));
  const safeBase = sanitizeFileLabel(`${sourceName}.pdf`);
  const projectRoot = __dirname;
  const preferredPath = path.join(projectRoot, `${safeBase}.pdf`);

  return fs.access(preferredPath)
    .then(() => path.join(projectRoot, `${safeBase}.${PROJECT_TEMP_PDF_PREFIX}.${Date.now()}.pdf`))
    .catch(() => preferredPath);
}

async function convertDocumentToPdf(sourcePath, outputPath, kind) {
  const scriptPath = path.join(__dirname, "office-to-pdf.ps1");
  await execFileAsync("powershell.exe", [
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    scriptPath,
    "-SourcePath",
    sourcePath,
    "-OutputPath",
    outputPath,
    "-Kind",
    kind
  ], {
    windowsHide: true,
    maxBuffer: 1024 * 1024
  });
}

function normalizeConvertPayload(payload) {
  if (!payload || typeof payload !== "object") {
    throw new Error("Dữ liệu chuyển đổi không hợp lệ.");
  }

  const sourcePath = typeof payload.sourcePath === "string" ? payload.sourcePath.trim() : "";
  const fileName = typeof payload.fileName === "string" ? payload.fileName.trim() : path.basename(sourcePath || "document");
  const extensionSource = sourcePath || fileName;
  const kind = getConvertibleDocumentKind(extensionSource);
  if (!kind) {
    throw new Error("Định dạng file này chưa được hỗ trợ chuyển sang PDF.");
  }

  const sourceBuffer = toNodeBuffer(payload.buffer);
  if (!sourcePath && !sourceBuffer) {
    throw new Error("Không tìm thấy dữ liệu file nguồn để chuyển đổi.");
  }

  return { sourcePath, fileName, kind, sourceBuffer };
}

async function buildTempSourcePath(fileName) {
  const extension = path.extname(fileName) || ".bin";
  const sourceName = sanitizeFileLabel(path.basename(fileName, extension)) || "document";
  return path.join(os.tmpdir(), `l1210-source-${Date.now()}-${sourceName}${extension}`);
}

function normalizePrintPayload(payload) {
  if (!payload || typeof payload !== "object") {
    throw new Error("Dữ liệu in không hợp lệ.");
  }

  const printerName = typeof payload.printerName === "string" ? payload.printerName.trim() : "";
  if (!printerName) {
    throw new Error("Chưa có tên máy in.");
  }

  const { buffer } = payload;
  const isBinaryBuffer = buffer instanceof ArrayBuffer || ArrayBuffer.isView(buffer);
  if (!isBinaryBuffer) {
    throw new Error("Không có dữ liệu PDF để in.");
  }

  const fileLabel = sanitizeFileLabel(payload.fileName);
  const pdfBuffer = buffer instanceof ArrayBuffer
    ? Buffer.from(buffer)
    : Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength);

  if (!pdfBuffer.length) {
    throw new Error("Không có dữ liệu PDF để in.");
  }

  const printOptions = payload.printOptions && typeof payload.printOptions === "object"
    ? payload.printOptions
    : {};

  const copies = Number(printOptions.copies ?? 1);
  const monochrome = Boolean(printOptions.monochrome);
  const paperSize = typeof printOptions.paperSize === "string" ? printOptions.paperSize.trim() : "";
  const subset = ["odd", "even"].includes(printOptions.subset) ? printOptions.subset : null;
  const duplexEdge = printOptions.duplexEdge === "short" ? "short" : "long";

  return {
    printerName,
    fileLabel,
    pdfBuffer,
    printOptions: {
      copies: Number.isFinite(copies) && copies > 0 ? Math.floor(copies) : 1,
      monochrome,
      paperSize,
      // The renderer already lays out the final PDF with the chosen sheet size/orientation.
      // Reapplying rotation or auto-fit at the driver level can shrink or offset the output.
      scale: "noscale",
      subset,
      duplexEdge
    }
  };
}

async function runPowerShellJson(command) {
  const { stdout } = await execFileAsync("powershell.exe", [
    "-NoProfile",
    "-Command",
    command
  ], {
    windowsHide: true,
    maxBuffer: 1024 * 1024
  });
  const text = stdout.trim();
  return text ? JSON.parse(text) : null;
}

async function getRegistryPrinterNames() {
  const command = `
    $names = @();
    $local = Get-ChildItem 'Registry::HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Print\\Printers' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty PSChildName;
    $connections = Get-ChildItem 'Registry::HKEY_CURRENT_USER\\Printers\\Connections' -ErrorAction SilentlyContinue | ForEach-Object {
      ($_.PSChildName -replace '^,,', '') -replace ',', '\\\\'
    };
    $names += @($local);
    $names += @($connections);
    $names | Where-Object { $_ } | Sort-Object -Unique | ConvertTo-Json -Compress
  `;
  const result = await runPowerShellJson(command);
  if (Array.isArray(result)) {
    return result;
  }
  return result ? [result] : [];
}

async function getRegistryDefaultPrinterName() {
  const command = `
    $device = (Get-ItemProperty 'Registry::HKEY_CURRENT_USER\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Windows' -Name Device -ErrorAction SilentlyContinue).Device;
    if ($device) { ($device -split ',')[0] | ConvertTo-Json -Compress }
  `;
  return await runPowerShellJson(command);
}

async function getPrinterList() {
  try {
    const printers = await getPrinters();
    return Array.isArray(printers) ? printers : [];
  } catch (error) {
    log("printers", "CIM printer lookup failed, trying registry fallback", {
      message: error?.message || String(error)
    });
    const [printerNames, defaultPrinterName] = await Promise.all([
      getRegistryPrinterNames(),
      getRegistryDefaultPrinterName().catch(() => null)
    ]);
    return printerNames.map((name) => ({
      name,
      isDefault: name === defaultPrinterName,
      paperSizes: []
    }));
  }
}

async function cleanupTempFile(tempPath, attemptsLeft = 12) {
  try {
    await fs.unlink(tempPath);
  } catch (error) {
    if (error?.code === "ENOENT") {
      return;
    }
    if (attemptsLeft <= 1) {
      log("print", "Could not remove temporary PDF", {
        tempPath,
        message: error?.message || String(error)
      });
      return;
    }
    setTimeout(() => {
      cleanupTempFile(tempPath, attemptsLeft - 1).catch(() => {});
    }, 15_000);
  }
}

ipcMain.handle("list-printers", async () => {
  let defaultPrinter = null;
  try {
    defaultPrinter = await getDefaultPrinter();
  } catch (error) {
    log("printers", "Could not read default printer", {
      message: error?.message || String(error)
    });
  }
  const printers = await getPrinterList();
  const printerList = Array.isArray(printers) ? printers : [];
  log("printers", "Loaded printer list", {
    count: printerList.length,
    defaultPrinter: defaultPrinter?.name || null
  });
  return printerList.map((printer) => ({
    name: printer.name,
    isDefault: Boolean(printer.isDefault) || printer.name === defaultPrinter?.name,
    paperSizes: Array.isArray(printer.paperSizes) ? printer.paperSizes : []
  }));
});

ipcMain.handle("print-pdf", async (_event, payload) => {
  const { printerName, fileLabel, pdfBuffer, printOptions } = normalizePrintPayload(payload);
  const tempPath = path.join(os.tmpdir(), `l1210-print-helper-${Date.now()}-${fileLabel}.pdf`);

  try {
    log("print", "Writing temporary PDF", {
      printerName,
      fileLabel,
      bytes: pdfBuffer.length
    });
    await fs.writeFile(tempPath, pdfBuffer);
    log("print", "Sending job to printer", {
      printerName,
      tempPath,
      printOptions
    });
    await print(tempPath, {
      printer: printerName,
      silent: true,
      copies: printOptions.copies,
      monochrome: printOptions.monochrome,
      paperSize: printOptions.paperSize || undefined,
      scale: printOptions.scale,
      subset: printOptions.subset || undefined,
      side: "simplex"
    });
    log("print", "Printer accepted job", {
      printerName,
      fileLabel
    });
    return { ok: true };
  } finally {
    setTimeout(() => {
      cleanupTempFile(tempPath).catch(() => {});
    }, 120_000);
  }
});

ipcMain.handle("convert-document-to-pdf", async (_event, payload) => {
  const { sourcePath, fileName, kind, sourceBuffer } = normalizeConvertPayload(payload);
  let effectiveSourcePath = sourcePath;
  let tempSourcePath = null;
  if (!effectiveSourcePath) {
    tempSourcePath = await buildTempSourcePath(fileName);
    await fs.writeFile(tempSourcePath, sourceBuffer);
    effectiveSourcePath = tempSourcePath;
  }
  const tempPdfPath = await buildProjectTempPdfPath(effectiveSourcePath);

  try {
    log("convert", "Converting document to temporary PDF", {
      fileName,
      sourcePath: effectiveSourcePath,
      tempPdfPath,
      kind
    });
    await convertDocumentToPdf(effectiveSourcePath, tempPdfPath, kind);
    const pdfBuffer = await fs.readFile(tempPdfPath);
    return {
      ok: true,
      buffer: toArrayBuffer(pdfBuffer),
      pdfFileName: path.basename(tempPdfPath)
    };
  } catch (error) {
    log("convert", "Document conversion failed", {
      fileName,
      sourcePath: effectiveSourcePath,
      kind,
      message: error?.message || String(error),
      stderr: error?.stderr || "",
      stdout: error?.stdout || ""
    });
    throw new Error(error?.message || "Không chuyển được tài liệu sang PDF.");
  } finally {
    if (tempSourcePath) {
      cleanupTempFile(tempSourcePath).catch(() => {});
    }
    cleanupTempFile(tempPdfPath).catch(() => {});
  }
});

ipcMain.handle("get-initial-file", async () => {
  if (!pendingLaunchFilePath) {
    return null;
  }

  const filePath = pendingLaunchFilePath;
  pendingLaunchFilePath = null;
  const fileBuffer = await fs.readFile(filePath);

  return {
    path: filePath,
    fileName: path.basename(filePath),
    buffer: toArrayBuffer(fileBuffer)
  };
});

ipcMain.handle("show-error", async (_event, message) => {
  dialog.showErrorBox("L1210 Print Helper", message || "Đã có lỗi xảy ra.");
  return { ok: true };
});

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    const launchedFile = extractLaunchFilePath(argv);
    if (launchedFile) {
      deliverLaunchFile(launchedFile);
      return;
    }
    focusMainWindow();
  });
}

app.whenReady().then(() => {
  log("app", "Application ready");
  pendingLaunchFilePath = extractLaunchFilePath(process.argv);
  startInitialFileSelection().catch(() => {});
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else {
      focusMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    log("app", "All windows closed, quitting app");
    app.quit();
  }
});
