// ============================================================
// data.js : the student's data, and the calculations.
// Everything is saved in the browser with localStorage, and each
// account has its own notebook (see accounts.js).
// ============================================================

let data = emptyData();     // accounts.js loads the notebook after the sign-in
let undoList = [];     // copies of the data from before each change


// ---------- 1. Save and load ----------

function emptyData() {
  return {
    nextId: 1,
    grades: [],
    exams: [],
    tasks: [],
    subjects: [],    // { id, name, folders: [{ id, name, files: [] }] }
                     // one folder is one chapter
    notes: [],       // what the agent remembers about the student
    look: normalLook()
  };
}

// Empty the notebook, but keep the colours. nextId continues, so a new
// file never gets the id of an old one (and Undo stays safe).
function eraseNotebook() {
  data = { ...emptyData(), look: data.look, nextId: data.nextId };
}

function normalLook() {
  return {
    background: "#ccd5df",
    note: "#eef2f7",
    textSize: "normal",
    title: "Study Helper",
    agentName: "Milo"
  };
}

// The copy in this browser
function loadData() {
  try {
    return readNotebook(localStorage.getItem(inAccount("notebook")));
  } catch (error) {
    return emptyData();     // the browser blocks the storage
  }
}

// Turn the saved text into our data, and bring old versions up to date
function readNotebook(text) {
  let loaded = emptyData();
  try {
    const saved = JSON.parse(text);
    // { ...a, ...b } mixes two objects, so a missing list becomes an empty one
    loaded = { ...loaded, ...saved };
    loaded.look = { ...normalLook(), ...loaded.look };
    // The normal colours have changed: replace the old ones, but keep
    // a colour that the student has chosen
    if (["#3243c4", "#d6ebff", "#a8dcff", "#2e86ff", "#18263a"].includes(loaded.look.background)) {
      loaded.look.background = normalLook().background;
    }
    if (["#ffdc5e", "#ffe58f", "#ffdf6b", "#16b352", "#dfe6f0"].includes(loaded.look.note)) {
      loaded.look.note = normalLook().note;
    }
  } catch (error) {
    // nothing saved, or not correct
  }

  // Older versions had no ids: give one to every item that needs it
  const lists = { g: loaded.grades, e: loaded.exams, t: loaded.tasks };
  for (const letter in lists) {
    for (const item of lists[letter]) {
      if (!item.id) {
        item.id = letter + loaded.nextId;
        loaded.nextId = loaded.nextId + 1;
      }
    }
  }
  return loaded;
}

function saveData() {
  if (!account) {
    return;     // nobody has signed in
  }
  try {
    localStorage.setItem(inAccount("notebook"), JSON.stringify(data));
  } catch (error) {
    // some browsers block the storage: the site still works until you close it
  }
  uploadLater();     // only for online accounts (see online-accounts.js)
}

// Call this BEFORE changing the data, so we can go back
function rememberForUndo() {
  undoList.push(JSON.stringify(data));
  undoList = undoList.slice(-20);     // keep the last 20 changes
}

// Go back one change. Returns false if there is nothing to undo.
function undo() {
  if (undoList.length === 0) {
    return false;
  }
  data = JSON.parse(undoList.pop());
  saveData();
  return true;
}


// ---------- 2. Changing the data ----------
// Every item has an id, for example "g1" (grade), "e2" (exam), "t3" (task),
// "s4" (subject), "f5" (chapter, a folder), "c6" (file) or "n7" (note).
// The agent uses the ids to find the right one.

// With an online account, two computers can both make a "t12". So we add 4
// random letters, like "t12xkqpa", and the ids are always different.
function newId(letter) {
  const id = letter + data.nextId + (account && account.isOnline ? "x" + randomLetters(4) : "");
  data.nextId = data.nextId + 1;
  return id;
}

function randomLetters(count) {
  let text = "";
  for (let i = 0; i < count; i++) {
    text = text + String.fromCharCode(97 + Math.floor(Math.random() * 26));     // 97 is "a"
  }
  return text;
}

function addGrade(subject, grade, coefficient) {
  const item = { id: newId("g"), subject: subject, grade: grade, coefficient: coefficient };
  data.grades.push(item);
  saveData();
  return item;
}

function addExam(subject, date) {
  const item = { id: newId("e"), subject: subject, date: date };
  data.exams.push(item);
  sortByDate();
  saveData();
  return item;
}

function addTask(text, date) {
  const item = { id: newId("t"), text: text, date: date || "", done: false };
  data.tasks.push(item);
  sortByDate();
  saveData();
  return item;
}

function addSubject(name) {
  const item = { id: newId("s"), name: name, folders: [] };
  data.subjects.push(item);
  saveData();
  return item;
}

// Dates like "2027-01-14" can be compared like normal text.
// Tasks without a date go to the end.
function sortByDate(notebook = data) {
  function compare(a, b) {
    const first = a.date || "9999";
    const second = b.date || "9999";
    return first === second ? 0 : first < second ? -1 : 1;
  }
  notebook.exams.sort(compare);
  notebook.tasks.sort(compare);
}

const listNames = ["grades", "exams", "tasks", "subjects", "notes"];

// All the files of all the chapters, in one list
function allFiles() {
  return data.subjects.flatMap(function (subject) {
    return subject.folders.flatMap(function (folder) {
      return folder.files.map(function (doc) {
        return { ...doc, subject: subject.name, subjectId: subject.id, folder: folder.name, folderId: folder.id };
      });
    });
  });
}

// The chapter (folder) that has this file in it
function chapterOf(fileId) {
  const doc = allFiles().find(function (one) {
    return one.id === fileId;
  });
  return findItem(doc.folderId);
}

