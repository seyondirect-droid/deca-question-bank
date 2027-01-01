# DECA Arena and Marketing Question Bank

For the multiplayer game, run **Start DECA Arena.cmd**. See [Arena setup and publishing](arena/README.md).

# DECA Marketing Question Bank

Open **Open Question Bank.html** in a current desktop browser to start practicing immediately. The file includes the full playable catalog. Progress stays in that browser profile. Keep the file in the same location when resuming a drill.

For a shared local SQLite profile across browsers on this computer, double-click **Start Question Bank.cmd** on Windows. It uses Python 3.10 or newer and opens the local server in your browser. On other platforms run `python app.py --open`. The default address is `http://127.0.0.1:8731`. Use `--port` to choose another port. The standalone file and the server have separate progress profiles.

## Practice

Select **Start Association Test** for a shuffled 100-question Marketing test using the Association category mix. Every question is Medium. The test draws from the full bank, gives feedback after submission, and prioritizes questions outside your previous Association test.

1. Choose one or more of the 20 main topics. Type a topic name to filter the list.
2. Select a difficulty and quantity. **Custom** lets you set the exact number at each difficulty for each selected topic. Availability excludes groups already reserved by another set.
3. Add sets to **Your Drill**. Open **Drill settings** to change timing, feedback or shuffling. On a small screen, tap **Your Drill** to open the summary.
4. Begin the drill. A–D selects a visible answer, Enter records it, the arrows navigate, and F toggles a review flag. Highlight by selecting text while the highlighting tool is active. Click a mark to remove it.
5. Review results, retry misses or practice other verified questions from the same PI or subtopic. The completed-drill selector in results reopens earlier reviews.

## Inventory and question provenance

The source inventory includes 1,400 occurrences from 14 examinations. `PROCESSING-REPORT.md` reconciles the files, unique items, duplicates, instructional areas, estimated difficulties, subtopics and review issues. `data/inventory.json` retains the page, question number, key page, keyed letter, PI and concept for each source occurrence. Source page numbers are one-based physical PDF pages.

The local practice bank contains all 1,400 supplied exam entries and 176 original questions. The 45 repeat occurrences retain their own source wording, choice order, answer key and page reference. This gives 1,576 entries and 1,531 unique questions for drills. Under **Filters → Question source**, choose a specific PDF to practice its items. Imported questions display the source rationale, key page and any review note after answering.

To re-extract these fourteen exams from the named PDFs, run `python tools/supplied_exams.py PDF_DIRECTORY` with pypdfium2 available, then `python tools/database.py` and `python tools/offline.py`. The supplied-exam importer checks every question number, all four choices, the keyed answer, the PI and both page references against the reviewed inventory.

## Storage and scoring

The server reads the verified catalog from `data/bank.sqlite3`. Its separate `local/progress.sqlite3` database stores the drill configurations, ordered sessions, choice permutations, attempts, saved results, flags, bookmarks, highlights, timing and mastery snapshots together in an atomic versioned profile. A browser journal preserves pending writes during refresh. Concurrent saves to a stale version prompt a reload. The catalog can be rebuilt independently of the learner profile.

A correct response earns one point. Unanswered questions receive zero points in the drill score and are excluded from attempted-question mastery. Time per question counts active, visible practice. A timed drill uses an absolute deadline that continues during an interruption. Checked responses are immutable. An unchecked selection is submitted when the drill finishes. An attempt is keyed by session and question so resuming or revisiting an answer cannot award another attempt.

Mastery uses accuracy weighted by difficulty, with weights of 1 for Easy, 1.25 for Medium and 1.5 for Hard. The score combines 60% lifetime weighted accuracy and 40% weighted accuracy over the ten most recent attempts. Fewer than three distinct questions gives an insufficient-evidence state, shown in gray. Thresholds are Weak below 45%, Developing from 45%, Proficient from 65% and Strong from 80%. Mastered requires at least 90%, ten distinct questions and twelve attempts. The app displays mastery for each main topic.

## Process another exam

PDF analysis uses `pypdf`. OCR fallback uses `pypdfium2`, Pillow and an installed Tesseract executable for sparse pages. Running the practice application requires only the supplied HTML file or the Python standard library.

```sh
python tools/import_exam.py path/to/exam.pdf path/to/separate-key.pdf
```

Supply the key separately only when needed. The importer joins matching printed exam identifiers and question numbers, handles the supplied English Marketing Cluster layouts, checks choices and codes, compares duplicate candidates and writes a private review file under `local/imports/`. Review diagnostics for unfamiliar page layouts and unmatched keys. Staging writes no playable questions.

Inspect each staged question against its PDF pages and key. Record its concept, estimated difficulty, tags, four choice-specific explanations, duplicate group, reviewer and the applicable permission for individual reproduction. Resolve outstanding issues and set `approved` to true only for fully reviewed items. Then run:

```sh
python tools/import_exam.py --approve local/imports/EXAM-review.json
python tools/offline.py
```

The included taxonomy maps researched PI codes to consistent subtopics in `data/topics.txt`. Adding a new PI requires reviewing its meaning and adding its evidence and mapping before promotion. `tools/database.py` rebuilds the SQLite catalog and report from the inventory, original question files and reviewed imports. `tools/offline.py` refreshes the standalone edition from SQLite and the current web modules.

For a complete rerun of the supplied inventory, use a directory containing only the 14 supplied PDFs and an empty private extraction directory. Run `tools/extract.py PDF_DIRECTORY PRIVATE_CACHE`, then `tools/inventory.py PRIVATE_CACHE`, followed by the catalog and offline builders. Keep the original filenames so the per-item research annotations resolve correctly.

## Verification

`node --test tests/engine.test.mjs` checks source coverage, exact 100-question retrieval, custom allocations, duplicate prevention, filters, capacity validation and mastery. `node tests/browser.cjs` exercises the UI with a separate temporary profile and local test server. That test requires Playwright, Node.js, Python and a Chromium browser. Set `BROWSER_EXE` to the browser executable and optionally `PYTHON_EXE` to the Python executable.
