import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { hitView } from '../../app/hitView';
import { ds } from '../../core/games/testDarts';
import { HitPanel } from './HitPanel';

const ANDY = { name: 'Andy', view: hitView({ darts: ds('T20 T20 S20 BULL 0'), unrecorded: 0 }) };
const BEA = { name: 'Bea', view: hitView({ darts: ds('S5'), unrecorded: 0 }) };

function field(container: HTMLElement, id: string): Element {
  const found = container.querySelector(`[data-field="${id}"]`);
  if (found === null) throw new Error(`Feld ${id} fehlt`);
  return found;
}

function brightness(container: HTMLElement, id: string): number {
  return Number(field(container, id).querySelector('.board__heat')?.getAttribute('fill-opacity') ?? 0);
}

describe('HitPanel', () => {
  it('zeigt je Zahl Einzeltreffer und Prozent, dazu die Darts daneben', () => {
    render(<HitPanel participants={[ANDY]} />);
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows.map((r) => [...r.children].map((c) => c.textContent))).toEqual([
      ['Zahl', 'Single', 'Double', 'Triple', 'Gesamt', 'Anteil'],
      ['20', '1', '0', '2', '3', '60 %'],
      ['Bull', '0', '1', '–', '1', '20 %'],
      ['Daneben', '', '', '', '1', '20 %'],
    ]);
  });

  it('färbt häufiger getroffene Felder heller und leere gar nicht', () => {
    const { container } = render(<HitPanel participants={[ANDY]} />);
    expect(brightness(container, '20-3')).toBe(1);
    expect(brightness(container, '20-1')).toBeLessThan(1);
    expect(brightness(container, '20-1')).toBeGreaterThan(0.2);
    expect(brightness(container, '5-1')).toBe(0);
  });

  it('nennt beim Antippen Feld, Treffer und Anteil', async () => {
    const { container } = render(<HitPanel participants={[ANDY]} />);
    expect(screen.getByText('Tippe auf ein Feld, um die Treffer zu sehen.')).toBeInTheDocument();
    await userEvent.click(field(container, '20-3'));
    expect(screen.getByRole('status')).toHaveTextContent('Triple 20: 2 Treffer (40 %)');
    await userEvent.click(field(container, '1-2'));
    expect(screen.getByRole('status')).toHaveTextContent('Double 1: nicht getroffen');
  });

  it('wechselt zwischen den Teilnehmern', async () => {
    render(<HitPanel participants={[ANDY, BEA]} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Bea' }));
    expect(screen.getByRole('row', { name: /^5 1 0 0 1 100 %/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /^20/ })).not.toBeInTheDocument();
  });

  it('bietet bei einem Teilnehmer keine Auswahl an', () => {
    render(<HitPanel participants={[ANDY]} />);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('nennt Darts, deren Feld nicht bekannt ist, und die Annahme bei „Jedes Feld zählt“', () => {
    const view = hitView({ darts: ds('S1 0'), unrecorded: 6 }, { singlesAssumed: true, missesAreTargetOnly: true });
    render(<HitPanel participants={[{ name: 'Andy', view }]} />);
    expect(screen.getByText(/6 Darts aus Summeneingaben fehlen hier/)).toBeInTheDocument();
    expect(screen.getByText(/zählt jeder Treffer als Single/)).toBeInTheDocument();
    expect(screen.getByText(/heißt „Daneben“ nur: Ziel verfehlt/)).toBeInTheDocument();
  });

  it('erklärt eine leere Ansicht', () => {
    const { rerender } = render(<HitPanel participants={[{ name: 'Andy', view: hitView({ darts: [], unrecorded: 0 }) }]} />);
    expect(screen.getByText('Noch keine Darts.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    rerender(<HitPanel participants={[{ name: 'Andy', view: hitView({ darts: [], unrecorded: 3 }) }]} />);
    expect(screen.getByText(/3 Darts aus Summeneingaben fehlen hier/)).toBeInTheDocument();
  });
});
