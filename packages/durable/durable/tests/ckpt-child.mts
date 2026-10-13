/**
 * Resume-demo helper: runs COUNT steps through the checkpointer with each
 * step's side effect guarded by exactly-once admission, acking each
 * completed step. The parent SIGKILLs it mid-flight and then resumes the
 * same loop; the property under test is that no step's side effect ever
 * ran twice and no step was lost.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { Checkpointer } from "../src/checkpoint.js";
import { ExactlyOnceLog } from "../src/exactly-once.js";

const [dir, sideDir, ackDir, countArg] = process.argv.slice(2);
const count = Number(countArg);
if (!dir || !sideDir || !ackDir || !Number.isInteger(count)) {
  console.error("usage: ckpt-child.mts <ckpt-dir> <side-dir> <ack-dir> <count>");
  process.exit(2);
}
const ckpt = Checkpointer.open(dir);
const side = ExactlyOnceLog.open(sideDir);
for (let i = 0; i < count; i += 1) {
  ckpt.runOnce(`step-${i}`, () => {
    if (side.admit(`exec-${i}`)) {
      writeFileSync(join(sideDir, `exec-${i}`), "1");
    }
    return { v: i * 2 };
  });
  writeFileSync(join(ackDir, String(i)), "1");
}
writeFileSync(join(ackDir, "done"), "1");
ckpt.close();
side.close();
process.exit(0);
