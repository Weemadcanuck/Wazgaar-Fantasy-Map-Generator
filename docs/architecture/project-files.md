# Portable project data

The fork has an independent schema. The application version and native map header keep their separate meanings. The current engine writes native 1.153.0 maps. It refuses newer native formats before changing the live world.

## Saving and sharing

Use **Save** for the editable project. Use **Export Azgaar copy** for a separate, lossy native map. This omits the custom point layer, its SVG, the world ID, preserved legacy notes and settlement associations. A native copy still contains ordinary Azgaar notes and other map content. It is not a privacy filter.

Desktop saves open a file picker, write and verify a temporary file beside the destination, then publish it under a free name. Existing names get a numeric suffix. Filesystems without hard links use an exclusive copy. An interrupted fallback copy can leave an incomplete new file but cannot replace the original. Browser downloads use the browser's destination and overwrite controls. Browser storage retains the last save and one previous save, including autosaves. Keep a separate backup outside the application.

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

Only the legacy importer understands the old fixed positions. The earliest fork used non-JSON settings, point layers in record 52 and a world ID in 53. Those saves migrate from their real native base of 1.149.2. Later saves used journeys in 52 and a schema 1 object labelled `azgaar-obsidian` in 53. Both are read in memory. Use a new file when saving the converted result. Never treat 1.156+ legends as a legacy layer record.
