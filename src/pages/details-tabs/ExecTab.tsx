import { useState, useRef, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PlayIcon, CopyIcon, TrashIcon } from "@phosphor-icons/react";
import { toast } from "sonner";

export function ExecTab({ containerId, isRunning }: { containerId: string; isRunning: boolean }) {
  const [command, setCommand] = useState("");
  const [history, setHistory] = useState<{ cmd: string; out: string; error?: boolean }[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Always auto-scroll terminal output viewport to the bottom
  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      const viewport = scrollAreaRef.current?.querySelector<HTMLElement>(
        '[data-slot="scroll-area-viewport"]'
      );
      if (viewport) {
        viewport.scrollTop = viewport.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [history, isLoading]);

  const runCommand = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!command.trim() || !isRunning || isLoading) return;

    const currentCmd = command;
    setCommand("");
    setIsLoading(true);

    try {
      const args = ["sh", "-c", currentCmd];
      const output = await invoke<string>("exec_command", { id: containerId, cmd: args });
      setHistory((prev) => [...prev, { cmd: currentCmd, out: output }]);
    } catch (error) {
      setHistory((prev) => [...prev, { cmd: currentCmd, out: String(error), error: true }]);
    } finally {
      setIsLoading(false);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  const copyHistory = async () => {
    try {
      const text = history.map((h) => `$ ${h.cmd}\n${h.out}`).join("\n\n");
      await navigator.clipboard.writeText(text);
      toast.success("Execution history copied to clipboard!");
    } catch {
      toast.error("Failed to copy history");
    }
  };

  if (!isRunning) {
    return (
      <div className="flex h-full w-full min-h-0 items-center justify-center bg-zinc-950 text-neutral-500">
        Container is not running. Exec is unavailable.
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full w-full min-h-0 overflow-hidden bg-zinc-950 relative font-mono text-[13px]">
      {/* Toolbar */}
      <div className="shrink-0 flex items-center justify-end gap-2 p-2 border-b border-border/10 bg-zinc-900/50">
        <Button
          variant="outline"
          size="sm"
          className="h-8 text-xs bg-zinc-900 border-zinc-800 text-neutral-300 hover:bg-zinc-800 hover:text-white gap-1"
          onClick={copyHistory}
          disabled={history.length === 0}
        >
          <CopyIcon className="h-3.5 w-3.5" /> Copy History
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-8 w-8 p-0 bg-zinc-900 border-zinc-800 text-neutral-300 hover:bg-zinc-800 hover:text-white"
          onClick={() => setHistory([])}
          disabled={history.length === 0}
          title="Clear terminal output"
        >
          <TrashIcon className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Terminal Output Viewport */}
      <ScrollArea
        ref={scrollAreaRef}
        className="flex-1 min-h-0 w-full [&>[data-slot=scroll-area-viewport]>div]:!block"
      >
        <div className="p-4 space-y-4 select-text">
          {history.length === 0 && (
            <div className="text-neutral-500 italic">
              Type a command to execute it inside the container using `sh -c`. This is a non-interactive shell.
            </div>
          )}
          {history.map((entry, i) => (
            <div key={i} className="leading-relaxed">
              <div className="text-blue-400 font-semibold break-all">$ {entry.cmd}</div>
              <pre
                className={`whitespace-pre-wrap break-all mt-1 ${
                  entry.error ? "text-red-400" : "text-neutral-300"
                }`}
              >
                {entry.out || "\n"}
              </pre>
            </div>
          ))}
          {isLoading && <div className="text-yellow-400 animate-pulse">Executing...</div>}
        </div>
      </ScrollArea>

      {/* Pinned Command Input Bar */}
      <div className="shrink-0 p-3 border-t border-border/10 bg-zinc-900/80">
        <form onSubmit={runCommand} className="flex items-center gap-2">
          <span className="text-blue-400 font-bold pl-2">$</span>
          <Input
            ref={inputRef}
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="ls -la /"
            className="flex-1 bg-zinc-950 border-zinc-800 text-neutral-200 placeholder:text-neutral-600 focus-visible:ring-1 focus-visible:ring-primary h-9 font-mono text-[13px]"
            disabled={isLoading}
            autoFocus
          />
          <Button
            type="submit"
            size="sm"
            className="bg-blue-600 hover:bg-blue-500 text-white shrink-0"
            disabled={isLoading || !command.trim()}
          >
            <PlayIcon className="h-4 w-4" weight="fill" />
          </Button>
        </form>
      </div>
    </div>
  );
}
