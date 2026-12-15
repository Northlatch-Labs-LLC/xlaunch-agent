/**
 * Append-only write-ahead journal with crash-safe appends and torn-tail
 * recovery. One JSON entry per line; every append is flushed and fsynced
 * before `append` returns, so an entry is durable the moment the caller
 * hears back. On open the journal replays seq-numbered entries and
 * truncates the first non-committed tail — an entry is committed if and
 * only if its line terminates with a newline and carries the expected
 * sequence number, so recovery yields either the whole entry or nothing,
 * never a half-read one.
 *
 * Single-writer by design: the admission boundary is per-host, and the
 * writer is expected to hold an exclusive claim (the session or workflow
 * lock). Multi-writer coordination is intentionally out of scope here.
 * @module @xlaunch/durable/journal
 */
import { closeSync, existsSync, fsyncSync, ftruncateSync, mkdirSync, openSync, readFileSync, writeSync } from 'node:fs'
import { join } from 'node:path'

/** Single committed record stored inside a {@link Journal}. */
export interface JournalEntry {
  /** Strictly increasing, 1-based, gapless within one journal file. */
  readonly seq: number
  /** Entry payload, e.g. `["admit", key]` or `["spend", amount, note?]`. */
  readonly e: unknown[]
}

const NEWLINE = 10

/** Append-only fsync-backed write-ahead journal with torn-tail recovery. */
export class Journal {
  private fd: number
  private nextSeq: number

  private constructor(readonly path: string, fd: number, nextSeq: number) {
    this.fd = fd
    this.nextSeq = nextSeq
  }

  /**
   * Opens (creating if absent) `<dir>/journal.log` and replays every
   * committed entry into `replay`. A tail without its newline terminator,
   * or a line that fails to parse or breaks the sequence, ends the replay
   * and is truncated away before the journal accepts new appends.
   * @param dir - directory housing `journal.log`.
   * @param replay - visitor invoked once per committed entry during open.
   * @returns open {@link Journal} positioned for new appends.
   */
  static open(dir: string, replay: (entry: JournalEntry) => void): Journal {
    mkdirSync(dir, { recursive: true })
    const path = join(dir, 'journal.log')
    if (!existsSync(path)) {
      return new Journal(path, openSync(path, 'a'), 1)
    }
    const raw = readFileSync(path)
    let offset = 0
    let seq = 1
    let tornAt = -1
    while (offset < raw.length) {
      const stop = raw.indexOf(NEWLINE, offset)
      if (stop === -1) {
        // An unterminated tail was never committed, however complete it looks.
        tornAt = offset
        break
      }
      let entry: JournalEntry | undefined
      try {
        const candidate = JSON.parse(raw.subarray(offset, stop).toString('utf8')) as JournalEntry
        if (Number.isInteger(candidate.seq) && candidate.seq === seq && Array.isArray(candidate.e)) {
          entry = candidate
        }
      } catch {
        // Corrupt line: ends the replay and is truncated below.
      }
      if (entry === undefined) {
        tornAt = offset
        break
      }
      replay(entry)
      seq += 1
      offset = stop + 1
    }
    if (tornAt >= 0) {
      const truncateFd = openSync(path, 'r+')
      ftruncateSync(truncateFd, tornAt)
      closeSync(truncateFd)
    }
    return new Journal(path, openSync(path, 'a'), seq)
  }

  /**
   * Appends one entry and makes it durable (write + fsync) before returning.
   * @param e - JSON-serializable tuple payload to persist.
   * @returns committed entry including its assigned sequence number.
   */
  append(e: unknown[]): JournalEntry {
    const entry: JournalEntry = { seq: this.nextSeq, e }
    writeSync(this.fd, Buffer.from(JSON.stringify(entry) + '\n', 'utf8'))
    fsyncSync(this.fd)
    this.nextSeq += 1
    return entry
  }

  /** Close the underlying journal file descriptor. */
  close(): void {
    closeSync(this.fd)
  }
}
