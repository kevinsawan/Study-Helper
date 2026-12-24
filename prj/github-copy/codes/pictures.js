// ============================================================
// pictures.js : lets Milo read pictures and scanned files.
//
//   Online version : Claude looks at the pictures directly.
//   In your folder : Tesseract, a free tool, finds the letters in the
//                    picture (this is called OCR). It runs on this
//                    computer, and downloads about 10 MB the first time.
// ============================================================

const OCR_LIBRARY = "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js";

let picturesPerMessage = 0;     // how many pictures Claude accepts, 0 if none
const pictureTexts = {};        // so we read each picture only once


// ---------- 1. Turning a file into pictures ----------

function canvasToJpeg(canvas) {
  return new Promise(function (resolve) {
    canvas.toBlob(resolve, "image/jpeg", 0.88);
  });
}

// Photos from a phone are huge: make them smaller, so reading is faster
async function photoToJpeg(file) {
  const photo = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(photo.width, photo.height));
  const canvas = document.createElement("canvas");
  canvas.width = photo.width * scale;
  canvas.height = photo.height * scale;
  const pen = canvas.getContext("2d");
  pen.fillStyle = "white";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(photo, 0, 0, canvas.width, canvas.height);
  return await canvasToJpeg(canvas);
}

async function pdfPageToJpeg(pdf, number) {
  const page = await pdf.getPage(number);
  const view = page.getViewport({ scale: 1500 / page.getViewport({ scale: 1 }).width });
  const canvas = document.createElement("canvas");
  canvas.width = view.width;
  canvas.height = view.height;
  await page.render({ canvasContext: canvas.getContext("2d"), viewport: view }).promise;
  return await canvasToJpeg(canvas);
}

// Some pages of a picture or a scan: { pictures, total }.
// A photo has 1 page. "first" starts at 1.
async function getPictures(doc, first, count) {
  const kind = fileKind(doc.name);
  if (kind !== "picture" && kind !== "pdf") {
    return { pictures: [], total: 0 };
  }
  const file = await loadFile(doc.id);
  if (!file) {
    throw new Error("The file " + doc.name + " is not in this browser any more. The student must add the folder again.");
  }
  if (kind === "picture") {
    return { pictures: first === 1 ? [await photoToJpeg(file)] : [], total: 1 };
  }
  const pdf = await openPdf(file);
  const pictures = [];
  for (let number = first; number < first + count && number <= pdf.numPages; number++) {
    pictures.push(await pdfPageToJpeg(pdf, number));
  }
  const total = pdf.numPages;
  pdf.destroy();
  return { pictures: pictures, total: total };
}


// ---------- 2. Online: Claude reads the pictures ----------

// Copies the text of some pages, for the tool read_file
async function readWithClaude(doc, part, signal) {
  const pagesPerPart = Math.min(4, picturesPerMessage);
  const key = doc.id + ":" + part;
  const found = await getPictures(doc, (part - 1) * pagesPerPart + 1, pagesPerPart);
  const parts = Math.max(1, Math.ceil(found.total / pagesPerPart));
  if (!pictureTexts[key]) {
    const result = await claudeAI(
      "Copy all the text of these pages of a school lesson, in order. Write formulas as plain text. " +
        "Describe each drawing or graph in one or two sentences. Write nothing else.",
      { images: found.pictures, cache: false, effort: "low", signal: signal }
    );
    pictureTexts[key] = result.text;
  }
  return { text: pictureTexts[key], parts: parts };
}


// ---------- 3. In the folder: finding the letters (OCR) ----------

let ocrReaders = {};     // one reader for each group of languages

async function getOcrReader(languages) {
  if (!window.Tesseract) {
    await new Promise(function (resolve, reject) {
      const script = document.createElement("script");
      script.src = OCR_LIBRARY;
      script.onload = resolve;
      script.onerror = function () {
        reject(new Error("The picture reader couldn't be downloaded. Check your internet connection."));
      };
      document.head.appendChild(script);
    });
  }
  if (!ocrReaders[languages]) {
    ocrReaders[languages] = await Tesseract.createWorker(languages);
  }
  return ocrReaders[languages];
}

// Try English and French first. If the result is bad, try Arabic.
async function readPicture(picture) {
  const latin = (await (await getOcrReader("eng+fra")).recognize(picture)).data;
  if (latin.confidence >= 65) {
    return latin.text;
  }
  const arabic = (await (await getOcrReader("ara")).recognize(picture)).data;
  const best = arabic.confidence > latin.confidence ? arabic : latin;
  return best.confidence >= 40 ? best.text : "";     // under 40, it's only noise
}

// The text of any file, also a picture or a scan (first pages only)
async function readAnyFile(doc, showText) {
  const text = await readFileText(doc);
  if (text) {
    return text;
  }
  if (pictureTexts[doc.id] === undefined) {
    showText("Reading the picture " + withoutEnding(doc.name) + ". This can take a few seconds...");
    const found = await getPictures(doc, 1, 3);
    const pages = [];
    for (const picture of found.pictures) {
      pages.push(await readPicture(picture));
    }
    pictureTexts[doc.id] = pages.join("\n").trim();
  }
  return pictureTexts[doc.id];
}
