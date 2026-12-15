export const EDITION_NAME = "Azgaar Obsidian Fork";

export const DESKTOP_QUIT_CHANNEL = "desktop:request-quit";

export const SAVE_PROJECT_CHANNEL = "desktop:save-project-copy";
export type SaveProjectCopy = (filename: string, bytes: Uint8Array) => Promise<string | null>;
