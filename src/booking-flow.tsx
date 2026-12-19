import { useEffect, useRef, useState } from 'react';
import type { Translate } from './workspace';
import './booking.css';

type BookingFlowProps = {
  t: Translate;
  locale: string;
  mode: 'book' | 'reschedule' | 'repeat';
  title: string;
  lawyer: string;
  service: string;
  format: string;
  price: string;
  duration: number;
  previousTime?: string;
  date: string;
  times: string[] | null;
  selectedTime: string;
  calendarDate: (offset: number) => string;
  time: (value: string, full?: boolean) => string;
  error: string;
  pending: boolean;
  overlapWarning: boolean;
  changeDate: (value: string) => void;
  nextDay: () => Promise<string | null>;
  pickTime: (value: string) => void;
  retry: () => void;
  back: () => void;
  submit: (acceptOverlap: boolean) => void;
  reviewing: boolean;
  review: (value: boolean) => void;
};

function dateLabel(date: string, locale: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z'));
}

function dateRange(start: string, end: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' })
    .formatRange(new Date(start + 'T12:00:00Z'), new Date(end + 'T12:00:00Z'));
}

export function BookingFlow(props: BookingFlowProps) {
  const { t, locale, mode, date, times, selectedTime, reviewing, review, time, pending, calendarDate } = props;
  const [week, setWeek] = useState(0);
  const currentHeading = useRef<HTMLHeadingElement | null>(null);
  const focusAfterStep = useRef(false);
  const days = Array.from({ length: Math.min(7, 31 - week) }, (_, i) => calendarDate(week + i));
  const duration = props.duration + ' ' + t('хв', 'min');
  const complete = (value: string) => time(new Date(Date.parse(value) + props.duration * 60000).toISOString());
  const range = (start: string, end: string) => t('з ' + start + ' до ' + end, start + ' to ' + end);
  const fullDate = (value: string) => dateLabel(value, locale, { dateStyle: 'long' });
  const dayNumber = (value: string) => dateLabel(value, locale, { day: 'numeric' });
  const weekday = (value: string) => dateLabel(value, locale, { weekday: 'short' });
  const steps = [
    { label: mode === 'book' ? t('Послуга', 'Service') : t('Консультація', 'Consultation'), back: props.back },
    { label: t('Дата й час', 'Date and time'), back: reviewing ? () => setReviewing(false) : undefined },
    { label: t('Перевірка', 'Review') },
  ];
  const currentStep = reviewing ? 2 : 1;

  useEffect(() => {
    if (focusAfterStep.current) {
      currentHeading.current?.focus();
      focusAfterStep.current = false;
    }
  }, [reviewing]);

  function setReviewing(value: boolean) {
    focusAfterStep.current = true;
    review(value);
  }

  const [search, setSearch] = useState<'idle' | 'busy' | 'empty' | 'error'>('idle');
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);
  async function findDay() {
    const id = ++request.current;
    setSearch('busy');
    try {
      const result = await props.nextDay();
      if (id !== request.current) return;
      if (result) chooseDate(result);
      else setSearch('empty');
    } catch { if (id === request.current) setSearch('error'); }
  }
  function chooseDate(value: string) {
    request.current++;
    setSearch('idle');
    if (value) {
      const offset = Math.round((Date.parse(value) - Date.parse(calendarDate(0))) / 86400000);
      if (offset >= 0 && offset <= 30) setWeek(Math.floor(offset / 7) * 7);
    }
    props.changeDate(value);
  }

  return <section className="booking-flow" aria-labelledby="booking-title">
    <header className="page-head booking-heading"><h1 id="booking-title">{props.title}</h1></header>
    <nav aria-label={t('Кроки запису', 'Booking steps')} className="booking-path">
      <ol>
        {steps.map(({ label, back }, index) => {
          const step = <>
            <span className="booking-step-number" aria-hidden="true">{index + 1}</span>
            <span className="booking-step-label">{label}</span>
          </>;
          return <li key={index} className={index < currentStep ? 'is-complete' : undefined}
            aria-current={index === currentStep ? 'step' : undefined}>
            {back ? <button type="button" className="booking-step" disabled={pending} onClick={back}>{step}</button>
              : <span className="booking-step">{step}</span>}
          </li>;
        })}
      </ol>
    </nav>
    {props.error && <p className="error" role="alert">{props.error}</p>}
    <div className="booking-mobile-context">
      <strong>{props.lawyer}</strong>
      <p>{props.service}</p>
      <p className="booking-mobile-facts"><span>{props.format}</span><span>{duration}</span>{!reviewing && <strong>{props.price}</strong>}</p>
      {!reviewing && props.previousTime && <p>{t('Поточний запис', 'Current booking')} <strong>{props.previousTime}</strong></p>}
    </div>
    <div className="booking-workspace">
      {reviewing && selectedTime ? <section className="booking-content booking-review">
        <h2 ref={currentHeading} tabIndex={-1}>{mode === 'book' ? t('Перевірте заявку', 'Review your request') : t('Перевірте запропонований час', 'Review the proposed time')}</h2>
        <dl className="booking-details">
          {props.previousTime && <><dt>{t('Поточний запис', 'Current booking')}</dt><dd>{props.previousTime}</dd></>}
          <dt>{t('Дата', 'Date')}</dt><dd>{fullDate(date)}</dd>
          <dt>{t('Час', 'Time')}</dt><dd className="booking-detail-emphasis">{range(time(selectedTime), complete(selectedTime))}, {t('Київ', 'Kyiv')}</dd>
          <dt>{t('Вартість', 'Price')}</dt><dd className="booking-detail-emphasis">{props.price}</dd>
        </dl>
        <p className="booking-review-note">{mode === 'book'
          ? t('Час буде зарезервовано до рішення юриста.', 'The time is held while the lawyer reviews your request.')
          : mode === 'reschedule'
            ? t('Поточний запис діє, доки інший учасник не погодить новий час.', 'The current booking stays in place until the other participant accepts the new time.')
            : t('Запропонований час буде зарезервовано до рішення іншого учасника.', 'The proposed time is held until the other participant decides.')}</p>
        {props.overlapWarning && <p id="booking-overlap-warning" className="booking-review-note booking-overlap-warning" role="alert">{t(
          'Цей час перетинається з іншою вашою консультацією або заявкою. Усе одно записатися?',
          'This time overlaps another consultation or booking request of yours. Book anyway?',
        )}</p>}
        <div className="actions booking-actions">
          <button type="button" className="primary" disabled={pending} onClick={() => props.submit(props.overlapWarning)}
            aria-describedby={props.overlapWarning ? 'booking-overlap-warning' : undefined}>{pending
            ? t('Надсилаємо…', 'Sending…')
            : props.overlapWarning ? t('Все одно записатися', 'Book anyway')
              : mode === 'book' ? t('Подати заявку', 'Submit request') : t('Запропонувати час', 'Propose the time')}</button>
          <button type="button" className="quiet" disabled={pending} onClick={() => setReviewing(false)}>{t('Змінити дату або час', 'Change date or time')}</button>
        </div>
      </section> : <section className="booking-content">
        <h2 ref={currentHeading} tabIndex={-1}>{t('Оберіть дату й час', 'Choose a date and time')}</h2>
        <div className="booking-calendar">
          <div className="booking-week-head">
            <p aria-live="polite">{dateRange(days[0], days[days.length - 1], locale)}</p>
            <div className="actions">
              <button type="button" className="outline booking-week-arrow previous" disabled={week === 0} aria-label={t('Попередній тиждень', 'Previous week')} onClick={() => setWeek(value => value - 7)} />
              <button type="button" className="outline booking-week-arrow" disabled={week + 7 > 30} aria-label={t('Наступний тиждень', 'Next week')} onClick={() => setWeek(value => value + 7)} />
            </div>
          </div>
          <div className="booking-dates" role="group" aria-label={t('Дні для запису', 'Booking dates')}>
            {days.map(value => <button type="button" className="outline" key={value} aria-pressed={value === date}
              aria-label={dateLabel(value, locale, { weekday: 'long', day: 'numeric', month: 'long' })}
              onClick={() => { if (value !== date) chooseDate(value); }}>
              <span className="booking-day-name">{weekday(value)}</span>
              <span className="booking-day-number">{dayNumber(value)}</span>
            </button>)}
          </div>
          <details className="booking-other-date">
            <summary>{t('Обрати іншу дату', 'Choose another date')}</summary>
            <label>{t('Дата консультації', 'Consultation date')}<input type="date" value={date} min={calendarDate(0)} max={calendarDate(30)} onChange={event => chooseDate(event.target.value)} /></label>
          </details>
        </div>
        <div className="booking-availability">
          <div className="booking-availability-head"><h3>{t('Доступний час', 'Available times')}</h3><p>{t('Київський час', 'Kyiv time')}</p></div>
          <div aria-busy={!!date && times === null && !props.error}>
            {!date ? <p className="booking-time-message">{t('Спочатку оберіть дату.', 'Choose a date first.')}</p> : times === null ? props.error
              ? <button type="button" className="outline" onClick={props.retry}>{t('Повторити', 'Retry')}</button>
              : <p className="booking-time-message" role="status">{t('Завантажуємо час…', 'Loading times…')}</p>
              : times.length ? <div className="booking-times" role="group" aria-label={t('Вільні інтервали', 'Available intervals')}>
                {times.map(value => {
                  const start = time(value);
                  const end = complete(value);
                  return <button type="button" className="outline" key={value} aria-pressed={value === selectedTime}
                    aria-label={range(start, end)} onClick={() => props.pickTime(value)}>
                    {start}–{end}
                  </button>;
                })}
              </div> : <div className="booking-time-message stack" role="status">
                <p>{search === 'empty' ? t('Вільного часу немає до ', 'No availability through ') + fullDate(calendarDate(30))
                  : search === 'error' ? t('Не вдалося перевірити час. Спробуйте ще раз.', 'Unable to check availability. Please retry.')
                  : t('На цю дату вільних годин немає.', 'No times available on this day.')}</p>
                {search !== 'empty' && date < calendarDate(30) && <button className="outline" type="button" disabled={search === 'busy'} onClick={findDay}>
                  {search === 'busy' ? t('Шукаємо…', 'Searching…') : t('Найближчий вільний день', 'Next available day')}
                </button>}
              </div>}
          </div>
        </div>
        <div className="actions booking-actions"><button type="button" className="primary" disabled={!selectedTime || times === null} onClick={() => setReviewing(true)}>{t('До перевірки заявки', 'Review request')}</button></div>
      </section>}
      <aside className="booking-context" aria-labelledby="booking-context-title">
        <header className="booking-context-header">
          <h2 id="booking-context-title">{t('Консультація', 'Consultation')}</h2>
          <p className="booking-context-name">{props.lawyer}</p>
          <p className="booking-context-service">{props.service}</p>
        </header>
        <dl className="booking-details">
          <dt>{t('Формат', 'Format')}</dt><dd>{props.format}</dd>
          <dt>{t('Тривалість', 'Duration')}</dt><dd>{duration}</dd>
          {!reviewing && <><dt>{t('Вартість', 'Price')}</dt><dd className="booking-detail-emphasis">{props.price}</dd></>}
          {!reviewing && selectedTime && <><dt>{t('Обраний час', 'Selected time')}</dt><dd>{time(selectedTime, true)}</dd></>}
          {!reviewing && props.previousTime && <><dt>{t('Поточний запис', 'Current booking')}</dt><dd>{props.previousTime}</dd></>}
        </dl>
      </aside>
    </div>
  </section>;
}
