import { useStatsLink } from '../statsLink';

/** Kopfzeile der Bildschirme außerhalb des Spiels: zurück und zur Statistik. */
export function TopBar({ onBack }: { onBack: () => void }) {
  const stats = useStatsLink();
  return (
    <div className="topbar">
      <button type="button" className="btn btn--small" onClick={onBack}>
        ← Zurück
      </button>
      {stats !== null && (
        <button
          type="button"
          className="btn btn--small"
          onClick={() => {
            stats.open();
          }}
        >
          Statistik
        </button>
      )}
    </div>
  );
}
