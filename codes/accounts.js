// ============================================================
// accounts.js : the sign-in screen, and the accounts.
//
// Without a server, the accounts are saved in the browser. With a server,
// they are in a database (see online-accounts.js), and this browser only
// keeps a copy. The names in the storage look like a folder:
//
//   accounts/list          the emails and the password codes
//   accounts/stay          who asked to stay signed in on this laptop
//   accounts/a1/notebook   grades, exams, tasks, subjects, colours
//   accounts/a1/chats      the chats with Milo
//   accounts/a1/c6         a chapter file (in IndexedDB, see files.js)
//
// First you choose: create an account, or sign in. Then the steps are:
// 1. the email, 2. the 6-digit code that we send to this email
// (see mail-server/HOW-TO.txt), 3. the password.
//
// The password itself is NEVER saved. We save a "hash": a code made
// from the password, that can't be turned back into the password.
// ============================================================

let account = null;     // the account that is open: { id, email, salt, hash, rounds, isChecked }
                        // or, with a server: { id, email, isOnline, device }

let accountIsOpen;     // a function, called when somebody has signed in
const waitForAccount = new Promise(function (resolve) {
  accountIsOpen = resolve;
});


// ---------- 1. The list of accounts ----------

function readAccounts() {
  try {
    return JSON.parse(localStorage.getItem("accounts/list")) || [];
  } catch (error) {
    return [];
  }
}

// "notebook" becomes "accounts/a1/notebook"
function inAccount(name) {
  return "accounts/" + account.id + "/" + name;
}

// Kevin@Mail.com and kevin@mail.com are the same address
function cleanEmail(email) {
  return email.trim().toLowerCase();
}


// ---------- 2. The password ----------

// Bytes to text: 255 becomes "ff"
function toHex(bytes) {
  return Array.from(new Uint8Array(bytes)).map(function (byte) {
    return byte.toString(16).padStart(2, "0");
  }).join("");
}

// Make the code of a password. The salt is random and different for each
// account, so two equal passwords have different codes. The 600 000 rounds
// make it slow to guess passwords one after the other.
async function hashPassword(password, salt, rounds) {
  const letters = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", letters.encode(password.normalize()), "PBKDF2", false, ["deriveBits"]);
  return toHex(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: letters.encode(salt), iterations: rounds }, key, 256
  ));
}


// ---------- 3. Create an account, sign in, sign out ----------

function findAccount(email) {
  return readAccounts().find(function (one) {
    return one.email === email;
  });
}

// Change something in one account of the list
function updateAccount(changed) {
  localStorage.setItem("accounts/list", JSON.stringify(readAccounts().map(function (one) {
    return one.id === changed.id ? changed : one;
  })));
}

// Every password gets a new random salt
async function withNewPassword(one, password) {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const rounds = 600000;
  return { ...one, salt: salt, rounds: rounds, hash: await hashPassword(password, salt, rounds) };
}

async function createAccount(email, password) {
  const accounts = readAccounts();
  const made = await withNewPassword({ id: "a" + Date.now(), email: email, isChecked: emailIsChecked }, password);
  const isOldThere = hasOldNotebook();
  try {
    localStorage.setItem("accounts/list", JSON.stringify([...accounts, made]));
  } catch (error) {
    get("sign-guest").hidden = false;
    throw new Error("This browser doesn't let the site save anything, so it can't keep an account.");
  }
  if (isOldThere) {
    account = made;
    try {
      await moveOldNotebook();
    } catch (error) {
      console.error(error);
      localStorage.setItem("accounts/list", JSON.stringify(accounts));     // as before
      throw new Error("The old notebook couldn't be moved into the account. Close the other tabs of this site and try again.");
    }
  }
  return made;
}

async function signIn(email, password) {
  const found = findAccount(email);
  if (await hashPassword(password, found.salt, found.rounds) !== found.hash) {
    throw new Error("Wrong password.");
  }
  if (emailIsChecked && !found.isChecked) {
    found.isChecked = true;     // an account from before the email codes
    updateAccount(found);
  }
  return found;
}

