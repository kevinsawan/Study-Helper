# Study Helper

A study notebook for students. It is a school project (grade 12).

## What it does

- **Grades** out of 20 with coefficients, and the average
- **Exams** with a countdown
- **Tasks** to do
- **Subjects** with chapters: each folder from your laptop is one chapter (PDF, Word, PowerPoint, pictures)
- **Milo**, an AI assistant you can chat with

## How to use it

1. Open the site.
2. Create an account.
3. Click on Milo and ask him something.

If the online AI is not available, Milo can use an AI that runs on your own
computer (a recent Chrome or Edge, 663 MB, downloaded only once).

## Where is the data?

Your account, your notebook and your files stay in your own browser. There is
no online database. If you clear the data of your browser, they are deleted.

When you talk to Milo, your message goes to an AI on Cloudflare's computers.
If you ask about a lesson, a part of its text goes there too. So don't write
private information in the chat.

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
| `online-ai.js` | Milo's AI on the internet |
| `local-ai.js` | Milo's other AI, which runs on your computer |
| `chats.js` | the chat history |
| `ideas.js` | the buttons after every answer |

## Made with

- [PDF.js](https://mozilla.github.io/pdf.js/), to show PDF files
- [fflate](https://github.com/101arrowz/fflate), to read Word and PowerPoint files
- [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/), for Milo's online AI
- [WebLLM](https://github.com/mlc-ai/web-llm) and the model LFM2.5 by Liquid AI, for the AI on your computer
- The fonts Lexend and Caprasimo
