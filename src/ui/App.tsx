import { useState } from 'react';
import { ErrorBanner } from './components/ErrorBanner';
import { HomeScreen } from './screens/HomeScreen';
import { PlayScreen } from './screens/PlayScreen';
import { PlayersScreen } from './screens/PlayersScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SetupScreen } from './screens/SetupScreen';

type Screen =
  | { name: 'home' }
  | { name: 'players' }
  | { name: 'settings' }
  | { name: 'setup' }
  | { name: 'play'; matchId: string };

export const STORAGE_FALLBACK_MESSAGE =
  'Speicher nicht verfügbar – Spiele werden nur bis zum Schließen der App behalten.';

interface AppProps {
  /** Die Daten liegen nur im Arbeitsspeicher; der Hinweis bleibt dauerhaft sichtbar. */
  inMemoryFallback?: boolean;
}

export function App({ inMemoryFallback = false }: AppProps) {
  return (
    <>
      {inMemoryFallback && <ErrorBanner message={STORAGE_FALLBACK_MESSAGE} />}
      <Screens />
    </>
  );
}

function Screens() {
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const goHome = () => {
    setScreen({ name: 'home' });
  };

  const goSetup = () => {
    setScreen({ name: 'setup' });
  };

  switch (screen.name) {
    case 'home':
      return (
        <HomeScreen
          onNewGame={() => {
            setScreen({ name: 'setup' });
          }}
          onPlayers={() => {
            setScreen({ name: 'players' });
          }}
          onSettings={() => {
            setScreen({ name: 'settings' });
          }}
          onResume={(matchId) => {
            setScreen({ name: 'play', matchId });
          }}
        />
      );
    case 'players':
      return <PlayersScreen onBack={goHome} />;
    case 'settings':
      return <SettingsScreen onBack={goHome} />;
    case 'setup':
      return (
        <SetupScreen
          onBack={goHome}
          onStarted={(matchId) => {
            setScreen({ name: 'play', matchId });
          }}
        />
      );
    case 'play':
      return <PlayScreen matchId={screen.matchId} onNewGame={goSetup} onHome={goHome} />;
  }
}
