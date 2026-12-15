import { mapHistory } from "@/model/map-history";

const getMapId = () => mapHistory.at(-1)?.created ?? 0;
const WORLD_ID_PREFIX = "archive-export-world-id";

const getSuggestedWorldId = () => {
  const name = options.map.lore.name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return `${name || "world"}-${getMapId()}`;
};

export const getWorldId = (): string => {
  const storageKey = `${WORLD_ID_PREFIX}:${getMapId()}`;
  const worldId = pack.archiveWorldId || localStorage.getItem(storageKey) || getSuggestedWorldId();
  pack.archiveWorldId = worldId;
  localStorage.setItem(storageKey, worldId);
  return worldId;
};

export const rememberWorldId = (worldId: string): void => {
  pack.archiveWorldId = worldId;
  localStorage.setItem(`${WORLD_ID_PREFIX}:${getMapId()}`, worldId);
};
