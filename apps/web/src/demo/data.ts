import type { Progress, RouteDetail, RouteSummary, Scenery, Workout } from "../api/types";
import type { Language } from "../i18n";
import { asset } from "../lib/base";

export interface Listing {
  regions: { id: string; name: string; description: string }[];
  routes: RouteSummary[];
}

export type Geometry = Pick<RouteDetail, "seed" | "real" | "lane" | "attribution" | "spacing_m" | "x" | "y" | "z" | "biomes">;

export interface DemoData {
  listing(language: Language): Promise<Listing>;
  geometry(id: string): Promise<Geometry>;
  scenery(id: string): Promise<Scenery>;
  progress(language: Language): Promise<Progress>;
  workouts(language: Language): Promise<{ workouts: Workout[] }>;
}

export function fetchedData(): DemoData {
  const cache = new Map<string, Promise<unknown>>();
  const load = <T>(path: string): Promise<T> => {
    let found = cache.get(path) as Promise<T> | undefined;
    if (!found) {
      found = fetch(asset(`data/${path}`)).then((response) => {
        if (!response.ok) throw new Error(path);
        return response.json() as Promise<T>;
      });
      found.catch(() => cache.delete(path));
      cache.set(path, found);
    }
    return found;
  };
  return {
    listing: (language) => load(`routes.${language}.json`),
    geometry: (id) => load(`routes/${id}.json`),
    scenery: (id) => load(`scenery/${id}.json`),
    progress: (language) => load(`progress.${language}.json`),
    workouts: (language) => load(`workouts.${language}.json`),
  };
}
