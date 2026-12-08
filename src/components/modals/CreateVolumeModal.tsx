import { useState } from "react";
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
import { HardDrivesIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { useStore } from "@/store/useStore";

interface CreateVolumeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateVolumeModal({ open, onOpenChange }: CreateVolumeModalProps) {
  const fetchVolumes = useStore((s) => s.fetchVolumes);
  const [name, setName] = useState("");
  const [driver, setDriver] = useState("local");
  const [loading, setLoading] = useState(false);

  const handleCreate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!name.trim()) return;

    setLoading(true);
    try {
      await invoke("create_volume", {
        name: name.trim(),
        driver: driver.trim() || "local",
      });
      toast.success(`Volume "${name}" created!`);
      await fetchVolumes();
      setName("");
      onOpenChange(false);
    } catch (error) {
      console.error("Failed to create volume:", error);
      toast.error(`Failed to create volume: ${error}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !loading && onOpenChange(v)}>
      <DialogContent className="sm:max-w-[420px]">
        <form onSubmit={handleCreate}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <HardDrivesIcon className="size-4 text-muted-foreground" weight="duotone" />
              Create Docker Volume
            </DialogTitle>
            <DialogDescription className="text-xs">
              Create a new persistent volume for container storage.
            </DialogDescription>
          </DialogHeader>

          <FieldGroup className="py-4">
            <Field>
              <FieldLabel htmlFor="vol-name">Volume Name</FieldLabel>
              <Input
                id="vol-name"
                placeholder="e.g. postgres_data or app_cache"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={loading}
                autoFocus
                required
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="vol-driver">Driver</FieldLabel>
              <Input
                id="vol-driver"
                value={driver}
                onChange={(e) => setDriver(e.target.value)}
                disabled={loading}
                placeholder="local"
              />
            </Field>
          </FieldGroup>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading || !name.trim()}>
              {loading && <Spinner data-icon="inline-start" />}
              {loading ? "Creating..." : "Create Volume"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
