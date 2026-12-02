/**
 * One SMS a day for a phone login, the card owner or the plain user.
 * The other person spoke last, the mailbox is not confirmed, and «Сообщения» is on.
 * A message from an admin does not qualify.
 * A second message the same Europe/Minsk day does not send another SMS.
 *
 * Cron, 09:00 Europe/Minsk. The server clock is UTC, and Belarus has no daylight saving:
 *   0 6 * * * cd /var/www/html/trenio && npm run messages:phone-sms
 *
 * `--dry` prints slugs and sends nothing.
 * `--link --slug <slug>` is the one-off note with the thread URL.
 */
import { closeDb } from "../src/db/index";
import { logCaught } from "../src/lib/log/logger";
import { runPhoneMessageSms } from "../src/lib/messages/phone-sms";

const dry = process.argv.includes("--dry");
const link = process.argv.includes("--link");
const slugAt = process.argv.indexOf("--slug");
const slug = slugAt >= 0 ? process.argv[slugAt + 1] ?? "" : "";

async function main() {
  if (link && !slug) throw new Error("Для ссылки нужен --slug.");
  const result = await runPhoneMessageSms({ dry, linkSlug: link ? slug : "" });
  console.info(JSON.stringify({ dry, today: result.today, people: result.people, sent: result.sent, skipped: result.skipped }));
}

main()
  .catch((error) => {
    logCaught("sms", "sms.message", error);
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await closeDb();
  });
