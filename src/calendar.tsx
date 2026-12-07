import { useState } from 'react';
import type { Translate } from './workspace';

type Entry = { id: number; startAt: string; status: string; format: string; client: { name: string }; offer: { name: string; nameEn: string } };
const zone = 'Europe/Kyiv';
function localDate(iso: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(iso)).map(part => [part.type, part.value]));
  return [parts.year, parts.month, parts.day].join('-');
}
const utcDay = (value: string) => new Date(value + 'T00:00:00Z');
const dateAt = (date: Date, offset: number) => new Date(+date + offset * 86400000);

export function Calendar({ records, t, status, open }: {
  records: Entry[]; t: Translate; status: (key: string) => string; open: (id: number) => void;
}) {
  const [offset, setOffset] = useState(0);
  const todayKey = localDate(new Date().toISOString());
  const today = utcDay(todayKey);
  const monday = dateAt(today, 7 * offset - (today.getUTCDay() + 6) % 7);
  const days = Array.from({ length: 7 }, (_, i) => dateAt(monday, i));
  const locale = t('uk-UA', 'en-GB');
  const dateLabel = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const weekdayLabel = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });
  const timeLabel = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: zone });

  return <section className="workspace-calendar" aria-label={t('Календар консультацій', 'Consultation calendar')}>
    <header className="workspace-calendar-heading">
      <div>
        <h2 aria-live="polite">{dateLabel.formatRange(days[0], days[6])}</h2>
        <p>{t('Київський час', 'Kyiv time')}</p>
      </div>
      <div className="workspace-week-controls">
        <button type="button" className="outline workspace-week-arrow is-previous" aria-label={t('Попередній тиждень', 'Previous week')}
          onClick={() => setOffset(value => value - 1)} />
        <button type="button" className="quiet" onClick={() => setOffset(0)}>{t('Поточний', 'Current week')}</button>
        <button type="button" className="outline workspace-week-arrow" aria-label={t('Наступний тиждень', 'Next week')}
          onClick={() => setOffset(value => value + 1)} />
      </div>
    </header>
    <div className="workspace-calendar-week">{days.map(day => {
      const key = day.toISOString().slice(0, 10);
      const events = records.filter(record => localDate(record.startAt) === key);
      return <section key={key} className="workspace-calendar-day">
        <h3 className="workspace-day-heading">
          <span>{weekdayLabel.format(day)}</span>
          <time dateTime={key} aria-current={key === todayKey ? 'date' : undefined}>{dateLabel.format(day)}</time>
        </h3>
        {events.length ? events.map(record => <button type="button" key={record.id} className="outline workspace-calendar-entry" onClick={() => open(record.id)}>
          <time dateTime={record.startAt}>{timeLabel.format(new Date(record.startAt))}</time>
          <strong>{record.client.name}</strong>
          <span>{t(record.offer.name, record.offer.nameEn)}</span>
          <span>{record.format === 'online' ? t('Онлайн', 'Online') : t('Офлайн', 'In person')}</span>
          <span className={'status ' + record.status.toLowerCase()}>{status(record.status)}</span>
        </button>) : <p className="workspace-calendar-empty">{t('Записів немає', 'No bookings')}</p>}
      </section>;
    })}</div>
  </section>;
}
