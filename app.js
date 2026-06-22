/* Texture Package Creator
 * All processing stays local in the browser.
 */

const WORKING_TEMPLATE = `{
  "colorTex": {
    "textures": [
      {
        "texture": "__PNG_FILENAME__",
        "ideal": 0.0
      }
    ],

    "border_Bottom": {
      "uvSize": 0.0,
      "sizeMode": "Aspect",
      "size": 0.5
    },

    "border_Top": {
      "uvSize": 0.0,
      "sizeMode": "Aspect",
      "size": 0.5
    },

    "center": {
      "mode": "Stretch",
      "sizeMode": "Aspect",
      "size": 0.5,
      "logoHeightPercent": 0.5,
      "scaleLogoToFit": false
    },

    "fixedWidth": false,
    "fixedWidthValue": 1.0,
    "flipToLight_X": false,
    "flipToLight_Y": false,
    "metalTexture": false,
    "icon": null
  },

  "tags": [
    "tank",
    "cone",
    "fairing"
  ],

  "pack_Redstone_Atlas": false,
  "multiple": false,
  "segments": [],

  "name": "__TEXTURE_NAME__",
  "hideFlags": "None"
}`;

const state = {
  rows: [],
  editorRowId: null,
  editorIsDirty: false,
};

const HANDOFF_DB_NAME = "vtplayz-texture-tools";
const HANDOFF_STORE_NAME = "pending-merge-packages";
const HANDOFF_KEY = "creator-packages";

const elements = {};

document.addEventListener("DOMContentLoaded", init);
window.addEventListener("beforeunload", cleanupObjectUrls);

function init() {
  cacheElements();
  bindEvents();
  updateEmptyState();
  updateActionState();

  if (!window.JSZip) {
    setStatus("JSZip failed to load. ZIP export is unavailable.");
  }
}

function cacheElements() {
  elements.fileInput = document.getElementById("image-input");
  elements.textureList = document.getElementById("texture-list");
  elements.emptyState = document.getElementById("empty-state");
  elements.status = document.getElementById("status");
  elements.clearAllButton = document.getElementById("clear-all");
  elements.downloadButton = document.getElementById("download-all");
  elements.continueButton = document.getElementById("continue-pack");
  elements.editorDialog = document.getElementById("editor-dialog");
  elements.editorTitle = document.getElementById("editor-title");
  elements.editorWarning = document.getElementById("editor-warning");
  elements.editorTextarea = document.getElementById("editor-textarea");
  elements.editorClose = document.getElementById("editor-close");
  elements.editorCancel = document.getElementById("editor-cancel");
  elements.editorSave = document.getElementById("editor-save");
  elements.editorRestore = document.getElementById("editor-restore");
}

function bindEvents() {
  elements.fileInput.addEventListener("change", handleFileSelection);
  elements.clearAllButton.addEventListener("click", handleClearAll);
  elements.downloadButton.addEventListener("click", handleDownloadAll);
  elements.continueButton.addEventListener("click", handleContinue);
  elements.editorClose.addEventListener("click", closeEditor);
  elements.editorCancel.addEventListener("click", closeEditor);
  elements.editorSave.addEventListener("click", saveEditorContent);
  elements.editorRestore.addEventListener("click", restoreGeneratedTemplate);
  elements.editorTextarea.addEventListener("input", () => {
    state.editorIsDirty = true;
  });

  elements.editorDialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeEditor();
    }
  });
}

function handleFileSelection(event) {
  const files = Array.from(event.target.files || []);
  if (!files.length) {
    return;
  }

  const imageFiles = files.filter((file) => file.type.startsWith("image/"));
  const rejectedCount = files.length - imageFiles.length;

  if (rejectedCount > 0) {
    setStatus(`Skipped ${rejectedCount} file${rejectedCount === 1 ? "" : "s"} that were not images.`);
  }

  imageFiles.forEach((file) => addRowFromFile(file));
  elements.fileInput.value = "";

  if (imageFiles.length > 0) {
    setStatus(`Loaded ${imageFiles.length} image${imageFiles.length === 1 ? "" : "s"} locally.`);
  }
}

