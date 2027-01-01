import { CLOCK_FIELD_NAMES, doubleName, DOUBLES_ORDER_NAMES } from '../../app/gameView';
import type { ClockField } from '../../core/games/aroundTheClock';
import { CHECK_IN_ATTEMPTS } from '../../core/games/checkIn';
import { DOUBLES_DARTS, DOUBLES_IN_ORDER, type DoublesConfig } from '../../core/games/doubles';
import type { TrainingConfig } from '../../core/games/game';
import { LADDER_ROUNDS } from '../../core/games/ladder';
import { SCORING_TARGETS, SCORING_VISITS } from '../../core/games/scoring';
import { Choice } from './Choice';

const FIELDS: readonly ClockField[] = ['any', 'double', 'triple'];
const ORDERS: readonly DoublesConfig['order'][] = ['sequence', 'random'];

function numbers<T extends number>(values: readonly T[], label: (value: T) => string = String) {
  return values.map((value) => ({ value, label: label(value) }));
}

interface TrainingRulesProps {
  config: TrainingConfig;
  onChange: (config: TrainingConfig) => void;
}

/** Die einstellbaren Regeln der gewählten Übung. */
export function TrainingRules({ config, onChange }: TrainingRulesProps) {
  switch (config.type) {
    case 'aroundTheClock':
      return (
        <Choice
          legend="Was zählt als Treffer?"
          name="field"
          options={FIELDS.map((f) => ({ value: f, label: CLOCK_FIELD_NAMES[f] }))}
          value={config.field}
          onChange={(field) => {
            onChange({ ...config, field });
          }}
        />
      );
    case 'doubles':
      return (
        <>
          <Choice
            legend="Reihenfolge"
            name="order"
            options={ORDERS.map((o) => ({ value: o, label: DOUBLES_ORDER_NAMES[o] }))}
            value={config.order}
            onChange={(order) => {
              // Eine frühere Auslosung gilt nicht weiter; „zufällig“ lost erst der Start aus.
              onChange({ ...config, order, sequence: DOUBLES_IN_ORDER });
            }}
          />
          <Choice
            legend="Darts pro Doppel"
            name="dartsPerDouble"
            options={numbers(DOUBLES_DARTS)}
            value={config.dartsPerDouble}
            onChange={(dartsPerDouble) => {
              onChange({ ...config, dartsPerDouble });
            }}
          />
        </>
      );
    case 'checkIn':
      return (
        <>
          <Choice
            legend="Versuche"
            name="attempts"
            options={numbers(CHECK_IN_ATTEMPTS)}
            value={config.attempts}
            onChange={(attempts) => {
              onChange({ ...config, attempts });
            }}
          />
          <Choice
            legend="Dein Doppel"
            name="double"
            options={numbers(DOUBLES_IN_ORDER, doubleName)}
            value={config.target}
            onChange={(target) => {
              onChange({ ...config, target });
            }}
          />
        </>
      );
    case 'bobs27':
      return null;
    case 'ladder':
      return (
        <Choice
          legend="Versuche"
          name="rounds"
          options={numbers(LADDER_ROUNDS)}
          value={config.rounds}
          onChange={(rounds) => {
            onChange({ ...config, rounds });
          }}
        />
      );
    case 'scoring':
      return (
        <>
          <Choice
            legend="Ziel"
            name="target"
            options={numbers(SCORING_TARGETS, (t) => `T${String(t)}`)}
            value={config.target}
            onChange={(target) => {
              onChange({ ...config, target });
            }}
          />
          <Choice
            legend="Aufnahmen"
            name="visits"
            options={numbers(SCORING_VISITS)}
            value={config.visits}
            onChange={(visits) => {
              onChange({ ...config, visits });
            }}
          />
        </>
      );
  }
}
