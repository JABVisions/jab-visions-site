import { MODELS } from "./art/models";

/**
 * The Home Pod furniture catalog. Footprints come from the art models so the
 * two can never disagree. supabase/sql/anderzone.sql seeds the same ids,
 * footprints and layers for server-side validation; furniture.check.ts fails
 * if the two drift apart.
 */
export type FurnitureCategory = "comfort" | "tech" | "decor" | "dooboo";

/** Rugs live on the floor layer and may sit under anything on the object layer. */
export type FurnitureLayer = "floor" | "object";

export type FurnitureDef = {
  id: string;
  name: string;
  category: FurnitureCategory;
  layer: FurnitureLayer;
  /** Footprint in tiles at rotation 0. */
  w: number;
  d: number;
  /** Walkable pieces lie flat and do not block movement. */
  walkable: boolean;
};

type Entry = { id: string; name: string; category: FurnitureCategory; layer?: FurnitureLayer };

const ENTRIES: Entry[] = [
  { id: "bed", name: "Pod Bed", category: "comfort" },
  { id: "couch", name: "Cloud Couch", category: "comfort" },
  { id: "armchair", name: "Bubble Chair", category: "comfort" },
  { id: "coffee_table", name: "Coffee Table", category: "comfort" },
  { id: "rug", name: "Signal Rug", category: "comfort", layer: "floor" },
  { id: "terminal", name: "Drop Pad Station", category: "tech" },
  { id: "tv_stand", name: "Wide Screen", category: "tech" },
  { id: "arcade_cabinet", name: "Arcade Cabinet", category: "tech" },
  { id: "speaker", name: "Tower Speaker", category: "tech" },
  { id: "holo_globe", name: "Holo Globe", category: "tech" },
  { id: "glow_lamp", name: "Glow Lamp", category: "decor" },
  { id: "plant", name: "Leafy Plant", category: "decor" },
  { id: "bookshelf", name: "Bookshelf", category: "decor" },
  { id: "storage", name: "Storage Unit", category: "decor" },
  { id: "dooboo_bed", name: "Dooboo Bed", category: "dooboo" },
  { id: "dooboo_bowl", name: "Snack Bowl", category: "dooboo" },
  { id: "dooboo_toybox", name: "Toy Box", category: "dooboo" },
  { id: "dooboo_tower", name: "Climbing Tower", category: "dooboo" },
];

export const FURNITURE: FurnitureDef[] = ENTRIES.map((entry) => {
  const model = MODELS[entry.id];
  if (!model) throw new Error(`Furniture "${entry.id}" has no art model`);
  return {
    id: entry.id,
    name: entry.name,
    category: entry.category,
    layer: entry.layer ?? "object",
    w: model.w,
    d: model.d,
    walkable: Boolean(model.flat),
  };
});

const BY_ID = new Map(FURNITURE.map((def) => [def.id, def]));

export function furnitureById(id: string): FurnitureDef | undefined {
  return BY_ID.get(id);
}

export const FURNITURE_CATEGORIES: { id: FurnitureCategory; label: string }[] = [
  { id: "comfort", label: "Comfort" },
  { id: "tech", label: "Tech" },
  { id: "decor", label: "Decor" },
  { id: "dooboo", label: "Dooboo" },
];
