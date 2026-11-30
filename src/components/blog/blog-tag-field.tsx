import { useEffect, useMemo, useRef, useState } from "react";

import { rankTargets } from "@/lib/catalog/query-flex";
import { listPublishedSportCategories } from "@/lib/catalog/sport-taxonomy";
import { BLOG_TAG_MAX, presentTagLabel, resolveTagText, type BlogTagChoice } from "@/lib/blog/tags";

function tagMatches(label: string, query: string) {
  const text = query.trim();
  if (!text) return true;
  return rankTargets(text, [label], (item) => ({ label: item })).length > 0;
}

function choiceFrom(raw: string, catalog: BlogTagChoice[]): BlogTagChoice | null {
  const resolved = resolveTagText(raw);
  if (!resolved) return null;
  const known = catalog.find(
    (item) => item.slug === resolved.slug || item.label === resolved.label,
  );
  if (known) return known;
  return {
    id: "",
    slug: resolved.slug,
    label: resolved.label,
    kind: resolved.kind,
    parentSlug: resolved.parentSlug,
  };
}

export function BlogTagField({
  catalog,
  selected,
  onChange,
  locked = false,
}: {
  catalog: BlogTagChoice[];
  selected: BlogTagChoice[];
  onChange: (tags: BlogTagChoice[]) => void;
  locked?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const needle = query.trim();
  const full = selected.length >= BLOG_TAG_MAX;

  function toggle(tag: BlogTagChoice) {
    const exists = selected.some(
      (item) => item.slug === tag.slug || (item.label === tag.label && item.label),
    );
    if (exists) {
      onChange(selected.filter((item) => item.slug !== tag.slug && item.label !== tag.label));
      return;
    }
    if (full) return;
    onChange([...selected, tag]);
  }

  function addTyped() {
    const tag = choiceFrom(query, catalog);
    if (!tag) return;
    setQuery("");
    if (selected.some((item) => item.slug === tag.slug)) return;
    if (full) return;
    onChange([...selected, tag]);
  }

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const groups = useMemo(() => {
    const bySlug = new Map(catalog.map((item) => [item.slug, item]));
    const sections = listPublishedSportCategories()
      .map((category) => {
        const categoryHit = tagMatches(category.label, needle);
        const chips = [
          bySlug.get(category.slug),
          ...category.children.map((sport) => bySlug.get(sport.slug)),
        ]
          .filter((item): item is BlogTagChoice => Boolean(item))
          .filter(
            (item, index, list) => list.findIndex((other) => other.slug === item.slug) === index,
          );
        const sports = chips.filter((item) => categoryHit || tagMatches(item.label, needle));
        if (sports.length === 0) return null;
        return { slug: category.slug, label: category.label, sports };
      })
      .filter(
        (group): group is { slug: string; label: string; sports: BlogTagChoice[] } =>
          group !== null,
      );
    const topics = catalog.filter(
      (item) => item.kind === "topic" && tagMatches(item.label, needle),
    );
    return { sections, topics };
  }, [catalog, needle]);

  const typed = needle.length >= 2 ? choiceFrom(query, catalog) : null;
  const typedVisible =
    typed !== null &&
    !groups.sections.some((group) => group.sports.some((sport) => sport.slug === typed.slug)) &&
    !groups.topics.some((topic) => topic.slug === typed.slug);

  return (
    <div className="blog-tags" ref={rootRef}>
      <span className="blog-tags__label" id="blog-tags-label">Теги</span>
      <p className="blog-editor__hint" id="blog-tags-hint">Общие темы, по которым статью легче найти.</p>
      {selected.length > 0 ? (
        <div className="blog-tags__picked">
          {selected.map((tag) =>
            locked ? (
              <span key={tag.slug || tag.label} className="blog-tag is-on">
                {presentTagLabel(tag.label)}
              </span>
            ) : (
              <button
                key={tag.slug || tag.label}
                type="button"
                className="blog-tag is-on"
                onClick={() => toggle(tag)}
              >
                {presentTagLabel(tag.label)}
                <span aria-hidden="true"> ×</span>
              </button>
            ),
          )}
        </div>
      ) : null}
      {locked ? null : (
      <>
      <div className="blog-tags__entry">
        <input
          className="blog-tags__field"
          value={query}
          placeholder={selected.length > 0 ? "Ещё тег" : "Добавить вид спорта или тег"}
          aria-labelledby="blog-tags-label"
          aria-describedby="blog-tags-hint"
          aria-expanded={open}
          aria-controls="blog-tag-menu"
          maxLength={40}
          disabled={full}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            addTyped();
          }}
        />
        <button
          type="button"
          className={open ? "blog-tags__add is-on" : "blog-tags__add"}
          aria-label={open && !needle ? "Скрыть теги" : "Добавить тег"}
          aria-expanded={open}
          aria-controls="blog-tag-menu"
          disabled={full}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (query.trim()) {
              addTyped();
              return;
            }
            setOpen((value) => !value);
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>
      {open ? (
        <div id="blog-tag-menu" className="blog-tags__cloud" role="listbox">
          {typed && typedVisible ? (
            <button
              type="button"
              className="blog-tags__create"
              onMouseDown={(event) => event.preventDefault()}
              onClick={addTyped}
            >
              Добавить «{typed.label}»
            </button>
          ) : null}
          {groups.sections.map((group) => (
            <div key={group.slug} className="blog-tags__group">
              <h4>{presentTagLabel(group.label)}</h4>
              {group.sports.map((sport) => (
                <button
                  key={sport.slug}
                  type="button"
                  className={
                    selected.some((item) => item.slug === sport.slug)
                      ? "blog-tag is-on"
                      : "blog-tag"
                  }
                  aria-pressed={selected.some((item) => item.slug === sport.slug)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => toggle(sport)}
                >
                  {presentTagLabel(sport.label)}
                </button>
              ))}
            </div>
          ))}
          {groups.topics.length > 0 ? (
            <div className="blog-tags__group">
              <h4>Темы</h4>
              {groups.topics.map((topic) => (
                <button
                  key={topic.slug}
                  type="button"
                  className={
                    selected.some((item) => item.slug === topic.slug)
                      ? "blog-tag is-on"
                      : "blog-tag"
                  }
                  aria-pressed={selected.some((item) => item.slug === topic.slug)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => toggle(topic)}
                >
                  {presentTagLabel(topic.label)}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      </>
      )}
    </div>
  );
}
