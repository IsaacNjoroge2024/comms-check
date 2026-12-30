import { type ComponentType, type ReactNode, useState } from 'react';
import { COUNTERS, SHAPES } from '../../shared/game.ts';
import {
  Button,
  Clock,
  ClueCard,
  CounterButton,
  Modal,
  OutcomeChip,
  SeatChip,
  Shields,
  SignalBadge,
  StatusPanel,
  Toast,
  ToastRegion,
  ZoneTile,
} from '../components/index.ts';
import * as icons from '../icons/index.ts';
import { longestFragments, whereClue } from './fixtures.ts';
import { PHONE, PHONE_STATES, type PhoneState } from './PhoneMockups.tsx';
import { SCREEN, SCREEN_STATES, type ScreenState } from './ScreenMockups.tsx';

const TEXT_TOKENS = [
  'text',
  'text-muted',
  'text-subtle',
  'primary',
  'accent',
  'success',
  'violet',
  'warning',
  'threat',
];
const BACK_TOKENS = ['bg', 'surface', 'raised', 'overlay', 'band', 'bg-glow'];
const OTHER_TOKENS = ['border', 'border-strong', 'primary-tint', 'threat-tint', 'warning-tint', 'on-fill', 'focus'];
type IconEntry = [string, ComponentType<icons.IconProps>];

const ICON_GROUPS: [string, IconEntry[]][] = [
  [
    'Signals (solid, coloured)',
    [
      ['CircleIcon', icons.CircleIcon],
      ['TriangleIcon', icons.TriangleIcon],
      ['BoxIcon', icons.BoxIcon],
      ['StarIcon', icons.StarIcon],
    ],
  ],
  [
    'Zones (outline)',
    [
      ['BridgeIcon', icons.BridgeIcon],
      ['TowerIcon', icons.TowerIcon],
      ['MarketIcon', icons.MarketIcon],
      ['CaveIcon', icons.CaveIcon],
    ],
  ],
  [
    'Counters (outline)',
    [
      ['WallIcon', icons.WallIcon],
      ['NetIcon', icons.NetIcon],
      ['FlareIcon', icons.FlareIcon],
      ['DroneIcon', icons.DroneIcon],
    ],
  ],
  [
    'Status (outline, hexagon for warnings)',
    [
      ['ArrowIcon', icons.ArrowIcon],
      ['ClockIcon', icons.ClockIcon],
      ['HitIcon', icons.HitIcon],
      ['InfoIcon', icons.InfoIcon],
      ['JamIcon', icons.JamIcon],
      ['LockIcon', icons.LockIcon],
      ['MissIcon', icons.MissIcon],
      ['OfflineIcon', icons.OfflineIcon],
      ['PauseIcon', icons.PauseIcon],
      ['ShieldIcon', icons.ShieldIcon],
      ['SoundIcon', icons.SoundIcon],
      ['VibrationIcon', icons.VibrationIcon],
      ['WarnIcon', icons.WarnIcon],
    ],
  ],
];

const ICON_COUNT = ICON_GROUPS.reduce((total, [, list]) => total + list.length, 0);

const tokenValue = (token: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(`--color-${token}`).trim();

function luminance(hex: string) {
  const channel = (start: number) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function ratio(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05);
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id}>
      <h2 className="gx-h2">{title}</h2>
      {children}
    </section>
  );
}

function Specimen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="gx-specimen">
      <h3 className="gx-h3">{title}</h3>
      <div className="gx-row">{children}</div>
    </div>
  );
}

