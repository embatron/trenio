import { useEffect, useRef } from "react";

import { CabinetModal } from "@/components/cabinet";
import { DialogCloseButton } from "@/components/dialog-close";
import { isTrainerEmbedMessage } from "@/lib/clubs/trainer-embed";

/** Trainer page content in a dialog. The visitor stays on the club page. */
export function TrainerPageDialog({
  slug,
  name,
  onClose,
  onTrainer,
}: {
  slug: string;
  name?: string;
  onClose: () => void;
  onTrainer?: (slug: string) => void;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);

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

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.source !== frameRef.current?.contentWindow) return;
      if (!isTrainerEmbedMessage(event.data)) return;
      if (event.data.action === "close") {
        onClose();
        return;
      }
      onTrainer?.(event.data.slug);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onClose, onTrainer]);

  const title = name?.trim() || "Тренер";
  const hash =
    typeof window !== "undefined" && window.location.hash === "#reviews" ? "#reviews" : "";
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
          ref={frameRef}
          className="trainer-page-dialog__frame"
          title={title}
          src={`/trainers/${encodeURIComponent(slug)}?embed=1&src=catalog${hash}`}
          onLoad={() => {
            const frame = frameRef.current;
            if (!frame) return;
            try {
              const loc = frame.contentWindow?.location;
              if (!loc || loc.href === "about:blank" || loc.pathname.startsWith("/trainers/"))
                return;
              if (loc.pathname === window.location.pathname) {
                onClose();
                return;
              }
              window.location.assign(`${loc.pathname}${loc.search}${loc.hash}`);
            } catch {
              /* The frame left this origin. */
            }
          }}
        />
      </div>
    </CabinetModal>
  );
}
