// ============================================================
// online-accounts.js : accounts that work on every computer.
//
// They are used when the address of the server is written in
// online-ai.js. The accounts and the notebooks are then in a database
// (see ai-server/worker.js). Without a server, the accounts stay in
// this browser (see accounts.js).
//
// This browser always keeps a copy of the notebook too, so nothing is
// lost when the internet stops. Your chats are only here.
// ============================================================

const ACCOUNT_SERVER = AI_SERVER ? new URL("/account", AI_SERVER).href : "";

let session = "";     // the key that says to the server who we are

async function askAccountServer(message, isLastMoment) {
  let response;
  let answer;
  try {
    response = await fetch(ACCOUNT_SERVER, {
      method: "POST",
      body: JSON.stringify(message),
      keepalive: isLastMoment === true,     // send it even if the page closes
      signal: AbortSignal.timeout(30000)
    });
    answer = await response.json();
  } catch (error) {
    console.error(error);
    const problem = new Error("The server doesn't answer. Check your internet connection.");
    problem.isDown = true;
    throw problem;
  }
  if (!response.ok) {
    const problem = new Error(answer.problem);
    problem.code = answer.code;
    problem.answer = answer;
    problem.isDown = response.status >= 500;
    throw problem;
  }
  return answer;
}


// ---------- 1. Create, sign in, forgot ----------
// accounts.js calls these functions when there is a server.

let ticket = "";     // the server gives it when the code of the email is right

const onlineActions = {
  sendCode: function (email) {
    return askAccountServer({ action: "send", email: email });
  },
  // Returns true if there is already an account with this email
  checkCode: async function (email, code) {
    const answer = await askAccountServer({ action: "check", email: email, code: code });
    ticket = answer.ticket;
    return answer.exists;
  },
  create: async function (email, password, wantsToStay) {
    const old = findAccount(email);     // an account that was only in this browser goes online
    const notebook = (old && localStorage.getItem("accounts/" + old.id + "/notebook")) || JSON.stringify(emptyData());
    return await enterOnline("create", email, password, wantsToStay, { ticket: ticket, notebook: notebook });
  },
  "sign-in": async function (email, password, wantsToStay) {
    const known = findAccount(email);
    const proof = ticket ? { ticket: ticket } : { device: known.device };
    return await enterOnline("sign-in", email, password, wantsToStay, proof);
  },
  forgot: async function (email, password, wantsToStay) {
    return await enterOnline("forgot", email, password, wantsToStay, { ticket: ticket });
  }
};

// The password never leaves this browser. We send a key made from it.
async function passwordKey(email, password) {
  return await hashPassword(password, "study-helper:" + email, 600000);
}

async function enterOnline(action, email, password, wantsToStay, more) {
  let answer;
  try {
    answer = await askAccountServer({
      action: action, email: email, key: await passwordKey(email, password), stay: wantsToStay, ...more
    });
  } catch (problem) {
    if (problem.code === "no_ticket" && more.device) {
      forgetDevice(email);     // this browser isn't known any more: ask for the code again
    }
    throw problem;
  }
  ticket = "";
  session = answer.session;
  const one = rememberHere(email, answer.device);
  saveSession(one, wantsToStay);
  return { account: one, notebook: chooseNotebook(one, answer) };
}

// Put this account in the list of this browser, without any password code
function rememberHere(email, device) {
  const found = findAccount(email);
  const one = { id: found ? found.id : "a" + Date.now(), email: email, isOnline: true, device: device };
  const others = readAccounts().filter(function (other) {
    return other.id !== one.id;
  });
  save("accounts/list", JSON.stringify([...others, one]));
  return one;
}

function forgetDevice(email) {
  const found = findAccount(email);
  if (found) {
    updateAccount({ ...found, device: "" });
  }
}

// Does this browser know this account? Then the password is enough
function isKnownHere(email) {
  const found = findAccount(email);
  return Boolean(ACCOUNT_SERVER && found && found.isOnline && found.device);
}

function save(name, value) {
  try {
    localStorage.setItem(name, value);
  } catch (error) {
    console.error(error);     // blocked or full: the notebook is still online
  }
}

// "Keep me signed in": the key stays when the browser is closed
function saveSession(one, wantsToStay) {
  try {
    sessionStorage.setItem("session", session);
    if (wantsToStay) {
      localStorage.setItem("accounts/" + one.id + "/session", session);
    }
  } catch (error) {
    // not important: the site asks for the password again
  }
}


// ---------- 2. Opening the notebook again ----------

// The page was refreshed, or this person stays signed in
async function openOnlineAccount(one) {
  get("sign-title").textContent = "Welcome back";
  get("sign-text").textContent = "Opening your notebook...";
  get("step-email").hidden = true;
  get("sign-button").hidden = true;
  session = sessionStorage.getItem("session") || localStorage.getItem("accounts/" + one.id + "/session") || "";
  try {
    const answer = await askAccountServer({ action: "load", session: session });
    openAccount(one, chooseNotebook(one, answer));
  } catch (error) {
    if (error.isDown && localStorage.getItem("accounts/" + one.id + "/notebook")) {
      // No internet: open the copy that is in this browser
      const here = readOnlineState(one);
      version = here.version;
      firstNew = here.firstNew;
      hasNews = here.hasNews;
      openAccount(one);
      showSync("No connection. Your changes stay in this browser and go online later.");
    } else {
      showStep("start");
      get("sign-error").textContent = error.message;
    }
  }
}


// ---------- 3. Keeping the notebook the same everywhere ----------
// Each time the notebook is saved online, its version goes up by 1.

let version = 0;          // the version that we have here
let firstNew = 1;         // items with this number, or more, were added after that version
let hasNews = false;      // are there changes that are not online yet?
let isUploading = false;
let uploadTimer = 0;

