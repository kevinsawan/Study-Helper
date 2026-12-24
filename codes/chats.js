// ============================================================
// chats.js : the history of the chats with Milo.
//
// Each account has its own chats. A chat is saved in the browser like this:
//   id       a unique number
//   title    the first message, or the name you gave it
//   updated  the time of the last message
//   items    what is shown on the screen, in order
//   turns    what the AI remembers of the conversation
// Only the student can delete a chat: Milo has no tool for it.
// ============================================================

let currentChat = emptyChat();
let chatsInMemory = [];     // used only if the browser blocks the storage


// ---------- 1. Save and load ----------

function emptyChat() {
  return { id: String(Date.now()), title: "", updated: Date.now(), items: [], turns: [] };
}

// Always read the saved list again: another tab may have changed it
function readChats() {
  try {
    const saved = JSON.parse(localStorage.getItem(inAccount("chats")));
    return Array.isArray(saved) ? saved : [];
  } catch (error) {
    return chatsInMemory;
  }
}

function writeChats(chats) {
  chatsInMemory = chats;
  try {
    localStorage.setItem(inAccount("chats"), JSON.stringify(chats));
  } catch (error) {
    showNotice("The history is full or blocked, so this chat isn't saved. Delete some old chats.");
  }
}

// Put the current chat at the top of the list
function saveCurrentChat() {
  currentChat.updated = Date.now();
  const others = readChats().filter(function (chat) {
    return chat.id !== currentChat.id;
  });
  writeChats([currentChat, ...others]);
  rememberOpenChat();
}

// So a refresh of the page opens the same chat again
function rememberOpenChat() {
  try {
    sessionStorage.setItem("milo-open-chat", currentChat.id);
  } catch (error) {
    // not important: the page will start with a new chat
  }
}

// kind is "student", "answer", "action", "links" or "permission"
function addToChat(item) {
  if (item.kind === "student" && !currentChat.title) {
    currentChat.title = item.text.replace(/\s+/g, " ").slice(0, 60);
  }
  currentChat.items.push(item);
  saveCurrentChat();
}


// ---------- 2. New chat, open a chat ----------

// Forget everything that belongs to the chat before
function resetMilo() {
  get("chat").innerHTML = "";
  conversation = [];
  localChat = [];
  recentActions = [];
  offeredPlan = false;
  alwaysAllowed.clear();     // "Always in this chat" ends with the chat
}

function startNewChat() {
  resetMilo();
  currentChat = emptyChat();
  rememberOpenChat();
  showIdeas(firstIdeas());
  closeHistory();
  sayHello();
  warmUp("Hello!");
}

function sayHello() {
  const hello = greeting() +
    (brain === "online" ? " My AI is on the internet, so don't write private information here." : "");
  showInChat(create("p", hello, "message agent-reply"));
  conversation.push({ role: "assistant", content: hello });
}

function openChat(id) {
  const chat = readChats().find(function (one) {
    return one.id === id;
  });
  if (!chat) {
    return false;
  }
  resetMilo();
  currentChat = chat;
  rememberOpenChat();
  for (const item of chat.items) {
    showInChat(drawItem(item));
  }

  // Milo continues where you stopped
  conversation = chat.turns.slice();
  localChat = chat.turns.slice(-4);
  while (localChat.length > 0 && localChat[0].role !== "user") {
    localChat.shift();
  }
  showIdeas(chat.ideas || firstIdeas());
  closeHistory();
  warmUp("Hello again!");
  return true;
}

function drawItem(item) {
  if (item.kind === "answer") {
    const box = create("div", "", "message agent-reply");
    writeFormatted(box, item.text);
    return box;
  }
  if (item.kind === "links") {
    return createLinks(item.links.filter(function (link) {
      return isSafeLink(link.url);
    }));
  }
  if (item.kind === "permission") {
    const box = create("div", "", "permission");
    box.appendChild(create("strong", item.title));
    box.appendChild(create("p", item.detail, "permission-detail"));
    box.appendChild(create("p", item.allowed ? "You allowed this." : "Not allowed."));
    return box;
  }
  return create("p", item.text, "message " + (item.kind === "student" ? "student" : "action"));
}

