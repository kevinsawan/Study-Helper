// ============================================================
// files.js : keeps the files of the chapters, and reads what is inside them.
//
// localStorage is too small for files, so they are saved in
// IndexedDB, a bigger storage inside the browser. We save COPIES:
// the files on the laptop are never changed or deleted.
// ============================================================


// ---------- 1. The storage for the files ----------

function openStorage() {
  return new Promise(function (resolve, reject) {
    const request = indexedDB.open("study-helper-files", 1);
    request.onupgradeneeded = function () {
      request.result.createObjectStore("files");     // key: "accounts/a1/c12"
    };
    request.onsuccess = function () {
      resolve(request.result);
    };
    request.onerror = function () {
      reject(request.error);
    };
  });
}

// list is like [{ id: "c12", file: ... }]. Saves everything or nothing.
async function saveFiles(list) {
  const storage = await openStorage();
  return new Promise(function (resolve, reject) {
    const change = storage.transaction("files", "readwrite");
    for (const one of list) {
      change.objectStore("files").put({ file: one.file, added: Date.now() }, inAccount(one.id));
    }
    change.oncomplete = resolve;
    change.onerror = change.onabort = function () {
      reject(change.error);
    };
  });
}

// The file from this browser or, with an online account, from the server
async function loadFile(id) {
  const here = await loadFileHere(id);
  const doc = findItem(id);
  if (!account.isOnline || !doc || (here && here.size === doc.size)) {
    return here;
  }
  return await downloadFile(doc) || here;
}

async function loadFileHere(id) {
  const storage = await openStorage();
  return new Promise(function (resolve, reject) {
    const request = storage.transaction("files").objectStore("files").get(inAccount(id));
    request.onsuccess = function () {
      resolve(request.result ? request.result.file : null);
    };
    request.onerror = function () {
      reject(request.error);
    };
  });
}

// Used when an account is deleted. "mine" is like "accounts/a1/"
async function deleteFilesOf(mine) {
  const storage = await openStorage();
  return new Promise(function (resolve, reject) {
    const change = storage.transaction("files", "readwrite");
    change.objectStore("files").delete(IDBKeyRange.bound(mine, mine + "\uffff"));
    change.oncomplete = resolve;
    change.onerror = function () {
      reject(change.error);
    };
  });
}

// When you delete a file, its copy stays for a while, so Undo works.
// The next time you sign in, we remove the files that your account doesn't
// use any more. We never touch the files of another account.
async function cleanStorage() {
  const mine = inAccount("");
  const used = new Set(allFiles().map(function (doc) {
    return inAccount(doc.id);
  }));
  const oneHour = 60 * 60 * 1000;
  const storage = await openStorage();
  const request = storage.transaction("files", "readwrite").objectStore("files").openCursor();
  request.onsuccess = function () {
    const cursor = request.result;
    if (cursor) {
      if (cursor.key.startsWith(mine) && !used.has(cursor.key) && Date.now() - cursor.value.added > oneHour) {
        cursor.delete();
      }
      cursor.continue();
    }
  };
}

// Files from before the accounts: "c12" becomes "accounts/a1/c12".
// It's one transaction: all the files are moved, or none.
async function moveOldFiles() {
  const storage = await openStorage();
  return new Promise(function (resolve, reject) {
    const change = storage.transaction("files", "readwrite");
    const files = change.objectStore("files");
    files.openCursor().onsuccess = function (event) {
      const cursor = event.target.result;
      if (cursor) {
        if (!cursor.key.includes("/")) {
          files.put(cursor.value, inAccount(cursor.key));
          cursor.delete();
        }
        cursor.continue();
      }
    };
    change.oncomplete = resolve;
    change.onerror = change.onabort = function () {
      reject(change.error);
    };
  });
}


// ---------- 2. Kinds of files ----------

const fileKinds = {
  pdf: "pdf",
  docx: "word",
  pptx: "slides",
  txt: "text", md: "text", csv: "text",
  jpg: "picture", jpeg: "picture", jfif: "picture", bmp: "picture", png: "picture", gif: "picture", webp: "picture",
  // These can be kept, but not shown here
  doc: "other", ppt: "other", xls: "other", xlsx: "other", odt: "other", odp: "other"
};

