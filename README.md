# Code Runner

A lightweight offline code runner for Windows. Practise coding problems and check the sample cases before you submit.

## Install

Run this in PowerShell:

```powershell
irm https://raw.githubusercontent.com/its-dhaya/code-runner/main/install.ps1 | iex
```

The script asks which languages you want, installs any that are missing with `winget`, then installs the app. Internet is needed only for installation.

## Features

- Python, Java and C++
- Paste sample cases and see which pass or fail
- Vim keybindings
- Midnight, LeetCode, Dracula and Light themes
- Open and save files
- Resizable panels
- 5 second time limit

## Usage

Paste examples into the **Testcase** tab and press **Run**:

```
Input: nums = [0,1,0,3,12]
Output: [1,3,12,0,0]
```

| Style                                      | Languages         |
| ------------------------------------------ | ----------------- |
| `class Solution` with `name = value` input | Python            |
| Full program reading standard input        | Python, Java, C++ |

For Java, name the main class `Main`.

## Shortcuts

| Keys           | Action |
| -------------- | ------ |
| `Ctrl+Enter`   | Run    |
| `Ctrl+O`       | Open   |
| `Ctrl+Shift+s` | Save   |

## Build from source

Requires Node.js, Rust and Microsoft C++ Build Tools.

```powershell
git clone https://github.com/its-dhaya/code-runner.git
cd code-runner
npm install
npm run tauri dev     # development
npm run tauri build   # installer
```

Built with Tauri, React and Monaco Editor.

## Limitations

- `class Solution` judging does not yet support Java, C++, linked lists or trees.
- Outputs must match exactly, so problems that accept any order may show as failed.
- The installer is unsigned, so Windows may show a warning.
- Code runs directly on your PC without a sandbox. Run only code you trust.
