/* ==========================================================================
   NEXUSCALC — Futuristic 3D Scientific Calculator
   script.js  ·  Pure JavaScript (no libraries)
   --------------------------------------------------------------------------
   ARCHITECTURE
     A.  State            — all mutable app state lives in one object
     B.  DOM refs         — cached element references
     C.  Math engine      — tokenizer → parser (recursive descent) → evaluator
     D.  Calculator API   — insert, delete, clear, equals, sci helpers
     E.  Memory           — MC / MR / MS / M+ / M-
     F.  History          — add / render / clear / persist
     G.  Dashboard        — live clock + status indicators
     H.  Settings         — theme / sound / angle mode (persisted)
     I.  Effects          — particles, 3D mouse parallax, ripple, vibration
     J.  Wiring           — button + keyboard events + boot
   ========================================================================== */
(function () {
    'use strict';

    /* ======================================================================
       A. STATE
       ====================================================================== */
    const state = {
        expression: '',          // current editable expression string
        result: '',              // last evaluated result
        memory: 0,               // memory register
        count: 0,                // total calculations performed
        angleMode: 'DEG',        // 'DEG' or 'RAD'
        theme: 'dark',
        sound: true,
        history: [],             // [{expr, result}]
        undoStack: [],           // previous expression snapshots
        redoStack: [],           // popped snapshots for redo
        justEvaluated: false     // true right after pressing '='
    };

    /* ======================================================================
       B. DOM REFERENCES
       ====================================================================== */
    const $ = (id) => document.getElementById(id);
    const dom = {
        expression: $('expression'),
        result: $('result'),
        copyBtn: $('copy-btn'),
        calculator: $('calculator'),
        historyPanel: $('history-panel'),
        historyList: $('history-list'),
        historyClear: $('history-clear'),
        historyToggle: $('history-toggle'),
        loader: $('loader'),
        toast: $('toast'),
        canvas: $('particle-canvas'),
        // dashboard
        time: $('dash-time'),
        date: $('dash-date'),
        count: $('dash-count'),
        memory: $('dash-memory'),
        mode: $('dash-mode'),
        theme: $('dash-theme'),
        // toolbar
        themeToggle: $('theme-toggle'),
        themeIcon: $('theme-icon'),
        soundToggle: $('sound-toggle'),
        soundIcon: $('sound-icon'),
        modeToggle: $('mode-toggle'),
        modeIcon: $('mode-icon')
    };


    /* ======================================================================
       C. MATH ENGINE  (Tokenizer → Parser → Evaluator)
       Supports: + - * / % ^ mod, parentheses, unary minus, factorial (!),
                 functions sin/cos/tan/asin/acos/atan/log/ln/exp/sqrt/cbrt/
                 abs/floor/ceil/round, constants pi/e.
       The parser is a classic recursive-descent parser producing an AST,
       then evaluated. This avoids the dangers of eval().
       ====================================================================== */

    // --- C.1 Constants map (after symbol replacement) ---
    const MATH_CONSTANTS = { pi: Math.PI, e: Math.E };

    // --- C.2 Tokenizer ---
    // Splits the cleaned expression string into typed tokens.
    function tokenize(input) {
        const tokens = [];
        let i = 0;
        const s = input;

        while (i < s.length) {
            const c = s[i];

            // whitespace
            if (/\s/.test(c)) { i++; continue; }

            // numbers (int, decimal, scientific notation 1e5 handled by parser via 'e' const → numbers use E-free form)
            if (/[0-9.]/.test(c)) {
                let num = '';
                while (i < s.length && /[0-9.]/.test(s[i])) { num += s[i++]; }
                tokens.push({ type: 'num', value: parseFloat(num) });
                continue;
            }

            // identifiers (functions / constants)
            if (/[a-z]/.test(c)) {
                let name = '';
                while (i < s.length && /[a-z]/.test(s[i])) { name += s[i++]; }
                if (name in MATH_CONSTANTS) {
                    tokens.push({ type: 'num', value: MATH_CONSTANTS[name] });
                } else {
                    tokens.push({ type: 'func', value: name });
                }
                continue;
            }

            // operators
            if ('+-*/%^'.includes(c)) { tokens.push({ type: 'op', value: c }); i++; continue; }

            // factorial / modulus operator? handled specially: '!' as postfix
            if (c === '!') { tokens.push({ type: 'fact' }); i++; continue; }

            // parentheses / comma
            if (c === '(') { tokens.push({ type: 'lparen' }); i++; continue; }
            if (c === ')') { tokens.push({ type: 'rparen' }); i++; continue; }
            if (c === ',') { tokens.push({ type: 'comma' }); i++; continue; }

            throw new Error(`Unexpected character "${c}"`);
        }
        return tokens;
    }

    // --- C.3 Parser (recursive descent) ---
    // Grammar (precedence low → high):
    //   expr     := term (('+'|'-') term)*
    //   term     := factor (('*'|'/'|'mod') factor)*
    //   factor   := unary ('^' factor)?          (right-assoc power)
    //   unary    := ('-'|'+') unary | postfix
    //   postfix  := primary ('!')*
    //   primary  := num | func '(' expr (',' expr)* ')' | '(' expr ')'
    function parse(tokens) {
        let pos = 0;
        const peek = () => tokens[pos];
        const next = () => tokens[pos++];
        const expect = (type) => {
            const t = next();
            if (!t || t.type !== type) throw new Error('Malformed expression');
            return t;
        };

        function parseExpr() {
            let node = parseTerm();
            while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
                const op = next().value;
                node = { type: 'binop', op, left: node, right: parseTerm() };
            }
            return node;
        }

        function parseTerm() {
            let node = parseFactor();
            while (peek() && ((peek().type === 'op' && '*/%'.includes(peek().value)))) {
                const op = next().value;
                node = { type: 'binop', op, left: node, right: parseFactor() };
            }
            // 'mod' operator appears as func token from tokenizer? No — 'mod' becomes a func token.
            // We handle mod as a binary via a special case in parseFactor below using comma form not needed.
            return node;
        }

        function parseFactor() {
            let base = parseUnary();
            if (peek() && peek().type === 'op' && peek().value === '^') {
                next();
                const exp = parseFactor(); // right associative
                base = { type: 'binop', op: '^', left: base, right: exp };
            }
            return base;
        }

        function parseUnary() {
            if (peek() && peek().type === 'op' && (peek().value === '-' || peek().value === '+')) {
                const op = next().value;
                return { type: 'unary', op, operand: parseUnary() };
            }
            return parsePostfix();
        }

        function parsePostfix() {
            let node = parsePrimary();
            while (peek() && peek().type === 'fact') {
                next();
                node = { type: 'factorial', operand: node };
            }
            return node;
        }

        function parsePrimary() {
            const t = peek();
            if (!t) throw new Error('Unexpected end of expression');
            if (t.type === 'num') { next(); return { type: 'num', value: t.value }; }
            if (t.type === 'lparen') {
                next();
                const node = parseExpr();
                expect('rparen');
                return node;
            }
            if (t.type === 'func') {
                next();
                // 'mod' is treated as binary operator: we expect  expr mod expr
                if (t.value === 'mod') {
                    // shouldn't reach here as primary in normal flow; handled by implicit rewrite
                    throw new Error('Unexpected "mod"');
                }
                expect('lparen');
                const args = [parseExpr()];
                while (peek() && peek().type === 'comma') { next(); args.push(parseExpr()); }
                expect('rparen');
                return { type: 'call', name: t.value, args };
            }
            throw new Error('Unexpected token');
        }

        const ast = parseExpr();
        if (pos < tokens.length) throw new Error('Unexpected trailing tokens');
        return ast;
    }

    // --- C.4 Evaluator ---
    function factorial(n) {
        if (n < 0 || !Number.isFinite(n)) throw new Error('Invalid factorial');
        if (Math.floor(n) !== n) n = Math.floor(n); // floor for safety
        let r = 1;
        for (let k = 2; k <= n; k++) r *= k;
        return r;
    }

    const FUNCS = {
        sin:  (x) => Math.sin(toRad(x)),
        cos:  (x) => Math.cos(toRad(x)),
        tan:  (x) => Math.tan(toRad(x)),
        asin: (x) => fromRad(Math.asin(x)),
        acos: (x) => fromRad(Math.acos(x)),
        atan: (x) => fromRad(Math.atan(x)),
        log:  (x) => Math.log10(x),
        ln:   (x) => Math.log(x),
        exp:  (x) => Math.exp(x),
        sqrt: (x) => Math.sqrt(x),
        cbrt: (x) => Math.cbrt(x),
        abs:  (x) => Math.abs(x),
        floor:(x) => Math.floor(x),
        ceil: (x) => Math.ceil(x),
        round:(x) => Math.round(x),
        nthrt:(x, n) => Math.pow(x, 1 / n)
    };

    // Angle conversions depend on current mode
    function toRad(x) { return state.angleMode === 'DEG' ? x * Math.PI / 180 : x; }
    function fromRad(x) { return state.angleMode === 'DEG' ? x * 180 / Math.PI : x; }

    function evaluate(ast) {
        switch (ast.type) {
            case 'num': return ast.value;
            case 'unary':
                return ast.op === '-' ? -evaluate(ast.operand) : evaluate(ast.operand);
            case 'factorial':
                return factorial(evaluate(ast.operand));
            case 'binop': {
                const a = evaluate(ast.left);
                const b = evaluate(ast.right);
                switch (ast.op) {
                    case '+': return a + b;
                    case '-': return a - b;
                    case '*': return a * b;
                    case '/': return a / b;
                    case '%': return a % b;
                    case '^': return Math.pow(a, b);
                }
                throw new Error('Unknown operator');
            }
            case 'call': {
                const fn = FUNCS[ast.name];
                if (!fn) throw new Error(`Unknown function "${ast.name}"`);
                return fn(...ast.args.map(evaluate));
            }
        }
        throw new Error('Cannot evaluate node');
    }

    // --- C.5 Pre-process expression string before parsing ---
    // Converts display symbols into a parser-friendly format.
    function preprocess(expr) {
        let s = expr
            .replace(/×/g, '*')
            .replace(/÷/g, '/')
            .replace(/−/g, '-')
            .replace(/π/g, 'pi')
            .replace(/√\(/g, 'sqrt(')
            .replace(/∛\(/g, 'cbrt(')
            .replace(/\|x\|/g, 'abs')
            .replace(/⌊x⌋/g, 'floor')
            .replace(/⌈x⌉/g, 'ceil')
            .replace(/mod/g, '%')        // treat 'mod' as the % binary op
            .replace(/,/g, ',');         // keep commas

        // Auto-close trailing open parentheses
        const opens = (s.match(/\(/g) || []).length;
        const closes = (s.match(/\)/g) || []).length;
        if (opens > closes) s += ')'.repeat(opens - closes);

        // Implicit multiplication:  2( → 2*( ,  )2 → )*2 ,  2pi → 2*pi ,  )pi → )*pi
        s = s.replace(/(\d|\))\s*(\(|[a-z])/gi, '$1*$2');

        // Handle trailing operator → drop it for evaluation
        s = s.replace(/[+\-*/^(]$/, '');

        return s;
    }

    // --- C.6 Public evaluate wrapper ---
    function compute(rawExpr) {
        if (!rawExpr || !rawExpr.trim()) return '';
        const cleaned = preprocess(rawExpr);
        const tokens = tokenize(cleaned);
        if (!tokens.length) return '';
        const ast = parse(tokens);
        const val = evaluate(ast);
        if (!Number.isFinite(val)) throw new Error('Math error');
        return formatResult(val);
    }

    // Format a number for display (handles precision + scientific notation)
    function formatResult(n) {
        if (Object.is(n, -0)) n = 0;
        if (n === 0) return '0';
        const abs = Math.abs(n);
        if (abs !== 0 && (abs < 1e-6 || abs >= 1e15)) {
            return n.toExponential(8).replace(/\.?0+e/, 'e');
        }
        // round to 12 significant digits to tame float errors
        const rounded = parseFloat(n.toPrecision(12));
        return String(rounded);
    }


    /* ======================================================================
       D. CALCULATOR API
       ====================================================================== */

    // push current expression to undo stack before mutating
    function snapshot() {
        state.undoStack.push(state.expression);
        if (state.undoStack.length > 100) state.undoStack.shift();
        state.redoStack = [];
    }

    function insert(text) {
        snapshot();
        if (state.justEvaluated) {
            // If starting a new entry after '=', keep result as the base
            // when the next input is an operator, otherwise start fresh.
            const isOperator = /^[+\-*/%^]|mod$/.test(text);
            if (isOperator) {
                state.expression = state.result + text;
            } else {
                state.expression = text;
            }
            state.justEvaluated = false;
        } else {
            state.expression += text;
        }
        updateDisplay();
        playTone('click');
    }

    function deleteLast() {
        if (!state.expression) return;
        snapshot();
        // Remove multi-character function names (with optional '(') in one stroke,
        // otherwise just delete a single trailing character.
        const fnMatch = state.expression.match(/(asin\(|acos\(|atan\(|sin\(|cos\(|tan\(|log\(|ln\(|exp\(|sqrt\(|cbrt\(|abs\(|floor\(|ceil\(|round\(|nthrt\(|∛\(|√\(|mod)$/);
        if (fnMatch) {
            state.expression = state.expression.slice(0, -fnMatch[0].length);
        } else {
            state.expression = state.expression.slice(0, -1);
        }
        state.justEvaluated = false;
        updateDisplay();
        playTone('click');
    }

    function clearEntry() {
        snapshot();
        state.expression = '';
        state.result = '';
        state.justEvaluated = false;
        updateDisplay();
        playTone('click');
    }

    function allClear() {
        snapshot();
        state.expression = '';
        state.result = '';
        state.justEvaluated = false;
        dom.result.classList.remove('is-error');
        updateDisplay();
        playTone('click');
    }

    function negate() {
        snapshot();
        if (!state.expression) {
            state.expression = '-';
        } else {
            // wrap last number in -( ... )
            state.expression = '-(' + state.expression + ')';
        }
        updateDisplay();
        playTone('click');
    }

    function equals() {
        if (!state.expression) return;
        try {
            const res = compute(state.expression);
            if (res === '' || res === undefined) return;
            state.result = res;
            state.count++;
            addHistory(state.expression, res);
            state.justEvaluated = true;
            dom.result.classList.remove('is-error');
            flashResult();
            updateDisplay();
            pulseDashboard(dom.count);
            playTone('success');
        } catch (err) {
            state.result = 'Error';
            dom.result.classList.add('is-error');
            updateDisplay();
            showToast('Invalid expression', true);
            playTone('error');
        }
    }

    // --- scientific action helpers (wrap/modify current expression) ---
    function wrapFunction(fnOpen) { insert(fnOpen); }

    function applyPostfix(wrapper) {
        snapshot();
        state.expression = wrapper.replace('?', state.expression || '0');
        state.justEvaluated = false;
        updateDisplay();
        playTone('click');
    }

    const sciActions = {
        squared:    () => applyPostfix('(?^2)'),
        cubed:      () => applyPostfix('(?^3)'),
        pow:        () => insert('^'),
        'nth-root': () => insert('nthrt('),
        factorial:  () => { snapshot(); state.expression += '!'; updateDisplay(); playTone('click'); },
        reciprocal: () => applyPostfix('1/(?)'),
        random:     () => { snapshot(); state.expression = String(Math.random()); updateDisplay(); playTone('click'); }
    };

    /* ======================================================================
       E. MEMORY  (MC / MR / MS / M+ / M-)
       ====================================================================== */
    const memActions = {
        mc: () => { state.memory = 0; showToast('Memory cleared'); },
        mr: () => { insert(String(state.memory)); },
        ms: () => { state.memory = parseFloat(state.result) || currentNumber(); showToast('Saved to memory'); },
        'm-plus':  () => { state.memory += currentNumber(); pulseDashboard(dom.memory); },
        'm-minus': () => { state.memory -= currentNumber(); pulseDashboard(dom.memory); }
    };

    // grab the last number in the expression (or result) for memory ops
    function currentNumber() {
        if (state.result && Number.isFinite(parseFloat(state.result))) return parseFloat(state.result);
        const m = state.expression.match(/-?\d*\.?\d+$/);
        return m ? parseFloat(m[0]) : 0;
    }


    /* ======================================================================
       F. HISTORY
       ====================================================================== */
    function addHistory(expr, result) {
        state.history.unshift({ expr, result });
        if (state.history.length > 100) state.history.pop();
        renderHistory();
        persist();
    }

    function renderHistory() {
        if (!state.history.length) {
            dom.historyList.innerHTML = '<li class="history__empty">No calculations yet.</li>';
            return;
        }
        dom.historyList.innerHTML = state.history.map((h, i) =>
            `<li class="history__item" data-i="${i}">
                <div class="history__expr">${escapeHtml(h.expr)} =</div>
                <div class="history__res">${escapeHtml(h.result)}</div>
            </li>`
        ).join('');
    }

    function useHistoryItem(i) {
        if (!state.history[i]) return;
        snapshot();
        state.expression = String(state.history[i].result);
        state.justEvaluated = false;
        updateDisplay();
        playTone('click');
    }

    function clearHistory() {
        state.history = [];
        renderHistory();
        persist();
        showToast('History cleared');
    }


    /* ======================================================================
       G. DASHBOARD (live clock + indicators)
       ====================================================================== */
    const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

    function updateClock() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        dom.time.textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
        dom.date.textContent = `${DAYS[d.getDay()]} ${pad(d.getDate())} ${MONTHS[d.getMonth()]}`;
    }

    function pulseDashboard(el) {
        el.classList.remove('is-pulse');
        void el.offsetWidth; // reflow to restart animation
        el.classList.add('is-pulse');
    }


    /* ======================================================================
       H. SETTINGS (theme / sound / angle mode) + persistence
       ====================================================================== */
    const STORAGE_KEY = 'nexuscalc-state';

    function persist() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                theme: state.theme, sound: state.sound,
                angleMode: state.angleMode, history: state.history,
                memory: state.memory, count: state.count
            }));
        } catch (_) { /* storage may be unavailable */ }
    }

    function restore() {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
            if (!saved) return;
            state.theme = saved.theme || 'dark';
            state.sound = saved.sound !== false;
            state.angleMode = saved.angleMode || 'DEG';
            state.history = saved.history || [];
            state.memory = saved.memory || 0;
            state.count = saved.count || 0;
        } catch (_) { /* ignore */ }
    }

    function applyTheme() {
        document.documentElement.setAttribute('data-theme', state.theme);
        dom.themeIcon.textContent = state.theme === 'dark' ? '🌙' : '☀️';
        dom.theme.textContent = state.theme.toUpperCase();
        persist();
    }

    function toggleTheme() {
        state.theme = state.theme === 'dark' ? 'light' : 'dark';
        applyTheme();
        playTone('click');
    }

    function applySound() {
        dom.soundIcon.textContent = state.sound ? '🔊' : '🔇';
        persist();
    }

    function toggleSound() {
        state.sound = !state.sound;
        applySound();
        if (state.sound) playTone('click');
    }

    function applyMode() {
        dom.modeIcon.textContent = state.angleMode;
        dom.mode.textContent = state.angleMode;
        persist();
    }

    function toggleMode() {
        state.angleMode = state.angleMode === 'DEG' ? 'RAD' : 'DEG';
        applyMode();
        pulseDashboard(dom.mode);
        playTone('click');
    }


    /* ======================================================================
       I. EFFECTS — particles, 3D parallax, ripple, vibration, sound
       ====================================================================== */

    // --- I.1 Particle background (lightweight canvas) ---
    const particles = [];
    function initParticles() {
        const canvas = dom.canvas;
        const ctx = canvas.getContext('2d');
        let w, h;
        const COUNT = Math.min(70, Math.floor(window.innerWidth / 22));

        function resize() {
            w = canvas.width = window.innerWidth;
            h = canvas.height = window.innerHeight;
        }
        resize();
        window.addEventListener('resize', resize);

        const colors = ['0,229,255', '168,85,247', '46,123,255'];
        for (let i = 0; i < COUNT; i++) {
            particles.push({
                x: Math.random() * w,
                y: Math.random() * h,
                r: Math.random() * 2 + 0.6,
                vx: (Math.random() - 0.5) * 0.4,
                vy: (Math.random() - 0.5) * 0.4,
                c: colors[(Math.random() * colors.length) | 0],
                a: Math.random() * 0.5 + 0.2
            });
        }

        function draw() {
            ctx.clearRect(0, 0, w, h);
            for (const p of particles) {
                p.x += p.vx; p.y += p.vy;
                if (p.x < 0) p.x = w; else if (p.x > w) p.x = 0;
                if (p.y < 0) p.y = h; else if (p.y > h) p.y = 0;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(${p.c},${p.a})`;
                ctx.shadowBlur = 8;
                ctx.shadowColor = `rgba(${p.c},0.8)`;
                ctx.fill();
            }
            ctx.shadowBlur = 0;
            requestAnimationFrame(draw);
        }
        draw();
    }

    // --- I.2 3D mouse parallax tilt on calculator ---
    function initParallax() {
        const calc = dom.calculator;
        let raf = null;
        const ENABLE_FLOAT = window.innerWidth > 520;

        function onMove(e) {
            const point = e.touches ? e.touches[0] : e;
            const rect = calc.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            const dx = (point.clientX - cx) / rect.width;
            const dy = (point.clientY - cy) / rect.height;
            const maxTilt = 8; // degrees
            if (raf) cancelAnimationFrame(raf);
            raf = requestAnimationFrame(() => {
                calc.style.transform =
                    `rotateY(${dx * maxTilt}deg) rotateX(${-dy * maxTilt}deg)`;
            });
        }
        function onLeave() {
            calc.style.transform = '';
        }
        if (ENABLE_FLOAT) {
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseleave', onLeave);
        }
    }

    // --- I.3 Ripple effect on key press ---
    function createRipple(el, e) {
        const rect = el.getBoundingClientRect();
        const x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
        const y = (e.touches ? e.touches[0].clientY : e.clientY) - rect.top;
        const ripple = document.createElement('span');
        ripple.className = 'ripple';
        ripple.style.left = x + 'px';
        ripple.style.top = y + 'px';
        el.appendChild(ripple);
        setTimeout(() => ripple.remove(), 600);
    }

    // --- I.4 Vibration (mobile) ---
    function vibrate(ms) {
        if (navigator.vibrate) navigator.vibrate(ms);
    }

    // --- I.5 Sound effects (WebAudio — no files needed) ---
    let audioCtx = null;
    function playTone(type) {
        if (!state.sound) return;
        try {
            audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
            const o = audioCtx.createOscillator();
            const g = audioCtx.createGain();
            const freqs = { click: 320, success: 660, error: 140 };
            o.frequency.value = freqs[type] || 320;
            o.type = type === 'error' ? 'sawtooth' : 'sine';
            g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
            g.gain.exponentialRampToValueAtTime(0.12, audioCtx.currentTime + 0.01);
            g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.18);
            o.connect(g).connect(audioCtx.destination);
            o.start();
            o.stop(audioCtx.currentTime + 0.2);
        } catch (_) { /* audio not available */ }
    }


    /* ======================================================================
       J. WIRING — events + boot
       ====================================================================== */

    // Update display elements from state
    function updateDisplay() {
        dom.expression.textContent = state.expression || '0';
        dom.result.textContent = state.result || '';
        dom.expression.scrollTop = dom.expression.scrollHeight;
    }

    // brief fade-in animation on new result
    function flashResult() {
        dom.result.classList.remove('is-new');
        void dom.result.offsetWidth;
        dom.result.classList.add('is-new');
    }

    // small toast helper
    let toastTimer = null;
    function showToast(msg, isError) {
        dom.toast.textContent = msg;
        dom.toast.classList.toggle('is-error', !!isError);
        dom.toast.classList.add('is-show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => dom.toast.classList.remove('is-show'), 1900);
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, (c) =>
            ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    // --- J.1 Button click handling (delegated) ---
    function handleButton(btn, e) {
        const insertText = btn.getAttribute('data-insert');
        const action = btn.getAttribute('data-action');

        createRipple(btn, e);
        vibrate(8);

        if (insertText !== null) {
            insert(insertText);
        } else if (action) {
            if (sciActions[action]) sciActions[action]();
            else if (memActions[action]) { memActions[action](); updateDisplay(); pulseDashboard(dom.memory); }
            else if (action === 'equals') equals();
            else if (action === 'clear') clearEntry();
            else if (action === 'all-clear') allClear();
            else if (action === 'delete') deleteLast();
            else if (action === 'negate') negate();
            else if (action === 'undo') undo();
            else if (action === 'redo') redo();
        }
    }

    function undo() {
        if (!state.undoStack.length) return;
        state.redoStack.push(state.expression);
        state.expression = state.undoStack.pop();
        state.justEvaluated = false;
        updateDisplay();
        playTone('click');
    }

    function redo() {
        if (!state.redoStack.length) return;
        state.undoStack.push(state.expression);
        state.expression = state.redoStack.pop();
        updateDisplay();
        playTone('click');
    }

    // --- J.2 Keyboard support ---
    const KEY_MAP = {
        Enter: 'equals', '=': 'equals',
        Escape: 'all-clear',
        Backspace: 'delete',
        Delete: 'clear'
    };

    function handleKey(e) {
        // ignore when modifier keys are held (let user copy etc.)
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const k = e.key;

        // mapped actions
        if (KEY_MAP[k]) {
            e.preventDefault();
            const fakeBtn = document.querySelector(`[data-action="${KEY_MAP[k]}"]`);
            if (fakeBtn) {
                handleButton(fakeBtn, { clientX: 0, clientY: 0 });
                flashKey(fakeBtn);
            }
            return;
        }
        // direct insert: digits, operators, parentheses, dot
        if (/^[0-9+\-*/().%^!]$/.test(k)) {
            e.preventDefault();
            const sym = k === '*' ? '×' : k === '/' ? '÷' : k;
            // find a matching button to animate
            const btn = document.querySelector(`[data-insert="${sym}"]`) ||
                        document.querySelector(`[data-insert="${k}"]`);
            if (btn) { handleButton(btn, { clientX: 0, clientY: 0 }); flashKey(btn); }
            else insert(k);
            return;
        }
    }

    function flashKey(btn) {
        btn.classList.add('is-pressed');
        setTimeout(() => btn.classList.remove('is-pressed'), 120);
    }

    // --- J.3 Copy result ---
    function copyResult() {
        const text = state.result || state.expression;
        if (!text) { showToast('Nothing to copy'); return; }
        const fallback = () => {
            const ta = document.createElement('textarea');
            ta.value = text; document.body.appendChild(ta); ta.select();
            try { document.execCommand('copy'); } catch (_) {}
            ta.remove();
        };
        if (navigator.clipboard) {
            navigator.clipboard.writeText(text).then(
                () => showToast('Copied: ' + text),
                fallback
            );
        } else fallback();
        showToast('Copied: ' + text);
        playTone('success');
    }

    // --- J.4 Toggle history panel ---
    function toggleHistoryPanel() {
        dom.historyPanel.classList.toggle('is-collapsed');
        playTone('click');
    }


    /* ======================================================================
       BOOT
       ====================================================================== */
    function bindEvents() {
        // Delegate all key/button clicks
        document.querySelectorAll('.key').forEach((btn) => {
            btn.addEventListener('click', (e) => handleButton(btn, e));
        });

        // toolbar
        dom.themeToggle.addEventListener('click', toggleTheme);
        dom.soundToggle.addEventListener('click', toggleSound);
        dom.modeToggle.addEventListener('click', toggleMode);
        dom.historyToggle.addEventListener('click', toggleHistoryPanel);

        // history
        dom.historyClear.addEventListener('click', clearHistory);
        dom.historyList.addEventListener('click', (e) => {
            const item = e.target.closest('.history__item');
            if (item) useHistoryItem(parseInt(item.dataset.i, 10));
        });

        // copy
        dom.copyBtn.addEventListener('click', copyResult);

        // keyboard
        document.addEventListener('keydown', handleKey);
    }

    function boot() {
        restore();           // load saved settings/history
        applyTheme();
        applySound();
        applyMode();
        updateDisplay();
        renderHistory();
        bindEvents();
        initParticles();
        initParallax();

        // dashboard updates
        updateClock();
        setInterval(updateClock, 1000);

        // hide loader
        window.addEventListener('load', () => {
            setTimeout(() => dom.loader.classList.add('is-hidden'), 600);
        });
        // fallback in case load already fired
        setTimeout(() => dom.loader.classList.add('is-hidden'), 1800);
    }

    // expose for debugging / demo
    window.NexusCalc = { state, compute };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
