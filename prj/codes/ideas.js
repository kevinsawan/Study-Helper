// ============================================================
// ideas.js : the small buttons above the message box, with things
// to ask Milo.
//   In a new chat     : a few first ideas
//   After every answer: ideas to continue the chat
// ============================================================

function showIdeas(list) {
  const box = get("ideas");
  box.innerHTML = "";
  box.hidden = list.length === 0;
  for (const text of list) {
    const button = create("button", text);
    button.type = "button";
    box.appendChild(button);
  }
}

function firstIdeas() {
  const list = ["What should I study today?", "Plan for my next exam", "What grade do I need to reach 14?"];
  if (brain !== "simple") {
    list.push("Tell me something surprising");     // the simple rules can't do this
  }
  return list;
}

// Claude invents its own ideas. It writes them in the last line of its
// answer, like this:   BUTTONS: Why? | Give me an example | And in French?
const ideasRule = "Finish EVERY answer with one last line, written exactly like this: BUTTONS: first | second | third. " +
  "They are 3 short messages (7 words at most) that the student may want to send you next, about this conversation and in its language. " +
  "The website shows them as buttons, so never talk about this line.";

// Cut the answer in two parts: the text, and the ideas of that line
function splitIdeas(text) {
  const line = text.match(/(^|\n)[ *]*BUTTONS:([^\n]*)/);
  if (!line) {
    return { answer: text, ideas: [] };
  }
  const ideas = line[2].split("|").map(function (idea) {
    return idea.replace(/[*"“”]/g, "").trim();
  }).filter(function (idea) {
    return idea !== "" && idea.length <= 80;
  });
  return { answer: text.replace(line[0], "").trim(), ideas: ideas.slice(0, 3) };
}

// The AI on this computer is small, and writing ideas would make it slower.
// So for its answers we choose the ideas ourselves.
function nextIdeas(message, answer) {
  const isSmallTalk = message.length < 25 && /^(hi|hello|hey|thanks|thank you|ok|okay|bye|good|bonjour|salut|merci)\b/i.test(message);
  let list = ["Say it in simpler words", "Give me an example", "Tell me more", "Why is it important?"];
  if (changedThisTurn) {
    list = ["What should I study today?", "Plan for my next exam", "Undo"];
  } else if (brain === "simple" || isSmallTalk || stepsThisTurn > 0) {
    list = firstIdeas();     // nothing to continue, for example after "hello"
  } else if (answer.includes("```")) {
    list = ["How does this code work?", "Can you write it shorter?", "Give me another example"];
  } else if (isReading() || findLesson(message)) {
    list = ["Summarize it in 5 points", "What are the key words?", "Say it in simpler words", "Give me an example"];
  }
  // Not the same question again
  return list.filter(function (idea) {
    return idea.toLowerCase() !== message.toLowerCase();
  }).slice(0, 3);
}

get("ideas").addEventListener("click", function (event) {
  if (event.target.tagName === "BUTTON" && !get("ask-send").hidden) {
    sendMessage(event.target.textContent);
  }
});
