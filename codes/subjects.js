// ============================================================
// subjects.js : the Subjects page.
//
//   subject  > chapter (a folder from the laptop) > files
//   Physics  > Mechanics                          > lesson.pdf
//
// The names are saved with the rest of the notebook (data.js),
// the files themselves are saved by files.js.
// ============================================================

let openSubjectId = "";     // which subject is open, "" for the list
let openFileId = "";        // which file is open in the reader
const openFolders = new Set();     // the ids of the chapters that are open

const MAX_FILES = 300;
const MAX_SIZE = 1024 * 1024 * 1024;     // 1 GB for one folder

const folderColors = ["#40618a", "#5b6b7e", "#43707a"];     // blue, grey, blue-green
const kindShort = { pdf: "PDF", word: "Word", slides: "PPT", text: "Text", picture: "Photo", other: "File" };


// ---------- 1. Showing the right part ----------

function showSubjects() {
  const subject = findItem(openSubjectId);
  const doc = findItem(openFileId);
  if (!subject) {
    openSubjectId = "";
  }
  if (!doc && openFileId) {
    closeFile();     // it was deleted
  }

  get("subjects-list").hidden = Boolean(subject);
  get("subject-view").hidden = !subject || Boolean(doc);
  get("reader").hidden = !subject || !doc;

  if (!subject) {
    showSubjectCards();
  } else if (!doc) {
    showSubject(subject);
  }
}

function openSubject(id) {
  openSubjectId = id;
  openFileId = "";
  openFolders.clear();     // all the chapters are closed at the start
  showSubjects();
  showPage("subjects");
}

function countText(number, word) {
  return number + " " + word + (number === 1 ? "" : "s");
}


// ---------- 2. The list of subjects ----------

function showSubjectCards() {
  const list = get("subject-cards");
  list.innerHTML = "";
  data.subjects.forEach(function (subject, index) {
    const card = create("button", "", "folder-card");
    card.type = "button";
    card.style.setProperty("--folder", folderColors[index % folderColors.length]);
    card.appendChild(create("strong", subject.name));
    if (highlighted.includes(subject.id)) {
      card.classList.add("changed");
    }
    card.addEventListener("click", function () {
      openSubject(subject.id);
    });
    list.appendChild(card);
  });

  // Offer the subjects that already are in the grades and exams
  const known = new Set(data.subjects.map(function (subject) {
    return subject.name.toLowerCase();
  }));
  const names = new Set(data.grades.concat(data.exams).map(function (item) {
    return item.subject;
  }).filter(function (name) {
    return !known.has(name.toLowerCase());
  }));
  const ideas = get("subject-ideas");
  ideas.innerHTML = "";
  ideas.hidden = names.size === 0;
  if (names.size > 0) {
    ideas.appendChild(create("span", "From your grades and exams:"));
  }
  for (const name of names) {
    const button = create("button", "Add " + name);
    button.type = "button";
    button.addEventListener("click", function () {
      addSubjectByHand(name);
    });
    ideas.appendChild(button);
  }
}

function addSubjectByHand(name) {
  const exists = data.subjects.some(function (subject) {
    return subject.name.toLowerCase() === name.toLowerCase();
  });
  if (exists) {
    showNotice("You already have " + name + ".");
    return;
  }
  rememberForUndo();
  addSubject(name);
  showEverything();
  showNotice("Subject added.");
}


// ---------- 3. One subject, with its chapters ----------

function showSubject(subject) {
  get("subject-name").textContent = subject.name;

  const color = folderColors[data.subjects.indexOf(subject) % folderColors.length];
  const list = get("folder-list");
  list.style.setProperty("--folder", color);
  list.innerHTML = "";
  if (subject.folders.length === 0) {
    list.appendChild(create("p", "Add a folder from your laptop: it becomes one chapter. The site keeps a copy, and your own files don't change.", "empty"));
  }
  for (const folder of subject.folders) {
    list.appendChild(drawChapter(folder));
  }
}

// One chapter: a folder that opens when you click on it
function drawChapter(folder) {
  const box = create("details", "", "chapter");
  if (highlighted.includes(folder.id)) {
    box.classList.add("changed");
  }
  box.open = openFolders.has(folder.id);
  box.addEventListener("toggle", function () {
    if (box.open) {
      openFolders.add(folder.id);
    } else {
      openFolders.delete(folder.id);
    }
  });
  const title = create("summary", "");
  title.appendChild(create("strong", folder.name));
  title.appendChild(create("small", countText(folder.files.length, "file")));
  box.appendChild(title);
  box.appendChild(drawFiles(folder));
  return box;
}

