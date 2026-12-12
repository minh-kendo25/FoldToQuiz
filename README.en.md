# FoldToQuiz

**Your notes. A new way to study.**

[Tiếng Việt](README.md) · English

An open-source Windows desktop app that turns existing exams into interactive quizzes **offline, without an API key**. Optionally generate new questions from study notes using **your own Gemini API key**. Practice, take mock exams, and revisit incorrect answers locally.

## Download for Windows

Starting in version 0.7.4, Note2Quiz is called **FoldToQuiz**. Install the update over the previous version to keep your quiz library and study progress.

**[Download FoldToQuiz for Windows](https://github.com/minh-kendo25/FoldToQuiz/releases/download/v0.8.0/FoldToQuiz-0.8.0-x64-setup.exe)**

Windows 10/11 x64. Download the `.exe`, open it and follow the setup wizard. No Node.js installation is needed. See [all releases and SHA-256 checksums](https://github.com/minh-kendo25/FoldToQuiz/releases). Private repository downloads require signing in with an account that has access.

**Upgrading from 0.7.x or earlier?** Save your work, close the app and run the 0.8.0 installer once. Future updates are available under **Cập nhật** → **Tải bản cập nhật** → **Cài và mở lại**. The installed app checks public GitHub Releases at startup and every six hours without sending study materials or Gemini keys. You decide when to download and restart. Studying works offline. Portable builds require manual downloads.

Open **Hướng dẫn** (Help) in the sidebar for animated walkthroughs of quiz import, study, and Gemini setup. To use Gemini, add your API key in **Cài đặt Gemini** (Gemini Settings). Windows builds are unsigned. Automated Gemini tests use simulated responses.

![FoldToQuiz library](docs/screenshots/library.png)

![Practice with immediate feedback](docs/screenshots/practice.png)

[Preview the question review workspace and source images](docs/screenshots/review.png).

## Features

- Import text-based PDF, Word `.docx`, PowerPoint `.pptx`, and `.txt` files.
- Bundled Vietnamese/English/horizontal Japanese OCR for scans and hybrid PDFs containing both native text and substantial images. Native text and OCR are merged by position without a key, model download or cloud upload.
- Preserve Word image anchors and use PowerPoint shape positions/columns to associate questions inside pictures with answers outside them. Read Word comments attached to pictures and retain repeated image occurrences.
- Handle multiple section answer keys; retain answer evidence and flag uncertain OCR/conflicts instead of guessing. Edit extracted text and retry offline without changing the source file.
- Review original pictures and PDF answer regions alongside editable extracted content, with image zoom. Unrecognized frames remain available for manual entry or an explicit decision to skip them.
- Read standalone captions such as `A`, `CD`, `C,E` and True/False. Multiple-answer questions use checkboxes and a confirmation button; missing or extra selections are incorrect. Pending selections survive restarts.
- Extract questions labeled `Câu`, `Question`, `Q`, `問` or bare numbers, with 2–8 lettered, numeric, parenthesized, circled or full-width choices. Unusual choice counts are flagged for review. Read original answers from local labels or multi-column answer keys. Missing/conflicting answers remain blank.
- Retain section instructions, identify skipped questions and warn about duplicate source choices. Some Japanese PDF underlines are represented with `【…】`; full PDF formatting is not preserved. Other layouts may require AI and manual review.
- Paste multiple `AQ.` or `AIza` keys as `[key1,key2,…]`, JSON, comma/semicolon-separated text, or multiple lines. The UI shows detected, duplicate, invalid, and saved counts. Up to 50 distinct keys can be saved.
- Generate questions from course notes, or extract existing multiple-choice questions.
- Choose 4–100 questions and a difficulty level; actual output depends on the source material.
- Check source passages labeled by page, slide, or paragraph before studying.
- Edit questions, choices, explanations, and correct answers.
- Practice with instant feedback, take a mock exam with feedback after submission, or review incorrect answers.
- Resume an unfinished practice session after closing the app.
- Pause and resume question generation with completed batches saved to disk.
- Import and export quiz files with source images, without credentials or personal study history. Legacy v1 quiz imports remain supported.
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

Create a Gemini API key and copy it from [Google AI Studio](https://aistudio.google.com/apikey). Open **Cài đặt Gemini** and paste the key or a list with **Dán danh sách**. Save keys from different Google Cloud projects in separate batches with the corresponding project ID. Check a key to fetch available models, select a model your project can access, and save it.

**Gemini quotas apply per project, not per key.** Multiple keys within one project do not increase its quota. The app honors cooldowns, skips unavailable configurations, and pauses with saved progress when none can be used. It does not create keys or projects. Project grouping is user-supplied; a project cannot be inferred from the key string alone. A connection check does not prove that generation quota is available.

See Google's [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits). Free-tier availability and usage charges depend on your Google project and selected model.

## Privacy

- Once you confirm generation, the app sends the text and source images it needs **directly to Google**. Google's service terms and data policies apply.
- API keys are encrypted using Electron safeStorage and Windows DPAPI. Stored secrets are not returned to the renderer or included in exported quizzes.
- Quizzes, results, source images in `media/`, text for generation jobs, and encrypted keys are stored in Electron's application data directory. Set `NOTE2QUIZ_DATA_DIR` for an alternate directory. Unreferenced images are cleaned up at the next launch. A migrated v1 library is retained as `library.v1.backup.json`.
- Studying a saved quiz works offline.
- Exports contain quiz content, source passages and source images. Share only materials you have permission to share.

## Current limits

- Single and multiple correct answers are supported with 2–8 choices. Missing/conflicting evidence remains ungraded. Textual answer suggestions need confirmation.
- No password-protected PDFs or legacy `.doc`/`.ppt` support. OCR is limited to 500 frames/pages per document; PDFs can have up to 400 pages.
- OCR handles raster images, not the meaning of diagrams or equations. Blurry scans, handwriting, multiple columns, EMF/WMF, OLE objects, and complex formulas may fail. Word uses XML image anchors; PowerPoint uses shape coordinates. Floating objects, rotations, overlapping shapes and freeform layouts may still have ambiguous reading order.
- PDF image frames are read even when a native text layer exists. Very small pictures or corrupted text layers may need preprocessing. Joining fragments requires compatible widths and a clear continuation; verify the result.
- Offline extraction uses structure and position, with review flags. It does not guarantee arbitrary layouts or infer factual answers. Unrecognized frames can be entered manually with their source image. Answers must be reviewed.
- Maximum source file: 40 MB and 600,000 extracted characters; PDFs: up to 400 pages.
- Raster previews and PDF caption regions are preserved; full Office formatting and vector artwork are not reconstructed. Previews are resized and limited to 20 MB per source document, with a warning when the limit is reached. Color/underlining alone is not interpreted as correctness. OCR may still misread text, diagrams and formulas.
- Source matching checks whether a quoted passage exists, **not whether an AI-generated answer is factually correct**. Review answers against the original document.
- Small quizzes sample evenly spaced portions when the document has more chunks than requested questions. Complete topic coverage is not guaranteed.
- No cloud sync, accounts or exam countdown yet.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Never include real API keys or private documents in contributions. Run the tests on Windows before submitting a change.

If FoldToQuiz helps you study, a star helps others discover it.

## License

[MIT](LICENSE).

Bundled OCR language data uses the [Apache License 2.0](resources/ocr/LICENSE). See [provenance and checksums](resources/ocr/README.md).
