import { Fragment, type ReactNode } from "react";
import { parseTaggedText, type TaggedNode } from "@/lib/i18n/tags";

/**
 * Renders a dictionary sentence holding numbered tags (lib/i18n/tags.ts),
 * each number drawn by its renderer:
 *
 *   <TaggedText
 *     text={messages.installGuide.share}   // "Touche <1>Partager</1> puis <2/>…"
 *     tags={{ 1: (text) => <strong>{text}</strong>, 2: () => <Share size={16} /> }}
 *   />
 *
 * A tag with no renderer stays in the text as written. Plain text renders as
 * plain text (no wrapper), so the DOM reads exactly as hand-written JSX would.
 */
export function TaggedText({
  text,
  tags
}: {
  text: string;
  tags: Record<string, (children: ReactNode) => ReactNode>;
}) {
  const render = (nodes: TaggedNode[]): ReactNode[] =>
    nodes.map((node, index) => (
      <Fragment key={index}>
        {typeof node === "string" ? node : tags[node.tag](render(node.children))}
      </Fragment>
    ));

  return <>{render(parseTaggedText(text, Object.keys(tags)))}</>;
}