// When the page opens: the chat from before a refresh, or a new one
function openFirstChat() {
  if (currentChat.items.length > 0) {
    return;     // the student has already written something
  }
  let id = "";
  try {
    id = sessionStorage.getItem("milo-open-chat");
  } catch (error) {
    // start with a new chat
  }
  if (!id || !openChat(id)) {
    startNewChat();     // this also warms up the AI
  }
}


// ---------- 3. The History panel ----------

function openHistory() {
  get("chat-view").hidden = true;
  get("history").hidden = false;
  get("history-button").textContent = "Back to chat";
  showChatList();
}

function closeHistory() {
  get("chat-view").hidden = false;
  get("history").hidden = true;
  get("history-button").textContent = "History";
  get("chat").scrollTop = get("chat").scrollHeight;
}

function showChatList() {
  const chats = readChats();
  const list = get("chat-list");
  list.innerHTML = "";
  get("delete-all").hidden = chats.length === 0;
  get("delete-all").textContent = "Delete all chats";
  get("history-empty").hidden = chats.length > 0;

  for (const chat of chats) {
    const row = document.createElement("li");
    drawChatRow(row, chat);
    list.appendChild(row);
  }
}

// A normal line: the title (click to open), Rename and Delete
function drawChatRow(row, chat) {
  row.innerHTML = "";
  const open = create("button", chat.title || "Chat", "chat-title");
  open.type = "button";
  if (chat.id === currentChat.id) {
    open.setAttribute("aria-current", "true");
  }
  open.appendChild(create("small", (chat.id === currentChat.id ? "Open now, " : "") + chatDate(chat.updated)));
  open.addEventListener("click", function () {
    openChat(chat.id);
  });
  row.appendChild(open);

  row.appendChild(smallButton("Rename", function () {
    drawRename(row, chat);
  }));
  row.appendChild(smallButton("Delete", function () {
    drawDelete(row, chat);
  }));
}

function smallButton(text, action) {
  const button = create("button", text, "link-button");
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}

// The line becomes a small form to change the title
function drawRename(row, chat) {
  row.innerHTML = "";
  const form = create("form", "", "rename");
  const input = document.createElement("input");
  input.value = chat.title;
  input.maxLength = 60;
  input.setAttribute("aria-label", "New title");
  form.appendChild(input);
  form.appendChild(create("button", "Save", "button"));
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    const title = input.value.trim();
    if (title) {
      renameChat(chat.id, title);
    }
    showChatList();
  });
  row.appendChild(form);
  row.appendChild(smallButton("Cancel", showChatList));
  input.select();
}

function renameChat(id, title) {
  const chats = readChats();
  for (const chat of chats) {
    if (chat.id === id) {
      chat.title = title;
    }
  }
  if (currentChat.id === id) {
    currentChat.title = title;
  }
  writeChats(chats);
}

// The line asks to confirm, because a deleted chat can't come back
function drawDelete(row, chat) {
  row.innerHTML = "";
  row.appendChild(create("span", "Delete “" + chat.title + "” forever?", "main"));
  row.appendChild(smallButton("Yes, delete", function () {
    writeChats(readChats().filter(function (one) {
      return one.id !== chat.id;
    }));
    if (chat.id === currentChat.id) {
      startNewChat();     // the open chat is gone, so we need a new one
      openHistory();
    }
    showChatList();
  }));
  row.appendChild(smallButton("Keep", showChatList));
}

// First click: ask. Second click: delete everything.
function deleteAllChats() {
  const button = get("delete-all");
  if (button.textContent === "Delete all chats") {
    button.textContent = "Click again to delete all chats forever";
    return;
  }
  writeChats([]);
  startNewChat();
  openHistory();
}

function chatDate(time) {
  const date = new Date(time);
  const clock = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const day = dateToText(date);
  return (day === todayText() ? "today" : niceDate(day)) + ", " + clock;
}


// ---------- 4. Buttons ----------

get("new-chat").addEventListener("click", startNewChat);
get("delete-all").addEventListener("click", deleteAllChats);
get("history-button").addEventListener("click", function () {
  if (get("history").hidden) {
    openHistory();
  } else {
    closeHistory();
  }
});
