import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { Api, Translate } from './workspace';
import './settings.css';

export type Theme = 'light' | 'dark' | 'system';
type Language = 'uk' | 'en';
type Section = 'language' | 'theme' | 'profile' | 'password';
type Profile = { name: string; email: string };
type RequestProps = { api: Api; t: Translate; formatError: (reason: unknown) => string };

type SettingsProps = RequestProps & {
  language: Language;
  changeLanguage: (language: Language) => void;
  theme: Theme;
  changeTheme: (theme: Theme) => void;
  openProfessional?: () => void;
  onProfileSaved: (name: string) => void;
};

export function Settings(props: SettingsProps) {
  const { t, theme, changeTheme, language, changeLanguage, openProfessional } = props;
  const [section, setSection] = useState<Section>('language');
  const labels = {
    language: t('Мова', 'Language'),
    theme: t('Тема інтерфейсу', 'Appearance'),
    profile: t('Змінити дані', 'Edit personal details'),
    password: t('Змінити пароль', 'Change password'),
  };

  return <section className="stack workspace-page">
    <div className="page-head"><h1>{t('Налаштування', 'Settings')}</h1></div>
    <div className="settings-layout">
      <nav className="panel settings-nav" aria-label={t('Розділи налаштувань', 'Settings sections')}>
        {(Object.keys(labels) as Section[]).map(key => <button type="button" key={key} className="quiet"
          aria-pressed={key === section} aria-controls="settings-panel" onClick={() => setSection(key)}>
          {labels[key]}
        </button>)}
        {openProfessional && <button type="button" className="quiet settings-professional" onClick={openProfessional}>
          {t('Профіль юриста', 'Lawyer profile')} <span className="arrow-right" aria-hidden="true" />
        </button>}
      </nav>

      <section id="settings-panel" className="panel stack settings-panel" aria-labelledby="settings-section-title">
        <h2 id="settings-section-title">{labels[section]}</h2>
        {section === 'language' && <label>{t('Мова інтерфейсу', 'Interface language')}
          <select value={language} onChange={event => changeLanguage(event.currentTarget.value === 'en' ? 'en' : 'uk')}>
            <option value="uk" lang="uk">Українська</option>
            <option value="en" lang="en">English</option>
          </select>
        </label>}
        {section === 'theme' && <label>{t('Колірна тема', 'Color theme')}
          <select value={theme} onChange={event => changeTheme(event.currentTarget.value as Theme)}>
            <option value="system">{t('Як у системі', 'System default')}</option>
            <option value="light">{t('Світла', 'Light')}</option>
            <option value="dark">{t('Темна', 'Dark')}</option>
          </select>
        </label>}
        {section === 'profile' && <ProfileSettings {...props} />}
        {section === 'password' && <PasswordSettings {...props} />}
      </section>
    </div>
  </section>;
}

function ProfileSettings({ api, t, formatError, onProfileSaved }: RequestProps & Pick<SettingsProps, 'onProfileSaved'>) {
  const [saved, setSaved] = useState<Profile | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [loadError, setLoadError] = useState<{ reason: unknown } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    api<Profile>('/account/settings').then(data => {
      if (!active) return;
      setSaved(data);
      setName(data.name);
      setEmail(data.email);
    }).catch(reason => {
      if (active) setLoadError({ reason });
    });
    return () => { active = false; };
  }, [api, attempt]);

  const emailChanged = !!saved && email.trim().toLowerCase() !== saved.email;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setStatus(null);
    try {
      const updated = await api<Profile>('/account/settings/profile', {
        name, email, currentPassword: data.get('currentPassword'),
      });
      setSaved(updated);
      setName(updated.name);
      setEmail(updated.email);
      onProfileSaved(updated.name);
      setStatus({ error: false, text: t('Дані збережено.', 'Your details were saved.') });
    } catch (reason) {
      setStatus({ error: true, text: formatError(reason) });
    } finally { setPending(false); }
  }

  if (!saved) return loadError
    ? <div className="stack">
      <p role="alert" className="error">{formatError(loadError.reason)}</p>
      <div><button type="button" className="outline" onClick={() => { setLoadError(null); setAttempt(value => value + 1); }}>
        {t('Спробувати ще раз', 'Try again')}
      </button></div>
    </div>
    : <p role="status">{t('Завантажуємо дані…', 'Loading your details…')}</p>;

  return <form className="stack settings-form" onSubmit={submit}>
    <label>{t('Ім’я та прізвище', 'Full name')}
      <input name="name" value={name} onChange={event => setName(event.currentTarget.value)} disabled={pending}
        autoComplete="name" minLength={2} maxLength={100} required />
    </label>
    <label>{t('Електронна пошта', 'Email address')}
      <input name="email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.currentTarget.value)} disabled={pending}
        maxLength={254} required />
    </label>
    {emailChanged && <>
      <label>{t('Поточний пароль', 'Current password')}
        <input name="currentPassword" type="password" autoComplete="current-password" disabled={pending} maxLength={128} required />
      </label>
      <p>{t('Для зміни електронної пошти підтвердьте поточний пароль. Інші сеанси буде завершено.', 'Confirm your current password to change your email address. Other sessions will be signed out.')}</p>
    </>}
    <SettingsFeedback status={status} />
    <div><button className="primary" disabled={pending}>{t('Зберегти зміни', 'Save changes')}</button></div>
  </form>;
}

function PasswordSettings({ api, t, formatError }: RequestProps) {
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    if (data.get('newPassword') !== data.get('confirmPassword')) {
      setStatus({ error: true, text: t('Нові паролі не збігаються.', 'The new passwords do not match.') });
      return;
    }
    setPending(true);
    setStatus(null);
    try {
      await api<void>('/account/settings/password', {
        currentPassword: data.get('currentPassword'), newPassword: data.get('newPassword'),
      });
      form.reset();
      setStatus({ error: false, text: t('Пароль змінено. Інші сеанси завершено.', 'Your password was changed. Other sessions were signed out.') });
    } catch (reason) {
      setStatus({ error: true, text: formatError(reason) });
    } finally { setPending(false); }
  }

  return <form className="stack settings-form" onSubmit={submit}>
    <label>{t('Поточний пароль', 'Current password')}
      <input name="currentPassword" type="password" autoComplete="current-password" maxLength={128} required />
    </label>
    <label>{t('Новий пароль', 'New password')}
      <input name="newPassword" type="password" autoComplete="new-password" aria-describedby="password-rule" minLength={8} maxLength={128} required />
    </label>
    <p id="password-rule">{t('Від 8 до 128 символів.', 'Use 8 to 128 characters.')}</p>
    <label>{t('Повторіть новий пароль', 'Confirm new password')}
      <input name="confirmPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
    </label>
    <SettingsFeedback status={status} />
    <div><button className="primary" disabled={pending}>{t('Оновити пароль', 'Update password')}</button></div>
  </form>;
}

function SettingsFeedback({ status }: { status: { error: boolean; text: string } | null }) {
  return status && <p className={status.error ? 'error' : 'feedback'} role={status.error ? 'alert' : 'status'}>{status.text}</p>;
}
