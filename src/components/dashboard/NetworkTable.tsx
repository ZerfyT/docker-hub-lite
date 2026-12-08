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
import { TrashIcon, DotsThreeVertical, CopyIcon, NetworkIcon } from "@phosphor-icons/react";
import { invoke } from "@tauri-apps/api/core";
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

export interface Network {
  Id: string;
  Name: string;
  Driver: string;
  Scope: string;
  IPAM?: { Config?: { Subnet?: string; Gateway?: string }[] };
  Attachable?: boolean;
}

interface NetworkTableProps {
  networks: Network[];
  onRefresh: () => void;
  selected?: string[];
  onSelectedChange?: (selected: string[]) => void;
}

export const NetworkTable = memo(function NetworkTable({ networks, onRefresh, selected = [], onSelectedChange }: NetworkTableProps) {
  const [networkToDelete, setNetworkToDelete] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const totalPages = Math.ceil(networks.length / pageSize) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages) || 1;
  
  const paginatedNetworks = networks.slice(
    (safeCurrentPage - 1) * pageSize,
    safeCurrentPage * pageSize
  );

  const removeNetwork = async (id: string) => {
    try {
      await invoke("remove_network", { id });
      toast.success("Network removed successfully");
      onRefresh();
    } catch (error) {
      toast.error(`Failed to remove network: ${error}`);
    }
  };

  const copyId = async (id: string) => {
    const shortId = id.substring(0, 12);
    await navigator.clipboard.writeText(shortId);
    toast.success("Network ID copied to clipboard!");
  };

  const toggleAll = (checked: boolean) => {
    if (checked) {
      // Don't select built-in networks by default in "select all"
      const selectableNetworks = networks.filter(net => !["bridge", "host", "none"].includes(net.Name)).map(net => net.Id);
      onSelectedChange?.(selectableNetworks);
    } else {
      onSelectedChange?.([]);
    }
  };

  const toggleSelection = (e: React.MouseEvent, id: string, isBuiltin: boolean) => {
    e.stopPropagation();
    if (isBuiltin) return;
    
    if (selected.includes(id)) {
      onSelectedChange?.(selected.filter(s => s !== id));
    } else {
      onSelectedChange?.([...selected, id]);
    }
  };

  const selectableCount = networks.filter(net => !["bridge", "host", "none"].includes(net.Name)).length;
  const allSelected = selectableCount > 0 && selected.length === selectableCount;
  const someSelected = selected.length > 0 && selected.length < selectableCount;

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="Networks list"
      className="rounded-lg border border-border bg-card overflow-x-auto text-xs focus-visible:ring-1 focus-visible:ring-primary focus-visible:outline-none"
    >
      <Table>
        <TableHeader className="bg-muted/60 sticky top-0 z-10">
          <TableRow className="border-border hover:bg-transparent">
            <TableHead className="w-[40px] text-center pl-3">
              <Checkbox
                checked={allSelected ? true : someSelected ? "indeterminate" : false}
                onCheckedChange={toggleAll}
                disabled={selectableCount === 0}
                aria-label="Select all custom networks"
              />
            </TableHead>
            <TableHead className="min-w-[180px]">Name</TableHead>
            <TableHead className="min-w-[140px]">Subnet & Gateway</TableHead>
            <TableHead className="min-w-[100px]">Driver</TableHead>
            <TableHead className="min-w-[100px]">Scope</TableHead>
            <TableHead className="min-w-[100px]">Attachable</TableHead>
            <TableHead className="text-right pr-3 min-w-[90px]">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {networks.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={7} className="py-10">
                <Empty className="border-0 p-4">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <NetworkIcon />
                    </EmptyMedia>
                    <EmptyTitle>No networks found</EmptyTitle>
                    <EmptyDescription>
                      Create custom bridge networks to isolate containers.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              </TableCell>
            </TableRow>
          ) : (
            paginatedNetworks.map((net) => {
              const shortId = net.Id.substring(0, 12);
              const isBuiltin = net.Name === "bridge" || net.Name === "host" || net.Name === "none";
              const isSelected = selected.includes(net.Id);
              const subnet = net.IPAM?.Config?.[0]?.Subnet || "-";

              return (
                <TableRow key={net.Id} className={`group border-border/60 ${!isBuiltin ? 'cursor-pointer' : ''} ${isSelected ? "bg-primary/8 hover:bg-primary/12" : ""}`} onClick={(e) => toggleSelection(e, net.Id, isBuiltin)}>
                  <TableCell className="pl-3" onClick={(e) => toggleSelection(e, net.Id, isBuiltin)}>
                    <Checkbox checked={isSelected} className={isBuiltin ? "opacity-50" : "pointer-events-none"} disabled={isBuiltin} />
                  </TableCell>
                  <TableCell className="font-medium">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">{net.Name}</span>
                        {isBuiltin && <Badge variant="secondary" className="text-[10px] uppercase">Built-in</Badge>}
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-muted-foreground">{shortId}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground font-mono tabular-nums">
                    <span className="cursor-pointer hover:text-primary transition-colors" onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(subnet); toast.success("Subnet Copied!"); }} title="Copy Subnet">
                      {subnet}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {net.Driver}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {net.Scope}
                  </TableCell>
                  <TableCell>
                    {net.Attachable ? (
                      <Badge variant="success">Yes</Badge>
                    ) : (
                      <Badge variant="secondary">No</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right pr-3">
                    <div className="flex justify-end gap-1" onClick={e => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" className="text-muted-foreground">
                            <DotsThreeVertical />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuGroup>
                            <DropdownMenuItem onClick={() => copyId(net.Id)}>
                              <CopyIcon /> Copy ID
                            </DropdownMenuItem>
                            {subnet !== "-" && (
                              <DropdownMenuItem onClick={async () => {
                                await navigator.clipboard.writeText(subnet);
                                toast.success("Subnet copied!");
                              }}>
                                <NetworkIcon /> Copy Subnet
                              </DropdownMenuItem>
                            )}
                            {!isBuiltin && (
                              <DropdownMenuItem variant="destructive" onClick={() => setNetworkToDelete(net.Id)}>
                                <TrashIcon /> Delete network
                              </DropdownMenuItem>
                            )}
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
      
      {networks.length > 0 && (
        <DataTablePagination
          currentPage={safeCurrentPage}
          totalPages={totalPages}
          pageSize={pageSize}
          setPageSize={setPageSize}
          setCurrentPage={setCurrentPage}
        />
      )}

      <AlertDialog open={!!networkToDelete} onOpenChange={(open) => !open && setNetworkToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the network. Containers connected to this network may lose connectivity.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (networkToDelete) {
                  removeNetwork(networkToDelete);
                  setNetworkToDelete(null);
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
