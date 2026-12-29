import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildMatchView } from '../../app/matchView';
import { MATCH_SCHEMA_VERSION, type StoredMatch } from '../../app/ports';
import { createDart, MISS, type Dart } from '../../core/dart';
import { addEvent, newMatch, type X01Config, type X01Match } from '../../core/x01/match';
import { Scoreboard } from './Scoreboard';

const CONFIG: X01Config = { startScore: 501, inMode: 'straight', outMode: 'double', legsToWinSet: 1, setsToWinMatch: 1 };

function t20(): Dart {
  const d = createDart(20, 3);
  if (!d.ok) throw new Error('Testaufbau');
  return d.value;
}

function hit(number: number, multiplier: 1 | 3): Dart {
  const d = createDart(number, multiplier);
  if (!d.ok) throw new Error('Testaufbau');
  return d.value;
}

/** Bot beginnt; nach drei Aufnahmen des Bots und Fehlwürfen von Andy steht der Bot auf 52 am Zug. */
function botOn52(): StoredMatch {
  const fresh = newMatch(CONFIG, 2);
  if (!fresh.ok) throw new Error('Testaufbau');
  let match: X01Match = fresh.value;
  const misses = [MISS, MISS, MISS];
  const to52 = [hit(19, 3), hit(20, 1), hit(12, 1)];
  const darts = [t20(), t20(), t20(), ...misses, t20(), t20(), t20(), ...misses, ...to52, ...misses];
  for (const dart of darts) {
    const next = addEvent(match, { type: 'dart', dart });
    if (!next.ok) throw new Error('Testaufbau');
    match = next.value;
  }
  return {
    schemaVersion: MATCH_SCHEMA_VERSION,
    id: 'm',
    createdAt: 'x',
    updatedAt: 'x',
    finishedAt: null,
    abortedAt: null,
    participants: [
      { kind: 'bot', name: 'Bot', skill: { targetAverage: 60 } },
      { kind: 'human', playerId: 'a' },
    ],
    match,
    eventOrigins: darts.map((_, i) => (Math.floor(i / 3) % 2 === 0 ? 'bot' : 'human')),
  };
}

describe('Scoreboard Checkout-Vorschlag', () => {
  it('zeigt während des Bot-Zugs den Vorschlag des Bots auf seiner Karte, ohne Lieblingsdoppel', () => {
    const players = [{ id: 'a', name: 'Andy', createdAt: 'x' }];
    render(<Scoreboard view={buildMatchView(botOn52(), players, { preferredDouble: 16 })} />);
    // Mit D16 hieße der Weg S20 D16; der Bot bekommt den Standard.
    expect(screen.getByLabelText('Bot Vorschlag')).toHaveTextContent(/^S12 D20$/);
    expect(screen.getByLabelText('Andy Vorschlag')).toHaveTextContent(/^$/);
  });
});
