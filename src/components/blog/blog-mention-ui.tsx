import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { Link } from "@tanstack/react-router";
import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type CSSProperties,
  type RefObject,
} from "react";

import { mentionQuery } from "@/components/blog/blog-mentions";
import { UserAvatar } from "@/components/user-avatar";
import { BLOG_COMMENT_MAX, blogTextLength, splitBlogMentions } from "@/lib/blog/document";
import {
  blogMentionName,
  suggestBlogMentions,
  type BlogMention,
} from "@/lib/blog/mention-suggest";

export const BlogMentionFaces = createContext<readonly BlogMention[]>([]);

export function BlogMentionLink({ person }: { person: BlogMention }) {
  const name = blogMentionName(person);
  return (
    <Link
      className="blog-mention-card"
      to="/trainers/$slug"
      params={{ slug: person.slug }}
      search={{ src: "blog" }}
    >
      <UserAvatar name={name} src={person.avatar} size={22} />
      <span>{name}</span>
    </Link>
  );
}

export function BlogMentionText({
  body,
  people,
}: {
  body: string;
  people: readonly BlogMention[];
}) {
  const known = new Set(people.map((person) => person.nick));
  const faces = new Map(people.map((person) => [person.nick, person]));
  return splitBlogMentions(body, known).map((part, index) => {
    const person = part.nick ? faces.get(part.nick) : undefined;
    if (!person) return <span key={index}>{part.text}</span>;
    return <BlogMentionLink key={index} person={person} />;
  });
}

/** Keep the list on the comment field. Open it upward when the footer is in the way. */
export function mentionListPlace(field: HTMLElement): CSSProperties {
  const anchor = (field.closest(".blog-comment-form__box") as HTMLElement | null) ?? field;
  const rect = anchor.getBoundingClientRect();
  const gap = 6;
  const row = 52;
  const roomBelow = window.innerHeight - rect.bottom - gap - 12;
  const roomAbove = rect.top - gap - 12;
  const up = roomBelow < 240 && roomAbove > roomBelow;
  const room = Math.max(row, up ? roomAbove : roomBelow);
  const maxHeight = Math.min(320, Math.floor(room / row) * row);
  const width = Math.min(rect.width, window.innerWidth - 24);
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
  return {
    position: "fixed",
    left,
    width,
    maxHeight,
    zIndex: 50,
    ...(up
      ? { top: "auto", bottom: window.innerHeight - rect.top + gap }
      : { top: rect.bottom + gap, bottom: "auto" }),
  };
}

