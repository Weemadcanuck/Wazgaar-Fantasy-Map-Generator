import { restoreCoastalVectors } from "@/renderers/coastal-raster";
import { appendExtension, createProject, nativeSettlements } from "./fork-data";
import { serializeReliefData } from "./relief-data";
import { getWorldId } from "./world-id";
// Save the whole .map project to storage, machine or cloud

import { closeDialogs } from "@/components/dialog/dialog-helpers";
import { Layers } from "@/components/layers";
import { Notes } from "@/components/notes";
import { tip } from "@/components/tooltips";
import { GraphOverride } from "@/generators/graph-override";
import { Services } from "@/services";
import { getUsedFonts } from "@/services/fonts";
import { savedMessage } from "@/services/platform";
import { MAP_VERSION, VERSION } from "@/services/versioning";
import { ensureEl, escapeHtml, getFileName, link, parseError, rn } from "@/utils";

type ProjectData = string | Blob;
type Writer = (mapData: ProjectData, filename: string) => void | Promise<void>;
type Format = "project" | "native";

const toStorage = (): Promise<void> => save(mapData => writeToStorage(mapData, true));
const toMachine = (): Promise<void> => save(writeToMachine);
const toDropbox = (): Promise<void> => save(writeToDropbox);
const exportNative = (): Promise<void> => save(writeToMachine, "native");

async function save(write: Writer, format: Format = "project"): Promise<void> {
  if (customization) return tip("Map cannot be saved in EDIT mode, please complete the edit and retry", false, "error");
  closeDialogs("#alert");
  const filename = format === "native" ? `${getFileName("Vanilla")}.map` : `${getFileName()}.map`;
  try {
    const data = format === "native" ? prepareNativeMap() : await prepareMapData();
    await write(data, filename);
  } catch (error) {
    ERROR && console.error(error);
    alertMessage.innerHTML = /* html */ `An error occurred while saving the map. If the issue persists, please copy the message below and report it on ${link(
      "https://github.com/Azgaar/Fantasy-Map-Generator/issues",
      "GitHub"
    )}. <p id="errorBox">${parseError(error as Error)}</p>`;

    $("#alert").dialog({
      resizable: false,
      title: "Saving error",
      width: "28em",
      buttons: {
        Retry: function (this: HTMLElement) {
          $(this).dialog("close");
          void save(write, format);
        },
        Close: function (this: HTMLElement) {
          $(this).dialog("close");
        }
      },
      position: { my: "center", at: "center", of: "svg" }
    });
  }
}

function prepareMapData(): string {
  getWorldId();
  const project = createProject(pack, VERSION, Layers.state.order.indexOf("customPoints"));
  return appendExtension(prepareNativeMap(), project);
}

