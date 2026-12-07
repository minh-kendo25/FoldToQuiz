# Note2Quiz

**Your notes. A new way to study.**

[Tiếng Việt](README.md) · English

An open-source Windows desktop app that turns study materials into interactive quizzes using **your own Gemini API key**. Practice, take mock exams, and revisit incorrect answers locally.

## Download for Windows

**[Download portable — no installation required](https://github.com/minh-kendo25/Note2Quiz/releases/latest/download/Note2Quiz-0.3.0-x64-portable.exe)** · **[Download Windows installer](https://github.com/minh-kendo25/Note2Quiz/releases/latest/download/Note2Quiz-0.3.0-x64-setup.exe)**

Windows 10/11 x64. No Node.js installation is needed for these executables. See [all releases and SHA-256 checksums](https://github.com/minh-kendo25/Note2Quiz/releases). Private repository downloads require signing in with an account that has access.

Version 0.3.0 automatically recognizes existing questions after file selection, supports more numbering and answer-key layouts, and clearly reports complete, partial or unrecognized imports. An AI fallback opens the configuration for review before any document text is sent. Save your work and close older versions before opening the update; existing quizzes and encrypted keys are retained.

Open the app → **Cài đặt AI** → add your API key → **Tạo bộ đề**. A sample quiz is included to try the UI without a key. This first build is unsigned; Gemini integration has been tested with mocked responses, not a live API key.

![Note2Quiz library](docs/screenshots/library.png)

![Practice with immediate feedback](docs/screenshots/practice.png)

## Features

- Import text-based PDF, Word `.docx`, PowerPoint `.pptx`, and `.txt` files.
- Local Vietnamese/English OCR for image-based PDF pages and raster images embedded in Word/PowerPoint. Language models are included; OCR requires no API key, network download, or cloud upload.
- Extract questions labeled `Câu`, `Question`, `Q`, `問` or bare numbers, with lettered, numeric, parenthesized, circled and full-width options. Read original answers from local labels or multi-column answer keys. Missing/conflicting answers remain blank.
- Retain section instructions, identify skipped questions and warn about duplicate source choices. Some Japanese PDF underlines are represented with `【…】`; full PDF formatting is not preserved. Other layouts may require AI and manual review.
- Paste multiple `AQ.` or `AIza` keys as `[key1,key2,…]`, JSON, comma/semicolon-separated text, or multiple lines. The UI shows detected, duplicate, invalid, and saved counts. Up to 50 distinct keys can be saved.
- Generate questions from course notes, or extract existing multiple-choice questions.
- Choose 4–100 questions and a difficulty level; actual output depends on the source material.
- Check source passages labeled by page, slide, or paragraph before studying.
- Edit questions, choices, explanations, and correct answers.
- Practice with instant feedback, take a mock exam with feedback after submission, or review incorrect answers.
- Resume an unfinished practice session after closing the app.
- Pause and resume question generation with completed batches saved to disk.
- Import and export quiz files without credentials or personal study history.
- Try a built-in sample quiz without an API key.

The interface is currently in Vietnamese.

## Run locally

Windows 10/11 x64, Node.js 22.12+ (Node.js 24 LTS recommended), and npm:

```powershell
npm ci
npm run dev
```

If the Electron runtime has not been downloaded yet, run `npx install-electron --no`.

```powershell
npm test
npm run test:e2e
npm run dist
npm run dist:portable
```

Run `npm run test:portable` after packaging. It launches the actual portable executable twice with the same isolated profile, waits for the second launcher to exit, then verifies that the first instance can still read a PDF and perform real local OCR. This test does not inject Playwright's Electron loader.

Windows executables are written to `release/`. Local builds are unsigned. Tests use an isolated data directory and mocked Gemini responses, never real API credentials.

## Bring your own Gemini key

Keys are needed only for Gemini. To extract an existing quiz without a key, open **Tạo bộ đề**, import a document, and choose **Không cần key**. Review all questions and select any missing answers before saving. Generating new questions from theory requires AI.

For Gemini, create a key in [Google AI Studio](https://aistudio.google.com/apikey), then open **Cài đặt AI**. Paste a whole list or use **Dán danh sách**. Use the same project group name for keys belonging to the same Google Cloud project. Check a key to fetch available models, select a model your project can access, and save it.

**Gemini quotas apply per project, not per key.** Multiple keys within one project do not increase its quota. The app honors cooldowns, skips unavailable configurations, and pauses with saved progress when none can be used. It does not create keys or projects. Project grouping is user-supplied; a project cannot be inferred from the key string alone. A connection check does not prove that generation quota is available.

See Google's [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits). Free-tier availability and usage charges depend on your Google project and selected model.

## Privacy

- Document text is sent **directly to Google** when generating questions, with no Note2Quiz server in between. Google's service terms and data policies apply.
- API keys are encrypted using Electron safeStorage and Windows DPAPI. Stored secrets are not returned to the renderer or included in exported quizzes.
- Quizzes, results, source text for generation jobs, and encrypted keys are stored in Electron's application data directory. Set `NOTE2QUIZ_DATA_DIR` for an explicit alternate directory.
- Studying a saved quiz works offline.
- Exports contain quiz content and source passages. Share only materials you have permission to share.

## Current limits

- No password-protected PDFs or legacy `.doc`/`.ppt` support. OCR is limited to 80 pages/images per document; text PDFs can have up to 400 pages.
- OCR handles raster images, not the meaning of diagrams or equations. Blurry scans, handwriting, multiple columns, EMF/WMF, OLE objects, and complex formulas may fail. Office image text is appended after the original text rather than reconstructed in its exact page/slide position.
- PDF OCR is triggered for pages containing images and fewer than 80 extracted characters. Scans with longer corrupted text layers may need preprocessing.
- Offline extraction recognizes common numbered A/B/C/D formats, not arbitrary document layouts. Unsupported/incomplete questions are skipped and counted. Answers must be reviewed.
- Maximum source file: 40 MB and 600,000 extracted characters; PDFs: up to 400 pages.
- Images, charts, complex tables, and equations can lose information during text extraction.
- Source matching checks whether a quoted passage exists, **not whether an AI-generated answer is factually correct**. Review answers against the original document.
- Small quizzes sample evenly spaced portions when the document has more chunks than requested questions. Complete topic coverage is not guaranteed.
- No cloud sync, accounts, exam countdown, or automatic updates yet.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Never include real API keys or private documents in contributions. Run the tests on Windows before submitting a change.

If Note2Quiz helps you study, a star helps others discover it.

## License

[MIT](LICENSE).

Bundled OCR language data uses the [Apache License 2.0](resources/ocr/LICENSE). See [provenance and checksums](resources/ocr/README.md).
