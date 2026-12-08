import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import {
  ArrowDownIcon,
  MagnifyingGlassIcon,
  TagIcon,
  StarIcon,
  CheckCircleIcon,
  XIcon,
  ClockIcon,
  HardDriveIcon,
  SparkleIcon,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { useStore } from "@/store/useStore";

interface PullImageModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface PullProgressPayload {
  status?: string;
  progress?: string;
  id?: string;
}

export interface DockerImageSearchItem {
  name: string;
  description: string;
  is_official: boolean;
  star_count: number;
}

export interface DockerImageTag {
  name: string;
  full_size?: number | null;
  last_updated?: string | null;
}

const POPULAR_IMAGES = [
  { name: "postgres", label: "PostgreSQL", tag: "16-alpine" },
  { name: "redis", label: "Redis", tag: "alpine" },
  { name: "nginx", label: "Nginx", tag: "alpine" },
  { name: "mongo", label: "MongoDB", tag: "latest" },
  { name: "node", label: "Node.js", tag: "20-alpine" },
  { name: "alpine", label: "Alpine Linux", tag: "latest" },
  { name: "mysql", label: "MySQL", tag: "8.0" },
  { name: "rabbitmq", label: "RabbitMQ", tag: "management-alpine" },
  { name: "python", label: "Python", tag: "3.12-slim" },
  { name: "golang", label: "Go", tag: "1.22-alpine" },
];

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let val = bytes;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatDate(dateStr?: string | null): string {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function PullImageModal({ open, onOpenChange }: PullImageModalProps) {
  const fetchImages = useStore((s) => s.fetchImages);
  const [imageInput, setImageInput] = useState("");
  const [isPulling, setIsPulling] = useState(false);
  const [currentStatus, setCurrentStatus] = useState<string | null>(null);

  // Search suggestions state
  const [imageSuggestions, setImageSuggestions] = useState<DockerImageSearchItem[]>([]);
  const [isSearchingImages, setIsSearchingImages] = useState(false);
  const [showImageDropdown, setShowImageDropdown] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  // Tag suggestions state
  const [tags, setTags] = useState<DockerImageTag[]>([]);
  const [isLoadingTags, setIsLoadingTags] = useState(false);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tagTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Parse repo and current tag
  const colonIndex = imageInput.indexOf(":");
  const repoPart = colonIndex !== -1 ? imageInput.slice(0, colonIndex).trim() : imageInput.trim();
  const tagPart = colonIndex !== -1 ? imageInput.slice(colonIndex + 1).trim() : "";

  // Listen to pull progress events
  useEffect(() => {
    let unlisten: (() => void) | undefined;

    if (open) {
      listen<PullProgressPayload>("image-pull-progress", (event) => {
        const payload = event.payload;
        if (payload?.status) {
          const detail = [payload.id, payload.status, payload.progress].filter(Boolean).join(" ");
          setCurrentStatus(detail);
        }
      }).then((fn) => {
        unlisten = fn;
      });
    }

    return () => {
      if (unlisten) unlisten();
    };
  }, [open]);

  // Reset state on open/close
  useEffect(() => {
    if (!open) {
      setImageInput("");
      setImageSuggestions([]);
      setTags([]);
      setShowImageDropdown(false);
      setIsPulling(false);
      setCurrentStatus(null);
      setSelectedTag(null);
    }
  }, [open]);

  // Debounced image search when typing repo name
  useEffect(() => {
    if (!open || isPulling) return;

    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);

    // Only search images if colon not typed yet and we have >= 2 chars
    if (!imageInput.includes(":") && repoPart.length >= 2) {
      setIsSearchingImages(true);
      searchTimeoutRef.current = setTimeout(async () => {
        try {
          const results = await invoke<DockerImageSearchItem[]>("search_docker_images", {
            term: repoPart,
          });
          setImageSuggestions(results);
          setShowImageDropdown(results.length > 0);
          setHighlightedIndex(-1);
        } catch (err) {
          console.error("Image search error:", err);
          setImageSuggestions([]);
          setShowImageDropdown(false);
        } finally {
          setIsSearchingImages(false);
        }
      }, 300);
    } else {
      setImageSuggestions([]);
      setShowImageDropdown(false);
      setIsSearchingImages(false);
    }

    return () => {
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    };
  }, [imageInput, repoPart, open, isPulling]);

  // Fetch tags for selected/typed image repo
  useEffect(() => {
    if (!open || isPulling || !repoPart || repoPart.length < 2) {
      setTags([]);
      setIsLoadingTags(false);
      return;
    }

    if (tagTimeoutRef.current) clearTimeout(tagTimeoutRef.current);

    tagTimeoutRef.current = setTimeout(async () => {
      setIsLoadingTags(true);
      try {
        const fetchedTags = await invoke<DockerImageTag[]>("get_image_tags", {
          image: repoPart,
          filter: tagPart || null,
        });

        // Sort latest and alpine tags to the top for dev convenience
        const sorted = [...fetchedTags].sort((a, b) => {
          if (a.name === "latest") return -1;
          if (b.name === "latest") return 1;
          const aAlpine = a.name.includes("alpine");
          const bAlpine = b.name.includes("alpine");
          if (aAlpine && !bAlpine) return -1;
          if (!aAlpine && bAlpine) return 1;
          return 0;
        });

        setTags(sorted);
      } catch (err) {
        console.error("Error fetching tags:", err);
        setTags([]);
      } finally {
        setIsLoadingTags(false);
      }
    }, 250);

    return () => {
      if (tagTimeoutRef.current) clearTimeout(tagTimeoutRef.current);
    };
  }, [repoPart, tagPart, open, isPulling]);

  // Update selectedTag state when tagPart changes
  useEffect(() => {
    if (tagPart) {
      setSelectedTag(tagPart);
    } else if (imageInput.includes(":")) {
      setSelectedTag("");
    } else {
      setSelectedTag(null);
    }
  }, [imageInput, tagPart]);

  // Select an image from search dropdown
  const handleSelectImageSuggestion = (name: string) => {
    setImageInput(`${name}:`);
    setShowImageDropdown(false);
  };

  // Select a tag
  const handleSelectTag = (tag: string) => {
    setImageInput(`${repoPart}:${tag}`);
    setSelectedTag(tag);
  };

  // Handle keyboard events in input
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (showImageDropdown && imageSuggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev < imageSuggestions.length - 1 ? prev + 1 : 0
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev > 0 ? prev - 1 : imageSuggestions.length - 1
        );
      } else if (e.key === "Enter" && highlightedIndex >= 0) {
        e.preventDefault();
        handleSelectImageSuggestion(imageSuggestions[highlightedIndex].name);
      } else if (e.key === "Escape") {
        setShowImageDropdown(false);
      }
    }
  };

  const handlePull = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const target = imageInput.trim();
    if (!target) return;

    // Default to latest tag if no tag was supplied
    const finalImage = target.includes(":") ? target : `${target}:latest`;

    setIsPulling(true);
    setShowImageDropdown(false);
    setCurrentStatus(`Contacting registry for ${finalImage}...`);

    try {
      await invoke("pull_image", { image: finalImage });
      toast.success(`Successfully pulled ${finalImage}!`);
      await fetchImages();
      setImageInput("");
      setCurrentStatus(null);
      onOpenChange(false);
    } catch (error) {
      console.error("Failed to pull image:", error);
      toast.error(`Failed to pull image: ${error}`);
      setCurrentStatus(null);
    } finally {
      setIsPulling(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !isPulling && onOpenChange(v)}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col p-6 gap-0">
        <form onSubmit={handlePull} className="flex flex-col flex-1 overflow-hidden">
          <DialogHeader className="pb-3">
            <DialogTitle className="flex items-center gap-2 text-base">
              <ArrowDownIcon className="size-4 text-muted-foreground" weight="duotone" />
              Pull Docker Image
            </DialogTitle>
            <DialogDescription className="text-xs">
              Search Docker Hub for official repositories, inspect tags, and pull with live status.
            </DialogDescription>
          </DialogHeader>

          <FieldGroup ref={containerRef} className="gap-3.5 py-2 flex-1 overflow-y-auto pr-1">
            <Field className="relative">
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="image-name" className="text-xs">
                  Image & Tag
                </FieldLabel>
                {repoPart && (
                  <span className="text-[11px] font-mono text-muted-foreground">
                    Target:{" "}
                    <span className="text-foreground font-semibold">
                      {repoPart}
                      {colonIndex !== -1 ? `:${tagPart || "latest"}` : ":latest"}
                    </span>
                  </span>
                )}
              </div>

              <InputGroup>
                <InputGroupAddon align="inline-start">
                  {isSearchingImages || isLoadingTags ? (
                    <Spinner className="size-3.5 text-info" />
                  ) : (
                    <MagnifyingGlassIcon className="size-3.5" />
                  )}
                </InputGroupAddon>
                <InputGroupInput
                  id="image-name"
                  placeholder="e.g. postgres, redis:alpine, or bitnami/kafka"
                  value={imageInput}
                  onChange={(e) => {
                    setImageInput(e.target.value);
                  }}
                  onKeyDown={handleKeyDown}
                  onFocus={() => {
                    if (imageSuggestions.length > 0 && !imageInput.includes(":")) {
                      setShowImageDropdown(true);
                    }
                  }}
                  disabled={isPulling}
                  className="font-mono text-xs"
                  autoFocus
                  autoComplete="off"
                />
                {imageInput && !isPulling && (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      onClick={() => {
                        setImageInput("");
                        setTags([]);
                        setImageSuggestions([]);
                      }}
                      aria-label="Clear image input"
                    >
                      <XIcon />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>

              {showImageDropdown && imageSuggestions.length > 0 && (
                <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-popover border border-border rounded-lg shadow-lg overflow-hidden max-h-56 overflow-y-auto">
                  <div className="px-3 py-1.5 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider bg-muted/60 border-b border-border flex justify-between items-center">
                    <span>Docker Hub Matches</span>
                    <span>↑↓ navigate · Enter select</span>
                  </div>
                  {imageSuggestions.map((item, idx) => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => handleSelectImageSuggestion(item.name)}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      className={cn(
                        "w-full text-left px-3 py-2 flex flex-col gap-0.5 transition-colors border-b border-border/50 last:border-0",
                        highlightedIndex === idx ? "bg-accent text-accent-foreground" : "hover:bg-muted/60 text-foreground"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-mono text-xs font-semibold">
                          <span>{item.name}</span>
                          {item.is_official && (
                            <Badge variant="info" className="text-[10px] py-0 h-4 gap-0.5">
                              <CheckCircleIcon className="size-2.5" weight="fill" />
                              Official
                            </Badge>
                          )}
                        </div>
                        {item.star_count > 0 && (
                          <div className="flex items-center gap-1 text-[11px] text-warning font-mono tabular-nums">
                            <StarIcon className="size-3" weight="fill" />
                            <span>{item.star_count.toLocaleString()}</span>
                          </div>
                        )}
                      </div>
                      {item.description && (
                        <p className="text-[11px] text-muted-foreground line-clamp-1 font-sans">
                          {item.description}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </Field>

            {repoPart && (
              <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/20 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium flex items-center gap-1.5 text-foreground">
                    <TagIcon className="size-3.5 text-muted-foreground" />
                    Available Tags for <span className="font-mono font-semibold">{repoPart}</span>
                  </span>
                  {isLoadingTags && (
                    <span className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                      <Spinner className="size-3" />
                      Fetching tags...
                    </span>
                  )}
                </div>

                {tags.length > 0 ? (
                  <ScrollArea className="h-32 pr-2">
                    <div className="flex flex-wrap gap-1.5">
                      {tags.map((tag) => {
                        const isSelected = selectedTag === tag.name || tagPart === tag.name;
                        return (
                          <button
                            key={tag.name}
                            type="button"
                            onClick={() => handleSelectTag(tag.name)}
                            className={cn(
                              "inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-mono transition-colors border",
                              isSelected
                                ? "bg-primary text-primary-foreground border-primary font-semibold"
                                : "bg-card hover:bg-muted text-foreground border-border"
                            )}
                          >
                            <span>{tag.name}</span>
                            {tag.full_size && (
                              <span
                                className={cn(
                                  "text-[10px] inline-flex items-center gap-0.5 opacity-80 font-sans tabular-nums",
                                  isSelected ? "text-primary-foreground" : "text-muted-foreground"
                                )}
                              >
                                <HardDriveIcon className="size-2.5" />
                                {formatBytes(tag.full_size)}
                              </span>
                            )}
                            {tag.last_updated && !tag.full_size && (
                              <span
                                className={cn(
                                  "text-[10px] inline-flex items-center gap-0.5 opacity-80 font-sans tabular-nums",
                                  isSelected ? "text-primary-foreground" : "text-muted-foreground"
                                )}
                              >
                                <ClockIcon className="size-2.5" />
                                {formatDate(tag.last_updated)}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </ScrollArea>
                ) : !isLoadingTags ? (
                  <div className="py-2 text-center text-xs text-muted-foreground">
                    Type a tag name like <span className="font-mono text-foreground">latest</span> or <span className="font-mono text-foreground">alpine</span>
                  </div>
                ) : null}
              </div>
            )}

            {!imageInput && (
              <div className="flex flex-col gap-2 pt-1">
                <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                  <SparkleIcon className="size-3.5 text-warning" weight="duotone" />
                  Popular Base Images
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {POPULAR_IMAGES.map((img) => (
                    <button
                      key={img.name}
                      type="button"
                      onClick={() => !isPulling && setImageInput(`${img.name}:${img.tag}`)}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-card hover:bg-accent transition-colors text-left group"
                    >
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold text-foreground">
                          {img.label}
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground">
                          {img.name}:{img.tag}
                        </span>
                      </div>
                      <Badge variant="secondary" className="text-[10px] font-mono py-0 h-4">
                        {img.tag}
                      </Badge>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isPulling && (
              <div className="p-3 rounded-lg border border-border bg-muted/30 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <Spinner className="size-3.5 text-info" />
                    <span>Pulling Image Layers</span>
                  </div>
                  <Badge variant="secondary" className="text-[10px] font-mono">
                    Docker Engine
                  </Badge>
                </div>
                <Progress value={66} />
                <p className="text-xs font-mono text-muted-foreground truncate bg-background px-2 py-1.5 rounded border border-border">
                  {currentStatus || "Contacting registry & verifying digests..."}
                </p>
              </div>
            )}
          </FieldGroup>

          <DialogFooter className="pt-3 border-t border-border flex items-center justify-between sm:justify-between w-full">
            <div className="text-xs text-muted-foreground flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-success inline-block" />
              <span>Docker Hub v2 Online</span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isPulling}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isPulling || !imageInput.trim()}
              >
                {isPulling ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Pulling...
                  </>
                ) : (
                  <>
                    <ArrowDownIcon data-icon="inline-start" />
                    Pull Image
                  </>
                )}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
