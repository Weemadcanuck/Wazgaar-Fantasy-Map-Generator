export const ARCHIVE_NOTE_CHANNEL = "archive:note";

export interface ArchiveNoteLink {
  noteId: string;
  path: string;
}

export type ArchiveNoteRequest = { action: "select" | "resolve" | "open"; noteId?: string };
export type ArchiveNoteResult =
  | { status: "linked"; link: ArchiveNoteLink }
  | { status: "cancelled" | "missing" | "failed"; message?: string };

export type ArchiveNoteBridge = (request: ArchiveNoteRequest) => Promise<ArchiveNoteResult>;
