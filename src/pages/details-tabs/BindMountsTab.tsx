import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface Mount {
  Type: string;
  Source: string;
  Destination: string;
  Mode: string;
  RW: boolean;
  Propagation: string;
}

export function BindMountsTab({ mounts }: { mounts: Mount[] }) {
  if (!mounts || mounts.length === 0) {
    return (
      <div className="flex h-full items-center justify-center border-t border-border/50 bg-muted/10 text-muted-foreground">
        This container has no bind mounts.
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full w-full min-h-0 overflow-hidden bg-card">
      <ScrollArea className="flex-1 w-full h-full">
        <Table>
        <TableHeader className="bg-muted/60">
          <TableRow>
            <TableHead>Type</TableHead>
            <TableHead>Source (Host path)</TableHead>
            <TableHead>Destination (Container path)</TableHead>
            <TableHead>Mode</TableHead>
            <TableHead>Read/Write</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {mounts.map((m, i) => (
            <TableRow key={i}>
              <TableCell className="font-medium">{m.Type}</TableCell>
              <TableCell className="text-muted-foreground font-mono text-xs">{m.Source}</TableCell>
              <TableCell className="font-mono text-xs">{m.Destination}</TableCell>
              <TableCell className="font-mono text-xs">{m.Mode || "-"}</TableCell>
              <TableCell>{m.RW ? "Yes" : "No"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </ScrollArea>
    </div>
  );
}
