// ============================================================
// Code.gs : the small mail server of Study Helper.
//
// This file does NOT run in the site. You paste it in Google Apps
// Script (see HOW-TO.txt), and it runs on Google's computers, with
// your Google account. It does two things:
//   send   makes a 6-digit code and sends it to an email address
//   check  says if the code that the student wrote is correct
//
// The code never goes to the site, so nobody can read it there.
// ============================================================

const MINUTES = 10;       // how long a code works
const MOST_TRIES = 5;     // wrong codes before we need a new one
const MOST_EMAILS = 5;    // emails to the same address in one hour

// Google calls this function when the site sends a message
function doPost(request) {
  let answer;
  const lock = LockService.getScriptLock();     // one message at a time
  lock.waitLock(10000);
  try {
    const message = JSON.parse(request.postData.contents);
    const email = String(message.email || "").trim().toLowerCase();
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) || email.length > 100) {
      answer = { ok: false, problem: "This email address isn't correct." };
    } else if (message.action === "send") {
      answer = sendCode(email);
    } else if (message.action === "check") {
      answer = checkCode(email, String(message.code || ""));
    } else {
      answer = { ok: false, problem: "Unknown action." };
    }
  } catch (error) {
    console.error(error);
    answer = { ok: false, isDown: true, problem: "The mail server has a problem. Try again later." };
  }
  lock.releaseLock();
  return ContentService.createTextOutput(JSON.stringify(answer)).setMimeType(ContentService.MimeType.JSON);
}

// Open the address of the server in a browser to see if it works
function doGet() {
  return ContentService.createTextOutput("The mail server of Study Helper works.");
}

function sendCode(email) {
  const cache = CacheService.getScriptCache();     // a memory that forgets after some time
  if (cache.get("wait:" + email)) {
    return { ok: true, isOld: true };     // we sent one less than a minute ago
  }
  const sent = Number(cache.get("sent:" + email)) || 0;
  if (sent >= MOST_EMAILS) {
    return { ok: false, problem: "Too many codes for this email. Try again in one hour." };
  }
  // Google lets a normal account send 100 emails a day. Keep some for you.
  if (MailApp.getRemainingDailyQuota() < 20) {
    return { ok: false, isDown: true, problem: "Too many emails today. Try again tomorrow." };
  }

  const code = makeCode();
  MailApp.sendEmail({
    to: email,
    name: "Study Helper",
    subject: code + " is your Study Helper code",
    body: "Hello!\n\nYour code is " + code + "\n\nWrite it in Study Helper. It works for " + MINUTES +
      " minutes.\nIf you didn't ask for a code, ignore this email."
  });
  cache.put("code:" + email, JSON.stringify({ code: code, tries: 0 }), MINUTES * 60);
  cache.put("wait:" + email, "yes", 60);
  cache.put("sent:" + email, String(sent + 1), 60 * 60);
  return { ok: true };
}

function checkCode(email, code) {
  const cache = CacheService.getScriptCache();
  const saved = JSON.parse(cache.get("code:" + email));
  if (!saved) {
    return { ok: false, problem: "This code is too old. Ask for a new one." };
  }
  if (saved.code === code) {
    cache.remove("code:" + email);     // a code works only once
    cache.remove("wait:" + email);
    return { ok: true };
  }
  saved.tries = saved.tries + 1;
  if (saved.tries >= MOST_TRIES) {
    cache.remove("code:" + email);
    cache.remove("wait:" + email);
    return { ok: false, problem: "Too many wrong codes. Ask for a new one." };
  }
  cache.put("code:" + email, JSON.stringify(saved), MINUTES * 60);
  return { ok: false, problem: "Wrong code. You can try " + (MOST_TRIES - saved.tries) + " more times." };
}

// 6 random digits. Google's getUuid is much harder to guess than Math.random.
function makeCode() {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid());
  let number = 0;
  for (let i = 0; i < 6; i++) {
    number = number * 256 + (bytes[i] & 255);
  }
  return String(number % 1000000).padStart(6, "0");
}
