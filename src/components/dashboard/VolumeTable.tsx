import { useState, memo } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TrashIcon, DotsThreeVerticalIcon, CopyIcon, DownloadIcon } from "@phosphor-icons/react";
import { invoke } from "@tauri-apps/api/core";
import { useStore, VolumeSummary } from "@/store/useStore";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTablePagination } from "./DataTablePagination";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { HardDrivesIcon } from "@phosphor-icons/react";

interface VolumeTableProps {
  volumes: VolumeSummary[];
  onRefresh: () => void;
  selected?: string[];
  onSelectedChange?: (selected: string[]) => void;
}

export const VolumeTable = memo(function VolumeTable({ volumes, onRefresh, selected = [], onSelectedChange }: VolumeTableProps) {
  const systemDf = useStore((s) => s.systemDf);
  const [volumeToDelete, setVolumeToDelete] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const totalPages = Math.ceil(volumes.length / pageSize) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages) || 1;

  const paginatedVolumes = volumes.slice(
    (safeCurrentPage - 1) * pageSize,
    safeCurrentPage * pageSize
  );

  const removeVolume = async (name: string) => {
    try {
      await invoke("remove_volume", { name });
      toast.success("Volume removed successfully");
      onRefresh();
    } catch (error) {
      toast.error(`Failed to remove volume: ${error}`);
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const handleBackup = async (volName: string) => {
    try {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const path = await save({
        filters: [{ name: 'Tar Archive', extensions: ['tar.gz'] }],
        defaultPath: `${volName}-backup.tar.gz`
      });
      if (path) {
        toast.promise(invoke("backup_volume", { name: volName, path }), {
          loading: `Creating backup of ${volName}...`,
          success: "Backup created successfully!",
          error: (err) => `Failed to backup volume: ${err}`,
        });
      }
    } catch (err) {
      toast.error(`Failed to open save dialog: ${err}`);
    }
  };

  const toggleAll = (checked: boolean) => {
    if (checked) {
      onSelectedChange?.(volumes.map(vol => vol.Name));
    } else {
      onSelectedChange?.([]);
    }
  };

  const toggleSelection = (e: React.MouseEvent, name: string) => {
    e.stopPropagation();
    if (selected.includes(name)) {
      onSelectedChange?.(selected.filter(s => s !== name));
    } else {
      onSelectedChange?.([...selected, name]);
    }
  };

  const allSelected = volumes.length > 0 && selected.length === volumes.length;
  const someSelected = selected.length > 0 && selected.length < volumes.length;

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="Volumes list"
      className="rounded-lg border border-border bg-card overflow-x-auto text-xs focus-visible:ring-1 focus-visible:ring-primary focus-visible:outline-none"
    >
      <Table>
        <TableHeader className="bg-muted/60 sticky top-0 z-10">
          <TableRow className="border-border hover:bg-transparent">
            <TableHead className="w-10 text-center pl-3">
              <Checkbox
                checked={allSelected ? true : someSelected ? "indeterminate" : false}
                onCheckedChange={toggleAll}
                aria-label="Select all volumes"
              />
            </TableHead>
            <TableHead className="min-w-[180px]">Name</TableHead>
            <TableHead className="w-30">Size</TableHead>
            <TableHead className="w-25">Status</TableHead>
            <TableHead>Driver</TableHead>
            <TableHead className="min-w-[200px]">Mountpoint</TableHead>
            <TableHead className="text-right pr-3 min-w-[90px]">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {volumes.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={7} className="py-10">
                <Empty className="border-0 p-4">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <HardDrivesIcon />
                    </EmptyMedia>
                    <EmptyTitle>No volumes found</EmptyTitle>
                    <EmptyDescription>
                      Create a persistent volume for databases or containers.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              </TableCell>
            </TableRow>
          ) : (
            paginatedVolumes.map((vol) => {
              const isSelected = selected.includes(vol.Name);
              const dfData = systemDf?.Volumes?.find((v: any) => v.Name === vol.Name);
              const size = dfData?.UsageData?.Size || 0;
              const refCount = dfData?.UsageData?.RefCount || 0;

              return (
                <TableRow key={vol.Name} className={`group cursor-pointer border-border/60 ${isSelected ? "bg-primary/8 hover:bg-primary/12" : ""}`} onClick={(e) => toggleSelection(e, vol.Name)}>
                  <TableCell className="pl-3" onClick={(e) => toggleSelection(e, vol.Name)}>
                    <Checkbox checked={isSelected} className="pointer-events-none" />
                  </TableCell>
                  <TableCell className="font-medium text-foreground">
                    {vol.Name.substring(0, 32)}{vol.Name.length > 32 ? '...' : ''}
                  </TableCell>
                  <TableCell className="text-muted-foreground font-mono tabular-nums whitespace-nowrap">
                    {formatSize(size)}
                  </TableCell>
                  <TableCell>
                    {refCount > 0 ? (
                      <Badge variant="success">In Use</Badge>
                    ) : (
                      <Badge variant="secondary">Unused</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {vol.Driver}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs font-mono truncate max-w-[250px]" title={vol.Mountpoint}>
                    <span className="cursor-pointer hover:text-primary transition-colors" onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(vol.Mountpoint); toast.success("Mountpoint Copied!"); }}>
                      {vol.Mountpoint}
                    </span>
                  </TableCell>
                  <TableCell className="text-right pr-3">
                    <div className="flex justify-end gap-1" onClick={e => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" className="text-muted-foreground">
                            <DotsThreeVerticalIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuGroup>
                            <DropdownMenuItem onClick={() => handleBackup(vol.Name)}>
                              <DownloadIcon /> Backup Volume
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={async () => {
                              await navigator.clipboard.writeText(vol.Mountpoint);
                              toast.success("Mountpoint copied!");
                            }}>
                              <CopyIcon /> Copy Mountpoint
                            </DropdownMenuItem>
                            <DropdownMenuItem variant="destructive" onClick={() => setVolumeToDelete(vol.Name)}>
                              <TrashIcon /> Delete volume
                            </DropdownMenuItem>
                          </DropdownMenuGroup>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>

      {volumes.length > 0 && (
        <DataTablePagination
          currentPage={safeCurrentPage}
          totalPages={totalPages}
          pageSize={pageSize}
          setPageSize={setPageSize}
          setCurrentPage={setCurrentPage}
        />
      )}

      <AlertDialog open={!!volumeToDelete} onOpenChange={(open) => !open && setVolumeToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the volume. It will destroy any data stored within it. If a container is actively using this volume, deletion will fail.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (volumeToDelete) {
                  removeVolume(volumeToDelete);
                  setVolumeToDelete(null);
                }
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
});