// What we see inside an open chapter
function drawFiles(folder) {
  const inside = create("div", "", "chapter-files");

  // Folders inside this folder become small titles
  let path = "";
  let list = create("ul", "", "list");
  inside.appendChild(list);
  for (const doc of folder.files) {
    if (doc.path !== path) {
      path = doc.path;
      inside.appendChild(create("h3", path.split("/").join(" / ")));
      list = create("ul", "", "list");
      inside.appendChild(list);
    }
    list.appendChild(drawFile(doc));
  }

  inside.appendChild(smallButton("Delete this chapter", function () {
    deleteByHand(folder);
  }));
  return inside;
}

function drawFile(doc) {
  const row = document.createElement("li");
  if (highlighted.includes(doc.id)) {
    row.className = "changed";
  }

  row.appendChild(create("span", kindShort[fileKind(doc.name)], "kind"));

  const open = create("button", withoutEnding(doc.name), "file-name main");
  open.type = "button";
  open.appendChild(create("small", fileSize(doc.size) + onlineText(doc)));
  open.addEventListener("click", function () {
    openFile(doc.id);
  });
  row.appendChild(open);

  const remove = smallButton("Delete", function () {
    deleteByHand(doc);
  });
  remove.setAttribute("aria-label", "Delete " + doc.name);
  row.appendChild(remove);
  return row;
}

// Show one chapter on the screen, already open (Milo uses it)
function openChapter(id) {
  const subject = data.subjects.find(function (one) {
    return one.folders.some(function (folder) {
      return folder.id === id;
    });
  });
  closeFile();
  openSubject(subject.id);
  openFolders.add(id);
  showSubjects();
}


// ---------- 4. Adding a folder from the laptop ----------

// The folder becomes one chapter. The browser gives us all its files,
// with paths like "Mechanics/Part 1/lesson.pdf"
async function addFromLaptop(fileList) {
  const subject = findItem(openSubjectId);
  const all = Array.from(fileList);
  const files = all.filter(function (file) {
    return fileKind(file.name);
  });
  const size = files.reduce(function (sum, file) {
    return sum + file.size;
  }, 0);

  if (!subject || all.length === 0) {
    return;
  }
  const hasHeic = all.some(function (file) {
    return /\.hei[cf]$/i.test(file.name);
  });
  const heicHelp = hasHeic ? " iPhone photos (HEIC) can't be opened: save them as JPG first." : "";
  if (files.length === 0) {
    showNotice("There are no files for studying in it. I can keep PDF, Word, PowerPoint, text and pictures." + heicHelp);
    return;
  }
  if (files.length > MAX_FILES || size > MAX_SIZE) {
    showNotice("This folder is too big (" + files.length + " files, " + fileSize(size) + "). Choose the folder of one chapter.");
    return;
  }

  setCopying("Copying " + countText(files.length, "file") + "...");
  const before = JSON.stringify(data);
  const toSave = [];
  // Without a folder: one file gives its name to the chapter
  const ownName = files.length === 1 ? withoutEnding(files[0].name) : "Files";
  let folder = null;
  for (const file of files) {
    const parts = (file.webkitRelativePath || ownName + "/" + file.name).split("/");
    folder = findOrAddFolder(subject, parts[0]);
    const path = parts.slice(1, -1).join("/");

    // The same file again? Then we only update it
    let doc = folder.files.find(function (one) {
      return one.name === file.name && one.path === path;
    });
    if (!doc) {
      doc = { id: newId("c"), name: file.name, path: path, size: 0 };
      folder.files.push(doc);
    }
    doc.size = file.size;
    delete fileTexts[doc.id];     // read the new version next time
    for (const key in pictureTexts) {
      if (key.split(":")[0] === doc.id) {
        delete pictureTexts[key];
      }
    }
    toSave.push({ id: doc.id, file: file });
  }
  sortFiles(folder);
  subject.folders.sort(byName);

  try {
    await saveFiles(toSave);
    undoList.push(before);
    saveData();
    refusedFiles.clear();     // try again: maybe there is space now
    sendFiles();     // only for online accounts (see online-files.js)
    const skipped = all.length - files.length;
    showNotice("Chapter " + folder.name + ": " + countText(files.length, "file") + " added." +
      (skipped > 0 ? " Skipped " + countText(skipped, "other file") + "." : "") + heicHelp);
  } catch (error) {
    console.error(error);
    data = JSON.parse(before);
    showNotice("The files couldn't be saved. Your browser's storage may be full.");
  }
  setCopying("");
  showEverything();
}

function findOrAddFolder(subject, name) {
  let folder = subject.folders.find(function (one) {
    return one.name === name;
  });
  if (!folder) {
    folder = { id: newId("f"), name: name, files: [] };
    subject.folders.push(folder);
  }
  return folder;
}

// In the order of the names, with "Chapter 2" before "Chapter 10"
function byName(a, b) {
  return a.name.localeCompare(b.name, undefined, { numeric: true });
}

