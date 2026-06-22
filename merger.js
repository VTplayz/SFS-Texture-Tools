/* Texture Pack Merger
 * All processing stays local in the browser.
 */

const PACK_INFO_TEMPLATE = `{
  "DisplayName": "__DISPLAY_NAME__",
  "Version": "__VERSION__",
  "Description": "__DESCRIPTION__",
  "Author": "__AUTHOR__",
  "ShowIcon": false,
  "Icon": null,
  "name": "",
  "hideFlags": 0
}`;

const HANDOFF_DB_NAME = "vtplayz-texture-tools";
const HANDOFF_STORE_NAME = "pending-merge-packages";
const HANDOFF_KEY = "creator-packages";

const state = {
  packages: [],
  exportDialogOpen: false,
};

const elements = {};

document.addEventListener("DOMContentLoaded", () => {
  init().catch((error) => {
    console.error(error);
    setStatus(`Failed to initialize merger: ${error.message}`);
  });
});

window.addEventListener("beforeunload", cleanupObjectUrls);

async function init() {
  cacheElements();
  bindEvents();
  updateEmptyState();
  updateActionState();

  if (!window.JSZip) {
    setStatus("JSZip failed to load. ZIP import/export is unavailable.");
    return;
  }

  await importCreatorHandoff();
}

function cacheElements() {
  elements.fileInput = document.getElementById("zip-input");
  elements.packageList = document.getElementById("package-list");
  elements.emptyState = document.getElementById("empty-state");
  elements.status = document.getElementById("status");
  elements.clearAllButton = document.getElementById("clear-all");
  elements.exportButton = document.getElementById("export-pack");
  elements.exportDialog = document.getElementById("export-dialog");
  elements.exportTitle = document.getElementById("export-title");
  elements.exportWarning = document.getElementById("export-warning");
  elements.exportClose = document.getElementById("export-close");
  elements.exportCancel = document.getElementById("export-cancel");
  elements.exportDownload = document.getElementById("export-download");
  elements.displayName = document.getElementById("display-name");
  elements.version = document.getElementById("version");
  elements.description = document.getElementById("description");
  elements.author = document.getElementById("author");
}

function bindEvents() {
  elements.fileInput.addEventListener("change", handleZipSelection);
  elements.clearAllButton.addEventListener("click", handleClearAll);
  elements.exportButton.addEventListener("click", openExportDialog);
  elements.exportClose.addEventListener("click", closeExportDialog);
  elements.exportCancel.addEventListener("click", closeExportDialog);
  elements.exportDownload.addEventListener("click", handleDownloadFinalPack);

  elements.exportDialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeExportDialog();
    }
  });
}

async function importCreatorHandoff() {
  const handoff = await readCreatorHandoff();
  if (!handoff || !Array.isArray(handoff.packages) || !handoff.packages.length) {
    return;
  }

  let imported = 0;
  for (const entry of handoff.packages) {
    try {
      const label = entry.textureName ? `${entry.textureName}.zip` : "creator package";
      await addPackageFromZip(entry.zipBlob, label, true);
      imported += 1;
    } catch (error) {
      console.warn("Failed to import creator handoff package:", error);
    }
  }

  await clearCreatorHandoff();
  if (imported > 0) {
    setStatus(`Imported ${imported} package${imported === 1 ? "" : "s"} from the creator.`);
  }
}

function handleZipSelection(event) {
  const files = Array.from(event.target.files || []);
  if (!files.length) {
    return;
  }

  processZipFiles(files).finally(() => {
    elements.fileInput.value = "";
  });
}

async function processZipFiles(files) {
  let imported = 0;
  let skipped = 0;
  let lastError = "";

  for (const file of files) {
    try {
      await addPackageFromZip(file, file.name, false);
      imported += 1;
    } catch (error) {
      skipped += 1;
      lastError = `${file.name}: ${error.message}`;
      console.warn(`Skipping package ZIP ${file.name}`, error);
    }
  }

  if (imported > 0 && skipped > 0) {
    setStatus(`Imported ${imported} package${imported === 1 ? "" : "s"} and skipped ${skipped} invalid ZIP${skipped === 1 ? "" : "s"}. ${lastError}`);
  } else if (imported > 0) {
    setStatus(`Imported ${imported} package${imported === 1 ? "" : "s"}.`);
  } else if (skipped > 0) {
    setStatus(`Skipped ${skipped} invalid ZIP${skipped === 1 ? "" : "s"}. ${lastError}`);
  }
}

