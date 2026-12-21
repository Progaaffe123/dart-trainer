import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MatchService } from './app/matchService';
import { PlayerService } from './app/playerService';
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

const store = createDexieStore();
const clock = () => new Date();
const idGen = () => crypto.randomUUID();
const services = {
  matchService: new MatchService(store.matches, seededRng(randomSeed()), clock, idGen),
  playerService: new PlayerService(store.players, clock, idGen),
};

// Speicher vor automatischem Löschen schützen; blockiert das Rendern nicht, ein Nein ist in Ordnung.
void requestPersistentStorage();

const container = document.getElementById('root');
if (container === null) {
  throw new Error('Wurzelelement #root fehlt in index.html');
}
createRoot(container).render(
  <StrictMode>
    <ServicesProvider services={services}>
      <App />
    </ServicesProvider>
  </StrictMode>,
);
