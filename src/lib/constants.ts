export const APP_NAME = "ProxyJob";

export const DEFAULT_LOCATION = { lat: 48.8566, lng: 2.3522, city: "Paris" };

export const RADII = [5, 10, 25, 50, 100];

export const AUTRES = "Autres";

export type CategoryIconKey =
  | "droplets"
  | "zap"
  | "hammer"
  | "paintbrush"
  | "trees"
  | "sparkles"
  | "scissors"
  | "ruler"
  | "laptop"
  | "package"
  | "book"
  | "heart"
  | "wrench";

export const CATEGORIES: readonly { name: string; iconKey: CategoryIconKey }[] = [
  { name: "Plomberie", iconKey: "droplets" },
  { name: "Électricité", iconKey: "zap" },
  { name: "Bricolage", iconKey: "hammer" },
  { name: "Peinture", iconKey: "paintbrush" },
  { name: "Jardinage", iconKey: "trees" },
  { name: "Ménage", iconKey: "sparkles" },
  { name: "Couture", iconKey: "scissors" },
  { name: "Menuiserie", iconKey: "ruler" },
  { name: "Informatique", iconKey: "laptop" },
  { name: "Déménagement", iconKey: "package" },
  { name: "Cours", iconKey: "book" },
  { name: "Beauté", iconKey: "heart" },
  { name: AUTRES, iconKey: "wrench" },
];

export const STANDARD_CATEGORIES = CATEGORIES.filter((c) => c.name !== AUTRES).map((c) => c.name);

/** Vrai si la catégorie fait partie de la liste standard (pas "Autres"). */
export function isStandardCategory(name?: string | null): boolean {
  if (!name) return false;
  return STANDARD_CATEGORIES.some((c) => c.toLowerCase() === name.toLowerCase());
}

export const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

export function categoryIconKey(cat?: string | null): CategoryIconKey {
  if (!cat) return "wrench";
  const found = CATEGORIES.find((c) => c.name.toLowerCase() === cat.toLowerCase());
  return found?.iconKey ?? "wrench";
}
