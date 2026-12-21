/** Fehler beim Anwenden eines Ereignisses. Wird in Task 4 um Summen-Fehler erweitert. */
export type X01Error = { code: 'MATCH_OVER' } | { code: 'VISIT_IN_PROGRESS' };
