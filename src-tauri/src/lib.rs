use std::{fs, fs::File, path::Path, process::Command, thread, time::{Duration, Instant}};

fn text(e: std::io::Error) -> String { e.to_string() }

fn compile(dir: &Path, program: &str, args: &[&str]) -> Result<(), String> {
    let out = Command::new(program).args(args).current_dir(dir).output()
        .map_err(|e| format!("Error\n{program}: {e}"))?;
    if out.status.success() { return Ok(()); }
    Err(format!("Compile Error\n{}", String::from_utf8_lossy(&out.stderr)))
}

#[tauri::command(async)]
fn run_code(language: String, code: String, input: String) -> Result<(String, u64), String> {
    let dir = std::env::temp_dir().join("code-runner");
    fs::create_dir_all(&dir).map_err(text)?;
    fs::write(dir.join("input.txt"), input).map_err(text)?;

    let mut cmd = match language.as_str() {
        "python" => {
            fs::write(dir.join("main.py"), code).map_err(text)?;
            let mut c = Command::new("python");
            c.args(["-u", "main.py"]).env("PYTHONIOENCODING", "utf-8");
            c
        }
        "java" => {
            fs::write(dir.join("Main.java"), code).map_err(text)?;
            compile(&dir, "javac", &["-encoding", "UTF-8", "Main.java"])?;
            let mut c = Command::new("java");
            c.args(["-Dstdout.encoding=UTF-8", "-cp", ".", "Main"]);
            c
        }
        "cpp" => {
            fs::write(dir.join("main.cpp"), code).map_err(text)?;
            compile(&dir, "g++", &["-std=c++20", "-O2", "-static", "main.cpp", "-o", "main.exe"])?;
            Command::new(dir.join("main.exe"))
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
        if start.elapsed() > Duration::from_secs(5) {
            child.kill().ok();
            child.wait().ok();
            return Err(format!("Time Limit Exceeded\n{}", read()));
        }
        thread::sleep(Duration::from_millis(10));
    }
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
        .invoke_handler(tauri::generate_handler![run_code, read_file, save_file])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}