export type HostPlatform = "macOS" | "Windows" | "Linux";

export interface PlatformEnvironmentInfo {
  os: string;
  arch: string;
  docker_endpoint: string;
  daemon_json_path: string;
}

export function detectHostPlatform(): HostPlatform {
  if (typeof navigator === "undefined") return "Linux";
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("mac") || ua.includes("darwin")) return "macOS";
  if (ua.includes("win")) return "Windows";
  return "Linux";
}

export function isMacPlatform(): boolean {
  return detectHostPlatform() === "macOS";
}

export function formatShortcut(key: string, compact = false): string {
  const mac = isMacPlatform();
  if (compact) {
    return mac ? `⌘${key.toUpperCase()}` : `Ctrl+${key.toUpperCase()}`;
  }
  return mac ? `⌘ + ${key.toUpperCase()}` : `Ctrl + ${key.toUpperCase()}`;
}

export function getDefaultSocketPlaceholder(os: HostPlatform): string {
  if (os === "Windows") return "npipe:////./pipe/docker_engine";
  if (os === "macOS") return "~/.docker/run/docker.sock";
  return "/var/run/docker.sock";
}

export function getDefaultDaemonJsonPlaceholder(os: HostPlatform): string {
  if (os === "Windows") return "%USERPROFILE%\\.docker\\daemon.json";
  if (os === "macOS") return "~/.docker/daemon.json";
  return "/etc/docker/daemon.json";
}

export interface TroubleshootingItem {
  title: string;
  desc: string;
  cmd: string;
  copyCmd: string;
}

export function getPlatformTroubleshooting(os: HostPlatform): TroubleshootingItem[] {
  if (os === "Windows") {
    return [
      {
        title: "Issue: Cannot connect to npipe:////./pipe/docker_engine",
        desc: "Docker Desktop backend service or WSL2 engine is stopped. Start Docker Desktop or inspect WSL distros:",
        cmd: "wsl --status && Start-Service com.docker.service",
        copyCmd: "wsl --status",
      },
      {
        title: "Issue: Access denied on docker_engine named pipe",
        desc: "Add your Windows account to the local docker-users group and sign out/in:",
        cmd: "net localgroup docker-users \"%USERNAME%\" /add",
        copyCmd: "net localgroup docker-users \"%USERNAME%\" /add",
      },
      {
        title: "Issue: Port is already allocated on host",
        desc: "Check which Windows process is listening on a conflicting port:",
        cmd: "netstat -ano | findstr :<PORT>",
        copyCmd: "netstat -ano | findstr :8080",
      },
    ];
  }

  if (os === "macOS") {
    return [
      {
        title: "Issue: Cannot connect to Docker daemon socket",
        desc: "Docker Desktop, OrbStack, or Colima may not be running. Start your runtime or verify the active socket:",
        cmd: "open -a Docker || colima start",
        copyCmd: "open -a Docker",
      },
      {
        title: "Issue: Docker CLI works in Terminal but fails on custom context",
        desc: "Inspect active Docker contexts and ensure the desktop socket symlink exists:",
        cmd: "docker context ls && ls -l ~/.docker/run/docker.sock /var/run/docker.sock",
        copyCmd: "docker context ls",
      },
      {
        title: "Issue: Port is already allocated on macOS",
        desc: "Identify which host process has already bound the target TCP port:",
        cmd: "lsof -nP -iTCP:<PORT> -sTCP:LISTEN",
        copyCmd: "lsof -nP -iTCP:8080 -sTCP:LISTEN",
      },
    ];
  }

  return [
    {
      title: "Issue: Cannot connect to the Docker daemon at unix:///var/run/docker.sock",
      desc: "The Docker background daemon service is stopped. Start or enable the systemd service:",
      cmd: "sudo systemctl start docker && sudo systemctl enable docker",
      copyCmd: "sudo systemctl start docker && sudo systemctl enable docker",
    },
    {
      title: "Issue: Permission denied while attempting to connect to the Docker daemon",
      desc: "Your current Linux user does not belong to the docker usergroup:",
      cmd: "sudo usermod -aG docker $USER && newgrp docker",
      copyCmd: "sudo usermod -aG docker $USER && newgrp docker",
    },
    {
      title: "Issue: Bind for 0.0.0.0:<PORT> failed: port is already allocated",
      desc: "Another process or container is currently binding the desired host port:",
      cmd: "sudo lsof -i :<PORT> || sudo ss -tulpn | grep :<PORT>",
      copyCmd: "sudo lsof -i :8080 || sudo ss -tulpn | grep :8080",
    },
  ];
}
