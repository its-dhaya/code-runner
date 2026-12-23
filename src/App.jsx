import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker.js?worker";
import Editor, { loader } from "@monaco-editor/react";
import { initVimMode } from "monaco-vim";
import { judge } from "./judge";
import "./App.css";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco }); // bundle Monaco so it works offline

// [app, panel, header, field, text, accent, keyword, string, number, comment, monaco base]
const THEMES = {
  Midnight: [
    "#0b0e14",
    "#11151f",
    "#171c28",
    "#1e2433",
    "#d7dce8",
    "#7c8cff",
    "c792ea",
    "c3e88d",
    "f78c6c",
    "5c6773",
    "vs-dark",
  ],
  LeetCode: [
    "#1a1a1a",
    "#262626",
    "#333333",
    "#3a3a3a",
    "#eff1f6",
    "#ffa116",
    "569cd6",
    "ce9178",
    "b5cea8",
    "6a9955",
    "vs-dark",
  ],
  Dracula: [
    "#191a21",
    "#282a36",
    "#21222c",
    "#343746",
    "#f8f8f2",
    "#bd93f9",
    "ff79c6",
    "f1fa8c",
    "bd93f9",
    "6272a4",
    "vs-dark",
  ],
  Light: [
    "#eef0f4",
    "#ffffff",
    "#f7f8fa",
    "#eef0f3",
    "#1f2328",
    "#4f5bd5",
    "8250df",
    "0a7d33",
    "b35900",
    "8c959f",
    "vs",
  ],
};
Object.entries(THEMES).forEach(([name, t]) =>
  monaco.editor.defineTheme(name, {
    base: t[10],
    inherit: true,
    rules: ["keyword", "string", "number", "comment"].map((token, i) => ({
      token,
      foreground: t[6 + i],
    })),
    colors: { "editor.background": t[1] },
  })
);

const LANGS = {
  python: {
    name: "Python3",
    file: "solution.py",
    ext: "py",
    starter: 'print("Hello", input())',
  },
  java: {
    name: "Java",
    file: "Main.java",
    ext: "java",
    starter: `import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        System.out.println("Hello " + sc.nextLine());
    }
}`,
  },
  cpp: {
    name: "C++",
    file: "main.cpp",
    ext: "cpp",
    starter: `#include <iostream>
#include <string>
using namespace std;

int main() {
    string name;
    getline(cin, name);
    cout << "Hello " << name << endl;
}`,
  },
};

const draft = (() => {
  try {
    return JSON.parse(localStorage.getItem("draft")) ?? {};
  } catch {
    return {};
  }
})();