// "I forgot my password": only after the code from the email
async function changePassword(email, password) {
  const changed = await withNewPassword({ ...findAccount(email), isChecked: true }, password);
  updateAccount(changed);
  return changed;
}

// Load everything that belongs to this account, and nothing else.
// notebook is the text that came from the server, if there is one.
function openAccount(found, notebook) {
  account = found;
  try {
    sessionStorage.setItem("account", found.id);     // a refresh of this tab doesn't ask again
  } catch (error) {
    // not important: the site asks again
  }
  data = notebook ? readNotebook(notebook) : loadData();
  if (found.isOnline) {
    save(inAccount("notebook"), JSON.stringify(data));     // the copy for when there is no internet
    saveOnlineState();
  }
  undoList = [];
  startPages();
  cleanStorage().catch(console.error);
  sendFiles();     // only for online accounts
  get("account-email").textContent = found.email;
  get("delete-account").hidden = found.id === "guest";
  get("sign-in").hidden = true;
  get("wake").inert = false;
  accountIsOpen();
}

// "Keep me signed in". localStorage stays when the browser is closed, and
// sessionStorage doesn't. Each user of the laptop has his own localStorage,
// so another Windows user must sign in.
function staySignedIn(wantsToStay) {
  try {
    if (wantsToStay) {
      localStorage.setItem("accounts/stay", account.id);
    } else {
      localStorage.removeItem("accounts/stay");
    }
  } catch (error) {
    // not important: the site asks again
  }
}

// The page starts again, so nothing of this account stays in the memory
async function signOut() {
  get("sign-out").disabled = true;
  if (account.isOnline) {
    await leaveOnline();
  }
  staySignedIn(false);
  sessionStorage.removeItem("account");
  sessionStorage.removeItem("milo-open-chat");
  location.reload();
}

// Delete the account for ever, with everything that belongs to it
async function deleteMyAccount(password) {
  if (account.isOnline) {
    await deleteOnline(password);
  } else if (await hashPassword(password, account.salt, account.rounds) !== account.hash) {
    throw new Error("Wrong password.");
  }
  const mine = inAccount("");
  await deleteFilesOf(mine);
  for (const name of Object.keys(localStorage)) {
    if (name.startsWith(mine)) {
      localStorage.removeItem(name);
    }
  }
  localStorage.setItem("accounts/list", JSON.stringify(readAccounts().filter(function (one) {
    return one.id !== account.id;
  })));
  staySignedIn(false);
  sessionStorage.clear();
  account = null;     // so nothing is saved again when the page closes
  location.reload();
}


// ---------- 4. The notebook from before the accounts ----------
// It goes into the first account that is created.

function hasOldNotebook() {
  try {
    return readAccounts().length === 0 && localStorage.getItem("study-helper") !== null;
  } catch (error) {
    return false;
  }
}

async function moveOldNotebook() {
  const old = JSON.parse(localStorage.getItem("study-helper"));
  if ((old.subjects || []).length > 0) {
    await moveOldFiles();
  }
  moveItem("study-helper", inAccount("notebook"));
  moveItem("milo-chats", inAccount("chats"));
}

function moveItem(from, to) {
  const value = localStorage.getItem(from);
  if (value !== null) {
    localStorage.removeItem(from);     // first: there may be no space for two copies
    try {
      localStorage.setItem(to, value);
    } catch (error) {
      localStorage.setItem(from, value);     // put it back
      throw error;
    }
  }
}


// ---------- 5. The code by email ----------

let emailIsChecked = false;     // did the student write the right code?