// "pdf", "word"... or undefined if we can't keep this file
function fileKind(name) {
  if (name.startsWith("~$") || name.startsWith(".")) {
    return undefined;     // hidden files made by Word or Windows
  }
  return fileKinds[name.split(".").pop().toLowerCase()];
}

// The type that the browser needs to show a file
function fileType(name) {
  const types = {
    pdf: "application/pdf", png: "image/png", gif: "image/gif", webp: "image/webp", bmp: "image/bmp",
    jpg: "image/jpeg", jpeg: "image/jpeg", jfif: "image/jpeg"
  };
  return types[name.split(".").pop().toLowerCase()] || "";
}

function withoutEnding(name) {
  return name.replace(/\.[^.]+$/, "");
}

function fileSize(bytes) {
  return bytes < 1024 * 1024
    ? Math.max(1, Math.round(bytes / 1024)) + " KB"
    : round(bytes / 1024 / 1024) + " MB";
}


// ---------- 3. The two libraries we use ----------
// PDF.js reads PDF files, and fflate opens Word and PowerPoint files.
// They are big, so we load them only when we need them.

const codesFolder = document.currentScript.src.replace(/[^/]*$/, "");
const loadedScripts = {};

function loadScript(name) {
  if (!loadedScripts[name]) {
    loadedScripts[name] = new Promise(function (resolve, reject) {
      const script = document.createElement("script");
      script.src = codesFolder + "lib/" + name;
      script.onload = resolve;
      script.onerror = function () {
        delete loadedScripts[name];
        reject(new Error("The file codes/lib/" + name + " is missing."));
      };
      document.head.appendChild(script);
    });
  }
  return loadedScripts[name];
}

async function openPdf(file) {
  await loadScript("pdf.min.js");
  await loadScript("pdf.worker.min.js");
  return await pdfjsLib.getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false     // safer: a PDF can't run code
  }).promise;
}

// A .docx or .pptx file is really a zip with XML files inside
async function readOffice(file, kind) {
  await loadScript("fflate.js");
  const zip = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: function (entry) {
      return entry.name === "word/document.xml" || /^ppt\/slides\/slide\d+\.xml$/.test(entry.name);
    }
  });
  const names = Object.keys(zip).sort(function (a, b) {
    return a.localeCompare(b, "en", { numeric: true });     // slide2 before slide10
  });
  return names.map(function (name, index) {
    const xml = new DOMParser().parseFromString(fflate.strFromU8(zip[name]), "text/xml");
    const lines = Array.from(xml.getElementsByTagName(kind === "word" ? "w:p" : "a:p")).map(function (line) {
      return Array.from(line.getElementsByTagName(kind === "word" ? "w:t" : "a:t")).map(function (part) {
        return part.textContent;
      }).join("");
    });
    const title = kind === "slides" ? "# Slide " + (index + 1) + "\n" : "";
    return title + lines.join(kind === "word" ? "\n\n" : "\n");     // Word: every line is a paragraph
  }).join("\n\n");
}


// ---------- 4. The text of a file (for Milo) ----------

const fileTexts = {};     // so we read each file only once

// Returns "" if there is no text, for example in a scanned PDF
async function readFileText(doc) {
  if (fileTexts[doc.id] !== undefined) {
    return fileTexts[doc.id];
  }
  const file = await loadFile(doc.id);
  if (!file) {
    throw new Error("The file is not in this browser any more. The student must add the folder again.");
  }

  const kind = fileKind(doc.name);
  let text = "";
  if (kind === "text") {
    text = await file.text();
  } else if (kind === "word" || kind === "slides") {
    text = await readOffice(file, kind);
  } else if (kind === "pdf") {
    const pdf = await openPdf(file);
    const pages = [];
    for (let number = 1; number <= Math.min(pdf.numPages, 200); number++) {
      const content = await (await pdf.getPage(number)).getTextContent();
      const words = content.items.map(function (item) {
        return item.str + (item.hasEOL ? "\n" : "");
      }).join("");
      if (words.trim()) {
        pages.push("[Page " + number + "]\n" + words);
      }
    }
    text = pages.join("\n");
    pdf.destroy();
  }
  fileTexts[doc.id] = text.trim();
  return fileTexts[doc.id];
}
