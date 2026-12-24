// ============================================================
// format.js : shows the answers of the AI in a readable way.
//
// AIs write lists, titles and code with simple signs (Markdown).
// We turn these signs into real HTML elements, one line at a time.
// We never use innerHTML with the text, so it can't become code.
// ============================================================

function writeFormatted(box, text) {
  box.textContent = "";
  let list = null;     // the list we are filling, if there is one
  let code = null;     // the code block we are filling, if there is one

  for (const line of text.split("\n")) {

    // ``` opens or closes a block of code
    if (line.trim().startsWith("```")) {
      code = code ? null : create("pre", "");
      if (code) {
        box.appendChild(code);
      }
      list = null;
      continue;
    }
    if (code) {
      code.textContent += line + "\n";
      continue;
    }
    if (line.trim() === "") {
      continue;
    }

    // "- text" is a list, "1. text" is a list with numbers
    const bullet = line.match(/^\s*[-*•] (.+)/);
    const number = line.match(/^\s*(\d+)[.)] (.+)/);
    if (bullet || number) {
      const kind = bullet ? "UL" : "OL";
      if (!list || list.tagName !== kind) {
        list = create(kind, "");
        if (number) {
          list.start = Number(number[1]);
        }
        box.appendChild(list);
      }
      const item = create("li", "");
      writeInline(item, bullet ? bullet[1] : number[2]);
      list.appendChild(item);
      continue;
    }

    // "> text" is a quote
    if (/^> ./.test(line)) {
      list = null;
      box.appendChild(create("blockquote", line.slice(2)));
      continue;
    }

    // "# text" is a title, everything else is a paragraph
    list = null;
    const title = line.match(/^#{1,6} (.+)/);
    const paragraph = create(title ? "h3" : "p", "");
    writeInline(paragraph, title ? title[1] : line);
    box.appendChild(paragraph);
  }
}

// **bold** and `code` inside a line
function writeInline(element, text) {
  for (const part of text.split(/(\*\*[^*]+\*\*|`[^`]+`)/)) {
    if (/^\*\*[^*]+\*\*$/.test(part)) {
      element.appendChild(create("strong", part.slice(2, -2)));
    } else if (/^`[^`]+`$/.test(part)) {
      element.appendChild(create("code", part.slice(1, -1)));
    } else {
      element.append(part);
    }
  }
}
