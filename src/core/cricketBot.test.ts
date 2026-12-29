import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, botSkillForLevel } from './bot';
import { chooseCricketTarget, cricketBotDart } from './cricketBot';
import { cricketState } from './games/cricket';
import { d, ds } from './games/testDarts';
import { seededRng, type Rng } from './rng';
import type { Dart } from './dart';

const target = (darts: string, player: number, players = 2) =>
  chooseCricketTarget(cricketState(players, ds(darts)).players, player);

describe('chooseCricketTarget', () => {
  it('beginnt mit der 20', () => {
    expect(target('', 0)).toEqual(d('T20'));
  });

  it('geht zur nächsten offenen Zahl, wenn er nicht zurückliegt', () => {
    expect(target('T20 T19 0', 0)).toEqual(d('T18'));
  });

  it('punktet bei Rückstand auf der höchsten Zahl, die er zu und ein Gegner offen hat', () => {
    // Spieler 1 liegt mit 60 vorn; Spieler 2 hat 19 und 18 zu.
    expect(target('T20 T20 0 T19 T18 0', 1)).toEqual(d('T19'));
  });

  it('ohne Punktemöglichkeit schließt er auch bei Rückstand weiter, zuerst die Zahl des Führenden', () => {
    expect(target('T20 T20 0 0 0 0', 1)).toEqual(d('T20'));
  });

  it('wirft am Ende auf das Bull (als 25, das größere Feld)', () => {
    expect(target('T20 T19 T18 0 0 0 T17 T16 T15 0 0 0', 0)).toEqual(d('25'));
  });

  it('alles zu, aber hinten: punktet auf der höchsten offenen Zahl des Gegners', () => {
    const darts = '0 0 0 T20 T20 T20 T20 T19 T18 0 0 0 T17 T16 T15 0 0 0 BULL 25 0 0 0 0';
    expect(target(darts, 0)).toEqual(d('T19'));
  });
});

describe('cricketBotDart', () => {
  const skill = botSkillForLevel('schwer');

  it('wirft nur, wenn das Spiel läuft (sonst Programmierfehler)', () => {
    const won = cricketState(2, ds('T20 T19 T18 0 0 0 T17 T16 T15 0 0 0 BULL 25'));
    expect(won.over).toBe(true);
    expect(() => cricketBotDart(won, skill, seededRng(1))).toThrow('beendet');
  });

  function simulate(skills: readonly { targetAverage: number }[], rng: Rng) {
    const darts: Dart[] = [];
    let state = cricketState(skills.length, darts);
    while (!state.over && darts.length < 1500) {
      const s = skills[state.currentPlayer];
      if (s === undefined) throw new Error('Testaufbau');
      darts.push(cricketBotDart(state, s, rng));
      state = cricketState(skills.length, darts);
    }
    return state;
  }

  it('jede Stufe beendet jedes Spiel in vertretbarer Zeit', () => {
    const rng = seededRng(7);
    for (const { level } of BOT_LEVELS) {
      for (let i = 0; i < 20; i += 1) {
        const s = simulate([botSkillForLevel(level), botSkillForLevel(level)], rng);
        expect(s.over).toBe(true);
        expect(s.round).toBeLessThan(80);
      }
    }
  });

  it('stärkere Stufen treffen mehr und gewinnen meistens', () => {
    const rng = seededRng(11);
    const mpr = (level: 'leicht' | 'schwer' | 'profi') => {
      let sum = 0;
      for (let i = 0; i < 40; i += 1) sum += simulate([botSkillForLevel(level), botSkillForLevel(level)], rng).players[0]?.marksPerRound ?? 0;
      return sum / 40;
    };
    const [leicht, schwer, profi] = [mpr('leicht'), mpr('schwer'), mpr('profi')];
    expect(leicht).toBeLessThan(schwer);
    expect(schwer).toBeLessThan(profi);
    let wins = 0;
    for (let i = 0; i < 40; i += 1) {
      if (simulate([botSkillForLevel('leicht'), botSkillForLevel('schwer')], rng).winner === 1) wins += 1;
    }
    expect(wins).toBeGreaterThan(32);
  });
});
