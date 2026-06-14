const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktopApi", {
  listPrinters: () => ipcRenderer.invoke("list-printers"),
  getInitialFile: () => ipcRenderer.invoke("get-initial-file"),
  onInitialFileAvailable: (callback) => {
    if (typeof callback !== "function") {
      return () => {};
    }
    const listener = () => callback();
    ipcRenderer.on("initial-file-available", listener);
    return () => {
      ipcRenderer.removeListener("initial-file-available", listener);
    };
  },
  convertDocumentToPdf: ({ sourcePath, buffer, fileName }) =>
    ipcRenderer.invoke("convert-document-to-pdf", { sourcePath, buffer, fileName }),
  printPdf: ({ printerName, buffer, fileName, printOptions }) =>
    ipcRenderer.invoke("print-pdf", { printerName, buffer, fileName, printOptions }),
  showError: (message) => ipcRenderer.invoke("show-error", message)
});
