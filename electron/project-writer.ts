import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, link, open, readFile, unlink } from "node:fs/promises";
import path from "node:path";

// Publish a complete file without ever replacing the input, even if another save wins the name.
export async function saveProjectCopy(destination: string, bytes: Uint8Array): Promise<string> {
  const { dir, name, ext } = path.parse(destination);
  if (!/^\.(?:map|wmap)$/i.test(ext) || !bytes.byteLength) throw new Error("Invalid project or file extension");
  const temporary = path.join(dir, `.wazgaar-${randomUUID()}.tmp`);
  const handle = await open(temporary, "wx");
  try {
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
    if (!(await readFile(temporary)).equals(bytes))
      throw new Error("The temporary save could not be verified. Your existing files are unchanged.");
    for (let n = 0; n < 1000; n++) {
      const target = n ? path.join(dir, `${name} (${n})${ext}`) : destination;
      try {
        try {
          await link(temporary, target);
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (!code || !["EPERM", "ENOSYS", "ENOTSUP", "EOPNOTSUPP"].includes(code)) throw error;
          await copyFile(temporary, target, constants.COPYFILE_EXCL);
        }
        return path.basename(target);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    throw new Error("Choose a new file name for this project");
  } finally {
    await unlink(temporary);
  }
}
