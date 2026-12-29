const DART_FIELDS = [0, 1, 2] as const;

/** Die drei Dart-Felder einer Aufnahme. */
export function VisitDarts({ name, darts }: { name: string; darts: readonly string[] }) {
  return (
    <div className="card__darts" aria-label={`${name} Darts`}>
      {DART_FIELDS.map((i) => (
        <span key={i} className="card__dart">
          {darts[i] ?? ''}
        </span>
      ))}
    </div>
  );
}
