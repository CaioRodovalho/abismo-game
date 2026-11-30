import * as Phaser from 'phaser';
import { barrierUp, doorsOpen, exitOpen, geyserPhase, isCrawler } from '../core/rules.ts';
import { DX, DY, Floor, Obj, type Dir, type GameEvent, type RegionId, type State } from '../core/types.ts';
import { buildMiner, buildTextures } from './art.ts';
import { sfx } from './audio.ts';
import { haptic } from './platform.ts';
import { REGIONS } from './regions.ts';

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

const DEPTH = { floor: 0, obj: 10, player: 20, fx: 30, hint: 40 };

/**
 * Cena principal: desenha o tabuleiro e anima as transições entre estados.
 * A cena não conhece as regras: recebe "quadros" (estados intermediários) e os interpola.
 */
export class BoardScene extends Phaser.Scene {
  private region: RegionId = 'forest';
  private state!: State;
  private cs = 48;
  private ox = 0;
  private oy = 0;
  private floorImgs: Phaser.GameObjects.Image[] = [];
  private objs = new Map<number, ObjSprite>();
  private player!: Phaser.GameObjects.Image;
  private hintImg?: Phaser.GameObjects.Image;
  private vignette!: Phaser.GameObjects.Image;
  private frame!: Phaser.GameObjects.Graphics;
  private outfit = '';
  /** Direção do corpo do explorador: frente, lado ou costas. */
  private body: 'front' | 'side' | 'back' = 'front';
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private chunks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private rect: Rect = { x: 0, y: 0, w: 100, h: 100 };
  private animTick = 0;
  private facing = 1;
  busy = false;
  /** Chamado quando o jogador faz um gesto de movimento. */
  onInput: (d: Dir) => void = () => {};
  /** Posição (em px do canvas) para onde os diamantes voam. */
  gemTarget = () => ({ x: 0, y: 0 });
  private ready!: Promise<void>;
  private readyResolve!: () => void;

  constructor() {
    super('board');
    this.ready = new Promise((r) => (this.readyResolve = r));
  }

  whenReady() {
    return this.ready;
  }

  create() {
    buildTextures({ add: (key, canvas) => this.textures.addCanvas(key, canvas) });
    this.setOutfit('classic', 'basic');
    this.frame = this.add.graphics().setDepth(-1);
    this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
    this.player = this.add.image(0, 0, 'miner:front').setDepth(DEPTH.player).setVisible(false);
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
    this.setupInput();
    this.time.addEvent({ delay: 380, loop: true, callback: () => this.ambient() });
    this.readyResolve();
  }

  // ---------- Layout ----------

  setRect(r: Rect) {
    this.rect = r;
    if (this.state) this.layout();
  }

  private layout() {
    const { w, h } = this.state;
    const r = this.rect;
    this.cs = Math.floor(Math.min(r.w / w, r.h / h));
    this.ox = Math.round(r.x + (r.w - this.cs * w) / 2);
    this.oy = Math.round(r.y + (r.h - this.cs * h) / 2);
    this.floorImgs.forEach((img, i) => this.place(img, i, 1.002));
    for (const o of this.objs.values()) this.place(o.img, o.cell, this.objScale(o.type));
    this.place(this.player, this.state.p, 1.08);
    this.drawFrame();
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
    return type === Obj.WALL || type === Obj.DIRT ? 1.02 : type === Obj.GEM || type === Obj.KEY ? 0.86 : 1;
  }

  // ---------- Construção ----------

  loadBoard(state: State, region: RegionId) {
    this.region = region;
    this.state = state;
    this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
    this.floorImgs.forEach((f) => f.destroy());
    this.floorImgs = [];
    for (const o of this.objs.values()) o.img.destroy();
    this.objs.clear();
    this.clearHint();
    for (let i = 0; i < state.floor.length; i++) {
      this.floorImgs.push(this.add.image(0, 0, this.floorKey(state, i)).setDepth(DEPTH.floor));
    }
    for (let i = 0; i < state.obj.length; i++) {
      if (state.obj[i] !== Obj.NONE) this.createObj(state, i, false);
    }
    this.body = 'front';
    this.player.setVisible(true).setTexture('miner:front').setAlpha(1).setAngle(0).clearTint();
    this.facing = 1;
    this.player.setFlipX(false);
    this.vignette.setVisible(true);
    this.layout();
    // Entrada suave do tabuleiro.
    const all = [...this.floorImgs, ...[...this.objs.values()].map((o) => o.img), this.player];
    for (const img of all) {
      const y = img.y;
      img.setAlpha(0);
      img.y = y + this.cs * 0.25;
      this.tweens.add({ targets: img, alpha: 1, y, duration: 260, delay: Math.random() * 160, ease: 'Sine.easeOut' });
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
        return exitOpen(s) ? 'exitOpen' : 'exit';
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
      case Floor.SWITCH:
        return s.flip ? 'switch1' : 'switch0';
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
        return `${r}:floor${this.variant(i)}`;
    }
  }

