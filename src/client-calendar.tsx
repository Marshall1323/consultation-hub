import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Translate } from './workspace';
import { ClientCalendarEvent } from './client-calendar-event';
import type { CalendarPreview } from './client-calendar-event';
import { ClientCalendarMonth } from './client-calendar-month';
import './client-calendar.css';

type Appointment = {
  id: number;
  startAt: string;
  endAt: string;
  status: string;
  offer: { name: string; nameEn: string; lawyer: { user: { name: string } } };
};

type CalendarProps = {
  records: Appointment[];
  t: Translate;
  status: (key: string) => string;
  open: (id: number) => void;
  selectedId: number | null;
};

type LocalTime = { date: string; minute: number };
type Segment = { record: Appointment; start: number; end: number };
type PositionedSegment = Segment & { key: string; top: number; minHeight: number; height: number };
type CalendarView = 'day' | 'week' | 'month';

const hourHeight = 64;
const minimumCardHeight = 46;
const cardGap = 3;
const minuteHeight = hourHeight / 60;
const minutesPerDay = 1440;
const zone = 'Europe/Kyiv';
const localTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function localParts(instant: Date): LocalTime {
  const parts = Object.fromEntries(localTime.formatToParts(instant).map(part => [part.type, part.value]));
  return { date: [parts.year, parts.month, parts.day].join('-'), minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

function dateAt(date: string, offset = 0) {
  const day = new Date(date + 'T12:00:00Z');
  day.setUTCDate(day.getUTCDate() + offset);
  return day;
}

const keyFor = (date: Date) => date.toISOString().slice(0, 10);
const clock = (minute: number) => [Math.floor(minute / 60), minute % 60].map(value => String(value).padStart(2, '0')).join(':');
const length = (pixels: number) => `${pixels / 16}rem`;

function monthAt(date: string, offset: number) {
  const target = dateAt(date);
  const preferredDay = target.getUTCDate();
  target.setUTCMonth(target.getUTCMonth() + offset, 1);
  const lastDay = dateAt(keyFor(target));
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  target.setUTCDate(Math.min(preferredDay, lastDay.getUTCDate()));
  return keyFor(target);
}

function arrange(day: string, events: Segment[], heights: Record<string, number>): PositionedSegment[] {
  let nextTop = 0;
  return events.map(event => {
    const key = day + ':' + event.record.id;
    const minHeight = Math.max(minimumCardHeight, (event.end - event.start) * minuteHeight - 2);
    const height = Math.max(minHeight, heights[key] ?? 0);
    const top = Math.max(event.start * minuteHeight, nextTop);
    nextTop = top + height + cardGap;
    return { ...event, key, top, minHeight, height };
  });
}

export function ClientCalendar({ records, t, status, open, selectedId }: CalendarProps) {
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const now = localParts(currentTime);
  const today = now.date;
  const [activeDay, setActiveDay] = useState<string>(() => history.state?.calendarDay ?? today);
  const [view, setView] = useState<CalendarView>(() => history.state?.calendarView ?? 'week');
  useEffect(() => {
    if (location.pathname === '/account') {
      history.replaceState({ ...history.state, calendarDay: activeDay, calendarView: view }, '');
    }
  }, [activeDay, view]);
  const [activePreview, setActivePreview] = useState<CalendarPreview>(null);
  const [cardHeights, setCardHeights] = useState<Record<string, number>>({});
  const updateCardHeight = useCallback((key: string, height: number) => {
    setCardHeights(previous => previous[key] === height ? previous : { ...previous, [key]: height });
  }, []);
  const heading = useRef<HTMLHeadingElement>(null);
  const weekViewport = useRef<HTMLDivElement>(null);
  const dayViewport = useRef<HTMLDivElement>(null);
  const activeDate = dateAt(activeDay);
  const weekStart = dateAt(activeDay, -((activeDate.getUTCDay() + 6) % 7));
  const firstDay = keyFor(weekStart);
  const days = Array.from({ length: 7 }, (_, index) => dateAt(firstDay, index));
  const locale = t('uk-UA', 'en-GB');
  const dateWithYear = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const monthWithYear = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const fullDate = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const dayNumber = new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: 'UTC' });

  useEffect(() => {
    let timer: number;
    function tick() {
      const time = new Date();
      setCurrentTime(time);
      timer = window.setTimeout(tick, 60_000 - time.getTime() % 60_000);
    }
    tick();
    return () => window.clearTimeout(timer);
  }, []);

  const appointments = records.flatMap(record => {
    const start = new Date(record.startAt);
    const end = new Date(record.endAt);
    const duration = (+end - +start) / 60000;
    if (!Number.isFinite(duration) || duration <= 0) return [];
    const from = localParts(start);
    const to = localParts(end);
    if (to.date === from.date && to.minute <= from.minute) {
      to.minute = Math.min(minutesPerDay, from.minute + Math.max(1, Math.ceil(duration)));
    }
    return [{ record, from, to }];
  });
  const selected = appointments.find(({ record }) => record.id === selectedId);
  const selectedStart = selected?.from.date;
  const selectedEnd = selected?.to.date;
  const selectedEndsAtMidnight = selected?.to.minute === 0;
  useEffect(() => {
    if (!selectedStart || !selectedEnd) return;
    setActiveDay(current => {
      const isInAppointment = current >= selectedStart &&
        (current < selectedEnd || (current === selectedEnd && !selectedEndsAtMidnight));
      return isInAppointment ? current : selectedStart;
    });
  }, [selectedId, selectedStart, selectedEnd, selectedEndsAtMidnight]);

  useEffect(() => {
    const viewport = weekViewport.current;
    if (view !== 'week' || !viewport) return;
    const revealDay = () => {
      if (viewport.scrollWidth <= viewport.clientWidth) return;
      const day = viewport.querySelector<HTMLElement>('.client-calendar-day[data-active=true]');
      const gutter = viewport.querySelector<HTMLElement>('.client-calendar-gutter');
      if (!day || !gutter) return;
      viewport.scrollLeft += day.getBoundingClientRect().left - viewport.getBoundingClientRect().left - gutter.offsetWidth;
    };
    revealDay();
    const observer = new ResizeObserver(revealDay);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [activeDay, view]);

  function eventsOn(key: string): Segment[] {
    return appointments.flatMap(({ record, from, to }) => {
      if (key < from.date || key > to.date) return [];
      const start = key === from.date ? from.minute : 0;
      const end = key === to.date ? to.minute : minutesPerDay;
      return end > start ? [{ record, start, end }] : [];
    }).sort((left, right) => left.start - right.start || right.end - left.end || left.record.id - right.record.id);
  }

  function changePeriod(offset: number) {
    setActiveDay(day => view === 'month' ? monthAt(day, offset) : keyFor(dateAt(day, view === 'week' ? offset * 7 : offset)));
  }

  function showDay(day: string) {
    setActiveDay(day);
    setView('day');
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }

  function renderEvent({ record, start, end }: Segment, day: string, position?: PositionedSegment) {
    return <ClientCalendarEvent key={record.id} consultation={t(record.offer.name, record.offer.nameEn)}
      lawyer={record.offer.lawyer.user.name} startTime={clock(start)} timeRange={`${clock(start)}–${clock(end)}`}
      status={record.status} statusLabel={status(record.status)} selected={selectedId === record.id}
      activePreview={activePreview} setActivePreview={setActivePreview}
      compact={!position}
      style={position ? { top: length(position.top), minHeight: length(position.minHeight) } : undefined}
      layoutKey={position?.key} onHeight={updateCardHeight}
      onOpen={() => { setActiveDay(day); open(record.id); }} />;
  }

  const visibleDays = view === 'week' ? days : view === 'day' ? [activeDate] : [];
  const showsCurrentTime = visibleDays.some(day => keyFor(day) === today);
  const currentTimeTop = length(now.minute * minuteHeight);
  const segmentsByDay = visibleDays.map(date => {
    const day = keyFor(date);
    return arrange(day, eventsOn(day), cardHeights);
  });
  const segments = segmentsByDay.flat();
  const hours = Array.from({ length: 25 }, (_, hour) => hour);
  const plotHeight = Math.max(24 * hourHeight + 28,
    ...segments.map(event => event.top + event.height + cardGap));
  const boardStyle = {
    '--client-calendar-hour': length(hourHeight),
    '--client-calendar-height': length(plotHeight),
  } as CSSProperties;
  const earliestDayMinute = segments[0]?.start ?? (activeDay === today ? now.minute : 9 * 60);
  const initialHour = view === 'week'
    ? Math.floor(Math.min(8 * 60, ...segments.map(event => event.start)) / 60)
    : Math.max(0, Math.floor(earliestDayMinute / 60) - 1);
  const timePeriod = view === 'week' ? firstDay : activeDay;
  useEffect(() => {
    const viewport = view === 'week' ? weekViewport.current : view === 'day' ? dayViewport.current : null;
    const hour = viewport?.querySelector<HTMLElement>(`[data-hour="${viewport.dataset.startHour}"]`);
    if (viewport && hour) viewport.scrollTop = hour.offsetTop;
  }, [timePeriod, view]);
  const views: { value: CalendarView; label: string }[] = [
    { value: 'day', label: t('День', 'Day') }, { value: 'week', label: t('Тиждень', 'Week') }, { value: 'month', label: t('Місяць', 'Month') },
  ];
  const periodLabel = view === 'month' ? monthWithYear.format(activeDate) : view === 'day' ? dateWithYear.format(activeDate) : dateWithYear.formatRange(days[0], days[6]);
  const previous = view === 'month' ? t('Попередній місяць', 'Previous month') : view === 'day' ? t('Попередній день', 'Previous day') : t('Попередній тиждень', 'Previous week');
  const next = view === 'month' ? t('Наступний місяць', 'Next month') : view === 'day' ? t('Наступний день', 'Next day') : t('Наступний тиждень', 'Next week');

  return <section className="client-calendar" aria-label={t('Календар моїх записів', 'My bookings calendar')}>
    <header className="client-calendar-toolbar">
      <div className="client-calendar-period">
        <div className="client-calendar-controls">
          <button type="button" className="outline client-calendar-arrow is-previous" aria-label={previous} onClick={() => changePeriod(-1)} />
          <button type="button" className="outline client-calendar-today" onClick={() => setActiveDay(today)}>{t('Сьогодні', 'Today')}</button>
          <button type="button" className="outline client-calendar-arrow" aria-label={next} onClick={() => changePeriod(1)} />
        </div>
        <h2 ref={heading} tabIndex={-1} aria-live="polite">{periodLabel}</h2>
      </div>
      <select className="client-calendar-views" aria-label={t('Вигляд календаря', 'Calendar view')}
        value={view} onChange={event => setView(event.currentTarget.value as CalendarView)}>
        {views.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select>
    </header>

    {view !== 'month' && <div className={`client-calendar-picker client-calendar-picker--${view}`} role="group" aria-label={t('Дні календаря', 'Calendar dates')}>
      {days.map(day => {
        const key = keyFor(day);
        return <button type="button" key={key} className="outline" aria-label={fullDate.format(day)}
          aria-pressed={key === activeDay} onClick={() => setActiveDay(key)}>
          <span>{weekday.format(day)}</span><strong>{dayNumber.format(day)}</strong>
        </button>;
      })}
    </div>}

    {view === 'month' ? <div className="client-calendar-viewport" role="region"
      aria-label={t('Сітка місяця', 'Month grid')} tabIndex={0}>
      <ClientCalendarMonth activeDay={activeDay} today={today} t={t} openDay={showDay}
      eventsForDate={day => eventsOn(day).map(event => ({
        id: event.record.id, status: event.record.status, element: renderEvent(event, day),
      }))} /></div> :
    <div className={`client-calendar-viewport client-calendar-viewport--${view}`} ref={view === 'week' ? weekViewport : dayViewport}
      role="region" aria-label={view === 'week' ? t('Сітка тижня', 'Week grid') : t('Години дня', 'Hours of the day')}
      data-start-hour={initialHour} tabIndex={0}>
    <div className={`client-calendar-board client-calendar-board--${view}`} style={boardStyle}>
      <div className="client-calendar-gutter" aria-hidden="true">
        <div className="client-calendar-gutter-title" />
        <div className="client-calendar-plot">
          {hours.map((hour, index) => <span key={hour} className="client-calendar-hour" data-hour={hour} style={{ top: length(index * hourHeight) }}>{clock(hour * 60)}</span>)}
        </div>
      </div>
      {visibleDays.map((day, index) => {
        const key = keyFor(day);
        const events = segmentsByDay[index];
        return <section key={key} className="client-calendar-day" data-active={activeDay === key} data-today={today === key}
          aria-label={fullDate.format(day)}>
          {view === 'week' && <h3 className="client-calendar-date"><button type="button" className="quiet"
            aria-label={fullDate.format(day)} aria-current={today === key ? 'date' : undefined} onClick={() => showDay(key)}>
            <span>{weekday.format(day)}</span><time dateTime={key}>{dayNumber.format(day)}</time>
          </button></h3>}
          <div className="client-calendar-plot">
            {view === 'day' && events.length === 0 && <p className="client-calendar-empty">{t('Записів немає', 'No bookings')}</p>}
            {events.map(event => renderEvent(event, key, event))}
            {showsCurrentTime && <div className="client-calendar-now" style={{ top: currentTimeTop }}
              aria-hidden={key !== today ? true : undefined}>
              {key === today && <>
                <span className="visually-hidden">{t('Поточний час', 'Current time')}{' '}</span>
                <time dateTime={currentTime.toISOString()}>{clock(now.minute)}</time>
              </>}
            </div>}
          </div>
        </section>;
      })}
    </div>
    </div>}
  </section>;
}
