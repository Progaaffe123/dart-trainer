import type { PlayQueue } from '../usePlayQueue';
import { ErrorBanner } from './ErrorBanner';

interface PlayBannersProps {
  input: Pick<PlayQueue<never>, 'error' | 'dismissError' | 'storageWarning' | 'notice' | 'dismissNotice' | 'botStalled'>;
  isBotTurn: boolean;
}

/** Fehler und Hinweise der Eingabeschlange; ein Speicherfehler ist nur beim hängenden Bot-Wurf schließbar. */
export function PlayBanners({ input, isBotTurn }: PlayBannersProps) {
  const stalled = input.botStalled && isBotTurn;
  return (
    <>
      {input.error !== null && (
        <ErrorBanner
          message={stalled ? `${input.error} Mit ✕ wird der Bot-Wurf erneut versucht.` : input.error}
          {...(input.storageWarning && !stalled ? {} : { onDismiss: input.dismissError })}
        />
      )}
      {input.notice !== null && <ErrorBanner message={input.notice} onDismiss={input.dismissNotice} />}
    </>
  );
}