function addRowFromFile(file) {
  const row = createRow(file);
  state.rows.push(row);
  elements.textureList.appendChild(createRowElement(row));
  syncTextureListOrder();
  refreshAllRows();
}

function createRow(file) {
  const baseName = sanitizeTextureName(stripExtension(file.name));
  const textureName = ensureUniqueTextureName(baseName);
  const previewUrl = URL.createObjectURL(file);

  return {
    id: crypto.randomUUID(),
    file,
    previewUrl,
    textureName,
    highQuality: false,
    customTxt: null,
    generatedTxt: buildTemplate(textureName),
    packageCache: null,
    dirty: true,
    dom: null,
  };
}

function createRowElement(row) {
  const item = document.createElement("article");
  item.className = "texture-item";
  item.dataset.rowId = row.id;
  item.setAttribute("role", "listitem");

  const preview = document.createElement("div");
  preview.className = "texture-item__preview";

  const previewImage = document.createElement("img");
  previewImage.src = row.previewUrl;
  previewImage.alt = `${row.file.name} preview`;
  preview.appendChild(previewImage);

  const main = document.createElement("div");
  main.className = "texture-item__main";

  const topLine = document.createElement("div");
  topLine.className = "texture-item__topline";

  const nameDisplay = document.createElement("button");
  nameDisplay.type = "button";
  nameDisplay.className = "texture-item__name-display";
  nameDisplay.textContent = row.textureName;
  nameDisplay.addEventListener("click", () => beginRename(row.id));

  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.className = "texture-item__name-input";
  nameInput.value = row.textureName;
  nameInput.setAttribute("aria-label", "Texture name");
  nameInput.addEventListener("blur", () => commitRename(row.id));
  nameInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitRename(row.id);
    }

    if (event.key === "Escape") {
      event.preventDefault();
      cancelRename(row.id);
    }
  });

  const badge = document.createElement("span");
  badge.className = "texture-item__badge";
  badge.textContent = "Generated";

  topLine.append(nameDisplay, nameInput, badge);

  const meta = document.createElement("div");
  meta.className = "texture-item__meta";

  const pngRow = createMetaRow("PNG", row.textureName + ".png");
  const txtRow = createMetaRow("TXT", row.textureName + ".txt");
  const sourceRow = createMetaRow("Source", row.file.name);

  meta.append(pngRow.row, txtRow.row, sourceRow.row);

  const actions = document.createElement("div");
  actions.className = "texture-item__actions";

  const qualityLabel = document.createElement("label");
  qualityLabel.className = "texture-item__quality";

  const qualityCheckbox = document.createElement("input");
  qualityCheckbox.type = "checkbox";
  qualityCheckbox.addEventListener("change", () => {
    row.highQuality = qualityCheckbox.checked;
    markRowDirty(row);
    setStatus(`${row.textureName}: high quality ${row.highQuality ? "enabled" : "disabled"}.`);
  });

  const qualityText = document.createElement("span");
  qualityText.textContent = "High quality";

  qualityLabel.append(qualityCheckbox, qualityText);

  const customButton = document.createElement("button");
  customButton.type = "button";
  customButton.className = "action-button action-button--ghost";
  customButton.textContent = "Custom TXT";
  customButton.addEventListener("click", () => openEditor(row.id));

  const rowControls = document.createElement("div");
  rowControls.className = "texture-item__control-row";

  const duplicateButton = createMiniButton("Duplicate", () => duplicateRow(row.id));
  const upButton = createMiniButton("Up", () => moveRow(row.id, -1));
  const downButton = createMiniButton("Down", () => moveRow(row.id, 1));
  const deleteButton = createMiniButton("Delete", () => deleteRow(row.id));

  rowControls.append(customButton, duplicateButton, upButton, downButton, deleteButton);
  actions.append(qualityLabel, rowControls);

  main.append(topLine, meta);
  item.append(preview, main, actions);

  row.dom = {
    item,
    nameDisplay,
    nameInput,
    badge,
    pngRowValue: pngRow.value,
    txtRowValue: txtRow.value,
    sourceRowValue: sourceRow.value,
    qualityCheckbox,
    customButton,
    duplicateButton,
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

  return { row, value };
}

