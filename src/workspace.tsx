import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Avatar } from './avatar';
import { consultationLanguageLabels, localized } from './directory-labels';
import { consultationLanguages } from '../consultation-languages';

export type Translate = (uk: string, en: string) => string;
export type Api = <T>(path: string, data?: object) => Promise<T>;
export type WorkspaceProps = { api: Api; t: Translate; errorText: (code: string) => string };
export type Category = { id: number; name: string; nameEn: string; description: string; active: boolean };
type Person = { id: number; name: string; email: string; role: string; blocked: boolean };
type Service = { id: number; name: string; nameEn: string; description: string; descriptionEn: string; category: Category };
type Review = {
  id: number; status: string; category: Category; user?: Person; lawyer?: { user: Person };
  name?: string; specialization?: string; qualification?: string; years?: number; description: string;
  duration?: number; price?: string; formats?: string[]; officeAddress?: string | null; reviewNote?: string; reviewerId?: number;
  consultationLanguages?: string[]; qualificationLinks?: string[];
};
type Profile = {
  id: number; userId: number; categoryId?: number; specialization: string; specializationEn: string;
  qualification: string; qualificationEn: string; description: string; descriptionEn: string; years: number;
  formats: string[]; officeAddress: string | null; consultationLanguages?: string[];
  offers: { id: number; name: string; nameEn: string; format: string; duration: number; price: string; active: boolean; updatedAt: string }[];
  serviceApplications: Review[];
};

const formatLabel = (t: Translate, format: string) => format === 'online' ? t('Онлайн', 'Online') : t('Офлайн', 'In person');
const reviewLabel = (t: Translate, status: string) => ({
  PENDING: t('На розгляді', 'Awaiting review'), APPROVED: t('Схвалено', 'Approved'), REJECTED: t('Відхилено', 'Rejected'),
  CONFIRMED: t('Підтверджено', 'Confirmed'), CANCELLED: t('Скасовано', 'Cancelled'),
  COMPLETED: t('Завершено', 'Completed'), EXPIRED: t('Строк минув', 'Expired'), ACCEPTED: t('Погоджено', 'Accepted'),
  NEEDS_DURATION: t('Очікує тривалості', 'Awaiting duration'), NEEDS_SLOT: t('Очікує часу', 'Awaiting time'),
}[status] || status);
const roleLabel = (t: Translate, role: string) => ({
  CLIENT: t('Клієнт', 'Client'), LAWYER: t('Юрист', 'Lawyer'), ADMIN: t('Адміністратор', 'Administrator'),
}[role] || role);

function dateTime(t: Translate, value: string) {
  return new Intl.DateTimeFormat(t('uk-UA', 'en-GB'), {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Kyiv',
  }).format(new Date(value));
}

function useTab<T extends string>(key: string, options: readonly T[]) {
  const read = () => options.find(item => new URLSearchParams(location.search).get(key) === item) ?? options[0];
  const [tab, select] = useState<T>(read);
  useEffect(() => {
    const restore = () => select(read());
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [key]);
  function change(value: T) {
    if (tab === value) return;
    const url = new URL(location.href);
    url.searchParams.set(key, value);
    if (key === 'tab') url.searchParams.delete('view');
    history.pushState(null, '', url);
    select(value);
  }
  return [tab, change] as const;
}

function usePage<T>(api: Api, path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => { setData(null); setError(''); setSaved(false); }, [path]);
  useEffect(() => {
    let active = true;
    api<T>(path).then(value => { if (active) setData(value); }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : 'NETWORK');
    });
    return () => { active = false; };
  }, [api, path, version]);
  async function change(url: string, body: object) {
    setBusy(true); setSaved(false); setError('');
    try { await api(url, body); setVersion(count => count + 1); setSaved(true); return true; }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'NETWORK'); return false; }
    finally { setBusy(false); }
  }
  return { data, error, saved, busy, change, reload: () => { setError(''); setVersion(value => value + 1); } };
}

function Feedback({ state, t, errorText }: { state: { data: unknown; error: string; saved: boolean; reload: () => void }; t: Translate; errorText: WorkspaceProps['errorText'] }) {
  return <>
    {state.error && <p className="error" role="alert">{errorText(state.error)}</p>}
    {!state.data && (state.error
      ? <button className="outline back" onClick={state.reload}>{t('Повторити', 'Retry')}</button>
      : <p role="status">{t('Завантажуємо дані…', 'Loading…')}</p>)}
    {state.saved && <p className="feedback" role="status">{t('Зміни збережено.', 'Changes saved.')}</p>}
  </>;
}

function CategoryField({ items, value, t }: { items: Category[]; value?: number; t: Translate }) {
  return <label>{t('Юридичний напрям', 'Practice area')}<select name="categoryId" defaultValue={value ?? ''} required>
    <option value="">{t('Оберіть напрям', 'Select a practice area')}</option>
    {items.map(item => <option key={item.id} value={item.id}>{localized(t, item)}</option>)}
  </select></label>;
}

function ApplicationLanguages({ t, selected, onChange }: {
  t: Translate; selected: string[]; onChange: (languages: string[]) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const picker = useRef<HTMLFieldSetElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: Event) {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [open]);

  return <fieldset ref={picker} className="application-languages"
    onKeyDown={event => {
      if (event.key !== 'Escape' || !open) return;
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }}>
    <legend id={id + '-label'}>{t('Мова проведення', 'Consultation language')}</legend>
    <button ref={trigger} type="button" className="application-language-trigger"
      aria-labelledby={id + '-label ' + id + '-value'} aria-expanded={open} aria-controls={id + '-options'}
      onClick={() => setOpen(value => !value)}>
      <span id={id + '-value'}>{consultationLanguageLabels(t, selected).join(', ') || t('Оберіть мову', 'Select a language')}</span>
    </button>
    <div className="application-language-options" id={id + '-options'} hidden={!open}>
      {consultationLanguages.map(([code, uk, en]) => <label className="check" key={code} htmlFor={id + '-' + code}
        onMouseDown={event => { if (event.target === event.currentTarget) event.preventDefault(); }}>
        <input id={id + '-' + code} type="checkbox" name="consultationLanguages" value={code} checked={selected.includes(code)}
          onChange={event => onChange(event.currentTarget.checked ? [...selected, code] : selected.filter(value => value !== code))} />
        {t(uk, en)}
      </label>)}
    </div>
  </fieldset>;
}

