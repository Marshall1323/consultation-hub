import type { ReactElement } from 'react';
import type { Translate } from './workspace';
import './client-calendar-month.css';

type MonthProps = {
  activeDay: string;
  today: string;
  t: Translate;
  eventsForDate: (date: string) => readonly { id: number; status: string; element: ReactElement }[];
  openDay: (date: string) => void;
};

const daysInWeek = 7;
const visibleEventCount = 4;

function moveDay(date: Date, offset: number) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + offset);
  return result;
}

export function ClientCalendarMonth({ activeDay, today, t, eventsForDate, openDay }: MonthProps) {
  const monthKey = activeDay.slice(0, 7);
  const first = new Date(monthKey + '-01T12:00:00Z');
  const offset = (first.getUTCDay() + 6) % daysInWeek;
  const start = moveDay(first, -offset);
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const weeks = Math.ceil((offset + last.getUTCDate()) / daysInWeek);
  const weekdays = Array.from({ length: daysInWeek }, (_, index) => moveDay(start, index));
  const locale = t('uk-UA', 'en-GB');
  const weekdayShort = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const weekdayLong = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });
  const fullDate = new Intl.DateTimeFormat(locale, {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
  const dayNumber = new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: 'UTC' });

  return <div className="client-calendar-month">
    <table aria-label={t('Записи за місяць', 'Monthly bookings')}>
      <thead><tr>
        {weekdays.map(day => <th key={day.getUTCDay()} scope="col" aria-label={weekdayLong.format(day)}>{weekdayShort.format(day)}</th>)}
      </tr></thead>
      <tbody>
        {Array.from({ length: weeks }, (_, week) => <tr key={week}>
          {weekdays.map((_, index) => {
            const date = moveDay(start, week * daysInWeek + index);
            const key = date.toISOString().slice(0, 10);
            const inMonth = key.startsWith(monthKey);
            const events = inMonth ? eventsForDate(key) : [];
            const remaining = events.length - visibleEventCount;
            const label = fullDate.format(date);
            return <td key={key} data-adjacent={!inMonth} data-today={key === today}>
              <div className="client-calendar-month-cell">
                {inMonth
                  ? <button type="button" className="quiet client-calendar-month-date"
                    aria-label={events.length ? label + ', ' + t('кількість записів', 'number of bookings') + ' ' + events.length : label}
                    aria-current={key === today ? 'date' : undefined} onClick={() => openDay(key)}>
                    <time dateTime={key}>{dayNumber.format(date)}</time>
                    {events.length > 0 && <span className="client-calendar-month-dots" aria-hidden="true">
                      {events.slice(0, 3).map(event => <span key={event.id} className={event.status.toLowerCase()} />)}
                    </span>}
                  </button>
                  : <time dateTime={key} className="client-calendar-month-adjacent" aria-current={key === today ? 'date' : undefined}>{dayNumber.format(date)}</time>}
                {events.length > 0 && <ul className="client-calendar-month-events">
                  {events.slice(0, visibleEventCount).map(event => <li key={event.id}>{event.element}</li>)}
                  {remaining > 0 && <li><button type="button" className="quiet client-calendar-month-overflow"
                    aria-label={t('Ще записів', 'More bookings') + ' ' + remaining + ', ' + label}
                    onClick={() => openDay(key)}>+{remaining}</button></li>}
                </ul>}
              </div>
            </td>;
          })}
        </tr>)}
      </tbody>
    </table>
  </div>;
}