// The mail server makes the code, sends it, and checks it. We never see it here.
async function askMailServer(message) {
  let answer;
  try {
    // As plain text, because Google's server doesn't accept the other way from a website
    const response = await fetch(MAIL_SERVER, {
      method: "POST",
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(30000)
    });
    answer = await response.json();
  } catch (error) {
    console.error(error);
    answer = { ok: false, isDown: true, problem: "The mail server doesn't answer. Check your internet connection." };
  }
  if (!answer.ok) {
    const problem = new Error(answer.problem);
    problem.isDown = answer.isDown;
    throw problem;
  }
  return answer;
}

// "Send it again" is blocked for one minute
let resendTimer = 0;

function waitToSendAgain() {
  let seconds = 60;
  clearInterval(resendTimer);
  function show() {
    get("sign-resend").disabled = seconds > 0;
    get("sign-resend").textContent = seconds > 0 ? "Send it again (" + seconds + ")" : "Send it again";
    if (seconds === 0) {
      clearInterval(resendTimer);
    }
    seconds = seconds - 1;
  }
  show();
  resendTimer = setInterval(show, 1000);
}


// ---------- 6. The screen ----------

// What the steps do when the accounts are only in this browser.
// With a server, we use onlineActions instead: the same names.
const localActions = {
  sendCode: function (email) {
    return askMailServer({ action: "send", email: email });
  },
  checkCode: async function (email, code) {
    await askMailServer({ action: "check", email: email, code: code });
    return Boolean(findAccount(email));
  },
  create: async function (email, password) {
    return { account: await createAccount(email, password) };
  },
  "sign-in": async function (email, password) {
    return { account: await signIn(email, password) };
  },
  forgot: async function (email, password) {
    return { account: await changePassword(email, password) };
  }
};

const isOnlineSite = ACCOUNT_SERVER !== "";
const accountActions = isOnlineSite ? onlineActions : localActions;
const hasCodes = isOnlineSite || MAIL_SERVER !== "";

// step is "start", "email", "code", "create", "sign-in" or "forgot"

let step = "start";
let choice = "sign-in";     // what the student chose on the first screen: "create" or "sign-in"
let wantsNewPassword = false;     // "I forgot my password", so ask for a new one after the code

const stepTexts = {
  start: { title: "Welcome", button: "" },
  email: { title: "", button: "Continue" },     // the title depends on the choice
  code: { title: "Check your email", button: "Check the code" },
  create: { title: "Create your account", button: "Create account" },
  "sign-in": { title: "Sign in", button: "Sign in" },
  forgot: { title: "Choose a new password", button: "Save and sign in" }
};

