/**
 * Day-before reminder for a confirmed booking.
 * Both the client and the card owner. A confirmed mailbox gets the letter.
 * A phone login with no mailbox gets one SMS. «Сообщения» must be on.
 *
 * Cron, 09:00 Europe/Minsk. The server clock is UTC, and Belarus has no daylight saving:
 *   0 6 * * * cd /var/www/html/trenio && npm run messages:session-remind
 *
 * `--dry` prints the due rows and sends nothing.
 */
import { closeDb } from "../src/db/index";
import { logCaught } from "../src/lib/log/logger";
import { runSessionReminders } from "../src/lib/messages/session-remind";

const dry = process.argv.includes("--dry");

async function main() {
  const result = await runSessionReminders({ dry });
  console.info(JSON.stringify({
    dry,
    tomorrow: result.tomorrow,
    people: result.people.length,
    sent: result.sent,
    skipped: result.skipped,
  }));
}

main()
  .catch((error) => {
    logCaught("sms", "sms.session", error);
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await closeDb();
  });
