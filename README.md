# NEXUSCALC — AI & Data Science · Next Generation 3D Scientific Calculator

A premium, futuristic scientific calculator built with **pure HTML, CSS, and JavaScript** — no frameworks, no libraries (only Google Fonts). Designed as an AI & Data Science engineering mini-project with a glassmorphism interface, floating 3D buttons, neon glow, particle background, and a full scientific math engine.

![Tech](https://img.shields.io/badge/HTML-CSS-JS-blueviolet) ![NoFrameworks](https://img.shields.io/badge/dependencies-0-success) ![Responsive](https://img.shields.io/badge/responsive-desktop%20%7C%20tablet%20%7C%20mobile-cyan)

---

## ✨ Highlights

- **3D glassmorphism UI** with frosted glass, animated glowing borders, and a glow beneath the calculator.
- **Floating buttons** with metallic depth, soft reflections, ripple clicks, and neon hover glows.
- **Mouse parallax** — the calculator tilts in 3D as you move the mouse.
- **Particle background** + drifting animated gradient.
- **Dark / Light theme** toggle with full theme indicators.
- **Sound effects** (WebAudio — no audio files) and **vibration** on mobile.
- **Keyboard support**, **undo / redo**, **copy result**, **calculation history**.
- **Safe math engine** — a real tokenizer + recursive-descent parser (no `eval()`).

---

## 📁 Project Structure

```
/project
├── index.html      # Markup: dashboard, display, keypads, history, toggles
├── style.css       # Glassmorphism, 3D buttons, neon glow, animations, themes
├── script.js       # Math engine, memory, history, effects, keyboard, settings
└── README.md       # This file
```

---

## 🧮 Features

### Basic Operations
Addition `+`, Subtraction `−`, Multiplication `×`, Division `÷`, Percentage `%`, Decimal `.`, Brackets `( )`, Positive/Negative `±`, Clear `C`, All Clear `AC`, Delete `⌫`.

### Scientific Functions
| Category | Functions |
|----------|-----------|
| Trigonometry | `sin`, `cos`, `tan`, `asin`, `acos`, `atan` (DEG / RAD) |
| Logarithms | `log` (base 10), `ln` (natural), `exp` |
| Powers & roots | `x²`, `x³`, `xʸ`, `√`, `∛`, `ⁿ√x` (nth root) |
| Constants | `π`, `e` |
| Number theory | Factorial `x!`, Absolute `|x|`, Modulus `mod`, Reciprocal `1/x` |
| Rounding | `floor`, `ceil`, `round` |
| Misc | Random number `rand` |

### Memory Functions
`MC` (clear), `MR` (recall), `MS` (store), `M+` (add), `M−` (subtract).

### Advanced
- **Calculation History** — scrollable, click any entry to reuse its result.
- **Copy Result** button.
- **Keyboard Support** — type expressions directly.
- **Error Handling** — invalid expression detection with toast feedback.
- **Scientific Notation** — automatic for very large/small results.
- **Auto Parentheses** — trailing `(` are auto-closed on evaluation.
- **Undo / Redo** — `↶` / `↷`.
- **Theme Toggle** (Light/Dark) and **Sound Toggle**.
- **Vibration** support on mobile.
- **High Precision** — results rounded to 12 significant digits.
- **Persistence** — theme, mode, history, memory, and count saved to `localStorage`.

### AI-Style Dashboard
Live display of: **Current Time**, **Date**, **Calculation Count**, **Memory Status**, **DEG/RAD Mode**, **Theme**.

---

## ⌨️ Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `0`–`9`, `.`, `+ - * / ( ) % ^ !` | Insert |
| `Enter` / `=` | Calculate |
| `Backspace` | Delete last |
| `Delete` | Clear entry |
| `Esc` | All clear |

---

## 🚀 How to Run

This is a static site — no build step required.

1. Download / clone the four files into one folder.
2. Double-click **`index.html`** to open it in any modern browser.
3. That's it. ✅

> Tip: For the full particle + 3D experience, use a Chromium/Firefox/Safari desktop browser.

---

## 🛠️ How It Works (Brief)

**`script.js`** is organized into clear sections:

1. **State** — one object holds all mutable app data.
2. **Math engine** — `tokenize()` → `parse()` (recursive-descent) → `evaluate()` AST walk. Avoids the security and correctness pitfalls of `eval()`.
3. **Calculator API** — `insert`, `delete`, `clear`, `equals`, scientific helpers.
4. **Memory / History / Dashboard / Settings** — each isolated into small functions.
5. **Effects** — canvas particles, 3D parallax tilt, ripple, vibration, WebAudio tones.
6. **Wiring** — delegated button events + keyboard handler.

The math engine is accessible from the console for debugging:
```js
NexusCalc.compute('sin(30) + 2^3');  // "8.5"  (in DEG mode)
```

---

## 🎨 Customization

All colors, radii, spacing, and glows are defined as **CSS variables** at the top of `style.css` under `:root` (and the light-theme overrides in `[data-theme="light"]`). Change a few variables to re-skin the entire calculator.

---

## 🌐 Browser Support

Modern evergreen browsers (Chrome, Edge, Firefox, Safari). Uses `backdrop-filter`, `mask-composite`, WebAudio, and `localStorage` — all widely supported.

---

## 📜 License

Free to use for educational and demonstration purposes. Built as a college mini-project showcase. © 2026 NEXUSCALC.
