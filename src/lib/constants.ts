export const APP_NAME = "ProxiJob";

export const DEFAULT_LOCATION = { lat: 48.8566, lng: 2.3522, city: "Paris" };

export const RADII = [5, 10, 25, 50, 100];

export const AUTRES = "Autres";

export const CATEGORIES = [
  { name: "Plomberie", emoji: "🚿" },
  { name: "Électricité", emoji: "⚡" },
  { name: "Bricolage", emoji: "🔨" },
  { name: "Peinture", emoji: "🎨" },
  { name: "Jardinage", emoji: "🌿" },
  { name: "Ménage", emoji: "🧹" },
  { name: "Couture", emoji: "🧵" },
  { name: "Menuiserie", emoji: "🪚" },
  { name: "Informatique", emoji: "💻" },
  { name: "Déménagement", emoji: "📦" },
  { name: "Cours", emoji: "📚" },
  { name: "Beauté", emoji: "💆" },
  { name: AUTRES, emoji: "🛠️" },
];

export const STANDARD_CATEGORIES = CATEGORIES.filter((c) => c.name !== AUTRES).map((c) => c.name);

/** Vrai si la catégorie fait partie de la liste standard (pas "Autres"). */
export function isStandardCategory(name?: string | null): boolean {
  if (!name) return false;
  return STANDARD_CATEGORIES.some((c) => c.toLowerCase() === name.toLowerCase());
}

export const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

export function emojiFor(cat?: string | null): string {
  if (!cat) return "🛠️";
  const found = CATEGORIES.find((c) => c.name.toLowerCase() === cat.toLowerCase());
  return found?.emoji ?? "🛠️";
}

export function activityEmoji(activity?: string | null): string {
  return emojiFor(activity);
}