function findItem(id) {
  for (const name of listNames) {
    const item = data[name].find(function (one) {
      return one.id === id;
    });
    if (item) {
      return item;
    }
  }

  // The chapters are inside the subjects, and the files inside the chapters
  for (const subject of data.subjects) {
    for (const folder of subject.folders) {
      if (folder.id === id) {
        return folder;
      }
      for (const doc of folder.files) {
        if (doc.id === id) {
          return doc;
        }
      }
    }
  }
  return null;
}

function deleteItem(id) {
  for (const name of listNames) {
    data[name] = data[name].filter(function (one) {
      return one.id !== id;
    });
  }
  for (const subject of data.subjects) {
    subject.folders = subject.folders.filter(function (folder) {
      return folder.id !== id;
    });
    for (const folder of subject.folders) {
      folder.files = folder.files.filter(function (doc) {
        return doc.id !== id;
      });
    }
  }
  saveData();
}


// ---------- 3. Grades ----------

// Weighted average = sum of (grade x coefficient) / sum of coefficients
function average() {
  let points = 0;
  let coefficients = 0;
  for (const item of data.grades) {
    points = points + item.grade * item.coefficient;
    coefficients = coefficients + item.coefficient;
  }
  return coefficients === 0 ? null : points / coefficients;
}

// The grade needed on the next exam to reach a target average.
// We solve: (points + x * coefficient) / (coefficients + coefficient) = target
function neededGrade(target, coefficient) {
  let points = 0;
  let coefficients = 0;
  for (const item of data.grades) {
    points = points + item.grade * item.coefficient;
    coefficients = coefficients + item.coefficient;
  }
  return (target * (coefficients + coefficient) - points) / coefficient;
}

function lowestGrade() {
  let lowest = null;
  for (const item of data.grades) {
    if (lowest === null || item.grade < lowest.grade) {
      lowest = item;
    }
  }
  return lowest;
}

// 13.456 becomes "13.46" and 13 stays "13"
function round(number) {
  return String(Math.round(number * 100) / 100);
}


// ---------- 4. Dates (always written like "2027-01-14") ----------

function dateToText(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return date.getFullYear() + "-" + month + "-" + day;
}

function textToDate(text) {
  const parts = text.split("-");
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

// It must look like 2027-01-14, and exist (not 2027-02-31)
function isRealDate(text) {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && dateToText(textToDate(text)) === text;
}

function todayText() {
  return dateToText(new Date());
}

function addDays(number) {
  const date = new Date();
  date.setDate(date.getDate() + number);
  return dateToText(date);
}

function daysUntil(text) {
  const oneDay = 24 * 60 * 60 * 1000;
  return Math.round((textToDate(text) - textToDate(todayText())) / oneDay);
}

// "2027-01-14" becomes "Thursday 14 January"
function niceDate(text) {
  const date = textToDate(text);
  const weekday = date.toLocaleDateString("en-GB", { weekday: "long" });
  const month = date.toLocaleDateString("en-GB", { month: "long" });
  return weekday + " " + date.getDate() + " " + month;
}

function countdown(days) {
  if (days === 0) {
    return "today";
  }
  if (days === 1) {
    return "tomorrow";
  }
  return "in " + days + " days";
}

function comingExams() {
  return data.exams.filter(function (exam) {
    return daysUntil(exam.date) >= 0;
  });
}


// ---------- 5. Advice ----------

function whatToStudy() {
  const next = comingExams()[0];
  const lowest = lowestGrade();
  let advice = "";

  if (next) {
    advice = "Start with " + next.subject + ": the exam is " +
      countdown(daysUntil(next.date)) + ".";
  }
  if (lowest && (!next || lowest.subject !== next.subject)) {
    advice += (advice ? " Then spend" : "Spend") + " some time on " + lowest.subject +
      ", your lowest grade (" + round(lowest.grade) + "/20).";
  }
  return advice || "Add an exam or a grade first, then I can tell you what comes first.";
}


// ---------- 6. Colours ----------

function isColor(text) {
  return typeof text === "string" && /^#[0-9a-f]{6}$/i.test(text);
}

// Dark colours need white text. Our eyes see green as brighter than blue,
// so each part of the colour has a different weight.
function isDark(color) {
  const red = parseInt(color.slice(1, 3), 16);
  const green = parseInt(color.slice(3, 5), 16);
  const blue = parseInt(color.slice(5, 7), 16);
  return red * 0.299 + green * 0.587 + blue * 0.114 < 105;
}


// ---------- 7. Example data ----------

function exampleData() {
  const example = emptyData();
  example.look = data.look;     // keep the colours and the subjects of the student
  example.subjects = data.subjects;
  example.nextId = Math.max(11, data.nextId);
  example.grades = [
    { id: "g1", subject: "Math", grade: 11.5, coefficient: 4 },
    { id: "g2", subject: "Physics", grade: 14, coefficient: 3 },
    { id: "g3", subject: "Chemistry", grade: 9, coefficient: 2 },
    { id: "g4", subject: "English", grade: 16, coefficient: 2 }
  ];
  example.exams = [
    { id: "e5", subject: "Physics", date: addDays(4) },
    { id: "e6", subject: "Math", date: addDays(9) },
    { id: "e7", subject: "History", date: addDays(15) }
  ];
  example.tasks = [
    { id: "t8", text: "Finish the math exercises", date: addDays(1), done: false },
    { id: "t9", text: "Learn the chemistry formulas", date: addDays(2), done: false },
    { id: "t10", text: "Return the library book", date: "", done: true }
  ];
  return example;
}