function showStep(name) {
  step = name;
  const email = cleanEmail(get("sign-email").value);
  const isStart = name === "start";
  const isPassword = ["create", "sign-in", "forgot"].includes(name);
  const isNew = name === "create" || name === "forgot";
  const found = findAccount(email);

  get("sign-title").textContent = stepTexts[name === "email" ? choice : name].title;
  get("sign-button").textContent = stepTexts[name].button;
  get("sign-text").textContent = {
    start: "A notebook for your grades, exams, tasks and chapters, with an AI assistant called Milo. Create an account or sign in to open it.",
    email: choice === "sign-in" ? "Write the email of your account."
      : hasOldNotebook() ? "Write your email. The notebook that is already in this browser goes into your account."
        : "Write your email.",
    code: "We sent a code with 6 digits to your email. Look also in the spam folder.",
    create: (emailIsChecked ? "Your email is checked. " : "") + "Now choose a password.",
    "sign-in": (emailIsChecked ? "Your email is checked. " : "") + "Now write your password.",
    forgot: "Your email is checked, so you can choose a new password."
  }[name];
  get("sign-note").textContent = isStart
    ? (isOnlineSite ? "Your account works on every computer." : "Accounts are saved only in this browser, on this computer.")
    : isNew ? "At least 8 characters. Use a password that you don't use on other sites."
      : name !== "email" ? ""
        : hasCodes ? "We send you a code, to check that the email is yours."
          : window.claude ? "This online version can't send emails, so there is no code here."
            : "The email codes are not switched on yet. See mail-server/HOW-TO.txt.";

  get("sign-privacy").hidden = !(isOnlineSite && choice === "create" && (name === "email" || name === "create"));
  get("step-start").hidden = !isStart;
  get("step-email").hidden = isStart;
  get("sign-button").hidden = isStart;
  // A "disabled" part isn't sent and isn't checked by the browser
  get("step-code").hidden = get("step-code").disabled = name !== "code";
  get("step-password").hidden = get("step-password").disabled = !isPassword;
  get("sign-again-box").hidden = get("sign-again").disabled = !isNew;
  get("sign-email").readOnly = name !== "email";
  get("sign-password").minLength = isNew ? 8 : 0;
  get("sign-password").autocomplete = isNew ? "new-password" : "current-password";

  get("sign-back").hidden = isStart;
  get("sign-back").textContent = name === "email" ? "Back" : "Change the email";
  get("sign-change").hidden = true;     // shown when the choice was wrong
  get("sign-resend").hidden = name !== "code";
  get("sign-forgot").hidden = !(name === "sign-in" && (emailIsChecked || isOnlineSite));
  // An account from before the codes can have an email that doesn't exist
  get("sign-skip").hidden = isOnlineSite || !(name === "code" && found && !found.isChecked);

  get("sign-error").textContent = "";
  get("sign-code").value = "";
  get("sign-password").value = "";
  get("sign-again").value = "";
  if (isStart) {
    // The usual button first: "Create" the first time, then "Sign in"
    const isFirstTime = readAccounts().length === 0;
    get("start-create").classList.toggle("light", !isFirstTime);
    get("start-sign-in").classList.toggle("light", isFirstTime);
  } else {
    get(name === "email" ? "sign-email" : name === "code" ? "sign-code" : "sign-password").focus();
  }
}

function choose(name) {
  choice = name;
  wantsNewPassword = false;
  showStep("email");
}

// "Create" with an email that has an account, or "Sign in" with one that has none
function checkChoice(email) {
  if (isOnlineSite) {
    return;     // the server tells us, but only after the code
  }
  const found = findAccount(email);
  if (choice === "create" && found) {
    get("sign-change").textContent = "Sign in";
    get("sign-change").hidden = false;
    throw new Error("You already have an account with this email.");
  }
  if (choice === "sign-in" && !found) {
    get("sign-change").textContent = "Create an account";
    get("sign-change").hidden = false;
    throw new Error("There is no account with this email in this browser.");
  }
}

// What the big button does in each step
async function doStep() {
  const email = cleanEmail(get("sign-email").value);
  const password = get("sign-password").value;

  if (step === "email") {
    emailIsChecked = false;
    ticket = "";
    checkChoice(email);
    if (isKnownHere(email)) {
      showStep("sign-in");     // this browser already checked this email
    } else if (hasCodes) {
      await sendTheCode(email);
    } else {
      showStep(choice);
    }
    return;
  }
  if (step === "code") {
    const exists = await accountActions.checkCode(email, get("sign-code").value);
    emailIsChecked = true;
    afterTheCode(exists);
    return;
  }

  if (step !== "sign-in" && password !== get("sign-again").value) {
    throw new Error("The two passwords are different.");
  }
  const wantsToStay = get("sign-stay").checked;
  const opened = await accountActions[step](email, password, wantsToStay);
  openAccount(opened.account, opened.notebook);
  staySignedIn(wantsToStay);
  get("sign-form").reset();     // the password doesn't stay on the page
}

async function sendTheCode(email) {
  await accountActions.sendCode(email);
  showStep("code");
  waitToSendAgain();
}

// The email is yours. Now: a new password, the password, or a new account?
function afterTheCode(exists) {
  if (wantsNewPassword && exists) {
    showStep("forgot");
    return;
  }
  const wasWrong = choice !== (exists ? "sign-in" : "create");
  choice = exists ? "sign-in" : "create";
  showStep(choice);
  if (wasWrong) {
    get("sign-text").textContent = exists
      ? "You already have an account with this email. Write its password."
      : "There is no account with this email yet. Choose a password to create it.";
  }
}

