// Date helpers for the ingest pipeline. Kept CommonJS on purpose so plain
// `node -e` smoke checks can require this module with no build step.
//
// parse_date(iso) parses one strict `YYYY-MM-DD` calendar date and returns
// { year, month, day } as numbers; anything else throws a RangeError.

function parse_date(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso))
  if (m === null) throw new RangeError(`invalid date: ${String(iso)}`)
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) }
}

function is_leap_year(year) {
  const y = Number(year)
  return y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)
}

const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

function last_day_of_month(iso) {
  const d = parse_date(iso)
  if (d.month !== 2) return MONTH_LENGTHS[d.month - 1]
  return is_leap_year(d.year) ? 29 : 28
}

function next_month(iso) {
  const d = parse_date(iso)
  const month = d.month === 12 ? 1 : d.month + 1
  const year = d.month === 12 ? d.year + 1 : d.year
  return `${year}-${String(month).padStart(2, '0')}-01`
}

module.exports = { parse_date, is_leap_year, last_day_of_month, next_month }
