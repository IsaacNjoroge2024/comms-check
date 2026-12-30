import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics } from 'pixi.js';
import { ZONES, type Zone } from '../../shared/game.ts';
import { effectsBetween, type MapEffect, type MapView } from './mapView.ts';

const WIDTH = 960;
const HEIGHT = 760;
const GAP = 24;
const TILE = { width: (WIDTH - GAP) / 2, height: (HEIGHT - GAP) / 2 };
const PULSE_MS = [0, 3_200, 2_200, 1_300] as const;
const SHAKE_PX = 10;

const color = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim();

type Sway = (ms: number) => void;
interface Effect {
  ms: number;
  at: number;
  draw: (progress: number) => void;
}

const line = (stroke: string, width = 5) => ({ width, color: stroke, cap: 'round', join: 'round' }) as const;

function bridge(ink: string, faint: string): [Container, Sway] {
  const art = new Container();
  const waves = [0, 1].map((row) => {
    const wave = new Graphics();
    wave.moveTo(-170, 62 + row * 20);
    for (let x = -170; x < 170; x += 34)
      wave
        .quadraticCurveTo(x + 8.5, 52 + row * 20, x + 17, 62 + row * 20)
        .quadraticCurveTo(x + 25.5, 72 + row * 20, x + 34, 62 + row * 20);
    return wave.stroke(line(faint, 4));
  });
  const deck = new Graphics()
    .moveTo(-180, 30)
    .lineTo(180, 30)
    .moveTo(-95, 80)
    .lineTo(-95, -80)
    .moveTo(95, 80)
    .lineTo(95, -80)
    .moveTo(-180, 10)
    .quadraticCurveTo(-130, -20, -95, -80)
    .quadraticCurveTo(0, 60, 95, -80)
    .quadraticCurveTo(130, -20, 180, 10);
  for (const [x, top] of [
    [-60, -31],
    [-30, -10],
    [0, -5],
    [30, -10],
    [60, -31],
  ] as const)
    deck.moveTo(x, top).lineTo(x, 30);
  art.addChild(...waves, deck.stroke(line(ink)));
  return [
    art,
    (ms) =>
      waves.forEach((wave, row) => {
        wave.x = Math.sin(ms / 1_400 + row * 2) * 14;
      }),
  ];
}

function tower(ink: string, faint: string): [Container, Sway] {
  const art = new Container();
  const beam = new Graphics()
    .moveTo(0, 0)
    .lineTo(150, -26)
    .lineTo(150, 26)
    .closePath()
    .fill({ color: faint, alpha: 0.45 });
  const back = new Graphics(beam.context);
  back.rotation = Math.PI;
  const lamp = new Container({ y: -62 });
  lamp.addChild(beam, back);
  const mast = new Graphics()
    .moveTo(-48, 88)
    .lineTo(-22, -40)
    .lineTo(22, -40)
    .lineTo(48, 88)
    .moveTo(-34, -40)
    .lineTo(34, -40)
    .moveTo(-40, 48)
    .lineTo(40, 48)
    .moveTo(-31, 4)
    .lineTo(31, 4)
    .moveTo(-40, 48)
    .lineTo(31, 4)
    .moveTo(40, 48)
    .lineTo(-31, 4)
    .moveTo(-70, 88)
    .lineTo(70, 88)
    .moveTo(0, -40)
    .lineTo(0, -88);
  art.addChild(lamp, mast.stroke(line(ink)));
  return [
    art,
    (ms) => {
      lamp.scale.x = Math.cos(ms / 1_600);
    },
  ];
}

