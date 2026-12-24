import { useEffect } from "react";

import { CabinetModal } from "@/components/cabinet";
import { DialogCloseButton } from "@/components/dialog-close";

/** Trainer page content in a dialog. The visitor stays on the club page. */
export function TrainerPageDialog({
  slug,
  name,
  onClose,
}: {
  slug: string;
  name?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.documentElement.classList.add("is-trainer-dialog");
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("is-trainer-dialog");
    };
  }, [onClose]);

  const title = name?.trim() || "Тренер";
  return (
    <CabinetModal className="cabinet-modal--trainer-page" onClick={onClose}>
      <div
        className="trainer-page-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <DialogCloseButton onClick={onClose} />
        <iframe
          className="trainer-page-dialog__frame"
          title={title}
          src={`/trainers/${encodeURIComponent(slug)}?embed=1&src=catalog`}
        />
      </div>
    </CabinetModal>
  );
}
