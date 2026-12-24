// ============================================================
// study.js : reads the page that is open on the screen,
// so Milo can answer questions about it.
//
// The result is { name, paragraphs, pictures }. A photo or a scanned
// page has no text, so it gives a picture.
// ============================================================


// Put the pieces of a text back into real paragraphs
function splitParagraphs(text) {
  const blocks = text.split(/\n\s*\n/).map(function (block) {
    return block.replace(/\s*\n\s*/g, " ").trim();
  }).filter(Boolean);

  const paragraphs = [];
  for (const block of blocks) {
    const last = paragraphs[paragraphs.length - 1];
    // The sentence was cut in the middle: "The angle is equal" + "to the angle..."
    const continues = last && !/[.!?:;؟。]["»”)]?$/.test(last) && /^[\p{Ll}(]/u.test(block);
    // A title or a very short line goes with the paragraph after it
    const isTitle = last && last.length < 45 && !/[.!?؟]$/.test(last);
    if (continues) {
      paragraphs[paragraphs.length - 1] = last + " " + block;
    } else if (isTitle) {
      paragraphs[paragraphs.length - 1] = last + ": " + block;
    } else {
      paragraphs.push(block);
    }
  }

  // A very long paragraph becomes two or more, cut at the end of a sentence
  return paragraphs.flatMap(function (paragraph) {
    const parts = [];
    let rest = paragraph;
    while (rest.length > 900) {
      const end = Math.max(rest.lastIndexOf(". ", 800), rest.lastIndexOf("؟ ", 800));
      const cut = end > 250 ? end + 1 : 800;
      parts.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    parts.push(rest);
    return parts;
  }).filter(function (paragraph) {
    return /\p{L}/u.test(paragraph);     // not only numbers or lines
  });
}

// The text of a whole file: first remove our own marks
function splitText(text) {
  let clean = text
    .replace(/\[Page \d+\]\n/g, "\n\n")
    .replace(/^# Slide \d+\n(.*)\n/gm, "$1\n\n")      // the first line of a slide is its title
    .replace(/^#+ (.*)$/gm, "\n\n$1\n\n");
  if (!/\n\s*\n/.test(clean)) {
    clean = clean.replace(/([.!?؟])[ \t]*\n/g, "$1\n\n");     // notes without empty lines
  }
  return splitParagraphs(clean);
}

// A PDF has no paragraphs, only pieces of text with a position.
// A bigger space between two lines means a new paragraph.
async function readPdfPage(pdf, number) {
  const content = await (await pdf.getPage(number)).getTextContent();
  const lines = [];
  for (const piece of content.items) {
    if (piece.str === undefined || (piece.str.trim() === "" && !piece.hasEOL)) {
      continue;
    }
    const y = piece.transform[5];
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - y) < 3) {
      last.text += (last.text.endsWith(" ") || piece.str.startsWith(" ") ? "" : last.gap ? " " : "") + piece.str;
      last.gap = false;
    } else if (piece.str.trim()) {
      lines.push({ y: y, size: piece.height || 10, text: piece.str, gap: false });
    }
  }

  let text = "";
  lines.forEach(function (line, index) {
    const before = lines[index - 1];
    const space = before ? Math.abs(before.y - line.y) : 0;
    const isNew = before && (space > Math.max(before.size, line.size) * 1.9 || Math.abs(before.size - line.size) > 2);
    text += (before ? (isNew ? "\n\n" : "\n") : "") + line.text;
  });
  return text.trim();
}

// What is on the screen now?
async function getOpenPage() {
  const doc = findItem(openFileId);
  const name = withoutEnding(doc.name);

  if (openedPdf) {
    const pageName = name + (openedPdf.numPages > 1 ? ", page " + pdfPage : "");
    const text = await readPdfPage(openedPdf, pdfPage);
    if (text.length > 30) {
      return { name: pageName, paragraphs: splitParagraphs(text), pictures: [] };
    }
    return {
      key: doc.id + " " + pdfPage, name: pageName,
      paragraphs: [], pictures: [await pdfPageToJpeg(openedPdf, pdfPage)]
    };
  }
  if (fileKind(doc.name) === "picture") {
    return {
      key: doc.id, name: name,
      paragraphs: [], pictures: (await getPictures(doc, 1, 1)).pictures
    };
  }
  return { name: name, paragraphs: splitText(await readFileText(doc)), pictures: [] };
}

// The AI on this computer can't see pictures: find the letters in them
const readPages = {};     // so we read each picture only once

async function picturesToText(source, showText) {
  if (source.key && readPages[source.key]) {
    source.paragraphs = readPages[source.key];
    source.pictures = [];
    return;
  }
  for (let i = 0; i < source.pictures.length; i++) {
    showText("Reading the picture" + (source.pictures.length > 1 ? " " + (i + 1) + " of " + source.pictures.length : "") + "...");
    source.paragraphs.push(...splitParagraphs(await readPicture(source.pictures[i])));
  }
  source.pictures = [];
  if (source.key) {
    readPages[source.key] = source.paragraphs;
  }
}

const cantRead = "I couldn't find readable text there. Handwriting and blurry photos are hard for me. Try a clearer photo, or copy the text in the chat.";