get("sign-form").addEventListener("submit", async function (event) {
  event.preventDefault();
  get("sign-error").textContent = "";
  get("sign-button").disabled = true;
  if (step === "email") {
    get("sign-skip").hidden = true;     // these were for another email
    get("sign-change").hidden = true;
  }
  try {
    await doStep();
  } catch (error) {
    console.error(error);
    account = null;
    if (error.code === "no_ticket") {
      showStep("email");     // the check of the email is too old: start again
    }
    get("sign-error").textContent = error.message;
    // No internet? You can still open your own notebook with your password
    if (error.isDown && !isOnlineSite && findAccount(cleanEmail(get("sign-email").value))) {
      get("sign-skip").hidden = false;
    }
  }
  get("sign-button").disabled = false;
});

get("sign-resend").addEventListener("click", async function () {
  get("sign-error").textContent = "";
  get("sign-resend").disabled = true;
  try {
    await accountActions.sendCode(cleanEmail(get("sign-email").value));
    waitToSendAgain();
  } catch (error) {
    get("sign-error").textContent = error.message;
    get("sign-resend").disabled = false;
  }
});
get("start-create").addEventListener("click", function () {
  choose("create");
});
get("start-sign-in").addEventListener("click", function () {
  choose("sign-in");
});
get("sign-back").addEventListener("click", function () {
  showStep(step === "email" ? "start" : "email");
});
// The email stays, so the student only clicks "Continue" again
get("sign-change").addEventListener("click", function () {
  choose(choice === "create" ? "sign-in" : "create");
});
get("sign-skip").addEventListener("click", function () {
  emailIsChecked = false;
  showStep("sign-in");
});
get("sign-forgot").addEventListener("click", async function () {
  if (emailIsChecked) {
    showStep("forgot");
    return;
  }
  // This browser is known, so there was no code yet: send one now
  get("sign-error").textContent = "";
  get("sign-forgot").disabled = true;
  try {
    wantsNewPassword = true;
    await sendTheCode(cleanEmail(get("sign-email").value));
  } catch (error) {
    get("sign-error").textContent = error.message;
  }
  get("sign-forgot").disabled = false;
});
get("sign-show").addEventListener("change", function () {
  const type = get("sign-show").checked ? "text" : "password";
  get("sign-password").type = type;
  get("sign-again").type = type;
});
get("sign-guest").addEventListener("click", function () {
  openAccount({ id: "guest", email: "Not saved" });
});
get("sign-out").addEventListener("click", signOut);

// "Delete my account" asks for the password, in a small window
get("delete-account").addEventListener("click", function () {
  get("delete-form").reset();
  get("delete-error").textContent = "";
  get("delete-dialog").showModal();
});
get("delete-cancel").addEventListener("click", function () {
  get("delete-dialog").close();
});
get("delete-form").addEventListener("submit", async function (event) {
  event.preventDefault();
  get("delete-button").disabled = true;
  get("delete-error").textContent = "";
  try {
    await deleteMyAccount(get("delete-password").value);
  } catch (error) {
    console.error(error);
    get("delete-error").textContent = error.message;
  }
  get("delete-button").disabled = false;
});


// ---------- 7. Start ----------

// Called by agent.js when all the files are ready
function startAccounts() {
  let id = "";
  try {
    // This tab was refreshed, or the student asked to stay signed in
    id = sessionStorage.getItem("account") || localStorage.getItem("accounts/stay");
  } catch (error) {
    // the browser blocks the storage: ask to sign in
  }
  const open = readAccounts().find(function (one) {
    return one.id === id;
  });
  if (open && open.isOnline && isOnlineSite) {
    openOnlineAccount(open);
  } else if (open && !isOnlineSite) {
    openAccount(open);
  } else {
    showStep("start");
  }
}