async function addPackageFromZip(zipSource, sourceLabel, fromHandoff) {
  const parsed = await parsePackageZip(zipSource);
  const baseName = sanitizeTextureName(parsed.textureName || parsed.pngStem || parsed.txtStem || stripExtension(sourceLabel) || "texture");
  const uniqueName = ensureUniquePackageName(baseName);
  const renamed = uniqueName !== baseName;
  const txtContent = renamed
    ? rewritePackageTxtContent(parsed.txtContent, uniqueName)
    : parsed.txtContent;
  const previewUrl = URL.createObjectURL(parsed.pngBlob);

  const row = {
    id: crypto.randomUUID(),
    sourceLabel,
    textureName: uniqueName,
    pngFilename: `${uniqueName}.png`,
    txtFilename: `${uniqueName}.txt`,
    pngBlob: parsed.pngBlob,
    txtContent,
    previewUrl,
    renamed,
    renameNote: renamed ? `Renamed from ${baseName} to ${uniqueName} to avoid a conflict.` : "",
    dom: null,
  };

  state.packages.push(row);
  elements.packageList.appendChild(createPackageRowElement(row));
  refreshAllRows();

  if (fromHandoff && renamed) {
    console.log(`Creator handoff package renamed to ${uniqueName}`);
  }
}

async function parsePackageZip(zipSource) {
  const zip = await window.JSZip.loadAsync(zipSource);
  const files = Object.values(zip.files).filter((entry) => !entry.dir);

  if (files.length !== 2) {
    throw new Error("ZIP must contain exactly one PNG and one TXT file.");
  }

  const pngFiles = files.filter((entry) => /\.png$/i.test(entry.name));
  const txtFiles = files.filter((entry) => /\.txt$/i.test(entry.name));

  if (pngFiles.length !== 1 || txtFiles.length !== 1) {
    throw new Error("ZIP must contain exactly one PNG and one TXT file.");
  }

  const pngEntry = pngFiles[0];
  const txtEntry = txtFiles[0];
  const [pngBlob, txtContent] = await Promise.all([
    pngEntry.async("blob"),
    txtEntry.async("string"),
  ]);

  let parsed;
  try {
    parsed = JSON.parse(txtContent);
  } catch {
    throw new Error("TXT file is not valid JSON.");
  }

  const textureName = typeof parsed?.name === "string" ? parsed.name : "";

  return {
    pngBlob,
    txtContent,
    textureName,
    pngStem: stripExtension(getFileName(pngEntry.name)),
    txtStem: stripExtension(getFileName(txtEntry.name)),
  };
}

function createPackageRowElement(row) {
  const item = document.createElement("article");
  item.className = "texture-item merge-item";
  item.setAttribute("role", "listitem");

  const preview = document.createElement("div");
  preview.className = "texture-item__preview";

  const previewImage = document.createElement("img");
  previewImage.src = row.previewUrl;
  previewImage.alt = `${row.textureName} preview`;
  preview.appendChild(previewImage);

  const main = document.createElement("div");
  main.className = "texture-item__main";

  const topLine = document.createElement("div");
  topLine.className = "texture-item__topline";

  const name = document.createElement("h3");
  name.className = "texture-item__name-display merge-item__name";
  name.textContent = row.textureName;

  const badge = document.createElement("span");
  badge.className = "texture-item__badge";
  badge.textContent = row.renamed ? "Renamed" : "Ready";

  topLine.append(name, badge);

  const meta = document.createElement("div");
  meta.className = "texture-item__meta";

  meta.append(
    createMetaRow("PNG", row.pngFilename),
    createMetaRow("TXT", row.txtFilename)
  );

  if (row.renameNote) {
    const note = document.createElement("p");
    note.className = "merge-item__note";
    note.textContent = row.renameNote;
    meta.append(note);
  }

  const actions = document.createElement("div");
  actions.className = "texture-item__actions";

  const controlRow = document.createElement("div");
  controlRow.className = "texture-item__control-row";

  const upButton = createMiniButton("Up", () => movePackage(row.id, -1));
  const downButton = createMiniButton("Down", () => movePackage(row.id, 1));
  const deleteButton = createMiniButton("Delete", () => deletePackage(row.id));

  controlRow.append(upButton, downButton, deleteButton);
  actions.append(controlRow);

  main.append(topLine, meta);
  item.append(preview, main, actions);

  row.dom = {
    item,
    name,
    badge,
    pngValue: meta.querySelectorAll(".texture-item__meta-value")[0],
    txtValue: meta.querySelectorAll(".texture-item__meta-value")[1],
    upButton,
    downButton,
    deleteButton,
  };

  refreshRowView(row);

  return item;
}

