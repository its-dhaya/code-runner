const PRELUDE =
  "from typing import *; from collections import *; from heapq import *; from bisect import *; from functools import *; from itertools import *; import math\n";

const DRIVER = String.raw`

import inspect as _i, json as _j, sys as _s
_args = eval("dict(" + _s.stdin.read() + ")", {"null": None, "true": True, "false": False})
_fn = next(getattr(Solution(), n) for n, v in vars(Solution).items() if callable(v) and not n.startswith("_"))
_p = list(_i.signature(_fn).parameters)
_vals = [_args[p] for p in _p] if all(p in _args for p in _p) else list(_args.values())
_out = _fn(*_vals)
print("\n__RESULT__" + _j.dumps(_vals[0] if _out is None else _out, separators=(",", ":")))
`;

function parseCases(text) {
  const cases = [];
  let cur = null;
  let key = null;
  for (const line of text.replace(/\r/g, "").split("\n")) {
    if (line.trim().startsWith("```")) continue;
    const m = line.match(
      /^\s*(?:sample\s+)?(input|output)(?:\s*#?\d+)?\s*(?::\s*(.*))?$/i
    );
    if (m) {
      key = m[1].toLowerCase();
      if (key === "input") cases.push((cur = { input: [], output: [] }));
      if (cur && m[2]) cur[key].push(m[2]);
    } else if (
      /^\s*(explanation|example\s*\d*|constraints|note)\b/i.test(line)
    ) {
      key = null;
    } else if (cur && key) {
      cur[key].push(line);
    }
  }
  return cases.map((c) => ({
    input: c.input.join("\n").trim(),
    expected: c.output.join("\n").trim(),
  }));
}

const norm = (s) => {
  try {
    return JSON.stringify(JSON.parse(s));
  } catch {
    return s
      .split("\n")
      .map((l) => l.trimEnd())
      .join("\n")
      .trim();
  }
};

export async function judge(invoke, language, code, text) {
  let ms = null;
  const exec = async (source, input) => {
    const res = await invoke("run_code", { language, code: source, input });
    if (!Array.isArray(res)) return res;
    ms = (ms ?? 0) + res[1];
    return res[0];
  };

  const cases = parseCases(text);
  if (!cases.length) {
    const output = await exec(code, text);
    return { status: "Finished", output, ms };
  }

  const isClass = /class\s+Solution\b/.test(code);
  let passed = 0;
  const report = [];

  for (const [i, c] of cases.entries()) {
    let source = code;
    let input = c.input;
    if (isClass && /^\s*\w+(\[\])?\s*=/.test(input)) {
      if (language !== "python")
        return {
          status: "Error",
          output: "class Solution examples work only in Python for now.",
          ms,
        };
      source = PRELUDE + code + DRIVER;
      input = input
        .replace(/(\w+)\[\]\s*=/g, "$1 =")
        .replace(/,?\s*\n(?=\s*\w+\s*=)/g, ", ");
    }

    const out = (await exec(source, input)).replace(/\r/g, "");
    const [logs, result] = out.includes("__RESULT__")
      ? out.split("__RESULT__")
      : ["", out];
    const got = result.trim();
    const ok = norm(got) === norm(c.expected);
    if (ok) passed++;

    report.push({
      ok,
      input: c.input,
      expected: c.expected,
      got,
      logs: logs.trim(),
    });
  }

  return {
    status: passed === cases.length ? "Accepted" : "Wrong Answer",
    output: `${passed}/${cases.length} sample cases passed`,
    cases: report,
    ms,
  };
}