function prepareNativeMap(): string {
  const date = new Date();
  const dateString = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  const license = "File can be loaded in azgaar.github.io/Fantasy-Map-Generator";
  const params = [
    MAP_VERSION,
    license,
    dateString,
    options.map.seed,
    options.map.graph.width,
    options.map.graph.height,
    mapHistory.at(-1)?.created ?? Date.now() // the map id: when the map on screen was created
  ].join("|");

  const settings = JSON.stringify(options.map); // what the map is; the requests and preferences stay out
  const measurers = JSON.stringify(pack.measurers ?? []);
  const journeys = JSON.stringify(pack.journeys ?? []);
  const fonts = JSON.stringify(
    getUsedFonts(
      ensureEl("map") as Element as SVGSVGElement,
      Notes.list().map(entry => entry.note)
    )
  );
  const state = Layers.state;
  const layers = JSON.stringify({
    order: state.order.filter(id => id !== "customPoints"),
    active: state.active.filter(id => id !== "customPoints")
  });
  const graphOverride = JSON.stringify(GraphOverride.state);

  // save svg
  const cloneEl = ensureEl("map").cloneNode(true) as SVGSVGElement;
  restoreCoastalVectors(cloneEl);
  cloneEl.querySelector("#customPoints")?.remove();

  // reset transform values to default
  cloneEl.setAttribute("width", String(options.map.graph.width));
  cloneEl.setAttribute("height", String(options.map.graph.height));
  cloneEl.querySelector("#viewbox")?.removeAttribute("transform");

  // relief icons are stored in pack.relief, the layer holds only the currently visible ones
  const cloneTerrain = cloneEl.querySelector("#terrain");
  if (cloneTerrain) cloneTerrain.innerHTML = "";

  for (const group of Array.from(cloneEl.querySelectorAll("#emblems > g"))) group.innerHTML = "";

  const cloneRuler = cloneEl.querySelector("#ruler");
  if (cloneRuler) cloneRuler.innerHTML = ""; // always remove rulers
  const cloneTradeAnimation = cloneEl.querySelector("#tradeAnimation");
  if (cloneTradeAnimation) cloneTradeAnimation.innerHTML = ""; // always remove transient trade animations
  cloneEl.querySelector("#journeyOverlay")?.remove(); // transient journey path-editing handles
  cloneEl.querySelector("#journeyTravel")?.remove(); // transient journey travel animation

  const serializedSVG = new XMLSerializer().serializeToString(cloneEl);

  const { spacing, cellsX, cellsY, boundary, points, features } = grid;
  const gridGeneral = JSON.stringify({ spacing, cellsX, cellsY, boundary, points, features });
  const packFeatures = JSON.stringify(pack.features);
  const biomes = JSON.stringify(pack.biomes);
  const cultures = JSON.stringify(pack.cultures);
  const states = JSON.stringify(pack.states);
  const burgs = nativeSettlements(pack.burgs);
  const religions = JSON.stringify(pack.religions);
  const provinces = JSON.stringify(pack.provinces);
  const rivers = JSON.stringify(pack.rivers);
  const relief = serializeReliefData(pack.relief);
  const markers = JSON.stringify(pack.markers);
  const cellRoutes = JSON.stringify(pack.cells.routes);
  const routes = JSON.stringify(pack.routes);
  const zones = JSON.stringify(pack.zones);
  const ice = JSON.stringify(pack.ice);
  const goods = JSON.stringify(pack.goods);
  const markets = JSON.stringify(pack.markets || []);
  const deals = JSON.stringify(pack.deals || []);
  const labels = JSON.stringify(pack.addedLabels || []);
  const styleData = JSON.stringify(styles);

  // store custom good icons
  const goodIconsEl = ensureEl("good-icons");
  const customGoodIcons = Array.from(goodIconsEl.querySelectorAll('[id^="good-custom-"]') || [])
    .map(el => el.outerHTML)
    .join("")
    .replace(/[\r\n]+/g, " "); // map data is split by CRLF on load

  // store name array only if not the same as default
  const defaultNameBases = Names.getNameBases();
  const namesData = Names.nameBases
    .map((b, i) => {
      const names = defaultNameBases[i] && defaultNameBases[i].b === b.b ? "" : b.b;
      return `${b.name}|${b.min}|${b.max}|${b.d}|${b.m}|${names}`;
    })
    .join("/");

  // round population to save space
  const pop = Array.from(pack.cells.pop).map(p => rn(p, 4));

  // data format as below
  const mapData = [
    params,
    settings,
    "", // deprecated separate mapCoordinates, now options.map.geography.coordinates
    biomes,
    "", // deprecated notes array, now a note field on the entity it describes
    serializedSVG,
    gridGeneral,
    grid.cells.h,
    grid.cells.prec,
    grid.cells.f,
    grid.cells.t,
    grid.cells.temp,
    packFeatures,
    cultures,
    states,
    burgs,
    pack.cells.biome,
    pack.cells.burg,
    pack.cells.conf,
    pack.cells.culture,
    pack.cells.fl,
    pop,
    pack.cells.r,
    [], // deprecated pack.cells.road
    pack.cells.s,
    pack.cells.state,
    pack.cells.religion,
    pack.cells.province,
    [], // deprecated pack.cells.crossroad
    religions,
    provinces,
    namesData,
    rivers,
    "", // rulers are deprecated, use pack.measurers instead
    fonts,
    markers,
    cellRoutes,
    routes,
    zones,
    ice,
    pack.cells.good,
    goods,
    markets,
    deals,
    pack.cells.market,
    customGoodIcons,
    measurers,
    labels,
    styleData,
    relief,
    layers,
    graphOverride,
    journeys
  ].join("\r\n");
  return mapData;
}

// save map file to indexedDB
async function writeToStorage(mapData: ProjectData, showTip = false): Promise<void> {
  const blob = typeof mapData === "string" ? new Blob([mapData], { type: "text/plain" }) : mapData;
  const previous = await ldb.get("lastMap");
  if (previous) await ldb.set("previousMap", previous);
  await ldb.set("lastMap", blob);
  showTip && tip("Map is saved to the browser storage", false, "success");
}

// download map file
async function writeToMachine(mapData: ProjectData, filename: string): Promise<void> {
  const blob = typeof mapData === "string" ? new Blob([mapData], { type: "text/plain" }) : mapData;
  if (window.electron?.saveProjectCopy) {
    const saved = await window.electron.saveProjectCopy(filename, new Uint8Array(await blob.arrayBuffer()));
    if (saved) tip(`Saved ${escapeHtml(saved)}`, true, "success", 5000);
    return;
  }
  const URL = window.URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.download = filename;
  link.href = URL;
  link.click();

  tip(savedMessage("Map"), true, "success", 8000);
  setTimeout(() => window.URL.revokeObjectURL(URL), 5000);
}

async function writeToDropbox(mapData: ProjectData, filename: string): Promise<void> {
  await Services.Cloud.save(filename, mapData);
  tip("Map is saved to your Dropbox", true, "success", 8000);
}

export const Save = { exportNative, toStorage, toMachine, toDropbox, prepareMapData, writeToStorage };
