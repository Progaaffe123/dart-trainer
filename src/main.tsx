import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BackupService } from './app/backupService';
import { GameService } from './app/gameService';
import { createInMemoryStore } from './app/inMemoryRepositories';
import { MatchService } from './app/matchService';
import { PlayerService } from './app/playerService';
import { SettingsService } from './app/settingsService';
import { StatsService } from './app/statsService';
import { selectStore } from './app/storeSelection';
import { seededRng } from './core/rng';
import { requestPersistentStorage } from './storage/db';
import { createDexieStore } from './storage/dexieRepositories';
import { App } from './ui/App';
import { ServicesProvider } from './ui/services';
import './ui/styles.css';

/** Kompositionswurzel: erzeugt Speicher und Dienste und reicht sie per Kontext an die UI. */
function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? Date.now();
}

async function bootstrap(): Promise<void> {
  const container = document.getElementById('root');
  if (container === null) {
    throw new Error('Wurzelelement #root fehlt in index.html');
  }
  // Ohne IndexedDB (z. B. privater Modus) läuft die App im Arbeitsspeicher, mit Dauerhinweis.
  const { store, inMemoryFallback } = await selectStore(createDexieStore(), createInMemoryStore);
  const clock = () => new Date();
  const idGen = () => crypto.randomUUID();
  const services = {
    matchService: new MatchService(store.matches, seededRng(randomSeed()), clock, idGen),
    gameService: new GameService(store.games, seededRng(randomSeed()), clock, idGen),
    playerService: new PlayerService(store.players, clock, idGen),
    settingsService: new SettingsService(store.settings),
    statsService: new StatsService(store.matches, store.games),
    backupService: new BackupService(store.backup, clock),
  };

  // Speicher vor automatischem Löschen schützen; blockiert das Rendern nicht, ein Nein ist in Ordnung.
  void requestPersistentStorage();

  createRoot(container).render(
    <StrictMode>
      <ServicesProvider services={services}>
        <App inMemoryFallback={inMemoryFallback} />
      </ServicesProvider>
    </StrictMode>,
  );
}

void bootstrap();
