import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  ActivityIcon,
  ArrowsClockwiseIcon,
  CpuIcon,
  CubeIcon,
  FileTextIcon,
  GearIcon,
  GraphIcon,
  HammerIcon,
  HardDrivesIcon,
  LayoutIcon,
  MoonIcon,
  NetworkIcon,
  PlugsIcon,
  RocketLaunchIcon,
  ShieldCheckIcon,
  SidebarSimpleIcon,
  StackIcon,
  SunIcon,
} from "@phosphor-icons/react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { useSidebar } from "@/components/ui/sidebar";
import { formatShortcut } from "@/lib/platform";
import { useStore } from "@/store/useStore";
import { toast } from "sonner";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const navRoutes = [
  { name: "Dashboard", path: "/dashboard", icon: LayoutIcon, group: "Workloads" },
  { name: "Containers", path: "/containers", icon: CubeIcon, group: "Workloads" },
  { name: "Images", path: "/images", icon: StackIcon, group: "Workloads" },
  { name: "Volumes", path: "/volumes", icon: HardDrivesIcon, group: "Workloads" },
  { name: "Networks", path: "/networks", icon: NetworkIcon, group: "Workloads" },
  { name: "Builds", path: "/builds", icon: HammerIcon, group: "Workloads" },
  { name: "Stacks", path: "/stacks", icon: StackIcon, group: "Workloads" },
  { name: "Dev Starters", path: "/starters", icon: RocketLaunchIcon, group: "Workloads" },
  { name: "Ports", path: "/ports", icon: PlugsIcon, group: "Observability" },
  { name: "Network Map", path: "/topology", icon: GraphIcon, group: "Observability" },
  { name: "Registries", path: "/registries", icon: ShieldCheckIcon, group: "Observability" },
  { name: "Event Log", path: "/events", icon: ActivityIcon, group: "Observability" },
  { name: "Logs", path: "/logs", icon: FileTextIcon, group: "Observability" },
  { name: "System Info", path: "/system-info", icon: CpuIcon, group: "System" },
  { name: "App Settings", path: "/settings", icon: GearIcon, group: "System" },
];

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const navigate = useNavigate();
  const { toggleSidebar } = useSidebar();
  const containers = useStore((s) => s.containers);
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const fetchFastData = useStore((s) => s.fetchFastData);
  const fetchSystemInfo = useStore((s) => s.fetchSystemInfo);
  const fetchSystemDf = useStore((s) => s.fetchSystemDf);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  const runAndClose = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Quick Command Palette"
      description="Jump to pages, inspect containers, or run engine actions."
    >
      <CommandInput placeholder="Type a page, container name, or action..." />
      <CommandList>
        <CommandEmpty>No matching pages, containers, or actions.</CommandEmpty>

        <CommandGroup heading="Pages">
          {navRoutes.map((item) => (
            <CommandItem
              key={item.path}
              value={`${item.name} ${item.group}`}
              onSelect={() => runAndClose(() => navigate(item.path))}
            >
              <item.icon />
              <span>{item.name}</span>
              <CommandShortcut>{item.group}</CommandShortcut>
            </CommandItem>
          ))}
        </CommandGroup>

        {containers.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Containers">
              {containers.slice(0, 12).map((c) => {
                const name = c.Names?.[0]?.replace(/^\//, "") || c.Id.slice(0, 12);
                const isRunning = c.State === "running";
                return (
                  <CommandItem
                    key={c.Id}
                    value={`container ${name} ${c.Image} ${c.State}`}
                    onSelect={() => runAndClose(() => navigate(`/containers/${c.Id}`))}
                  >
                    <CubeIcon />
                    <span className="truncate">{name}</span>
                    <CommandShortcut className="flex items-center gap-1.5">
                      <span
                        className={`size-1.5 rounded-full inline-block ${
                          isRunning ? "bg-success" : "bg-muted-foreground/50"
                        }`}
                      />
                      <span className="capitalize">{c.State}</span>
                    </CommandShortcut>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </>
        )}

        <CommandSeparator />
        <CommandGroup heading="Actions">
          <CommandItem
            value="refresh engine state sync docker"
            onSelect={() =>
              runAndClose(async () => {
                await Promise.allSettled([fetchFastData(), fetchSystemInfo(), fetchSystemDf()]);
                toast.success("Engine state refreshed");
              })
            }
          >
            <ArrowsClockwiseIcon />
            <span>Refresh Engine State</span>
          </CommandItem>

          <CommandItem
            value={`toggle theme appearance ${mode === "dark" ? "light" : "dark"}`}
            onSelect={() =>
              runAndClose(() => setMode(mode === "dark" ? "light" : "dark"))
            }
          >
            {mode === "dark" ? <SunIcon /> : <MoonIcon />}
            <span>Switch to {mode === "dark" ? "Light" : "Dark"} Theme</span>
          </CommandItem>

          <CommandItem
            value="toggle sidebar collapse expand"
            onSelect={() => runAndClose(() => toggleSidebar())}
          >
            <SidebarSimpleIcon />
            <span>Toggle Sidebar</span>
            <CommandShortcut>{formatShortcut("B", true)}</CommandShortcut>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
