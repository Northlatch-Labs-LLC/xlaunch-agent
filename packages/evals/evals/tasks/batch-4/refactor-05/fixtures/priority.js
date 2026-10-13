// Support triage. classify() is the load-bearing path the pager and the
// support dashboard both read, and support tooling greps its exact output
// strings. It has accreted: the level ladder is one five-deep if/else, the
// urgency rule is an inline three-clause predicate, and every reader has to
// hold the whole thing in their head.
function classify(ticket) {
  let level = 0
  if (ticket.sev <= 2) {
    level = 3
  } else if (ticket.plan === 'enterprise' && ticket.sev <= 4) {
    level = 2
  } else if (ticket.region === 'eu' && ticket.dataClass === 'pii') {
    level = 2
  } else if (ticket.sev <= 3) {
    level = 1
  }
  if (level >= 2 && (ticket.tags.includes('pager') || ticket.sev === 1)) {
    level = 3
  }
  const urgent = ticket.sev <= 2 || (ticket.plan === 'enterprise' && ticket.ageHours < 24) || ticket.tags.includes('pager')
  if (urgent && level === 0) {
    level = 1
  }
  return 'L' + level + '-' + (urgent ? 'urgent' : 'normal')
}

module.exports = { classify }
