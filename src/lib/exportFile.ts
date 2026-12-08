import { invoke } from "@tauri-apps/api/core";

export interface ExportFilter {
  name: string;
  extensions: string[];
}

export interface ExportTextOptions {
  content: string;
  defaultFilename: string;
  filters?: ExportFilter[];
  mimeType?: string;
}

export function sanitizeFilenamePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_") || "export";
}

export function buildExportTimestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
}

/**
 * Prompts the user with a native save dialog in Tauri (or browser download fallback)
 * and writes the text content to disk. Returns the saved path/filename, or null if canceled.
 */
export async function exportTextFile({
  content,
  defaultFilename,
  filters = [{ name: "All Files", extensions: ["*"] }],
  mimeType = "text/plain;charset=utf-8",
}: ExportTextOptions): Promise<string | null> {
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const path = await save({
      filters,
      defaultPath: defaultFilename,
    });

    if (!path) return null;

    await invoke("export_text_file", { path, content });
    return path.split(/[\\/]/).pop() || path;
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = defaultFilename;
  a.click();
  URL.revokeObjectURL(url);
  return defaultFilename;
}
