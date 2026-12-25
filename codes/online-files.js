// ============================================================
// online-files.js : your chapter files on every device.
//
// Each file is first saved in this browser (see files.js), then a copy
// goes to the server. On another device, a file is downloaded only when
// you open it, and then it stays in that browser too.
// ============================================================

// The same limits are in worker.js
const BIGGEST_ONLINE = 20 * 1024 * 1024;       // one file
const ONLINE_SPACE = 100 * 1024 * 1024;        // all the files of one person

let onlineFiles = null;             // id -> { size, saved }. null: we don't know yet
let canKeepFiles = true;            // false: the server has no storage for files
const refusedFiles = new Set();     // there was no more space for them
let isSending = false;
let mustLookAgain = false;

async function askFileServer(action, id, file) {
  let response;
  try {
    response = await fetch(new URL("/file/" + action, AI_SERVER), {
      method: "POST",
      headers: { "X-Session": session, "X-File": id },
      body: file
    });
  } catch (error) {
    console.error(error);
    const problem = new Error("No connection. This file is online: try again later.");
    problem.isOffline = true;
    throw problem;
  }
  if (!response.ok) {
    const answer = await response.json();
    const problem = new Error(answer.problem);
    problem.code = answer.code;
    throw problem;
  }
  return response;
}

function isFileOnline(doc) {
  const copy = onlineFiles && onlineFiles.get(doc.id);
  return Boolean(copy) && copy.size === doc.size;     // another size: the file was changed
}

// The words after the size of a file, like "240 KB, not online yet"
function onlineText(doc) {
  if (!account.isOnline || !onlineFiles || isFileOnline(doc)) {
    return "";
  }
  if (doc.size > BIGGEST_ONLINE) {
    return ", too big to go online";
  }
  return refusedFiles.has(doc.id) ? ", no more online space" : ", not online yet";
}

// What we say when a file isn't in this browser and isn't online
function whyNotHere(doc) {
  if (!canKeepFiles) {
    return "This file is only in the browser where you added it. To read it here, add its folder again.";
  }
  if (doc.size > BIGGEST_ONLINE) {
    return "This file is too big to go online (more than " + fileSize(BIGGEST_ONLINE) + "). Open it on the device where you added it.";
  }
  return "This file is not online yet. Open the site on the device where you added it, and wait a moment.";
}

// Send the files that are in this browser and not online yet. We call it
// when the account opens, and after you add a chapter.
async function sendFiles() {
  if (!account || !account.isOnline) {
    return;
  }
  if (isSending) {
    mustLookAgain = true;     // you added something during the sending
    return;
  }
  isSending = true;
  try {
    const answer = await askAccountServer({ action: "files", session: session });
    onlineFiles = new Map(answer.files.map(function (file) {
      return [file.id, file];
    }));
    for (const doc of allFiles()) {
      if (!isFileOnline(doc) && !refusedFiles.has(doc.id)) {
        await sendOneFile(doc);
      }
    }
    await removeOldFiles();
  } catch (error) {
    console.error(error);     // the files stay here, and we try again next time
    if (["no_files", "bad_message"].includes(error.code)) {
      canKeepFiles = false;
    }
  }
  isSending = false;
  showSubjects();
  if (mustLookAgain) {
    mustLookAgain = false;
    sendFiles();
  }
}

async function sendOneFile(doc) {
  let used = 0;
  for (const one of onlineFiles.values()) {
    used += one.id === doc.id ? 0 : one.size;
  }
  if (doc.size > BIGGEST_ONLINE) {
    return;
  }
  if (used + doc.size > ONLINE_SPACE) {
    refusedFiles.add(doc.id);
    return;
  }
  const file = await loadFileHere(doc.id);
  if (!file || file.size !== doc.size) {
    return;     // the file is on another device
  }
  try {
    await askFileServer("save", doc.id, file);
    onlineFiles.set(doc.id, { id: doc.id, size: file.size, saved: Date.now() });
  } catch (error) {
    if (error.code !== "no_space") {
      throw error;
    }
    refusedFiles.add(doc.id);     // too many files
  }
  showSubjects();     // the words "not online yet" go away
}

// Files that you deleted. We remove them the next time the account opens,
// so Undo works. A file younger than one hour may be from another device,
// and its name may not be here yet: we keep it.
async function removeOldFiles() {
  if (undoList.length > 0 || hasNews) {
    return;
  }
  const used = new Set(allFiles().map(function (doc) {
    return doc.id;
  }));
  const oneHour = 60 * 60 * 1000;
  const old = Array.from(onlineFiles.values()).filter(function (file) {
    return !used.has(file.id) && Date.now() - file.saved > oneHour;
  }).map(function (file) {
    return file.id;
  });
  if (old.length > 0) {
    await askAccountServer({ action: "remove-files", session: session, version: version, ids: old });
  }
}

// Get a file from the server, and keep it in this browser.
// Returns null if it isn't online.
async function downloadFile(doc) {
  if (!canKeepFiles) {
    return null;
  }
  let bytes;
  try {
    bytes = await (await askFileServer("open", doc.id)).blob();
  } catch (error) {
    if (error.code === "no_file" || error.code === "no_files") {
      return null;
    }
    throw error;
  }
  const file = new File([bytes], doc.name, { type: fileType(doc.name) });
  try {
    await saveFiles([{ id: doc.id, file: file }]);
  } catch (error) {
    console.error(error);     // no space on this device: we can still show it now
  }
  return file;
}