function createMetaRow(labelText, valueText) {
  const row = document.createElement("div");
  row.className = "texture-item__meta-row";

  const label = document.createElement("span");
  label.className = "texture-item__meta-key";
  label.textContent = labelText;

  const value = document.createElement("span");
  value.className = "texture-item__meta-value";
  value.textContent = valueText;

  row.append(label, value);

  return row;
}

function createMiniButton(label, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "action-button action-button--mini";
  button.textContent = label;
  button.addEventListener("click", handler);
  return button;
}

function refreshRowView(row) {
  if (!row.dom) {
    return;
  }

  row.dom.name.textContent = row.textureName;
  row.dom.badge.textContent = row.renamed ? "Renamed" : "Ready";
  row.dom.badge.classList.toggle("texture-item__badge--custom", row.renamed);
  row.dom.pngValue.textContent = row.pngFilename;
  row.dom.txtValue.textContent = row.txtFilename;

  const index = state.packages.findIndex((entry) => entry.id === row.id);
  row.dom.upButton.disabled = index <= 0;
  row.dom.downButton.disabled = index === state.packages.length - 1;
}

function refreshAllRows() {
  state.packages.forEach((row) => refreshRowView(row));
  syncPackageListOrder();
  updateEmptyState();
  updateActionState();
}

function syncPackageListOrder() {
  elements.packageList.replaceChildren(...state.packages.map((row) => row.dom.item));
}

function deletePackage(rowId) {
  const index = state.packages.findIndex((entry) => entry.id === rowId);
  if (index === -1) {
    return;
  }

  const [row] = state.packages.splice(index, 1);
  releasePackageResources(row);
  syncPackageListOrder();
  refreshAllRows();
  setStatus(`Deleted ${row.textureName}.`);
}

function movePackage(rowId, delta) {
  const index = state.packages.findIndex((entry) => entry.id === rowId);
  if (index === -1) {
    return;
  }

  const targetIndex = index + delta;
  if (targetIndex < 0 || targetIndex >= state.packages.length) {
    return;
  }

  const [row] = state.packages.splice(index, 1);
  state.packages.splice(targetIndex, 0, row);
  syncPackageListOrder();
  refreshAllRows();
}

function handleClearAll() {
  if (!state.packages.length) {
    return;
  }

  const confirmed = window.confirm("Remove all uploaded packages?");
  if (!confirmed) {
    return;
  }

  state.packages.forEach(releasePackageResources);
  state.packages = [];
  closeExportDialog();
  elements.packageList.replaceChildren();
  updateEmptyState();
  updateActionState();
  setStatus("All uploaded packages were removed.");
}

function openExportDialog() {
  if (!state.packages.length) {
    return;
  }

  elements.exportWarning.hidden = true;
  elements.exportWarning.textContent = "";
  elements.displayName.value = "Generated pack";
  elements.version.value = "v1.0";
  elements.description.value = "A texture pack generated with VTplayz Texture Tools";
  elements.author.value = "VTplayz Texture Tools";

  if (typeof elements.exportDialog.showModal === "function") {
    elements.exportDialog.showModal();
  } else {
    elements.exportDialog.setAttribute("open", "open");
  }
}

function closeExportDialog() {
  if (elements.exportDialog.open) {
    elements.exportDialog.close();
  } else {
    elements.exportDialog.removeAttribute("open");
  }
}

async function handleDownloadFinalPack() {
  try {
    if (!state.packages.length) {
      throw new Error("No packages have been loaded.");
    }

    const metadata = {
      displayName: elements.displayName.value.trim() || "Generated pack",
      version: elements.version.value.trim() || "v1.0",
      description: elements.description.value.trim() || "A texture pack generated with VTplayz Texture Tools",
      author: elements.author.value.trim() || "VTplayz Texture Tools",
    };

    const zipBlob = await buildFinalPackZip(metadata);
    downloadBlob(zipBlob, buildExportFilename(elements.displayName.value));
    closeExportDialog();
    setStatus(`Downloaded final texture pack with ${state.packages.length} package${state.packages.length === 1 ? "" : "s"}.`);
  } catch (error) {
    console.error(error);
    elements.exportWarning.hidden = false;
    elements.exportWarning.textContent = error.message;
  }
}

