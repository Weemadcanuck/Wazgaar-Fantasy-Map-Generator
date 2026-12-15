import { editionName, projectExtension } from "@/services/edition";
import { VERSION } from "@/services/versioning";
import { isElectron } from "@/utils/environment";

export function previewInfo(tab = false): string {
  return /* html */ `<div style="text-align: center; margin: 0.65em 0">
    <strong style="font-size: 1.14em">${editionName}</strong><br>
    Version <strong${tab ? ' id="aboutVersion"' : ""}>${VERSION}</strong><br>
    ${isElectron() ? "Desktop" : "Web"} · ${projectExtension} projects
  </div>`;
}
