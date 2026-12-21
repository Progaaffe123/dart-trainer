import type { VisitTotalError } from './visitTotal';

/** Fehler beim Anwenden eines Ereignisses. */
export type X01Error = { code: 'MATCH_OVER' } | { code: 'VISIT_IN_PROGRESS' } | VisitTotalError;
