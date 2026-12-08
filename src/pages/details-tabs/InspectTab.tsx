import { useState, useMemo } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { MagnifyingGlassIcon, CopyIcon, DownloadSimpleIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { buildExportTimestamp, exportTextFile, sanitizeFilenamePart } from "@/lib/exportFile";
import { highlightSearchMatch } from "@/lib/logUtils";

interface InspectTabProps {
  inspectData: any;
  containerName?: string;
}

export function InspectTab({ inspectData, containerName }: InspectTabProps) {
  const [searchQuery, setSearchQuery] = useState("");

  const jsonString = useMemo(() => JSON.stringify(inspectData, null, 2) || "", [inspectData]);
  const lines = useMemo(() => jsonString.split("\n"), [jsonString]);
  const trimmedQuery = searchQuery.trim();

  const copyData = async () => {
    try {
      await navigator.clipboard.writeText(jsonString);
      toast.success("Inspect data copied to clipboard!");
    } catch {
      toast.error("Failed to copy inspect data");
    }
  };

  const exportJson = async () => {
    if (!jsonString) return;

    const rawName = containerName || inspectData?.Name?.replace(/^\//, "") || inspectData?.Id?.substring(0, 12) || "container";
    const safeName = sanitizeFilenamePart(rawName);
    const defaultFilename = `${safeName}-inspect-${buildExportTimestamp()}.json`;

    try {
      const savedTarget = await exportTextFile({
        content: jsonString + "\n",
        defaultFilename,
        filters: [
          { name: "JSON File", extensions: ["json"] },
          { name: "All Files", extensions: ["*"] },
        ],
        mimeType: "application/json;charset=utf-8",
      });
      if (savedTarget) {
        toast.success(`Exported inspect JSON to ${savedTarget}`);
      }
    } catch (error) {
      toast.error(`Failed to export JSON: ${error}`);
    }
  };

  const filteredLines = useMemo(() => {
    if (!trimmedQuery) return lines;
    const q = trimmedQuery.toLowerCase();
    return lines.filter((line) => line.toLowerCase().includes(q));
  }, [lines, trimmedQuery]);

  return (
    <div className="flex flex-col h-full w-full min-h-0 overflow-hidden bg-terminal text-terminal-foreground relative">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-border bg-card">
        <InputGroup className="w-64 max-w-full h-7 bg-background">
          <InputGroupAddon align="inline-start">
            <MagnifyingGlassIcon className="size-3.5" />
          </InputGroupAddon>
          <InputGroupInput
            className="h-7 text-xs font-mono"
            placeholder="Filter inspect data..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                onClick={() => setSearchQuery("")}
                aria-label="Clear filter"
              >
                <XIcon />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>

        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={copyData}
            disabled={!jsonString}
          >
            <CopyIcon data-icon="inline-start" /> Copy All
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={exportJson}
            disabled={!jsonString}
            title="Export inspect JSON as file"
          >
            <DownloadSimpleIcon data-icon="inline-start" /> Export
          </Button>
        </div>
      </div>

      <ScrollArea className="flex-1 min-h-0 w-full [&>[data-slot=scroll-area-viewport]>div]:!block">
        <div className="p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words text-terminal-foreground select-text">
          {filteredLines.length === 0 ? (
            <div className="text-terminal-muted italic">No matches found.</div>
          ) : (
            filteredLines.map((line, index) => (
              <div key={index} className="mb-0.5 hover:bg-muted/60 px-1.5 rounded-sm">
                {highlightSearchMatch(line, trimmedQuery)}
              </div>
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