function createMiniButton(label, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "action-button action-button--mini";
  button.textContent = label;
  button.addEventListener("click", handler);
  return button;
}

function beginRename(rowId) {
  const row = getRow(rowId);
  if (!row) {
    return;
  }

  row.dom.item.classList.add("is-editing");
  row.dom.nameInput.value = row.textureName;
  row.dom.nameInput.focus();
  row.dom.nameInput.select();
}

function commitRename(rowId) {
  const row = getRow(rowId);
  if (!row) {
    return;
  }

  const nextName = ensureUniqueTextureName(
    sanitizeTextureName(row.dom.nameInput.value),
    row.id
  );

  row.dom.item.classList.remove("is-editing");
  row.dom.nameInput.value = nextName;

  if (nextName === row.textureName) {
    return;
  }

  row.textureName = nextName;
  row.generatedTxt = buildTemplate(nextName);
  markRowDirty(row);
  refreshRowView(row);

  if (state.editorRowId === row.id && row.customTxt === null && !state.editorIsDirty) {
    elements.editorTextarea.value = row.generatedTxt;
  }

  setStatus(`Renamed to ${nextName}.`);
}

function cancelRename(rowId) {
  const row = getRow(rowId);
  if (!row) {
    return;
  }

  row.dom.item.classList.remove("is-editing");
  row.dom.nameInput.value = row.textureName;
}

function refreshRowView(row) {
  if (!row.dom) {
    return;
  }

  row.dom.nameDisplay.textContent = row.textureName;
  row.dom.nameInput.value = row.textureName;
  row.dom.pngRowValue.textContent = `${row.textureName}.png`;
  row.dom.txtRowValue.textContent = `${row.textureName}.txt`;
  row.dom.badge.textContent = row.customTxt !== null ? "Custom" : "Generated";
  row.dom.badge.classList.toggle("texture-item__badge--custom", row.customTxt !== null);
  row.dom.qualityCheckbox.checked = row.highQuality;

  const index = state.rows.findIndex((candidate) => candidate.id === row.id);
  row.dom.upButton.disabled = index <= 0;
  row.dom.downButton.disabled = index === state.rows.length - 1;
}

function markRowDirty(row) {
  row.dirty = true;
  row.packageCache = null;
}

function getRow(rowId) {
  return state.rows.find((row) => row.id === rowId) || null;
}

function syncTextureListOrder() {
  elements.textureList.replaceChildren(...state.rows.map((row) => row.dom.item));
}

function refreshAllRows() {
  state.rows.forEach((row) => refreshRowView(row));
  syncTextureListOrder();
  updateEmptyState();
  updateActionState();
}

function handleClearAll() {
  if (!state.rows.length) {
    return;
  }

  const confirmed = window.confirm("Remove all uploaded images?");
  if (!confirmed) {
    return;
  }

  state.rows.forEach(releaseRowResources);
  state.rows = [];
  closeEditor();
  elements.textureList.replaceChildren();
  updateEmptyState();
  updateActionState();
  setStatus("All uploaded images were removed.");
}

function deleteRow(rowId) {
  const index = state.rows.findIndex((row) => row.id === rowId);
  if (index === -1) {
    return;
  }

  const [row] = state.rows.splice(index, 1);
  const wasOpen = state.editorRowId === row.id;
  releaseRowResources(row);

  if (wasOpen) {
    closeEditor();
  }

  syncTextureListOrder();
  refreshAllRows();
  setStatus(`Deleted ${row.textureName}.`);
}

function duplicateRow(rowId) {
  const source = getRow(rowId);
  if (!source) {
    return;
  }

  const duplicateName = getDuplicateTextureName(source.textureName);
  const duplicateFile = source.file;
  const duplicate = {
    id: crypto.randomUUID(),
    file: duplicateFile,
    previewUrl: URL.createObjectURL(duplicateFile),
    textureName: duplicateName,
    highQuality: source.highQuality,
    customTxt: source.customTxt !== null
      ? transformCustomTxt(source.customTxt, source.textureName, duplicateName)
      : null,
    generatedTxt: buildTemplate(duplicateName),
    packageCache: null,
    dirty: true,
    dom: null,
  };

  state.rows.splice(state.rows.indexOf(source) + 1, 0, duplicate);
  elements.textureList.appendChild(createRowElement(duplicate));
  syncTextureListOrder();
  refreshAllRows();
  setStatus(`Duplicated ${source.textureName} to ${duplicateName}.`);
}