// The files that are in the same small folder stay together
function sortFiles(folder) {
  folder.files.sort(function (a, b) {
    return a.path.localeCompare(b.path, undefined, { numeric: true }) || byName(a, b);
  });
}

function setCopying(text) {
  get("copying").textContent = text;
  get("add-folder").disabled = text !== "";
  get("add-files").disabled = text !== "";
}


// ---------- 5. The reader ----------

let openedPdf = null;
let pdfPage = 1;
let pictureLink = "";
let isZoomed = false;

async function openFile(id) {
  const doc = findItem(id);
  openSubjectId = allFiles().find(function (one) {
    return one.id === id;
  }).subjectId;
  clearReader();
  openFileId = id;
  showSubjects();
  showPage("subjects");
  window.scrollTo(0, 0);

  const chapter = chapterOf(id);
  openFolders.add(chapter.id);     // so it is still open when we go back
  get("reader-back").textContent = "Back to " + chapter.name;
  get("reader-title").textContent = withoutEnding(doc.name);
  const box = get("reader-content");
  box.textContent = "Opening...";
  const kind = fileKind(doc.name);

  try {
    const file = await loadFile(id);
    if (!file) {
      box.textContent = account.isOnline
        ? whyNotHere(doc)
        : "This file is not in this browser any more. Add its folder again.";
      return;
    }
    const pdf = kind === "pdf" ? await openPdf(file) : null;
    const text = ["text", "word", "slides"].includes(kind) ? await readFileText(doc) : "";
    if (openFileId !== id) {
      return;     // the student has already opened something else
    }

    box.textContent = "";
    if (pdf) {
      openedPdf = pdf;
      await showPdfPage(1);
    } else if (kind === "picture") {
      pictureLink = URL.createObjectURL(file);
      const picture = document.createElement("img");
      picture.src = pictureLink;
      picture.alt = doc.name;
      picture.addEventListener("click", function () {
        if (isFullPage()) {
          zoom();
        } else {
          openFullPage();
        }
      });
      box.appendChild(picture);
      showPictureNumber();
    } else if (text) {
      if (kind !== "text") {
        box.appendChild(create("p", "Only the text is shown here. Save a copy to see the pictures and the layout.", "empty"));
      }
      const page = create("div", "", "file-text");
      writeFormatted(page, text);
      box.appendChild(page);
    } else {
      box.textContent = "This kind of file can't be shown here. Save a copy to open it in its own app.";
    }
  } catch (error) {
    console.error(error);
    if (openFileId === id) {
      box.textContent = error.isOffline ? error.message : error.name === "PasswordException"
        ? "This PDF has a password, so it can't be shown here."
        : "This file can't be opened. It may be damaged.";
    }
  }
}

function closeFile() {
  closeFullPage();
  clearReader();
}

function clearReader() {
  openFileId = "";
  isZoomed = false;
  get("reader").classList.remove("zoomed");
  get("zoom").textContent = "Zoom in";
  get("page-number").textContent = "";
  get("page-back").hidden = true;
  get("page-next").hidden = true;
  get("reader-content").textContent = "";
  if (openedPdf) {
    openedPdf.destroy();
    openedPdf = null;
  }
  if (pictureLink) {
    URL.revokeObjectURL(pictureLink);
    pictureLink = "";
  }
}

// "Page 2 of 10", with the buttons blocked at both ends
function showNumber(word, number, total) {
  get("page-number").textContent = word + " " + number + " of " + total;
  get("page-back").hidden = total === 1;
  get("page-next").hidden = total === 1;
  get("page-back").disabled = number === 1;
  get("page-next").disabled = number === total;
}

// Draw one page of the PDF, as wide as the notebook (or the screen)
async function showPdfPage(number) {
  const pdf = openedPdf;
  pdfPage = Math.max(1, Math.min(pdf.numPages, number));
  showNumber("Page", pdfPage, pdf.numPages);

  const wanted = pdfPage;
  const page = await pdf.getPage(wanted);
  const box = get("reader-content");
  const width = Math.min(box.clientWidth, isFullPage() ? 1100 : 900) * (isZoomed ? 1.7 : 1);
  const ratio = window.devicePixelRatio || 1;
  const view = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width * ratio });
  const canvas = document.createElement("canvas");
  canvas.width = view.width;
  canvas.height = view.height;
  canvas.style.width = width + "px";
  await page.render({ canvasContext: canvas.getContext("2d"), viewport: view }).promise;

  // Fast clicks: show only the page that was asked last
  if (openedPdf === pdf && pdfPage === wanted) {
    box.replaceChildren(canvas);
  }
}

// The pictures of the same folder are like the pages of a book
function picturesAround() {
  const current = findItem(openFileId);
  return chapterOf(openFileId).files.filter(function (doc) {
    return doc.path === current.path && fileKind(doc.name) === "picture";
  });
}