function readOnlineState(one) {
  try {
    return JSON.parse(localStorage.getItem("accounts/" + one.id + "/online")) || { version: 0, hasNews: false, firstNew: 1 };
  } catch (error) {
    return { version: 0, hasNews: false, firstNew: 1 };
  }
}

function saveOnlineState() {
  save(inAccount("online"), JSON.stringify({ version: version, hasNews: hasNews, firstNew: firstNew }));
}

// Which notebook do we open: the one of the server, or the copy that is here?
// Ours is important only if it has changes that the server never received.
function chooseNotebook(one, answer) {
  const here = readOnlineState(one);
  const copy = localStorage.getItem("accounts/" + one.id + "/notebook");
  version = answer.version;
  firstNew = readNotebook(answer.notebook).nextId;
  hasNews = here.hasNews && copy !== null;
  if (hasNews) {
    firstNew = here.firstNew;
    uploadTimer = setTimeout(upload, 1500);
    return here.version === answer.version ? copy
      : JSON.stringify(putTogether(readNotebook(copy), readNotebook(answer.notebook)).notebook);
  }
  if (here.version === 0 && copy !== null && copy !== answer.notebook) {
    save("accounts/" + one.id + "/notebook-before", copy);     // from an account that was only here
  }
  return answer.notebook;
}

// data.js calls this after each change. We wait a moment, so many quick
// changes are sent only once.
function uploadLater() {
  if (!account || !account.isOnline) {
    return;
  }
  hasNews = true;
  saveOnlineState();
  clearTimeout(uploadTimer);
  uploadTimer = setTimeout(upload, 1500);
}

async function upload(isLastMoment) {
  if (!account || !account.isOnline || !hasNews || isUploading) {
    return;
  }
  isUploading = true;
  hasNews = false;     // a new change during the upload makes it true again
  let wait = 1500;
  const nextId = data.nextId;
  try {
    const answer = await askAccountServer({
      action: "save", session: session, version: version, notebook: JSON.stringify(data)
    }, isLastMoment);
    version = answer.version;
    firstNew = nextId;
    showSync("");
  } catch (error) {
    if (error.code === "newer") {
      useNotebookOf(error.answer);
    } else if (error.code === "signed_out") {
      hasNews = true;
      showSync("Not saved online: sign out, then sign in again.");
      isUploading = false;
      saveOnlineState();
      return;
    } else {
      hasNews = true;
      wait = 20000;
      showSync("Not saved online yet. I'll try again.");
    }
  }
  isUploading = false;
  saveOnlineState();
  if (hasNews) {
    clearTimeout(uploadTimer);
    uploadTimer = setTimeout(upload, wait);
  }
}

// Another computer has changed the notebook: take the newest one, and add
// what was added here in the meantime
function useNotebookOf(answer) {
  const isSame = answer.notebook === JSON.stringify(data);
  const together = putTogether(data, readNotebook(answer.notebook));
  version = answer.version;
  firstNew = readNotebook(answer.notebook).nextId;
  hasNews = together.count > 0;     // then we send it again
  if (!isSame) {
    data = together.notebook;
    undoList = [];
    save(inAccount("notebook"), JSON.stringify(data));
    showEverything();
    sendFiles();     // maybe there are new files too
    showNotice("Your notebook was changed on another computer. " +
      (hasNews ? "I put the two together." : "This is the newest one."));
  }
}

// mine: the notebook that is here. newest: the one of the server.
function putTogether(mine, newest) {
  let count = 0;
  for (const name of listNames) {
    count = count + addMyNews(mine[name], newest[name]);
  }
  newest.nextId = Math.max(newest.nextId, mine.nextId);
  sortByDate(newest);
  return { notebook: newest, count: count };
}

// A subject has a list of folders, and a folder has a list of files, so
// this function calls itself for the lists that are inside.
function addMyNews(mine, newest) {
  let count = 0;
  for (const item of mine) {
    const same = newest.find(function (one) {
      return one.id === item.id;
    });
    if (same) {
      for (const inside of ["folders", "files"]) {
        if (item[inside] && same[inside]) {
          count = count + addMyNews(item[inside], same[inside]);
        }
      }
    } else if (parseInt(item.id.slice(1)) >= firstNew) {     // "t12xkqpa" has the number 12
      newest.push(item);
      count = count + 1;
    }
  }
  return count;
}

// You come back to this tab: did another computer change something?
async function lookForNews() {
  const isBusy = !account || !account.isOnline || hasNews || isUploading || get("ask-send").hidden;
  if (document.hidden || isBusy) {
    return;
  }
  try {
    const answer = await askAccountServer({ action: "load", session: session });
    if (answer.version > version && !hasNews && !isUploading) {
      useNotebookOf(answer);
      saveOnlineState();
    }
  } catch (error) {
    // not important: we look again next time
  }
}

document.addEventListener("visibilitychange", lookForNews);
window.addEventListener("pagehide", function () {
  upload(true);     // the last chance to send the changes
});

// A small text under the email, only when there is a problem
function showSync(text) {
  get("sync-text").textContent = text;
}


// ---------- 4. Leaving, and deleting the account ----------

async function leaveOnline() {
  await upload();
  try {
    await askAccountServer({ action: "sign-out", session: session });
  } catch (error) {
    // no internet: the key stops working by itself later
  }
  localStorage.removeItem(inAccount("session"));
  sessionStorage.removeItem("session");
  if (!hasNews) {
    localStorage.removeItem(inAccount("notebook"));     // it's safe online
  }
}

async function deleteOnline(password) {
  clearTimeout(uploadTimer);
  await askAccountServer({ action: "delete", session: session, key: await passwordKey(account.email, password) });
  hasNews = false;
}
