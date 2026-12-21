import { useState } from 'react';
import { HomeScreen } from './screens/HomeScreen';
import { PlayScreen } from './screens/PlayScreen';
import { PlayersScreen } from './screens/PlayersScreen';
import { SetupScreen } from './screens/SetupScreen';

type Screen =
  | { name: 'home' }
  | { name: 'players' }
  | { name: 'setup' }
  | { name: 'play'; matchId: string };

export function App() {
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
          onResume={(matchId) => {
            setScreen({ name: 'play', matchId });
          }}
        />
      );
    case 'players':
      return <PlayersScreen onBack={goHome} />;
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