function ProfessionalFields({ items, profile, t, application = false, children }: {
  items: Category[]; profile?: Profile; t: Translate; application?: boolean; children?: ReactNode;
}) {
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>([]);
  const englishSelected = selectedLanguages.includes('en');
  const englishFields = <>
    <label>{t('Спеціалізація англійською', 'Specialization in English')}<input name="specializationEn" defaultValue={profile?.specializationEn} maxLength={160} /></label>
    <label>{t('Кваліфікація англійською', 'Qualification in English')}<input name="qualificationEn" defaultValue={profile?.qualificationEn} maxLength={220} /></label>
    <label>{t('Опис англійською', 'Biography in English')}<textarea name="descriptionEn" defaultValue={profile?.descriptionEn} maxLength={2000} rows={3} /></label>
  </>;
  return <>
    {application && <h2>{t('Професійні відомості', 'Professional background')}</h2>}
    <div className="workspace-fields">
      <CategoryField items={items} value={profile?.categoryId} t={t} />
      <label>{t('Спеціалізація', 'Specialization')}<input name="specialization" defaultValue={profile?.specialization} required maxLength={160} /></label>
      <label>{t('Кваліфікація', 'Qualification')}<input name="qualification" defaultValue={profile?.qualification} required maxLength={220} /></label>
      {application ? <div className="application-experience">
        <ExperienceField t={t} years={profile?.years} />
        <ApplicationLanguages t={t} selected={selectedLanguages} onChange={setSelectedLanguages} />
      </div> : <ExperienceField t={t} years={profile?.years} />}
    </div>
    {application && <h2>{t('Про вашу практику', 'About your practice')}</h2>}
    <label>{t('Опис професійної діяльності', 'Professional biography')}
      <textarea name="description" defaultValue={profile?.description} required maxLength={2000} rows={3}
        aria-describedby={application ? 'lawyer-bio-hint' : undefined} />
      {application && <span className="lawyer-application-hint" id="lawyer-bio-hint">{t(
        'Коротко опишіть, з якими питаннями ви працюєте та чим допомагаєте клієнтам.',
        'Briefly describe the matters you handle and how you help clients.'
      )}</span>}
    </label>
    <ConsultationPreferences t={t} profile={profile} required={application} />
    {application ? <>
      {children}
      <details className="application-english" hidden={!englishSelected}>
        <summary>{t('Англійська версія', 'English version')} <span className="lawyer-application-hint">({t('необов’язково', 'optional')})</span></summary>
        <fieldset className="stack details-body" disabled={!englishSelected}>{englishFields}</fieldset>
      </details>
    </> : <>
      <fieldset className="stack consultation-preferences">
        <legend>{t('Мова проведення', 'Consultation language')}</legend>
        <div className="actions">
          {consultationLanguages.map(([code, uk, en]) => <label className="check" key={code}>
            <input type="checkbox" name="consultationLanguages" value={code} defaultChecked={profile?.consultationLanguages?.includes(code)} />{t(uk, en)}
          </label>)}
        </div>
      </fieldset>
      <details>
        <summary>{t('Переклад англійською', 'English translation')}</summary>
        <div className="stack details-body">{englishFields}</div>
      </details>
    </>}
  </>;
}

function ExperienceField({ t, years = 0 }: { t: Translate; years?: number }) {
  return <label className="workspace-years">{t('Років досвіду', 'Years of experience')}
    <input name="years" type="number" min={0} max={80} defaultValue={years} required />
  </label>;
}

function ConsultationPreferences({ t, profile, required }: { t: Translate; profile?: Profile; required: boolean }) {
  const [mode, setMode] = useState(profile?.formats?.length === 2 ? 'both' : profile?.formats?.[0] ?? '');
  const [address, setAddress] = useState(profile?.officeAddress ?? '');
  const options = [
    ['online', t('Лише онлайн', 'Online only')],
    ['offline', t('Лише очно', 'In person only')],
    ['both', t('Онлайн і очно', 'Online and in person')],
  ];
  return <fieldset className="stack consultation-preferences">
    <legend>{t('Формати консультацій', 'Consultation formats')}</legend>
    <div className="actions">
      {options.map(([value, label]) => <label className="check" key={value}>
        <input name="consultationMode" type="radio" value={value} checked={mode === value}
          required={required} onChange={() => setMode(value)} />{label}
      </label>)}
    </div>
    {mode && mode !== 'online' && <label>{t('Адреса очного прийому', 'In-person consultation address')}
      <input name="officeAddress" required maxLength={500} value={address} onChange={event => setAddress(event.currentTarget.value)} />
      <span className="lawyer-application-hint">{t('Клієнт отримає адресу після підтвердження запису.', 'The client will receive this address after you confirm their booking.')}</span>
    </label>}
    {(mode === 'online' || mode === 'both') && <p className="lawyer-application-hint">{t(
      'Посилання ви додаватимете окремо для кожної онлайн-консультації.',
      'You will add a separate link for each online consultation.'
    )}</p>}
  </fieldset>;
}

function form(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}

function professionalBody(data: FormData) {
  const { consultationMode, officeAddress, ...fields } = Object.fromEntries(data);
  delete fields.consultationLanguages;
  delete fields.qualificationLinks;
  const preferences = consultationMode ? {
    formats: consultationMode === 'both' ? ['online', 'offline'] : [consultationMode],
    officeAddress,
  } : {};
  return {
    ...fields, ...preferences, categoryId: Number(data.get('categoryId')), years: Number(data.get('years')),
    consultationLanguages: data.getAll('consultationLanguages'),
  };
}

