import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

type Range = { startMinute: number; endMinute: number };
type Hours = Range & { id: number; weekday: number; step: number; breaks: Range[] };
type Kind = 'DAY_OFF' | 'UNAVAILABLE' | 'EXTRA_HOURS';
type Exception = { id: number; date: string; kind: Kind; description?: string; startMinute?: number; endMinute?: number; step?: number };
type Settings = { hours: Hours[]; exceptions: Exception[] };
type Props = {
  api: <T>(path: string, data?: object) => Promise<T>;
  t: (uk: string, en: string) => string;
  errorText: (code: string) => string;
};
const clock = (minute: number) => [Math.floor(minute / 60), minute % 60].map(value => String(value).padStart(2, '0')).join(':');
const parse = (value: FormDataEntryValue | null) => {
  const [hour, minute] = String(value).split(':').map(Number);
  return hour * 60 + minute;
};
const timePattern = '(?:[01][0-9]|2[0-3]):[0-5][0-9]';

export function Schedule({ api, t, errorText }: Props) {
  const [data, setData] = useState<Settings | null>(null);
  const [tab, setTab] = useState<'hours' | 'exceptions'>('hours');
  const [editing, setEditing] = useState<Hours | 'new' | null>(null);
  const [creatingException, setCreatingException] = useState(false);
  const [kind, setKind] = useState<Kind>('DAY_OFF');
  const [breaks, setBreaks] = useState<Range[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(false);
  const [confirm, setConfirm] = useState<number | null>(null);
  const days = t('Понеділок,Вівторок,Середа,Четвер,П’ятниця,Субота,Неділя', 'Monday,Tuesday,Wednesday,Thursday,Friday,Saturday,Sunday').split(',');
  const types = {
    DAY_OFF: t('Вихідний', 'Day off'),
    UNAVAILABLE: t('Недоступний час', 'Unavailable interval'),
    EXTRA_HOURS: t('Додаткові години', 'Additional hours'),
  };
  const timeRange = (start: number, end: number) => t(
    `з ${clock(start)} до ${clock(end)}`, `${clock(start)} to ${clock(end)}`,
  );
  const refresh = async () => {
    try { setData(await api<Settings>('/schedule')); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'NETWORK'); }
  };
  useEffect(() => { void refresh(); }, []);

  async function change(path: string, value: object) {
    setError(''); setMessage(false); setPending(true);
    try {
      await api(path, value);
      setEditing(null); setCreatingException(false); setConfirm(null);
      await refresh();
      setMessage(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'NETWORK'); }
    finally { setPending(false); }
  }

  function edit(value: Hours | 'new') {
    setEditing(value); setConfirm(null); setError(''); setMessage(false);
    setBreaks(value === 'new' ? [] : value.breaks);
  }

  function submitHours(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void change('/schedule/hours', {
      ...(editing && editing !== 'new' ? { id: editing.id } : {}),
      weekday: Number(form.get('weekday')), startMinute: parse(form.get('start')), endMinute: parse(form.get('end')),
      step: Number(form.get('step')),
      breaks: breaks.map((_, i) => ({ startMinute: parse(form.get('breakStart' + i)), endMinute: parse(form.get('breakEnd' + i)) })),
    });
  }

  function submitException(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void change('/schedule/exceptions', {
      kind, date: form.get('date'), description: form.get('description'),
      ...(kind !== 'DAY_OFF' ? { startMinute: parse(form.get('start')), endMinute: parse(form.get('end')) } : {}),
      ...(kind === 'EXTRA_HOURS' ? { step: Number(form.get('step')) } : {}),
    });
  }

  function remove(id: number) {
    return confirm === id ?
      <div className="actions">
        <button className="danger" disabled={pending} onClick={() => change(`/schedule/${tab}/${id}/remove`, {})}>{t('Так, видалити', 'Yes, remove')}</button>
        <button className="quiet" onClick={() => setConfirm(null)}>{t('Залишити', 'Keep')}</button>
      </div> :
      <button className="quiet" disabled={pending} onClick={() => setConfirm(id)}>{t('Видалити', 'Remove')}</button>;
  }

  const fields = (start: number, end: number) => <>
    <label>{t('Початок', 'Start')}<input name="start" inputMode="numeric" pattern={timePattern} placeholder="09:00" defaultValue={clock(start)} required /></label>
    <label>{t('Закінчення', 'End')}<input name="end" inputMode="numeric" pattern={`(?:${timePattern}|24:00)`} placeholder="17:00" defaultValue={clock(end)} required /></label>
  </>;
  const stepField = (step: number) =>
    <label>{t('Крок запису, хв', 'Booking step, min')}<input type="number" name="step" min={1} max={1440} defaultValue={step} required /></label>;

  return <section className="stack workspace-page schedule-page">
    <div className="page-head"><h1>{t('Робочий графік', 'Working hours')}</h1>
      <p>{t('Налаштуйте години прийому за київським часом. Підтверджені консультації зберігають свій час.', 'Set working hours in Kyiv time. Confirmed consultations keep their booked time.')}</p>
    </div>
    <div className="workspace-tabs" role="group" aria-label={t('Робочий графік', 'Working hours')}>
      <button className="outline" aria-pressed={tab === 'hours'} onClick={() => { setTab('hours'); setConfirm(null); setError(''); setMessage(false); }}>{t('Щотижневі години', 'Weekly hours')}</button>
      <button className="outline" aria-pressed={tab === 'exceptions'} onClick={() => { setTab('exceptions'); setConfirm(null); setError(''); setMessage(false); }}>{t('Винятки за датою', 'Date exceptions')}</button>
    </div>
    <div className="stack schedule-viewport" role="region" aria-label={t('Налаштування робочого графіка', 'Working hours settings')} tabIndex={0}>
    {error && <p className="error" role="alert">{errorText(error)}</p>}
    {message && <p className="feedback" role="status">{t('Графік оновлено.', 'Schedule updated.')}</p>}
    {!data ? error ? <button className="outline back" onClick={() => { setError(''); void refresh(); }}>{t('Повторити', 'Retry')}</button> : <p role="status">{t('Завантажуємо графік…', 'Loading the schedule…')}</p> : tab === 'hours' ? <>
      <div className="section-head"><h2>{t('Години прийому', 'Working hours')}</h2><button className={editing ? 'outline' : 'primary'} aria-expanded={!!editing} onClick={() => edit('new')}>{t('Додати інтервал', 'Add working interval')}</button></div>
      {editing && <form key={editing === 'new' ? 'new' : editing.id} className="panel stack workspace-form" onSubmit={submitHours}>
        <h2>{editing === 'new' ? t('Новий інтервал', 'New working interval') : t('Редагувати інтервал', 'Edit working interval')}</h2>
        <div className="workspace-fields">
          <label>{t('День тижня', 'Weekday')}<select name="weekday" defaultValue={editing === 'new' ? 1 : editing.weekday}>{days.map((day, i) => <option key={day} value={i + 1}>{day}</option>)}</select></label>
          {stepField(editing === 'new' ? 30 : editing.step)}
        </div>
        <div className="workspace-fields workspace-time-fields">
          {fields(editing === 'new' ? 540 : editing.startMinute, editing === 'new' ? 1020 : editing.endMinute)}
        </div>
        <fieldset className="workspace-breaks">
          <legend>{t('Перерви', 'Breaks')}</legend>
          {breaks.map((pause, i) => <div className="workspace-fields workspace-time-fields" key={i}>
            <label>{t('Початок перерви', 'Break start')}<input name={'breakStart' + i} inputMode="numeric" pattern={timePattern} value={clock(pause.startMinute)} required readOnly /></label>
            <label>{t('Закінчення перерви', 'Break end')}<input name={'breakEnd' + i} inputMode="numeric" pattern={`(?:${timePattern}|24:00)`} value={clock(pause.endMinute)} required readOnly /></label>
            <button type="button" className="quiet workspace-field-action" onClick={() => setBreaks(list => list.filter((_, index) => index !== i))}>{t('Прибрати перерву', 'Remove break')}</button>
          </div>)}
          <BreakEditor t={t} onAdd={pause => setBreaks(list => [...list, pause])} />
        </fieldset>
        <div className="actions"><button className="primary" disabled={pending}>{t('Зберегти години', 'Save hours')}</button><button type="button" className="quiet" onClick={() => setEditing(null)}>{t('Закрити', 'Close')}</button></div>
      </form>}
      {data.hours.length ? data.hours.map(item => <article className="panel workspace-row" key={item.id}>
        <div className="workspace-row-title">
          <h3>{days[item.weekday - 1]}</h3>
          <div className="workspace-meta">
            <span className="workspace-clock">{timeRange(item.startMinute, item.endMinute)}</span>
            <span>{t('Крок', 'Step')} {item.step} {t('хв', 'min')}</span>
          </div>
          {item.breaks.length > 0 && <p>{t('Перерви', 'Breaks')} {item.breaks.map(pause => timeRange(pause.startMinute, pause.endMinute)).join(', ')}</p>}
        </div>
        <div className="actions"><button className="outline" onClick={() => edit(item)}>{t('Редагувати', 'Edit')}</button>{remove(item.id)}</div>
      </article>) : <p className="panel">{t('Додайте робочий інтервал, щоб відкрити запис.', 'Add a working interval to accept bookings.')}</p>}
    </> : <>
      <div className="section-head"><h2>{t('Зміни на окремі дати', 'Changes for specific dates')}</h2><button className={creatingException ? 'outline' : 'primary'} aria-expanded={creatingException} onClick={() => { setKind('DAY_OFF'); setCreatingException(true); }}>{t('Додати виняток', 'Add exception')}</button></div>
      {creatingException && <form className="panel stack workspace-form" onSubmit={submitException}>
        <div className="workspace-fields">
          <label>{t('Дата', 'Date')}<input type="date" name="date" required /></label>
          <label>{t('Тип винятку', 'Exception type')}<select value={kind} onChange={event => setKind(event.target.value as Kind)}>{Object.entries(types).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>
        </div>
        {kind !== 'DAY_OFF' && <div className="workspace-fields workspace-time-fields">{fields(540, 1020)}</div>}
        {kind === 'EXTRA_HOURS' && <div className="workspace-fields">{stepField(30)}</div>}
        <label>{t('Примітка для себе', 'Private note')}<input name="description" maxLength={250} /></label>
        <div className="actions"><button className="primary" disabled={pending}>{t('Зберегти виняток', 'Save exception')}</button><button type="button" className="quiet" onClick={() => setCreatingException(false)}>{t('Закрити', 'Close')}</button></div>
      </form>}
      {data.exceptions.length ? data.exceptions.map(item => <article className="panel workspace-row" key={item.id}>
        <div className="workspace-row-title">
          <h3>{types[item.kind]}</h3>
          <p><time dateTime={item.date}>{new Intl.DateTimeFormat(t('uk-UA', 'en-GB'), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(item.date))}</time></p>
          {item.startMinute != null && item.endMinute != null && <p>{timeRange(item.startMinute, item.endMinute)}{item.step ? ` / ${t('Крок', 'Step')} ${item.step} ${t('хв', 'min')}` : ''}</p>}
          {item.description && <p>{item.description}</p>}</div>{remove(item.id)}
      </article>) : <p className="panel">{t('Запланованих винятків немає.', 'There are no scheduled exceptions.')}</p>}
    </>}
    </div>
  </section>;
}

function BreakEditor({ t, onAdd }: { t: Props['t']; onAdd: (range: Range) => void }) {
  const [start, setStart] = useState('12:00');
  const [end, setEnd] = useState('13:00');
  const valid = new RegExp('^' + timePattern + '$').test(start) && new RegExp('^(?:' + timePattern + '|24:00)$').test(end) && parse(start) < parse(end);
  return <div className="workspace-fields workspace-time-fields">
    <label>{t('Початок нової перерви', 'New break start')}<input inputMode="numeric" value={start} onChange={event => setStart(event.target.value)} /></label>
    <label>{t('Кінець нової перерви', 'New break end')}<input inputMode="numeric" value={end} onChange={event => setEnd(event.target.value)} /></label>
    <button type="button" className="outline workspace-field-action" disabled={!valid} onClick={() => onAdd({ startMinute: parse(start), endMinute: parse(end) })}>{t('Додати перерву', 'Add break')}</button>
  </div>;
}
