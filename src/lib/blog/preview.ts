/** The address an article will have. A draft with no slug has none. */
export function blogArticlePath(category: string, slug: string): string | null {
  if (!slug) return null;
  if (!category) return `/blog/${slug}`;
  return `/blog/${category}/${slug}`;
}

/** Staff may open a pending, rejected, or hidden article at that address. A draft stays closed. */
export function blogOpensForStaff(status: string): boolean {
  return (
    status === "pending" || status === "rejected" || status === "hidden" || status === "published"
  );
}

/** The sentence above a private preview. The public page is a different address. */
export function blogPreviewNote(status: string, submission: string) {
  if (
    status === "published" &&
    (submission === "editing" || submission === "pending" || submission === "rejected")
  ) {
    return "Так будут выглядеть изменения. На сайте пока прежняя статья.";
  }
  if (status === "published") return "Так статья выглядит на сайте.";
  if (status === "pending") {
    return "Так статью видите только вы. Она на модерации и на сайте ещё не открыта.";
  }
  if (status === "hidden") return "Статья скрыта. Так её видит сотрудник.";
  if (status === "rejected") return "Так статью видите только вы. На сайте её нет.";
  return "Так статью видите только вы. На сайте её ещё нет.";
}