function QualificationSummary({ item, t }: { item: Review; t: Translate }) {
  const languages = consultationLanguageLabels(t, item.consultationLanguages ?? []);
  return <>
    {!!languages.length && <p>{t('Мови консультацій', 'Consultation languages')}{' · '}{languages.join(', ')}</p>}
    {!!item.qualificationLinks?.length && <div className="stack qualification-documents">
      <h3>{t('Посилання на документи', 'Document links')}</h3>
      <ul>{item.qualificationLinks.map(link => <li key={link}>
        <a href={link} target="_blank" rel="noreferrer noopener" className="workspace-action-link">{link}</a>
      </li>)}</ul>
    </div>}
  </>;
}

export function LawyerApplication(props: WorkspaceProps & { applicantName: string; avatarUrl?: string | null }) {
  const { api, t, applicantName, avatarUrl } = props;
  const state = usePage<Review[]>(api, '/lawyer-applications');
  const categories = usePage<Category[]>(api, '/categories');
  const pending = state.data?.find(item => item.status === 'PENDING');
  const application = pending ?? state.data?.[0];
  const canApply = !!state.data && !pending;
  const practiceAreas = categories.data;
  function submitApplication(event: FormEvent<HTMLFormElement>) {
    const fields = form(event);
    const qualificationLinks = String(fields.get('qualificationLinks') ?? '').split(/\r?\n/).map(link => link.trim()).filter(Boolean);
    void state.change('/lawyer-applications', { ...professionalBody(fields), qualificationLinks });
  }
  return <section className="stack workspace-page lawyer-application">
    <header className="page-head">
      <h1>{t('Заявка на статус юриста', 'Lawyer application')}</h1>
      <p>{t('Розкажіть про свою практику, щоб долучитися до ConsultSlot і приймати заявки на консультації.',
        'Tell us about your practice to join ConsultSlot and receive consultation requests.')}</p>
    </header>
    <div className="lawyer-application-layout">
      <div className="stack">
        <div className="panel lawyer-application-person">
          <Avatar url={avatarUrl} />
          <div>
            <h2>{applicantName}</h2>
            <p>{t('Заявник', 'Applicant')}</p>
          </div>
          {state.data && <span className={'status ' + (application?.status.toLowerCase() ?? 'draft')}>
            {application ? reviewLabel(t, application.status) : t('Ще не подано', 'Not submitted')}
          </span>}
        </div>
        <Feedback state={state} {...props} />
        {categories.error && <Feedback state={categories} {...props} />}
        {canApply && practiceAreas &&
          (practiceAreas.length ? <form className="panel stack workspace-form" onSubmit={submitApplication}>
            <ProfessionalFields items={practiceAreas} t={t} application>
              <label>{t('Посилання на документи про кваліфікацію', 'Links to qualification documents')}
                <textarea name="qualificationLinks" rows={3} spellCheck={false} autoCapitalize="none" inputMode="url"
                  aria-describedby="qualification-document-hint" />
                <span id="qualification-document-hint" className="lawyer-application-hint">{t(
                  'Необов’язково. Завантажте документи на фотохостинг або в хмарне сховище й надайте доступ для перегляду за посиланням. Вставте по одному HTTPS-посиланню в кожному рядку.',
                  'Optional. Upload your documents to an image hosting service or cloud storage and enable viewing via a link. Enter one HTTPS link per line.'
                )}</span>
              </label>
            </ProfessionalFields>
            <div className="lawyer-application-actions"><button className="primary" disabled={state.busy}>{t('Подати на розгляд', 'Submit for review')}</button></div>
          </form> : <p className="panel">{t('Доступні напрями поки не додано.', 'No practice areas are available yet.')}</p>)}
        {!!state.data?.length && <section className="stack" aria-labelledby="lawyer-application-history">
          <h2 id="lawyer-application-history">{t('Подані заявки', 'Submitted applications')}</h2>
          {state.data.map(item => <article className="panel stack workspace-card" key={item.id}>
            <header className="workspace-card-heading"><h3>{item.specialization}</h3><span className={'status ' + item.status.toLowerCase()}>{reviewLabel(t, item.status)}</span></header>
            <p>{localized(t, item.category)}</p>
            <QualificationSummary item={item} t={t} />
            {item.reviewNote && <p>{item.reviewNote}</p>}
          </article>)}
        </section>}
      </div>
      <aside className="lawyer-application-guide" aria-labelledby="lawyer-application-guide-title">
        <h2 id="lawyer-application-guide-title">{t('Що буде після подання?', 'What happens after you apply?')}</h2>
        <ol>
          <li><h3>{t('Розгляд заявки', 'Application review')}</h3><p>{t('Адміністратор розгляне відомості про вашу практику.', 'An administrator will review your professional details.')}</p></li>
          <li><h3>{t('Рішення в кабінеті', 'Decision in your account')}</h3><p>{t('Статус заявки та коментар до рішення з’являться на цій сторінці.', 'Find the application status and any review note on this page.')}</p></li>
          <li><h3>{t('Профіль і прийом клієнтів', 'Profile and consultations')}</h3><p>{t('Після схвалення додайте послуги й години прийому, щоб клієнти могли записатися.', 'Once approved, add services and working hours so clients can book a consultation.')}</p></li>
        </ol>
      </aside>
    </div>
  </section>;
}

function Terms({ t, duration = 45, price = '900.00', withFormats = false, initialFormats = ['online'] }: {
  t: Translate; duration?: number; price?: string; withFormats?: boolean; initialFormats?: string[];
}) {
  return <>
    <div className="workspace-fields">
      <label>{t('Тривалість, хв', 'Duration, min')}<input type="number" name="duration" min={1} max={1440} defaultValue={duration} required /></label>
      <label>{t('Вартість, грн', 'Price, UAH')}<input type="number" name="price" min={0} max={99999999.99} step="0.01" defaultValue={price} required /></label>
    </div>
    {withFormats && <fieldset><legend>{t('Формати консультації', 'Consultation formats')}</legend>
      <div className="actions">{['online', 'offline'].map(format => <label className="check" key={format}><input name="formats" type="checkbox" value={format} defaultChecked={initialFormats.includes(format)} />{formatLabel(t, format)}</label>)}</div>
    </fieldset>}
  </>;
}
function getTerms(data: FormData) {
  return { duration: Number(data.get('duration')), price: Number(data.get('price')) };
}

