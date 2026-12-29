import { useEffect, useRef, useState } from 'react';
import { describeAppError } from '../app/appError';
import type { Participant } from '../app/ports';
import type { GameConfig } from '../core/games/game';
import { useServices } from './services';

interface StartGame {
  starting: boolean;
  start: (config: GameConfig, participants: readonly Participant[]) => Promise<void>;
}

/** Startet ein Trainingsspiel oder Cricket; Fehler werden gemeldet, der Bildschirm bleibt dann stehen. */
export function useStartGame(onStarted: (gameId: string) => void, onError: (message: string | null) => void): StartGame {
  const { gameService } = useServices();
  const [starting, setStarting] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const start = async (config: GameConfig, participants: readonly Participant[]) => {
    setStarting(true);
    onError(null);
    const result = await gameService.start(config, participants);
    // Inzwischen woanders: nicht zurückziehen; das Spiel steht auf der Startseite zum Fortsetzen.
    if (!mounted.current) return;
    setStarting(false);
    if (result.ok) onStarted(result.value.id);
    else onError(describeAppError(result.error));
  };
  return { starting, start };
}
