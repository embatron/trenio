/** Where «Переписка была удалена пользователем» sits among the loaded messages. */

export function clearedNoticeIndex(
  messages: readonly { createdAt: string }[],
  clearedAt: string | null,
  hasEarlier: boolean,
): number {
  if (!clearedAt) return messages.length;
  const stamp = Date.parse(clearedAt);
  if (!Number.isFinite(stamp)) return messages.length;
  const firstAfter = messages.findIndex((message) => Date.parse(message.createdAt) > stamp);
  if (firstAfter === -1) return messages.length;
  if (firstAfter === 0 && hasEarlier) return -1;
  return firstAfter;
}
