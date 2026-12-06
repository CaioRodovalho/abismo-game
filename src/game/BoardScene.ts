import { CAMPAIGN_ART_DIR, CAMPAIGN_DIRT, CAMPAIGN_TERRAIN, CAMPAIGN_TILES, CAMPAIGN_WALL, campaignTileKey, gradeCampaignTerrain } from './campaignArt.ts';
import { GEM_ART } from './assetPaths.ts';
import * as Phaser from 'phaser';
import { barrierUp, doorsOpen, exitOpen, fallSign, geyserPhase, isCrawler, isRail, isWasp, lightMap, step as ruleStep, type Recorder } from '../core/rules.ts';
import { DX, DY, Floor, Obj, ROLE, type Dir, type GameEvent, type RegionId, type State } from '../core/types.ts';
import { buildLanternGround, buildMiner, buildShadow, buildTextures } from './art.ts';
import { DIG_END, diggingFrame, digImpact, digMovement, walkFrame } from './minerMotion.ts';
import { buildSoilPieces, soilPieceKey, SOIL_PIECES } from './soilArt.ts';
import { sfx } from './audio.ts';
import type { View } from './miner.ts';
import { haptic } from './platform.ts';
import { REGIONS } from './regions.ts';
import { prefersReducedMotion } from './visualMotion.ts';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ObjSprite {
  img: Phaser.GameObjects.Image;
  cell: number;
  type: number;
}

const DEPTH = { floor: 0, obj: 10, player: 20, fx: 30, top: 40 };
/** Tempos das animações (ms): passo, deslize contínuo, quadro em que só o mundo se mexe e salto do cogumelo. */
const STEP_MS = 110;
const SLIDE_MS = 62;
const FALL_MS = 66;
const HOP_MS = 300;

/** O que o explorador está fazendo (define o quadro mostrado a cada frame). */
type Act = 'idle' | 'walk' | 'dig' | 'push' | 'hurt' | 'cheer' | 'jump';

/**
 * Cena principal: desenha o tabuleiro e anima as transições entre estados.
 * A cena não conhece as regras: recebe "quadros" (estados intermediários) e os interpola.
 */
export class BoardScene extends Phaser.Scene {
  private campaignArt = false;
  private soilCampaignArt = false;
  private region: RegionId = 'forest';
  private state!: State;
  private cs = 48;
  private ox = 0;
  private oy = 0;
  private floorImgs: Phaser.GameObjects.Image[] = [];
  private objs = new Map<number, ObjSprite>();
  private player!: Phaser.GameObjects.Image;
  private vignette!: Phaser.GameObjects.Image;
  private frame!: Phaser.GameObjects.Graphics;
  private outfit = '';
  /** Direção do corpo do explorador: frente, lado ou costas. */
  private view: View = 'front';
  private act: Act = 'idle';
  private actT0 = 0;
  private actDur = 0;
  /** Passos dados (alterna a perna da frente). */
  private steps = 0;
  /** Posição lógica do explorador (os tweens movem isto; o update aplica pulo e achatamento). */
  private pl = { x: 0, y: 0, hop: 0, squash: 0, size: 1 };
  private plScale = 1;
  private nextBlink = 0;
  private blinkUntil = 0;
  /** Eventos do turno em andamento (para escolher andar, cavar ou empurrar). */
  private turn = { dig: false, push: false };
  private shadow!: Phaser.GameObjects.Image;
  private lanternSpill!: Phaser.GameObjects.Image;
  private lanternPreview = false;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private chunks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private rect: Rect = { x: 0, y: 0, w: 100, h: 100 };
  private animTick = 0;
  private facing = 1;
  private feedbackOffsets = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  private exitCue?: Phaser.GameObjects.Image;
  private rewindGhost?: Phaser.GameObjects.Image;
  private boardVisuals = new Set<() => void>();
  private soilRegion?: RegionId;
  private soilHits = new Set<number>();
  private walkTail = -1;
  private walkAxis = 0;
  busy = false;
  /** Chamado quando o jogador faz um gesto de movimento. */
  /** `repeat` = passo extra de um arrasto contínuo (não entra na fila se o explorador estiver ocupado). */
  onInput: (d: Dir, repeat: boolean) => void = () => {};
  /** Cor do modo de jogo (filete da moldura). */
  private modeColor = 0x8a6a3a;
  /** Posição (em px do canvas) para onde os diamantes voam. */
  gemTarget = () => ({ x: 0, y: 0 });
  private ready!: Promise<void>;
  private readyResolve!: () => void;

  // ---------- Modo Juntos: o segundo explorador (em `state.p2`) ----------
  private coop = false;
  private mate!: Phaser.GameObjects.Image;
  private mateShadow!: Phaser.GameObjects.Image;
  /** Brilho no chão de cada explorador: laranja = Brasa, azul = Geada. */
  private auras: Phaser.GameObjects.Image[] = [];
  private m = { x: 0, y: 0, hop: 0, squash: 0, size: 1 };
  private mView: View = 'front';
  private mAct: Act = 'idle';
  private mT0 = 0;
  private mDur = 0;
  private mSteps = 0;
  private mFacing = 1;
  private mateOutfit = '';

  constructor() {
    super('board');
    this.ready = new Promise((r) => (this.readyResolve = r));
  }

  whenReady() {
    return this.ready;
  }

  preload() {
    for (const tile of CAMPAIGN_TILES) this.load.image(campaignTileKey(tile), `${CAMPAIGN_ART_DIR}/${tile}.webp`);
    this.load.svg(campaignTileKey('exit-open'), `${CAMPAIGN_ART_DIR}/exit-open.svg`, { width: 128, height: 128 });
    this.load.svg('gem', GEM_ART, { width: 128, height: 128 });
    this.load.image('wasp0', 'assets/ui/wasp-sprite-0.webp');
    this.load.image('wasp1', 'assets/ui/wasp-sprite-1.webp');
  }

