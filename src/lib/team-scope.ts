/**
 * Team-scoped data filtering helpers.
 *
 * "All Teams" (teamId = null) returns everything the user has access to at org level.
 * When a team is active, only data belonging to that team is returned.
 *
 * Filtering strategy:
 * - Clients: direct ClientTeam join table
 * - Quotations/Invoices: indirect via clientId → ClientTeam
 * - CalendarEvents: indirect via assignedToId → TeamMember
 */

/** Where-clause fragment for client team filtering (many-to-many via ClientTeam). */
export function clientTeamWhere(teamId: string | null | undefined) {
  if (!teamId) return {};
  return { clientTeams: { some: { teamId } } } as const;
}

/** Where-clause fragment for quotation team filtering (via clientId → ClientTeam). */
export function quotationTeamWhere(teamId: string | null | undefined) {
  if (!teamId) return {};
  return { client: { clientTeams: { some: { teamId } } } } as const;
}

/** Where-clause fragment for invoice team filtering (via clientId → ClientTeam). */
export function invoiceTeamWhere(teamId: string | null | undefined) {
  if (!teamId) return {};
  return { client: { clientTeams: { some: { teamId } } } } as const;
}

/** Where-clause fragment for calendar event team filtering (via assignedTo → TeamMember). */
export function calendarTeamWhere(teamId: string | null | undefined) {
  if (!teamId) return {};
  return { assignedTo: { teamMemberships: { some: { teamId } } } } as const;
}