function moveRow(rowId, delta) {
  const index = state.rows.findIndex((row) => row.id === rowId);
  if (index === -1) {
    return;
  }

  const targetIndex = index + delta;
  if (targetIndex < 0 || targetIndex >= state.rows.length) {
    return;
  }

  const [row] = state.rows.splice(index, 1);
  state.rows.splice(targetIndex, 0, row);
  syncTextureListOrder();
  refreshAllRows();
}

function releaseRowResources(row) {
  if (row.previewUrl) {
    URL.revokeObjectURL(row.previewUrl);
  }

  row.packageCache = null;
  row.customTxt = null;
}

function openEditor(rowId) {
  const row = getRow(rowId);
  if (!row) {
    return;
  }

  state.editorRowId = rowId;
  state.editorIsDirty = false;
  elements.editorTitle.textContent = `Custom TXT: ${row.textureName}`;
  elements.editorTextarea.value = row.customTxt ?? row.generatedTxt;
  elements.editorWarning.hidden = row.customTxt === null;
  elements.editorWarning.textContent = row.customTxt !== null
    ? "This image already has custom TXT content. Saving or restoring the template will overwrite it."
    : "";

  if (typeof elements.editorDialog.showModal === "function") {
    elements.editorDialog.showModal();
  } else {
    elements.editorDialog.setAttribute("open", "open");
  }

  elements.editorTextarea.focus();
  elements.editorTextarea.setSelectionRange(
    elements.editorTextarea.value.length,
    elements.editorTextarea.value.length
  );
}

function closeEditor() {
  if (elements.editorDialog.open) {
    elements.editorDialog.close();
  } else {
    elements.editorDialog.removeAttribute("open");
  }

  state.editorRowId = null;
  state.editorIsDirty = false;
}

function saveEditorContent() {
  const row = getRow(state.editorRowId);
  if (!row) {
    return;
  }

  row.customTxt = elements.editorTextarea.value;
  markRowDirty(row);
  refreshRowView(row);
  setStatus(`Saved custom TXT for ${row.textureName}.`);
  closeEditor();
}

function restoreGeneratedTemplate() {
  const row = getRow(state.editorRowId);
  if (!row) {
    return;
  }

  if (row.customTxt !== null) {
    const confirmed = window.confirm(
      "Restore the generated template and overwrite the current custom TXT?"
    );

    if (!confirmed) {
      return;
    }
  }

  elements.editorTextarea.value = row.generatedTxt;
  row.customTxt = null;
  markRowDirty(row);
  refreshRowView(row);
  elements.editorWarning.hidden = true;
  state.editorIsDirty = false;
  setStatus(`Restored generated TXT for ${row.textureName}.`);
}

async function handleDownloadAll() {
  try {
    const packages = await buildAllPackages();

    for (const pkg of packages) {
      downloadBlob(pkg.zipBlob, `${pkg.textureName}.zip`);
      await delay(60);
    }

    setStatus(`Downloaded ${packages.length} ZIP file${packages.length === 1 ? "" : "s"}.`);
  } catch (error) {
    console.error(error);
    setStatus(`Download failed: ${error.message}`);
  }
}

async function handleContinue() {
  try {
    const packages = await buildAllPackages();

    await storePackagesForMerger(packages);
    setStatus(`Prepared ${packages.length} ZIP blob${packages.length === 1 ? "" : "s"} for the merger.`);
    window.location.href = "texture-merger.html";
  } catch (error) {
    console.error(error);
    setStatus(`Generation failed: ${error.message}`);
  }
}

async function buildAllPackages() {
  if (!state.rows.length) {
    throw new Error("No images have been uploaded.");
  }

  if (!window.JSZip) {
    throw new Error("JSZip is unavailable.");
  }

  const packages = [];

  for (const row of state.rows) {
    packages.push(await buildPackage(row));
  }

  return packages;
}

