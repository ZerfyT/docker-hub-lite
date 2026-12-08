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
import { TrashIcon, DotsThreeVertical, CopyIcon, PlayIcon, HashIcon } from "@phosphor-icons/react";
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
import { ImageSummary } from "@/store/useStore";

interface ImageTableProps {
  images: ImageSummary[];
  onRefresh: () => void;
  selected?: string[];
  onSelectedChange?: (selected: string[]) => void;
  onRunImage?: (imageTag: string) => void;
}

export const ImageTable = memo(function ImageTable({ images, onRefresh, selected = [], onSelectedChange, onRunImage }: ImageTableProps) {
  const [imageToDelete, setImageToDelete] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const totalPages = Math.ceil(images.length / pageSize) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages) || 1;

  const paginatedImages = images.slice(
    (safeCurrentPage - 1) * pageSize,
    safeCurrentPage * pageSize
  );

  const removeImage = async (id: string) => {
    try {
      await invoke("remove_image", { id });
      toast.success("Image removed successfully");
      onRefresh();
    } catch (error) {
      toast.error(`Failed to remove image: ${error}`);
    }
  };

  const copyId = async (id: string) => {
    const shortId = id.replace("sha256:", "").substring(0, 12);
    await navigator.clipboard.writeText(shortId);
    toast.success("Image ID copied to clipboard!");
  };

  const formatSize = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const toggleAll = (checked: boolean) => {
    if (checked) {
      onSelectedChange?.(images.map(img => img.Id));
    } else {
      onSelectedChange?.([]);
    }
  };

  const toggleSelection = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (selected.includes(id)) {
      onSelectedChange?.(selected.filter(s => s !== id));
    } else {
      onSelectedChange?.([...selected, id]);
    }
  };

  const allSelected = images.length > 0 && selected.length === images.length;
  const someSelected = selected.length > 0 && selected.length < images.length;

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="Images list"
      className="rounded-lg border border-border bg-card overflow-x-auto text-xs focus-visible:ring-1 focus-visible:ring-primary focus-visible:outline-none"
    >
      <Table>
        <TableHeader className="bg-muted/60 sticky top-0 z-10">
          <TableRow className="border-border hover:bg-transparent">
            <TableHead className="w-[40px] text-center pl-3">
              <Checkbox
                checked={allSelected ? true : someSelected ? "indeterminate" : false}
                onCheckedChange={toggleAll}
                aria-label="Select all images"
              />
            </TableHead>
            <TableHead className="min-w-[200px]">Repository & Tag</TableHead>
            <TableHead className="min-w-[120px]">Image ID</TableHead>
            <TableHead className="min-w-[120px]">In Use</TableHead>
            <TableHead className="min-w-[100px]">Created</TableHead>
            <TableHead className="min-w-[100px]">Disk Size</TableHead>
            <TableHead className="text-right pr-3 min-w-[110px]">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {images.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={7} className="py-10">
                <Empty className="border-0 p-4">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <HashIcon />
                    </EmptyMedia>
                    <EmptyTitle>No Docker images found</EmptyTitle>
                    <EmptyDescription>
                      Pull an image from Docker Hub or build an image locally.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              </TableCell>
            </TableRow>
          ) : (
            paginatedImages.map((img) => {
              const primaryTag = img.RepoTags && img.RepoTags.length > 0 ? img.RepoTags[0] : "<none>:<none>";
              const [repo, tag] = primaryTag.split(":");
              const shortId = img.Id.replace("sha256:", "").substring(0, 12);
              const createdDate = new Date(img.Created * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
              const isSelected = selected.includes(img.Id);

              return (
                <TableRow
                  key={img.Id}
                  className={`group cursor-pointer border-border/60 ${
                    isSelected ? "bg-primary/8 hover:bg-primary/12" : ""
                  }`}
                  onClick={(e) => toggleSelection(e, img.Id)}
                >
                  <TableCell className="pl-3" onClick={(e) => toggleSelection(e, img.Id)}>
                    <Checkbox checked={isSelected} className="pointer-events-none" />
                  </TableCell>
                  <TableCell className="font-medium">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-foreground group-hover:text-primary transition-colors">
                          {repo}
                        </span>
                        {tag && (
                          <Badge variant="info" className="font-mono">
                            {tag}
                          </Badge>
                        )}
                      </div>
                      {img.RepoTags && img.RepoTags.length > 1 && (
                        <span className="text-[10px] text-muted-foreground tabular-nums">
                          +{img.RepoTags.length - 1} more tag(s)
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground font-mono text-xs tabular-nums">
                    <span
                      className="cursor-pointer hover:text-primary transition-colors hover:underline"
                      onClick={(e) => {
                        e.stopPropagation();
                        copyId(img.Id);
                      }}
                      title="Click to copy image ID"
                    >
                      {shortId}
                    </span>
                  </TableCell>
                  <TableCell>
                    {img.Containers > 0 ? (
                      <Badge variant="success" className="tabular-nums">
                        {img.Containers} active
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Unused
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">
                    {createdDate}
                  </TableCell>
                  <TableCell className="text-muted-foreground font-mono tabular-nums">
                    {formatSize(img.Size)}
                  </TableCell>
                  <TableCell className="text-right pr-3">
                    <div className="flex justify-end gap-1" onClick={e => e.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="text-primary hover:text-primary hover:bg-primary/10"
                        title="Run container with options"
                        onClick={() => onRunImage?.(img.RepoTags?.[0] && !img.RepoTags[0].includes("<none>") ? img.RepoTags[0] : img.Id)}
                      >
                        <PlayIcon weight="fill" />
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" className="text-muted-foreground">
                            <DotsThreeVertical />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuGroup>
                            <DropdownMenuItem onClick={() => onRunImage?.(img.RepoTags?.[0] && !img.RepoTags[0].includes("<none>") ? img.RepoTags[0] : img.Id)}>
                              <PlayIcon /> Run with Options...
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={async () => {
                              try {
                                await invoke("quick_run_image", { id: img.Id });
                                toast.success("Container launched successfully");
                                onRefresh();
                              } catch (e) {
                                toast.error(`Failed to quick run: ${e}`);
                              }
                            }}>
                              <PlayIcon /> Quick Run (headless)
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => copyId(img.Id)}>
                              <CopyIcon /> Copy ID
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={async () => {
                              await navigator.clipboard.writeText(img.Id);
                              toast.success("Full SHA256 digest copied!");
                            }}>
                              <HashIcon /> Copy Full Digest
                            </DropdownMenuItem>
                            <DropdownMenuItem variant="destructive" onClick={() => setImageToDelete(img.Id)}>
                              <TrashIcon /> Delete image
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

      {images.length > 0 && (
        <DataTablePagination
          currentPage={safeCurrentPage}
          totalPages={totalPages}
          pageSize={pageSize}
          setPageSize={setPageSize}
          setCurrentPage={setCurrentPage}
        />
      )}

      <AlertDialog open={!!imageToDelete} onOpenChange={(open) => !open && setImageToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the image. If containers are using this image, deletion may fail unless force is used.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (imageToDelete) {
                  removeImage(imageToDelete);
                  setImageToDelete(null);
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
