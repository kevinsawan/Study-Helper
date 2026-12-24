// ============================================================
// pages.js : shows the data on the page, and handles the forms.
// After every change, we call showEverything() to redraw.
// ============================================================


// ---------- 1. Small helper functions ----------

function get(id) {
  return document.getElementById(id);
}

// Create an element. We use textContent, never innerHTML, so text
// typed by the student or written by the AI can't become code.
function create(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) {
    element.className = className;
  }
  return element;
}

function capital(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}


// ---------- 2. Tabs ----------

function showPage(name) {
  for (const button of get("tabs").children) {
    const isActive = button.dataset.page === name;
    get("page-" + button.dataset.page).hidden = !isActive;
    if (isActive) {
      button.setAttribute("aria-current", "page");
      button.scrollIntoView({ block: "nearest", inline: "nearest" });     // for small phones
    } else {
      button.removeAttribute("aria-current");
    }
  }
  if (name === "subjects") {
    redrawPdf();     // the notebook can have a new width
  }
}


// ---------- 3. The message with "Undo" ----------

let noticeTimer;

function showNotice(text) {
  get("notice-text").textContent = text;
  get("undo-button").hidden = undoList.length === 0;
  get("notice").hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(function () {
    get("notice").hidden = true;
  }, 7000);
}


// ---------- 4. Drawing the pages ----------

let highlighted = [];     // ids of the lines the agent has just changed

function showEverything() {
  applyLook();
  showToday();
  showGrades();
  showExams();
  showTasks();
  showSubjects();
}

// Colours, text size and names. The agent can change them.
function applyLook() {
  const look = data.look;
  const page = document.documentElement;
  page.style.setProperty("--desk", look.background);
  page.style.setProperty("--on-desk", isDark(look.background) ? "#ffffff" : "#111418");
  page.style.setProperty("--note", look.note);
  page.style.fontSize = { small: "90%", normal: "100%", large: "115%" }[look.textSize];

  document.title = look.title;
  get("site-title").textContent = look.title;
  get("agent-title").textContent = look.agentName + ", your AI assistant";
  get("agent-open-text").textContent = look.agentName;
  get("agent-open").setAttribute("aria-label", "Chat with " + look.agentName);
  get("ask-text").placeholder = "Ask or tell " + look.agentName + " something";
}

function showToday() {
  const exams = comingExams();
  const tasksLeft = data.tasks.filter(function (task) {
    return !task.done;
  });
  const isEmpty = data.grades.length + data.exams.length + data.tasks.length + data.subjects.length === 0;

  get("today-empty").hidden = !isEmpty;
  get("today-full").hidden = isEmpty;
  get("erase-button").hidden = isEmpty;

  get("next-exam").textContent = exams.length > 0
    ? exams[0].subject + " exam " + countdown(daysUntil(exams[0].date))
    : "No exam coming";
  get("advice").textContent = whatToStudy();
  get("today-tasks").textContent = tasksLeft.length;
  get("today-exams").textContent = exams.length;

  // The ring is filled by the average: 10/20 is half of the ring
  get("today-average").textContent = average() === null ? "–" : round(average());
  get("average-ring").style.setProperty("--part", average() === null ? 0 : average() * 5);
  get("average-ring").className = "ring " + gradeLevel(average());

  fillList("today-task-list", tasksLeft.slice(0, 5), "Nothing to do. Enjoy!", drawTask);
  fillList("today-exam-list", exams.slice(0, 3), "No exam in your list.", drawExam);
}

// A long bar. "part" goes from 0 (empty) to 1 (full)
function createMeter(part) {
  const meter = create("div", "", "meter");
  const filled = document.createElement("div");
  filled.style.width = part * 100 + "%";
  meter.appendChild(filled);
  return meter;
}

// The colour of a grade: red under 10, blue under 14, then green (see style.css)
function gradeLevel(grade) {
  return grade < 10 ? "low" : grade < 14 ? "middle" : "high";
}

function showGrades() {
  get("average").textContent = average() === null ? "no grades yet" : round(average()) + "/20";
  fillList("grade-list", data.grades, "Add your first grade above.", function (item, row) {
    const main = create("span", item.subject, "main");
    main.appendChild(create("small", "Coefficient " + item.coefficient));
    row.appendChild(main);
    const meter = createMeter(item.grade / 20);
    meter.classList.add(gradeLevel(item.grade));
    row.appendChild(meter);
    row.appendChild(create("span", round(item.grade) + "/20", "number"));
  });
}

