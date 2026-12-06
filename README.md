# AutomataCV — Resumes, Parsed by Automata

**AutomataCV** is a zero-dependency Resume Information Extractor built for a **Theory of Computation (TOC)** course using **pure HTML, CSS, and vanilla JavaScript**. There are no frameworks, no npm packages, no build steps, no backend, and no `RegExp` library calls — the entire regex-to-DFA pipeline and CFG parser are implemented from scratch.

---

## How to Run

1. Open the project folder (`engine.js`, `extractors.js`, `app.js`, `index.html`, `style.css`).
2. **Double-click `index.html`** to open it in Chrome, Edge, or any modern browser.
3. Works completely offline (if Google Fonts or the optional `pdf.js` CDN cannot load, the app falls back cleanly to system fonts and pasted/`.txt` input).

---

## How It Works (Formal Languages & Automata Pipeline)

### 1. Regular Language Engine (`engine.js`)
Every pattern passes through the textbook compiler/automata pipeline:

1. **Tokenizer (`tokenize`)**: Parses concatenation, `|` (union), `*`, `+`, `?`, `( )`, character classes (`[a-z0-9]`, `[^x]`), escapes (`\d`, `\w`, `\s`, `\.`), and `.`, while validating syntax and throwing clear errors (e.g., `"(a|"` → `"Unmatched ("`).
2. **Shunting-Yard (`toPostfix`)**: Inserts explicit concatenation operators and converts infix tokens to postfix notation.
3. **Thompson's Construction (`buildNFA`)**: Builds an NFA with `ε`-moves over partitioned character-interval symbols.
4. **Subset Construction (`nfaToDFA`)**: Computes `ε-closure(move(T, a))` to determinize the NFA into a DFA.
5. **Moore's Algorithm (`minimizeDFA`)**: Refines accepting/non-accepting state partitions until convergence to produce the minimal DFA.
6. **Execution (`fullMatch`, `trace`, `scan`)**:
   - `fullMatch(dfa, str)` checks whether the entire string is accepted.
   - `trace(dfa, str)` records every `(from, char, to)` transition for step-by-step animation.
   - `scan(dfa, text)` finds all non-overlapping matches in a single **O(n)** pass using **maximal munch** (longest match).

### 2. Context-Free Grammar Parser (`extractors.js`)
The overall resume layout is parsed by a **recursive-descent parser** using the CFG:

```text
Resume  -> Header Section+
Section -> Title Entry+
Entry   -> Line+
```

It builds an explicit parse tree (`Resume` → `Header` + `Section`s → `Entry`s → `Line`s).

---

## Regular (Type-3) vs. Context-Free (Type-2) Fields

| Field / Construct | Chomsky Type | Why |
| :--- | :--- | :--- |
| **Email, Phone, LinkedIn, GitHub, Website, Dates, CGPA/%** | **Regular (Type-3)** | Fixed or bounded local structure; requires only finite memory (no nested/balanced matching) and is recognized by a minimal DFA in `O(n)` time. |
| **150+ Skills Dictionary** | **Regular (Type-3)** | Finite union of keywords compiled into one case-insensitive minimal DFA with word-boundary checks (so `Java` does not match inside `JavaScript`). |
| **Section Headers** | **Regular (Type-3)** | Finite set of known header keywords (`Education`, `Experience`, `Projects`, `Skills`, etc.). |
| **Resume Document Structure (`Resume → Header Section+`)** | **Context-Free (Type-2)** | Hierarchical nesting of headers, sections, entries, and lines requires a Context-Free Grammar and recursive-descent parse tree. |

---

## Sample Resumes (`samples/`)

- `samples/software_engineer.txt` — Experienced SWE with multiple emails, US phone, and 25+ skills.
- `samples/data_scientist.txt` — ML/AI graduate researcher with Indian phone (`+91 98201-44556`), CGPA + percentage, and publications.
- `samples/minimal_fresher.txt` — Minimal resume missing email, LinkedIn, GitHub, and Projects (demonstrates Resume Score deductions and improvement tips).

---

## 2-Minute Demo Script

1. **0:00 – 0:20 (Overview & Extract)**: Double-click `index.html`. Click **Load sample** to run `extract(SAMPLE)`. Point out the **Extracted** tab showing animated counts, `Regular` vs `Context-Free` badges, and clickable copy chips.
2. **0:20 – 0:40 (Highlight & Score)**: Switch to **Highlight** to show non-overlapping maximal-munch `<mark>` spans, then **Score** to show the `100/100` circular meter, 8-axis SVG skills radar, and NFA → DFA → Min DFA state-count table.
3. **0:40 – 1:15 (Automata Lab & "Watch it think")**: Open **Automata Lab**, keep `(a|b)*abb` (or switch to `Email`), toggle between **NFA**, **DFA**, and **Min DFA** to show state reduction (`14 → 5 → 4`), and click **▶ Play** on `babb` to animate the input tape and active state transitions ending in `ACCEPTED`.
4. **1:15 – 1:40 (Playground & Grammar)**: Open **Playground**, click `(0|1)*01` or type an invalid regex like `(a|` to demonstrate live error handling (`Unmatched (`). Open **Grammar** to show the interactive CFG parse tree.
5. **1:40 – 2:00 (Viva Mode & Exports)**: Click **Viva Mode** in the top bar to show the TOC defense Q&A, then mention **Download JSON/CSV** and **Print report**.

---

## Run as mobile app

AutomataCV is a full **Progressive Web App (PWA)** with offline caching via `sw.js` and a standalone `manifest.json`.

### Android (Chrome / Edge)
1. Serve the project over `localhost` (e.g., `python -m http.server 8000`) or host it on any `https://` URL (such as GitHub Pages or Netlify).
2. Open the URL in **Chrome** or **Edge** on Android.
3. Tap the **📲 Install app** button in the top bar (or open the browser menu **⋮ → Install app / Add to Home screen**).
4. Launch **AutomataCV** from your home screen — it opens in standalone mode and works offline.

### iPhone / iPad (Safari)
1. Open the hosted `https://` URL in **Safari** (iOS requires Safari for Home Screen PWAs).
2. Tap the **Share** button (square with upward arrow) at the bottom of Safari.
3. Scroll down and tap **Add to Home Screen**, then tap **Add**.
4. Open **AutomataCV** from your Home Screen — it runs full-screen with safe-area padding and offline support.
