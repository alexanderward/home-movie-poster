import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { DisplayState } from '../contracts.generated';
import { isSlideshowPreview, useDisplayStore } from '../store';
import { calculateProgress } from '../progress';
import { startAutoReload } from './autoReload';
// Bundled so the TV renders the same type offline instead of falling back to its system fonts.
import '@fontsource/bebas-neue/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';

/** Keep in sync with the `slide-in` animation duration in styles.css. */
const FADE_MS = 1800;

type Slide = { key: string; url: string | null; title: string };

/**
 * Stacks slides so a new poster fades in over the old one. The next image is
 * preloaded first so the fade never reveals a half-decoded poster.
 */
function useCrossfade(slide: Slide) {
  const [layers, setLayers] = useState<Slide[]>(() => [slide]);
  const pending = useRef<string | null>(null);

  useEffect(() => {
    if (layers[layers.length - 1]?.key === slide.key || pending.current === slide.key) return;
    pending.current = slide.key;
    let cancelled = false;
    let cleanup: number | undefined;
    const show = () => {
      if (cancelled) return;
      cancelled = true;
      pending.current = null;
      setLayers((prev) => [...prev.slice(-1), slide]);
      cleanup = window.setTimeout(() => setLayers((prev) => prev.slice(-1)), FADE_MS + 100);
    };
    if (slide.url) {
      const img = new Image();
      img.onload = img.onerror = show;
      img.src = slide.url;
      if (img.complete) show();
    } else {
      show();
    }
    return () => {
      cancelled = true;
      pending.current = null;
      window.clearTimeout(cleanup);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide.key]);

  return layers;
}

function SlideLayer({ slide }: { slide: Slide }) {
  return (
    <div className="slide">
      <div className="poster-frame">
        {slide.url ? <img src={slide.url} alt={`${slide.title} poster`} /> : <div className="poster-empty"><span>{slide.title}</span></div>}
      </div>
    </div>
  );
}

/**
 * The date part of the billing line, saying only what the headline doesn't: nothing for "Tonight", the month and day
 * when the headline already names the weekday or "Tomorrow", and the full date behind "Coming Soon".
 */
function formatDay(value: string | null) {
  if (!value) return '';
  const date = new Date(`${value}T12:00:00`);
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const daysAway = Math.round((date.getTime() - today.getTime()) / 86_400_000);
  if (daysAway <= 0) return '';
  return date.toLocaleDateString(undefined, daysAway < 7
    ? { month: 'long', day: 'numeric' }
    : { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatTime(showtime: string | null) {
  return showtime
    ? new Date(`2000-01-01T${showtime}`).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : '';
}

function formatRuntime(seconds: number) {
  const total = Math.max(0, Math.round(seconds / 60));
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return hours ? `${hours}h ${String(minutes).padStart(2, '0')}m` : `${minutes}m`;
}

/** Top band: the headline centered between two gold rules, like the letters on a marquee. It says *when*. */
function Marquee({ text, live }: { text: string; live: boolean }) {
  // A collection can hide its headline; the band stays (keeping the poster centered) but goes black.
  if (!text) return <header className="marquee" />;
  return (
    <header className="marquee">
      <span className="marquee-rule" aria-hidden="true" />
      <h1 key={text} className="marquee-title">
        {live && <span className="live-dot" aria-hidden="true" />}
        {text}
      </h1>
      <span className="marquee-rule" aria-hidden="true" />
    </header>
  );
}

/**
 * Bottom band: only what the poster and headline can't say (the poster already carries the title). Left empty when
 * there's nothing to add, so the poster stands alone.
 */
function Billing({ children }: { children?: ReactNode }) {
  return <footer className="billing">{children}</footer>;
}

function Showtime({ day, time }: { day: string; time: string }) {
  if (!day && !time) return null;
  return (
    <p key={`${day}|${time}`} className="billing-line">
      {day && <span>{day}</span>}
      {day && time && <span className="billing-sep" aria-hidden="true" />}
      {time && <strong>{time}</strong>}
    </p>
  );
}

function Playback({ progress, duration }: { progress: number; duration: number }) {
  const elapsed = duration * (progress / 100);
  return (
    <div className="billing-line billing-playback">
      <span>{formatRuntime(elapsed)}</span>
      <div className="billing-progress" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100} aria-label={`${Math.round(progress)} percent watched`}>
        <span style={{ width: `${progress}%` }} />
      </div>
      <strong>{formatRuntime(duration - elapsed)} left</strong>
    </div>
  );
}

function Theater({ state, receivedAt }: { state: DisplayState; receivedAt: number }) {
  const [clock, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const progress = state.duration_seconds && state.position_seconds != null
    ? calculateProgress(
      state.position_seconds,
      state.duration_seconds,
      receivedAt,
      state.playback_status === 'playing',
      Date.now() + clock * 0,
    ) : 0;
  const layers = useCrossfade({
    key: `${state.mode}|${state.poster_url ?? state.title}`, url: state.poster_url, title: state.title,
  });
  return (
    <section className={`display-canvas theater ${state.rotation !== 0 ? 'is-rotated' : ''}`}>
      <Marquee text={state.headline} live={state.mode === 'now_playing' && state.playback_status === 'playing'} />
      <div className="stage">
        {layers.map((layer) => <SlideLayer key={layer.key} slide={layer} />)}
        {isSlideshowPreview() && <p className="preview-badge">Slideshow preview</p>}
      </div>
      <Billing>
        {state.mode === 'scheduled' && <Showtime day={formatDay(state.event_date)} time={formatTime(state.showtime)} />}
        {state.mode === 'now_playing' && state.duration_seconds ? <Playback progress={progress} duration={state.duration_seconds} /> : null}
      </Billing>
    </section>
  );
}

/** Re-renders every second so a clock can follow the wall time. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/**
 * Splits the locale's short time into the digits and the day period ("8:42" and "PM"), so the period can be set
 * smaller. Avoids `formatToParts`, which older TV browsers lack; 24-hour locales simply have no period.
 */
function splitTime(date: Date) {
  const text = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const digits = text.match(/\d{1,2}[:.]\d{2}/)?.[0] ?? text;
  return { digits, period: text.replace(digits, '').trim() };
}

/** Sunburst rays rising from the footlights, in the 200×300 one-sheet's coordinates. */
const SUN = { x: 100, y: 252 };
const RAYS = Array.from({ length: 23 }, (_, index) => {
  const angle = Math.PI + (Math.PI * (index + 1)) / 24;
  return { x: SUN.x + Math.cos(angle) * 320, y: SUN.y + Math.sin(angle) * 320, strong: index % 2 === 0 };
});
/** The proscenium: an arch over straight jambs, inset from the card's double rule. */
const ARCH = 'M22 282V96A78 78 0 0 1 178 96V282Z';

/**
 * Shown when nothing is on the bill: an art deco one-sheet in the poster's own frame, so the wall still looks like a
 * cinema. The marquee names the day and the card carries the time and date; the whole screen drifts very slowly so
 * it can't burn in.
 */
function HouseClock({ rotated }: { rotated: boolean }) {
  const now = useNow();
  const { digits, period } = splitTime(now);
  const weekday = now.toLocaleDateString(undefined, { weekday: 'long' });
  const date = now.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
  return (
    <section className={`display-canvas theater house-clock ${rotated ? 'is-rotated' : ''}`}>
      <Marquee text={weekday} live={false} />
      <div className="stage">
        <div className="poster-frame">
          <div className="clock-card">
            <svg className="clock-art" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
              <defs>
                <clipPath id="clock-arch"><path d={ARCH} /></clipPath>
              </defs>
              <rect className="deco-line" x="6" y="6" width="188" height="288" />
              <rect className="deco-line faint" x="10" y="10" width="180" height="280" />
              <g clipPath="url(#clock-arch)">
                {RAYS.map((ray, index) => (
                  <line key={index} className={ray.strong ? 'deco-ray' : 'deco-ray faint'} x1={SUN.x} y1={SUN.y} x2={ray.x} y2={ray.y} />
                ))}
                <circle className="deco-sun" cx={SUN.x} cy={SUN.y} r="22" />
                <circle className="deco-line faint" cx={SUN.x} cy={SUN.y} r="30" />
                <circle className="deco-line faint" cx={SUN.x} cy={SUN.y} r="38" />
                <rect className="deco-floor" x="0" y={SUN.y} width="200" height="48" />
              </g>
              <path className="deco-line" d={ARCH} />
              <path className="deco-line faint" d={`M28 ${SUN.y}V96A72 72 0 0 1 172 96V${SUN.y}`} />
              <line className="deco-line" x1="22" y1={SUN.y} x2="178" y2={SUN.y} />
              <line className="deco-line faint" x1="22" y1={SUN.y + 8} x2="178" y2={SUN.y + 8} />
              <line className="deco-line faint" x1="22" y1={SUN.y + 16} x2="178" y2={SUN.y + 16} />
              <path className="deco-gem" d="M100 11l5 7-5 7-5-7z" />
              <path className="deco-gem" d="M6 6h8L6 14zM194 6h-8l8 8zM6 294h8l-8-8zM194 294h-8l8-8z" />
            </svg>
            <div className="clock-face">
              <p key={digits} className="clock-time">
                {digits}
                {period && <small>{period}</small>}
              </p>
              <span className="clock-rule" aria-hidden="true"><i /></span>
              <p className="clock-date">{date}</p>
            </div>
          </div>
        </div>
      </div>
      <Billing />
    </section>
  );
}

export function Display() {
  const { state, receivedAt, offline, connect } = useDisplayStore();
  useEffect(() => connect(), [connect]);
  useEffect(() => startAutoReload(), []);

  if (offline) {
    return (
      <main className={`display-shell rotation-${state?.rotation ?? 0}`}>
        <section className="display-canvas offline-canvas">
          <div className="display-offline" role="status">
            <h1>Server offline</h1>
            <p>Trying to reconnect…</p>
          </div>
        </section>
      </main>
    );
  }
  if (!state) return <main className="display-loading">Preparing your display…</main>;
  const rotated = state.rotation !== 0;

  if (state.mode === 'setup') {
    return (
      <main className={`display-shell rotation-${state.rotation}`}>
        <HouseClock rotated={rotated} />
      </main>
    );
  }

  return (
    <main className={`display-shell rotation-${state.rotation}`}>
      <Theater state={state} receivedAt={receivedAt} />
    </main>
  );
}
