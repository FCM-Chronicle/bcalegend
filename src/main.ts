import './style.css';
import { TrainingGame } from './systems/trainingMode';
import { GameHud } from './ui/hud';
import type { HudSnapshot } from './core/types';

function bootstrap(): void {
  const canvasContainer = document.getElementById('canvas-container');
  const hudRoot = document.getElementById('hud-root');
  if (!canvasContainer || !hudRoot) {
    throw new Error('Missing #canvas-container or #hud-root in index.html');
  }

  let hud: GameHud | null = null;
  let game: TrainingGame | null = null;

  const onHudUpdate = (snapshot: HudSnapshot) => {
    hud?.update(snapshot);
  };

  game = new TrainingGame(canvasContainer, onHudUpdate);
  hud = new GameHud(hudRoot, {
    onStartDrill: (id) => game!.startDrill(id),
    onStartMatch: () => game!.startMatch(false),
    onStartLeagueMatch: () => game!.startLeagueMatch(),
    onQuickSim: () => game!.quickSimRound(),
    onDismissSeasonSummary: () => game!.dismissSeasonSummary(),
    onAllocateStat: (stat) => game!.allocateStat(stat),
    onBuyCoachCamp: () => game!.buyCoachCamp(),
    onAcceptTransfer: (clubId) => game!.acceptTransfer(clubId),
    onNextSeason: () => game!.advanceNextSeason(),
    onResetCareer: () => game!.resetFullCareer(),
    onCallPass: () => game!.callForPass(),
    onLoftPass: () => game!.triggerLoftPass(),
    onSaveProfile: (p) => game!.updateProfile(p),
    onSelectDrill: (id) => game!.loadDrill(id, true),
    onResume: () => game!.resume(),
    onPause: () => game!.togglePause(),
    onRetry: () => game!.nextAttempt(),
    onNextDrill: () => game!.nextDrill(),
    onMenu: () => game!.returnToMenu(),
    onToggleMute: () => game!.toggleMute(),
    onRecallBall: () => game!.recallBallToFeet(),
    onSkill: (id) => game!.triggerSkill(id),
    onVirtualMove: (x, y) => game!.input.setVirtualMove(x, y),
    onVirtualShoot: (pressed) => game!.input.setVirtualShoot(pressed),
    onVirtualCurve: (dir) => game!.input.setVirtualCurve(dir),
    onVirtualSprint: (pressed) => game!.input.setVirtualSprint(pressed),
  });

  // Sync initial menu career stats immediately after HUD mounts
  game.emitInitialHud();

  // Expose minimal debug handle for automated inspection (safe read/trigger)
  (window as unknown as { __SOCCER_GAME__?: TrainingGame }).__SOCCER_GAME__ = game;
}

bootstrap();
