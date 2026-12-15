import type { Burg } from "@/model/political/burgs-generator";
import type { ArchiveNoteLink } from "@/types/archive-note";

export function attachArchiveNote(burg: Burg, link: ArchiveNoteLink): void {
  burg.archiveId ||= crypto.randomUUID();
  burg.archiveNote = { ...link };
}

export async function refreshArchiveNoteLinks(): Promise<void> {
  if (!window.electron?.archiveNote) return;
  for (const burg of pack.burgs) {
    if (!burg?.archiveNote || burg.removed) continue;
    const result = await window.electron.archiveNote({ action: "resolve", noteId: burg.archiveNote.noteId });
    if (result.status !== "linked") throw new Error(`${burg.name}: ${result.message || "Reconnect the Archive note"}`);
    attachArchiveNote(burg, result.link);
  }
}
