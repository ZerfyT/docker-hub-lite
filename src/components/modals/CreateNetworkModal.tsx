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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { NetworkIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { useStore } from "@/store/useStore";

interface CreateNetworkModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateNetworkModal({ open, onOpenChange }: CreateNetworkModalProps) {
  const fetchNetworks = useStore((s) => s.fetchNetworks);
  const [name, setName] = useState("");
  const [driver, setDriver] = useState("bridge");
  const [loading, setLoading] = useState(false);

  const handleCreate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!name.trim()) return;

    setLoading(true);
    try {
      await invoke("create_network", {
        name: name.trim(),
        driver: driver.trim() || "bridge",
      });
      toast.success(`Network "${name}" created!`);
      await fetchNetworks();
      setName("");
      onOpenChange(false);
    } catch (error) {
      console.error("Failed to create network:", error);
      toast.error(`Failed to create network: ${error}`);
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
              <NetworkIcon className="size-4 text-muted-foreground" weight="duotone" />
              Create Docker Network
            </DialogTitle>
            <DialogDescription className="text-xs">
              Create an isolated network to connect your containers.
            </DialogDescription>
          </DialogHeader>

          <FieldGroup className="py-4">
            <Field>
              <FieldLabel htmlFor="net-name">Network Name</FieldLabel>
              <Input
                id="net-name"
                placeholder="e.g. backend-net or custom-bridge"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={loading}
                autoFocus
                required
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="net-driver">Driver</FieldLabel>
              <Select value={driver} onValueChange={setDriver} disabled={loading}>
                <SelectTrigger id="net-driver">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="bridge">bridge (Standard local bridge)</SelectItem>
                    <SelectItem value="host">host (Use host network directly)</SelectItem>
                    <SelectItem value="overlay">overlay (Multi-host overlay)</SelectItem>
                    <SelectItem value="macvlan">macvlan (Assign MAC address)</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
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
              {loading ? "Creating..." : "Create Network"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