  create() {
    buildTextures({
      add: (key, canvas) => {
        if (!this.textures.exists(key)) this.textures.addCanvas(key, canvas);
      },
    });
    this.setOutfit('classic', 'basic');
    this.frame = this.add.graphics().setDepth(-1);
    this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
    buildShadow({ add: (key, canvas) => this.textures.addCanvas(key, canvas) });
    buildLanternGround({ add: (key, canvas) => this.textures.addCanvas(key, canvas) });
    this.lanternSpill = this.add.image(0, 0, 'lantern:spill').setDepth(DEPTH.player - 3)
      .setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.shadow = this.add.image(0, 0, 'shadow').setDepth(DEPTH.player - 1).setVisible(false);
    this.player = this.add.image(0, 0, 'miner:front:idle0').setDepth(DEPTH.player).setVisible(false);
    this.setMateOutfit('polar', 'basic');
    this.mateShadow = this.add.image(0, 0, 'shadow').setDepth(DEPTH.player - 1).setVisible(false);
    this.mate = this.add.image(0, 0, 'mate:front:idle0').setDepth(DEPTH.player).setVisible(false);
    this.auras = [0xff8a3a, 0x7fd0ff].map((tint) =>
      this.add.image(0, 0, 'spark').setDepth(DEPTH.player - 2).setTint(tint).setBlendMode(Phaser.BlendModes.ADD).setVisible(false),
    );
    this.vignette = this.add.image(0, 0, 'vignette').setOrigin(0, 0).setDepth(DEPTH.fx - 1).setVisible(false);
    this.sparks = this.add.particles(0, 0, 'spark', {
      speed: { min: 60, max: 260 },
      lifespan: { min: 300, max: 650 },
      scale: { start: 0.9, end: 0 },
      alpha: { start: 1, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    this.sparks.setDepth(DEPTH.fx);
    this.chunks = this.add.particles(0, 0, 'chunk', {
      speed: { min: 80, max: 260 },
      angle: { min: 200, max: 340 },
      gravityY: 900,
      lifespan: { min: 350, max: 600 },
      scale: { start: 1, end: 0.3 },
      rotate: { min: 0, max: 360 },
      emitting: false,
    });
    this.chunks.setDepth(DEPTH.fx);
    this.dust = this.add.particles(0, 0, 'spark', {
      speed: { min: 10, max: 50 },
      angle: { min: 180, max: 360 },
      lifespan: { min: 260, max: 460 },
      scale: { start: 0.55, end: 1.3 },
      alpha: { start: 0.45, end: 0 },
      gravityY: -30,
      emitting: false,
    });
    this.dust.setDepth(DEPTH.player - 1);
    this.setupInput();
    this.time.addEvent({ delay: 380, loop: true, callback: () => this.ambient() });
    this.readyResolve();
  }

  // ---------- Layout ----------

  setRect(r: Rect) {
    this.rect = r;
    if (this.state) this.layout();
  }

  // ---------- Covil das Sombras: escuridão ----------

  private fog?: Phaser.GameObjects.Graphics;
  private fogOn = true;

  /** Liga/desliga a escuridão (o editor do Criativo desliga para enxergar o que está montando). */
  setFog(on: boolean) {
    this.fogOn = on;
    if (this.state) this.drawFog(this.state);
  }

  /**
   * Só enxerga até 2 casas da lanterna (a 3ª fica na penumbra) e tudo que as tochas acesas
   * iluminam. Diamantes, saída e tochas apagadas brilham de leve no escuro para dar rumo.
   */
  private drawFog(s: State) {
    if (this.region !== 'shadow' || !this.fogOn) {
      this.fog?.clear();
      return;
    }
    this.fog ??= this.add.graphics().setDepth(DEPTH.player - 3);
    const g = this.fog;
    g.clear();
    const light = lightMap(s);
    const cs = this.cs;
    const px = [s.p, ...(s.p2 !== undefined ? [s.p2] : [])].map((p) => [p % s.w, Math.floor(p / s.w)]);
    for (let i = 0; i < s.obj.length; i++) {
      const x = i % s.w;
      const y = Math.floor(i / s.w);
      const d = Math.min(...px.map(([a, b]) => Math.abs(a - x) + Math.abs(b - y)));
      const seen = light[i] ? 1 : d <= 2 ? 1 : d === 3 ? 0.45 : 0;
      if (seen >= 1) continue;
      const cx = this.ox + x * cs;
      const cy = this.oy + y * cs;
      g.fillStyle(0x05040a, (1 - seen) * 0.94);
      g.fillRect(cx, cy, cs, cs);
      if (seen > 0) continue;
      const o = s.obj[i];
      const glint = o === Obj.GEM ? 0x7fe6ff : o === Obj.TORCH ? 0xffb45a : s.floor[i] === Floor.EXIT ? 0x7fffb0 : 0;
      if (o === Obj.SHADE) {
        // Olhos do vulto brilham no escuro: dá para ver o perigo chegando.
        g.fillStyle(0xd8c8ff, 0.8);
        g.fillCircle(cx + cs * 0.38, cy + cs * 0.44, Math.max(1.5, cs * 0.05));
        g.fillCircle(cx + cs * 0.62, cy + cs * 0.44, Math.max(1.5, cs * 0.05));
      }
      if (glint) {
        g.fillStyle(glint, 0.55);
        g.fillCircle(cx + cs / 2, cy + cs / 2, Math.max(2, cs * 0.09));
        g.fillStyle(glint, 0.15);
        g.fillCircle(cx + cs / 2, cy + cs / 2, cs * 0.24);
      }
    }
  }

  // ---------- Ruínas Invertidas: aviso da gravidade invertida ----------

  private gravGfx?: Phaser.GameObjects.Graphics;

  /** Com a gravidade invertida, uma faixa âmbar com setas fica no alto do tabuleiro (é para lá que as rochas caem). */
  private drawGravity(s: State) {
    if (!s.grav) {
      this.gravGfx?.clear();
      return;
    }
    this.gravGfx ??= this.add.graphics().setDepth(DEPTH.fx - 2);
    const g = this.gravGfx;
    g.clear();
    const cs = this.cs;
    const x0 = this.ox;
    const y0 = this.oy;
    const W = s.w * cs;
    for (let k = 0; k < 6; k++) {
      g.fillStyle(0xffb43a, 0.24 * (1 - k / 6));
      g.fillRect(x0, y0 + k * cs * 0.07, W, cs * 0.07);
    }
    g.fillStyle(0xffd27a, 0.85);
    const n = Math.max(2, Math.floor(s.w / 2));
    for (let k = 0; k < n; k++) {
      const cx = x0 + ((k + 0.5) * W) / n;
      const cy = y0 + cs * 0.5;
      const r = cs * 0.13;
      g.fillTriangle(cx - r, cy + r * 0.6, cx + r, cy + r * 0.6, cx, cy - r * 0.8);
    }
  }

  // ---------- Cogumelo: prévia do salto ----------

  private jumpGfx?: Phaser.GameObjects.Graphics;

  /**
   * Com o explorador ao lado de um cogumelo, mostra para onde ele seria jogado se pisasse nele
   * vindo dali: um arco pontilhado e um anel na casa de pouso (só se o salto der certo).
   */
  private drawJumpHints(s: State) {
    this.jumpGfx ??= this.add.graphics().setDepth(DEPTH.fx - 3);
    const g = this.jumpGfx;
    g.clear();
    if (s.dead || s.won || this.coop) return;
    const x0 = s.p % s.w;
    const y0 = Math.floor(s.p / s.w);
    for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
      const mx = x0 + DX[d];
      const my = y0 + DY[d];
      if (mx < 0 || my < 0 || mx >= s.w || my >= s.h) continue;
      const m = my * s.w + mx;
      if (s.floor[m] !== Floor.MUSHROOM) continue;
      const rec: Recorder = { events: [], frames: [] };
      const next = ruleStep(s, d, rec, true);
      const hop = rec.events.find((e) => e.t === 'bounce');
      if (!next || !hop || hop.t !== 'bounce') continue;
      const a = this.pos(m);
      const b = this.pos(hop.b);
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2 - this.cs * 0.9;
      g.fillStyle(0x7dffd4, 0.75);
      for (let k = 1; k < 12; k++) {
        const t = k / 12;
        const x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * cx + t * t * b.x;
        const y = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * cy + t * t * b.y;
        g.fillCircle(x, y, this.cs * 0.035);
      }
      g.lineStyle(Math.max(2, this.cs * 0.04), 0x7dffd4, 0.8);
      g.strokeCircle(b.x, b.y, this.cs * 0.3);
    }
  }

  private layout() {
    const { w, h } = this.state;
    const r = this.rect;
    this.cs = Math.floor(Math.min(r.w / w, r.h / h));
    this.ox = Math.round(r.x + (r.w - this.cs * w) / 2);
    this.oy = Math.round(r.y + (r.h - this.cs * h) / 2);
    this.floorImgs.forEach((img, i) => this.place(img, i, 1.002));
    for (const o of this.objs.values()) this.place(o.img, o.cell, this.objScale(o.type));
    this.placePlayer(this.state.p);
    if (this.coop) {
      const q = this.pos(this.state.p2!);
      this.m.x = q.x;
      this.m.y = q.y;
    }
    this.drawFrame();
    this.drawFog(this.state);
    this.drawGravity(this.state);
    this.drawJumpHints(this.state);
    this.vignette.setPosition(0, 0);
    this.vignette.setDisplaySize(this.scale.width, this.scale.height);
  }

  private pos(i: number) {
    const x = i % this.state.w;
    const y = Math.floor(i / this.state.w);
    return { x: this.ox + (x + 0.5) * this.cs, y: this.oy + (y + 0.5) * this.cs };
  }

  private place(img: Phaser.GameObjects.Image, i: number, scale = 1) {
    const p = this.pos(i);
    img.setPosition(p.x, p.y);
    img.setDisplaySize(this.cs * scale, this.cs * scale);
  }

  private objScale(type: number) {
    if (this.campaignArt && type === Obj.GEM) return 0.95;
    return type === Obj.WALL || type === Obj.DIRT ? 1.02 : type === Obj.GEM || type === Obj.KEY ? 0.86 : 1;
  }

  // ---------- Construção ----------

  loadBoard(state: State, region: RegionId, animate = true, campaignArt = false) {
    this.clearTurnCues();
    this.region = region;
    this.campaignArt = campaignArt && CAMPAIGN_TILES.every((tile) => this.textures.exists(campaignTileKey(tile)))
      && this.textures.exists(campaignTileKey('exit-open'));
    this.state = state;
    if (this.campaignArt) this.prepareCampaignTerrain(region);
    if (!prefersReducedMotion()) this.prepareSoil();
    this.soilHits.clear();
    this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
    this.floorImgs.forEach((f) => f.destroy());
    this.floorImgs = [];
    for (const o of this.objs.values()) o.img.destroy();
    this.objs.clear();
    for (let i = 0; i < state.floor.length; i++) {
      this.floorImgs.push(this.add.image(0, 0, this.floorKey(state, i)).setDepth(DEPTH.floor));
    }
    for (let i = 0; i < state.obj.length; i++) {
      if (state.obj[i] !== Obj.NONE) this.createObj(state, i, false);
    }
    this.resetPlayer();
    this.coop = state.p2 !== undefined;
    this.resetMate();
    this.vignette.setVisible(true);
    this.layout();
    if (!animate || prefersReducedMotion()) {
      // Editor do Criativo: redesenha a cada pincelada, sem a animação de entrada.
      this.drawFog(state);
      this.drawGravity(state);
      return;
    }
    // Entrada suave do tabuleiro.
    const all = [...this.floorImgs, ...[...this.objs.values()].map((o) => o.img)];
    for (const img of all) {
      const y = img.y;
      img.setAlpha(0);
      img.y = y + this.cs * 0.25;
      this.tweens.add({ targets: img, alpha: 1, y, duration: 260, delay: Math.random() * 160, ease: 'Sine.easeOut' });
    }
    // O explorador desce do alto e aterrissa com um achatamento.
    this.pl.hop = this.cs * 2.2;
    this.player.setAlpha(0);
    this.tweens.add({ targets: this.player, alpha: 1, duration: 120, delay: 200 });
    this.tweens.add({
      targets: this.pl,
      hop: 0,
      duration: 420,
      delay: 200,
      ease: 'Quad.easeIn',
      onComplete: () => {
        this.pl.squash = 0.22;
        this.puff(this.state.p, 5);
      },
    });
    if (this.coop) {
      this.m.hop = this.cs * 2.2;
      this.mate.setAlpha(0);
      this.tweens.add({ targets: this.mate, alpha: 1, duration: 120, delay: 320 });
      this.tweens.add({
        targets: this.m,
        hop: 0,
        duration: 420,
        delay: 320,
        ease: 'Quad.easeIn',
        onComplete: () => {
          this.m.squash = 0.22;
          if (this.state.p2 !== undefined) this.puff(this.state.p2, 5);
        },
      });
    }
  }

  private resetMate() {
    this.resetFeedbackOffset(1);
    this.tweens.killTweensOf(this.m);
    this.tweens.killTweensOf(this.mate);
    this.mView = 'front';
    this.mFacing = 1;
    this.mSteps = 0;
    this.m.hop = 0;
    this.m.squash = 0;
    this.m.size = 1;
    this.mAct = 'idle';
    this.mate.setVisible(this.coop).setTexture('mate:front:idle0').setAlpha(1).setAngle(0).clearTint().setFlipX(false);
    this.mateShadow.setVisible(this.coop).setAlpha(1);
    for (const a of this.auras) a.setVisible(this.coop);
  }

  private resetPlayer() {
    this.resetFeedbackOffset(0);
    this.tweens.killTweensOf(this.pl);
    this.tweens.killTweensOf(this.player);
    this.view = 'front';
    this.facing = 1;
    this.steps = 0;
    this.walkTail = -1;
    this.pl.hop = 0;
    this.pl.squash = 0;
    this.pl.size = 1;
    this.setAct('idle');
    this.player.setVisible(true).setTexture('miner:front:idle0').setAlpha(1).setAngle(0).clearTint().setFlipX(false);
    this.shadow.setVisible(true).setAlpha(1);
  }

  private placePlayer(i: number) {
    const p = this.pos(i);
    this.pl.x = p.x;
    this.pl.y = p.y;
    this.plScale = (this.cs * 1.1) / this.player.width;
  }

  private setAct(kind: Act, dur = 0) {
    this.act = kind;
    this.actT0 = this.time.now;
    this.actDur = dur;
  }

  /** Poeira nos pés do explorador. */
  private puff(i: number, n = 2) {
    if (!this.state || prefersReducedMotion()) return;
    const p = this.pos(i);
    this.dust.setParticleTint(Phaser.Display.Color.HexStringToColor(REGIONS[this.region].palette.dirt).color);
    this.dust.explode(n, p.x, p.y + this.cs * 0.38);
  }

  /** Escolhe o quadro do explorador e aplica pulo, achatamento e sombra (roda a cada frame). */
  update(time: number) {
    if (this.coop && this.state) this.updateMate(time);
    if (!this.state || !this.player.visible) return;
    const reduced = prefersReducedMotion();
    const t = time - this.actT0;
    // Só o quadro volta à frente em repouso: a direção do turno fica intacta.
    const atRest = this.lanternPreview && this.act === 'idle' && !this.busy;
    const v = atRest ? 'front' : this.view;
    let key: string;
    switch (this.act) {
      case 'walk': {
        const prog = Math.min(1, t / Math.max(1, this.actDur));
        key = `miner:${v}:walk${walkFrame(this.steps, t, this.actDur)}`;
        this.pl.hop = reduced ? 0 : Math.sin(prog * Math.PI) * this.cs * 0.025;
        if (prog >= 1) this.setAct('idle');
        break;
      }
      case 'jump': {
        // Salto do cogumelo: arco de parábola, estica subindo, inclina para a frente e achata ao pousar.
        const prog = Math.min(1, t / Math.max(1, this.actDur));
        key = prog < 0.5 ? `miner:${v}:walk3` : `miner:${v}:walk9`;
        this.pl.hop = 4 * this.jumpH * prog * (1 - prog);
        this.pl.squash = prog < 0.45 ? -0.13 * (1 - prog / 0.45) : prog > 0.8 ? -0.06 : 0;
        this.player.setAngle(v === 'side' ? this.facing * 9 * Math.sin(prog * Math.PI) : 0);
        if (prog >= 1) {
          this.player.setAngle(0);
          this.pl.hop = 0;
          this.pl.squash = 0.24;
          this.puff(this.state.p, 4);
          this.setAct('idle');
        }
        break;
      }
      case 'dig':
        key = `miner:${v}:dig${diggingFrame(t, this.actDur)}`;
        if (t >= DIG_END) this.setAct('idle');
        break;
      case 'push':
        key = `miner:${v}:push`;
        if (t > this.actDur + 80) this.setAct('idle');
        break;
      case 'hurt':
        key = 'miner:hurt';
        break;
      case 'cheer':
        key = 'miner:cheer';
        break;
      default: {
        if (time > this.nextBlink) {
          this.blinkUntil = time + 130;
          this.nextBlink = time + 2200 + Math.random() * 2800;
        }
        key = time < this.blinkUntil ? `miner:${v}:blink` : `miner:${v}:idle${Math.floor(time / 620) % 2}`;
        if (this.pl.hop > 0 && !this.tweens.isTweening(this.pl)) this.pl.hop *= 0.7;
      }
    }
    if (reduced && this.act !== 'hurt' && this.act !== 'cheer') key = `miner:${v}:idle0`;
    if (this.lanternPreview && this.act !== 'hurt' && this.act !== 'cheer') {
      this.player.setFlipX(v === 'side' && this.facing < 0);
    }
    if (this.player.texture.key !== key) this.player.setTexture(key);
    if (Math.abs(this.pl.squash) > 0.002) this.pl.squash *= 0.84;
    else this.pl.squash = 0;
    const s = this.plScale * this.pl.size;
    const sq = reduced ? 0 : this.pl.squash;
    const h = this.player.height * s;
    this.player.setScale(s * (1 + sq), s * (1 - sq));
    const kick = this.feedbackOffsets[0];
    this.player.setPosition(this.pl.x + kick.x, this.pl.y + kick.y - this.pl.hop + h * 0.42 * sq);
    // A sombra fica no chão e encolhe quando ele sobe.
    const lift = Math.min(1, this.pl.hop / (this.cs * 1.5));
    if (this.lanternPreview) {
      // A luz é desenhada sobre o terreno, não no sprite. A sombra fica por cima
      // do reflexo e ancorada nas solas, mesmo quando o corpo sobe na passada.
      const side = v === 'side' ? this.facing : 0;
      const back = v === 'back';
      const groundX = this.pl.x + kick.x * .4;
      const groundY = this.pl.y + kick.y * .4;
      const visibility = this.player.alpha * this.pl.size;
      this.lanternSpill
        .setVisible(this.player.visible && visibility > .015)
        .setPosition(groundX + this.cs * side * .17, groundY + this.cs * (back ? .11 : .39))
        .setDisplaySize(this.cs * (1.23 + lift * .20), this.cs * (.78 + lift * .12))
        .setAlpha(visibility * (back ? .32 : .58) * (1 - lift * .53));
      this.shadow.setPosition(groundX, groundY + h * .41)
        .setDisplaySize(this.cs * .52 * this.pl.size, this.cs * .145 * this.pl.size)
        .setAlpha(visibility * (1 - lift * .7));
    } else {
      this.shadow.setPosition(this.pl.x, this.pl.y + this.cs * 0.43);
      this.shadow.setDisplaySize(this.cs * 0.66 * (1 - lift * 0.5) * this.pl.size, this.cs * 0.2 * (1 - lift * 0.5) * this.pl.size);
      this.shadow.setAlpha(this.player.alpha * (1 - lift * 0.6));
    }
  }

  /** Quadro, pulo e sombra do segundo explorador (versão enxuta da do principal). */
  private updateMate(time: number) {
    const reduced = prefersReducedMotion();
    const t = time - this.mT0;
    const v = this.mView;
    let key: string;
    switch (this.mAct) {
      case 'walk': {
        const prog = Math.min(1, t / Math.max(1, this.mDur));
        key = `mate:${v}:walk${walkFrame(this.mSteps, t, this.mDur)}`;
        this.m.hop = reduced ? 0 : Math.sin(prog * Math.PI) * this.cs * 0.025;
        if (prog >= 1) this.mAct = 'idle';
        break;
      }
      case 'jump': {
        const prog = Math.min(1, t / Math.max(1, this.mDur));
        key = prog < 0.5 ? `mate:${v}:walk3` : `mate:${v}:walk9`;
        this.m.hop = 4 * this.jumpH * prog * (1 - prog);
        this.m.squash = prog < 0.45 ? -0.13 * (1 - prog / 0.45) : 0;
        if (prog >= 1) {
          this.m.hop = 0;
          this.m.squash = 0.24;
          this.mAct = 'idle';
        }
        break;
      }
      case 'dig':
        key = `mate:${v}:dig${diggingFrame(t, this.mDur)}`;
        if (t >= DIG_END) this.mAct = 'idle';
        break;
      case 'push':
        key = `mate:${v}:push`;
        if (t > this.mDur + 80) this.mAct = 'idle';
        break;
      case 'hurt':
        key = 'mate:hurt';
        break;
      case 'cheer':
        key = 'mate:cheer';
        break;
      default:
        key = `mate:${v}:idle${Math.floor((time + 310) / 620) % 2}`;
        if (this.m.hop > 0 && !this.tweens.isTweening(this.m)) this.m.hop *= 0.7;
    }
    if (reduced && this.mAct !== 'hurt' && this.mAct !== 'cheer') key = `mate:${v}:idle0`;
    if (this.mate.texture.key !== key && this.textures.exists(key)) this.mate.setTexture(key);
    if (Math.abs(this.m.squash) > 0.002) this.m.squash *= 0.84;
    else this.m.squash = 0;
    const s = this.plScale * this.m.size;
    const sq = reduced ? 0 : this.m.squash;
    const h = this.mate.height * s;
    this.mate.setScale(s * (1 + sq), s * (1 - sq));
    const kick = this.feedbackOffsets[1];
    this.mate.setPosition(this.m.x + kick.x, this.m.y + kick.y - this.m.hop + h * 0.42 * sq);
    const lift = Math.min(1, this.m.hop / (this.cs * 1.5));
    this.mateShadow.setPosition(this.m.x, this.m.y + this.cs * 0.43);
    this.mateShadow.setDisplaySize(this.cs * 0.66 * (1 - lift * 0.5) * this.m.size, this.cs * 0.2 * (1 - lift * 0.5) * this.m.size);
    this.mateShadow.setAlpha(this.mate.alpha * (1 - lift * 0.6));
    // Brilho do papel no chão, pulsando devagar.
    const pulse = reduced ? 0.85 : 0.85 + Math.sin(time / 380) * 0.12;
    const pts = [this.pl, this.m];
    this.auras.forEach((a, k) => {
      a.setPosition(pts[k].x, pts[k].y + this.cs * 0.3);
      a.setDisplaySize(this.cs * 1.25 * pulse * pts[k].size, this.cs * 0.6 * pulse * pts[k].size);
      a.setAlpha(0.55 * (k === 0 ? this.player.alpha : this.mate.alpha));
    });
  }

  private prepareCampaignTerrain(region: RegionId) {
    if (region === 'forest') return;
    for (const tile of CAMPAIGN_TERRAIN) {
      const key = campaignTileKey(tile, region);
      if (this.textures.exists(key)) continue;
      const image = this.textures.get(campaignTileKey(tile)).getSourceImage() as CanvasImageSource;
      this.textures.addCanvas(key, gradeCampaignTerrain(image, tile, region));
    }
  }

  private variant(i: number) {
    return (i * 7 + ((i / 3) | 0) * 13) % 3;
  }

  private floorKey(s: State, i: number): string {
    const f = s.floor[i];
    const r = this.region;
    switch (f) {
      case Floor.EXIT:
        return this.campaignArt ? campaignTileKey(exitOpen(s) ? 'exit-open' : 'exit') : exitOpen(s) ? 'exitOpen' : 'exit';
      case Floor.PLATE:
        return 'plate';
      case Floor.ICE:
        return 'ice';
      case Floor.LAVA:
        return this.animTick % 2 ? 'lava1' : 'lava0';
      case Floor.SPIKES:
        return `${r}:spikes`;
      case Floor.FRAGILE:
        return `${r}:fragile`;
      case Floor.ARROW_R:
        return 'arrow0';
      case Floor.ARROW_D:
        return 'arrow1';
      case Floor.ARROW_L:
        return 'arrow2';
      case Floor.ARROW_U:
        return 'arrow3';
      case Floor.PORTAL:
        return 'portal';
      case Floor.MUSHROOM:
        return 'mushroom';
      case Floor.RAIL: {
        // Liga o desenho aos trilhos vizinhos (cima, direita, baixo, esquerda).
        const x = i % s.w;
        let m = 0;
        if (i - s.w >= 0 && isRail(s.floor[i - s.w])) m |= 1;
        if (x + 1 < s.w && isRail(s.floor[i + 1])) m |= 2;
        if (i + s.w < s.floor.length && isRail(s.floor[i + s.w])) m |= 4;
        if (x > 0 && isRail(s.floor[i - 1])) m |= 8;
        return `rail${m}`;
      }
      case Floor.JUNC_R:
      case Floor.JUNC_D:
      case Floor.JUNC_L:
      case Floor.JUNC_U:
        return `junc${f - Floor.JUNC_R}`;
      case Floor.SWITCH:
        return s.flip ? 'switch1' : 'switch0';
      case Floor.GRAVITY:
        return s.grav ? 'rune1' : 'rune0';
      case Floor.HONEY:
        return 'honey';
      case Floor.RED:
        return barrierUp(s, i) ? 'redUp' : 'redDown';
      case Floor.BLUE:
        return barrierUp(s, i) ? 'blueUp' : 'blueDown';
      case Floor.GEYSER:
      case Floor.GEYSER2: {
        const ph = geyserPhase(f, s.turn);
        return ph === 3 ? 'geyserErupt' : ph === 2 ? 'geyserWarn' : 'geyserIdle';
      }
      default:
        return this.campaignArt ? campaignTileKey('floor', r) : `${r}:floor${this.variant(i)}`;
    }
  }

  private objKey(s: State, i: number): string {
    const o = s.obj[i];
    const r = this.region;
    switch (o) {
      case Obj.DIRT:
        return this.campaignArt ? campaignTileKey(CAMPAIGN_DIRT[this.variant(i)], r) : `${r}:dirt${this.variant(i)}`;
      case Obj.WALL:
        return this.campaignArt ? campaignTileKey(CAMPAIGN_WALL[this.variant(i)], r) : `${r}:wall${this.variant(i)}`;
      case Obj.ROCK:
        return `${r}:rock`;
      case Obj.GEM:
        return this.campaignArt ? campaignTileKey('gem') : 'gem';
      case Obj.KEY:
        return 'key';
      case Obj.GATE:
        return 'gate';
      case Obj.DOOR:
        return doorsOpen(s) ? `${r}:doorOpen` : `${r}:door`;
      case Obj.ROOT:
        return `${r}:root`;
      case Obj.ROOT1:
        return `${r}:root1`;
      case Obj.BOMB:
        return s.aux[i] > 0 ? 'bombLit' : 'bomb';
      case Obj.OBSIDIAN:
        return 'obsidian';
      case Obj.CRATE:
        return 'crate';
      case Obj.CART:
        return 'cart';
      case Obj.TORCH:
        return 'torch';
      case Obj.TORCH_LIT:
        return 'torchLit';
      case Obj.SHADE:
        return 'shade';
      case Obj.FLOAT:
        return 'floater';
      case Obj.PLANKS:
        return 'planks';
      case Obj.WASP_U:
      case Obj.WASP_D:
        return `wasp${this.animTick % 2}`;
      default:
        return `${r}:crawler${this.animTick % 2}`;
    }
  }

  private createObj(s: State, i: number, animate: boolean): ObjSprite {
    const type = s.obj[i];
    const img = this.add.image(0, 0, this.objKey(s, i)).setDepth(DEPTH.obj + (type === Obj.ROCK || type === Obj.FLOAT ? 1 : 0));
    if (type === Obj.CRAWLER_L) img.setFlipX(true);
    if (type === Obj.WASP_D) img.setFlipY(true);
    // Vulto: respira (some e volta um pouco) o tempo todo.
    if (type === Obj.SHADE && !prefersReducedMotion()) this.tweens.add({ targets: img, alpha: 0.72, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const o: ObjSprite = { img, cell: i, type };
    this.objs.set(s.oid[i], o);
    this.place(img, i, this.objScale(type));
    if (animate && !prefersReducedMotion()) {
      const sx = img.scaleX;
      const sy = img.scaleY;
      img.setScale(0);
      this.tweens.add({ targets: img, scaleX: sx, scaleY: sy, duration: 260, ease: 'Back.easeOut' });
    }
    return o;
  }

  // ---------- Sincronização animada ----------

  /** Anima a sequência de quadros de um turno e termina no estado final. */
  async play(frames: State[], final: State, events: GameEvent[]) {
    this.clearRewindGhost();
    const wasOpen = exitOpen(this.state);
    this.busy = true;
    // Trava de segurança: um erro no meio da animação não pode deixar o jogo sem aceitar toques.
    try {
      await this.playFrames(frames, final, events);
      if (!wasOpen && exitOpen(final) && !final.dead && !final.won) this.showExitCue(final);
    } catch (e) {
      console.error('[animação]', e);
      this.state = final;
      this.loadBoardSilently(final);
    } finally {
      this.busy = false;
    }
  }

  /** Recoloca tudo no estado final sem animar (usado se a animação falhar). */
  private loadBoardSilently(s: State) {
    try {
      this.loadBoard(s, this.region, false, this.campaignArt);
    } catch {
      /* nada a fazer */
    }
  }

  private async playFrames(frames: State[], final: State, events: GameEvent[]) {
    this.jumpGfx?.clear();
    this.soilHits = new Set(events.flatMap(e => e.t === 'dig' ? [e.a] : []));
    this.turn = { dig: this.soilHits.size > 0, push: events.some((e) => e.t === 'push') };
    this.soundsFor(events);
    let prev = this.state;
    this.fallingIds.clear();
    const isHop = (f: State) => events.some((e) => e.t === 'bounce' && (e.b === f.p || e.b === f.p2));
    for (let k = 0; k < frames.length; k++) {
      const f = frames[k];
      const moved = f.p !== prev.p || f.p2 !== prev.p2;
      const tele = events.some((e) => e.t === 'teleport' && (e.b === f.p || e.b === f.p2)) && moved;
      const hop = moved && isHop(f);
      // Passo que termina num cogumelo: chega embalado (sem frear) para o salto emendar.
      const leadIn = moved && !hop && k + 1 < frames.length && isHop(frames[k + 1]);
      const dur = hop ? HOP_MS : k === 0 ? STEP_MS : moved ? SLIDE_MS : FALL_MS;
      if (hop && !prefersReducedMotion()) this.hopArc(prev, f, dur);
      await this.sync(prev, f, dur, tele, hop ? 'Linear' : leadIn ? 'Sine.easeIn' : undefined);
      prev = f;
    }
    await this.sync(prev, final, 0, false);
    // Parou depois de deslizar ou cair vários passos: achatamento de pouso.
    if (frames.length > 2 && final.p !== frames[0].p && !prefersReducedMotion()) this.pl.squash = 0.14;
    this.effectsAfter(events, final);
    this.drawJumpHints(final);
  }

  /** Objetos que já vinham caindo no quadro anterior (seguem em velocidade constante). */
  private fallingIds = new Set<number>();
  /** Altura do salto do cogumelo (em pixels; definida a cada salto). */
  private jumpH = 0;

  private sync(prev: State, next: State, dur: number, teleport: boolean, playerEase?: string, immediate = false): Promise<void> {
    this.state = next;
    const stillFalling = new Set<number>();
    this.drawFog(next);
    this.drawGravity(next);
    const tasks: Promise<void>[] = [];
    // Cada animação termina ao completar, ao ser interrompida (ex.: tranco do parceiro no Modo
    // Dupla mata a animação dele) ou, no pior caso, por tempo. Antes, uma animação interrompida
    // nunca avisava que acabou e o jogo ficava "ocupado" para sempre: travava sem mover.
    const tween = (cfg: Phaser.Types.Tweens.TweenBuilderConfig & {
      targets: { x: number; y: number }; x: number; y: number;
    }) => this.finishableTween(cfg, Math.max(dur, 1)).then(() => {
      // Mesmo cancelado no meio, o tween termina na célula determinada pelas regras.
      if (this.state === next) Object.assign(cfg.targets, { x: cfg.x, y: cfg.y });
    });

    // Piso.
    for (let i = 0; i < next.floor.length; i++) {
      const key = this.floorKey(next, i);
      const img = this.floorImgs[i];
      if (img.texture.key !== key) {
        img.setTexture(key);
        if (!immediate && prev.floor[i] === Floor.LAVA && next.floor[i] !== Floor.LAVA) this.steam(i);
        if (!immediate && prev.floor[i] === Floor.FRAGILE && next.floor[i] === Floor.SPIKES) this.burst(i, 0xffffff, 8);
      }
      if (immediate) {
        this.tweens.killTweensOf(img);
        this.place(img, i, 1.002);
        img.setAlpha(1);
      }
    }

    // Objetos.
    const seen = new Set<number>();
    for (let i = 0; i < next.obj.length; i++) {
      const type = next.obj[i];
      if (type === Obj.NONE) continue;
      const id = next.oid[i];
      seen.add(id);
      let o = this.objs.get(id);
      if (!o) {
        o = this.createObj(next, i, !immediate);
        continue;
      }
      const key = this.objKey(next, i);
      if (o.img.texture.key !== key) {
        o.img.setTexture(key);
        if (!immediate && o.type === Obj.ROOT && type === Obj.ROOT1) this.shakeImg(o.img);
      }
      if (isCrawler(type)) o.img.setFlipX(type === Obj.CRAWLER_L);
      if (isWasp(type)) o.img.setFlipY(type === Obj.WASP_D);
      o.type = type;
      if (immediate) {
        this.tweens.killTweensOf(o.img);
        o.cell = i;
        this.place(o.img, i, this.objScale(type));
        o.img.setAlpha(1);
        continue;
      }
      if (o.cell !== i) {
        const p = this.pos(i);
        // Queda: para baixo, ou para cima (pedra-pluma, gravidade invertida).
        const fs = fallSign(next, type);
        const falling = fs !== 0 && i === o.cell + fs * next.w;
        o.cell = i;
        // Queda de várias casas: acelera só na primeira e depois segue reto (sem "soluço" a cada casa).
        const cont = falling && this.fallingIds.has(id);
        if (falling) stillFalling.add(id);
        tasks.push(tween({ targets: o.img, x: p.x, y: p.y, ease: cont ? 'Linear' : falling ? 'Quad.easeIn' : type === Obj.CART ? 'Linear' : 'Sine.easeInOut' }));
        if (falling) this.time.delayedCall(Math.max(0, dur - 10), () => this.landCheck(next, i, fs));
      }
    }
    for (const [id, o] of this.objs) {
      if (seen.has(id)) continue;
      this.objs.delete(id);
      if (immediate) o.img.destroy();
      else this.removeObj(o, next, dur);
    }
    if (dur > 0) this.fallingIds = stillFalling;

    if (immediate) {
      this.placePlayer(next.p);
      if (next.p2 !== undefined) Object.assign(this.m, this.pos(next.p2));
      return Promise.resolve();
    }

    // Explorador.
    if (next.p !== prev.p) {
      const dx = (next.p % next.w) - (prev.p % prev.w);
      const dy = Math.floor(next.p / next.w) - Math.floor(prev.p / prev.w);
      if (dx !== 0) {
        this.facing = Math.sign(dx);
        this.player.setFlipX(this.facing < 0);
        this.view = 'side';
      } else if (dy !== 0) {
        this.view = dy < 0 ? 'back' : 'front';
        this.player.setFlipX(false);
      }
      const p = this.pos(next.p);
      if (teleport) {
        tasks.push(this.animateTeleport(p, next));
        if (!prefersReducedMotion()) this.sparks.explode(14, p.x, p.y);
      } else {
        const sliding = prev.floor[next.p] === Floor.ICE || next.floor[next.p] === Floor.ICE;
        const digHere = this.turn.dig && this.soilHits.has(next.p);
        const axis = Math.sign(dx) + 2 * Math.sign(dy);
        const chained = this.time.now <= this.walkTail && this.walkAxis === axis;
        this.walkAxis = axis;
        this.walkTail = !sliding && !digHere && !this.turn.push ? this.time.now + dur + 38 : -1;
        if (this.act === 'jump') {
          /* o salto já cuida do quadro e da altura */
        } else if (this.turn.push) this.setAct('push', dur);
        else if (digHere && !sliding) this.setAct('dig', dur);
        else if (!sliding) {
          this.steps++;
          this.setAct('walk', dur);
          this.puff(prev.p, 1);
        }
        const ease = playerEase ?? (digHere && !sliding && !prefersReducedMotion() && dur > 0
          ? (p: number) => digMovement(p, dur) : sliding || chained ? 'Linear' : 'Sine.easeOut');
        tasks.push(tween({ targets: this.pl, x: p.x, y: p.y, ease }));
      }
    }

    // Modo Juntos: o segundo explorador.
    if (this.coop && next.p2 !== undefined && prev.p2 !== undefined && next.p2 !== prev.p2) {
      const dx = (next.p2 % next.w) - (prev.p2 % prev.w);
      const dy = Math.floor(next.p2 / next.w) - Math.floor(prev.p2 / prev.w);
      if (dx !== 0) {
        this.mFacing = Math.sign(dx);
        this.mate.setFlipX(this.mFacing < 0);
        this.mView = 'side';
      } else if (dy !== 0) {
        this.mView = dy < 0 ? 'back' : 'front';
        this.mate.setFlipX(false);
      }
      const q = this.pos(next.p2);
      if (teleport && Math.abs(dx) + Math.abs(dy) > 1) {
        this.m.x = q.x;
        this.m.y = q.y;
        if (!prefersReducedMotion()) this.sparks.explode(14, q.x, q.y);
      } else {
        const sliding = prev.floor[next.p2] === Floor.ICE && next.role2 !== ROLE.FROST;
        const digHere = this.turn.dig && this.soilHits.has(next.p2);
        if (!sliding && this.mAct !== 'jump') {
          this.mSteps++;
          this.mAct = digHere ? 'dig' : this.turn.push ? 'push' : 'walk';
          this.mT0 = this.time.now;
          this.mDur = dur;
          this.puff(prev.p2, 1);
        }
        const ease = playerEase ?? (digHere && !sliding && !prefersReducedMotion() && dur > 0
          ? (p: number) => digMovement(p, dur) : sliding ? 'Linear' : 'Sine.easeOut');
        tasks.push(tween({ targets: this.m, x: q.x, y: q.y, ease }));
      }
    }
    return Promise.all(tasks).then(() => undefined);
  }

  /** Um tween cancelado ou interrompido nunca mantém a fila do turno ocupada. */
  private finishableTween(cfg: Phaser.Types.Tweens.TweenBuilderConfig, duration: number): Promise<void> {
    return new Promise<void>((resolve) => {
      let ended = false;
      const end = () => {
        if (ended) return;
        ended = true;
        window.clearTimeout(watchdog);
        resolve();
      };
      let active: Phaser.Tweens.Tween | undefined;
      const watchdog = window.setTimeout(() => {
        active?.stop();
        end();
      }, duration + 400);
      active = this.tweens.add({ ...cfg, duration, onComplete: end, onStop: end });
    });
  }

  private async animateTeleport(target: { x: number; y: number }, state: State) {
    if (!prefersReducedMotion()) await this.finishableTween({ targets: this.pl, size: 0.1, ease: 'Back.easeIn' }, 110);
    if (this.state !== state) return;
    Object.assign(this.pl, target);
    if (!prefersReducedMotion()) await this.finishableTween({ targets: this.pl, size: 1, ease: 'Back.easeOut' }, 180);
    if (this.state === state) this.pl.size = 1;
  }

  /**
   * Salto do cogumelo: o cogumelo afunda e devolve (mola), o explorador sobe num arco de verdade
   * (parábola, enquanto anda em linha reta as duas casas), estica na subida e achata ao pousar.
   */
  private hopArc(prev: State, next: State, dur: number) {
    const mate = next.p2 !== undefined && prev.p2 !== next.p2;
    const from = mate ? prev.p2! : prev.p;
    this.jumpH = this.cs * 1.05;
    if (mate) {
      this.mAct = 'jump';
      this.mT0 = this.time.now;
      this.mDur = dur;
    } else this.setAct('jump', dur);
    // O cogumelo: afunda e volta como mola.
    const img = this.floorImgs[from];
    if (img) {
      // Volta ao tamanho/posição de base antes (um salto anterior pode ter sido interrompido no meio).
      this.tweens.killTweensOf(img);
      this.place(img, from, 1.002);
      const sy = img.scaleY;
      const y0 = img.y;
      img.setScale(img.scaleX, sy * 0.72).setY(y0 + this.cs * 0.12);
      this.tweens.add({ targets: img, scaleY: sy, y: y0, duration: 420, ease: 'Elastic.easeOut', easeParams: [1.1, 0.5] });
    }
    this.burst(from, 0x7dffd4, 12);
    this.puff(from, 3);
  }

  private landCheck(s: State, i: number, sign = 1) {
    const below = i + sign * s.w;
    if (below < 0 || below >= s.obj.length || s.obj[below] !== Obj.NONE || below === s.p) {
      sfx('fall');
      if (prefersReducedMotion()) return;
      this.chunks.setParticleTint(Phaser.Display.Color.HexStringToColor(REGIONS[this.region].palette.rockDark).color);
      const p = this.pos(i);
      this.chunks.explode(4, p.x, p.y + this.cs * 0.4 * sign);
      this.cameras.main.shake(60, 0.0015);
    }
  }

  private removeObj(o: ObjSprite, next: State, dur: number) {
    const img = o.img;
    const p = { x: img.x, y: img.y };
    if (prefersReducedMotion()) {
      if (o.type === Obj.BOMB) this.explosion(p.x, p.y);
      img.destroy();
      return;
    }
    const pal = REGIONS[this.region].palette;
    const tint = (hex: string) => Phaser.Display.Color.HexStringToColor(hex).color;
    switch (o.type) {
      case Obj.GEM: {
        const t = this.gemTarget();
        img.setDepth(DEPTH.top);
        this.sparks.setParticleTint(0x9ff3ff);
        this.sparks.explode(4, p.x, p.y);
        const glint = this.add.image(p.x, p.y, 'ring').setDepth(DEPTH.fx)
          .setDisplaySize(this.cs * .48, this.cs * .48).setTint(0xa0effc).setAlpha(.68);
        const dispose = () => {
          if (!this.boardVisuals.delete(dispose)) return;
          this.tweens.killTweensOf([img, glint]);
          img.destroy();
          glint.destroy();
        };
        this.boardVisuals.add(dispose);
        this.tweens.add({ targets: glint, displayWidth: this.cs * .88, displayHeight: this.cs * .88, alpha: 0, duration: 170, ease: 'Sine.easeOut' });
        const size = img.scale;
        this.tweens.chain({ targets: img, onComplete: dispose, tweens: [
          { scale: size * 1.16, duration: 60, ease: 'Sine.easeOut' },
          { x: t.x, y: t.y, scale: size * .48, duration: 245, ease: 'Cubic.easeIn' },
        ] });
        return;
      }
      case Obj.KEY:
        this.sparks.setParticleTint(0xffd35a);
        this.sparks.explode(12, p.x, p.y);
        break;
      case Obj.DIRT:
        this.breakSoil(o, this.soilHits.has(o.cell) && dur > 0 ? digImpact(dur) : 0);
        return;
      case Obj.ROOT1:
      case Obj.ROOT:
        this.chunks.setParticleTint(tint(pal.root));
        this.chunks.explode(8, p.x, p.y);
        break;
      case Obj.ROCK:
      case Obj.FLOAT:
        if (next.floor[o.cell] !== Floor.LAVA) {
          this.chunks.setParticleTint(tint(pal.rock));
          this.chunks.explode(10, p.x, p.y);
        }
        break;
      case Obj.OBSIDIAN:
        this.chunks.setParticleTint(0x3b2d52);
        this.chunks.explode(10, p.x, p.y);
        break;
      case Obj.GATE:
        this.sparks.setParticleTint(0xffd35a);
        this.sparks.explode(16, p.x, p.y);
        break;
      case Obj.BOMB:
        this.explosion(p.x, p.y);
        break;
      default:
        this.sparks.setParticleTint(0xffffff);
        this.sparks.explode(12, p.x, p.y);
    }
    this.tweens.add({ targets: img, alpha: 0, scale: img.scale * 1.25, duration: 140, onComplete: () => img.destroy() });
  }

  private prepareSoil() {
    if (this.soilRegion === this.region && this.soilCampaignArt === this.campaignArt) return;
    // Só a região corrente mantém esses recortes na memória.
    if (this.soilRegion) {
      for (let v = 0; v < 3; v++) for (let i = 0; i < SOIL_PIECES.length; i++) {
        this.textures.remove(soilPieceKey(this.soilRegion, v, i));
      }
      this.textures.remove('dirt:impact');
    }
    const source = this.campaignArt
      ? (variant: number) => this.textures.get(campaignTileKey(CAMPAIGN_DIRT[variant], this.region)).getSourceImage() as CanvasImageSource
      : undefined;
    buildSoilPieces({ add: (key, canvas) => this.textures.addCanvas(key, canvas) }, this.region, source);
    this.soilRegion = this.region;
    this.soilCampaignArt = this.campaignArt;
  }

  private breakSoil(o: ObjSprite, delay: number) {
    this.prepareSoil();
    const tile = o.img;
    const x = tile.x, y = tile.y, size = tile.displayWidth;
    const crack = this.add.image(x, y, 'dirt:impact').setDepth(DEPTH.obj + 1)
      .setDisplaySize(size, size).setAlpha(0);
    const pieces: Phaser.GameObjects.Image[] = [];
    const progress = { t: 0 };
    let timer: Phaser.Time.TimerEvent | undefined;
    let hit = false;
    const dispose = () => {
      if (!this.boardVisuals.delete(dispose)) return;
      timer?.remove(false);
      this.tweens.killTweensOf([crack, progress]);
      if (!hit) {
        tile.destroy();
        crack.destroy();
      }
      for (const piece of pieces) piece.destroy();
    };
    this.boardVisuals.add(dispose);
    const split = () => {
      timer = undefined;
      if (delay > 0) {
        sfx('dig');
        haptic('light');
      }
      if (prefersReducedMotion()) { dispose(); return; }
      this.tweens.killTweensOf(crack);
      tile.destroy();
      crack.destroy();
      hit = true;
      for (const [i, part] of SOIL_PIECES.entries()) {
        pieces.push(this.add.image(x + size * (part.cx / 64 - .5), y + size * (part.cy / 64 - .5),
          soilPieceKey(this.region, this.variant(o.cell), i))
          .setOrigin(part.cx / 64, part.cy / 64).setDepth(DEPTH.obj + 2).setDisplaySize(size, size));
      }
      this.dust.setParticleTint(Phaser.Display.Color.HexStringToColor(REGIONS[this.region].palette.dirt).color);
      this.dust.explode(2, x, y + size * .15);
      this.tweens.add({ targets: progress, t: 1, duration: 255, ease: 'Linear', onUpdate: () => {
        const t = progress.t;
        const away = 1 - (1 - t) ** 3;
        const lift = .18 * Math.sin(Math.PI * Math.min(1, t * 1.24));
        for (const [i, piece] of pieces.entries()) {
          const { cx, cy, tilt } = SOIL_PIECES[i];
          piece.setPosition(x + size * (cx / 64 - .5) * (1 + .85 * away),
            y + size * ((cy / 64 - .5) * (1 + .65 * away) - lift + .08 * t));
          piece.setAngle(tilt * away).setDisplaySize(size * (1 - .32 * t), size * (1 - .32 * t));
          piece.setAlpha(t < .25 ? 1 : 1 - (t - .25) / .75);
        }
      }, onComplete: dispose });
    };
    if (delay <= 0) split();
    else {
      this.tweens.add({ targets: crack, alpha: 1, delay: delay * .32, duration: delay * .60 });
      timer = this.time.delayedCall(delay, split);
    }
  }

  private explosion(x: number, y: number) {
    sfx('boom');
    haptic('heavy');
    if (prefersReducedMotion()) return;
    this.cameras.main.shake(170, 0.008);
    this.sparks.setParticleTint(0xffb050);
    this.sparks.explode(40, x, y);
    const ring = this.add.image(x, y, 'ring').setDepth(DEPTH.fx).setDisplaySize(this.cs, this.cs).setTint(0xffc070);
    this.tweens.add({ targets: ring, displayWidth: this.cs * 3.4, displayHeight: this.cs * 3.4, alpha: 0, duration: 380, onComplete: () => ring.destroy() });
  }

  private steam(i: number) {
    if (prefersReducedMotion()) return;
    const p = this.pos(i);
    this.sparks.setParticleTint(0xdddddd);
    this.sparks.explode(18, p.x, p.y);
  }

  private burst(i: number, color: number, n: number) {
    if (prefersReducedMotion()) return;
    const p = this.pos(i);
    this.sparks.setParticleTint(color);
    this.sparks.explode(n, p.x, p.y);
  }

  private shakeImg(img: Phaser.GameObjects.Image) {
    if (prefersReducedMotion()) return;
    const x = img.x;
    this.tweens.add({ targets: img, x: x + this.cs * 0.06, duration: 40, yoyo: true, repeat: 2, onComplete: () => (img.x = x) });
  }

  private soundsFor(events: GameEvent[]) {
    let gems = 0;
    for (const e of events) {
      switch (e.t) {
        case 'dig':
          if (prefersReducedMotion()) {
            sfx('dig');
            haptic('light');
          }
          break;
        case 'move':
          sfx('walk');
          break;
        case 'gem':
          sfx('gem', gems++);
          haptic('medium');
          break;
        case 'key':
        case 'gate':
          sfx('key');
          haptic('medium');
          break;
        case 'push':
          sfx('push');
          break;
        case 'hit':
          sfx('hit');
          haptic('light');
          break;
        case 'switch':
          sfx('switch');
          haptic('light');
          break;
        case 'teleport':
          sfx('teleport');
          break;
        case 'bounce':
          sfx('push');
          haptic('light');
          break;
        case 'burn':
          sfx('sink');
          break;
        case 'roll':
          sfx('slide');
          break;
        case 'smash':
          sfx('hit');
          haptic('medium');
          break;
        case 'turn':
        case 'rotate':
          sfx('switch');
          break;
        case 'light':
          sfx('lit');
          haptic('light');
          break;
        case 'dissolve':
          sfx('gem', 2);
          break;
        case 'gravity':
          sfx('teleport');
          haptic('medium');
          // O mundo vira: confirme perto da runa, sem clarão cobrindo o tabuleiro.
          if (!prefersReducedMotion()) this.cameras.main.shake(160, 0.004);
          this.burst(e.a, e.up ? 0xffc24a : 0x6fe3cf, 22);
          break;
        case 'slide':
          sfx('slide');
          break;
        case 'sink':
          sfx('sink');
          break;
        case 'lit':
          sfx('lit');
          break;
        case 'erupt':
          sfx('erupt');
          break;
        case 'squash':
          sfx('gem', 5);
          break;
        case 'helmet':
          sfx('hit');
          haptic('heavy');
          break;
        case 'stuck':
          sfx('sink');
          haptic('light');
          this.burst(e.a, 0xffb22e, 10);
          break;
        case 'unstick':
          sfx('push');
          haptic('light');
          this.burst(e.a, 0xffd36a, 8);
          break;
        case 'glue':
          sfx('push');
          this.burst(e.a, 0xffb22e, 14);
          break;
      }
    }
  }

  private effectsAfter(events: GameEvent[], s: State) {
    const reduced = prefersReducedMotion();
    for (const e of events) {
      if (e.t === 'erupt' && !reduced) {
        const p = this.pos(e.a);
        this.sparks.setParticleTint(0xffa040);
        this.sparks.emitParticleAt(p.x, p.y, 16);
      }
      if (e.t === 'smash' && !reduced) {
        const p = this.pos(e.a);
        this.chunks.setParticleTint(0xb07a44);
        this.chunks.explode(12, p.x, p.y);
        this.cameras.main.shake(110, 0.006);
      }
      if (e.t === 'rotate') this.burst(e.a, 0xffc24a, 8);
      if (e.t === 'light') this.burst(e.a, 0xffb45a, 14);
      if (e.t === 'dissolve') this.burst(e.a, 0xb892ff, 18);
      if (e.t === 'door') {
        sfx(e.open ? 'key' : 'push');
        if (!reduced) this.cameras.main.shake(90, 0.002);
      }
    }
    const deathAt = events.find((e) => e.t === 'death');
    if (s.dead && this.coop && deathAt && deathAt.t === 'death' && deathAt.a === s.p2) {
      sfx('death');
      haptic('error');
      this.mAct = 'hurt';
      if (reduced) return;
      this.cameras.main.shake(160, 0.007);
      this.mate.setFlipX(false).setTint(0xff7070);
      this.time.delayedCall(140, () => this.mate.clearTint());
      this.tweens.add({ targets: this.m, hop: this.cs * 0.35, duration: 160, ease: 'Quad.easeOut', yoyo: true });
      this.tweens.add({ targets: this.mate, angle: 84 * this.mFacing, alpha: 0.6, duration: 280, delay: 300, ease: 'Quad.easeIn' });
    } else if (s.dead) {
      sfx('death');
      haptic('error');
      this.setAct('hurt');
      if (reduced) return;
      this.cameras.main.shake(160, 0.007);
      this.player.setFlipX(false);
      this.player.setTint(0xff7070);
      this.time.delayedCall(140, () => this.player.clearTint());
      // Pula de susto e tomba para o lado.
      this.tweens.add({ targets: this.pl, hop: this.cs * 0.35, duration: 160, ease: 'Quad.easeOut', yoyo: true });
      this.tweens.add({ targets: this.player, angle: 84 * this.facing, alpha: 0.6, duration: 280, delay: 300, ease: 'Quad.easeIn' });
    }
    if (s.won) {
      sfx('win');
      haptic('success');
      this.setAct('cheer');
      if (this.coop) this.mAct = 'cheer';
      if (reduced) return;
      const p = this.pos(s.p);
      this.sparks.setParticleTint(0x7dffb0);
      this.sparks.explode(40, p.x, p.y);
      // Comemora com dois pulinhos e mergulha na saída.
      this.player.setFlipX(false);
      this.tweens.chain({
        targets: this.pl,
        tweens: [
          { hop: this.cs * 0.4, duration: 170, ease: 'Quad.easeOut', yoyo: true },
          { hop: this.cs * 0.3, duration: 150, ease: 'Quad.easeOut', yoyo: true, onComplete: () => void (this.pl.squash = 0.18) },
          { size: 0, duration: 320, ease: 'Back.easeIn' },
        ],
      });
      this.tweens.add({ targets: this.player, angle: this.lanternPreview ? 0 : 360, alpha: 0, duration: 320, delay: 640, ease: 'Quad.easeIn' });
      if (this.coop) {
        this.mAct = 'cheer';
        this.mate.setFlipX(false);
        this.tweens.chain({
          targets: this.m,
          tweens: [
            { hop: this.cs * 0.4, duration: 170, ease: 'Quad.easeOut', yoyo: true },
            { hop: this.cs * 0.3, duration: 150, ease: 'Quad.easeOut', yoyo: true },
            { size: 0, duration: 320, ease: 'Back.easeIn' },
          ],
        });
        this.tweens.add({ targets: this.mate, angle: -360, alpha: 0, duration: 320, delay: 640, ease: 'Quad.easeIn' });
      }
    }
  }

  /** Reconstrói o estado e preserva a apresentação da partida atual. */
  snap(state: State) {
    this.loadBoard(state, this.region, true, this.campaignArt);
  }

  /** Atualização imediata, usada no desfazer (mais rápido que recarregar). */
  jump(state: State) {
    this.clearTurnCues();
    const view = this.view;
    const flip = this.player.flipX;
    this.resetPlayer();
    this.view = view;
    this.player.setFlipX(flip);
    this.turn = { dig: false, push: false };
    void this.sync(this.state, state, 90, false);
    this.tweens.killTweensOf(this.pl);
    this.placePlayer(state.p);
    this.pl.squash = -0.1;
    this.drawJumpHints(state);
  }

  /**
   * O tabuleiro volta primeiro; a silhueta que recua não é peça nem trava o próximo gesto.
   * A sincronização imediata evita tocar efeitos de coleta, quebra ou queda ao revés.
   */
  rewindTo(state: State) {
    const from = this.state.p;
    const view = this.view;
    const flip = this.player.flipX;
    const texture = this.player.texture.key;
    const p = { x: this.player.x, y: this.player.y };
    const dims = { x: this.player.scaleX, y: this.player.scaleY };
    this.clearTurnCues();
    this.cameras.main.resetFX();
    this.resetPlayer();
    this.view = view;
    this.player.setFlipX(flip);
    this.coop = state.p2 !== undefined;
    this.resetMate();
    this.turn = { dig: false, push: false };
    this.fallingIds.clear();
    void this.sync(this.state, state, 0, false, undefined, true);
    this.drawJumpHints(state);
    this.update(this.time.now);
    if (prefersReducedMotion()) return;
    const to = this.pos(state.p);
    const ghost = this.add.image(p.x, p.y, texture).setDepth(DEPTH.fx - 1)
      .setScale(dims.x, dims.y).setFlipX(flip).setTint(0xa6d6ff).setAlpha(0.48);
    this.rewindGhost = ghost;
    this.tweens.add({
      targets: ghost, x: to.x, y: to.y, alpha: 0, duration: from === state.p ? 95 : 150, ease: 'Sine.easeOut',
      onComplete: () => {
        if (this.rewindGhost !== ghost) return;
        this.rewindGhost = undefined;
        ghost.destroy();
      },
    });
  }

  private clearRewindGhost() {
    const ghost = this.rewindGhost;
    if (!ghost) return;
    this.rewindGhost = undefined;
    this.tweens.killTweensOf(ghost);
    ghost.destroy();
  }

  private clearTurnCues() {
    this.clearRewindGhost();
    for (const dispose of this.boardVisuals) dispose();
    this.soilHits.clear();
    const cue = this.exitCue;
    this.exitCue = undefined;
    if (!cue) return;
    this.tweens.killTweensOf(cue);
    cue.destroy();
  }

  private showExitCue(state: State) {
    const i = state.floor.indexOf(Floor.EXIT);
    if (i < 0) return;
    this.exitCue?.destroy();
    const p = this.pos(i);
    const ring = this.add.image(p.x, p.y, 'ring').setDepth(DEPTH.fx)
      .setDisplaySize(this.cs * 0.92, this.cs * 0.92).setTint(0x8fffc4).setAlpha(0.85);
    this.exitCue = ring;
    // Mantém a arte da porta original e só destaca o momento em que ela fica utilizável.
    if (!prefersReducedMotion()) {
      this.sparks.setParticleTint(0xb0ffcb);
      this.sparks.explode(5, p.x, p.y - this.cs * .06);
    }
    const end = () => {
      if (this.exitCue !== ring) return;
      this.exitCue = undefined;
      ring.destroy();
    };
    if (prefersReducedMotion()) this.time.delayedCall(480, end);
    else this.tweens.add({
      targets: ring, displayWidth: this.cs * 1.55, displayHeight: this.cs * 1.55,
      alpha: 0, duration: 535, ease: 'Quad.easeOut', onComplete: end,
    });
  }

  /** Pausa o loop de renderização enquanto menus cobrem a tela (economiza bateria). */
  setRendering(on: boolean) {
    if (on) this.game.loop.wake();
    else this.game.loop.sleep();
  }

  private resetFeedbackOffset(who: 0 | 1) {
    const offset = this.feedbackOffsets[who];
    this.tweens.killTweensOf(offset);
    offset.x = 0;
    offset.y = 0;
  }

  /** Tranco local de contato, separado da posição que o turno interpola. */
  bump(d: Dir, strong = false, who: 0 | 1 = 0) {
    if (d === 4 || !this.state) return;
    this.resetFeedbackOffset(who);
    const horizontal = d === 1 || d === 3;
    const view = horizontal ? 'side' : d === 0 ? 'back' : 'front';
    const mate = who === 1 && this.coop && this.state.p2 !== undefined;
    if (mate) {
      this.mView = view;
      if (horizontal) {
        this.mFacing = DX[d];
        this.mate.setFlipX(this.mFacing < 0);
      }
      this.mAct = strong ? 'dig' : 'push';
      this.mT0 = this.time.now;
      this.mDur = strong ? 105 : 70;
    } else {
      this.view = view;
      if (horizontal) {
        this.facing = DX[d];
        this.player.setFlipX(this.facing < 0);
      }
      this.setAct(strong ? 'dig' : 'push', strong ? 105 : 70);
    }
    if (prefersReducedMotion()) return;
    const k = strong ? 0.13 : 0.07;
    const offset = this.feedbackOffsets[who];
    this.tweens.add({
      targets: offset, x: DX[d] * this.cs * k, y: DY[d] * this.cs * k,
      duration: strong ? 56 : 45, yoyo: true, ease: 'Quad.easeOut',
      onYoyo: () => {
        const pose = mate ? this.m : this.pl;
        pose.squash = horizontal ? -0.06 : 0.075;
        if (strong) this.puff(mate ? this.state.p2! : this.state.p, 2);
      },
    });
  }

  /** Troca a skin/picareta do explorador (regera as texturas). */
  setOutfit(skin: string, pick: string, lanternPreview = false) {
    const lantern = lanternPreview && skin === 'classic';
    const key = `${skin}|${pick}|${lantern ? 'lantern' : 'standard'}`;
    if (key === this.outfit) return;
    this.outfit = key;
    this.lanternPreview = lantern;
    this.shadow?.setTexture(lantern ? 'lantern:contact' : 'shadow');
    this.lanternSpill?.setVisible(false);
    buildMiner(
      {
        add: (k, canvas) => {
          if (this.textures.exists(k)) this.textures.remove(k);
          this.textures.addCanvas(k, canvas);
        },
      },
      skin,
      pick,
      'miner',
      lantern,
    );
    this.player?.setTexture(`miner:${this.view}:idle0`);
  }

  /** Modo Juntos: roupa do segundo explorador. */
  setMateOutfit(skin: string, pick: string) {
    const key = skin + '|' + pick;
    if (key === this.mateOutfit) return;
    this.mateOutfit = key;
    buildMiner(
      {
        add: (k, canvas) => {
          if (this.textures.exists(k)) this.textures.remove(k);
          this.textures.addCanvas(k, canvas);
        },
      },
      skin,
      pick,
      'mate',
    );
    this.mate?.setTexture(`mate:${this.mView}:idle0`);
  }

  /** Cor do modo (campanha, infinito, puzzle, desafio) no filete da moldura. */
  setModeColor(hex: string) {
    this.modeColor = Phaser.Display.Color.HexStringToColor(hex).color;
    if (this.state) this.drawFrame();
  }

  /** Moldura escura com borda, como no tabuleiro da versão 5. */
  private drawFrame() {
    const g = this.frame;
    const { w, h } = this.state;
    const pad = Math.round(this.cs * 0.14);
    const x = this.ox - pad;
    const y = this.oy - pad;
    const fw = this.cs * w + pad * 2;
    const fh = this.cs * h + pad * 2;
    const r = Math.round(this.cs * 0.28);
    g.clear();
    g.fillStyle(0x000000, 0.45);
    g.fillRoundedRect(x - pad * 0.3, y + pad * 0.8, fw + pad * 0.6, fh + pad * 0.6, r);
    g.fillStyle(0x0b1420, 1);
    g.fillRoundedRect(x, y, fw, fh, r);
    g.lineStyle(Math.max(2, pad * 0.35), this.campaignArt ? 0x745037 : 0x2e4058, 1);
    g.strokeRoundedRect(x, y, fw, fh, r);
    g.lineStyle(Math.max(1.5, pad * 0.2), this.campaignArt ? 0xc89965 : this.modeColor, 0.9);
    g.strokeRoundedRect(x + pad * 0.45, y + pad * 0.45, fw - pad * 0.9, fh - pad * 0.9, r * 0.8);
    g.lineStyle(Math.max(1, pad * .13), 0xffe8c8, .28);
    g.lineBetween(x + r, y + pad * .74, x + fw - r, y + pad * .74);
  }

  // ---------- Ambiente ----------

  private ambient() {
    if (!this.state) return;
    this.animTick++;
    const reduced = prefersReducedMotion();
    for (let i = 0; i < this.state.floor.length; i++) {
      if (this.state.floor[i] === Floor.LAVA) this.floorImgs[i]?.setTexture(this.animTick % 2 ? 'lava1' : 'lava0');
      if (this.state.floor[i] === Floor.PORTAL) this.floorImgs[i]?.setAlpha(!reduced && this.animTick % 2 ? 0.82 : 1);
    }
    for (const o of this.objs.values()) {
      if (isCrawler(o.type)) o.img.setTexture(`${this.region}:crawler${this.animTick % 2}`);
      if (isWasp(o.type)) o.img.setTexture(`wasp${this.animTick % 2}`);
      if (!reduced && o.type === Obj.GEM && Math.random() < 0.12) {
        const p = { x: o.img.x + (Math.random() - 0.5) * this.cs * 0.5, y: o.img.y - this.cs * 0.2 };
        this.sparks.setParticleTint(0xcffaff);
        this.sparks.emitParticleAt(p.x, p.y, 1);
      }
    }
    if (!reduced && exitOpen(this.state)) {
      const e = this.state.floor.indexOf(Floor.EXIT);
      if (e >= 0 && Math.random() < 0.6) {
        const p = this.pos(e);
        this.sparks.setParticleTint(0x7dffb0);
        this.sparks.emitParticleAt(p.x, p.y, 1);
      }
    }
  }

  // ---------- Entrada ----------

  /**
   * Gestos: deslizar move um passo; continuar arrastando dá passos extras, um por célula.
   * Para não "andar demais": o primeiro passo pede um gesto claro (perto de um eixo), os passos extras
   * pedem uma célula inteira de arrasto e só valem com o explorador parado (não acumulam na fila).
   */
  private setupInput() {
    let anchor: { x: number; y: number } | null = null;
    let moved = false;
    let repeats = 0;
    let lastAt = 0;
    const dpr = () => window.devicePixelRatio || 1;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      anchor = { x: p.x, y: p.y };
      moved = false;
      repeats = 0;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!anchor || !p.isDown) return;
      const dx = p.x - anchor.x;
      const dy = p.y - anchor.y;
      const major = Math.max(Math.abs(dx), Math.abs(dy));
      const minor = Math.min(Math.abs(dx), Math.abs(dy));
      const first = repeats === 0;
      const threshold = first ? Math.max(22 * dpr(), this.cs * 0.4) : this.cs * 1.05;
      if (major < threshold) return;
      // Gesto na diagonal é ambíguo: espera ficar claro (ou bem longo) antes de decidir.
      if (minor > major * 0.7 && major < this.cs * 0.95) return;
      const now = performance.now();
      if (!first && now - lastAt < 150) return;
      const d: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
      moved = true;
      repeats++;
      lastAt = now;
      anchor = { x: p.x, y: p.y };
      this.onInput(d, !first);
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (anchor && !moved && this.state) {
        // Toque numa célula vizinha = andar até ela.
        const cx = Math.floor((p.x - this.ox) / this.cs);
        const cy = Math.floor((p.y - this.oy) / this.cs);
        const px = this.state.p % this.state.w;
        const py = Math.floor(this.state.p / this.state.w);
        const ddx = cx - px;
        const ddy = cy - py;
        if (Math.abs(ddx) + Math.abs(ddy) === 1) this.onInput(ddx === 1 ? 1 : ddx === -1 ? 3 : ddy === 1 ? 2 : 0, false);
      }
      anchor = null;
    });
  }

  /** Converte coordenadas CSS do DOM para o canvas (que roda em resolução física). */
  /** Editor do Modo Criativo: a célula sob um ponto da tela (coordenadas CSS), ou -1. */
  cellAt(cssX: number, cssY: number): number {
    if (!this.state) return -1;
    const p = BoardScene.cssToCanvas(cssX, cssY);
    const x = Math.floor((p.x - this.ox) / this.cs);
    const y = Math.floor((p.y - this.oy) / this.cs);
    if (x < 0 || y < 0 || x >= this.state.w || y >= this.state.h) return -1;
    return y * this.state.w + x;
  }

  /** Miniatura de uma ou mais texturas empilhadas (paleta do editor), como data URL. */
  thumb(keys: string[], size = 56): string {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    for (const raw of keys) {
      const flip = raw.endsWith('|flip');
      const k = flip ? raw.slice(0, -5) : raw;
      if (!this.textures.exists(k)) continue;
      const src = this.textures.get(k).getSourceImage() as CanvasImageSource;
      g.save();
      if (flip) {
        g.translate(size, 0);
        g.scale(-1, 1);
      }
      g.drawImage(src, 0, 0, size, size);
      g.restore();
    }
    return c.toDataURL();
  }

  static cssToCanvas(x: number, y: number) {
    const dpr = window.devicePixelRatio || 1;
    return { x: x * dpr, y: y * dpr };
  }

  tilePx() {
    return this.cs / (window.devicePixelRatio || 1);
  }

}
