import { useState } from 'react';
import { ErrorBanner } from './components/ErrorBanner';
import { BackupScreen } from './screens/BackupScreen';
import { CricketSetupScreen } from './screens/CricketSetupScreen';
import { GamePlayScreen } from './screens/GamePlayScreen';
import { HomeScreen } from './screens/HomeScreen';
import { PlayScreen } from './screens/PlayScreen';
import { PlayersScreen } from './screens/PlayersScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SetupScreen } from './screens/SetupScreen';
import { TrainingScreen, type TrainingChoice } from './screens/TrainingScreen';
import { StatsHost } from './StatsHost';
import { useStatsLink } from './statsLink';

type Screen =
  | { name: 'home' }
  | { name: 'players' }
  | { name: 'settings' }
  | { name: 'backup' }
  | { name: 'setup' }
  | { name: 'play'; matchId: string }
  | { name: 'training'; initial?: TrainingChoice }
  | { name: 'cricket' }
  | { name: 'playGame'; gameId: string };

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
      <StatsHost>
        <Screens />
      </StatsHost>
    </>
  );
}

function Screens() {
  const stats = useStatsLink();
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const goHome = () => {
    setScreen({ name: 'home' });
  };

  const goSetup = () => {
    setScreen({ name: 'setup' });
  };

  const goTraining = () => {
    setScreen({ name: 'training' });
  };
  const goCricket = () => {
    setScreen({ name: 'cricket' });
  };
  const playGame = (gameId: string) => {
    setScreen({ name: 'playGame', gameId });
  };

  switch (screen.name) {
    case 'home':
      return (
        <HomeScreen
          onNewGame={() => {
            setScreen({ name: 'setup' });
          }}
          onTraining={goTraining}
          onCricket={goCricket}
          onResumeGame={playGame}
          onStats={() => {
            stats?.open();
          }}
          onPlayers={() => {
            setScreen({ name: 'players' });
          }}
          onSettings={() => {
            setScreen({ name: 'settings' });
          }}
          onBackup={() => {
            setScreen({ name: 'backup' });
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
    case 'backup':
      return <BackupScreen onBack={goHome} />;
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
    case 'training':
      return (
        <TrainingScreen
          {...(screen.initial === undefined ? {} : { initial: screen.initial })}
          onBack={goHome}
          onStarted={playGame}
        />
      );
    case 'cricket':
      return <CricketSetupScreen onBack={goHome} onStarted={playGame} />;
    case 'playGame':
      return (
        <GamePlayScreen
          key={screen.gameId}
          gameId={screen.gameId}
          onAgain={playGame}
          onNew={(config, playerId) => {
            if (config.type === 'cricket') goCricket();
            else setScreen({ name: 'training', initial: { config, playerId } });
          }}
          onHome={goHome}
        />
      );
  }
}