function Tokens() {
  return (
    <Section id="tokens" title="Colour tokens and contrast">
      <ul className="gx-swatches">
        {[...TEXT_TOKENS, ...BACK_TOKENS, ...OTHER_TOKENS]
          .filter((token, index, all) => all.indexOf(token) === index)
          .map((token) => (
            <li key={token} className="gx-swatch">
              <span className="gx-chip" style={{ background: `var(--color-${token})` }} />
              <span>--color-{token}</span>
              <code>{tokenValue(token)}</code>
            </li>
          ))}
      </ul>
      <p className="gx-note">
        Text colour on background (WCAG ratio). Text needs 4.5. Threat text is not allowed on band.
      </p>
      <div className="gx-scroll">
        <table className="gx-table">
          <thead>
            <tr>
              <th>text on</th>
              {BACK_TOKENS.map((back) => (
                <th key={back}>{back}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TEXT_TOKENS.map((text) => (
              <tr key={text}>
                <th>{text}</th>
                {BACK_TOKENS.map((back) => {
                  if (text === 'threat' && back === 'band') return <td key={back}>not allowed</td>;
                  const value = ratio(tokenValue(text), tokenValue(back));
                  return (
                    <td key={back} className={value >= 4.5 ? 'gx-pass' : 'gx-fail'}>
                      {value.toFixed(2)} {value >= 4.5 ? 'pass' : 'FAIL'}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <th>border-strong (needs 3)</th>
              {BACK_TOKENS.map((back) => {
                const value = ratio(tokenValue('border-strong'), tokenValue(back));
                return (
                  <td key={back} className={value >= 3 ? 'gx-pass' : 'gx-fail'}>
                    {value.toFixed(2)} {value >= 3 ? 'pass' : 'FAIL'}
                  </td>
                );
              })}
            </tr>
            <tr>
              <th>on-fill on primary / accent / threat / success / violet / warning</th>
              {['primary', 'accent', 'threat', 'success', 'violet', 'warning'].map((fill) => {
                const value = ratio(tokenValue('on-fill'), tokenValue(fill));
                return (
                  <td key={fill} className={value >= 4.5 ? 'gx-pass' : 'gx-fail'}>
                    {fill} {value.toFixed(2)}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
      <Specimen title="Type">
        <p className="gx-type gx-type--display">Barlow Condensed 700 CIRCLE TRIANGLE BOX STAR 0:42</p>
        <p className="gx-type">Barlow 400 and 600. The quick brown fox jumps over the lazy dog. 0123456789</p>
        <p className="gx-type gx-type--digits">Tabular digits 1111 vs 8888</p>
      </Specimen>
    </Section>
  );
}

function Icons() {
  return (
    <Section id="icons" title={`Icons (${ICON_COUNT})`}>
      {ICON_GROUPS.map(([title, list]) => (
        <Specimen key={title} title={title}>
          {list.map(([iconName, Render]) => (
            <figure key={iconName} className="gx-icon">
              <div className="gx-icon__sizes">
                <Render size={24} />
                <Render size={48} />
                <Render size={96} />
              </div>
              <figcaption>{iconName}</figcaption>
            </figure>
          ))}
        </Specimen>
      ))}
    </Section>
  );
}

function Components() {
  const [toasts, setToasts] = useState(false);
  const [modal, setModal] = useState<'closed' | 'plain' | 'blocking'>('closed');
  const [selected, setSelected] = useState<(typeof COUNTERS)[number] | null>('NET');
  return (
    <Section id="components" title="Components">
      <Specimen title="Button: variants, sizes, disabled, loading, icon">
        <Button>Join</Button>
        <Button variant="secondary">Practice</Button>
        <Button variant="danger">Reset</Button>
        <Button variant="ghost">Skip</Button>
        <Button size="lg">Start match</Button>
        <Button disabled>Disabled</Button>
        <Button loading>Joining...</Button>
        <Button variant="secondary" icon={<icons.LockIcon />} disabled>
          Locked
        </Button>
      </Specimen>
      <Specimen title="SignalBadge: shape, word and colour">
        {SHAPES.map((shape) => (
          <SignalBadge key={shape} shape={shape} />
        ))}
        <SignalBadge shape="BOX" fake />
      </Specimen>
      <Specimen title="ClueCard: every kind, jammed, no clue, waiting, practice hint">
        <div className="gx-narrow">
          {longestFragments.map((fragment) => (
            <ClueCard key={fragment.kind} fragment={fragment} />
          ))}
          <ClueCard fragment={whereClue} hint="Say it out loud. Do not show your phone." />
          <ClueCard state="jammed" />
          <ClueCard state="none" />
          <ClueCard state="waiting" />
        </div>
      </Specimen>
      <Specimen title="CounterButton: idle, selected (tap to change), disabled, locked, locked while selected">
        <div className="cc-counters gx-narrow">
          {COUNTERS.map((counter) => (
            <CounterButton
              key={counter}
              counter={counter}
              selected={selected === counter}
              onSelect={(next) => setSelected(next === selected ? null : next)}
            />
          ))}
        </div>
        <div className="cc-counters gx-narrow">
          <CounterButton counter="WALL" disabled />
          <CounterButton counter="NET" locked />
          <CounterButton counter="FLARE" selected locked />
        </div>
      </Specimen>
      <Specimen title="ZoneTile play: idle, armed, sending, hit, miss, locked">
        <div className="cc-zones gx-narrow">
          <ZoneTile variant="play" zone="BRIDGE" />
          <ZoneTile variant="play" zone="TOWER" armed />
          <ZoneTile variant="play" zone="CAVE" feedback="sending" />
          <ZoneTile variant="play" zone="MARKET" feedback="hit" />
          <ZoneTile variant="play" zone="CAVE" feedback="miss" />
          <ZoneTile variant="play" zone="BRIDGE" disabled locked />
          <ZoneTile variant="play" zone="TOWER" disabled />
        </div>
      </Specimen>
      <Specimen title="ZoneTile map (screen): idle and closed-wave answer">
        <div className="gx-mapspec">
          <ZoneTile variant="map" zone="BRIDGE" />
          <ZoneTile variant="map" zone="CAVE" closedAnswer />
        </div>
      </Specimen>
      <Specimen title="Clock: normal, low, zero, unknown, untimed, screen sizes">
        <Clock label="MATCH" msLeft={72_000} totalMs={75_000} />
        <Clock label="MATCH" msLeft={8000} totalMs={75_000} />
        <Clock label="WAVE" msLeft={0} totalMs={22_000} />
        <Clock label="MATCH" msLeft={null} />
        <Clock label="MATCH" msLeft={null} untimed />
        <Clock label="MATCH" msLeft={72_000} totalMs={75_000} size="screen" />
        <Clock label="WAVE" msLeft={14_000} totalMs={22_000} size="screen-sm" />
      </Specimen>
      <Specimen title="Shields: 3, 2, 1, 0, practice, screen">
        <Shields value={3} />
        <Shields value={2} />
        <Shields value={1} />
        <Shields value={0} />
        <Shields value={3} muted />
        <Shields value={2} size="screen" />
      </Specimen>
      <Specimen title="Toast: four kinds, then the region (max 3, dismiss works)">
        <div className="gx-inline-toasts">
          <Toast kind="info" title="Next wave">
            Clues change now.
          </Toast>
          <Toast kind="success" title="Hit" />
          <Toast kind="warning" title="Locked">
            Wait for the lockout to end.
          </Toast>
          <Toast kind="error" title="Error" onDismiss={() => undefined}>
            Something went wrong. Try again.
          </Toast>
        </div>
        <Button variant="secondary" onClick={() => setToasts(true)}>
          Show 4 toasts in the region
        </Button>
        <ToastRegion>
          {toasts
            ? ['One', 'Two', 'Three', 'Four'].map((word) => (
                <Toast key={word} kind="info" title={word} onDismiss={() => setToasts(false)} />
              ))
            : null}
        </ToastRegion>
      </Specimen>
      <Specimen title="Modal: dismissible and blocking">
        <Button variant="secondary" onClick={() => setModal('plain')}>
          Open modal
        </Button>
        <Button variant="secondary" onClick={() => setModal('blocking')}>
          Open blocking modal
        </Button>
        <Modal
          open={modal === 'plain'}
          title="Leave the room?"
          onClose={() => setModal('closed')}
          actions={<Button onClick={() => setModal('closed')}>Stay</Button>}
        >
          Your seat is held for 8 seconds.
        </Modal>
        <Modal
          open={modal === 'blocking'}
          dismissible={false}
          title="Refresh the page"
          actions={<Button onClick={() => setModal('closed')}>Refresh</Button>}
        >
          Esc and the backdrop do nothing here.
        </Modal>
      </Specimen>
      <Specimen title="StatusPanel: info, busy, warning, error">
        <StatusPanel title="Waiting">The match starts soon.</StatusPanel>
        <StatusPanel busy title="Connecting...">
          Please wait.
        </StatusPanel>
        <StatusPanel variant="warning" title="Room is full">
          Ask staff.
        </StatusPanel>
        <StatusPanel variant="error" title="Something broke" action={<Button>Reload</Button>}>
          Reload to get back in.
        </StatusPanel>
      </Specimen>
      <Specimen title="SeatChip: online, offline, you, long string">
        <SeatChip name="Falcon" />
        <SeatChip name="Comet" online={false} />
        <SeatChip name="Raven" you />
        <div className="gx-tiny">
          <SeatChip name="Averyveryverylongcallsign" />
        </div>
      </Specimen>
      <Specimen title="OutcomeChip: all five outcomes">
        {(['SOLVED', 'EXPIRED', 'FAILED', 'TIME_UP', 'ABANDONED'] as const).map((outcome) => (
          <OutcomeChip key={outcome} outcome={outcome} />
        ))}
      </Specimen>
    </Section>
  );
}

const here = () => location.pathname;

function Mockups() {
  return (
    <>
      <Section id="phone" title="Phone mockups (390 x 844; stress frame 360 x 640)">
        <div className="gx-shots">
          {PHONE_STATES.map((state) => {
            const small = state === 'running-longest';
            const href = `${here()}?surface=phone&state=${state}&frame=1`;
            return (
              <figure key={state} className="gx-shot">
                <iframe
                  title={`Phone ${state}`}
                  src={href}
                  width={small ? 360 : 390}
                  height={small ? 640 : 844}
                  loading="lazy"
                />
                <figcaption>
                  <a href={href}>{state}</a> - {PHONE[state].title}
                </figcaption>
              </figure>
            );
          })}
        </div>
      </Section>
      <Section id="screen" title="Screen mockups (1920 x 1080, shown at 30%)">
        <div className="gx-shots">
          {SCREEN_STATES.map((state) => {
            const href = `${here()}?surface=screen&state=${state}&frame=1`;
            return (
              <figure key={state} className="gx-shot">
                <div className="gx-scaled">
                  <iframe title={`Screen ${state}`} src={href} width={1920} height={1080} loading="lazy" />
                </div>
                <figcaption>
                  <a href={href}>{state}</a> - {SCREEN[state].title}
                </figcaption>
              </figure>
            );
          })}
        </div>
      </Section>
    </>
  );
}

function Frame({ surface, state }: { surface: string; state: string }) {
  if (surface === 'phone' && Object.hasOwn(PHONE, state)) return <>{PHONE[state as PhoneState].render()}</>;
  if (surface === 'screen' && Object.hasOwn(SCREEN, state)) return <>{SCREEN[state as ScreenState].render()}</>;
  return (
    <p>
      Unknown state "{state}" for {surface}.
    </p>
  );
}

export function Gallery() {
  const params = new URLSearchParams(location.search);
  if (params.get('frame') === '1')
    return <Frame surface={params.get('surface') ?? ''} state={params.get('state') ?? ''} />;
  return (
    <div className="gx-page">
      <header className="gx-head">
        <h1 className="gx-h1">Comms Check style gallery</h1>
        <p className="gx-note">Development only. This page is not part of the production build.</p>
        <nav aria-label="Contents">
          <a href="#tokens">Tokens</a> <a href="#icons">Icons</a> <a href="#components">Components</a>{' '}
          <a href="#phone">Phone mockups</a> <a href="#screen">Screen mockups</a>
        </nav>
      </header>
      <Tokens />
      <Icons />
      <Components />
      <Mockups />
    </div>
  );
}
