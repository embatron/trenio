import { useEffect, useState } from "react";

import { PhotoImage } from "@/components/photo-image";

/** Approved square mark. Shown when a portrait is missing or will not load. */
export const DEFAULT_AVATAR_SRC = "/brand/trenio-avatar-square.svg";

export function UserAvatar({
  name,
  src,
  size = 40,
  fit = false,
}: {
  name: string;
  src?: string | null;
  size?: number;
  /** Size comes from the card. The circle stays narrower than the card. */
  fit?: boolean;
}) {
  const photo = src?.trim() ?? "";
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [photo]);

  return (
    <span
      className={fit ? "user-avatar user-avatar--fit" : "user-avatar"}
      style={fit ? undefined : { width: size, height: size }}
      aria-hidden="true"
    >
      {photo && !failed ? (
        <PhotoImage
          key={photo}
          src={photo}
          alt=""
          preset={fit ? "card" : "avatar"}
          sizes={fit ? "188px" : undefined}
          width={size}
          height={size}
          onFinalError={() => setFailed(true)}
        />
      ) : (
        <img className="user-avatar__mark" src={DEFAULT_AVATAR_SRC} alt="" width={size} height={size} />
      )}
    </span>
  );
}
