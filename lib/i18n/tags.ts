// Inline elements inside one dictionary sentence. A sentence that holds a
// <strong>, an icon or a <kbd> stays ONE entry, because another language
// orders its words differently: the element is marked with a numbered tag,
// and the component that renders the sentence says what each number is
// (components/TaggedText.tsx).
//
//   "Touche <1>Partager</1> puis <2/> « Sur l’écran d’accueil »."
//
// - `<1>…</1>`: an element wrapping its text (the text may hold other tags);
// - `<1/>`: an element with no text (an icon);
// - only numbered tags are tags, and only the ones the caller knows (`known`,
//   when given): anything else — `<b>`, `<3>` with no renderer, an opening tag
//   never closed, a stray closing tag — stays in the text as written, so a
//   mistake shows on screen instead of silently dropping words.
//
// Pure, no React: lib/i18n-tags.test.ts.

export type TaggedNode = string | TaggedElement;

export interface TaggedElement {
  /** The tag's number, as written (`"1"`). */
  tag: string;
  children: TaggedNode[];
}

interface Frame {
  tag: string;
  /** The opening tag as written, to put back if it is never closed. */
  raw: string;
  children: TaggedNode[];
}

const TAG = /<(\/?)(\d+)(\/?)>/g;

const append = (nodes: TaggedNode[], node: TaggedNode) => {
  const last = nodes[nodes.length - 1];
  if (typeof node === "string" && typeof last === "string") {
    nodes[nodes.length - 1] = last + node;
  } else if (node !== "") {
    nodes.push(node);
  }
};

/** Puts an unclosed frame back into its parent as text plus its children. */
const unwind = (frame: Frame, parent: TaggedNode[]) => {
  append(parent, frame.raw);
  for (const child of frame.children) {
    append(parent, child);
  }
};

/**
 * `text` split into strings and tagged elements. `known`: the tag numbers the
 * caller renders; every numbered tag when omitted.
 */
export const parseTaggedText = (text: string, known?: Iterable<string>): TaggedNode[] => {
  const knownTags = known ? new Set(known) : null;
  const root: Frame = { tag: "", raw: "", children: [] };
  const stack: Frame[] = [root];
  const top = () => stack[stack.length - 1];

  let cursor = 0;
  for (const match of text.matchAll(TAG)) {
    const [raw, closing, tag, selfClosing] = match;
    const index = match.index ?? 0;
    append(top().children, text.slice(cursor, index));
    cursor = index + raw.length;

    const isKnown = !knownTags || knownTags.has(tag);
    if (!isKnown || (closing && selfClosing)) {
      append(top().children, raw);
    } else if (selfClosing) {
      append(top().children, { tag, children: [] });
    } else if (!closing) {
      stack.push({ tag, raw, children: [] });
    } else {
      let depth = stack.length - 1;
      while (depth > 0 && stack[depth].tag !== tag) {
        depth -= 1;
      }
      if (depth === 0) {
        append(top().children, raw);
        continue;
      }
      // Tags opened inside this one and never closed become text again.
      while (stack.length - 1 > depth) {
        const frame = stack.pop()!;
        unwind(frame, top().children);
      }
      const frame = stack.pop()!;
      append(top().children, { tag: frame.tag, children: frame.children });
    }
  }
  append(top().children, text.slice(cursor));

  while (stack.length > 1) {
    const frame = stack.pop()!;
    unwind(frame, top().children);
  }
  return root.children;
};

/** The text without its tags: for an attribute, a title, speech. */
export const stripTags = (text: string, known?: Iterable<string>): string => {
  const flatten = (nodes: TaggedNode[]): string =>
    nodes.map((node) => (typeof node === "string" ? node : flatten(node.children))).join("");
  return flatten(parseTaggedText(text, known));
};