export function Professional(props: WorkspaceProps & {
  accountName: string;
  avatarUrl?: string | null;
  openAvatarSettings: () => void;
}) {
  const { api, t } = props;
  const state = usePage<Profile>(api, '/professional');
  const categories = usePage<Category[]>(api, '/categories');
  const catalog = usePage<Service[]>(api, '/services');
  const [tab, setTab] = useTab('tab', ['profile', 'offers'] as const);
  const [action, setAction] = useState<'catalog' | 'request' | number | null>(null);
  const profile = state.data;
  return <section className="stack workspace-page">
    <div className="page-head"><h1>{t('Профіль і послуги', 'Profile and services')}</h1></div>
    <div className="workspace-tabs" role="group" aria-label={t('Профіль і послуги', 'Profile and services')}>
      <button className="outline" aria-pressed={tab === 'profile'} onClick={() => setTab('profile')}>{t('Профіль', 'Profile')}</button>
      <button className="outline" aria-pressed={tab === 'offers'} onClick={() => setTab('offers')}>{t('Мої послуги', 'My services')}</button>
    </div>
    <Feedback state={state} {...props} />
    {categories.error && <Feedback state={categories} {...props} />}
    {catalog.error && <Feedback state={catalog} {...props} />}
    {tab === 'profile' && profile && categories.data && <form className="panel stack workspace-form" onSubmit={event => void state.change('/professional', professionalBody(form(event)))}>
      <div className="section-head">
        <div className="actions"><Avatar url={props.avatarUrl} /><strong>{props.accountName}</strong></div>
        <button type="button" className="quiet" onClick={props.openAvatarSettings}>{t('Налаштувати аватар', 'Manage profile photo')}</button>
      </div>
      <ProfessionalFields items={categories.data} profile={profile} t={t} />
      <div><button className="primary" disabled={state.busy}>{t('Зберегти профіль', 'Save profile')}</button></div>
    </form>}
    {tab === 'offers' && profile && <>
      <div className="actions">
        <button className={action === null ? 'primary' : 'outline'} aria-expanded={action === 'catalog'} onClick={() => setAction('catalog')}>{t('Додати з каталогу', 'Add from catalog')}</button>
        <button className="outline" aria-expanded={action === 'request'} onClick={() => setAction('request')}>{t('Запропонувати послугу', 'Propose a service')}</button>
      </div>
      {action === 'catalog' && catalog.data && <form className="panel stack workspace-form" onSubmit={async event => {
        const data = form(event);
        if (await state.change('/professional/offers', { serviceId: Number(data.get('serviceId')), ...getTerms(data), formats: data.getAll('formats') })) setAction(null);
      }}>
        <h2>{t('Додати послугу з каталогу', 'Add a catalog service')}</h2>
        <label>{t('Послуга', 'Service')}<select name="serviceId" defaultValue="" required>
          <option value="">{t('Оберіть послугу', 'Select a service')}</option>
          {catalog.data.map(item => <option key={item.id} value={item.id}>{localized(t, item.category)} / {localized(t, item)}</option>)}
        </select></label>
        <Terms t={t} withFormats initialFormats={profile?.formats?.length ? profile.formats : undefined} />
        <div className="actions"><button className="primary" disabled={state.busy}>{t('Додати послугу', 'Add service')}</button><button type="button" className="quiet" onClick={() => setAction(null)}>{t('Закрити', 'Close')}</button></div>
      </form>}
      {action === 'request' && categories.data && <form className="panel stack workspace-form" onSubmit={async event => {
        const data = form(event);
        if (await state.change('/professional/service-applications', { ...Object.fromEntries(data), categoryId: Number(data.get('categoryId')), ...getTerms(data), formats: data.getAll('formats') })) setAction(null);
      }}>
        <h2>{t('Заявка на нову послугу', 'New service application')}</h2>
        <CategoryField items={categories.data} t={t} />
        <label>{t('Назва послуги', 'Service name')}<input name="name" maxLength={160} required /></label>
        <label>{t('Опис', 'Description')}<textarea name="description" maxLength={2000} rows={3} required /></label>
        <details><summary>{t('Переклад англійською', 'English translation')}</summary><div className="stack details-body">
          <label>{t('Англійська назва', 'English name')}<input name="nameEn" maxLength={160} /></label>
          <label>{t('Англійський опис', 'English description')}<textarea name="descriptionEn" maxLength={2000} rows={3} /></label>
        </div></details>
        <Terms t={t} withFormats initialFormats={profile?.formats?.length ? profile.formats : undefined} />
        <div className="actions"><button className="primary" disabled={state.busy}>{t('Подати заявку', 'Submit request')}</button><button type="button" className="quiet" onClick={() => setAction(null)}>{t('Закрити', 'Close')}</button></div>
      </form>}
      {!profile.offers.length && <p className="panel">{t('Додайте послугу, щоб відкрити запис.', 'Add a service to accept bookings.')}</p>}
      {profile.offers.map(offer => <article className="panel stack workspace-card" key={offer.id}>
        <header className="workspace-card-heading">
          <h2>{localized(t, offer)}</h2>
          <span className={'status' + (offer.active ? '' : ' inactive')}>{offer.active ? t('Доступна', 'Available') : t('Прихована', 'Hidden')}</span>
        </header>
        <div className="workspace-meta">
          <span>{formatLabel(t, offer.format)}</span>
          <span>{offer.duration} {t('хв', 'min')}</span>
          <strong className="workspace-clock">{offer.price} {t('грн', 'UAH')}</strong>
        </div>
        <div><button className="outline" aria-expanded={action === offer.id} onClick={() => setAction(action === offer.id ? null : offer.id)}>{t('Налаштувати', 'Edit terms')}</button></div>
        {action === offer.id && <form className="stack workspace-form" onSubmit={async event => {
          const data = form(event);
          if (await state.change(`/professional/offers/${offer.id}`, { ...getTerms(data), active: data.has('active') })) setAction(null);
        }}>
          <Terms t={t} duration={offer.duration} price={offer.price} />
          <label className="check"><input name="active" type="checkbox" defaultChecked={offer.active} />{t('Відкрити для запису', 'Allow bookings')}</label>
          <div><button className="primary" disabled={state.busy}>{t('Зберегти умови', 'Save terms')}</button></div>
        </form>}
      </article>)}
      {profile.serviceApplications.map(item => <article className="panel stack workspace-card" key={item.id}><header className="workspace-card-heading"><h2>{item.name}</h2><span className={'status ' + item.status.toLowerCase()}>{reviewLabel(t, item.status)}</span></header>{item.reviewNote && <p>{item.reviewNote}</p>}</article>)}
    </>}
  </section>;
}