export function BlogMentionList({
  people,
  onPick,
  style,
}: {
  people: readonly BlogMention[];
  onPick: (person: BlogMention) => void;
  style?: CSSProperties;
}) {
  if (people.length === 0) return null;
  return (
    <div className="blog-suggest" role="listbox" aria-label="Тренеры" style={style}>
      {people.map((person) => {
        const name = blogMentionName(person);
        return (
          <button
            key={person.nick}
            type="button"
            role="option"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onPick(person)}
          >
            <UserAvatar name={name} src={person.avatar} size={28} />
            <span className="blog-suggest__copy">
              <span className="blog-suggest__name">{name}</span>
              <span className="blog-suggest__nick">@{person.nick}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function chip(person: BlogMention) {
  const node = document.createElement("span");
  node.className = "blog-mention-card";
  node.contentEditable = "false";
  node.dataset.mention = person.nick;
  const face = document.createElement("img");
  face.src = person.avatar || "/brand/trenio-avatar-square.svg";
  face.alt = "";
  face.width = 22;
  face.height = 22;
  const name = document.createElement("span");
  name.textContent = blogMentionName(person);
  node.append(face, name);
  return node;
}

function plainFrom(root: HTMLElement) {
  let out = "";
  const walk = (node: Node) => {
    if (node.nodeType === globalThis.Node.TEXT_NODE) {
      out += node.textContent ?? "";
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (node.dataset.mention) {
      out += `@${node.dataset.mention}`;
      return;
    }
    if (node.tagName === "BR") {
      out += "\n";
      return;
    }
    for (const child of node.childNodes) walk(child);
  };
  for (const child of root.childNodes) walk(child);
  const text = out.replace(/\u00a0/g, " ");
  // A focused field keeps a browser break. That break is not a typed character.
  if (text.trim() === "") return "";
  return text;
}

function textBeforeCaret(root: HTMLElement) {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || !selection.anchorNode) return "";
  if (!root.contains(selection.anchorNode)) return "";
  const range = selection.getRangeAt(0).cloneRange();
  range.selectNodeContents(root);
  range.setEnd(selection.anchorNode, selection.anchorOffset);
  const holder = document.createElement("div");
  holder.append(range.cloneContents());
  return plainFrom(holder);
}

export const MentionComposer = forwardRef<
  HTMLElement,
  {
    id?: string;
    label?: string;
    placeholder: string;
    text: string;
    people: readonly BlogMention[];
    disabled?: boolean;
    onText: (value: string) => void;
    onPaste: (event: ClipboardEvent<HTMLElement>) => void;
  }
>(function MentionComposer({ id, label, placeholder, text, people, disabled, onText, onPaste }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [place, setPlace] = useState<CSSProperties | undefined>();
  const suggestions = query == null || disabled ? [] : suggestBlogMentions(query, people);

  useEffect(() => {
    if (suggestions.length === 0) return;
    const update = () => {
      const node = box.current;
      if (node) setPlace(mentionListPlace(node));
    };
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [suggestions.length, query]);

  useEffect(() => {
    const node = box.current;
    if (!node || text !== "") return;
    if (node.textContent || node.querySelector("[data-mention]")) node.replaceChildren();
    setQuery(null);
  }, [text]);

  useEffect(() => {
    const node = box.current;
    if (!node || disabled) return;
    setQuery(mentionQuery(textBeforeCaret(node)));
  }, [people, disabled]);

  function publish() {
    const node = box.current;
    if (!node) return;
    const plain = plainFrom(node);
    if (blogTextLength(plain) > BLOG_COMMENT_MAX) {
      document.execCommand("undo");
      return;
    }
    node.toggleAttribute("data-empty", plain.trim() === "");
    onText(plain);
    setQuery(disabled ? null : mentionQuery(textBeforeCaret(node)));
  }

  function pick(person: BlogMention) {
    const node = box.current;
    const selection = window.getSelection();
    if (!node || !selection || !selection.anchorNode || !node.contains(selection.anchorNode)) return;
    if (selection.anchorNode.nodeType !== globalThis.Node.TEXT_NODE) return;
    const typed = mentionQuery(
      (selection.anchorNode.textContent ?? "").slice(0, selection.anchorOffset),
    );
    if (typed == null) return;
    const start = selection.anchorOffset - typed.length - 1;
    if (start < 0) return;
    const range = document.createRange();
    range.setStart(selection.anchorNode, start);
    range.setEnd(selection.anchorNode, selection.anchorOffset);
    range.deleteContents();
    const space = document.createTextNode(" ");
    const token = chip(person);
    range.insertNode(space);
    range.insertNode(token);
    const next = document.createRange();
    next.setStartAfter(space);
    next.collapse(true);
    selection.removeAllRanges();
    selection.addRange(next);
    publish();
  }

  return (
    <div className="blog-mention-field">
      <div
        ref={(node) => {
          box.current = node;
          if (typeof ref === "function") ref(node);
          else if (ref) (ref as RefObject<HTMLElement | null>).current = node;
        }}
        id={id}
        className="blog-mention-field__input"
        contentEditable={disabled ? "false" : "true"}
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        data-placeholder={placeholder}
        data-empty={text.trim() ? undefined : ""}
        suppressContentEditableWarning
        onInput={publish}
        onKeyUp={publish}
        onClick={publish}
        onPaste={(event) => {
          const image = event.clipboardData.files.length > 0;
          if (image) {
            onPaste(event);
            return;
          }
          event.preventDefault();
          const pasted = event.clipboardData.getData("text/plain");
          if (!pasted || !box.current) return;
          const selection = window.getSelection();
          if (!selection || selection.rangeCount === 0) return;
          const range = selection.getRangeAt(0);
          range.deleteContents();
          range.insertNode(document.createTextNode(pasted));
          range.collapse(false);
          publish();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey) return;
          event.preventDefault();
          const selection = window.getSelection();
          if (!selection || selection.rangeCount === 0) return;
          const range = selection.getRangeAt(0);
          range.deleteContents();
          const line = document.createTextNode("\n");
          range.insertNode(line);
          range.setStartAfter(line);
          range.collapse(true);
          selection.removeAllRanges();
          selection.addRange(range);
          publish();
        }}
      />
      <BlogMentionList people={suggestions} onPick={pick} style={place} />
    </div>
  );
});

function MentionChip({ people, nick }: { people: readonly BlogMention[]; nick: string }) {
  const person = people.find((item) => item.nick === nick);
  const name = person ? blogMentionName(person) : nick;
  return (
    <NodeViewWrapper as="span" className="blog-mention-card" data-mention={nick}>
      <UserAvatar name={name} src={person?.avatar} size={22} />
      <span>{name}</span>
    </NodeViewWrapper>
  );
}

export const TrainerMention = Node.create<{ people: BlogMention[] }>({
  name: "trainerMention",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,
  addOptions() {
    return { people: [] };
  },
  addAttributes() {
    return { nick: { default: "" } };
  },
  parseHTML() {
    return [{ tag: "span[data-mention]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        class: "blog-mention-card",
        "data-mention": HTMLAttributes.nick,
      }),
      `@${HTMLAttributes.nick ?? ""}`,
    ];
  },
  addNodeView() {
    const people = this.options.people;
    return ReactNodeViewRenderer((props) => (
      <MentionChip people={people} nick={String(props.node.attrs.nick ?? "")} />
    ));
  },
});
