import { useRef } from "react";
import {
  BtnBulletList,
  BtnClearFormatting,
  BtnNumberedList,
  Editor,
  EditorProvider,
  Toolbar,
  createButton,
  createDropdown,
} from "react-simple-wysiwyg";

import {
  ReviewImageClip,
  ReviewImageDraft,
  appendReviewImages,
  type ReviewDraftImage,
} from "@/components/review-photos";
import { REVIEW_IMAGE_MAX_COUNT } from "@/lib/reviews/images";
import { pastedReviewHtml } from "@/lib/catalog/review-html";

const AboutBlockStyle = createDropdown("Стиль", [
  ["Обычный текст", "formatBlock", "P"],
  ["Заголовок", "formatBlock", "H2"],
  ["Подзаголовок", "formatBlock", "H3"],
  ["Цитата", "formatBlock", "BLOCKQUOTE"],
]);

const BtnBold = createButton("Жирный", <span className="review-mark">B</span>, "bold");
const BtnItalic = createButton(
  "Курсив",
  <span className="review-mark review-mark--italic">I</span>,
  "italic",
);

function insertHtml(field: HTMLElement, html: string) {
  field.focus();
  if (document.execCommand("insertHTML", false, html)) return;
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return;
  const range = selection.getRangeAt(0);
  if (!field.contains(range.commonAncestorContainer)) return;
  range.deleteContents();
  const template = document.createElement("template");
  template.innerHTML = html;
  const last = template.content.lastChild;
  range.insertNode(template.content);
  if (last) {
    range.setStartAfter(last);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

export function ReviewEditor({
  value,
  onChange,
  invalid = false,
  placeholder = "Как прошли занятия",
  attachment,
  blocks = false,
}: {
  value: string;
  onChange: (html: string) => void;
  invalid?: boolean;
  placeholder?: string;
  /** Club about: paragraph, heading, subheading, and quote. */
  blocks?: boolean;
  /** Pictures stay on the editor bar and never enter the text. */
  attachment?: {
    files: ReviewDraftImage[];
    disabled: boolean;
    error: string | null;
    onChange: (files: ReviewDraftImage[]) => void;
    onError: (message: string | null) => void;
  };
}) {
  const filesRef = useRef(attachment?.files ?? []);
  filesRef.current = attachment?.files ?? [];

  function takePictures(list: File[]) {
    if (!attachment) return;
    void appendReviewImages(list, filesRef.current).then((result) => {
      attachment.onChange(result.files);
      attachment.onError(result.error);
    });
  }

  return (
    <div className={invalid ? "review-editor is-invalid" : "review-editor"}>
      <EditorProvider>
        <Editor
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onPaste={(event) => {
            const data = event.clipboardData;
            if (!data) return;
            const pictures = [...data.files].filter((file) => file.type.startsWith("image/"));
            if (attachment && pictures.length > 0) {
              event.preventDefault();
              takePictures(pictures);
            }
            const html = data.getData("text/html");
            const text = data.getData("text/plain");
            if (!html.trim() && !text) {
              if (pictures.length > 0) event.preventDefault();
              return;
            }
            event.preventDefault();
            const clean = pastedReviewHtml(html, text, blocks ? { blocks: true } : undefined);
            if (!clean) return;
            insertHtml(event.currentTarget, clean);
          }}
          placeholder={placeholder}
        >
          <Toolbar>
            {blocks ? <AboutBlockStyle aria-label="Стиль блока" /> : null}
            <BtnBold title="Жирный" />
            <BtnItalic title="Курсив" />
            <BtnBulletList title="Список" />
            <BtnNumberedList title="Нумерованный список" />
            <BtnClearFormatting title="Убрать оформление" />
            {attachment ? (
              <ReviewImageClip
                disabled={attachment.disabled || attachment.files.length >= REVIEW_IMAGE_MAX_COUNT}
                onFiles={takePictures}
              />
            ) : null}
          </Toolbar>
          {attachment && attachment.files.length > 0 ? (
            <ReviewImageDraft
              files={attachment.files}
              onChange={attachment.onChange}
              onError={attachment.onError}
            />
          ) : null}
          {attachment?.error ? (
            <p className="review-form__error review-image-error">{attachment.error}</p>
          ) : null}
        </Editor>
      </EditorProvider>
    </div>
  );
}