type AdminRecord = {
  id: number; startAt: string; endAt: string; status: string; format: string; price: string; meeting?: string; previousBookingId?: number;
  client: Person; offer: { name: string; nameEn: string; lawyer: { user: Person } };
  reschedules: { id: number; fromStartAt?: string; startAt: string; status: string }[];
  repeatRequests: { id: number; startAt?: string; status: string }[];
  notifications: { id: number; kind: string; createdAt: string }[];
};
type AdminSchedule = {
  id: number; user: Person;
  hours: { id: number; weekday: number; startMinute: number; endMinute: number; step: number; breaks: { id: number; startMinute: number; endMinute: number }[] }[];
  exceptions: { id: number; date: string; kind: string; startMinute?: number; endMinute?: number; step?: number; description?: string }[];
  offers: (Profile['offers'][number] & { service?: Service })[];
};

export function Administration(props: WorkspaceProps) {
  const { t } = props;
  const labels = { reviews: t('Модерація', 'Review queue'), categories: t('Напрями', 'Practice areas'), accounts: t('Акаунти', 'Accounts'), records: t('Записи й розклади', 'Bookings and schedules') };
  const [tab, setTab] = useTab('tab', Object.keys(labels));
  return <section className="stack workspace-page">
    <div className="page-head"><h1>{t('Адміністрування', 'Administration')}</h1></div>
    <div className="workspace-tabs" role="group" aria-label={t('Адміністрування', 'Administration')}>{Object.entries(labels).map(([key, title]) =>
      <button className="outline" key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>{title}</button>)}</div>
    {tab === 'reviews' && <Reviews {...props} />}
    {tab === 'categories' && <Categories {...props} />}
    {tab === 'accounts' && <Accounts {...props} />}
    {tab === 'records' && <Records {...props} />}
  </section>;
}

function Reviews(props: WorkspaceProps) {
  const { api, t } = props;
  const state = usePage<{ lawyers: Review[]; services: Review[] }>(api, '/admin/reviews');
  const [kind, setKind] = useTab('view', ['lawyer', 'service'] as const);
  const records = kind === 'lawyer' ? state.data?.lawyers : state.data?.services;
  async function submit(event: FormEvent<HTMLFormElement>, id: number) {
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const data = form(event);
    if (submitter?.value) await state.change(`/admin/reviews/${kind}/${id}`, { status: submitter.value, note: data.get('note') });
  }
  return <>
    <div className="workspace-secondary-tabs" role="group" aria-label={t('Модерація', 'Review queue')}>
      <button className="outline" aria-pressed={kind === 'lawyer'} onClick={() => setKind('lawyer')}>{t('Заявки на статус юриста', 'Lawyer applications')} ({state.data?.lawyers.filter(item => item.status === 'PENDING').length ?? '…'})</button>
      <button className="outline" aria-pressed={kind === 'service'} onClick={() => setKind('service')}>{t('Заявки на послуги', 'Service applications')} ({state.data?.services.filter(item => item.status === 'PENDING').length ?? '…'})</button>
    </div>
    <Feedback state={state} {...props} />
    {records?.length === 0 && <p className="panel">{t('Заявок поки немає.', 'There are no applications.')}</p>}
    {records?.map(item => <article className="panel stack workspace-card" key={kind + item.id}>
      <header className="workspace-card-heading"><h2>{item.name ?? item.specialization}</h2><span className={'status ' + item.status.toLowerCase()}>{reviewLabel(t, item.status)}</span></header>
      <div className="workspace-meta"><span>{(item.user ?? item.lawyer?.user)?.name}</span><span>{localized(t, item.category)}</span></div>
      <p>{item.description}</p>
      {item.qualification && <div className="workspace-meta"><span>{item.qualification}</span><span>{item.years} {t('років досвіду', 'years of experience')}</span></div>}
      {kind === 'lawyer' && !!item.formats?.length && <div className="workspace-meta">
        <span>{item.formats.map(value => formatLabel(t, value)).join(', ')}</span>
        {item.officeAddress && <span>{item.officeAddress}</span>}
      </div>}
      {kind === 'lawyer' && <QualificationSummary item={item} t={t} />}
      {item.duration && <div className="workspace-meta">
        <span>{item.duration} {t('хв', 'min')}</span><span>{item.price} {t('грн', 'UAH')}</span>
        <span>{item.formats?.map(value => formatLabel(t, value)).join(', ')}</span>
      </div>}
      {item.status === 'PENDING' ? <form className="stack workspace-form" onSubmit={event => submit(event, item.id)}>
        <label>{t('Коментар до рішення', 'Decision note')}<input name="note" maxLength={400} /></label>
        <div className="actions">
          <button className="primary" value="APPROVED" disabled={state.busy}>{t('Схвалити', 'Approve')}</button>
          <button className="outline" value="REJECTED" disabled={state.busy}>{t('Відхилити', 'Reject')}</button>
        </div>
      </form> : item.reviewNote && <p>{item.reviewNote}</p>}
    </article>)}
  </>;
}

