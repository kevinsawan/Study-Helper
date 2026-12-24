// ============================================================
// wake.js : the wake-up screen.
//
// When the site opens, a screen covers everything until Milo is
// awake. In index.html the site starts with the attribute "inert",
// which blocks the mouse, the fingers AND the keyboard.
// ============================================================

// Put Milo's portrait everywhere it belongs (the drawing is in index.html)
for (const place of document.querySelectorAll(".milo-place")) {
  place.appendChild(get("milo-art").content.cloneNode(true));
}

let isLocked = true;
let wakePercent = 0;

// Show what Milo is doing. Without a percent, the bar is hidden.
function showWaking(text, percent) {
  if (!isLocked) {
    return;
  }
  const name = data.look.agentName;
  get("wake-title").textContent = name + " is waking up";
  get("wake-text").textContent = text;
  get("wake-choice").hidden = true;
  get("wake-bar").hidden = percent === undefined;
  if (percent !== undefined) {
    wakePercent = Math.max(wakePercent, percent);     // never go backwards
    get("wake-progress").style.width = wakePercent + "%";
    get("wake-percent").textContent = wakePercent + "%";
    get("wake-milo").classList.toggle("asleep", wakePercent < 60);     // he opens his eyes
  }
}

// Milo can't wake up alone: he must be downloaded, or there is a problem.
// Without the second button, nobody could ever open the site here.
function showWakeProblem() {
  const name = data.look.agentName;
  wakePercent = 0;
  get("wake-milo").classList.add("asleep");
  get("wake-title").textContent = name + " is asleep";
  get("wake-text").textContent = get("agent-status").textContent;
  get("wake-bar").hidden = true;
  get("wake-choice").hidden = false;
  if (localModel === "") {
    get("wake-start").textContent = "Try again";
  } else {
    get("wake-start").textContent = get("ai-button").textContent;
  }
  get("wake-skip").textContent = "Open without " + name;
}

function unlockSite() {
  isLocked = false;
  get("wake").hidden = true;
  get("site").inert = false;
  openFirstChat();
}

// Wait for the sign-in and for Milo, then open the site.
// Milo already wakes up while you type your password.
async function openWhenAwake() {
  await waitForAccount;
  await brainReady;
  if (localLoading) {
    await localLoading;
  }
  if (brain === "simple") {
    showWakeProblem();
  } else {
    unlockSite();
  }
}

get("wake-start").addEventListener("click", async function () {
  if (localModel === "") {
    location.reload();     // for example, to connect to Claude again
    return;
  }
  localLoading = turnOnLocalAI();
  await localLoading;
  if (brain === "simple") {
    showWakeProblem();
  } else {
    unlockSite();
  }
});
get("wake-skip").addEventListener("click", unlockSite);
