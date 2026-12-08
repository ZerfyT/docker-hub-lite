import { useState, useMemo } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
    <div className="flex flex-col h-full w-full min-h-0 overflow-hidden bg-zinc-950 relative">
      {/* Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 p-2.5 border-b border-border/10 bg-zinc-900/60">
        <div className="relative w-64 max-w-full">
          <MagnifyingGlassIcon className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            className="pl-8 pr-7 h-8 text-xs bg-zinc-900 border-zinc-800 text-neutral-200 placeholder:text-neutral-500 focus-visible:ring-1 focus-visible:ring-primary focus-visible:ring-offset-0 font-mono"
            placeholder="Filter inspect data..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-2.5 text-neutral-500 hover:text-neutral-200"
            >
              <XIcon className="h-3 w-3" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs bg-zinc-900 border-zinc-800 text-neutral-300 hover:bg-zinc-800 hover:text-white gap-1"
            onClick={copyData}
            disabled={!jsonString}
          >
            <CopyIcon className="h-3.5 w-3.5" /> Copy All
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs bg-zinc-900 border-zinc-800 text-neutral-300 hover:bg-zinc-800 hover:text-white gap-1"
            onClick={exportJson}
            disabled={!jsonString}
            title="Export inspect JSON as file"
          >
            <DownloadSimpleIcon className="h-3.5 w-3.5" /> Export
          </Button>
        </div>
      </div>

      <ScrollArea className="flex-1 min-h-0 w-full [&>[data-slot=scroll-area-viewport]>div]:!block">
        <div className="p-4 font-mono text-[13px] leading-relaxed whitespace-pre-wrap break-words text-blue-300 select-text">
          {filteredLines.length === 0 ? (
            <div className="text-neutral-500 italic">No matches found.</div>
          ) : (
            filteredLines.map((line, index) => (
              <div key={index} className="mb-0.5 hover:bg-white/5 px-1 rounded">
                {highlightSearchMatch(line, trimmedQuery)}
              </div>
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
