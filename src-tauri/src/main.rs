// src-tauri/src/main.rs
// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use bollard::container::ListContainersOptions;
use bollard::models::ContainerSummary;
use bollard::Docker;
use tauri::State;

// Define a struct to hold our system state
struct AppState {
    docker: Docker,
    docker_endpoint: String,
    sys_info: std::sync::Mutex<sysinfo::System>,
    event_stream_started: std::sync::Arc<std::sync::Mutex<bool>>,
    log_streams: std::sync::Arc<
        std::sync::Mutex<std::collections::HashMap<String, (u64, tokio::sync::oneshot::Sender<()>)>>,
    >,
}

#[derive(Serialize)]
struct PlatformEnvironment {
    os: String,
    arch: String,
    docker_endpoint: String,
    daemon_json_path: String,
}

fn find_executable_in_path(name: &str) -> Option<std::path::PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        let candidate = dir.join(name);
        if candidate.is_file() {
            return Some(candidate);
        }
        #[cfg(target_os = "windows")]
        if !name.ends_with(".exe") {
            let exe = dir.join(format!("{}.exe", name));
            if exe.is_file() {
                return Some(exe);
            }
        }
    }
    None
}

fn augmented_path_env() -> Option<std::ffi::OsString> {
    #[allow(unused_mut)]
    let mut paths: Vec<std::path::PathBuf> = std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).collect())
        .unwrap_or_default();

    #[cfg(target_os = "macos")]
    {
        let mut extra = vec![
            std::path::PathBuf::from("/opt/homebrew/bin"),
            std::path::PathBuf::from("/usr/local/bin"),
            std::path::PathBuf::from("/Applications/Docker.app/Contents/Resources/bin"),
        ];
        if let Some(home) = dirs::home_dir() {
            extra.push(home.join(".docker/bin"));
            extra.push(home.join(".rd/bin"));
            extra.push(home.join(".orbstack/bin"));
        }
        for dir in extra {
            if dir.is_dir() && !paths.iter().any(|p| p == &dir) {
                paths.push(dir);
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        let docker_bin = std::path::PathBuf::from(r"C:\Program Files\Docker\Docker\resources\bin");
        if docker_bin.is_dir() && !paths.iter().any(|p| p == &docker_bin) {
            paths.push(docker_bin);
        }
    }

    std::env::join_paths(paths).ok()
}

fn resolve_docker_binary() -> std::path::PathBuf {
    #[cfg(target_os = "windows")]
    let bin_name = "docker.exe";
    #[cfg(not(target_os = "windows"))]
    let bin_name = "docker";

    if let Some(found) = find_executable_in_path(bin_name) {
        return found;
    }

    #[cfg(target_os = "macos")]
    {
        let mut candidates = vec![
            std::path::PathBuf::from("/opt/homebrew/bin/docker"),
            std::path::PathBuf::from("/usr/local/bin/docker"),
            std::path::PathBuf::from("/Applications/Docker.app/Contents/Resources/bin/docker"),
        ];
        if let Some(home) = dirs::home_dir() {
            candidates.push(home.join(".docker/bin/docker"));
            candidates.push(home.join(".rd/bin/docker"));
            candidates.push(home.join(".orbstack/bin/docker"));
        }
        for c in candidates {
            if c.is_file() {
                return c;
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        let c = std::path::PathBuf::from(r"C:\Program Files\Docker\Docker\resources\bin\docker.exe");
        if c.is_file() {
            return c;
        }
    }

    std::path::PathBuf::from(bin_name)
}

fn apply_hidden_tokio_flags(cmd: &mut tokio::process::Command) {
    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(target_os = "windows"))]
    let _ = cmd;
}

fn docker_tokio_cmd() -> tokio::process::Command {
    let mut cmd = tokio::process::Command::new(resolve_docker_binary());
    if let Some(path_env) = augmented_path_env() {
        cmd.env("PATH", path_env);
    }
    apply_hidden_tokio_flags(&mut cmd);
    cmd
}

fn tool_tokio_cmd(program: &str) -> tokio::process::Command {
    let mut cmd = tokio::process::Command::new(program);
    if let Some(path_env) = augmented_path_env() {
        cmd.env("PATH", path_env);
    }
    apply_hidden_tokio_flags(&mut cmd);
    cmd
}

fn resolve_daemon_json_path() -> std::path::PathBuf {
    #[cfg(target_os = "linux")]
    {
        std::path::PathBuf::from("/etc/docker/daemon.json")
    }
    #[cfg(target_os = "macos")]
    {
        if let Some(mut home) = dirs::home_dir() {
            home.push(".docker");
            home.push("daemon.json");
            return home;
        }
        std::path::PathBuf::from("/etc/docker/daemon.json")
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(mut home) = dirs::home_dir() {
            home.push(".docker");
            home.push("daemon.json");
            if home.exists() {
                return home;
            }
        }
        if let Some(program_data) = std::env::var_os("ProgramData") {
            let sys_cfg = std::path::PathBuf::from(program_data)
                .join("docker")
                .join("config")
                .join("daemon.json");
            if sys_cfg.exists() {
                return sys_cfg;
            }
        }
        dirs::home_dir()
            .map(|h| h.join(".docker").join("daemon.json"))
            .unwrap_or_else(|| std::path::PathBuf::from(r"C:\ProgramData\docker\config\daemon.json"))
    }
}

fn validate_container_ref(id: &str) -> Result<String, String> {
    let trimmed = id.trim();
    if trimmed.is_empty()
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-' | ':'))
    {
        return Err("Invalid container identifier".to_string());
    }
    Ok(trimmed.to_string())
}

fn spawn_external_docker_terminal(docker_args: &[String]) -> Result<String, String> {
    let docker_bin = resolve_docker_binary();

    #[cfg(target_os = "windows")]
    {
        let mut full_args: Vec<String> = vec![docker_bin.to_string_lossy().to_string()];
        full_args.extend(docker_args.iter().cloned());

        let spawned = if find_executable_in_path("wt").is_some() {
            let mut cmd = tokio::process::Command::new("wt");
            cmd.arg("new-tab").arg("cmd").arg("/K");
            for a in &full_args {
                cmd.arg(a);
            }
            cmd.spawn()
        } else {
            let mut cmd = tokio::process::Command::new("cmd");
            cmd.args(["/C", "start", "Docker Lite Terminal", "cmd", "/K"]);
            for a in &full_args {
                cmd.arg(a);
            }
            cmd.spawn()
        };

        return match spawned {
            Ok(_) => Ok("Terminal opened".to_string()),
            Err(e) => Err(format!("Failed to launch Windows terminal: {}", e)),
        };
    }

    #[cfg(target_os = "macos")]
    {
        let joined = std::iter::once(docker_bin.to_string_lossy().to_string())
            .chain(docker_args.iter().map(|a| {
                if a.contains(' ') || a.contains('|') || a.contains('"') || a.contains('\'') {
                    format!("'{}'", a.replace('\'', "'\"'\"'"))
                } else {
                    a.clone()
                }
            }))
            .collect::<Vec<_>>()
            .join(" ");
        let escaped_for_applescript = joined.replace('\\', "\\\\").replace('"', "\\\"");
        let osa = format!(
            "tell application \"Terminal\"\nactivate\ndo script \"{}\"\nend tell",
            escaped_for_applescript
        );
        return match tokio::process::Command::new("osascript")
            .args(["-e", &osa])
            .spawn()
        {
            Ok(_) => Ok("Terminal opened".to_string()),
            Err(e) => Err(format!("Failed to launch Terminal.app: {}", e)),
        };
    }

    #[cfg(target_os = "linux")]
    {
        let quoted = std::iter::once(docker_bin.to_string_lossy().to_string())
            .chain(docker_args.iter().map(|a| format!("'{}'", a.replace('\'', "'\"'\"'"))))
            .collect::<Vec<_>>()
            .join(" ");

        let script = format!(
            r#"
            if command -v gnome-terminal >/dev/null 2>&1; then
                gnome-terminal -- sh -c "{0}; exec sh"
            elif command -v konsole >/dev/null 2>&1; then
                konsole -e sh -c "{0}"
            elif command -v x-terminal-emulator >/dev/null 2>&1; then
                x-terminal-emulator -e "sh -c '{0}'"
            elif command -v xterm >/dev/null 2>&1; then
                xterm -e "sh -c '{0}'"
            else
                exit 1
            fi
            "#,
            quoted.replace('"', "\\\"")
        );

        return match tokio::process::Command::new("sh")
            .arg("-c")
            .arg(script)
            .spawn()
        {
            Ok(_) => Ok("Terminal opened".to_string()),
            Err(e) => Err(format!("Failed to open Linux terminal emulator: {}", e)),
        };
    }
}

fn connect_docker_client() -> (Docker, String) {
    if let Ok(docker_host) = std::env::var("DOCKER_HOST") {
        let trimmed = docker_host.trim().to_string();
        if !trimmed.is_empty() {
            if let Ok(client) = Docker::connect_with_local_defaults() {
                return (client, trimmed);
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        let client = Docker::connect_with_local_defaults().unwrap_or_else(|e| {
            eprintln!("Warning: Failed to connect to Windows Docker pipe: {}", e);
            Docker::connect_with_named_pipe_defaults().unwrap_or_else(|_| {
                Docker::connect_with_http_defaults().expect("Failed to initialize Docker client")
            })
        });
        return (client, "npipe:////./pipe/docker_engine".to_string());
    }

    #[cfg(unix)]
    {
        let mut sock_candidates: Vec<std::path::PathBuf> = Vec::new();
        #[cfg(target_os = "macos")]
        if let Some(home) = dirs::home_dir() {
            sock_candidates.push(home.join(".docker/run/docker.sock"));
            sock_candidates.push(home.join(".orbstack/run/docker.sock"));
            sock_candidates.push(home.join(".colima/default/docker.sock"));
            sock_candidates.push(home.join(".rd/docker.sock"));
        }
        sock_candidates.push(std::path::PathBuf::from("/var/run/docker.sock"));
        #[cfg(target_os = "linux")]
        if let Some(runtime_dir) = std::env::var_os("XDG_RUNTIME_DIR") {
            sock_candidates.push(std::path::PathBuf::from(runtime_dir).join("docker.sock"));
        }

        for sock in &sock_candidates {
            if sock.exists() {
                if let Some(sock_str) = sock.to_str() {
                    if let Ok(client) =
                        Docker::connect_with_unix(sock_str, 120, bollard::API_DEFAULT_VERSION)
                    {
                        return (client, format!("unix://{}", sock_str));
                    }
                }
            }
        }

        let fallback = Docker::connect_with_local_defaults().unwrap_or_else(|e| {
            eprintln!("Warning: Failed to connect to Docker with local defaults: {}. Trying socket...", e);
            Docker::connect_with_socket_defaults().unwrap_or_else(|_| {
                Docker::connect_with_http_defaults().expect("Failed to initialize Docker client")
            })
        });
        return (fallback, "unix:///var/run/docker.sock".to_string());
    }
}

use serde::{Deserialize, Serialize};
use sysinfo::{CpuRefreshKind, MemoryRefreshKind, RefreshKind, System};

#[derive(Serialize, Deserialize)]
struct SystemInfo {
    total_images: usize,
    volume_storage: String,
    system_health: String,
    operating_system: String,
    kernel_version: String,
    server_version: String,
    ncpu: i64,
    mem_total: i64,
    driver: String,
    docker_root_dir: String,
}

#[derive(Serialize, Deserialize)]
struct HostStats {
    cpu: f32,
    memory: f32,
}

// Command to fetch containers
#[tauri::command]
async fn get_containers(state: State<'_, AppState>) -> Result<Vec<ContainerSummary>, String> {
    let options = Some(ListContainersOptions::<String> {
        all: true,
        ..Default::default()
    });

    match state.docker.list_containers(options).await {
        Ok(mut containers) => {
            containers.sort_by(|a, b| {
                let name_a = a
                    .names
                    .as_ref()
                    .and_then(|n| n.first())
                    .unwrap_or(&String::new())
                    .clone();
                let name_b = b
                    .names
                    .as_ref()
                    .and_then(|n| n.first())
                    .unwrap_or(&String::new())
                    .clone();
                name_a.cmp(&name_b)
            });
            Ok(containers)
        }
        Err(e) => Err(e.to_string()),
    }
}

// Command to fetch system stats concurrently
#[tauri::command]
async fn get_system_info(state: State<'_, AppState>) -> Result<SystemInfo, String> {
    let docker = &state.docker;
    let (ping_result, images_res, volumes_res, info_res) = tokio::join!(
        docker.ping(),
        docker.list_images(None::<bollard::image::ListImagesOptions<String>>),
        docker.list_volumes(None::<bollard::volume::ListVolumesOptions<String>>),
        docker.info(),
    );

    let system_health = match ping_result {
        Ok(_) => "Healthy".to_string(),
        Err(_) => "Unhealthy".to_string(),
    };

    let total_images = images_res.unwrap_or_default().len();

    let volume_storage = match volumes_res {
        Ok(res) => format!("Across {} volumes", res.volumes.unwrap_or_default().len()),
        Err(_) => "Error fetching volumes".to_string(),
    };

    let info = info_res.map_err(|e| e.to_string())?;

    Ok(SystemInfo {
        total_images,
        volume_storage,
        system_health,
        operating_system: info
            .operating_system
            .unwrap_or_else(|| "Unknown".to_string()),
        kernel_version: info.kernel_version.unwrap_or_else(|| "Unknown".to_string()),
        server_version: info.server_version.unwrap_or_else(|| "Unknown".to_string()),
        ncpu: info.ncpu.unwrap_or(0),
        mem_total: info.mem_total.unwrap_or(0),
        driver: info.driver.unwrap_or_else(|| "Unknown".to_string()),
        docker_root_dir: info
            .docker_root_dir
            .unwrap_or_else(|| "Unknown".to_string()),
    })
}

// Command to start a container
#[tauri::command]
async fn start_container(state: State<'_, AppState>, id: String) -> Result<String, String> {
    match state.docker.start_container::<String>(&id, None).await {
        Ok(_) => Ok(format!("Container {} started", id)),
        Err(e) => Err(e.to_string()),
    }
}

// Command to stop a container
#[tauri::command]
async fn stop_container(state: State<'_, AppState>, id: String) -> Result<String, String> {
    match state.docker.stop_container(&id, None).await {
        Ok(_) => Ok(format!("Container {} stopped", id)),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
async fn remove_container(state: State<'_, AppState>, id: String) -> Result<String, String> {
    match state.docker.remove_container(&id, None).await {
        Ok(_) => Ok(format!("Container {} removed", id)),
        Err(e) => Err(e.to_string()),
    }
}

// Command to pause a container
#[tauri::command]
async fn pause_container(state: State<'_, AppState>, id: String) -> Result<String, String> {
    match state.docker.pause_container(&id).await {
        Ok(_) => Ok(format!("Container {} paused", id)),
        Err(e) => Err(e.to_string()),
    }
}

// Command to unpause a container
#[tauri::command]
async fn unpause_container(state: State<'_, AppState>, id: String) -> Result<String, String> {
    match state.docker.unpause_container(&id).await {
        Ok(_) => Ok(format!("Container {} unpaused", id)),
        Err(e) => Err(e.to_string()),
    }
}

// Command to restart a container
#[tauri::command]
async fn restart_container(state: State<'_, AppState>, id: String) -> Result<String, String> {
    match state.docker.restart_container(&id, None).await {
        Ok(_) => Ok(format!("Container {} restarted", id)),
        Err(e) => Err(e.to_string()),
    }
}

// Command to inspect a container (returns JSON string)
#[tauri::command]
async fn inspect_container(state: State<'_, AppState>, id: String) -> Result<String, String> {
    match state.docker.inspect_container(&id, None).await {
        Ok(info) => Ok(serde_json::to_string(&info).unwrap_or_else(|_| "{}".to_string())),
        Err(e) => Err(e.to_string()),
    }
}

// Command to fetch one-shot stats
#[tauri::command]
async fn get_container_stats_once(
    state: State<'_, AppState>,
    id: String,
) -> Result<String, String> {
    use futures_util::StreamExt;
    let options = Some(bollard::container::StatsOptions {
        stream: false,
        one_shot: true,
    });

    let mut stats_stream = state.docker.stats(&id, options);

    if let Some(result) = stats_stream.next().await {
        match result {
            Ok(stats) => Ok(serde_json::to_string(&stats).unwrap_or_else(|_| "{}".to_string())),
            Err(e) => Err(e.to_string()),
        }
    } else {
        Err("Failed to fetch stats".to_string())
    }
}

// Command to execute command inside a container
#[tauri::command]
async fn exec_command(
    state: State<'_, AppState>,
    id: String,
    cmd: Vec<String>,
) -> Result<String, String> {
    use futures_util::StreamExt;
    let config = bollard::exec::CreateExecOptions {
        cmd: Some(cmd),
        attach_stdout: Some(true),
        attach_stderr: Some(true),
        ..Default::default()
    };

    match state.docker.create_exec(&id, config).await {
        Ok(exec) => match state.docker.start_exec(&exec.id, None).await {
            Ok(bollard::exec::StartExecResults::Attached { mut output, .. }) => {
                let mut result = String::new();
                while let Some(Ok(msg)) = output.next().await {
                    result.push_str(&msg.to_string());
                }
                Ok(result)
            }
            Ok(bollard::exec::StartExecResults::Detached) => Ok("Detached".to_string()),
            Err(e) => Err(e.to_string()),
        },
        Err(e) => Err(e.to_string()),
    }
}

// Command to fetch images
#[tauri::command]
async fn get_images(
    state: State<'_, AppState>,
) -> Result<Vec<bollard::models::ImageSummary>, String> {
    match state
        .docker
        .list_images(None::<bollard::image::ListImagesOptions<String>>)
        .await
    {
        Ok(mut images) => {
            // Sort by created time descending (newest first)
            images.sort_by_key(|b| std::cmp::Reverse(b.created));
            Ok(images)
        }
        Err(e) => Err(e.to_string()),
    }
}

// Command to remove an image
#[tauri::command]
async fn remove_image(state: State<'_, AppState>, id: String) -> Result<String, String> {
    match state.docker.remove_image(&id, None, None).await {
        Ok(_) => Ok(format!("Image {} removed", id)),
        Err(e) => Err(e.to_string()),
    }
}

// Command to fetch volumes
#[tauri::command]
async fn get_volumes(state: State<'_, AppState>) -> Result<Vec<bollard::models::Volume>, String> {
    match state
        .docker
        .list_volumes(None::<bollard::volume::ListVolumesOptions<String>>)
        .await
    {
        Ok(res) => {
            let mut volumes = res.volumes.unwrap_or_default();
            volumes.sort_by(|a, b| a.name.cmp(&b.name));
            Ok(volumes)
        }
        Err(e) => Err(e.to_string()),
    }
}

// Command to remove a volume
#[tauri::command]
async fn remove_volume(state: State<'_, AppState>, name: String) -> Result<String, String> {
    match state.docker.remove_volume(&name, None).await {
        Ok(_) => Ok(format!("Volume {} removed", name)),
        Err(e) => Err(e.to_string()),
    }
}

// Command to fetch networks
#[tauri::command]
async fn get_networks(state: State<'_, AppState>) -> Result<Vec<bollard::models::Network>, String> {
    match state
        .docker
        .list_networks(None::<bollard::network::ListNetworksOptions<String>>)
        .await
    {
        Ok(mut networks) => {
            // Sort alphabetically by network name safely
            networks.sort_by(|a, b| a.name.cmp(&b.name));
            Ok(networks)
        }
        Err(e) => Err(e.to_string()),
    }
}

// Command to remove a network
#[tauri::command]
async fn remove_network(state: State<'_, AppState>, id: String) -> Result<String, String> {
    match state.docker.remove_network(&id).await {
        Ok(_) => Ok(format!("Network {} removed", id)),
        Err(e) => Err(e.to_string()),
    }
}

// Command to fetch container logs
#[tauri::command]
async fn get_container_logs(
    state: State<'_, AppState>,
    id: String,
    tail: Option<String>,
    timestamps: Option<bool>,
) -> Result<String, String> {
    use futures_util::StreamExt;
    let options = Some(bollard::container::LogsOptions::<String> {
        stdout: true,
        stderr: true,
        tail: tail.unwrap_or_else(|| "150".to_string()),
        timestamps: timestamps.unwrap_or(false),
        ..Default::default()
    });

    let mut logs_stream = state.docker.logs(&id, options);
    let mut all_logs = String::new();

    while let Some(log_result) = logs_stream.next().await {
        match log_result {
            Ok(log) => all_logs.push_str(&log.to_string()),
            Err(e) => return Err(e.to_string()),
        }
    }

    Ok(all_logs)
}

// Command to fetch host system stats
#[tauri::command]
fn get_host_stats(state: State<'_, AppState>) -> Result<HostStats, String> {
    let mut sys = state.sys_info.lock().map_err(|e| e.to_string())?;

    // Refresh only CPU and memory info
    sys.refresh_cpu_all();
    sys.refresh_memory();

    let total = sys.total_memory();
    let mem_pct = if total > 0 {
        (sys.used_memory() as f32 / total as f32) * 100.0
    } else {
        0.0
    };

    Ok(HostStats {
        cpu: sys.global_cpu_usage(),
        memory: mem_pct,
    })
}

#[derive(Serialize)]
struct AggregateContainerStats {
    total_cpu: f64,
    total_mem: u64,
    mem_limit: u64,
    cpu_cores: usize,
}

#[tauri::command]
async fn get_containers_aggregate_stats(
    state: State<'_, AppState>,
    ids: Vec<String>,
) -> Result<AggregateContainerStats, String> {
    use futures_util::stream::{self, StreamExt};

    if ids.is_empty() {
        return Ok(AggregateContainerStats {
            total_cpu: 0.0,
            total_mem: 0,
            mem_limit: 0,
            cpu_cores: 0,
        });
    }

    let docker = state.docker.clone();
    let results = stream::iter(ids)
        .map(|id| {
            let docker = docker.clone();
            async move {
                let options = Some(bollard::container::StatsOptions {
                    stream: false,
                    one_shot: true,
                });
                let mut stats_stream = docker.stats(&id, options);
                match stats_stream.next().await {
                    Some(Ok(stats)) => Some(stats),
                    _ => None,
                }
            }
        })
        .buffer_unordered(4)
        .collect::<Vec<_>>()
        .await;

    let mut total_cpu = 0.0_f64;
    let mut total_mem = 0_u64;
    let mut mem_limit = 0_u64;
    let mut cpu_cores = 0_usize;

    for stats in results.into_iter().flatten() {
        total_mem += stats.memory_stats.usage.unwrap_or(0);
        if mem_limit == 0 {
            mem_limit = stats.memory_stats.limit.unwrap_or(0);
        }

        let cpu_total = stats.cpu_stats.cpu_usage.total_usage;
        let precpu_total = stats.precpu_stats.cpu_usage.total_usage;
        let sys_total = stats.cpu_stats.system_cpu_usage.unwrap_or(0);
        let presys_total = stats.precpu_stats.system_cpu_usage.unwrap_or(0);
        let online_cpus = stats
            .cpu_stats
            .online_cpus
            .map(|c| c as usize)
            .or_else(|| {
                stats
                    .cpu_stats
                    .cpu_usage
                    .percpu_usage
                    .as_ref()
                    .map(|p| p.len())
            })
            .unwrap_or(1)
            .max(1);

        if cpu_total > precpu_total && sys_total > presys_total {
            let cpu_delta = (cpu_total - precpu_total) as f64;
            let sys_delta = (sys_total - presys_total) as f64;
            total_cpu += (cpu_delta / sys_delta) * (online_cpus as f64) * 100.0;
        }
        if cpu_cores == 0 {
            cpu_cores = online_cpus;
        }
    }

    Ok(AggregateContainerStats {
        total_cpu,
        total_mem,
        mem_limit,
        cpu_cores,
    })
}

#[tauri::command]
async fn get_docker_daemon_state(state: State<'_, AppState>) -> Result<String, String> {
    match state.docker.ping().await {
        Ok(_) => Ok("Running".to_string()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
async fn kill_container(state: State<'_, AppState>, id: String) -> Result<String, String> {
    match state.docker.kill_container::<String>(&id, None).await {
        Ok(_) => Ok(format!("Container {} killed", id)),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
async fn get_platform_environment(state: State<'_, AppState>) -> Result<PlatformEnvironment, String> {
    Ok(PlatformEnvironment {
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        docker_endpoint: state.docker_endpoint.clone(),
        daemon_json_path: resolve_daemon_json_path().to_string_lossy().to_string(),
    })
}

#[tauri::command]
async fn commit_container(id: String) -> Result<String, String> {
    let output = docker_tokio_cmd()
        .args(["commit", &id])
        .output()
        .await
        .map_err(|e| e.to_string())?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).to_string())
    }
}

#[tauri::command]
async fn quick_run_image(id: String) -> Result<String, String> {
    let output = docker_tokio_cmd()
        .args(["run", "-d", &id])
        .output()
        .await
        .map_err(|e| e.to_string())?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).to_string())
    }
}

#[tauri::command]
async fn backup_volume(name: String, path: String) -> Result<String, String> {
    let path_obj = std::path::Path::new(&path);
    let parent = path_obj.parent().ok_or("Invalid path")?.to_string_lossy();
    let filename = path_obj
        .file_name()
        .ok_or("Invalid filename")?
        .to_string_lossy();

    let output = docker_tokio_cmd()
        .args([
            "run",
            "--rm",
            "-v",
            &format!("{}:/volume", name),
            "-v",
            &format!("{}:/backup", parent),
            "alpine",
            "tar",
            "-czf",
            &format!("/backup/{}", filename),
            "-C",
            "/volume",
            ".",
        ])
        .output()
        .await
        .map_err(|e| e.to_string())?;

    if output.status.success() {
        Ok(format!("Volume backed up to {}", path))
    } else {
        Err(String::from_utf8_lossy(&output.stderr).to_string())
    }
}

#[derive(Deserialize, Debug)]
struct PruneParams {
    target: String, // "system" | "image" | "container" | "volume" | "builder" | "network"
    all: bool,
    volumes: bool,
    until: Option<String>,
    label: Option<String>,
    label_not: Option<String>,
    keep_storage: Option<String>,
}

#[tauri::command]
async fn execute_custom_prune(state: State<'_, AppState>, params: PruneParams) -> Result<String, String> {
    let mut cmd = docker_tokio_cmd();

    let subcmd = match params.target.as_str() {
        "system" => vec!["system", "prune"],
        "image" => vec!["image", "prune"],
        "container" => vec!["container", "prune"],
        "volume" => vec!["volume", "prune"],
        "builder" => vec!["builder", "prune"],
        "network" => vec!["network", "prune"],
        _ => return Err("Invalid prune target".to_string()),
    };

    cmd.args(subcmd);
    cmd.arg("-f"); // Force non-interactive

    if params.all {
        match params.target.as_str() {
            "system" | "image" | "volume" | "builder" => {
                cmd.arg("-a");
            }
            _ => {}
        }
    }

    if params.volumes && params.target == "system" {
        cmd.arg("--volumes");
    }

    if let Some(ref until) = params.until {
        let trimmed = until.trim();
        if !trimmed.is_empty() {
            cmd.arg("--filter");
            cmd.arg(format!("until={}", trimmed));
        }
    }

    if let Some(ref label) = params.label {
        let trimmed = label.trim();
        if !trimmed.is_empty() {
            cmd.arg("--filter");
            cmd.arg(format!("label={}", trimmed));
        }
    }

    if let Some(ref label_not) = params.label_not {
        let trimmed = label_not.trim();
        if !trimmed.is_empty() {
            cmd.arg("--filter");
            cmd.arg(format!("label!={}", trimmed));
        }
    }

    if let Some(ref keep) = params.keep_storage {
        let trimmed = keep.trim();
        if !trimmed.is_empty() && params.target == "builder" {
            cmd.arg("--keep-storage");
            cmd.arg(trimmed);
        }
    }

    let output_res = cmd.output().await;

    match output_res {
        Ok(output) => {
            if output.status.success() {
                let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
                if stdout.trim().is_empty() {
                    Ok("Prune completed successfully. No matching unreferenced resources found to reclaim.".to_string())
                } else {
                    Ok(stdout)
                }
            } else {
                let stderr = String::from_utf8_lossy(&output.stderr).into_owned();
                Err(if stderr.trim().is_empty() {
                    "Docker prune command exited with non-zero status.".to_string()
                } else {
                    stderr
                })
            }
        }
        Err(_) => {
            // Fallback to Bollard API if docker binary execution failed
            match params.target.as_str() {
                "container" => {
                    match state.docker.prune_containers(None::<bollard::container::PruneContainersOptions<String>>).await {
                        Ok(res) => Ok(format!("Containers pruned. Reclaimed space: {} bytes", res.space_reclaimed.unwrap_or_default())),
                        Err(e) => Err(e.to_string()),
                    }
                }
                "image" => {
                    match state.docker.prune_images(None::<bollard::image::PruneImagesOptions<String>>).await {
                        Ok(res) => Ok(format!("Images pruned. Reclaimed space: {} bytes", res.space_reclaimed.unwrap_or_default())),
                        Err(e) => Err(e.to_string()),
                    }
                }
                "volume" => {
                    match state.docker.prune_volumes(None::<bollard::volume::PruneVolumesOptions<String>>).await {
                        Ok(res) => Ok(format!("Volumes pruned. Reclaimed space: {} bytes", res.space_reclaimed.unwrap_or_default())),
                        Err(e) => Err(e.to_string()),
                    }
                }
                "network" => {
                    match state.docker.prune_networks(None::<bollard::network::PruneNetworksOptions<String>>).await {
                        Ok(res) => Ok(format!("Networks pruned: {:?}", res.networks_deleted.unwrap_or_default())),
                        Err(e) => Err(e.to_string()),
                    }
                }
                _ => raw_system_prune().await,
            }
        }
    }
}

async fn raw_system_prune() -> Result<String, String> {
    let output = docker_tokio_cmd()
        .args(["system", "prune", "-af", "--volumes"])
        .output()
        .await;

    match output {
        Ok(o) => {
            if o.status.success() {
                Ok(String::from_utf8_lossy(&o.stdout).into_owned())
            } else {
                Err(String::from_utf8_lossy(&o.stderr).into_owned())
            }
        }
        Err(e) => Err(format!("Failed to execute docker cli fallback: {}", e)),
    }
}

#[tauri::command]
async fn system_prune(state: State<'_, AppState>) -> Result<String, String> {
    let mut success_msgs = Vec::new();

    // Containers
    if state
        .docker
        .prune_containers(None::<bollard::container::PruneContainersOptions<String>>)
        .await
        .is_err()
    {
        return raw_system_prune().await;
    } else {
        success_msgs.push("Containers pruned");
    }

    // Images
    if state
        .docker
        .prune_images(None::<bollard::image::PruneImagesOptions<String>>)
        .await
        .is_err()
    {
        return raw_system_prune().await;
    } else {
        success_msgs.push("Images pruned");
    }

    // Networks
    if state
        .docker
        .prune_networks(None::<bollard::network::PruneNetworksOptions<String>>)
        .await
        .is_err()
    {
        return raw_system_prune().await;
    } else {
        success_msgs.push("Networks pruned");
    }

    // Volumes
    if state
        .docker
        .prune_volumes(None::<bollard::volume::PruneVolumesOptions<String>>)
        .await
        .is_err()
    {
        return raw_system_prune().await;
    } else {
        success_msgs.push("Volumes pruned");
    }

    Ok(success_msgs.join(", "))
}

#[tauri::command]
async fn get_daemon_json() -> Result<String, String> {
    let path = resolve_daemon_json_path();
    match std::fs::read_to_string(&path) {
        Ok(content) => Ok(content),
        Err(e) => Err(format!("Could not read {}: {}", path.display(), e)),
    }
}

#[tauri::command]
async fn edit_daemon_json_external() -> Result<String, String> {
    let path = resolve_daemon_json_path();

    #[cfg(target_os = "windows")]
    {
        if !path.exists() {
            if let Some(parent) = path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let _ = std::fs::write(&path, "{}\n");
        }
        return match std::process::Command::new("notepad.exe").arg(&path).spawn() {
            Ok(_) => Ok(format!("Opened {} in Notepad", path.display())),
            Err(e) => Err(e.to_string()),
        };
    }

    #[cfg(target_os = "macos")]
    {
        if !path.exists() {
            if let Some(parent) = path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let _ = std::fs::write(&path, "{}\n");
        }
        return match std::process::Command::new("open").args(["-t"]).arg(&path).spawn() {
            Ok(_) => Ok(format!("Opened {} in default editor", path.display())),
            Err(e) => Err(e.to_string()),
        };
    }

    #[cfg(target_os = "linux")]
    {
        let script = format!(
            r#"
            if command -v gnome-terminal >/dev/null 2>&1; then
                gnome-terminal -- sudo nano "{0}"
            elif command -v konsole >/dev/null 2>&1; then
                konsole -e sudo nano "{0}"
            elif command -v x-terminal-emulator >/dev/null 2>&1; then
                x-terminal-emulator -e "sudo nano \"{0}\""
            elif command -v xterm >/dev/null 2>&1; then
                xterm -e "sudo nano \"{0}\""
            else
                exit 1
            fi
            "#,
            path.display()
        );

        match std::process::Command::new("sh")
            .arg("-c")
            .arg(script)
            .spawn()
        {
            Ok(_) => Ok("Terminal opened".to_string()),
            Err(e) => Err(e.to_string()),
        }
    }
}
#[tauri::command]
async fn get_docker_config() -> Result<String, String> {
    let mut path = dirs::home_dir().ok_or("Could not find home directory")?;
    path.push(".docker");
    path.push("config.json");
    
    match std::fs::read_to_string(&path) {
        Ok(content) => Ok(content),
        Err(e) => Err(format!("Could not read {}: {}", path.display(), e)),
    }
}

#[tauri::command]
async fn start_event_stream(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let mut started = state.event_stream_started.lock().map_err(|e| e.to_string())?;
    if *started {
        return Ok(());
    }
    *started = true;
    
    let docker = state.docker.clone();
    let started_clone = std::sync::Arc::clone(&state.event_stream_started);
    tauri::async_runtime::spawn(async move {
        use futures_util::StreamExt;
        use tauri::Emitter;
        let mut stream = docker.events(None::<bollard::system::EventsOptions<String>>);
        while let Some(event_res) = stream.next().await {
            if let Ok(event) = event_res {
                let _ = app.emit("docker-event", event);
            }
        }
        if let Ok(mut flag) = started_clone.lock() {
            *flag = false;
        }
    });
    Ok(())
}

#[derive(Serialize, Clone)]
struct PullProgress {
    status: Option<String>,
    progress: Option<String>,
    id: Option<String>,
}

#[tauri::command]
async fn pull_image(app: tauri::AppHandle, state: State<'_, AppState>, image: String) -> Result<String, String> {
    use futures_util::StreamExt;
    use tauri::Emitter;

    let options = bollard::image::CreateImageOptions {
        from_image: image.clone(),
        ..Default::default()
    };

    let mut stream = state.docker.create_image(Some(options), None, None);
    while let Some(msg) = stream.next().await {
        match msg {
            Ok(info) => {
                let _ = app.emit("image-pull-progress", PullProgress {
                    status: info.status,
                    progress: info.progress,
                    id: info.id,
                });
            }
            Err(e) => return Err(e.to_string()),
        }
    }
    Ok(format!("Successfully pulled {}", image))
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct DockerImageSearchResult {
    pub name: String,
    pub description: String,
    pub is_official: bool,
    pub star_count: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct DockerImageTagResult {
    pub name: String,
    pub full_size: Option<i64>,
    pub last_updated: Option<String>,
}

fn urlencoding_simple(s: &str) -> String {
    let mut encoded = String::new();
    for c in s.chars() {
        if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' || c == '~' {
            encoded.push(c);
        } else {
            encoded.push_str(&format!("%{:02X}", c as u32));
        }
    }
    encoded
}

#[tauri::command]
async fn search_docker_images(
    state: State<'_, AppState>,
    term: String,
) -> Result<Vec<DockerImageSearchResult>, String> {
    let query = term.trim().to_string();
    if query.is_empty() {
        return Ok(vec![]);
    }

    // Try Bollard docker.search_images first
    let bollard_res = {
        let options = bollard::image::SearchImagesOptions {
            term: query.clone(),
            limit: Some(25),
            filters: std::collections::HashMap::new(),
        };
        state.docker.search_images(options).await
    };

    if let Ok(items) = bollard_res {
        if !items.is_empty() {
            let mut results: Vec<DockerImageSearchResult> = items
                .into_iter()
                .map(|item| DockerImageSearchResult {
                    name: item.name.unwrap_or_default(),
                    description: item.description.unwrap_or_default(),
                    is_official: item.is_official.unwrap_or(false),
                    star_count: item.star_count.unwrap_or(0),
                })
                .collect();
            results.sort_by(|a, b| {
                b.is_official
                    .cmp(&a.is_official)
                    .then_with(|| b.star_count.cmp(&a.star_count))
            });
            return Ok(results);
        }
    }

    // Fallback: Query Docker Hub HTTP API via curl
    let url = format!(
        "https://hub.docker.com/v2/search/repositories/?query={}&page_size=25",
        urlencoding_simple(&query)
    );

    let output = tool_tokio_cmd("curl")
        .args(["-sSL", "--max-time", "5", &url])
        .output()
        .await
        .map_err(|e| format!("Failed to execute search: {}", e))?;

    if output.status.success() {
        if let Ok(val) = serde_json::from_slice::<serde_json::Value>(&output.stdout) {
            if let Some(arr) = val.get("results").and_then(|r| r.as_array()) {
                let mut results: Vec<DockerImageSearchResult> = arr
                    .iter()
                    .map(|item| DockerImageSearchResult {
                        name: item.get("repo_name").and_then(|v| v.as_str()).unwrap_or_default().to_string(),
                        description: item.get("short_description").and_then(|v| v.as_str()).unwrap_or_default().to_string(),
                        is_official: item.get("is_official").and_then(|v| v.as_bool()).unwrap_or(false),
                        star_count: item.get("star_count").and_then(|v| v.as_i64()).unwrap_or(0),
                    })
                    .filter(|item| !item.name.is_empty())
                    .collect();

                results.sort_by(|a, b| {
                    b.is_official
                        .cmp(&a.is_official)
                        .then_with(|| b.star_count.cmp(&a.star_count))
                });
                return Ok(results);
            }
        }
    }

    Ok(vec![])
}

#[tauri::command]
async fn get_image_tags(
    image: String,
    filter: Option<String>,
) -> Result<Vec<DockerImageTagResult>, String> {
    let mut raw_image = image.trim().to_string();
    if raw_image.is_empty() {
        return Ok(vec![]);
    }

    // If image has a tag in it, extract filter if filter is None/empty
    let mut tag_filter = filter.unwrap_or_default().trim().to_string();
    let (parsed_img, parsed_tag) = match raw_image.split_once(':') {
        Some((img, tag)) => (img.trim().to_string(), tag.trim().to_string()),
        None => (raw_image.clone(), String::new()),
    };
    raw_image = parsed_img;
    if tag_filter.is_empty() && !parsed_tag.is_empty() {
        tag_filter = parsed_tag;
    }

    // Strip common registry prefixes like docker.io/
    if let Some(stripped) = raw_image.strip_prefix("docker.io/") {
        raw_image = stripped.to_string();
    }

    let repo_path = if !raw_image.contains('/') {
        format!("library/{}", raw_image)
    } else {
        raw_image
    };

    let mut url = format!(
        "https://hub.docker.com/v2/repositories/{}/tags?page_size=30",
        repo_path
    );
    if !tag_filter.is_empty() {
        url.push_str(&format!("&name={}", urlencoding_simple(&tag_filter)));
    }

    let output = tool_tokio_cmd("curl")
        .args(["-sSL", "--max-time", "5", &url])
        .output()
        .await
        .map_err(|e| format!("Failed to query tags: {}", e))?;

    if output.status.success() {
        if let Ok(val) = serde_json::from_slice::<serde_json::Value>(&output.stdout) {
            if let Some(arr) = val.get("results").and_then(|r| r.as_array()) {
                let tags: Vec<DockerImageTagResult> = arr
                    .iter()
                    .filter_map(|item| {
                        let name = item.get("name").and_then(|v| v.as_str())?.to_string();
                        let full_size = item.get("full_size").and_then(|v| v.as_i64());
                        let last_updated = item.get("last_updated").and_then(|v| v.as_str()).map(|s| s.to_string());
                        Some(DockerImageTagResult {
                            name,
                            full_size,
                            last_updated,
                        })
                    })
                    .collect();
                if !tags.is_empty() {
                    return Ok(tags);
                }
            }
        }
    }

    // If query failed or returned empty, return common fallback tags
    let fallbacks = vec!["latest", "alpine", "slim", "bookworm", "bullseye", "lts", "dev"];
    let filtered_fallbacks: Vec<DockerImageTagResult> = fallbacks
        .into_iter()
        .filter(|t| tag_filter.is_empty() || t.contains(&tag_filter))
        .map(|t| DockerImageTagResult {
            name: t.to_string(),
            full_size: None,
            last_updated: None,
        })
        .collect();

    Ok(filtered_fallbacks)
}

#[derive(Deserialize)]
struct PortMapping {
    host_port: u16,
    container_port: u16,
    protocol: Option<String>,
}

#[derive(Deserialize)]
struct CreateContainerArgs {
    name: Option<String>,
    image: String,
    ports: Option<Vec<PortMapping>>,
    env: Option<Vec<String>>,
    volumes: Option<Vec<String>>,
    restart_policy: Option<String>,
}

#[tauri::command]
async fn create_and_start_container(state: State<'_, AppState>, args: CreateContainerArgs) -> Result<String, String> {
    use std::collections::HashMap;
    use bollard::models::{HostConfig, PortBinding, RestartPolicy, RestartPolicyNameEnum};

    let mut port_bindings = HashMap::new();
    let mut exposed_ports = HashMap::new();

    if let Some(ports) = args.ports {
        for p in ports {
            let proto = p.protocol.unwrap_or_else(|| "tcp".to_string()).to_lowercase();
            let key = format!("{}/{}", p.container_port, proto);
            let binding = PortBinding {
                host_ip: Some("0.0.0.0".to_string()),
                host_port: Some(p.host_port.to_string()),
            };
            port_bindings.insert(key.clone(), Some(vec![binding]));
            exposed_ports.insert(key, HashMap::new());
        }
    }

    let restart_policy = args.restart_policy.map(|rp| {
        let name = match rp.as_str() {
            "always" => RestartPolicyNameEnum::ALWAYS,
            "unless-stopped" => RestartPolicyNameEnum::UNLESS_STOPPED,
            "on-failure" => RestartPolicyNameEnum::ON_FAILURE,
            _ => RestartPolicyNameEnum::NO,
        };
        RestartPolicy {
            name: Some(name),
            maximum_retry_count: None,
        }
    });

    let host_config = HostConfig {
        port_bindings: if port_bindings.is_empty() { None } else { Some(port_bindings) },
        binds: args.volumes,
        restart_policy,
        ..Default::default()
    };

    let config = bollard::container::Config {
        image: Some(args.image),
        env: args.env,
        exposed_ports: if exposed_ports.is_empty() { None } else { Some(exposed_ports) },
        host_config: Some(host_config),
        ..Default::default()
    };

    let options = args.name.and_then(|n| {
        let trimmed = n.trim().to_string();
        if trimmed.is_empty() { None } else {
            Some(bollard::container::CreateContainerOptions {
                name: trimmed,
                platform: None,
            })
        }
    });

    let res = state.docker.create_container(options, config).await.map_err(|e| e.to_string())?;
    let container_id = res.id;

    state.docker.start_container::<String>(&container_id, None).await.map_err(|e| e.to_string())?;

    Ok(container_id)
}

#[tauri::command]
async fn create_volume(state: State<'_, AppState>, name: String, driver: Option<String>) -> Result<String, String> {
    let options = bollard::volume::CreateVolumeOptions {
        name,
        driver: driver.unwrap_or_else(|| "local".to_string()),
        ..Default::default()
    };
    match state.docker.create_volume(options).await {
        Ok(vol) => Ok(vol.name),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
async fn create_network(state: State<'_, AppState>, name: String, driver: Option<String>) -> Result<String, String> {
    let options = bollard::network::CreateNetworkOptions {
        name,
        driver: driver.unwrap_or_else(|| "bridge".to_string()),
        ..Default::default()
    };
    match state.docker.create_network(options).await {
        Ok(res) => Ok(res.id.unwrap_or_default()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
async fn open_container_terminal(id: String) -> Result<String, String> {
    let safe_id = validate_container_ref(&id)?;
    let args = vec![
        "exec".to_string(),
        "-it".to_string(),
        safe_id,
        "sh".to_string(),
        "-c".to_string(),
        "bash || sh".to_string(),
    ];
    spawn_external_docker_terminal(&args)
}

#[tauri::command]
async fn open_docker_login_terminal(registry: Option<String>) -> Result<String, String> {
    let mut args = vec!["login".to_string()];
    if let Some(reg) = registry.as_ref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
        if !reg
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | ':' | '-' | '/' | '_'))
        {
            return Err("Invalid registry host".to_string());
        }
        args.push(reg.to_string());
    }
    spawn_external_docker_terminal(&args)
}

#[tauri::command]
async fn stream_container_logs(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    id: String,
    tail: Option<String>,
    timestamps: Option<bool>,
    session_id: Option<u64>,
) -> Result<(), String> {
    use futures_util::StreamExt;
    use tauri::Emitter;

    let sid = session_id.unwrap_or(0);
    let (tx, mut rx) = tokio::sync::oneshot::channel::<()>();

    {
        let mut streams = state.log_streams.lock().map_err(|e| e.to_string())?;
        if let Some((_, prev_tx)) = streams.remove(&id) {
            let _ = prev_tx.send(());
        }
        streams.insert(id.clone(), (sid, tx));
    }

    let options = Some(bollard::container::LogsOptions::<String> {
        stdout: true,
        stderr: true,
        follow: true,
        tail: tail.unwrap_or_else(|| "150".to_string()),
        timestamps: timestamps.unwrap_or(true),
        ..Default::default()
    });

    let docker = state.docker.clone();
    let container_id = id.clone();
    let event_name = format!("container-log-stream-{}", container_id);
    let streams_ref = std::sync::Arc::clone(&state.log_streams);

    tauri::async_runtime::spawn(async move {
        let mut stream = docker.logs(&container_id, options);
        loop {
            tokio::select! {
                _ = &mut rx => break,
                next_item = stream.next() => {
                    match next_item {
                        Some(Ok(log)) => {
                            let _ = app.emit(&event_name, log.to_string());
                        }
                        _ => break,
                    }
                }
            }
        }

        if let Ok(mut streams) = streams_ref.lock() {
            if let Some((active_sid, _)) = streams.get(&container_id) {
                if *active_sid == sid {
                    streams.remove(&container_id);
                }
            }
        }
    });

    Ok(())
}

#[tauri::command]
async fn stop_container_log_stream(
    state: State<'_, AppState>,
    id: String,
    session_id: Option<u64>,
) -> Result<(), String> {
    let mut streams = state.log_streams.lock().map_err(|e| e.to_string())?;
    let should_remove = match (streams.get(&id), session_id) {
        (Some((active_sid, _)), Some(req_sid)) => *active_sid == req_sid,
        (Some(_), None) => true,
        (None, _) => false,
    };

    if should_remove {
        if let Some((_, tx)) = streams.remove(&id) {
            let _ = tx.send(());
        }
    }

    Ok(())
}

#[tauri::command]
async fn export_text_file(path: String, content: String) -> Result<(), String> {
    tokio::fs::write(&path, content.as_bytes())
        .await
        .map_err(|e| format!("Failed to write file: {}", e))
}

fn normalize_build_ref(ref_id: &str) -> &str {
    ref_id.rsplit('/').next().unwrap_or(ref_id).trim()
}

fn parse_ndjson_array(raw: &str) -> Vec<serde_json::Value> {
    raw.lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && line.starts_with('{'))
        .filter_map(|line| serde_json::from_str::<serde_json::Value>(line).ok())
        .collect()
}

async fn run_buildx_cmd(
    builder_context: &Option<String>,
    args: &[String],
) -> Result<String, String> {
    let mut cmd = docker_tokio_cmd();
    if let Some(ctx) = builder_context.as_ref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
        cmd.args(["--context", ctx]);
    }
    cmd.arg("buildx");
    cmd.args(args);

    let output = cmd.output().await.map_err(|e| e.to_string())?;
    if output.status.success() {
        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        if !stdout.trim().is_empty() {
            Ok(stdout)
        } else {
            // `docker buildx history logs --progress rawjson` emits JSON progress frames to stderr.
            Ok(String::from_utf8_lossy(&output.stderr).to_string())
        }
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        Err(if !stderr.is_empty() { stderr } else { stdout })
    }
}

async fn read_local_dockerfile_bounded(context_dir: &str, dockerfile_rel: &str) -> Option<String> {
    if context_dir.trim().is_empty() || dockerfile_rel.trim().is_empty() {
        return None;
    }
    let ctx_path = std::path::Path::new(context_dir);
    let df_path = std::path::Path::new(dockerfile_rel);
    let full_path = if df_path.is_absolute() {
        df_path.to_path_buf()
    } else {
        ctx_path.join(df_path)
    };
    let metadata = tokio::fs::metadata(&full_path).await.ok()?;
    if !metadata.is_file() || metadata.len() > 512 * 1024 {
        return None;
    }
    tokio::fs::read_to_string(&full_path).await.ok()
}

#[tauri::command]
async fn get_build_builders() -> Result<String, String> {
    let ls_args = vec!["ls".to_string(), "--format".to_string(), "json".to_string()];
    let raw = match run_buildx_cmd(&None, &ls_args).await {
        Ok(out) if !out.trim().is_empty() => out,
        _ => run_buildx_cmd(&Some("default".to_string()), &ls_args).await?,
    };
    let builders = parse_ndjson_array(&raw);
    serde_json::to_string(&builders).map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_build_history(
    builder_context: Option<String>,
    builder_name: Option<String>,
) -> Result<String, String> {
    let mut args = vec![
        "history".to_string(),
        "ls".to_string(),
        "--format".to_string(),
        "json".to_string(),
        "--no-trunc".to_string(),
    ];
    if let Some(bname) = builder_name.as_ref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
        args.push("--builder".to_string());
        args.push(bname.to_string());
    }

    let raw = run_buildx_cmd(&builder_context, &args).await?;
    let mut records = parse_ndjson_array(&raw);
    records.sort_by(|a, b| {
        let ta = a.get("created_at").and_then(|v| v.as_str()).unwrap_or("");
        let tb = b.get("created_at").and_then(|v| v.as_str()).unwrap_or("");
        tb.cmp(ta)
    });
    serde_json::to_string(&records).map_err(|e| e.to_string())
}

#[tauri::command]
async fn inspect_build_record(
    ref_id: String,
    builder_context: Option<String>,
    builder_name: Option<String>,
) -> Result<String, String> {
    let normalized_ref = normalize_build_ref(&ref_id).to_string();
    if normalized_ref.is_empty() {
        return Err("Build reference cannot be empty".to_string());
    }

    let mut inspect_args = vec![
        "history".to_string(),
        "inspect".to_string(),
        "--format".to_string(),
        "json".to_string(),
    ];
    let mut logs_args = vec![
        "history".to_string(),
        "logs".to_string(),
        "--progress".to_string(),
        "rawjson".to_string(),
    ];

    if let Some(bname) = builder_name.as_ref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
        inspect_args.extend(["--builder".to_string(), bname.to_string()]);
        logs_args.extend(["--builder".to_string(), bname.to_string()]);
    }
    inspect_args.push(normalized_ref.clone());
    logs_args.push(normalized_ref);

    let (inspect_res, logs_res) = tokio::join!(
        run_buildx_cmd(&builder_context, &inspect_args),
        run_buildx_cmd(&builder_context, &logs_args)
    );

    let inspect_raw = inspect_res?;
    let inspect_json: serde_json::Value =
        serde_json::from_str(&inspect_raw).map_err(|e| format!("Invalid inspect JSON: {}", e))?;

    let raw_logs = match logs_res {
        Ok(raw) => parse_ndjson_array(&raw),
        Err(_) => Vec::new(),
    };

    let ctx_dir = inspect_json
        .get("Context")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let dockerfile_rel = inspect_json
        .get("Dockerfile")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let local_source = read_local_dockerfile_bounded(ctx_dir, dockerfile_rel).await;

    let payload = serde_json::json!({
        "inspect": inspect_json,
        "rawLogs": raw_logs,
        "localSource": local_source,
    });
    serde_json::to_string(&payload).map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_build_attachment(
    ref_id: String,
    digest: String,
    builder_context: Option<String>,
    builder_name: Option<String>,
) -> Result<String, String> {
    let normalized_ref = normalize_build_ref(&ref_id).to_string();
    let mut args = vec![
        "history".to_string(),
        "inspect".to_string(),
        "attachment".to_string(),
    ];
    if let Some(bname) = builder_name.as_ref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
        args.extend(["--builder".to_string(), bname.to_string()]);
    }
    args.push(normalized_ref);
    args.push(digest);

    run_buildx_cmd(&builder_context, &args).await
}

#[tauri::command]
async fn remove_build_records(
    refs: Vec<String>,
    builder_context: Option<String>,
    builder_name: Option<String>,
) -> Result<String, String> {
    if refs.is_empty() {
        return Ok(String::new());
    }
    let mut args = vec!["history".to_string(), "rm".to_string()];
    if let Some(bname) = builder_name.as_ref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
        args.extend(["--builder".to_string(), bname.to_string()]);
    }
    for r in &refs {
        let nr = normalize_build_ref(r);
        if !nr.is_empty() {
            args.push(nr.to_string());
        }
    }
    run_buildx_cmd(&builder_context, &args).await
}

fn main() {
    // Connect to the local Docker socket / Windows named pipe / macOS runtime socket
    let (docker, docker_endpoint) = connect_docker_client();

    // Initialize sysinfo minimally for CPU and memory only (drastically reduces RAM consumption by avoiding process/disk scans)
    let mut sys = System::new_with_specifics(
        RefreshKind::nothing()
            .with_cpu(CpuRefreshKind::nothing().with_cpu_usage())
            .with_memory(MemoryRefreshKind::nothing().with_ram()),
    );
    sys.refresh_cpu_all(); // First refresh to get a baseline

    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .manage(AppState {
            docker,
            docker_endpoint,
            sys_info: std::sync::Mutex::new(sys),
            event_stream_started: std::sync::Arc::new(std::sync::Mutex::new(false)),
            log_streams: std::sync::Arc::new(std::sync::Mutex::new(
                std::collections::HashMap::new(),
            )),
        })
        .invoke_handler(tauri::generate_handler![
            get_containers,
            start_container,
            stop_container,
            remove_container,
            pause_container,
            unpause_container,
            restart_container,
            inspect_container,
            get_container_stats_once,
            get_containers_aggregate_stats,
            exec_command,
            get_system_info,
            get_images,
            remove_image,
            get_volumes,
            remove_volume,
            get_networks,
            remove_network,
            get_container_logs,
            get_host_stats,
            get_docker_daemon_state,
            get_docker_df,
            kill_container,
            commit_container,
            quick_run_image,
            backup_volume,
            system_prune,
            get_daemon_json,
            edit_daemon_json_external,
            start_event_stream,
            get_docker_config,
            create_volume,
            create_network,
            pull_image,
            create_and_start_container,
            open_container_terminal,
            open_docker_login_terminal,
            get_platform_environment,
            stream_container_logs,
            stop_container_log_stream,
            export_text_file,
            search_docker_images,
            get_image_tags,
            execute_custom_prune,
            get_build_builders,
            get_build_history,
            inspect_build_record,
            get_build_attachment,
            remove_build_records,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[tauri::command]
async fn get_docker_df(state: tauri::State<'_, AppState>) -> Result<String, String> {
    match state.docker.df().await {
        Ok(df) => Ok(serde_json::to_string(&df).unwrap_or_else(|_| "{}".to_string())),
        Err(e) => Err(e.to_string()),
    }
}