function showExams() {
  fillList("exam-list", data.exams, "Add your first exam above.", drawExam);
}

function drawExam(item, row) {
  // A small page of a calendar. It becomes red when the exam is close
  const days = daysUntil(item.date);
  const date = textToDate(item.date);
  const day = create("div", "", "day" + (days < 0 ? "" : days <= 3 ? " soon" : days <= 7 ? " week" : ""));
  day.appendChild(create("small", date.toLocaleDateString("en-GB", { month: "short" })));
  day.appendChild(create("strong", String(date.getDate())));
  row.appendChild(day);

  const main = create("span", item.subject, "main");
  main.appendChild(create("small", niceDate(item.date).split(" ")[0]));
  row.appendChild(main);
  row.appendChild(create("span", days < 0 ? "finished" : countdown(days), "number"));
}

function showTasks() {
  fillList("task-list", data.tasks, "Add your first task above.", drawTask);
}

function drawTask(item, row) {
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = item.done;
  box.setAttribute("aria-label", "Done: " + item.text);
  box.addEventListener("change", function () {
    rememberForUndo();
    item.done = box.checked;
    saveData();
    showEverything();
    showNotice(item.done ? "Task finished." : "Task is open again.");
  });
  row.appendChild(box);

  const main = create("span", item.text, item.done ? "main done" : "main");
  if (item.date) {
    const isLate = !item.done && daysUntil(item.date) < 0;
    main.appendChild(create("small", (isLate ? "Late: " : "") + niceDate(item.date)));
  }
  row.appendChild(main);
}

// Fill a list. "drawItem" is a function that draws one line.
function fillList(id, items, emptyText, drawItem) {
  const list = get(id);
  list.innerHTML = "";

  if (items.length === 0) {
    list.appendChild(create("p", emptyText, "empty"));
    return;
  }

  for (const item of items) {
    const row = document.createElement("li");
    if (highlighted.includes(item.id)) {
      row.className = "changed";
    }
    drawItem(item, row);

    const remove = create("button", "Delete", "link-button");
    remove.type = "button";
    remove.setAttribute("aria-label", "Delete " + (item.subject || item.text));
    remove.addEventListener("click", function () {
      deleteByHand(item);
    });
    row.appendChild(remove);
    list.appendChild(row);
  }
}

function deleteByHand(item) {
  rememberForUndo();
  deleteItem(item.id);
  showEverything();
  showNotice("Deleted.");
}


// ---------- 5. Buttons and forms ----------

get("tabs").addEventListener("click", function (event) {
  const button = event.target.closest("button");     // also when the click is on the icon
  if (button) {
    showPage(button.dataset.page);
  }
});

get("grade-form").addEventListener("submit", function (event) {
  event.preventDefault();      // don't reload the page
  rememberForUndo();
  addGrade(
    get("grade-subject").value.trim(),
    Number(get("grade-value").value),
    Number(get("grade-coefficient").value)
  );
  event.target.reset();
  showEverything();
  showNotice("Grade added.");
  get("grade-subject").focus();
});

get("exam-form").addEventListener("submit", function (event) {
  event.preventDefault();
  rememberForUndo();
  addExam(get("exam-subject").value.trim(), get("exam-date").value);
  event.target.reset();
  showEverything();
  showNotice("Exam added.");
  get("exam-subject").focus();
});

get("task-form").addEventListener("submit", function (event) {
  event.preventDefault();
  rememberForUndo();
  addTask(get("task-text").value.trim(), get("task-date").value);
  event.target.reset();
  showEverything();
  showNotice("Task added.");
  get("task-text").focus();
});

get("example-button").addEventListener("click", function () {
  rememberForUndo();
  data = exampleData();
  saveData();
  showEverything();
  showNotice("Example data added.");
});

get("erase-button").addEventListener("click", function () {
  rememberForUndo();
  eraseNotebook();
  saveData();
  showEverything();
  showNotice("The notebook is erased.");
});

get("undo-button").addEventListener("click", function () {
  undo();
  showEverything();
  showNotice("Undone.");
});



// ---------- 6. Start ----------
// The other files must be ready first, so agent.js calls this at the end.

function startPages() {
  get("today-date").textContent = niceDate(todayText());
  showEverything();
  showPage("today");
}
