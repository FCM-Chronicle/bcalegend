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
    onStartUcl: () => game!.startUcl(),
    onStartUclMatch: () => game!.startUclMatch((proceed) => hud!.playUclIntroVideo(proceed)),
    onStartIntlMatch: () => game!.startIntlMatch(),
    onDevStartIntl: (comp) => game!.startDevInternationalCampaign(comp),
    onPlayBallonDor3D: (winnerName, clubId, season, subtitle) =>
      game!.playBallonDor3DCutscene(winnerName, clubId, season, subtitle),
    onPlayNxgn3D: (name, clubId, season, rank, age, ovr) =>
      game!.playNxgn3DCutscene(name, clubId, season, rank, age, ovr),
    onSetMatchPlayStyle: (style) => game!.setMatchPlayStyle(style),
    onStartSecondHalf: () => game!.startSecondHalf(),
    onQuickSim: () => game!.quickSimRound(),
    onDismissSeasonSummary: () => game!.dismissSeasonSummary(),
    onAllocateStat: (stat) => game!.allocateStat(stat),
    onBuyCoachCamp: () => game!.buyCoachCamp(),
    onBuyExtraTraining: () => game!.buyExtraTraining(),
    onBuyRecoveryCare: () => game!.buyRecoveryCare(),
    onBuySkillSession: () => game!.buySkillSession(),
    onBuyShopItem: (itemId) => game!.buyShopItem(itemId),
    onEquipBootItem: (itemId) => game!.equipBootItem(itemId),
    onAcceptTransfer: (clubId) => game!.acceptTransfer(clubId),
    onCounterOffer: (clubId) => game!.sendCounterOffer(clubId),
    onRenewContract: () => game!.renewContract(),
    onNextSeason: () => game!.advanceNextSeason(),
    onResetCareer: () => game!.resetFullCareer(),
    onCheatOvr88: () => game!.activateCheatOvr88(),
    onSkipCutscene: () => game!.skipCutscene(),
    onExportSave: () => game!.exportSaveFile(),
    onImportSave: (raw) => game!.importSaveFileText(raw),
    onGetSaveSlots: () => game!.getSaveSlots(),
    onSaveSlot: (idx) => game!.saveToSlot(idx),
    onLoadSlot: (idx) => game!.loadFromSlot(idx),
    onDeleteSlot: (idx) => game!.deleteSaveSlot(idx),
    onSetMouseSensitivity: (sens) => game!.setMouseSensitivity(sens),
    onSetSkyPreset: (preset) => game!.setSkyPreset(preset),
    onSetWeatherPreset: (preset) => game!.setWeatherPreset(preset),
    onSetGraphicsQuality: (tier) => game!.setGraphicsQuality(tier),
    onDevPreviewCutscene: (kind) => game!.devPreviewCutscene(kind),
    onDevSetStadiumTier: (tier) => game!.devSetStadiumTier(tier),
    onDevBumpAge: (delta) => game!.devBumpAge(delta),
    onRetire: () => game!.retireCareer(),
    onCallPass: () => game!.callForPass(),
    onTriggerRun: () => game!.input.triggerRun(),
    onLoftPass: () => game!.triggerLoftPass(),
    onTackle: () => game!.triggerTackle(),
    onCelebrate: (move) => game!.triggerCelebration(move),
    onSkipPostGoal: () => game!.skipPostGoal(),
    onExportReplay: () => game!.exportReplayVideo(),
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
    onVirtualLoft: (pressed) => game!.input.setVirtualLoft(pressed),
    onPromoteShootToLoft: () => game!.input.promoteVirtualShootToLoft(),
    onCancelVirtualShoot: () => game!.input.cancelVirtualShoot(),
    onVirtualCurve: (dir) => game!.input.setVirtualCurve(dir),
    onVirtualSprint: (pressed) => game!.input.setVirtualSprint(pressed),
  });

  // Sync initial menu career stats immediately after HUD mounts
  game.setPkShootoutHandler((req) => hud!.playPkShootout(req));
  game.emitInitialHud();

  // Expose minimal debug handle for automated inspection (safe read/trigger)
  (window as unknown as { __SOCCER_GAME__?: TrainingGame }).__SOCCER_GAME__ = game;
}

bootstrap();
