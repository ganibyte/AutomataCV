/**
 * AutomataEngine — Pure Vanilla JS Regular Expression & Finite Automata Engine
 *
 * Pipeline:
 *   1. tokenize(pattern)       -> token stream (with explicit concat, char classes, escapes, dot)
 *   2. toPostfix(tokens)       -> postfix token stream (Shunting-Yard)
 *   3. buildNFA(postfix, alph) -> Thompson's NFA with epsilon moves
 *   4. nfaToDFA(nfa)           -> Subset construction
 *   5. minimizeDFA(dfa)        -> Moore's partition refinement
 *   6. fullMatch(dfa, str)     -> boolean
 *   7. trace(dfa, str)         -> step-by-step [{ index, from, char, to, symbolLabel, accepted }]
 *   8. scan(dfa, text)         -> [{ match, start, end }] via maximal munch
 *   9. nfaToGraph / dfaToGraph -> { nodes, edges } for visualization
 *
 * Implemented from scratch with zero RegExp usage and zero external dependencies.
 */
(function (globalScope) {
  'use strict';

  const MAX_CHAR_CODE = 0xFFFF; // BMP UTF-16 code units

  // ---------------------------------------------------------------------------
  // Character Interval Helpers (no RegExp used anywhere)
  // ---------------------------------------------------------------------------

  function normalizeIntervals(intervals) {
    if (!intervals || intervals.length === 0) return [];
    const sorted = intervals
      .map(function (iv) { return [iv[0], iv[1]]; })
      .sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    const merged = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
      const prev = merged[merged.length - 1];
      const curr = sorted[i];
      if (curr[0] <= prev[1] + 1) {
        if (curr[1] > prev[1]) prev[1] = curr[1];
      } else {
        merged.push(curr);
      }
    }
    return merged;
  }

  function complementIntervals(intervals) {
    const norm = normalizeIntervals(intervals);
    const result = [];
    let cursor = 0;
    for (let i = 0; i < norm.length; i++) {
      const lo = norm[i][0];
      const hi = norm[i][1];
      if (cursor < lo) {
        result.push([cursor, lo - 1]);
      }
      cursor = hi + 1;
    }
    if (cursor <= MAX_CHAR_CODE) {
      result.push([cursor, MAX_CHAR_CODE]);
    }
    return result;
  }

  function formatChar(code) {
    if (code === 9) return '\\t';
    if (code === 10) return '\\n';
    if (code === 13) return '\\r';
    if (code === 32) return "' '";
    if (code < 32 || code >= 127) {
      return '\\u' + code.toString(16).padStart(4, '0');
    }
    return String.fromCharCode(code);
  }

  function formatIntervalsLabel(intervals) {
    const norm = normalizeIntervals(intervals);
    if (norm.length === 0) return '∅';
    // Check for dot (all except \n)
    if (
      norm.length === 2 &&
      norm[0][0] === 0 && norm[0][1] === 9 &&
      norm[1][0] === 11 && norm[1][1] === MAX_CHAR_CODE
    ) {
      return '.';
    }
    // Check for full wildcard
    if (norm.length === 1 && norm[0][0] === 0 && norm[0][1] === MAX_CHAR_CODE) {
      return 'ANY';
    }
    // If complement is much shorter (e.g. [^x]), format as [^...]
    const comp = complementIntervals(norm);
    if (comp.length > 0 && comp.length < norm.length && (norm[norm.length - 1][1] === MAX_CHAR_CODE || norm[0][0] === 0)) {
      let inner = '';
      for (let i = 0; i < comp.length; i++) {
        const lo = comp[i][0];
        const hi = comp[i][1];
        if (lo === hi) inner += formatChar(lo);
        else if (hi === lo + 1) inner += formatChar(lo) + formatChar(hi);
        else inner += formatChar(lo) + '-' + formatChar(hi);
      }
      return '[^' + inner + ']';
    }
    if (norm.length === 1 && norm[0][0] === norm[0][1]) {
      return formatChar(norm[0][0]);
    }
    const parts = [];
    for (let i = 0; i < norm.length; i++) {
      const lo = norm[i][0];
      const hi = norm[i][1];
      if (lo === hi) parts.push(formatChar(lo));
      else if (hi === lo + 1) parts.push(formatChar(lo) + ', ' + formatChar(hi));
      else parts.push(formatChar(lo) + '-' + formatChar(hi));
    }
    return parts.length === 1 ? parts[0] : '[' + parts.join(', ') + ']';
  }

  function escapeIntervals(ch) {
    switch (ch) {
      case 'd': return [[48, 57]]; // 0-9
      case 'D': return complementIntervals([[48, 57]]);
      case 'w': return [[48, 57], [65, 90], [95, 95], [97, 122]]; // 0-9 A-Z _ a-z
      case 'W': return complementIntervals([[48, 57], [65, 90], [95, 95], [97, 122]]);
      case 's': return [[9, 13], [32, 32]]; // \t \n \v \f \r space
      case 'S': return complementIntervals([[9, 13], [32, 32]]);
      case 'n': return [[10, 10]];
      case 'r': return [[13, 13]];
      case 't': return [[9, 9]];
      default: {
        const code = ch.charCodeAt(0);
        return [[code, code]];
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 1. Regex Tokenizer
  // ---------------------------------------------------------------------------

  function parseCharClass(pattern, startIndex) {
    let i = startIndex + 1; // skip '['
    if (i >= pattern.length) {
      throw new Error("Unclosed character class '[' at index " + startIndex);
    }

    let negated = false;
    if (pattern[i] === '^') {
      negated = true;
      i++;
    }

    if (i >= pattern.length) {
      throw new Error("Unclosed character class '[' at index " + startIndex);
    }
    if (pattern[i] === ']') {
      throw new Error("Empty character class at index " + startIndex);
    }

    const intervals = [];
    // Track items so we can detect ranges like a-z
    while (i < pattern.length && pattern[i] !== ']') {
      let itemIntervals = null;
      let singleCode = null;

      if (pattern[i] === '\\') {
        i++;
        if (i >= pattern.length) {
          throw new Error("Trailing backslash '\\' inside character class");
        }
        const esc = pattern[i];
        i++;
        itemIntervals = escapeIntervals(esc);
        if (itemIntervals.length === 1 && itemIntervals[0][0] === itemIntervals[0][1]) {
          singleCode = itemIntervals[0][0];
        }
      } else {
        singleCode = pattern.charCodeAt(i);
        itemIntervals = [[singleCode, singleCode]];
        i++;
      }

      // Check if this is a range: <singleChar>-<singleChar>
      if (
        singleCode !== null &&
        i + 1 < pattern.length &&
        pattern[i] === '-' &&
        pattern[i + 1] !== ']'
      ) {
        i++; // skip '-'
        let endCode = null;
        if (pattern[i] === '\\') {
          i++;
          if (i >= pattern.length) {
            throw new Error("Trailing backslash '\\' inside character class");
          }
          const escEnd = escapeIntervals(pattern[i]);
          i++;
          if (escEnd.length !== 1 || escEnd[0][0] !== escEnd[0][1]) {
            throw new Error("Invalid character range in character class at index " + (i - 1));
          }
          endCode = escEnd[0][0];
        } else {
          endCode = pattern.charCodeAt(i);
          i++;
        }

        if (singleCode > endCode) {
          throw new Error(
            "Invalid character range '" +
              String.fromCharCode(singleCode) + '-' + String.fromCharCode(endCode) +
              "' in character class"
          );
        }
        intervals.push([singleCode, endCode]);
      } else {
        for (let k = 0; k < itemIntervals.length; k++) {
          intervals.push(itemIntervals[k]);
        }
      }
    }

    if (i >= pattern.length || pattern[i] !== ']') {
      throw new Error("Unclosed character class '[' at index " + startIndex);
    }

    const normalized = negated
      ? complementIntervals(intervals)
      : normalizeIntervals(intervals);

    if (normalized.length === 0) {
      throw new Error("Character class matches no characters at index " + startIndex);
    }

    return {
      token: {
        type: 'CLASS',
        intervals: normalized,
        raw: pattern.slice(startIndex, i + 1)
      },
      nextIndex: i + 1
    };
  }

  /**
   * Tokenize a regex string into a validated token array with explicit CONCAT tokens.
   */
  function tokenize(pattern) {
    if (typeof pattern !== 'string') {
      throw new TypeError('Regex pattern must be a string');
    }

    if (pattern.length === 0) {
      return [{ type: 'EPSILON' }];
    }

    const rawTokens = [];
    let parenDepth = 0;
    let i = 0;

    while (i < pattern.length) {
      const ch = pattern[i];

      if (ch === '\\') {
        if (i + 1 >= pattern.length) {
          throw new Error("Trailing backslash '\\' at index " + i);
        }
        const esc = pattern[i + 1];
        rawTokens.push({
          type: 'CLASS',
          intervals: normalizeIntervals(escapeIntervals(esc)),
          raw: '\\' + esc
        });
        i += 2;
      } else if (ch === '[') {
        const parsed = parseCharClass(pattern, i);
        rawTokens.push(parsed.token);
        i = parsed.nextIndex;
      } else if (ch === '.') {
        // Dot matches any character except '\n' (10)
        rawTokens.push({
          type: 'CLASS',
          intervals: [[0, 9], [11, MAX_CHAR_CODE]],
          raw: '.'
        });
        i++;
      } else if (ch === '(') {
        parenDepth++;
        rawTokens.push({ type: 'LPAREN', pos: i });
        i++;
      } else if (ch === ')') {
        if (parenDepth === 0) {
          throw new Error("Unmatched ) at index " + i);
        }
        parenDepth--;
        rawTokens.push({ type: 'RPAREN', pos: i });
        i++;
      } else if (ch === '|') {
        rawTokens.push({ type: 'UNION', pos: i });
        i++;
      } else if (ch === '*' || ch === '+' || ch === '?') {
        const prev = rawTokens.length > 0 ? rawTokens[rawTokens.length - 1] : null;
        if (!prev || prev.type === 'LPAREN' || prev.type === 'UNION') {
          throw new Error("Nothing to repeat before '" + ch + "' at index " + i);
        }
        if (prev.type === 'STAR' || prev.type === 'PLUS' || prev.type === 'QMARK') {
          throw new Error("Unexpected quantifier '" + ch + "' after '" + prev.raw + "' at index " + i);
        }
        const type = ch === '*' ? 'STAR' : ch === '+' ? 'PLUS' : 'QMARK';
        rawTokens.push({ type: type, raw: ch, pos: i });
        i++;
      } else {
        const code = ch.charCodeAt(0);
        rawTokens.push({
          type: 'CLASS',
          intervals: [[code, code]],
          raw: ch
        });
        i++;
      }
    }

    if (parenDepth > 0) {
      throw new Error('Unmatched (');
    }

    // Handle empty groups () and empty alternation branches (|a), (a|), |a, a|
    const normalizedTokens = [];
    for (let j = 0; j < rawTokens.length; j++) {
      const curr = rawTokens[j];
      const prev = normalizedTokens.length > 0 ? normalizedTokens[normalizedTokens.length - 1] : null;

      if (curr.type === 'UNION' && (!prev || prev.type === 'LPAREN' || prev.type === 'UNION')) {
        normalizedTokens.push({ type: 'EPSILON' });
      }
      if ((curr.type === 'RPAREN') && prev && (prev.type === 'LPAREN' || prev.type === 'UNION')) {
        normalizedTokens.push({ type: 'EPSILON' });
      }
      normalizedTokens.push(curr);
    }
    const last = normalizedTokens[normalizedTokens.length - 1];
    if (last && last.type === 'UNION') {
      normalizedTokens.push({ type: 'EPSILON' });
    }

    // Insert explicit CONCAT operators
    const withConcat = [];
    for (let j = 0; j < normalizedTokens.length; j++) {
      const curr = normalizedTokens[j];
      if (j > 0) {
        const prev = normalizedTokens[j - 1];
        const prevEndsExpr =
          prev.type === 'CLASS' ||
          prev.type === 'EPSILON' ||
          prev.type === 'RPAREN' ||
          prev.type === 'STAR' ||
          prev.type === 'PLUS' ||
          prev.type === 'QMARK';
        const currStartsExpr =
          curr.type === 'CLASS' ||
          curr.type === 'EPSILON' ||
          curr.type === 'LPAREN';
        if (prevEndsExpr && currStartsExpr) {
          withConcat.push({ type: 'CONCAT' });
        }
      }
      withConcat.push(curr);
    }

    return withConcat;
  }

  // ---------------------------------------------------------------------------
  // 2. Shunting-Yard Algorithm (Infix -> Postfix)
  // ---------------------------------------------------------------------------

  const PRECEDENCE = {
    UNION: 1,
    CONCAT: 2,
    STAR: 3,
    PLUS: 3,
    QMARK: 3
  };

  function isOperator(type) {
    return (
      type === 'UNION' ||
      type === 'CONCAT' ||
      type === 'STAR' ||
      type === 'PLUS' ||
      type === 'QMARK'
    );
  }

  function toPostfix(tokens) {
    const output = [];
    const opStack = [];

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.type === 'CLASS' || tok.type === 'EPSILON') {
        output.push(tok);
      } else if (tok.type === 'LPAREN') {
        opStack.push(tok);
      } else if (tok.type === 'RPAREN') {
        while (opStack.length > 0 && opStack[opStack.length - 1].type !== 'LPAREN') {
          output.push(opStack.pop());
        }
        if (opStack.length === 0) {
          throw new Error('Unmatched )');
        }
        opStack.pop(); // discard '('
      } else if (isOperator(tok.type)) {
        const prec = PRECEDENCE[tok.type];
        while (
          opStack.length > 0 &&
          opStack[opStack.length - 1].type !== 'LPAREN' &&
          PRECEDENCE[opStack[opStack.length - 1].type] >= prec
        ) {
          output.push(opStack.pop());
        }
        opStack.push(tok);
      } else {
        throw new Error('Unknown token type: ' + tok.type);
      }
    }

    while (opStack.length > 0) {
      const top = opStack.pop();
      if (top.type === 'LPAREN') {
        throw new Error('Unmatched (');
      }
      output.push(top);
    }

    return output;
  }

  // ---------------------------------------------------------------------------
  // Alphabet Partitioning (Minterms) & Lookup
  // ---------------------------------------------------------------------------

  function buildAlphabet(postfixTokens) {
    const boundarySet = new Set([0, MAX_CHAR_CODE + 1]);
    for (let i = 0; i < postfixTokens.length; i++) {
      const tok = postfixTokens[i];
      if (tok.type === 'CLASS') {
        for (let k = 0; k < tok.intervals.length; k++) {
          boundarySet.add(tok.intervals[k][0]);
          boundarySet.add(tok.intervals[k][1] + 1);
        }
      }
    }

    const boundaries = Array.from(boundarySet).sort(function (a, b) { return a - b; });
    const elementary = [];
    for (let i = 0; i < boundaries.length - 1; i++) {
      const lo = boundaries[i];
      const hi = boundaries[i + 1] - 1;
      if (lo <= hi) {
        elementary.push([lo, hi]);
      }
    }

    // Keep only elementary intervals actually referenced by at least one CLASS token
    const usedIds = new Map();
    const alphabet = [];

    for (let i = 0; i < postfixTokens.length; i++) {
      const tok = postfixTokens[i];
      if (tok.type !== 'CLASS') continue;
      const symIds = [];
      for (let eIdx = 0; eIdx < elementary.length; eIdx++) {
        const iv = elementary[eIdx];
        if (intervalsContain(tok.intervals, iv[0])) {
          let symId = usedIds.get(eIdx);
          if (symId === undefined) {
            symId = alphabet.length;
            usedIds.set(eIdx, symId);
            alphabet.push({
              id: symId,
              intervals: [iv],
              label: formatIntervalsLabel([iv])
            });
          }
          symIds.push(symId);
        }
      }
      tok.symbolIds = symIds;
    }

    return alphabet;
  }

  function intervalsContain(intervals, code) {
    let lo = 0;
    let hi = intervals.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const iv = intervals[mid];
      if (code < iv[0]) hi = mid - 1;
      else if (code > iv[1]) lo = mid + 1;
      else return true;
    }
    return false;
  }

  function findSymbolId(alphabet, code) {
    for (let i = 0; i < alphabet.length; i++) {
      const iv = alphabet[i].intervals[0];
      if (code >= iv[0] && code <= iv[1]) {
        return alphabet[i].id;
      }
    }
    return -1;
  }

  // ---------------------------------------------------------------------------
  // 3. Thompson's Construction (Postfix -> NFA with ε-moves)
  // ---------------------------------------------------------------------------

  function buildNFA(postfixTokens, alphabet) {
    const transitions = [];
    let stateCount = 0;

    function newState() {
      const id = stateCount++;
      transitions.push([]);
      return id;
    }

    function addEdge(from, symbolId, to) {
      transitions[from].push({ symbolId: symbolId, to: to });
    }

    const stack = [];

    for (let i = 0; i < postfixTokens.length; i++) {
      const tok = postfixTokens[i];

      if (tok.type === 'EPSILON') {
        const s = newState();
        const e = newState();
        addEdge(s, null, e);
        stack.push({ start: s, end: e });
      } else if (tok.type === 'CLASS') {
        const s = newState();
        const e = newState();
        const symIds = tok.symbolIds || [];
        for (let k = 0; k < symIds.length; k++) {
          addEdge(s, symIds[k], e);
        }
        stack.push({ start: s, end: e });
      } else if (tok.type === 'CONCAT') {
        if (stack.length < 2) throw new Error('Invalid regex: missing operand for concatenation');
        const b = stack.pop();
        const a = stack.pop();
        addEdge(a.end, null, b.start);
        stack.push({ start: a.start, end: b.end });
      } else if (tok.type === 'UNION') {
        if (stack.length < 2) throw new Error("Invalid regex: missing operand for '|'");
        const b = stack.pop();
        const a = stack.pop();
        const s = newState();
        const e = newState();
        addEdge(s, null, a.start);
        addEdge(s, null, b.start);
        addEdge(a.end, null, e);
        addEdge(b.end, null, e);
        stack.push({ start: s, end: e });
      } else if (tok.type === 'STAR') {
        if (stack.length < 1) throw new Error("Nothing to repeat before '*'");
        const a = stack.pop();
        const s = newState();
        const e = newState();
        addEdge(s, null, a.start);
        addEdge(s, null, e);
        addEdge(a.end, null, a.start);
        addEdge(a.end, null, e);
        stack.push({ start: s, end: e });
      } else if (tok.type === 'PLUS') {
        if (stack.length < 1) throw new Error("Nothing to repeat before '+'");
        const a = stack.pop();
        const s = newState();
        const e = newState();
        addEdge(s, null, a.start);
        addEdge(a.end, null, a.start);
        addEdge(a.end, null, e);
        stack.push({ start: s, end: e });
      } else if (tok.type === 'QMARK') {
        if (stack.length < 1) throw new Error("Nothing to repeat before '?'");
        const a = stack.pop();
        const s = newState();
        const e = newState();
        addEdge(s, null, a.start);
        addEdge(s, null, e);
        addEdge(a.end, null, e);
        stack.push({ start: s, end: e });
      }
    }

    if (stack.length !== 1) {
      throw new Error('Invalid regex syntax');
    }

    const frag = stack[0];
    const states = [];
    for (let i = 0; i < stateCount; i++) states.push(i);

    return {
      states: states,
      startState: frag.start,
      acceptState: frag.end,
      acceptStates: new Set([frag.end]),
      alphabet: alphabet,
      transitions: transitions
    };
  }

  // ---------------------------------------------------------------------------
  // 4. Subset Construction (NFA -> DFA)
  // ---------------------------------------------------------------------------

  function epsilonClosure(nfa, stateSet) {
    const closure = new Set(stateSet);
    const worklist = Array.from(stateSet);
    while (worklist.length > 0) {
      const s = worklist.pop();
      const edges = nfa.transitions[s];
      for (let i = 0; i < edges.length; i++) {
        if (edges[i].symbolId === null && !closure.has(edges[i].to)) {
          closure.add(edges[i].to);
          worklist.push(edges[i].to);
        }
      }
    }
    return closure;
  }

  function moveSet(nfa, stateSet, symbolId) {
    const next = new Set();
    stateSet.forEach(function (s) {
      const edges = nfa.transitions[s];
      for (let i = 0; i < edges.length; i++) {
        if (edges[i].symbolId === symbolId) {
          next.add(edges[i].to);
        }
      }
    });
    return next;
  }

  function subsetKey(stateSet) {
    return Array.from(stateSet).sort(function (a, b) { return a - b; }).join(',');
  }

  function nfaToDFA(nfa) {
    const startClosure = epsilonClosure(nfa, new Set([nfa.startState]));
    const subsetToId = new Map();
    const subsets = [];
    const transitions = [];
    const acceptStates = new Set();

    function getOrCreateState(closure) {
      const key = subsetKey(closure);
      let id = subsetToId.get(key);
      if (id === undefined) {
        id = subsets.length;
        subsetToId.set(key, id);
        subsets.push(closure);
        transitions.push({});
        if (closure.has(nfa.acceptState)) {
          acceptStates.add(id);
        }
      }
      return id;
    }

    const startId = getOrCreateState(startClosure);
    let cursor = 0;

    while (cursor < subsets.length) {
      const currentSet = subsets[cursor];
      const fromId = cursor;
      cursor++;

      for (let s = 0; s < nfa.alphabet.length; s++) {
        const symId = nfa.alphabet[s].id;
        const moved = moveSet(nfa, currentSet, symId);
        if (moved.size === 0) continue;
        const nextClosure = epsilonClosure(nfa, moved);
        const toId = getOrCreateState(nextClosure);
        transitions[fromId][symId] = toId;
      }
    }

    const states = [];
    for (let i = 0; i < subsets.length; i++) states.push(i);

    return {
      states: states,
      startState: startId,
      acceptStates: acceptStates,
      alphabet: nfa.alphabet,
      transitions: transitions
    };
  }

  // ---------------------------------------------------------------------------
  // 5. DFA Minimization (Moore's Partition Refinement)
  // ---------------------------------------------------------------------------

  function minimizeDFA(dfa) {
    const DEAD = -1;
    const accepting = [];
    const nonAccepting = [DEAD];

    for (let i = 0; i < dfa.states.length; i++) {
      const s = dfa.states[i];
      if (dfa.acceptStates.has(s)) accepting.push(s);
      else nonAccepting.push(s);
    }

    let partition = [];
    if (accepting.length > 0) partition.push(accepting);
    if (nonAccepting.length > 0) partition.push(nonAccepting);

    const numSyms = dfa.alphabet.length;
    let changed = true;

    while (changed) {
      changed = false;
      const groupOf = new Map();
      for (let g = 0; g < partition.length; g++) {
        const grp = partition[g];
        for (let k = 0; k < grp.length; k++) {
          groupOf.set(grp[k], g);
        }
      }

      const nextPartition = [];
      for (let g = 0; g < partition.length; g++) {
        const grp = partition[g];
        if (grp.length <= 1) {
          nextPartition.push(grp);
          continue;
        }

        const buckets = new Map();
        for (let k = 0; k < grp.length; k++) {
          const state = grp[k];
          const sigParts = new Array(numSyms);
          for (let sym = 0; sym < numSyms; sym++) {
            const target =
              state === DEAD
                ? DEAD
                : (dfa.transitions[state][sym] !== undefined ? dfa.transitions[state][sym] : DEAD);
            sigParts[sym] = groupOf.get(target);
          }
          const sig = sigParts.join(',');
          let bucket = buckets.get(sig);
          if (!bucket) {
            bucket = [];
            buckets.set(sig, bucket);
          }
          bucket.push(state);
        }

        if (buckets.size > 1) {
          changed = true;
        }
        buckets.forEach(function (bucket) {
          nextPartition.push(bucket);
        });
      }

      partition = nextPartition;
    }

    // Identify the DEAD group and exclude it
    let deadGroupIdx = -1;
    let startGroupIdx = -1;
    for (let g = 0; g < partition.length; g++) {
      for (let k = 0; k < partition[g].length; k++) {
        if (partition[g][k] === DEAD) deadGroupIdx = g;
        if (partition[g][k] === dfa.startState) startGroupIdx = g;
      }
    }

    // If start state was equivalent to DEAD (empty language), keep 1 non-accepting state
    if (startGroupIdx === deadGroupIdx) {
      return {
        states: [0],
        startState: 0,
        acceptStates: new Set(),
        alphabet: dfa.alphabet,
        transitions: [{}]
      };
    }

    // Reindex remaining groups so startState is always 0
    const oldGroupToNewId = new Map();
    const orderedGroups = [];
    oldGroupToNewId.set(startGroupIdx, 0);
    orderedGroups.push(partition[startGroupIdx]);

    for (let g = 0; g < partition.length; g++) {
      if (g === deadGroupIdx || g === startGroupIdx) continue;
      oldGroupToNewId.set(g, orderedGroups.length);
      orderedGroups.push(partition[g]);
    }

    const oldStateToNewId = new Map();
    for (let g = 0; g < orderedGroups.length; g++) {
      const grp = orderedGroups[g];
      for (let k = 0; k < grp.length; k++) {
        oldStateToNewId.set(grp[k], g);
      }
    }

    const minStates = [];
    const minAcceptStates = new Set();
    const minTransitions = [];

    for (let newId = 0; newId < orderedGroups.length; newId++) {
      minStates.push(newId);
      const rep = orderedGroups[newId][0];
      if (dfa.acceptStates.has(rep)) {
        minAcceptStates.add(newId);
      }
      const trans = {};
      for (let sym = 0; sym < numSyms; sym++) {
        const target = dfa.transitions[rep][sym];
        if (target !== undefined) {
          const newTarget = oldStateToNewId.get(target);
          if (newTarget !== undefined) {
            trans[sym] = newTarget;
          }
        }
      }
      minTransitions.push(trans);
    }

    return {
      states: minStates,
      startState: 0,
      acceptStates: minAcceptStates,
      alphabet: dfa.alphabet,
      transitions: minTransitions
    };
  }

  // ---------------------------------------------------------------------------
  // Compile Convenience Pipeline
  // ---------------------------------------------------------------------------

  function compileRegex(pattern) {
    const tokens = tokenize(pattern);
    const postfix = toPostfix(tokens);
    const alphabet = buildAlphabet(postfix);
    const nfa = buildNFA(postfix, alphabet);
    const dfa = nfaToDFA(nfa);
    const minDfa = minimizeDFA(dfa);
    return {
      pattern: pattern,
      tokens: tokens,
      postfix: postfix,
      nfa: nfa,
      dfa: dfa,
      minDfa: minDfa
    };
  }

  // ---------------------------------------------------------------------------
  // 6. fullMatch(dfa, str)
  // ---------------------------------------------------------------------------

  function fullMatch(dfa, str) {
    if (!dfa || !dfa.transitions) {
      throw new TypeError('Invalid DFA');
    }
    if (typeof str !== 'string') {
      throw new TypeError('Input must be a string');
    }

    let state = dfa.startState;
    for (let i = 0; i < str.length; i++) {
      const symId = findSymbolId(dfa.alphabet, str.charCodeAt(i));
      if (symId === -1) return false;
      const next = dfa.transitions[state][symId];
      if (next === undefined) return false;
      state = next;
    }
    return dfa.acceptStates.has(state);
  }

  // ---------------------------------------------------------------------------
  // 7. trace(dfa, str)
  // ---------------------------------------------------------------------------

  function trace(dfa, str) {
    if (!dfa || !dfa.transitions) {
      throw new TypeError('Invalid DFA');
    }
    if (typeof str !== 'string') {
      throw new TypeError('Input must be a string');
    }

    const steps = [];
    let state = dfa.startState;

    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      const symId = findSymbolId(dfa.alphabet, ch.charCodeAt(0));
      const next = symId !== -1 ? dfa.transitions[state][symId] : undefined;
      const toState = next !== undefined ? next : null;
      const accepted = toState !== null && dfa.acceptStates.has(toState);

      steps.push({
        index: i,
        from: state,
        char: ch,
        to: toState,
        symbolLabel: symId !== -1 ? dfa.alphabet[symId].label : null,
        accepted: accepted,
        dead: toState === null
      });

      if (toState === null) {
        break;
      }
      state = toState;
    }

    return steps;
  }

  // ---------------------------------------------------------------------------
  // 8. scan(dfa, text) — Maximal Munch (Longest Match) in One Pass
  // ---------------------------------------------------------------------------

  function scan(dfa, text) {
    if (!dfa || !dfa.transitions) {
      throw new TypeError('Invalid DFA');
    }
    if (typeof text !== 'string') {
      throw new TypeError('Text must be a string');
    }
    if (text.length === 0) {
      return [];
    }

    const matches = [];
    let pos = 0;

    while (pos < text.length) {
      let state = dfa.startState;
      let lastAcceptEnd = dfa.acceptStates.has(state) ? pos : -1;
      let i = pos;

      while (i < text.length) {
        const symId = findSymbolId(dfa.alphabet, text.charCodeAt(i));
        if (symId === -1) break;
        const next = dfa.transitions[state][symId];
        if (next === undefined) break;
        state = next;
        i++;
        if (dfa.acceptStates.has(state)) {
          lastAcceptEnd = i;
        }
      }

      if (lastAcceptEnd > pos) {
        matches.push({
          match: text.slice(pos, lastAcceptEnd),
          start: pos,
          end: lastAcceptEnd
        });
        pos = lastAcceptEnd;
      } else {
        pos++;
      }
    }

    return matches;
  }

  // ---------------------------------------------------------------------------
  // 9. Graph Conversion Helpers (for Visualization)
  // ---------------------------------------------------------------------------

  function nfaToGraph(nfa) {
    if (!nfa || !nfa.states) {
      throw new TypeError('Invalid NFA');
    }

    const nodes = nfa.states.map(function (id) {
      return {
        id: id,
        label: 'q' + id,
        isStart: id === nfa.startState,
        isAccept: nfa.acceptStates.has(id)
      };
    });

    // Group parallel edges between same (from, to)
    const edgeMap = new Map();
    for (let from = 0; from < nfa.transitions.length; from++) {
      const list = nfa.transitions[from];
      for (let i = 0; i < list.length; i++) {
        const edge = list[i];
        const isEps = edge.symbolId === null;
        const key = from + '->' + edge.to + ':' + (isEps ? 'eps' : 'sym');
        let entry = edgeMap.get(key);
        if (!entry) {
          entry = {
            from: from,
            to: edge.to,
            isEpsilon: isEps,
            intervals: []
          };
          edgeMap.set(key, entry);
        }
        if (!isEps) {
          const ivs = nfa.alphabet[edge.symbolId].intervals;
          for (let k = 0; k < ivs.length; k++) {
            entry.intervals.push(ivs[k]);
          }
        }
      }
    }

    const edges = [];
    edgeMap.forEach(function (entry) {
      edges.push({
        from: entry.from,
        to: entry.to,
        label: entry.isEpsilon ? 'ε' : formatIntervalsLabel(entry.intervals),
        isEpsilon: entry.isEpsilon
      });
    });

    return { nodes: nodes, edges: edges };
  }

  function dfaToGraph(dfa) {
    if (!dfa || !dfa.states) {
      throw new TypeError('Invalid DFA');
    }

    const nodes = dfa.states.map(function (id) {
      return {
        id: id,
        label: 'q' + id,
        isStart: id === dfa.startState,
        isAccept: dfa.acceptStates.has(id)
      };
    });

    const edgeMap = new Map();
    for (let from = 0; from < dfa.states.length; from++) {
      const trans = dfa.transitions[from];
      const symKeys = Object.keys(trans);
      for (let i = 0; i < symKeys.length; i++) {
        const symId = Number(symKeys[i]);
        const to = trans[symId];
        const key = from + '->' + to;
        let entry = edgeMap.get(key);
        if (!entry) {
          entry = { from: from, to: to, intervals: [] };
          edgeMap.set(key, entry);
        }
        const ivs = dfa.alphabet[symId].intervals;
        for (let k = 0; k < ivs.length; k++) {
          entry.intervals.push(ivs[k]);
        }
      }
    }

    const edges = [];
    edgeMap.forEach(function (entry) {
      edges.push({
        from: entry.from,
        to: entry.to,
        label: formatIntervalsLabel(entry.intervals),
        isEpsilon: false
      });
    });

    return { nodes: nodes, edges: edges };
  }

  // ---------------------------------------------------------------------------
  // Export for Browser (globalThis) and Node.js (CommonJS)
  // ---------------------------------------------------------------------------

  const AutomataEngine = {
    tokenize: tokenize,
    toPostfix: toPostfix,
    buildAlphabet: buildAlphabet,
    buildNFA: buildNFA,
    nfaToDFA: nfaToDFA,
    minimizeDFA: minimizeDFA,
    compileRegex: compileRegex,
    fullMatch: fullMatch,
    trace: trace,
    scan: scan,
    nfaToGraph: nfaToGraph,
    dfaToGraph: dfaToGraph
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AutomataEngine;
  }
  if (typeof globalScope !== 'undefined') {
    globalScope.AutomataEngine = AutomataEngine;
    globalScope.fullMatch = fullMatch;
    globalScope.trace = trace;
    globalScope.scan = scan;
    globalScope.nfaToGraph = nfaToGraph;
    globalScope.dfaToGraph = dfaToGraph;
  }
})(typeof window !== 'undefined' ? window : globalThis);
