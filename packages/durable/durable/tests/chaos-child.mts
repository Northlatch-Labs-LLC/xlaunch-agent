/**
 * Chaos helper: admits `count` keys as fast as the journal allows, writing
 * one ack file per DURABLE admission, then exits 0. The parent SIGKILLs it
 * mid-loop; the property under test is that whatever the child acknowledged
 * survives the kill, and nothing acknowledged can ever be admitted again.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ExactlyOnceLog } from "../src/exactly-once.js";

const [dir, ackDir, countArg] = process.argv.slice(2);
const count = Number(countArg);
if (!dir || !ackDir || !Number.isInteger(count)) {
  console.error("usage: chaos-child.mts <journal-dir> <ack-dir> <count>");
  process.exit(2);
}
const log = ExactlyOnceLog.open(dir);
for (let i = 0; i < count; i += 1) {
  if (log.admit(`chaos-${i}`)) {
    writeFileSync(join(ackDir, String(i)), "1");
  }
}
writeFileSync(join(ackDir, "done"), "1");
log.close();
process.exit(0);
