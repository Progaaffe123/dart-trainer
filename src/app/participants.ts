import { validateBotSkill } from '../core/bot';
import type { EventOrigin, Participant, Player } from './ports';

export const UNKNOWN_PLAYER_NAME = 'Unbekannter Spieler';

export function participantName(p: Participant, players: readonly Player[]): string {
  if (p.kind === 'bot') return p.name;
  return players.find((x) => x.id === p.playerId)?.name ?? UNKNOWN_PLAYER_NAME;
}

/** Problem eines einzelnen Teilnehmers als verständlicher Text, sonst `null`. */
export function describeParticipantProblem(participants: readonly Participant[]): string | null {
  for (const p of participants) {
    if (p.kind === 'human' && p.playerId.trim() === '') {
      return 'Ein menschlicher Spieler hat keine Kennung.';
    }
    if (p.kind === 'bot' && !validateBotSkill(p.skill).ok) {
      return 'Die Stärke des Bots ist ungültig (Average 20 bis 110).';
    }
  }
  return null;
}

/**
 * Herkunft der Ereignisse nach einem Rückgängig: ohne die letzte menschliche Eingabe und alle
 * Bot-Darts danach. `null`, wenn es keine menschliche Eingabe gibt.
 */
export function originsAfterUndo(origins: readonly EventOrigin[]): EventOrigin[] | null {
  const last = origins.lastIndexOf('human');
  return last < 0 ? null : origins.slice(0, last);
}
