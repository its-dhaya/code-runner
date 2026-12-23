use std::{ffi::OsStr, fs, fs::File, path::Path, process::Command, thread, time::{Duration, Instant}};
use std::os::windows::process::CommandExt;
use std::sync::atomic::{AtomicBool, Ordering};

static STOP: AtomicBool = AtomicBool::new(false);

fn text(e: std::io::Error) -> String { e.to_string() }

// every program goes through here so no console window flashes
fn command(program: impl AsRef<OsStr>) -> Command {
    let mut c = Command::new(program);
    c.creation_flags(0x08000000);
    c
}

fn compile(dir: &Path, program: &str, args: &[&str]) -> Result<(), String> {
    let out = command(program).args(args).current_dir(dir).output()
        .map_err(|e| format!("Error\n{program}: {e}"))?;
    if out.status.success() { return Ok(()); }
    Err(format!("Compile Error\n{}", String::from_utf8_lossy(&out.stderr)))
}

#[tauri::command(async)]
fn run_code(language: String, code: String, input: String) -> Result<(String, u64), String> {
    STOP.store(false, Ordering::SeqCst);
    let dir = std::env::temp_dir().join("code-runner");
    fs::create_dir_all(&dir).map_err(text)?;
    fs::write(dir.join("input.txt"), input).map_err(text)?;

    let mut cmd = match language.as_str() {
        "python" => {
            fs::write(dir.join("main.py"), code).map_err(text)?;
            let mut c = command("python");
            c.args(["-u", "main.py"]).env("PYTHONIOENCODING", "utf-8");
            c
        }
        "java" => {
            fs::write(dir.join("Main.java"), code).map_err(text)?;
            compile(&dir, "javac", &["-encoding", "UTF-8", "Main.java"])?;
            let mut c = command("java");
            c.args(["-Dstdout.encoding=UTF-8", "-cp", ".", "Main"]);
            c
        }
        "cpp" => {
            fs::write(dir.join("main.cpp"), code).map_err(text)?;
            compile(&dir, "g++", &["-std=c++20", "-O2", "-static", "main.cpp", "-o", "main.exe"])?;
            command(dir.join("main.exe"))
        }
        _ => return Err("Error\nUnknown language".into()),
    };

    let out = File::create(dir.join("output.txt")).map_err(text)?;
    let mut child = cmd
        .current_dir(&dir)
        .stdin(File::open(dir.join("input.txt")).map_err(text)?)
        .stdout(out.try_clone().map_err(text)?)
        .stderr(out)
        .spawn()
        .map_err(|e| format!("Error\n{e}"))?;

    let read = || -> String {
        let bytes = fs::read(dir.join("output.txt")).unwrap_or_default();
        String::from_utf8_lossy(&bytes).chars().take(10_000).collect()
    };

    let start = Instant::now();
    loop {
        if let Some(status) = child.try_wait().map_err(text)? {
            return if status.success() { Ok((read(), start.elapsed().as_millis() as u64)) }
                   else { Err(format!("Runtime Error\n{}", read())) };
        }
        let stopped = STOP.load(Ordering::SeqCst);
        if stopped || start.elapsed() > Duration::from_secs(5) {
            child.kill().ok();
            child.wait().ok();
            let title = if stopped { "Stopped" } else { "Time Limit Exceeded" };
            return Err(format!("{title}\n{}", read()));
        }
        thread::sleep(Duration::from_millis(10));
    }
}

#[tauri::command]
fn stop_run() { STOP.store(true, Ordering::SeqCst); }

#[tauri::command(async)]
fn check_lang(language: String) -> bool {
    let program = match language.as_str() { "python" => "python", "java" => "javac", _ => "g++" };
    command(program).arg("--version").output().is_ok_and(|o| o.status.success())
}

#[tauri::command(async)]
fn install_lang(language: String) -> Result<(), String> {
    let id = match language.as_str() {
        "python" => "Python.Python.3.13",
        "java" => "EclipseAdoptium.Temurin.21.JDK",
        "cpp" => "BrechtSanders.WinLibs.POSIX.UCRT",
        _ => return Err("Unknown language".into()),
    };
    let mut winget = command("winget");
    winget.args(["install", "--id", id, "-e", "--silent",
                 "--accept-package-agreements", "--accept-source-agreements"]);
    if language == "python" { winget.args(["--override", "/quiet PrependPath=1"]); }
    let status = winget.status().map_err(|e| format!("winget: {e}"))?;

    // reload PATH so the new tool works without restarting the app
    let script = "[Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')";
    let out = command("powershell").args(["-NoProfile", "-Command", script]).output().map_err(text)?;
    // SAFETY: changing environment variables is thread-safe on Windows
    unsafe { std::env::set_var("PATH", String::from_utf8_lossy(&out.stdout).trim()) };
    if check_lang(language) { Ok(()) } else { Err(format!("Install failed ({status})")) }
}

#[tauri::command]
fn read_file(path: String) -> Result<String, String> {
    fs::read_to_string(path).map_err(text)
}

#[tauri::command]
fn save_file(path: String, code: String) -> Result<(), String> {
    fs::write(path, code).map_err(text)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            run_code, stop_run, check_lang, install_lang, read_file, save_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}