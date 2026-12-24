/**
 * Normalise un texte pour une recherche insensible à la casse et aux accents
 * (ex. "electricite" correspond à "Électricité", "menage" à "Ménage").
 */
export function normalizeSearchText(input: unknown): string {
  if (typeof input !== "string") return "";
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Retourne vrai si tous les mots de la requête apparaissent dans au moins un champ
 * (chaînes ou tableaux de chaînes comme les compétences).
 */
export function matchesSearchQuery(fields: Array<unknown>, rawQuery: string): boolean {
  const normQ = normalizeSearchText(rawQuery);
  if (!normQ) return true;
  const tokens = normQ.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const haystack = fields
    .flatMap((f) => (Array.isArray(f) ? f : [f]))
    .map((f) => normalizeSearchText(f))
    .filter(Boolean)
    .join(" ");

  if (!haystack) return false;
  return tokens.every((tok) => haystack.includes(tok));
}

/**
 * Filtre une catégorie/activité (standard ou personnalisée "Autres") de façon
 * insensible à la casse et aux accents, avec prise en charge de la saisie libre.
 */
export function matchesCategoryFilter(
  itemCategory: string | null | undefined,
  filterCategory: string,
  isStandardFn: (name?: string | null) => boolean,
  autresLabel: string
): boolean {
  const normFilter = normalizeSearchText(filterCategory);
  if (!normFilter || normFilter === "tous" || normFilter === "toutes") return true;
  if (normFilter === normalizeSearchText(autresLabel)) {
    return !isStandardFn(itemCategory);
  }
  return normalizeSearchText(itemCategory).includes(normFilter);
}
