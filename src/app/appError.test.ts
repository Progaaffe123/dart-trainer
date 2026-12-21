import { describe, expect, it } from 'vitest';
import { describeAppError } from './appError';

describe('describeAppError', () => {
  it('TOO_FEW_DARTS nennt Rest und Mindestanzahl', () => {
    expect(describeAppError({ code: 'GAME', error: { code: 'TOO_FEW_DARTS', remaining: 100, minDarts: 2 } })).toBe(
      'Mit 100 Rest braucht ein Checkout mindestens 2 Darts.',
    );
  });
});