function Categories(props: WorkspaceProps) {
  const { api, t } = props;
  const state = usePage<Category[]>(api, '/admin/categories');
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const record = editing && editing !== 'new' ? editing : null;
  async function submit(event: FormEvent<HTMLFormElement>) {
    const data = form(event);
    if (await state.change('/admin/categories', { ...Object.fromEntries(data), id: record?.id, active: data.has('active') })) setEditing(null);
  }
  return <>
    <Feedback state={state} {...props} />
    <div className="section-head"><h2>{t('Юридичні напрями', 'Legal practice areas')}</h2><button className="outline" onClick={() => setEditing('new')}>{t('Новий напрям', 'New practice area')}</button></div>
    {editing && <form className="panel stack workspace-form" key={record?.id ?? 'new'} onSubmit={submit}>
      <div className="workspace-fields">
        <label>{t('Назва', 'Name')}<input name="name" defaultValue={record?.name} maxLength={160} required /></label>
        <label>{t('Англійська назва', 'English name')}<input name="nameEn" defaultValue={record?.nameEn} maxLength={160} /></label>
      </div>
      <label>{t('Опис', 'Description')}<textarea name="description" maxLength={500} defaultValue={record?.description} /></label>
      <label className="check"><input name="active" type="checkbox" defaultChecked={record?.active ?? true} />{t('Напрям доступний для пошуку й нових заявок', 'Available in search and new applications')}</label>
      <div className="actions"><button className="primary" disabled={state.busy}>{t('Зберегти напрям', 'Save practice area')}</button><button type="button" className="quiet" onClick={() => setEditing(null)}>{t('Закрити', 'Close')}</button></div>
    </form>}
    {state.data?.map(item => <article className="panel workspace-row" key={item.id}>
      <div className="workspace-row-title"><h3>{localized(t, item)}</h3>
        <span className={'status workspace-status' + (item.active ? '' : ' inactive')}>{item.active ? t('Активний', 'Active') : t('В архіві', 'Archived')}</span>
      </div>
      <button className="outline" onClick={() => setEditing(item)}>{t('Редагувати', 'Edit')}</button>
    </article>)}
  </>;
}

function Accounts(props: WorkspaceProps) {
  const { api, t } = props;
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<number | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);
  const path = '/admin/accounts?' + new URLSearchParams({ page: String(page), role, status, q: search });
  const state = usePage<{ items: Person[]; pages: number; page: number; total: number }>(api, path);
  const list = state.data?.items;
  const top = useRef<HTMLDivElement>(null);
  function jump(target: number) {
    setConfirm(null);
    setPage(target);
    top.current?.scrollIntoView({ block: 'start' });
  }
  const pager = state.data && state.data.pages > 1 && <div className="ux-pager">
    <button className="outline" disabled={state.busy || state.data.page <= 1} onClick={() => jump(state.data!.page - 1)}>{t('Назад', 'Previous')}</button>
    <span>{state.data.page} / {state.data.pages}</span>
    <button className="outline" disabled={state.busy || state.data.page >= state.data.pages} onClick={() => jump(state.data!.page + 1)}>{t('Далі', 'Next')}</button>
  </div>;
  return <>
    <div className="ux-filters" ref={top}>
      <label>{t('Пошук за ім’ям або поштою', 'Search by name or email')}<input type="search" value={query} onChange={event => { setQuery(event.target.value); setConfirm(null); setPage(1); }} /></label>
      <label>{t('Роль', 'Role')}<select value={role} onChange={e => { setRole(e.target.value); setConfirm(null); setPage(1); }}>
        <option value="">{t('Усі ролі','All roles')}</option>
        {['CLIENT', 'LAWYER', 'ADMIN'].map(r => <option key={r} value={r}>{roleLabel(t, r)}</option>)}
      </select></label>
      <label>{t('Статус','Status')}<select value={status} onChange={e => { setStatus(e.target.value); setConfirm(null); setPage(1); }}>
        <option value="">{t('Усі статуси','All statuses')}</option>
        <option value="active">{t('Активні','Active')}</option>
        <option value="blocked">{t('Заблоковані','Blocked')}</option>
      </select></label>
    </div>
    <Feedback state={state} {...props} />
    {state.data && <p role="status">{t('Знайдено акаунтів','Accounts found')} · {state.data.total}</p>}
    {pager}
    {list?.length === 0 && <p className="panel">{t('Акаунтів не знайдено.', 'No accounts match your search.')}</p>}
    {list?.map(item => <article key={item.id} className="panel workspace-person">
      <div className="workspace-person-name"><h2>{item.name}</h2><p>{item.email}</p></div>
      <p>{roleLabel(t, item.role)}</p>
      <span className={'status workspace-status' + (item.blocked ? ' blocked' : '')}>{item.blocked ? t('Заблоковано', 'Blocked') : t('Активний', 'Active')}</span>
      {item.role !== 'ADMIN' && <div className="workspace-person-action">{confirm === item.id ? <div className="actions">
        <button className="danger" disabled={state.busy} onClick={async () => {
          if (await state.change(`/admin/accounts/${item.id}`, { blocked: !item.blocked })) setConfirm(null);
        }}>{item.blocked ? t('Так, розблокувати', 'Yes, unblock') : t('Так, заблокувати', 'Yes, block')}</button>
        <button className="quiet" onClick={() => setConfirm(null)}>{t('Скасувати дію', 'Cancel action')}</button>
      </div> : <button className="outline" onClick={() => setConfirm(item.id)}>{item.blocked ? t('Розблокувати', 'Unblock') : t('Заблокувати', 'Block')}</button>}</div>}
    </article>)}
    {pager}
  </>;
}

