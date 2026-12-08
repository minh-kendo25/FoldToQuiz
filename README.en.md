# Note2Quiz

**Your notes. A new way to study.**

[Tiếng Việt](README.md) · English

An open-source Windows desktop app that turns existing exams into interactive quizzes **offline, without an API key**. Optionally generate new questions from study notes using **your own Gemini API key**. Practice, take mock exams, and revisit incorrect answers locally.

## Download for Windows

**[Download portable — no installation required](https://github.com/minh-kendo25/Note2Quiz/releases/latest/download/Note2Quiz-0.7.1-x64-portable.exe)** · **[Download Windows installer](https://github.com/minh-kendo25/Note2Quiz/releases/latest/download/Note2Quiz-0.7.1-x64-setup.exe)**

Windows 10/11 x64. No Node.js installation is needed for these executables. See [all releases and SHA-256 checksums](https://github.com/minh-kendo25/Note2Quiz/releases). Private repository downloads require signing in with an account that has access.

Version 0.7.1 adds a branded Vietnamese setup wizard with a welcome page, explicit MIT acceptance and data notice, installation scope/directory, shortcut options and a completion page. It retains the offline import and Gemini batching improvements from 0.7.0. Standard uninstall preserves local study data. The installer and app remain unsigned; publisher metadata does not replace code signing.

Open the app → **Cài đặt AI** → add your API key → **Tạo bộ đề**. A sample quiz is included to try the UI without a key. This first build is unsigned; Gemini integration has been tested with mocked responses, not a live API key.

![Note2Quiz library](docs/screenshots/library.png)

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

For Gemini, create a key in [Google AI Studio](https://aistudio.google.com/apikey), then open **Cài đặt AI**. Paste a whole list or use **Dán danh sách**. Use the same project group name for keys belonging to the same Google Cloud project. Check a key to fetch available models, select a model your project can access, and save it.

**Gemini quotas apply per project, not per key.** Multiple keys within one project do not increase its quota. The app honors cooldowns, skips unavailable configurations, and pauses with saved progress when none can be used. It does not create keys or projects. Project grouping is user-supplied; a project cannot be inferred from the key string alone. A connection check does not prove that generation quota is available.

See Google's [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits). Free-tier availability and usage charges depend on your Google project and selected model.

## Privacy

- Document text is sent **directly to Google** when generating questions, with no Note2Quiz server in between. Google's service terms and data policies apply.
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
- No cloud sync, accounts, exam countdown, or automatic updates yet.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Never include real API keys or private documents in contributions. Run the tests on Windows before submitting a change.

If Note2Quiz helps you study, a star helps others discover it.

## License

[MIT](LICENSE).

Bundled OCR language data uses the [Apache License 2.0](resources/ocr/LICENSE). See [provenance and checksums](resources/ocr/README.md).