function market(ink: string, faint: string): [Container, Sway] {
  const art = new Container();
  const stall = new Graphics().moveTo(-130, -20).lineTo(-105, -72).lineTo(105, -72).lineTo(130, -20);
  for (let x = -130; x < 130; x += 52) stall.moveTo(x, -20).quadraticCurveTo(x + 26, 22, x + 52, -20);
  stall
    .moveTo(-108, 6)
    .lineTo(-108, 86)
    .moveTo(108, 6)
    .lineTo(108, 86)
    .moveTo(-140, 86)
    .lineTo(140, 86)
    .moveTo(-108, 48)
    .lineTo(108, 48);
  const lampShape = new Graphics()
    .moveTo(0, 0)
    .lineTo(0, 14)
    .roundRect(-9, 14, 18, 22, 6)
    .stroke(line(faint, 4)).context;
  const lamps = [-60, 0, 60].map((x) => {
    const lamp = new Graphics(lampShape);
    lamp.position.set(x, 0);
    return lamp;
  });
  art.addChild(...lamps, stall.stroke(line(ink)));
  return [
    art,
    (ms) =>
      lamps.forEach((lamp, i) => {
        lamp.rotation = Math.sin(ms / 900 + i) * 0.22;
      }),
  ];
}

function cave(ink: string, faint: string): [Container, Sway] {
  const art = new Container();
  const glow = new Graphics()
    .moveTo(-52, 86)
    .lineTo(-52, 44)
    .quadraticCurveTo(-50, -8, 0, -8)
    .quadraticCurveTo(50, -8, 52, 44)
    .lineTo(52, 86)
    .closePath()
    .fill({ color: faint, alpha: 0.6 });
  const drip = new Graphics().moveTo(0, -6).lineTo(0, 6).stroke(line(ink, 4));
  const rock = new Graphics()
    .moveTo(-130, 86)
    .lineTo(-122, 10)
    .lineTo(-92, -44)
    .lineTo(-40, -78)
    .lineTo(24, -82)
    .lineTo(86, -50)
    .lineTo(118, 6)
    .lineTo(130, 86)
    .moveTo(-150, 86)
    .lineTo(150, 86)
    .moveTo(-52, 86)
    .lineTo(-52, 44)
    .quadraticCurveTo(-50, -8, 0, -8)
    .quadraticCurveTo(50, -8, 52, 44)
    .lineTo(52, 86);
  art.addChild(glow, drip, rock.stroke(line(ink)));
  return [
    art,
    (ms) => {
      glow.alpha = 0.55 + Math.sin(ms / 1_300) * 0.35;
      const fall = (ms % 2_600) / 2_600;
      drip.y = 8 + fall * fall * 68;
      drip.alpha = 1 - fall;
    },
  ];
}

const LANDMARKS: Record<Zone, typeof bridge> = { BRIDGE: bridge, TOWER: tower, MARKET: market, CAVE: cave };
const CRACKS = [
  [-232, -120, -196, -104, -204, -70, -160, -52, -166, -18],
  [232, 40, 190, 58, 200, 92, 156, 104, 160, 140],
  [232, -150, 200, -128, 206, -98, 172, -84, 178, -50],
];

export interface MapScene {
  show: (view: MapView) => void;
  destroy: () => void;
}