export function eventLabel(t: Translate, kind: string) {
  return ({
    BOOKING_REQUESTED: t('Створено заявку на консультацію', 'Consultation requested'),
    BOOKING_CONFIRMED: t('Консультацію підтверджено', 'Consultation confirmed'),
    BOOKING_REJECTED: t('Заявку відхилено', 'Consultation declined'),
    BOOKING_CANCELLED: t('Консультацію скасовано', 'Consultation cancelled'),
    BOOKING_COMPLETED: t('Запланований час консультації минув', 'Scheduled consultation time ended'),
    BOOKING_EXPIRED: t('Строк підтвердження заявки минув', 'Consultation request expired'),
    MEETING_UPDATED: t('Дані зустрічі оновлено', 'Meeting details updated'),
    RESCHEDULE_REQUESTED: t('Запропоновано перенесення консультації', 'Reschedule proposed'),
    RESCHEDULE_ACCEPTED: t('Перенесення погоджено', 'New time accepted'),
    RESCHEDULE_REJECTED: t('Перенесення відхилено', 'New time declined'),
    RESCHEDULE_EXPIRED: t('Строк пропозиції перенесення минув', 'Reschedule proposal expired'),
    REPEAT_REQUESTED: t('Запитано повторну консультацію', 'Follow-up requested'),
    REPEAT_DURATION: t('Визначено тривалість повторної консультації', 'Follow-up duration set'),
    REPEAT_TIME: t('Запропоновано час повторної консультації', 'Follow-up time proposed'),
    REPEAT_ACCEPTED: t('Повторну консультацію підтверджено', 'Follow-up confirmed'),
    REPEAT_REJECTED: t('Повторну консультацію відхилено', 'Follow-up declined'),
    REPEAT_EXPIRED: t('Строк пропозиції повторної консультації минув', 'Follow-up proposal expired'),
    LAWYER_APPROVED: t('Вам надано статус юриста', 'Your lawyer application was approved'),
    LAWYER_REJECTED: t('Заявку на статус юриста відхилено', 'Your lawyer application was rejected'),
    SERVICE_APPROVED: t('Нову послугу схвалено', 'Your new service was approved'),
    SERVICE_REJECTED: t('Заявку на нову послугу відхилено', 'Your service application was rejected'),
  }[kind] || kind);
}

export function Notifications({ openBooking, ...props }: WorkspaceProps & { openBooking: (id: number) => void }) {
  const { api, t } = props;
  const state = usePage<{ id: number; bookingId: number | null; kind: string; readAt: string | null; createdAt: string }[]>(api, '/notifications');
  return <section className="stack workspace-page">
    <div className="page-head"><h1>{t('Сповіщення', 'Notifications')}</h1></div>
    <Feedback state={{ ...state, saved: false }} {...props} />
    {state.data?.length === 0 && <p className="panel">{t('Сповіщень поки немає.', 'There are no notifications yet.')}</p>}
    {state.data?.map(item => <article className={'panel workspace-row workspace-notice' + (item.readAt ? '' : ' is-unread')} key={item.id}>
      <div className="workspace-notice-head">
        <h2>{eventLabel(t, item.kind)}</h2>
        <div className="workspace-meta">
          <time dateTime={item.createdAt}>{dateTime(t, item.createdAt)}</time>
          {!item.readAt && <span className="status unread">{t('Непрочитане', 'Unread')}</span>}
        </div>
      </div>
      <div className="actions">
        {item.bookingId !== null && <button className="outline" onClick={async () => {
          if (!item.readAt) await state.change(`/notifications/${item.id}/read`, {});
          openBooking(item.bookingId!);
        }}>{t('До консультацій', 'View consultation')}</button>}
        {!item.readAt && <button className="quiet" disabled={state.busy} onClick={() => state.change(`/notifications/${item.id}/read`, {})}>{t('Прочитано', 'Mark as read')}</button>}
      </div>
    </article>)}
  </section>;
}

function clock(value: number) {
  return [Math.floor(value / 60), value % 60].map(part => String(part).padStart(2, '0')).join(':');
}
const clockRange = (t: Translate, start: number, end: number) => t(`з ${clock(start)} до ${clock(end)}`, `${clock(start)} to ${clock(end)}`);
function dateOnly(t: Translate, value: string) {
  return new Intl.DateTimeFormat(t('uk-UA', 'en-GB'), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value));
}