function showPictureNumber() {
  const pictures = picturesAround();
  const place = pictures.findIndex(function (doc) {
    return doc.id === openFileId;
  });
  showNumber("Picture", place + 1, pictures.length);
}

// step is 1 (next) or -1 (back)
function turnPage(step) {
  if (openedPdf) {
    showPdfPage(pdfPage + step);
    get("reader").scrollTop = 0;
  } else if (pictureLink) {
    const pictures = picturesAround();
    const place = pictures.findIndex(function (doc) {
      return doc.id === openFileId;
    });
    if (pictures[place + step]) {
      openFile(pictures[place + step].id);
    }
  }
}


// ---------- 6. Full page ----------

function isFullPage() {
  return get("reader").classList.contains("full-page");
}

function openFullPage() {
  get("reader").classList.add("full-page");
  document.body.classList.add("no-scroll");
  // Also hide the browser's own bars, if the browser agrees
  if (get("reader").requestFullscreen) {
    get("reader").requestFullscreen().catch(function () {});
  }
  redrawPdf();
}

function closeFullPage() {
  if (!isFullPage()) {
    return;
  }
  get("reader").classList.remove("full-page");
  document.body.classList.remove("no-scroll");
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(function () {});
  }
  if (isZoomed) {
    zoom();
  } else {
    redrawPdf();
  }
}

function zoom() {
  isZoomed = !isZoomed;
  get("reader").classList.toggle("zoomed", isZoomed);
  get("zoom").textContent = isZoomed ? "Zoom out" : "Zoom in";
  redrawPdf();
}

function redrawPdf() {
  if (openedPdf && !get("page-subjects").hidden) {
    showPdfPage(pdfPage);
  }
}

async function saveCopy() {
  const doc = findItem(openFileId);
  const file = await loadFile(doc.id);
  if (!file) {
    showNotice("This file is not in this browser any more.");
    return;
  }
  try {
    if (downloads) {
      await downloads.save({ filename: doc.name, data: file });
    } else {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = doc.name;
      link.click();
      setTimeout(function () {
        URL.revokeObjectURL(link.href);
      }, 1000);
    }
  } catch (error) {
    if (error.code !== "declined") {
      showNotice("This file couldn't be saved here.");
    }
  }
}


// ---------- 7. Buttons ----------

get("subject-form").addEventListener("submit", function (event) {
  event.preventDefault();
  addSubjectByHand(capital(get("subject-text").value.trim()));
  event.target.reset();
});

get("subjects-back").addEventListener("click", function () {
  openSubject("");
});
get("reader-back").addEventListener("click", function () {
  closeFile();
  showSubjects();
});

get("subject-delete").addEventListener("click", function () {
  deleteByHand(findItem(openSubjectId));
});
get("subject-rename").addEventListener("click", function () {
  get("rename-form").hidden = false;
  get("rename-text").value = findItem(openSubjectId).name;
  get("rename-text").select();
});
get("rename-form").addEventListener("submit", function (event) {
  event.preventDefault();
  rememberForUndo();
  findItem(openSubjectId).name = capital(get("rename-text").value.trim());
  saveData();
  get("rename-form").hidden = true;
  showEverything();
  showNotice("Subject renamed.");
});

// The nice buttons open the hidden file choosers
get("add-folder").addEventListener("click", function () {
  get("folder-input").click();
});
get("add-files").addEventListener("click", function () {
  get("files-input").click();
});
for (const id of ["folder-input", "files-input"]) {
  get(id).addEventListener("change", async function (event) {
    await addFromLaptop(event.target.files);
    event.target.value = "";     // so the same folder can be chosen again
  });
}

get("page-back").addEventListener("click", function () {
  turnPage(-1);
});
get("page-next").addEventListener("click", function () {
  turnPage(1);
});
get("full-open").addEventListener("click", openFullPage);
get("full-close").addEventListener("click", closeFullPage);
get("zoom").addEventListener("click", zoom);

// In full page: the arrows turn the pages, Escape closes it
document.addEventListener("keydown", function (event) {
  if (!isFullPage()) {
    return;
  }
  if (event.key === "Escape") {
    closeFullPage();
  } else if (event.key === "ArrowRight") {
    turnPage(1);
  } else if (event.key === "ArrowLeft") {
    turnPage(-1);
  }
});
let wasFullscreen = false;
document.addEventListener("fullscreenchange", function () {
  if (wasFullscreen && !document.fullscreenElement) {
    closeFullPage();     // the student left with the browser's own Escape
  }
  wasFullscreen = Boolean(document.fullscreenElement);
  redrawPdf();
});

get("reader-save").addEventListener("click", saveCopy);
