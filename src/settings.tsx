import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { Api, Translate } from './workspace';
import { Avatar } from './avatar';
import './settings.css';

export type Theme = 'light' | 'dark' | 'system';
type Language = 'uk' | 'en';
type Section = 'appearance' | 'profile' | 'password';
type Profile = { name: string; email: string };
type RequestProps = { api: Api; t: Translate; formatError: (reason: unknown) => string };

type SettingsProps = RequestProps & {
  language: Language;
  changeLanguage: (language: Language) => void;
  theme: Theme;
  changeTheme: (theme: Theme) => void;
  openProfessional?: () => void;
  avatarUrl?: string | null;
  onAvatarSaved: (url: string | null) => void;
  onProfileSaved: (name: string) => void;
};

export function Settings(props: SettingsProps) {
  const { t, theme, changeTheme, language, changeLanguage, openProfessional } = props;
  const [section, setSection] = useState<Section>(() => window.location.hash === '#personal' ? 'profile' : 'appearance');
  const labels = {
    appearance: t('Відображення інтерфейсу', 'Interface appearance'),
    profile: t('Особисті дані', 'Personal details'),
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
        {section === 'appearance' && <div className="settings-appearance">
          <label>{t('Мова інтерфейсу', 'Interface language')}
            <select value={language} onChange={event => changeLanguage(event.currentTarget.value === 'en' ? 'en' : 'uk')}>
              <option value="uk" lang="uk">Українська</option>
              <option value="en" lang="en">English</option>
            </select>
          </label>
          <label>{t('Тема інтерфейсу', 'Color theme')}
            <select value={theme} onChange={event => changeTheme(event.currentTarget.value as Theme)}>
              <option value="system">{t('Як у системі', 'System default')}</option>
              <option value="light">{t('Світла', 'Light')}</option>
              <option value="dark">{t('Темна', 'Dark')}</option>
            </select>
          </label>
        </div>}
        {section === 'profile' && <>
          <AvatarSettings {...props} />
          <ProfileSettings {...props} />
        </>}
        {section === 'password' && <PasswordSettings {...props} />}
      </section>
    </div>
  </section>;
}

const avatarTypes = ['image/jpeg', 'image/png', 'image/webp'];

async function makeAvatar(file: File) {
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 384;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Image canvas unavailable');
    const size = Math.min(image.width, image.height);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, canvas.width, canvas.height);
    const photo = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', .88));
    if (!photo) throw new Error('Could not convert the image');
    return photo;
  } finally { image.close(); }
}

function AvatarSettings({ api, t, formatError, avatarUrl, onAvatarSaved, openProfessional }: SettingsProps) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);

  async function save(file: File | null) {
    if (pending) return;
    if (file && (!avatarTypes.includes(file.type) || file.size > 10 * 1024 * 1024)) {
      setStatus({ error: true, text: t('Виберіть фото у форматі JPEG, PNG або WebP розміром до 10 МБ.', 'Choose a JPEG, PNG or WebP photo up to 10 MB.') });
      return;
    }
    setPending(true);
    setStatus(null);
    try {
      let updated: { avatarUrl: string | null };
      if (file) {
        const photo = await makeAvatar(file).catch(() => null);
        if (!photo) {
          setStatus({ error: true, text: t('Не вдалося відкрити фото. Виберіть інший файл.', 'Could not open the photo. Choose another file.') });
          return;
        }
        const data = new FormData();
        data.append('avatar', photo, 'avatar.jpg');
        updated = await api('/account/settings/avatar', data);
      } else {
        updated = await api('/account/settings/avatar/remove', {});
      }
      onAvatarSaved(updated.avatarUrl);
      setStatus({ error: false, text: file ? t('Аватар оновлено.', 'Profile photo updated.') : t('Аватар видалено.', 'Profile photo removed.') });
    } catch (reason) {
      setStatus({ error: true, text: formatError(reason) });
    } finally { setPending(false); }
  }

  return <section className="settings-avatar-card" aria-labelledby="settings-avatar-title">
    <Avatar url={avatarUrl} className="settings-avatar" />
    <div className="stack settings-avatar-content">
      <h3 id="settings-avatar-title">{t('Аватар', 'Profile photo')}</h3>
      <div className="actions">
        <input type="file" ref={input} accept={avatarTypes.join(',')} hidden onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void save(file);
        }} />
        <button type="button" className="outline" disabled={pending} onClick={() => input.current?.click()}>
          {avatarUrl ? t('Змінити аватар', 'Change photo') : t('Додати аватар', 'Add photo')}
        </button>
        {avatarUrl && <button type="button" className="quiet" disabled={pending} onClick={() => void save(null)}>
          {t('Видалити фото', 'Remove photo')}
        </button>}
      </div>
      <p>{openProfessional ? t('Фото буде видно в каталозі та профілі юриста.', 'This photo will appear in the directory and your public lawyer profile.')
        : t('Фото відображається у вашому меню профілю.', 'This photo appears in your profile menu.')}</p>
      <SettingsFeedback status={status} />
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