function Records(props: WorkspaceProps) {
  const { api, t } = props;
  const [tab, setTab] = useTab('view', ['bookings', 'schedules'] as const);
  const state = usePage<{ bookings: AdminRecord[]; schedules: AdminSchedule[] }>(api, '/admin/records?tab=' + tab);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [detail, setDetail] = useState<number | null>(null);
  const [lawyer, setLawyer] = useState('');
  const matches = (value: string) => value.toLowerCase().includes(query.trim().toLowerCase());
  const records = state.data?.bookings.filter(item => (!status || item.status === status) &&
    matches(`${item.id} ${item.client.name} ${item.offer.lawyer.user.name} ${item.offer.name} ${item.offer.nameEn}`));
  const schedule = state.data?.schedules.find(item => String(item.id) === lawyer);
  const days = t('Понеділок,Вівторок,Середа,Четвер,П’ятниця,Субота,Неділя', 'Monday,Tuesday,Wednesday,Thursday,Friday,Saturday,Sunday').split(',');
  const exceptionLabels = { DAY_OFF: t('Вихідний', 'Day off'), UNAVAILABLE: t('Недоступний час', 'Unavailable interval'), EXTRA_HOURS: t('Додаткові години', 'Additional hours') };
  return <>
    <Feedback state={state} {...props} />
    <div className="workspace-secondary-tabs" role="group" aria-label={t('Записи й розклади', 'Bookings and schedules')}>
      <button className="outline" aria-pressed={tab === 'bookings'} onClick={() => setTab('bookings')}>{t('Консультації', 'Consultations')}</button>
      <button className="outline" aria-pressed={tab === 'schedules'} onClick={() => setTab('schedules')}>{t('Розклади й послуги', 'Schedules and services')}</button>
    </div>
    {tab === 'bookings' && <>
      <div className="workspace-fields workspace-filter">
        <label>{t('Клієнт, юрист, послуга або номер', 'Client, lawyer, service or number')}<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label>{t('Статус', 'Status')}<select value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">{t('Усі статуси', 'All statuses')}</option>
          {['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'EXPIRED'].map(value => <option key={value} value={value}>{reviewLabel(t, value)}</option>)}
        </select></label>
      </div>
      {records?.length === 0 && <p className="panel">{t('Записів не знайдено.', 'No bookings found.')}</p>}
      {records?.map(record => <article className="panel stack workspace-card" key={record.id}>
        <header className="workspace-card-heading"><h2>#{record.id} {localized(t, record.offer)}</h2><span className={'status ' + record.status.toLowerCase()}>{reviewLabel(t, record.status)}</span></header>
        <dl className="workspace-facts">
          <div className="workspace-fact-date"><dt>{t('Початок', 'Start')}</dt><dd><time dateTime={record.startAt}>{dateTime(t, record.startAt)}</time></dd></div>
          <div><dt>{t('Клієнт', 'Client')}</dt><dd>{record.client.name}</dd></div>
          <div><dt>{t('Юрист', 'Lawyer')}</dt><dd>{record.offer.lawyer.user.name}</dd></div>
        </dl>
        <div><button className="outline" aria-expanded={detail === record.id} onClick={() => setDetail(detail === record.id ? null : record.id)}>{t('Деталі запису', 'Booking details')}</button></div>
        {detail === record.id && <RecordDetail {...props} id={record.id} />}
      </article>)}
    </>}
    {tab === 'schedules' && <>
      <label className="workspace-filter" htmlFor="admin-schedule-lawyer"><span>{t('Юрист', 'Lawyer')}</span><select id="admin-schedule-lawyer" value={lawyer} onChange={event => setLawyer(event.target.value)}>
        <option value="">{t('Оберіть юриста', 'Choose a lawyer')}</option>
        {state.data?.schedules.map(item => <option key={item.id} value={item.id}>{item.user.name}</option>)}
      </select></label>
      {schedule && <article className="panel stack workspace-card">
        <h2>{schedule.user.name}</h2>
        <h3>{t('Робочі години', 'Working hours')}</h3>
        {schedule.hours.length ? <ul className="workspace-admin-list">{schedule.hours.map(item => <li key={item.id}>
          <strong>{days[item.weekday - 1]}</strong>
          <div className="workspace-meta">
            <span className="workspace-clock">{clockRange(t, item.startMinute, item.endMinute)}</span>
            <span>{t('Крок', 'Step')} {item.step} {t('хв', 'min')}</span>
            {item.breaks.length > 0 && <span>{t('Перерви', 'Breaks')} {item.breaks.map(pause => clockRange(t, pause.startMinute, pause.endMinute)).join(', ')}</span>}
          </div>
        </li>)}</ul> : <p>{t('Графік не задано.', 'No working hours are configured.')}</p>}
        <h3>{t('Винятки', 'Exceptions')}</h3>
        {schedule.exceptions.length ? <ul className="workspace-admin-list">{schedule.exceptions.map(item => <li key={item.id}>
          <strong>{exceptionLabels[item.kind as keyof typeof exceptionLabels]}</strong>
          <div className="workspace-meta">
            <time dateTime={item.date}>{dateOnly(t, item.date)}</time>
            {item.startMinute != null && item.endMinute != null && <span>{clockRange(t, item.startMinute, item.endMinute)}</span>}
          </div>
          {item.description && <p>{item.description}</p>}
        </li>)}</ul> : <p>{t('Винятків немає.', 'No exceptions.')}</p>}
        <h3>{t('Послуги й поточні умови', 'Services and current terms')}</h3>
        {schedule.offers.length ? <ul className="workspace-admin-list">{schedule.offers.map(item => <li key={item.id}>
          <strong>{localized(t, item)}</strong>
          <div className="workspace-meta">
            <span>{formatLabel(t, item.format)}</span><span>{item.duration} {t('хв', 'min')}</span>
            <span>{item.price} {t('грн', 'UAH')}</span><time dateTime={item.updatedAt}>{dateTime(t, item.updatedAt)}</time>
          </div>
        </li>)}</ul> : <p>{t('Послуг немає.', 'No services.')}</p>}
      </article>}
    </>}
  </>;
}

function RecordDetail(props: WorkspaceProps & { id: number }) {
  const { api, t, id } = props;
  const state = usePage<{ bookings: AdminRecord[] }>(api, '/admin/records?tab=bookings&detail=' + id);
  const record = state.data?.bookings[0];
  if (!record) return <Feedback state={state} {...props} />;
  return <div className="workspace-admin-detail">
          <div className="workspace-meta">
            <span>{t('Закінчення', 'End')} <time dateTime={record.endAt}>{dateTime(t, record.endAt)}</time></span>
            <span>{formatLabel(t, record.format)}</span>
            <strong>{record.price} {t('грн', 'UAH')}</strong>
          </div>
          {record.previousBookingId && <p>{t('Попередня консультація', 'Previous consultation')} #{record.previousBookingId}</p>}
          {record.meeting && <p>{record.meeting}</p>}
          <h3>{t('Історія', 'History')}</h3>
          <ul className="workspace-admin-list">
            {record.reschedules.map(item => <li key={'move' + item.id}>
              <strong>{t('Перенесення', 'Reschedule')}</strong>
              <div className="workspace-meta">
                {item.fromStartAt && <span><time dateTime={item.fromStartAt}>{dateTime(t, item.fromStartAt)}</time> →</span>}
                <time dateTime={item.startAt}>{dateTime(t, item.startAt)}</time>
                <span>{reviewLabel(t, item.status)}</span>
              </div>
            </li>)}
            {record.repeatRequests.map(item => <li key={'repeat' + item.id}>
              <strong>{t('Повторна консультація', 'Follow-up')}</strong>
              <div className="workspace-meta">
                {item.startAt && <time dateTime={item.startAt}>{dateTime(t, item.startAt)}</time>}
                <span>{reviewLabel(t, item.status)}</span>
              </div>
            </li>)}
            {record.notifications.map(item => <li key={item.id}>
              <strong>{eventLabel(t, item.kind)}</strong>
              <time dateTime={item.createdAt}>{dateTime(t, item.createdAt)}</time>
            </li>)}
          </ul>
        </div>;
}