export async function createMapScene(host: HTMLElement, view: MapView, onLost: () => void): Promise<MapScene> {
  const app = new Application();
  await app.init({
    preference: ['webgl'],
    backgroundAlpha: 0,
    antialias: true,
    autoDensity: true,
    resolution: devicePixelRatio,
    resizeTo: host,
  });

  const ink = color('text-muted');
  const border = color('border-strong');
  const stage = new Container();
  app.stage.addChild(stage);
  const sways: Sway[] = [];
  const rims: Graphics[] = [];
  const pulses: Graphics[] = [];
  const breaks: Graphics[][] = [];

  const panel = new Graphics()
    .roundRect(-TILE.width / 2, -TILE.height / 2, TILE.width, TILE.height, 12)
    .fill(color('surface'));
  for (let x = -195; x <= 195; x += 39) panel.moveTo(x, -TILE.height / 2).lineTo(x, TILE.height / 2);
  for (let y = -156; y <= 156; y += 39) panel.moveTo(-TILE.width / 2, y).lineTo(TILE.width / 2, y);
  panel.stroke({ width: 1, color: color('border'), alpha: 0.25 });
  const rim = new Graphics()
    .roundRect(-TILE.width / 2 + 1, -TILE.height / 2 + 1, TILE.width - 2, TILE.height - 2, 12)
    .stroke({ width: 3, color: '#ffffff' });
  const cracks = CRACKS.map((points) => new Graphics().poly(points, false).stroke(line(color('threat'))));
  const hexagon = new Graphics().regularPoly(0, 0, 60, 6).stroke({ width: 4, color: color('threat') });

  const zones = ZONES.map((name, i) => {
    const zone = new Container({
      x: TILE.width / 2 + (i % 2) * (TILE.width + GAP),
      y: TILE.height / 2 + Math.floor(i / 2) * (TILE.height + GAP),
    });
    const [art, sway] = LANDMARKS[name](ink, border);
    art.y = -46;
    sways.push(sway);
    const pulse = new Graphics(hexagon.context);
    pulse.y = -46;
    pulse.alpha = 0;
    pulses.push(pulse);
    const edge = new Graphics(rim.context);
    edge.tint = border;
    rims.push(edge);
    const broken = cracks.map(({ context }) => new Graphics(context));
    breaks.push(broken);
    zone.addChild(new Graphics(panel.context), pulse, art, ...broken, edge);
    return zone;
  });

  const sweep = new Graphics().rect(-120, 0, 120, HEIGHT).fill({ color: '#ffffff', alpha: 0.3 });
  sweep.visible = false;
  stage.addChild(...zones, sweep);

  const fit = () => stage.scale.set(app.screen.width / WIDTH, app.screen.height / HEIGHT);
  app.renderer.on('resize', fit);
  fit();

  let last: MapView | null = null;
  let effects: Effect[] = [];
  let now = 0;
  let pulseAt = 0;

  const play = (ms: number, draw: Effect['draw']) => effects.push({ ms, at: now, draw });
  const flash = (name: string) => {
    const lit = color(name);
    play(900, (p) => {
      for (const edge of rims) edge.tint = p < 1 ? lit : border;
    });
  };
  const wipe = (name: string) => {
    sweep.tint = color(name);
    play(800, (p) => {
      sweep.visible = p < 1;
      sweep.x = p * (WIDTH + 120);
    });
  };
  const shake = () =>
    play(400, (p) => {
      stage.x = Math.sin(p * Math.PI * 4) * SHAKE_PX * (1 - p) * stage.scale.x;
    });

  const run: Record<MapEffect, () => void> = {
    start: () => {
      wipe('primary');
      play(900, (p) => {
        for (const [i, zone] of zones.entries()) zone.alpha = Math.min(1, Math.max(0, p * 4 - i));
      });
    },
    solve: () => {
      wipe('success');
      flash('success');
    },
    miss: () => {
      shake();
      flash('threat');
    },
    shield: () => {
      shake();
      flash('warning');
    },
    end: () => {
      wipe('primary');
      play(1_200, (p) => {
        for (const zone of zones) zone.alpha = 1 - p * 0.6;
      });
    },
  };

  const tick = (passed: number) => {
    now += passed;
    for (const sway of sways) sway(now);
    const every = PULSE_MS[last?.danger ?? 0];
    pulseAt = every ? (pulseAt + passed / every) % 1 : 0;
    for (const pulse of pulses) {
      pulse.alpha = every ? (1 - pulseAt) * 0.7 : 0;
      pulse.scale.set(0.5 + pulseAt * 1.7);
    }
    effects = effects.filter(({ ms, at, draw }) => {
      const progress = Math.min(1, (now - at) / ms);
      draw(progress);
      return progress < 1;
    });
  };
  app.ticker.add(({ deltaMS }) => tick(deltaMS));

  const show = (next: MapView) => {
    for (const effect of effectsBetween(last, next)) run[effect]();
    last = next;
    for (const broken of breaks)
      for (const [i, crack] of broken.entries()) crack.visible = i < broken.length - next.shields;
  };

  show(view);
  tick(0);
  app.render();
  app.canvas.addEventListener('webglcontextlost', onLost);
  host.append(app.canvas);

  return {
    show,
    destroy() {
      app.canvas.removeEventListener('webglcontextlost', onLost);
      for (const shape of [panel, rim, hexagon, ...cracks]) shape.destroy(true);
      app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true, context: true });
    },
  };
}