async function buildFinalPackZip(metadata) {
  const zip = new window.JSZip();
  const colorFolder = zip.folder("Color Textures");
  zip.folder("Shadow Textures");
  zip.folder("Shape Textures");
  const texturesFolder = zip.folder("Textures");

  zip.file("pack_info.txt", buildPackInfo(metadata));

  for (const row of state.packages) {
    colorFolder.file(row.txtFilename, row.txtContent);
    texturesFolder.file(row.pngFilename, row.pngBlob);
  }

  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

function buildPackInfo(metadata) {
  return PACK_INFO_TEMPLATE
    .replaceAll("__DISPLAY_NAME__", escapeForJsonString(metadata.displayName))
    .replaceAll("__VERSION__", escapeForJsonString(metadata.version))
    .replaceAll("__DESCRIPTION__", escapeForJsonString(metadata.description))
    .replaceAll("__AUTHOR__", escapeForJsonString(metadata.author));
}

function escapeForJsonString(value) {
  return JSON.stringify(String(value)).slice(1, -1);
}

function buildExportFilename(displayName) {
  const trimmed = String(displayName || "").trim();
  if (!trimmed) {
    return "Generated pack.zip";
  }

  const safe = trimmed.replace(/[<>:"/\\|?*]/g, "").trim();
  return `${safe || "Generated pack"}.zip`;
}

function releasePackageResources(row) {
  if (row.previewUrl) {
    URL.revokeObjectURL(row.previewUrl);
  }
}

function updateEmptyState() {
  const hasRows = state.packages.length > 0;
  elements.emptyState.hidden = hasRows;
  elements.packageList.hidden = !hasRows;
}

function updateActionState() {
  const enabled = state.packages.length > 0 && Boolean(window.JSZip);
  elements.clearAllButton.disabled = !state.packages.length;
  elements.exportButton.disabled = !enabled;
}

function setStatus(message) {
  elements.status.textContent = message;
}

function cleanupObjectUrls() {
  state.packages.forEach((row) => releasePackageResources(row));
}

function sanitizeTextureName(value) {
  const normalized = String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "_")
    .replace(/[^A-Za-z0-9_-]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");

  return normalized || "texture";
}

function ensureUniquePackageName(baseName) {
  const usedNames = new Set(state.packages.map((row) => row.textureName));

  if (!usedNames.has(baseName)) {
    return baseName;
  }

  let counter = 2;
  let candidate = `${baseName}_${counter}`;

  while (usedNames.has(candidate)) {
    counter += 1;
    candidate = `${baseName}_${counter}`;
  }

  return candidate;
}

function rewritePackageTxtContent(content, newName) {
  const parsed = JSON.parse(content);
  if (!parsed || !parsed.colorTex || !Array.isArray(parsed.colorTex.textures) || !parsed.colorTex.textures[0]) {
    throw new Error("TXT file does not match the expected texture format.");
  }

  let rewritten = content.replace(/("texture"\s*:\s*")[^"]*(")/, `$1${newName}.png$2`);
  rewritten = rewritten.replace(/("name"\s*:\s*")[^"]*(")/, `$1${newName}$2`);
  return rewritten;
}

function stripExtension(fileName) {
  return String(fileName || "").replace(/\.[^.]+$/, "");
}

function getFileName(path) {
  return String(path || "").split("/").pop();
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function openHandoffDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(HANDOFF_DB_NAME, 1);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(HANDOFF_STORE_NAME)) {
        db.createObjectStore(HANDOFF_STORE_NAME, { keyPath: "id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function promisifyRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function promisifyTransaction(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function readCreatorHandoff() {
  const db = await openHandoffDatabase();
  const tx = db.transaction(HANDOFF_STORE_NAME, "readwrite");
  const store = tx.objectStore(HANDOFF_STORE_NAME);
  const record = await promisifyRequest(store.get(HANDOFF_KEY));
  if (record) {
    await promisifyRequest(store.delete(HANDOFF_KEY));
  }
  await promisifyTransaction(tx);
  db.close();
  return record;
}

async function clearCreatorHandoff() {
  const db = await openHandoffDatabase();
  const tx = db.transaction(HANDOFF_STORE_NAME, "readwrite");
  const store = tx.objectStore(HANDOFF_STORE_NAME);
  await promisifyRequest(store.delete(HANDOFF_KEY));
  await promisifyTransaction(tx);
  db.close();
}
