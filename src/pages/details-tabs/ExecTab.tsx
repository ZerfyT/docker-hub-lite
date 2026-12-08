import { useState, useRef, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { PlayIcon, CopyIcon, TrashIcon, TerminalWindowIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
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
      <div className="flex h-full w-full min-h-0 items-center justify-center bg-terminal p-6">
        <Empty className="border-0">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TerminalWindowIcon />
            </EmptyMedia>
            <EmptyTitle>Exec Unavailable</EmptyTitle>
            <EmptyDescription>
              Start the container to run shell commands inside it.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full w-full min-h-0 overflow-hidden bg-terminal text-terminal-foreground relative font-mono text-xs">
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-border bg-card">
        <span className="text-[11px] font-sans font-medium text-muted-foreground">
          Non-interactive <code className="font-mono text-foreground">sh -c</code> session
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={copyHistory}
            disabled={history.length === 0}
          >
            <CopyIcon data-icon="inline-start" /> Copy History
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => setHistory([])}
            disabled={history.length === 0}
            title="Clear terminal output"
          >
            <TrashIcon />
          </Button>
        </div>
      </div>

      <ScrollArea
        ref={scrollAreaRef}
        className="flex-1 min-h-0 w-full [&>[data-slot=scroll-area-viewport]>div]:!block"
      >
        <div className="p-3.5 flex flex-col gap-3 select-text">
          {history.length === 0 && (
            <div className="text-terminal-muted italic">
              Type a command below to execute it inside the container.
            </div>
          )}
          {history.map((entry, i) => (
            <div key={i} className="leading-relaxed">
              <div className="text-info font-semibold break-all">$ {entry.cmd}</div>
              <pre
                className={cn(
                  "whitespace-pre-wrap break-all mt-1",
                  entry.error ? "text-destructive" : "text-terminal-foreground"
                )}
              >
                {entry.out || "\n"}
              </pre>
            </div>
          ))}
          {isLoading && (
            <div className="flex items-center gap-2 text-warning">
              <Spinner />
              <span>Executing...</span>
            </div>
          )}
        </div>
      </ScrollArea>

      <div className="shrink-0 p-2.5 border-t border-border bg-card">
        <form onSubmit={runCommand} className="flex items-center gap-2">
          <InputGroup className="flex-1 bg-background">
            <InputGroupAddon align="inline-start" className="font-mono font-semibold text-info">
              $
            </InputGroupAddon>
            <InputGroupInput
              ref={inputRef}
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="ls -la /"
              className="font-mono text-xs"
              disabled={isLoading}
              autoFocus
            />
          </InputGroup>
          <Button
            type="submit"
            size="sm"
            disabled={isLoading || !command.trim()}
          >
            <PlayIcon data-icon="inline-start" weight="fill" />
            Run
          </Button>
        </form>
      </div>
    </div>
  );
}
