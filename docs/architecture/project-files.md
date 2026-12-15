# Portable project data

The fork has an independent schema. The application version and native map header keep their separate meanings. The Obsidian Fork writes native 1.162.0 maps. It refuses newer native formats before changing the live world.

## Saving and sharing

Use **Save** for the editable project. Use **Export Azgaar copy** for a separate, lossy native map. This omits the custom point layer, its SVG, the world ID, preserved legacy notes and settlement associations. A native copy still contains ordinary Azgaar notes and other map content. It is not a privacy filter.

Desktop saves open a file picker, write and verify a temporary file beside the destination, then publish it under a free name. Existing names get a numeric suffix. Filesystems without hard links use an exclusive copy. An interrupted fallback copy can leave an incomplete new file but cannot replace the original. Browser downloads use the browser's destination and overwrite controls. Browser storage maintains the current and previous quick saves and five rotating autosaves. The reader also accepts the earlier bare snapshots. Keep a separate backup outside the application.

## Shared schema 2

Each project carries the format name `wazgaar-archival`, the schema number and the writing app's release. Each of these modules has its own version, initially 1.

| Module | Stored data |
| --- | --- |
| `customLayers` | Point layers, field definitions, authored values and layer position |
| `obsidian` | World identity and each linked settlement's index, UUID and optional note UUID and vault-relative path |
| `legacyNotes` | Original note records preserved through native migration |

The settlement index joins the two parts of a single save. Its UUID survives ordinary edits and renames. Never infer identity by name after regeneration. Machine-specific vault roots stay in the local desktop registry. Unlinked settlement UUIDs survive. Invalid paths, repeated identities, absent settlement targets and unknown module schemas stop loading before the active map is replaced.

## Extended Obsidian maps

The Obsidian edition appends `|wazgaar:2` to the native header and one final record starting with `WAZGAAR/2 ` followed by compact JSON. The paired markers detect a missing footer. The decoder removes them before native migration and retains all intervening native rows. Use an updated fork to open this file. Stock Azgaar and older versions cannot preserve these additions.

The native reader retains journeys, legends, prosperity, development and events in the engine's records 52 through 56. The loader checks the cell counts and ranges before reading the 1.162 map into the active world. A missing relief record means that placement is pending. An explicit empty array means the user wants a blank layer. Stock Azgaar may regenerate an empty layer when it is shown.

Only the legacy importer understands the old fixed positions. The earliest fork used non-JSON settings, point layers in record 52 and a world ID in 53. Those saves migrate from their real native base of 1.149.2. Later saves used journeys in 52 and a schema 1 object labelled `azgaar-obsidian` in 53. Both are read in memory. Use a new file when saving the converted result. Never treat 1.156+ legends as a legacy layer record.

## Archival projects (.wmap)

The Archival edition writes .wmap for desktop, browser storage, autosave and Dropbox. Open older .map files directly and save a new .wmap to migrate. To move an editable copy back to the updated Obsidian edition, use **Export Obsidian copy**. It writes the same modules as a labelled footer. Older published versions cannot open the new project formats reliably.

A .wmap is an ordinary ZIP. Work on a copy for manual recovery. Rename the copy to .zip or open it in a ZIP reader. It contains five entries.

- `manifest.json` records format, schema, writer version, native map version, lengths and SHA-256 hashes.
- `world.map` contains the independently readable native map.
- `archive/customLayers.json` contains the editable point layers.
- `archive/obsidian.json` contains world and settlement identities and note links.
- `archive/legacyNotes.json` holds the preserved original notes.

The checksums detect accidental changes. They do not authenticate the author. The reader supports up to 512 MiB of uncompressed payload across the four data members and a 64 KiB manifest. It rejects incomplete, unknown, nested or mismatched data. Archive members are read in memory. The app never extracts arbitrary paths onto disk.

If verification fails, keep the damaged file and try **Load → previous save** or a separate backup. If only world.map is recoverable, open the extracted map as a separate world. It cannot recreate the missing modules. No vault Markdown or machine-specific file registry is embedded.

## Obsidian Fork 1.162.0

Build with `npm run electron build`. The desktop app keeps the installation and storage identifiers used in 1.154.9. Keep a separate copy of each map before upgrading. This branch saves editable extended .map files by default.

## Editing and exporting references

- In **Tools → Archive → Point layers**, create a layer, choose an icon and define fields. Click **Place** and click the map. Hold Shift for multiple placements. Visibility controls the map, while the Archive export checkbox controls inclusion in the reference package.
- In Archival, open a settlement and choose **Archive note** to select a Markdown file inside an Obsidian vault. The project stores its relative path and identity. Only the desktop profile keeps the vault location. **Open note** asks Obsidian to open it. **Reconnect** restores a missing association on another computer. **Unlink** keeps the settlement identity and leaves the original note alone. Save the project after changing links. The Obsidian edition preserves existing associations without offering linking controls.
- Both editions offer **Export → Archive references** and **Tools → Archive**. Reference-safe exports omit simulation values by default. The optional economy snapshot uses current polity finances, cell market membership and individual trade records. Goods kept by the producer do not count as a sale.
- **Download package** writes a ZIP. **Export folder** previews the plan and asks before applying it. Choose a dedicated folder for generated references. An unchanged export makes no writes. A manual edit to a managed note blocks the plan so you can review the conflict. **Diagnostics** lists planned paths and the last result. **Notes backup** downloads preserved pre-migration notes.
- The English interface uses *polity* and *settlement*. Export file paths, native field names, and project identifiers retain their existing names for compatibility.

## Relief rendering

At 4,000 relief icons or more the live layer can reuse up to 64 built-in symbols as 160-pixel previews. Custom artwork, large on-screen icons and the relief editor use vectors. Changing the stroke or set refreshes the artwork. Erasing the layer releases its object URLs. The export clone rebuilds the layer from the model and sizes point layers for the requested export scale. **Tools → Performance** downloads a 22-second sample of animation frame intervals, viewport settings and relief counts.

Unit tests run with `npm test -- --run` and the desktop writer test with `npx vitest run --config vitest.electron.config.ts`. The project tests cover the native file, both containers, the legacy record conflict and validation before loading. Production builds inherit the dependency versions in the 1.162.0 lockfile.
