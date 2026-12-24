// ============================================================
// local-ai.js : a real AI that runs on this computer.
//
// The AI is "LFM2.5" (by Liquid AI), a small open model made to be fast.
// It knows English, French and Arabic. The library WebLLM runs
// it with the graphics chip, directly inside the browser. It is
// downloaded once and saved by the browser. After that, your
// messages never leave the computer.
//
// Used when the site is opened from a folder. The online version
// uses Claude, which is bigger and smarter.
// ============================================================

const LOCAL_LIBRARY = "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/lib/index.js";

// Two sizes. "f16" is faster, but some graphics chips need "f32".
const localSizes = {
  normal: { name: "LFM2.5-1.2B-Instruct", download: "663 MB" },
  light: { name: "LFM2.5-350M", download: "204 MB" }
};

let localSize = readSetting("milo-ai-choice") === "light" ? "light" : "normal";
let localEngine = null;     // the AI, when it is ready
let localLoading = null;    // a promise, while the AI is starting
let localChat = [];         // the conversation, exactly as the AI knows it
let lastSent = [];          // the messages we sent the last time

// How much of a lesson the AI reads at once. If the graphics chip
// crashes, we make this smaller, and we remember it for next time.
let lessonTokens = Number(readSetting("milo-lesson-tokens")) || 800;

function readSetting(name) {
  try {
    return localStorage.getItem(name) || "";
  } catch (error) {
    return "";
  }
}

function saveSetting(name, value) {
  try {
    localStorage.setItem(name, value);
  } catch (error) {
    // the browser blocks the storage: we only forget it next time
  }
}


// ---------- 1. Starting the AI ----------

// Which version fits this graphics chip? Returns "" if none does.
async function findLocalModel() {
  try {
    const chip = await navigator.gpu.requestAdapter();
    if (!chip) {
      return "";
    }
    const kind = chip.features.has("shader-f16") ? "f16" : "f32";
    return localSizes[localSize].name + "-q4" + kind + "_1-MLC";
  } catch (error) {
    return "";     // this browser has no WebGPU
  }
}

// Did the student already turn on this AI, in this browser?
function wasLocalUsed(model) {
  return readSetting("milo-local-ai") === model;
}

// Are its files still saved? (A browser can delete them to free space.)
async function isLocalSaved(model) {
  try {
    const library = await import(LOCAL_LIBRARY);
    return await library.hasModelInCache(model);
  } catch (error) {
    return false;
  }
}

// Two tabs with the AI would need twice the memory, and crash. So Milo is
// only in ONE tab: the newest one. For this we use "locks". A lock is like
// a key that only one tab can hold:
//   milo-owner : the newest tab takes this key from the other tab
//   milo-chip  : a tab gives it back when its AI has left the graphics chip
let isHere = false;         // is Milo in this tab?
let leaveChip = null;       // a function that gives back the second key

function moveHere() {
  if (isHere) {
    return Promise.resolve();
  }
  isHere = true;
  if (!navigator.locks) {
    return Promise.resolve();
  }

  // A promise that never ends keeps the key until the tab closes. When
  // another tab takes it ("steal"), we get an AbortError.
  navigator.locks.request("milo-owner", { steal: true }, function () {
    return new Promise(function () {});
  }).catch(function (error) {
    if (error.name === "AbortError") {
      leaveThisTab();
    }
  });

  return new Promise(function (resolve) {
    navigator.locks.request("milo-chip", function () {
      return new Promise(function (release) {
        leaveChip = release;
        resolve();
      });
    }).catch(resolve);
    setTimeout(resolve, 20000);     // the other tab doesn't answer: go on
  });
}

// Another tab wants Milo: stop the AI here and free the graphics chip
async function leaveThisTab() {
  isHere = false;
  if (stopper) {
    stopper.abort();
  }
  await localLoading;     // it may still be starting
  try {
    await localEngine.unload();
  } catch (error) {
    // it was not running
  }
  localEngine = null;
  localChat = [];
  setBrain("simple");
  get("agent-status").textContent = "I'm in your newest tab now. Click the button to bring me back here.";
  if (leaveChip) {
    leaveChip();
    leaveChip = null;
  }
}

// Download it (the first time) and start it
async function startLocalAI(model, showProgress) {
  await moveHere();
  const library = await import(LOCAL_LIBRARY);
  localEngine = await library.CreateMLCEngine(model, {
    initProgressCallback: function (report) {
      showProgress(Math.round(report.progress * 100));
    }
  });
  protectChip(model);
  saveSetting("milo-local-ai", model);
}

// The library gives the graphics chip up to 1024 tokens at once. On a basic
// chip this takes so long that Windows thinks it is frozen, and resets it.
// We give small pieces instead, and wait until each piece is finished.
function protectChip(model) {
  const pipeline = localEngine.loadedModelIdToPipeline?.get(model);
  if (!pipeline || !(pipeline.prefillChunkSize > 128)) {
    return;
  }
  pipeline.prefillChunkSize = 128;
  const forward = pipeline.embedAndForward;
  pipeline.embedAndForward = async function (pieces, length) {
    const result = await forward.call(pipeline, pieces, length);
    if (length > 1) {
      await pipeline.sync();
    }
    return result;
  };
}


