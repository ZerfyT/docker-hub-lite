import {
  ActivityIcon,
  CpuIcon,
  CubeIcon,
  FileTextIcon,
  GearIcon,
  GithubLogoIcon,
  GraphIcon,
  HammerIcon,
  HardDrivesIcon,
  LayoutIcon,
  NetworkIcon,
  PlugsIcon,
  RocketLaunchIcon,
  ShieldCheckIcon,
  StackIcon,
  StarIcon,
} from "@phosphor-icons/react";
import {
  Sidebar as ShadcnSidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
} from "@/components/ui/sidebar";
import { Badge } from "@/components/ui/badge";
import { NavLink, useLocation } from "react-router-dom";
import { useStore } from "@/store/useStore";

interface NavItem {
  name: string;
  path: string;
  icon: any;
  badge?: string;
  countKey?: "runningContainers" | "totalImages";
}

const workloadNav: NavItem[] = [
  { name: "Dashboard", path: "/dashboard", icon: LayoutIcon },
  { name: "Containers", path: "/containers", icon: CubeIcon, countKey: "runningContainers" },
  { name: "Images", path: "/images", icon: StackIcon, countKey: "totalImages" },
  { name: "Volumes", path: "/volumes", icon: HardDrivesIcon },
  { name: "Networks", path: "/networks", icon: NetworkIcon },
  { name: "Builds", path: "/builds", icon: HammerIcon },
  { name: "Stacks", path: "/stacks", icon: StackIcon },
  { name: "Dev Starters", path: "/starters", icon: RocketLaunchIcon, badge: "Quick" },
];

const observabilityNav: NavItem[] = [
  { name: "Ports", path: "/ports", icon: PlugsIcon },
  { name: "Network Map", path: "/topology", icon: GraphIcon },
  { name: "Registries", path: "/registries", icon: ShieldCheckIcon },
  { name: "Event Log", path: "/events", icon: ActivityIcon },
  { name: "Logs", path: "/logs", icon: FileTextIcon },
];

const systemNav: NavItem[] = [
  { name: "System Info", path: "/system-info", icon: CpuIcon },
  { name: "App Settings", path: "/settings", icon: GearIcon },
];

export function Sidebar() {
  const location = useLocation();
  const containers = useStore((s) => s.containers);
  const images = useStore((s) => s.images);

  const runningCount = containers.filter((c) => c.State === "running").length;
  const imageCount = images.length;

  const isRouteActive = (path: string) => {
    if (path === "/containers") {
      return location.pathname === "/containers" || location.pathname.startsWith("/containers/");
    }
    if (path === "/builds") {
      return location.pathname === "/builds" || location.pathname.startsWith("/builds/");
    }
    return location.pathname === path;
  };

  const renderBadge = (item: NavItem) => {
    if (item.countKey === "runningContainers" && runningCount > 0) {
      return (
        <SidebarMenuBadge className="font-mono tabular-nums text-[10px] text-success">
          {runningCount}
        </SidebarMenuBadge>
      );
    }
    if (item.countKey === "totalImages" && imageCount > 0) {
      return (
        <SidebarMenuBadge className="font-mono tabular-nums text-[10px] text-muted-foreground">
          {imageCount}
        </SidebarMenuBadge>
      );
    }
    if (item.badge) {
      return (
        <SidebarMenuBadge>
          <Badge variant="info" className="h-4 px-1.5 text-[9px] font-semibold uppercase tracking-wider">
            {item.badge}
          </Badge>
        </SidebarMenuBadge>
      );
    }
    return null;
  };

  const renderNavGroup = (label: string, items: NavItem[]) => (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => {
            const active = isRouteActive(item.path);
            return (
              <SidebarMenuItem key={item.path}>
                <SidebarMenuButton asChild isActive={active} tooltip={item.name}>
                  <NavLink to={item.path}>
                    <item.icon weight={active ? "fill" : "regular"} />
                    <span>{item.name}</span>
                  </NavLink>
                </SidebarMenuButton>
                {renderBadge(item)}
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );

  return (
    <ShadcnSidebar collapsible="icon" className="select-none border-r border-sidebar-border">
      <SidebarHeader className="h-12 px-3 flex-row items-center gap-2.5 border-b border-sidebar-border">
        <div className="size-7 rounded-md bg-sidebar-accent border border-sidebar-border flex items-center justify-center overflow-hidden shrink-0">
          <img src="/logo.svg" alt="Docker Lite" className="size-4.5 object-contain" />
        </div>
        <div className="flex items-center gap-1.5 min-w-0 group-data-[collapsible=icon]:hidden">
          <span className="font-semibold text-xs tracking-tight text-foreground truncate">
            Docker Lite
          </span>
          <Badge variant="secondary" className="h-4 px-1 text-[9px] font-mono">
            v0.2
          </Badge>
        </div>
      </SidebarHeader>

      <SidebarContent className="gap-0">
        {renderNavGroup("Workloads", workloadNav)}
        <SidebarSeparator />
        {renderNavGroup("Observability", observabilityNav)}
        <SidebarSeparator />
        {renderNavGroup("System & Engine", systemNav)}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="GitHub Repository">
              <a
                href="https://github.com/ZerfyT/docker-hub-lite"
                target="_blank"
                rel="noreferrer"
              >
                <GithubLogoIcon />
                <span>GitHub</span>
              </a>
            </SidebarMenuButton>
            <SidebarMenuBadge>
              <Badge variant="outline" className="h-4 px-1.5 text-[10px] font-mono gap-1">
                <StarIcon className="size-2.5 text-warning" weight="fill" />
                <span>Star</span>
              </Badge>
            </SidebarMenuBadge>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </ShadcnSidebar>
  );
}
