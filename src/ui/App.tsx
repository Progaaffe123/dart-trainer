import { useState } from 'react';
import { HomeScreen } from './screens/HomeScreen';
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
      // Platzhalter: Task 11 ersetzt diesen Bildschirm.
      return (
        <main className="screen">
          <h1>Spiel läuft</h1>
          <p>Spiel-ID: {screen.matchId}</p>
          <button type="button" className="btn" onClick={goHome}>
            Zur Startseite
          </button>
        </main>
      );
  }
}