// ---------- 2. Chatting ----------

// It is fast only if it can reuse its memory: when the instructions and
// the old messages are EXACTLY the same as last time, it reads only the
// new message. So we never change them, we only add to the end.
async function chatLocalAI(instructions, message, showText, signal, maxLength) {
  // Its memory is limited: when the chat is long, forget the oldest part.
  // We forget a lot at once, because after that it must read everything again.
  const maxTokens = 2400;
  const keepTokens = 900;
  let length = localChat.reduce(function (sum, turn) {
    return sum + countTokens(turn.content);
  }, countTokens(message));
  const isFull = length > maxTokens;
  while (isFull && length > keepTokens && localChat.length > 0) {
    length = length - countTokens(localChat[0].content) - countTokens(localChat[1].content);
    localChat = localChat.slice(2);     // one question and its answer
  }

  const question = { role: "user", content: message };
  const messages = [{ role: "system", content: instructions }, ...localChat, question];
  const answer = await askLocalAI(messages, showText, signal, maxLength);
  if (answer) {
    localChat = [...lastSent.slice(1), { role: "assistant", content: answer }];
  }
  return withoutThinking(answer);
}

// Before the student writes, the AI already reads its instructions and the
// chat. So the real answer starts sooner. The student doesn't see this.
let warming = null;     // a promise, while the AI is reading

function warmUp(text) {
  if (brain === "local") {
    // Only one of these at the end of the chat, not many
    if (localChat.length >= 2 && localChat[localChat.length - 2].content.endsWith("Say only: OK")) {
      localChat = localChat.slice(0, -2);
    }
    warming = chatLocalAI(writeChatInstructions(), text + " Say only: OK", function () {}, new AbortController().signal, 5)
      .catch(console.error);
  }
}

// AIs count in "tokens", which are pieces of words. This is only a guess:
// about 3 normal letters, or 1.6 Arabic or accented letters, for one token.
function countTokens(text) {
  const special = (text.match(/[^\x00-\x7f]/g) || []).length;
  return Math.ceil((text.length - special) / 3 + special / 1.6);
}

// Ask the AI. If the graphics chip crashes, restart the AI and
// try once more with a shorter text.
async function askLocalAI(messages, showText, signal, maxLength) {
  lastSent = messages;
  try {
    return await runLocalAI(messages, showText, signal, maxLength);
  } catch (error) {
    if (signal.aborted || !isHere) {
      throw error;     // stopped by the student, or Milo went to another tab
    }
    console.error(error);
  }

  lessonTokens = Math.max(250, Math.round(lessonTokens / 2));
  saveSetting("milo-lesson-tokens", lessonTokens);
  get("agent-status").textContent = "That was too heavy for my graphics chip. Restarting, one moment...";
  try {
    await restartLocalAI();
    lastSent = shortenMessages(messages);
    return await runLocalAI(lastSent, showText, signal, maxLength);
  } catch (error) {
    error.isFromAI = true;     // twice: the AI is really the problem
    throw error;
  }
}

async function restartLocalAI() {
  try {
    await localEngine.unload();
  } catch (error) {
    // it has crashed, so it can't close properly
  }
  await startLocalAI(localModel, function (percent) {
    get("agent-status").textContent = "Restarting my AI: " + percent + "%";
  });
  setBrain("local");
}

// Only the instructions and the last message, with half of a long lesson
function shortenMessages(messages) {
  const last = messages[messages.length - 1];
  const text = last.content.length > 1200
    ? last.content.slice(0, Math.max(1000, Math.round(last.content.length / 2)))
    : last.content;
  return [messages[0], { role: "user", content: text }];
}

// One try. Shows the answer while it is written, and returns the complete
// text. If showText returns true, we have enough and the AI stops.
async function runLocalAI(messages, showText, signal, maxLength) {
  if (signal.aborted) {
    return "";
  }
  function stop() {
    localEngine.interruptGenerate();
  }
  signal.addEventListener("abort", stop);

  let text = "";
  let lastShown = 0;
  try {
    const stream = await localEngine.chat.completions.create({
      messages: messages,
      stream: true,
      temperature: 0.3,     // low: more serious, fewer inventions
      max_tokens: maxLength || 900
    });
    for await (const part of stream) {
      if (signal.aborted) {
        stop();     // it was cancelled while it was waiting for its turn
      }
      text = text + (part.choices[0]?.delta?.content || "");
      // Drawing the text uses the same graphics chip as the AI, so not for every word
      if (Date.now() - lastShown > 150 && withoutThinking(text)) {
        lastShown = Date.now();
        if (showText(withoutThinking(text)) === true) {
          stop();
        }
      }
    }
    if (withoutThinking(text)) {
      showText(withoutThinking(text));
    }
  } finally {
    signal.removeEventListener("abort", stop);
  }
  return text;
}

// Some models write their thoughts between <think> and </think>
function withoutThinking(text) {
  return text.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();
}
