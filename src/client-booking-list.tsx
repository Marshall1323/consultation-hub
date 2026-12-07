import { useState } from 'react';
import type { Translate } from './workspace';

const bookingStatuses = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'EXPIRED'];

type ListBooking = {
  id: number;
  startAt: string;
  endAt: string;
  status: string;
  format: string;
  offer: { name: string; nameEn: string; lawyer: { user: { name: string } } };
};

type Props = {
  records: ListBooking[];
  t: Translate;
  status: (key: string) => string;
  format: (value: string) => string;
  open: (id: number) => void;
};

export function ClientBookingList({ records, t, status, format, open }: Props) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const locale = t('uk-UA', 'en-GB');
  const timeZone = 'Europe/Kyiv';
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone });
  const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone });
  const now = Date.now();
  const words = search.trim().toLocaleLowerCase(locale).split(/\s+/).filter(Boolean);
  const chronological = records.filter(record => {
    if (statusFilter && record.status !== statusFilter) return false;
    const start = new Date(record.startAt);
    const text = [record.offer.name, record.offer.nameEn, record.offer.lawyer.user.name,
      date.format(start), clock.format(start), format(record.format)].join(' ').toLocaleLowerCase(locale);
    return words.every(word => text.includes(word));
  }).sort((left, right) =>
    Date.parse(left.startAt) - Date.parse(right.startAt) || left.id - right.id);
  const upcoming = chronological.filter(record => Date.parse(record.endAt) > now);
  const past = chronological.filter(record => Date.parse(record.endAt) <= now).reverse();

  return <div className="client-bookings-list">
    <div className="panel client-bookings-filters" role="search" aria-label={t('Пошук записів', 'Find bookings')}>
      <label>{t('Пошук записів', 'Search bookings')}
        <input type="search" value={search} onChange={event => setSearch(event.currentTarget.value)}
          placeholder={t('Ім’я юриста або послуга', 'Lawyer name or service')} />
      </label>
      <label><span id="client-bookings-status-label">{t('Статус', 'Status')}</span>
        <select aria-labelledby="client-bookings-status-label" value={statusFilter} onChange={event => setStatusFilter(event.currentTarget.value)}>
          <option value="">{t('Усі статуси', 'All statuses')}</option>
          {bookingStatuses.map(key => <option key={key} value={key}>{status(key)}</option>)}
        </select>
      </label>
    </div>
    {chronological.length === 0 ? <p role="status" className="client-bookings-list-empty">
      {records.length ? t('За цими умовами записів не знайдено.', 'No bookings match these filters.')
        : t('Записів ще немає.', 'There are no bookings yet.')}
    </p> :
    [
      { id: 'upcoming-consultations', label: t('Найближчі консультації', 'Upcoming consultations'), items: upcoming },
      { id: 'past-consultations', label: t('Минулі консультації', 'Past consultations'), items: past },
    ].filter(({ items }) => items.length).map(({ id, label, items }) => <section key={id} aria-labelledby={id}>
      <h2 id={id}>{label}</h2>
        <ul>
          {items.map(record => {
            const start = new Date(record.startAt);
            const end = new Date(record.endAt);
            const startDate = date.format(start);
            const endDate = date.format(end);
            return <li key={record.id}>
              <button type="button" className="outline client-booking-row" onClick={event => {
                event.currentTarget.focus({ preventScroll: true });
                open(record.id);
              }}>
                <span className="client-booking-row-date">
                  <time dateTime={record.startAt}>{startDate}</time>
                  <span>{clock.format(start)}–{startDate !== endDate ? endDate + ' ' : ''}{clock.format(end)}</span>
                </span>
                <span className="client-booking-row-description">
                  <strong>{t(record.offer.name, record.offer.nameEn)}</strong>
                  <span>{record.offer.lawyer.user.name}</span>
                  <span>{format(record.format)}</span>
                </span>
                <span className={'status client-booking-status ' + record.status.toLowerCase()}>{status(record.status)}</span>
              </button>
            </li>;
          })}
        </ul>
    </section>)}
  </div>;
}
