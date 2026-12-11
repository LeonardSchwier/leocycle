#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::ffi::OsString;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};
use tauri::{Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

const ADDRESS: &str = "127.0.0.1:3000";
const STARTUP_LIMIT: Duration = Duration::from_secs(20);

struct Backend(Mutex<Option<Child>>);

fn backend_answers() -> bool {
    let address: SocketAddr = ADDRESS.parse().expect("constant address");
    let Ok(mut stream) = TcpStream::connect_timeout(&address, Duration::from_millis(300)) else {
        return false;
    };
    let request = format!("GET /api/health HTTP/1.1\r\nHost: {ADDRESS}\r\nConnection: close\r\n\r\n");
    if stream.set_read_timeout(Some(Duration::from_secs(1))).is_err() || stream.write_all(request.as_bytes()).is_err() {
        return false;
    }
    let mut response = String::new();
    let _ = stream.read_to_string(&mut response);
    response.contains("\"app\":\"leocycle\"")
}

fn backend_program(resources: Option<PathBuf>) -> OsString {
    if let Some(chosen) = std::env::var_os("LEOCYCLE_BIN") {
        return chosen;
    }
    resources
        .map(|folder| folder.join("backend").join("leocycle-backend"))
        .filter(|bundled| bundled.is_file())
        .map_or_else(|| "leocycle".into(), PathBuf::into_os_string)
}

fn start_backend(resources: Option<PathBuf>) -> Result<Option<Child>, String> {
    if backend_answers() {
        return Ok(None);
    }
    let program = backend_program(resources);
    let mut child = Command::new(&program)
        .args(["serve", "--port", "3000", "--exit-with-parent"])
        .spawn()
        .map_err(|error| format!("could not start '{}': {error}. Install the backend or set LEOCYCLE_BIN.", program.to_string_lossy()))?;
    let started = Instant::now();
    while started.elapsed() < STARTUP_LIMIT {
        if backend_answers() {
            return Ok(Some(child));
        }
        if let Ok(Some(status)) = child.try_wait() {
            return Err(format!("backend exited during startup: {status}"));
        }
        thread::sleep(Duration::from_millis(200));
    }
    let _ = child.kill();
    Err("backend did not answer in time".into())
}

fn stop(child: &mut Child) {
    #[cfg(unix)]
    {
        let _ = Command::new("kill").args(["-TERM", &child.id().to_string()]).status();
        let started = Instant::now();
        while started.elapsed() < Duration::from_secs(8) {
            if matches!(child.try_wait(), Ok(Some(_))) {
                return;
            }
            thread::sleep(Duration::from_millis(100));
        }
    }
    let _ = child.kill();
    let _ = child.wait();
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let child = start_backend(app.path().resource_dir().ok())?;
            app.manage(Backend(Mutex::new(child)));
            let url = format!("http://{ADDRESS}").parse().expect("constant url");
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("leocycle")
                .inner_size(1280.0, 800.0)
                .min_inner_size(900.0, 600.0)
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("failed to start leocycle")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                if let Some(backend) = app.try_state::<Backend>() {
                    if let Some(mut child) = backend.0.lock().expect("backend lock").take() {
                        stop(&mut child);
                    }
                }
            }
        });
}
