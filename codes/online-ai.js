// ============================================================
// online-ai.js : an AI on the internet, so visitors don't have to
// download anything.
//
//   the site  >  our small server (Cloudflare)  >  the AI
//
// The server is in the folder ai-server, with a HOW-TO. If the address
// below is empty, or the server doesn't answer, Milo uses the AI that
// runs on this computer (see local-ai.js).
// ============================================================

// Paste the address of your AI server between the two quotes
const AI_SERVER = "https://milo-ai.sawan-kevin.workers.dev";

async function isOnlineReady() {
  if (!AI_SERVER) {
    return false;
  }
  try {
    const response = await fetch(AI_SERVER, { signal: AbortSignal.timeout(8000) });
    return response.ok;
  } catch (error) {
    return false;     // no internet, or a wrong address
  }
}

// Send the chat and show the answer while it is written
async function askOnlineAI(instructions, messages, showText, signal) {
  const response = await fetch(AI_SERVER, {
    method: "POST",
    body: JSON.stringify({ instructions: instructions, messages: messages }),
    signal: signal
  });
  if (!response.ok) {
    const answer = await response.json();
    const error = new Error(answer.problem);
    error.code = answer.code;     // for example "day_limit"
    throw error;
  }

  // The answer arrives in small pieces. Each line is like this:
  //   data: {"response":"Hello"}
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = "";
  let rest = "";     // the beginning of a line that isn't complete yet
  try {
    while (true) {
      const piece = await reader.read();
      const lines = (rest + (piece.value || "")).split("\n");
      rest = piece.done ? "" : lines.pop();
      for (const line of lines) {
        text = text + readLine(line);
      }
      if (withoutThinking(text)) {
        showText(withoutThinking(text));
      }
      if (piece.done) {
        return withoutThinking(text);
      }
    }
  } catch (error) {
    error.text = withoutThinking(text);     // keep what we already have
    throw error;
  }
}

// The words in one line. Not all the AIs use the same format.
function readLine(line) {
  if (!line.startsWith("data:") || line.includes("[DONE]")) {
    return "";
  }
  try {
    const data = JSON.parse(line.slice(5));
    return data.choices?.[0]?.delta?.content || data.response || "";
  } catch (error) {
    return "";     // not a normal line: skip it
  }
}

// One question. The AI forgets everything, so we send the chat each time,
// without its oldest part when it is long.
async function chatOnlineAI(instructions, message, showText, signal) {
  const question = { role: "user", content: message };
  while (localChat.length > 0 && JSON.stringify([...localChat, question]).length > 16000) {
    localChat = localChat.slice(2);     // one question and its answer
  }
  const text = await askOnlineAI(instructions, [...localChat, question], showText, signal);
  if (text) {
    localChat.push(question, { role: "assistant", content: splitIdeas(text).answer });
  }
  return text;
}
