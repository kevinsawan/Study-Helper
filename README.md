# Study Helper

A study notebook for students. It is a school project (grade 12).

## What it does

- **Grades** out of 20 with coefficients, and the average
- **Exams** with a countdown
- **Tasks** to do
- **Subjects** with chapters: each folder from your laptop is one chapter (PDF, Word, PowerPoint, pictures)
- **Milo**, an AI assistant you can chat with

## How to use it

1. Open the site in a recent Chrome or Edge, on a computer.
2. Create an account.
3. Turn on Milo's AI (663 MB, downloaded only once), or choose "Open without Milo".

## Where is the data?

Everything stays in your own browser. There is no online database, so your
notebook is not on this website, and nobody else can see it. If you clear
the data of your browser, your notebook is deleted.

## How it is made

HTML, CSS and JavaScript, without a framework. The code is in the folder `codes`.

| File | What it does |
|---|---|
| `accounts.js` | create an account and sign in |
| `data.js` | the notebook: save, load, calculate |
| `pages.js` | the pages Today, Grades, Exams and Tasks |
| `subjects.js` | subjects, chapters and the reader |
| `files.js` | saves the chapter files |
| `agent.js` | Milo: what he can do and how he answers |
| `local-ai.js` | Milo's AI, which runs on your computer |
| `chats.js` | the chat history |
| `ideas.js` | the buttons after every answer |

## Made with

- [PDF.js](https://mozilla.github.io/pdf.js/), to show PDF files
- [fflate](https://github.com/101arrowz/fflate), to read Word and PowerPoint files
- [WebLLM](https://github.com/mlc-ai/web-llm) and the model LFM2.5 by Liquid AI, for Milo
- The fonts Lexend and Caprasimo
