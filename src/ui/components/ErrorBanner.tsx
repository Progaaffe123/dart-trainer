interface ErrorBannerProps {
  message: string;
  /** Ohne `onDismiss` bleibt die Meldung stehen (z. B. Speicherwarnung). */
  onDismiss?: () => void;
}

export function ErrorBanner({ message, onDismiss }: ErrorBannerProps) {
  return (
    <div className="error-banner" role="alert">
      <span className="error-banner__text">{message}</span>
      {onDismiss !== undefined && (
        <button type="button" className="btn btn--small" onClick={onDismiss} aria-label="Meldung schließen">
          ✕
        </button>
      )}
    </div>
  );
}