  private objKey(s: State, i: number): string {
    const o = s.obj[i];
    const r = this.region;
    switch (o) {
      case Obj.DIRT:
        return `${r}:dirt${this.variant(i)}`;
      case Obj.WALL:
        return `${r}:wall${this.variant(i)}`;
      case Obj.ROCK:
        return `${r}:rock`;
      case Obj.GEM:
        return 'gem';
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
      default:
        return `${r}:crawler${this.animTick % 2}`;
    }
  }

  private createObj(s: State, i: number, animate: boolean): ObjSprite {
    const type = s.obj[i];
    const img = this.add.image(0, 0, this.objKey(s, i)).setDepth(DEPTH.obj + (type === Obj.ROCK ? 1 : 0));
    if (type === Obj.CRAWLER_L) img.setFlipX(true);
    const o: ObjSprite = { img, cell: i, type };
    this.objs.set(s.oid[i], o);
    this.place(img, i, this.objScale(type));
    if (animate) {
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
    this.busy = true;
    this.clearHint();
    this.soundsFor(events);
    let prev = this.state;
    for (let k = 0; k < frames.length; k++) {
      const f = frames[k];
      const moved = f.p !== prev.p;
      const tele = events.some((e) => e.t === 'teleport' && e.b === f.p) && moved;
      const dur = k === 0 ? 105 : moved ? 55 : 70;
      await this.sync(prev, f, dur, tele);
      prev = f;
    }
    await this.sync(prev, final, 0, false);
    this.effectsAfter(events, final);
    this.busy = false;
  }

  private sync(prev: State, next: State, dur: number, teleport: boolean): Promise<void> {
    this.state = next;
    const tasks: Promise<void>[] = [];
    const tween = (cfg: Phaser.Types.Tweens.TweenBuilderConfig) =>
      new Promise<void>((resolve) => {
        if (dur <= 0) {
          this.tweens.add({ ...cfg, duration: 1, onComplete: () => resolve() });
          return;
        }
        this.tweens.add({ ...cfg, duration: dur, onComplete: () => resolve() });
      });

    // Piso.
    for (let i = 0; i < next.floor.length; i++) {
      const key = this.floorKey(next, i);
      const img = this.floorImgs[i];
      if (img.texture.key !== key) {
        img.setTexture(key);
        if (prev.floor[i] === Floor.LAVA && next.floor[i] !== Floor.LAVA) this.steam(i);
        if (prev.floor[i] === Floor.FRAGILE && next.floor[i] === Floor.SPIKES) this.burst(i, 0xffffff, 8);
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
        o = this.createObj(next, i, true);
        continue;
      }
      const key = this.objKey(next, i);
      if (o.img.texture.key !== key) {
        o.img.setTexture(key);
        if (o.type === Obj.ROOT && type === Obj.ROOT1) this.shakeImg(o.img);
      }
      if (isCrawler(type)) o.img.setFlipX(type === Obj.CRAWLER_L);
      o.type = type;
      if (o.cell !== i) {
        const p = this.pos(i);
        const falling = i === o.cell + next.w;
        o.cell = i;
        tasks.push(tween({ targets: o.img, x: p.x, y: p.y, ease: falling ? 'Quad.easeIn' : 'Sine.easeInOut' }));
        if (falling) this.time.delayedCall(Math.max(0, dur - 10), () => this.landCheck(next, i));
      }
    }
    for (const [id, o] of this.objs) {
      if (seen.has(id)) continue;
      this.objs.delete(id);
      this.removeObj(o, next);
    }

    // Explorador.
    if (next.p !== prev.p) {
      const dx = (next.p % next.w) - (prev.p % prev.w);
      const dy = Math.floor(next.p / next.w) - Math.floor(prev.p / prev.w);
      if (dx !== 0) {
        this.facing = Math.sign(dx);
        this.player.setFlipX(this.facing < 0);
        this.body = 'side';
      } else if (dy < 0) this.body = 'back';
      else if (dy > 0) this.body = 'front';
      const p = this.pos(next.p);
      if (teleport) {
        tasks.push(
          new Promise((resolve) => {
            this.tweens.add({
              targets: this.player,
              alpha: 0,
              duration: 90,
              onComplete: () => {
                this.player.setPosition(p.x, p.y);
                this.tweens.add({ targets: this.player, alpha: 1, duration: 120, onComplete: () => resolve() });
              },
            });
          }),
        );
        this.sparks.explode(14, p.x, p.y);
      } else {
        this.player.setTexture(this.pose('step'));
        tasks.push(tween({ targets: this.player, x: p.x, y: p.y, ease: 'Sine.easeOut' }));
      }
    }
    return Promise.all(tasks).then(() => {
      if (!this.state.dead) this.player.setTexture(this.pose('idle'));
    });
  }

  private landCheck(s: State, i: number) {
    const below = i + s.w;
    if (below >= s.obj.length || s.obj[below] !== Obj.NONE || below === s.p) {
      sfx('fall');
      this.chunks.setParticleTint(Phaser.Display.Color.HexStringToColor(REGIONS[this.region].palette.rockDark).color);
      const p = this.pos(i);
      this.chunks.explode(4, p.x, p.y + this.cs * 0.4);
      this.cameras.main.shake(70, 0.0025);
    }
  }

  private removeObj(o: ObjSprite, next: State) {
    const img = o.img;
    const p = { x: img.x, y: img.y };
    const pal = REGIONS[this.region].palette;
    const tint = (hex: string) => Phaser.Display.Color.HexStringToColor(hex).color;
    switch (o.type) {
      case Obj.GEM: {
        const t = this.gemTarget();
        img.setDepth(DEPTH.hint);
        this.sparks.setParticleTint(0x9ff3ff);
        this.sparks.explode(10, p.x, p.y);
        this.tweens.add({
          targets: img,
          x: t.x,
          y: t.y,
          scale: img.scale * 0.5,
          duration: 520,
          ease: 'Cubic.easeIn',
          onComplete: () => img.destroy(),
        });
        return;
      }
      case Obj.KEY:
        this.sparks.setParticleTint(0xffd35a);
        this.sparks.explode(12, p.x, p.y);
        break;
      case Obj.DIRT:
        this.chunks.setParticleTint(tint(pal.dirt));
        this.chunks.explode(6, p.x, p.y);
        break;
      case Obj.ROOT1:
      case Obj.ROOT:
        this.chunks.setParticleTint(tint(pal.root));
        this.chunks.explode(8, p.x, p.y);
        break;
      case Obj.ROCK:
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

  private explosion(x: number, y: number) {
    sfx('boom');
    haptic('heavy');
    this.cameras.main.shake(260, 0.012);
    this.cameras.main.flash(120, 255, 190, 120);
    this.sparks.setParticleTint(0xffb050);
    this.sparks.explode(40, x, y);
    const ring = this.add.image(x, y, 'ring').setDepth(DEPTH.fx).setDisplaySize(this.cs, this.cs).setTint(0xffc070);
    this.tweens.add({ targets: ring, displayWidth: this.cs * 3.4, displayHeight: this.cs * 3.4, alpha: 0, duration: 380, onComplete: () => ring.destroy() });
  }

  private steam(i: number) {
    const p = this.pos(i);
    this.sparks.setParticleTint(0xdddddd);
    this.sparks.explode(18, p.x, p.y);
  }

  private burst(i: number, color: number, n: number) {
    const p = this.pos(i);
    this.sparks.setParticleTint(color);
    this.sparks.explode(n, p.x, p.y);
  }

  private shakeImg(img: Phaser.GameObjects.Image) {
    const x = img.x;
    this.tweens.add({ targets: img, x: x + this.cs * 0.06, duration: 40, yoyo: true, repeat: 2, onComplete: () => (img.x = x) });
  }

  private soundsFor(events: GameEvent[]) {
    let gems = 0;
    for (const e of events) {
      switch (e.t) {
        case 'dig':
          sfx('dig');
          haptic('light');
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
          this.player.setTexture(this.pose('dig'));
          break;
        case 'switch':
          sfx('switch');
          haptic('light');
          break;
        case 'teleport':
          sfx('teleport');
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
      }
    }
  }

  private effectsAfter(events: GameEvent[], s: State) {
    for (const e of events) {
      if (e.t === 'erupt') {
        const p = this.pos(e.a);
        this.sparks.setParticleTint(0xffa040);
        this.sparks.emitParticleAt(p.x, p.y, 16);
      }
      if (e.t === 'door') {
        sfx(e.open ? 'key' : 'push');
        this.cameras.main.shake(120, 0.004);
      }
    }
    if (s.dead) {
      sfx('death');
      haptic('error');
      this.cameras.main.shake(220, 0.01);
      this.player.setTint(0xff6060);
      this.tweens.add({ targets: this.player, angle: 90 * this.facing, alpha: 0.5, duration: 300 });
    }
    if (s.won) {
      sfx('win');
      haptic('success');
      const p = this.pos(s.p);
      this.sparks.setParticleTint(0x7dffb0);
      this.sparks.explode(40, p.x, p.y);
      this.tweens.add({ targets: this.player, scale: 0, alpha: 0, angle: 360, duration: 500, ease: 'Back.easeIn' });
    }
  }

  /** Reconstrói sem animação (desfazer, reiniciar). */
  snap(state: State) {
    this.loadBoard(state, this.region);
    this.player.clearTint();
  }

  /** Atualização imediata, usada no desfazer (mais rápido que recarregar). */
  jump(state: State) {
    this.player.clearTint();
    this.player.setAngle(0).setAlpha(1).setScale(1);
    this.clearHint();
    void this.sync(this.state, state, 90, false);
    this.place(this.player, state.p, 1.05);
  }

  /** Pausa o loop de renderização enquanto menus cobrem a tela (economiza bateria). */
  setRendering(on: boolean) {
    if (on) this.game.loop.wake();
    else this.game.loop.sleep();
  }

  /** Tranco na direção do gesto (golpe de picareta ou movimento bloqueado). */
  bump(d: Dir, strong = false) {
    if (d === 4 || !this.state) return;
    const p = this.pos(this.state.p);
    this.player.setPosition(p.x, p.y);
    if (d === 1 || d === 3) {
      this.facing = DX[d];
      this.player.setFlipX(this.facing < 0);
      this.body = 'side';
    } else this.body = d === 0 ? 'back' : 'front';
    this.player.setTexture(this.pose(strong ? 'dig' : 'idle'));
    this.tweens.add({
      targets: this.player,
      x: p.x + DX[d] * this.cs * (strong ? 0.18 : 0.08),
      y: p.y + DY[d] * this.cs * (strong ? 0.18 : 0.08),
      duration: strong ? 70 : 50,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => {
        this.player.setPosition(p.x, p.y);
        if (!this.state.dead) this.player.setTexture(this.pose('idle'));
      },
    });
  }

  /** Textura do explorador para a direção atual. */
  private pose(kind: 'idle' | 'step' | 'dig'): string {
    if (this.body === 'side') return kind === 'step' ? 'miner:sideStep' : kind === 'dig' ? 'miner:sideDig' : 'miner:side';
    if (this.body === 'back') return kind === 'step' ? 'miner:backStep' : 'miner:back';
    return kind === 'dig' ? 'miner:frontDig' : 'miner:front';
  }

  /** Troca a skin/picareta do explorador (regera as texturas). */
  setOutfit(skin: string, pick: string) {
    const key = skin + '|' + pick;
    if (key === this.outfit) return;
    this.outfit = key;
    buildMiner(
      {
        add: (k, canvas) => {
          if (this.textures.exists(k)) this.textures.remove(k);
          this.textures.addCanvas(k, canvas);
        },
      },
      skin,
      pick,
    );
    this.player?.setTexture(this.pose('idle'));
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
    g.lineStyle(Math.max(2, pad * 0.35), 0x2e4058, 1);
    g.strokeRoundedRect(x, y, fw, fh, r);
    g.lineStyle(Math.max(1, pad * 0.15), 0x8a6a3a, 0.8);
    g.strokeRoundedRect(x + pad * 0.45, y + pad * 0.45, fw - pad * 0.9, fh - pad * 0.9, r * 0.8);
  }

  // ---------- Dica ----------

  showHint(d: Dir) {
    this.clearHint();
    const p = this.pos(this.state.p);
    const x = p.x + DX[d] * this.cs * 0.75;
    const y = p.y + DY[d] * this.cs * 0.75;
    const img = this.add.image(x, y, 'hint').setDepth(DEPTH.hint).setDisplaySize(this.cs * 0.7, this.cs * 0.7);
    img.setAngle(d === 4 ? 0 : d * 90);
    if (d === 4) img.setTexture('ring').setTint(0xffe9a8);
    this.tweens.add({ targets: img, alpha: { from: 1, to: 0.35 }, duration: 420, yoyo: true, repeat: -1 });
    this.hintImg = img;
  }

  clearHint() {
    this.hintImg?.destroy();
    this.hintImg = undefined;
  }

  // ---------- Ambiente ----------

  private ambient() {
    if (!this.state) return;
    this.animTick++;
    for (let i = 0; i < this.state.floor.length; i++) {
      if (this.state.floor[i] === Floor.LAVA) this.floorImgs[i]?.setTexture(this.animTick % 2 ? 'lava1' : 'lava0');
      if (this.state.floor[i] === Floor.PORTAL) this.floorImgs[i]?.setAlpha(this.animTick % 2 ? 0.82 : 1);
    }
    for (const o of this.objs.values()) {
      if (isCrawler(o.type)) o.img.setTexture(`${this.region}:crawler${this.animTick % 2}`);
      if (o.type === Obj.GEM && Math.random() < 0.12) {
        const p = { x: o.img.x + (Math.random() - 0.5) * this.cs * 0.5, y: o.img.y - this.cs * 0.2 };
        this.sparks.setParticleTint(0xcffaff);
        this.sparks.emitParticleAt(p.x, p.y, 1);
      }
    }
    if (exitOpen(this.state)) {
      const e = this.state.floor.indexOf(Floor.EXIT);
      if (e >= 0 && Math.random() < 0.6) {
        const p = this.pos(e);
        this.sparks.setParticleTint(0x7dffb0);
        this.sparks.emitParticleAt(p.x, p.y, 1);
      }
    }
  }

  // ---------- Entrada ----------

  private setupInput() {
    let anchor: { x: number; y: number } | null = null;
    let moved = false;
    let repeats = 0;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      anchor = { x: p.x, y: p.y };
      moved = false;
      repeats = 0;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!anchor || !p.isDown) return;
      const dx = p.x - anchor.x;
      const dy = p.y - anchor.y;
      const dist = Math.max(Math.abs(dx), Math.abs(dy));
      const threshold = repeats === 0 ? Math.max(16 * window.devicePixelRatio, this.cs * 0.28) : this.cs * 0.85;
      if (dist < threshold) return;
      const d: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
      moved = true;
      repeats++;
      anchor = { x: p.x, y: p.y };
      this.onInput(d);
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (anchor && !moved && this.state) {
        // Toque: célula vizinha = mover; no explorador = esperar.
        const cx = Math.floor((p.x - this.ox) / this.cs);
        const cy = Math.floor((p.y - this.oy) / this.cs);
        const px = this.state.p % this.state.w;
        const py = Math.floor(this.state.p / this.state.w);
        const ddx = cx - px;
        const ddy = cy - py;
        if (ddx === 0 && ddy === 0) this.onInput(4);
        else if (Math.abs(ddx) + Math.abs(ddy) === 1) this.onInput(ddx === 1 ? 1 : ddx === -1 ? 3 : ddy === 1 ? 2 : 0);
      }
      anchor = null;
    });
  }

  /** Converte coordenadas CSS do DOM para o canvas (que roda em resolução física). */
  static cssToCanvas(x: number, y: number) {
    const dpr = window.devicePixelRatio || 1;
    return { x: x * dpr, y: y * dpr };
  }

  tilePx() {
    return this.cs / (window.devicePixelRatio || 1);
  }

}
