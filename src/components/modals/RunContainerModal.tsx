import { useState, useEffect, useMemo, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PlayIcon, PlusIcon, TrashIcon, CaretDownIcon, CubeIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useStore } from "@/store/useStore";
import { ScrollArea } from "@/components/ui/scroll-area";

interface RunContainerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultImage?: string;
}

interface PortRow {
  hostPort: string;
  containerPort: string;
  protocol: "tcp" | "udp";
}

interface EnvRow {
  key: string;
  value: string;
}

interface VolumeRow {
  hostPath: string;
  containerPath: string;
}

export function RunContainerModal({
  open,
  onOpenChange,
  defaultImage = "",
}: RunContainerModalProps) {
  const images = useStore((s) => s.images);
  const fetchContainers = useStore((s) => s.fetchContainers);
  const fetchImages = useStore((s) => s.fetchImages);
  const [image, setImage] = useState(defaultImage);
  const [name, setName] = useState("");
  const [restartPolicy, setRestartPolicy] = useState("unless-stopped");
  const [ports, setPorts] = useState<PortRow[]>([]);
  const [envVars, setEnvVars] = useState<EnvRow[]>([]);
  const [volumes, setVolumes] = useState<VolumeRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [showImageDropdown, setShowImageDropdown] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const imagePickerRef = useRef<HTMLDivElement>(null);

  const localImageTags = useMemo(() => {
    const tags: string[] = [];
    for (const img of images) {
      for (const tag of img.RepoTags || []) {
        if (tag && !tag.includes("<none>") && !tags.includes(tag)) {
          tags.push(tag);
        }
      }
    }
    return tags;
  }, [images]);

  const filteredImageTags = useMemo(() => {
    const q = image.trim().toLowerCase();
    if (!q) return localImageTags;
    return localImageTags.filter((tag) => tag.toLowerCase().includes(q));
  }, [localImageTags, image]);

  // Sync defaultImage and keep dropdown closed whenever modal opens/closes
  useEffect(() => {
    if (open) {
      setImage(defaultImage || "");
      setShowImageDropdown(false);
      setHighlightedIndex(-1);
    } else {
      setShowImageDropdown(false);
      setHighlightedIndex(-1);
    }
  }, [open, defaultImage]);

  // Close image dropdown on outside click
  useEffect(() => {
    if (!showImageDropdown) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (imagePickerRef.current && !imagePickerRef.current.contains(e.target as Node)) {
        setShowImageDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showImageDropdown]);

  const handleImageKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showImageDropdown || filteredImageTags.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev < filteredImageTags.length - 1 ? prev + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : filteredImageTags.length - 1));
    } else if (e.key === "Enter" && highlightedIndex >= 0) {
      e.preventDefault();
      setImage(filteredImageTags[highlightedIndex]);
      setShowImageDropdown(false);
      setHighlightedIndex(-1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setShowImageDropdown(false);
    }
  };

  const addPort = () => {
    setPorts((prev) => [...prev, { hostPort: "", containerPort: "", protocol: "tcp" }]);
  };

  const removePort = (index: number) => {
    setPorts((prev) => prev.filter((_, i) => i !== index));
  };

  const updatePort = (index: number, field: keyof PortRow, value: string) => {
    setPorts((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    );
  };

  const addEnv = () => {
    setEnvVars((prev) => [...prev, { key: "", value: "" }]);
  };

  const removeEnv = (index: number) => {
    setEnvVars((prev) => prev.filter((_, i) => i !== index));
  };

  const updateEnv = (index: number, field: keyof EnvRow, value: string) => {
    setEnvVars((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    );
  };

  const addVolume = () => {
    setVolumes((prev) => [...prev, { hostPath: "", containerPath: "" }]);
  };

  const removeVolume = (index: number) => {
    setVolumes((prev) => prev.filter((_, i) => i !== index));
  };

  const updateVolume = (index: number, field: keyof VolumeRow, value: string) => {
    setVolumes((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    );
  };

  const handleRun = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!image.trim()) {
      toast.error("Please enter or select an image");
      return;
    }

    setLoading(true);

    try {
      const validPorts = ports
        .filter((p) => p.hostPort && p.containerPort)
        .map((p) => ({
          host_port: parseInt(p.hostPort, 10),
          container_port: parseInt(p.containerPort, 10),
          protocol: p.protocol,
        }));

      const validEnv = envVars
        .filter((e) => e.key.trim())
        .map((e) => `${e.key.trim()}=${e.value}`);

      const validVolumes = volumes
        .filter((v) => v.hostPath && v.containerPath)
        .map((v) => `${v.hostPath}:${v.containerPath}:rw`);

      const containerId = await invoke<string>("create_and_start_container", {
        args: {
          name: name.trim() || null,
          image: image.trim(),
          ports: validPorts.length ? validPorts : null,
          env: validEnv.length ? validEnv : null,
          volumes: validVolumes.length ? validVolumes : null,
          restart_policy: restartPolicy,
        },
      });

      toast.success(`Container started: ${containerId.substring(0, 12)}`);
      await fetchContainers();
      await fetchImages();
      onOpenChange(false);
      // Reset form
      setName("");
      setPorts([]);
      setEnvVars([]);
      setVolumes([]);
    } catch (error) {
      console.error("Failed to run container:", error);
      toast.error(`Error launching container: ${error}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !loading && onOpenChange(v)}>
      <DialogContent className="sm:max-w-[620px] max-h-[85vh] flex flex-col p-0 overflow-hidden">
        <form onSubmit={handleRun} className="flex flex-col h-full overflow-hidden">
          <DialogHeader className="p-5 pb-2">
            <DialogTitle className="flex items-center gap-2 text-base">
              <PlayIcon className="size-4 text-muted-foreground" weight="fill" />
              Run New Container
            </DialogTitle>
            <DialogDescription className="text-xs">
              Configure and start a new container from a local or remote image.
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="flex-1 px-5 py-2 overflow-y-auto max-h-[60vh]">
            <FieldGroup className="gap-4 pb-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Field className="relative" ref={imagePickerRef}>
                  <FieldLabel htmlFor="image">Image Name</FieldLabel>
                  <div className="relative flex items-center">
                    <Input
                      id="image"
                      placeholder="e.g. redis:alpine, nginx"
                      value={image}
                      onChange={(e) => {
                        setImage(e.target.value);
                        setHighlightedIndex(-1);
                        if (localImageTags.length > 0) setShowImageDropdown(true);
                      }}
                      onClick={() => {
                        if (localImageTags.length > 0) setShowImageDropdown(true);
                      }}
                      onKeyDown={handleImageKeyDown}
                      autoComplete="off"
                      className={localImageTags.length > 0 ? "pr-8 font-mono text-xs" : "font-mono text-xs"}
                      required
                    />
                    {localImageTags.length > 0 && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => setShowImageDropdown((prev) => !prev)}
                        className="absolute right-2 text-muted-foreground hover:text-foreground p-0.5 rounded transition-colors"
                        title="Choose local image"
                        aria-label="Toggle local images list"
                      >
                        <CaretDownIcon
                          className={cn(
                            "size-3.5 transition-transform duration-150",
                            showImageDropdown && "rotate-180"
                          )}
                        />
                      </button>
                    )}
                  </div>

                  {showImageDropdown && filteredImageTags.length > 0 && (
                    <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-popover border border-border rounded-lg shadow-lg overflow-hidden max-h-52 overflow-y-auto">
                      <div className="px-2.5 py-1 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider bg-muted/60 border-b border-border">
                        Local Images ({filteredImageTags.length})
                      </div>
                      {filteredImageTags.map((tag, idx) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => {
                            setImage(tag);
                            setShowImageDropdown(false);
                            setHighlightedIndex(-1);
                          }}
                          onMouseEnter={() => setHighlightedIndex(idx)}
                          className={cn(
                            "w-full text-left px-2.5 py-1.5 text-xs font-mono flex items-center gap-2 transition-colors border-b border-border/50 last:border-0",
                            highlightedIndex === idx ? "bg-accent text-accent-foreground" : "hover:bg-muted/60 text-foreground"
                          )}
                        >
                          <CubeIcon className="size-3.5 text-muted-foreground shrink-0" />
                          <span className="truncate">{tag}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </Field>

                <Field>
                  <FieldLabel htmlFor="container-name">Container Name (Optional)</FieldLabel>
                  <Input
                    id="container-name"
                    placeholder="e.g. my-app-db"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
              </div>

              <Field>
                <FieldLabel>Restart Policy</FieldLabel>
                <Select value={restartPolicy} onValueChange={setRestartPolicy}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select restart policy" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="unless-stopped">Unless Stopped (Recommended)</SelectItem>
                      <SelectItem value="always">Always</SelectItem>
                      <SelectItem value="on-failure">On Failure</SelectItem>
                      <SelectItem value="no">Never (No restart)</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <div className="flex items-center justify-between">
                  <FieldLabel className="text-xs font-semibold">Port Forwarding</FieldLabel>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addPort}
                  >
                    <PlusIcon data-icon="inline-start" /> Add Port
                  </Button>
                </div>
                {ports.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">No ports exposed.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {ports.map((p, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <Input
                          placeholder="Host Port (e.g. 8080)"
                          type="number"
                          className="font-mono text-xs"
                          value={p.hostPort}
                          onChange={(e) => updatePort(i, "hostPort", e.target.value)}
                        />
                        <span className="text-muted-foreground">&rarr;</span>
                        <Input
                          placeholder="Container Port (e.g. 80)"
                          type="number"
                          className="font-mono text-xs"
                          value={p.containerPort}
                          onChange={(e) => updatePort(i, "containerPort", e.target.value)}
                        />
                        <Select
                          value={p.protocol}
                          onValueChange={(val: "tcp" | "udp") => updatePort(i, "protocol", val)}
                        >
                          <SelectTrigger className="w-24 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              <SelectItem value="tcp">TCP</SelectItem>
                              <SelectItem value="udp">UDP</SelectItem>
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground hover:text-destructive shrink-0"
                          onClick={() => removePort(i)}
                        >
                          <TrashIcon />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </Field>

              <Field>
                <div className="flex items-center justify-between">
                  <FieldLabel className="text-xs font-semibold">Environment Variables</FieldLabel>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addEnv}
                  >
                    <PlusIcon data-icon="inline-start" /> Add Variable
                  </Button>
                </div>
                {envVars.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">No custom environment variables.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {envVars.map((env, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <Input
                          placeholder="KEY (e.g. POSTGRES_PASSWORD)"
                          className="font-mono text-xs"
                          value={env.key}
                          onChange={(e) => updateEnv(i, "key", e.target.value)}
                        />
                        <span className="text-muted-foreground">=</span>
                        <Input
                          placeholder="Value"
                          className="font-mono text-xs"
                          value={env.value}
                          onChange={(e) => updateEnv(i, "value", e.target.value)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground hover:text-destructive shrink-0"
                          onClick={() => removeEnv(i)}
                        >
                          <TrashIcon />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </Field>

              <Field>
                <div className="flex items-center justify-between">
                  <FieldLabel className="text-xs font-semibold">Volume / Bind Mounts</FieldLabel>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addVolume}
                  >
                    <PlusIcon data-icon="inline-start" /> Add Mount
                  </Button>
                </div>
                {volumes.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">No persistent volume mounts.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {volumes.map((vol, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <Input
                          placeholder="Host path or named volume"
                          className="font-mono text-xs"
                          value={vol.hostPath}
                          onChange={(e) => updateVolume(i, "hostPath", e.target.value)}
                        />
                        <span className="text-muted-foreground">&rarr;</span>
                        <Input
                          placeholder="Container path (e.g. /data)"
                          className="font-mono text-xs"
                          value={vol.containerPath}
                          onChange={(e) => updateVolume(i, "containerPath", e.target.value)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground hover:text-destructive shrink-0"
                          onClick={() => removeVolume(i)}
                        >
                          <TrashIcon />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </Field>
            </FieldGroup>
          </ScrollArea>

          <DialogFooter className="p-5 pt-3 border-t border-border bg-muted/20">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading || !image.trim()}>
              {loading && <Spinner data-icon="inline-start" />}
              {loading ? "Starting..." : "Run Container"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
