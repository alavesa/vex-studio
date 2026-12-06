// Evaluated once per script context, before any project script. Returns the internal helper object.
// Host functions bound by the loader: __vexError(text), __vexWait(ticks, resolve).
(function () {
  "use strict";
  const fmt = (e) => String(e && e.stack ? e.stack : e);

  const run = (handler, event) => {
    try {
      const r = handler(event);
      if (r && typeof r.then === "function") r.then(undefined, (e) => __vexError(fmt(e)));
    } catch (e) {
      __vexError(fmt(e));
    }
  };

  const makeWait = (ticks) => new Promise((resolve) => __vexWait(ticks, resolve));

  const attempt = (body, onError) =>
    Promise.resolve()
      .then(() => body())
      .catch((e) => onError(fmt(e)));

  // Indirect eval runs in the global scope, which includes top-level let/const of project scripts.
  const getVar = (name) => {
    if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) return undefined;
    try {
      return (0, eval)(name);
    } catch (e) {
      return undefined;
    }
  };

  const toNumber = (x) => {
    const n = typeof x === "number" ? x : Number(String(x).trim());
    return Number.isFinite(n) ? n : 0;
  };

  const resolveIndex = (list, where, at) => {
    const n = list.length;
    switch (where) {
      case "FIRST": return 0;
      case "LAST": return n - 1;
      case "RANDOM": return Math.floor(Math.random() * n);
      case "FROM_END": return n - toNumber(at);
      default: return toNumber(at) - 1;
    }
  };

  const lists = {
    repeat: (item, n) => { const out = []; for (let i = 0; i < toNumber(n); i++) out.push(item); return out; },
    random: (list) => list[Math.floor(Math.random() * list.length)],
    removeValue: (list, value) => { for (let i = list.length - 1; i >= 0; i--) if (list[i] == value) list.splice(i, 1); },
    getIndex: (list, mode, where, at) => {
      const i = resolveIndex(list, where, at);
      if (i < 0 || i >= list.length) return undefined;
      if (mode === "GET") return list[i];
      const v = list[i];
      list.splice(i, 1);
      return mode === "GET_REMOVE" ? v : undefined;
    },
    setIndex: (list, mode, where, at, value) => {
      let i = resolveIndex(list, where, at);
      if (mode === "INSERT") {
        if (where === "LAST") i = list.length;
        if (i < 0) i = 0;
        if (i > list.length) i = list.length;
        list.splice(i, 0, value);
      } else if (i >= 0 && i < list.length) {
        list[i] = value;
      }
    },
    sort: (list, type, direction) => {
      const dir = toNumber(direction) < 0 ? -1 : 1;
      const copy = list.slice();
      const cmp = type === "NUMERIC"
        ? (a, b) => toNumber(a) - toNumber(b)
        : type === "IGNORE_CASE"
          ? (a, b) => String(a).toLowerCase().localeCompare(String(b).toLowerCase())
          : (a, b) => String(a).localeCompare(String(b));
      copy.sort((a, b) => dir * cmp(a, b));
      return copy;
    },
  };

  const pure = {
    randomInt: (from, to) => {
      let a = Math.floor(toNumber(from)), b = Math.floor(toNumber(to));
      if (a > b) [a, b] = [b, a];
      return a + Math.floor(Math.random() * (b - a + 1));
    },
    toNumber,
    pick: (cond, a, b) => (cond ? a : b),
    trig: (op, degrees) => {
      const d = toNumber(degrees);
      switch (op) {
        case "SIN": return Math.sin(d / 180 * Math.PI);
        case "COS": return Math.cos(d / 180 * Math.PI);
        case "TAN": return Math.tan(d / 180 * Math.PI);
        case "ASIN": return Math.asin(d) / Math.PI * 180;
        case "ACOS": return Math.acos(d) / Math.PI * 180;
        case "ATAN": return Math.atan(d) / Math.PI * 180;
        default: return 0;
      }
    },
    numberIs: (prop, n, divisor) => {
      const x = toNumber(n);
      switch (prop) {
        case "EVEN": return x % 2 === 0;
        case "ODD": return x % 2 === 1;
        case "PRIME": {
          if (x < 2 || x !== Math.floor(x)) return false;
          for (let i = 2; i * i <= x; i++) if (x % i === 0) return false;
          return true;
        }
        case "WHOLE": return x === Math.floor(x);
        case "POSITIVE": return x > 0;
        case "NEGATIVE": return x < 0;
        case "DIVISIBLE_BY": return toNumber(divisor) !== 0 && x % toNumber(divisor) === 0;
        default: return false;
      }
    },
    titleCase: (s) => String(s).toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()),
    substring: (s, from, to) => {
      const str = String(s);
      const a = Math.max(0, toNumber(from) - 1);
      const b = Math.min(str.length, toNumber(to));
      return a >= b ? "" : str.slice(a, b);
    },
    lists,
  };

  return { run, makeWait, attempt, getVar, pure };
})();
