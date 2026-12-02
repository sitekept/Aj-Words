// Logical-relation tags of the connector lists. A connector card carries one
// of these, sometimes two (a connector that marks both opposition and
// concession), and connectors sharing a relation are near-synonyms
// ("nevertheless" / "yet" both mean « cependant »): offering one as a
// distractor for the other shows two correct answers. lib/quiz-options.ts
// therefore demotes candidates sharing ANY relation tag with the target.
//
// Only these tags count. Part-of-speech tags ("adjectif", "verbe", "nom",
// "adverbe") deliberately do not: a same-POS distractor is a good one.
// Pure module, no imports, safe for `node --test`.

export const RELATION_TAGS = [
  "opposition",
  "concession",
  "cause",
  "conséquence",
  "ajout",
  "condition",
  "illustration",
  "reformulation",
  "comparaison",
  "temps",
  "but"
] as const;

export type RelationTag = (typeof RELATION_TAGS)[number];

// NFC so a decomposed "é" typed into a tag still matches "conséquence".
const normalizeTag = (tag: string) =>
  tag.normalize("NFC").trim().toLocaleLowerCase("fr");

const relationTagSet = new Set<string>(RELATION_TAGS.map(normalizeTag));

/** The relation tags of a card, normalized (case-insensitive, trimmed). */
export const relationTagsOf = (item: { tags?: string[] }): Set<string> => {
  const found = new Set<string>();
  for (const tag of item.tags ?? []) {
    if (typeof tag !== "string") {
      continue;
    }
    const key = normalizeTag(tag);
    if (relationTagSet.has(key)) {
      found.add(key);
    }
  }
  return found;
};

/** Whether two cards share at least one logical-relation tag. */
export const sharesRelationTag = (
  first: { tags?: string[] },
  second: { tags?: string[] }
): boolean => {
  const firstTags = relationTagsOf(first);
  if (!firstTags.size) {
    return false;
  }
  for (const tag of relationTagsOf(second)) {
    if (firstTags.has(tag)) {
      return true;
    }
  }
  return false;
};
