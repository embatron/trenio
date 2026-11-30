import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

const MENTION = /(^|[^A-Za-z0-9._])@([A-Za-z0-9][A-Za-z0-9._-]{1,29})/g;

/** Highlights @nicks of published trainers while the trainer writes. */
export function blogMentionExtension(nicks: readonly string[]) {
  const known = new Set(nicks);
  return Extension.create({
    name: "blogMention",
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: new PluginKey("blogMention"),
          props: {
            decorations(state) {
              if (known.size === 0) return null;
              const marks: Decoration[] = [];
              state.doc.descendants((node, pos) => {
                if (!node.isText || !node.text) return;
                for (const match of node.text.matchAll(MENTION)) {
                  const prefix = match[1] ?? "";
                  const raw = match[2] ?? "";
                  if (!known.has(raw.toLowerCase())) continue;
                  const from = pos + prefix.length;
                  marks.push(
                    Decoration.inline(from, from + raw.length + 1, { class: "blog-mention" }),
                  );
                }
              });
              return DecorationSet.create(state.doc, marks);
            },
          },
        }),
      ];
    },
  });
}

/** The nick being typed after @, or null when the caret is not in a mention. */
export function mentionQuery(textBeforeCaret: string) {
  const match = textBeforeCaret.match(/(^|[^\p{L}\p{N}._])@([\p{L}\p{N}._-]{0,40})$/u);
  if (!match) return null;
  return (match[2] ?? "").toLowerCase();
}