export default function App() {
  const [language, setLanguage] = useState(draft.language ?? "python");
  const [codes, setCodes] = useState(() => ({
    ...Object.fromEntries(
      Object.entries(LANGS).map(([k, l]) => [k, l.starter])
    ),
    ...draft.codes,
  }));
  const [paths, setPaths] = useState(draft.paths ?? {});
  const [input, setInput] = useState(draft.input ?? "Dhaya");
  const [result, setResult] = useState({ status: "", output: "", ms: null });
  const [running, setRunning] = useState(false);
  const [editor, setEditor] = useState(null);
  const [vim, setVim] = useState(false);
  const [theme, setTheme] = useState(
    THEMES[localStorage.getItem("theme")]
      ? localStorage.getItem("theme")
      : "Midnight"
  );
  const statusRef = useRef(null);
  const [installed, setInstalled] = useState({});
  const [installing, setInstalling] = useState("");
  const [note, setNote] = useState("");
  const [tab, setTab] = useState("test");
  const [active, setActive] = useState(0);
  const [split, setSplit] = useState(60);

  const lang = LANGS[language];
  const code = codes[language];
  const path = paths[language];
  const setCode = (v) => setCodes((c) => ({ ...c, [language]: v }));
  const show = (status, output = "", ms = null) =>
    setResult({ status, output, ms });

  const run = async () => {
    if (running) return;
    setRunning(true);
    setTab("result");
    setActive(0);
    show("");
    try {
      setResult(await judge(invoke, language, code, input));
    } catch (e) {
      const [status, ...rest] = String(e).split("\n");
      show(status, rest.join("\n"));
    }
    setRunning(false);
  };

  const keepDraft = () =>
    localStorage.setItem(
      "draft",
      JSON.stringify({ language, codes, paths, input })
    );

  useEffect(() => {
    const timer = setTimeout(keepDraft, 500); // autosave
    return () => clearTimeout(timer);
  }, [language, codes, paths, input]);

  const quickSave = async () => {
    keepDraft();
    setNote("✓ Saved");
    setTimeout(() => setNote(""), 1500);
  };

  const check = (key) =>
    invoke("check_lang", { language: key }).then((ok) =>
      setInstalled((s) => ({ ...s, [key]: ok }))
    );
  useEffect(() => {
    Object.keys(LANGS).forEach(check);
  }, []);

  const install = async (key) => {
    setInstalling(key);
    try {
      await invoke("install_lang", { language: key });
      setNote(`✓ ${LANGS[key].name} installed`);
    } catch (e) {
      setNote(String(e));
    }
    await check(key);
    setInstalling("");
  };

  const openFile = async () => {
    const file = await open({
      filters: [{ name: "Code", extensions: ["py", "java", "cpp"] }],
    });
    if (!file) return;
    const ext = file.split(".").pop().toLowerCase();
    const key = Object.keys(LANGS).find((k) => LANGS[k].ext === ext);
    if (!key) return show("Error", "Unsupported file type");
    const text = await invoke("read_file", { path: file });
    setCodes((c) => ({ ...c, [key]: text }));
    setPaths((p) => ({ ...p, [key]: file }));
    setLanguage(key);
  };

  const saveFile = async () => {
    const file =
      path ??
      (await save({
        filters: [{ name: lang.name, extensions: [lang.ext] }],
        defaultPath: lang.file,
      }));
    if (!file) return;
    await invoke("save_file", { path: file, code });
    setPaths((p) => ({ ...p, [language]: file }));
    show("Saved", file);
    setTab("result");
  };

  useEffect(() => {
    const onKey = (e) => {
      if (!e.ctrlKey) return;
      const key = e.key.toLowerCase();
      const action = {
        o: openFile,
        s: e.shiftKey ? saveFile : quickSave,
        enter: run,
      }[key];
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();
      action().catch((err) => show("Error", String(err)));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  useEffect(() => {
    if (!editor || !vim) return;
    const mode = initVimMode(editor, statusRef.current);
    return () => mode.dispose();
  }, [editor, vim]);

  useEffect(() => {
    ["app", "panel", "head", "field", "text", "accent"].forEach((key, i) =>
      document.documentElement.style.setProperty(`--${key}`, THEMES[theme][i])
    );
    document.documentElement.style.colorScheme =
      theme === "Light" ? "light" : "dark";
    localStorage.setItem("theme", theme);
  }, [theme]);

  const tone = ["Accepted", "Finished", "Saved"].includes(result.status)
    ? "good"
    : "bad";
  const current = result.cases?.[active];
  const drag = (e) => {
    if (e.buttons === 1)
      setSplit(
        Math.min(75, Math.max(35, (e.clientX / window.innerWidth) * 100))
      );
  };
  const block = (label, value) =>
    value && (
      <>
        <label>{label}</label>
        <pre>{value}</pre>
      </>
    );

  return (
    <div className="app">
      <header>
        <div className="brand">
          <span className="logo">{"</>"}</span> Code Runner
        </div>
        {running ? (
          <button className="run stop" onClick={() => invoke("stop_run")}>
            <span className="spin" /> Stop
          </button>
        ) : (
          <button className="run" onClick={run}>
            ▶ Run<kbd>Ctrl ↵</kbd>
          </button>
        )}
        <div className="tools">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
          >
            {Object.entries(LANGS).map(([k, l]) => (
              <option key={k} value={k}>
                {l.name}
              </option>
            ))}
          </select>
          <select value={theme} onChange={(e) => setTheme(e.target.value)}>
            {Object.keys(THEMES).map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <button className={vim ? "on" : ""} onClick={() => setVim(!vim)}>
            Vim
          </button>
        </div>
      </header>

      <main>
        <section className="card" style={{ width: `${split}%` }}>
          <div className="title">
            <span className="file">{path?.split("\\").pop() ?? lang.file}</span>
          </div>
          <div className="editor">
            <Editor
              theme={theme}
              path={lang.file}
              language={language}
              value={code}
              onChange={(v) => setCode(v ?? "")}
              onMount={setEditor}
              options={{
                fontSize: 15,
                fontFamily: "'Cascadia Code', Consolas, monospace",
                fontLigatures: true,
                minimap: { enabled: false },
                automaticLayout: true,
                padding: { top: 12 },
                scrollBeyondLastLine: false,
              }}
            />
          </div>
        </section>

        <div
          className="split"
          onPointerMove={drag}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        />

        <section className="card side">
          <div className="title">
            {[
              ["test", "Testcase"],
              ["result", "Result"],
            ].map(([k, name]) => (
              <button
                key={k}
                className={tab === k ? "tab on" : "tab"}
                onClick={() => setTab(k)}
              >
                {name}
              </button>
            ))}
          </div>
          {tab === "test" ? (
            <div className="body">
              <label>Paste examples, or plain input</label>
              <textarea
                className="grow"
                spellCheck={false}
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
            </div>
          ) : (
            <div className="body">
              {!result.status && (
                <p className="empty">
                  {running
                    ? "Running your code…"
                    : "Run your code to see results here."}
                </p>
              )}
              <h2 className={tone}>
                {result.status}{" "}
                {result.ms != null && <small>{result.ms} ms</small>}
              </h2>
              {result.cases ? (
                <>
                  <p>{result.output}</p>
                  <div className="cases">
                    {result.cases.map((c, i) => (
                      <button
                        key={i}
                        className={i === active ? "on" : ""}
                        onClick={() => setActive(i)}
                      >
                        <i className={c.ok ? "good" : "bad"}>●</i> Case {i + 1}
                      </button>
                    ))}
                  </div>
                  {block("Input", current?.input)}
                  {block("Your output", current?.got)}
                  {block("Expected", current?.expected)}
                  {block("Stdout", current?.logs)}
                </>
              ) : (
                result.output && <pre>{result.output}</pre>
              )}
            </div>
          )}
        </section>
      </main>

      <footer>
        <div ref={statusRef} />
        <span className="note">{note}</span>
        <div className="langs">
          {Object.entries(LANGS).map(([k, l]) =>
            installed[k] === false ? (
              <button
                key={k}
                disabled={!!installing}
                onClick={() => install(k)}
              >
                {installing === k
                  ? `Installing ${l.name}…`
                  : `⬇ Install ${l.name}`}
              </button>
            ) : (
              <span key={k}>
                {installed[k] ? "●" : "○"} {l.name}
              </span>
            )
          )}
        </div>
      </footer>
    </div>
  );
}