async function buildPackage(row) {
  if (!row.dirty && row.packageCache) {
    return row.packageCache;
  }

  const pngBlob = await createPngBlob(row.file, row.highQuality);
  const txtContent = row.customTxt ?? row.generatedTxt;
  const zip = new window.JSZip();

  zip.file(`${row.textureName}.png`, pngBlob);
  zip.file(`${row.textureName}.txt`, txtContent);

  const zipBlob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  const packageData = {
    textureName: row.textureName,
    pngBlob,
    txtContent,
    zipBlob,
  };

  row.packageCache = packageData;
  row.dirty = false;

  return packageData;
}

async function createPngBlob(file, highQuality) {
  const image = await loadImage(file);
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;

  if (!sourceWidth || !sourceHeight) {
    throw new Error(`Could not read image dimensions for ${file.name}.`);
  }

  const targetWidth = highQuality ? sourceWidth : 200;
  const targetHeight = highQuality
    ? sourceHeight
    : Math.max(1, Math.round((sourceHeight * targetWidth) / sourceWidth));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas support is unavailable in this browser.");
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, targetWidth, targetHeight);

  return canvasToBlob(canvas);
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };

    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Failed to load ${file.name}.`));
    };

    image.src = url;
  });
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Failed to export PNG."));
        return;
      }

      resolve(blob);
    }, "image/png");
  });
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

function updateEmptyState() {
  const hasRows = state.rows.length > 0;
  elements.emptyState.hidden = hasRows;
  elements.textureList.hidden = !hasRows;
}

function updateActionState() {
  const enabled = state.rows.length > 0 && Boolean(window.JSZip);
  elements.clearAllButton.disabled = !state.rows.length;
  elements.downloadButton.disabled = !enabled;
  elements.continueButton.disabled = !enabled;
}

function setStatus(message) {
  elements.status.textContent = message;
}

function cleanupObjectUrls() {
  state.rows.forEach((row) => {
    if (row.previewUrl) {
      URL.revokeObjectURL(row.previewUrl);
    }
  });
}

function sanitizeTextureName(value) {
  const normalized = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "_")
    .replace(/[^A-Za-z0-9_-]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");

  return normalized || "texture";
}

function ensureUniqueTextureName(baseName, rowId = null) {
  const usedNames = new Set(
    state.rows
      .filter((row) => row.id !== rowId)
      .map((row) => row.textureName)
  );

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

function getDuplicateTextureName(textureName) {
  const hasCopySuffix = /_Copy(?:_\d+)?$/.test(textureName);

  if (!hasCopySuffix) {
    return ensureUniqueTextureName(`${textureName}_Copy`);
  }

  if (/_Copy$/.test(textureName)) {
    return ensureUniqueTextureName(`${textureName}_2`);
  }

  const match = textureName.match(/^(.*_Copy)_(\d+)$/);
  if (match) {
    const nextNumber = Number(match[2]) + 1;
    return ensureUniqueTextureName(`${match[1]}_${nextNumber}`);
  }

  return ensureUniqueTextureName(`${textureName}_Copy`);
}

function transformCustomTxt(content, oldName, newName) {
  return content
    .replaceAll(`${oldName}.png`, `${newName}.png`)
    .replaceAll(`${oldName}.txt`, `${newName}.txt`)
    .replaceAll(oldName, newName);
}

function stripExtension(fileName) {
  return fileName.replace(/\.[^.]+$/, "");
}

function buildTemplate(textureName) {
  return WORKING_TEMPLATE
    .replaceAll("__PNG_FILENAME__", `${textureName}.png`)
    .replaceAll("__TEXTURE_NAME__", textureName);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function storePackagesForMerger(packages) {
  const payload = await Promise.all(
    packages.map(async (pkg) => ({
      textureName: pkg.textureName,
      zipBlob: pkg.zipBlob,
    }))
  );

  const db = await openHandoffDatabase();
  const tx = db.transaction(HANDOFF_STORE_NAME, "readwrite");
  const store = tx.objectStore(HANDOFF_STORE_NAME);
  await promisifyRequest(store.put({ id: HANDOFF_KEY, packages: payload, createdAt: Date.now() }));
  await promisifyTransaction(tx);
  db.close();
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
