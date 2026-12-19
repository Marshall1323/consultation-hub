import React, { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Home, HomeFooter, LawyerPagination, scrollToHomeTop } from './home';
import type { HomeDirectory, HomeSearch } from './home';
import { Avatar } from './avatar';
import type { Theme } from './settings';
import { consultationLanguageLabels, localized } from './directory-labels';
import type { Category } from './workspace';
import './styles.css';
import './directory.css';
import './workspaces.css';

const Schedule = lazy(() => import('./schedule').then(module => ({ default: module.Schedule })));
const Calendar = lazy(() => import('./calendar').then(module => ({ default: module.Calendar })));
const ClientCalendar = lazy(() => import('./client-calendar').then(module => ({ default: module.ClientCalendar })));
const ClientBookingList = lazy(() => import('./client-booking-list').then(module => ({ default: module.ClientBookingList })));
const BookingFlow = lazy(() => import('./booking-flow').then(module => ({ default: module.BookingFlow })));
const Help = lazy(() => import('./help').then(module => ({ default: module.Help })));
const Settings = lazy(() => import('./settings').then(module => ({ default: module.Settings })));
const Administration = lazy(() => import('./workspace').then(module => ({ default: module.Administration })));
const LawyerApplication = lazy(() => import('./workspace').then(module => ({ default: module.LawyerApplication })));
const Notifications = lazy(() => import('./workspace').then(module => ({ default: module.Notifications })));
const Professional = lazy(() => import('./workspace').then(module => ({ default: module.Professional })));

type Offer = { id: number; name: string; nameEn: string; format: string; duration: number; price: string; service?: { id: number; description: string; descriptionEn: string; category: Category } };
type Lawyer = { id: number; user: { name: string; avatarUrl?: string | null }; area: string; areaEn: string; category?: Category; specialization: string; specializationEn: string; years: number; qualification: string; qualificationEn: string; description: string; descriptionEn: string; consultationLanguages?: string[]; offers: Offer[] };
type User = { id: number; name: string; role: 'CLIENT' | 'LAWYER' | 'ADMIN'; avatarUrl?: string | null };
type Proposal = { id: number; initiatorId: number; startAt: string; expiresAt: string; status: string };
type Repeat = Omit<Proposal, 'startAt' | 'expiresAt'> & { startAt?: string; expiresAt?: string; duration?: number };
type Booking = { id: number; clientId: number; startAt: string; endAt: string; expiresAt: string; status: string; price: string; format: string; meeting?: string; officeAddress?: string | null; previousBookingId?: number; client: { name: string }; offer: Offer & { lawyer: { user: { name: string } } }; reschedules: Proposal[]; repeatRequests: Repeat[] };
type Translator = (uk: string, en: string) => string;
type Language = 'uk' | 'en';
type CatalogSort = '' | 'price-asc' | 'price-desc' | 'experience';
const languagePreference = 'consultslot-language';
const themePreference = 'consultslot-theme';
const catalogPageSize = 18;
const isBookingsPage = (page: string) => page === 'account' || page === 'client-bookings';

class ApiError extends Error {}
async function api<T>(path: string, data?: object): Promise<T> {
  const response = await fetch('/api' + path, data instanceof FormData ? { method: 'POST', body: data } : data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  } : {});
  if (response.status === 204) return undefined as T;
  const raw = await response.text();
  const body = raw ? JSON.parse(raw) : null;
  if (!response.ok) throw new ApiError(body.message);
  return body;
}

const kyiv = 'Europe/Kyiv';
function calendarDate(add: number) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: kyiv, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts().map(part => [part.type, part.value]));
  const date = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day + add));
  return date.toISOString().slice(0, 10);
}
function named<T extends { name: string; nameEn: string }>(t: Translator, entry: T) { return t(entry.name, entry.nameEn); }
const publicCatalog = () => window.location.pathname.replace(/\/$/, '') === '/lawyers';
const publicHelp = () => window.location.pathname.replace(/\/$/, '') === '/help';
const settingsPath = () => window.location.pathname.replace(/\/$/, '') === '/settings';
const privatePages = ['account', 'client-bookings', 'schedule', 'professional', 'application', 'notifications', 'admin'] as const;
const profileId = () => Number(location.pathname.match(/^\/lawyers\/(\d+)\/?$/)?.[1]);
const entryPage = () => privatePages.find(name => location.pathname === '/' + name) ??
  (profileId() ? 'profile' : publicCatalog() ? 'catalog' : publicHelp() ? 'help' : settingsPath() ? 'settings' : 'home');
const readFilter = (key: string) => new URLSearchParams(window.location.search).get(key) ?? '';
function readCatalogPage() {
  const value = Number(readFilter('page'));
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
}
function readCatalogSort(value = readFilter('sort')): CatalogSort {
  return value === 'price-asc' || value === 'price-desc' || value === 'experience' ? value : '';
}

function ConfirmationMeetingField({ booking, t }: { booking: Booking; t: Translator }) {
  if (booking.format === 'offline' && booking.officeAddress) return <div>
    <strong>{t('Адреса очного прийому', 'In-person consultation address')}</strong>
    <p>{booking.officeAddress}</p>
  </div>;
  return <label>{booking.format === 'online' ? t('Посилання на цю зустріч (HTTPS)', 'Link for this meeting (HTTPS)') : t('Адреса очного прийому', 'In-person consultation address')}
    <input name="meeting" type={booking.format === 'online' ? 'url' : 'text'} required maxLength={500} />
  </label>;
}

function ScreenHeading({ screen, language }: { screen: string; language: string }) {
  const previousScreen = useRef(screen);

  useEffect(() => {
    const heading = document.querySelector<HTMLHeadingElement>('#main-content h1');
    document.title = heading?.textContent ? `${heading.textContent} · ConsultSlot` : 'ConsultSlot';
    if (previousScreen.current !== screen) {
      const aboutSection = screen === 'home' && window.location.hash === '#about-service'
        ? document.getElementById('about-service') : null;
      const target = aboutSection ?? (heading && !heading.classList.contains('visually-hidden') ? heading : document.getElementById('main-content'));
      if (target) {
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
    }
    previousScreen.current = screen;
  }, [screen, language]);

  return null;
}

function BookingDetailsDialog({ titleId, closeLabel, onClose, children }: {
  titleId: string;
  closeLabel: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return <dialog ref={dialog} className="client-booking-dialog" aria-labelledby={titleId} onClose={onClose}>
    <div className="client-booking-dialog-tools">
      <button type="button" className="quiet" onClick={() => dialog.current?.close()}>{closeLabel}</button>
    </div>
    {children}
  </dialog>;
}

function deadline(record: Booking, userId?: number) {
  const move = record.reschedules[0];
  const repeat = record.repeatRequests[0];
  if (record.status === 'PENDING' && record.clientId !== userId) return Date.parse(record.expiresAt);
  if (move?.status === 'PENDING' && move.initiatorId !== userId) return Date.parse(move.expiresAt);
  if (repeat?.status === 'PENDING' && repeat.initiatorId !== userId && repeat.expiresAt) return Date.parse(repeat.expiresAt);
  if ((repeat?.status === 'NEEDS_DURATION' && record.clientId !== userId) ||
      (repeat?.status === 'NEEDS_SLOT' && repeat.initiatorId === userId)) return 0;
  return Infinity;
}
function remaining(value: string, t: Translator) {
  const minutes = Math.max(0, Math.ceil((Date.parse(value) - Date.now()) / 60000));
  return Math.floor(minutes / 60) + t(' год ', ' h ') + minutes % 60 + t(' хв', ' min');
}

function App() {
  const [language, setLanguage] = useState<Language>(() => {
    try { return localStorage.getItem(languagePreference) === 'en' ? 'en' : 'uk'; }
    catch { return 'uk'; }
  });
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem(themePreference);
      return saved === 'dark' || saved === 'light' ? saved : 'system';
    } catch { return 'system'; }
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileMenu = useRef<HTMLDivElement>(null);
  const profileToggle = useRef<HTMLButtonElement>(null);
  const siteHeader = useRef<HTMLElement>(null);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const t: Translator = (uk, en) => language === 'en' ? en : uk;
  const locale = t('uk-UA', 'en-GB');
  const [profiles, setProfiles] = useState<Lawyer[] | null>(null);
  const [homeDirectory, setHomeDirectory] = useState<HomeDirectory | null>(null);
  const [featuredLawyers, setFeaturedLawyers] = useState<HomeDirectory['lawyers']>([]);
  const [homePage, setHomePage] = useState(1);
  const [homeLoading, setHomeLoading] = useState(false);
  const [homeError, setHomeError] = useState(false);
  const [homeProfileId, setHomeProfileId] = useState<number | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [page, setPage] = useState<'home' | 'catalog' | 'profile' | 'auth' | 'choose-role' | 'book' | 'account' | 'client-bookings' | 'schedule' | 'reschedule' | 'repeat' | 'professional' | 'application' | 'notifications' | 'settings' | 'help' | 'admin'>(entryPage);
  const [categories, setCategories] = useState<Category[]>([]);
  const [lawyer, setLawyer] = useState<Lawyer | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [afterAuth, setAfterAuth] = useState<'book' | 'application' | 'settings' | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [queue, setQueue] = useState('all');
  const [clientSearch, setClientSearch] = useState('');
  const [query, setQuery] = useState(() => readFilter('q'));
  const [catalogPage, setCatalogPage] = useState(readCatalogPage);
  const [catalogSort, setCatalogSort] = useState(() => readCatalogSort());
  const catalogResults = useRef<HTMLHeadingElement>(null);
  const [area, setArea] = useState(() => readFilter('area'));
  const [format, setFormat] = useState(() => readFilter('format'));
  const [service, setService] = useState(() => readFilter('service'));
  const [date, setDate] = useState(() => calendarDate(1));
  const [selectedTime, setSelectedTime] = useState('');
  const [times, setTimes] = useState<string[] | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [records, setRecords] = useState<Booking[] | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [catalogError, setCatalogError] = useState(false);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [register, setRegister] = useState(false);
  const [cancelId, setCancelId] = useState<number | null>(null);
  const [moving, setMoving] = useState<Booking | null>(null);
  const [repeatId, setRepeatId] = useState<number | null>(null);
  const [accountView, setAccountView] = useState<'list' | 'calendar'>(() => readFilter('view') === 'calendar' ? 'calendar' : 'list');
  function changeAccountView(view: 'list' | 'calendar') {
    if (view === accountView) return;
    history.pushState(null, '', view === 'calendar' ? '/account?view=calendar' : '/account');
    setAccountView(view);
  }
  const bookingReturnPage = useRef<'account' | 'client-bookings'>('account');
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const bookingTitle = page === 'repeat' ? t('Повторна консультація', 'Follow-up consultation') :
    page === 'reschedule' ? t('Перенести консультацію', 'Reschedule consultation') : t('Запис на консультацію', 'Book a consultation');
  const bookingPage = page === 'book' || page === 'reschedule' || page === 'repeat';

  const fmt = (value: string) => value === 'online' ? t('Онлайн', 'Online') : t('Офлайн', 'In person');
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'UAH', minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const experience = new Intl.NumberFormat(locale, { style: 'unit', unit: 'year', unitDisplay: 'long' });
  const price = (value: string) => money.format(Number(value));
  const time = (instant: string, full = false) => new Intl.DateTimeFormat(locale, {
    timeZone: kyiv, hour: '2-digit', minute: '2-digit', ...(full ? { day: 'numeric', month: 'long' } : {}),
  }).format(new Date(instant));
  const errorText = (code: string) => {
    const messages: Record<string, string> = {
      SLOT_TAKEN: t('Цей час уже зайнято. Оберіть інший час зі списку.', 'That time is taken. Choose another slot.'),
      INVALID_CREDENTIALS: t('Перевірте електронну пошту та пароль.', 'Check your email and password.'),
      EMAIL_EXISTS: t('Ця пошта вже зареєстрована. Увійдіть до кабінету.', 'This email is registered. Sign in instead.'),
      INVALID_NAME: t('Введіть ім’я від 2 до 100 символів.', 'Enter a name between 2 and 100 characters.'),
      INVALID_CONSULTATION_LANGUAGES: t('Оберіть щонайменше одну мову консультацій зі списку.', 'Choose at least one consultation language from the list.'),
      INVALID_QUALIFICATION_LINK: t('Перевірте посилання на документи. Кожне має починатися з https:// і бути в окремому рядку.', 'Check the document links. Each must start with https:// and appear on its own line.'),
      INVALID_EMAIL: t('Введіть дійсну адресу електронної пошти.', 'Enter a valid email address.'),
      INCORRECT_CURRENT_PASSWORD: t('Поточний пароль неправильний. Перевірте його та спробуйте ще раз.', 'Your current password is incorrect. Check it and try again.'),
      INVALID_NEW_PASSWORD: t('Новий пароль має містити від 8 до 128 символів.', 'Use between 8 and 128 characters for the new password.'),
      SAME_PASSWORD: t('Новий пароль має відрізнятися від поточного.', 'Choose a password different from your current one.'),
      INVALID_AVATAR: t('Не вдалося обробити зображення. Виберіть інше фото.', 'Could not process the image. Choose another photo.'),
      AVATAR_CHANGED: t('Аватар уже змінено в іншій вкладці. Оновіть сторінку й спробуйте ще раз.', 'The photo changed in another tab. Reload the page and try again.'),
      INVALID_DATE: t('Оберіть дату в межах наступних 30 днів.', 'Choose a date within the next 30 days.'),
      SIGN_IN_REQUIRED: t('Сеанс завершився. Увійдіть знову.', 'Your session ended. Sign in again.'),
      ALREADY_DECIDED: t('Заявку вже опрацьовано або строк її дії минув. Оновіть список.', 'The request was processed or expired. Refresh the list.'),
      INVALID_MEETING: t('Перевірте адресу або HTTPS-посилання.', 'Check the venue address or HTTPS link.'),
      INVALID_SCHEDULE: t('Перевірте день, час початку й завершення та крок запису.', 'Check the day, start and end times, and booking step.'),
      INVALID_BREAKS: t('Перерви мають бути в межах робочих годин і не перетинатися.', 'Breaks must be within working hours and cannot overlap.'),
      HOURS_OVERLAP: t('Робочі години цього дня вже перетинаються з іншим інтервалом.', 'These hours overlap another interval on this day.'),
      SCHEDULE_NOT_FOUND: t('Інтервал уже змінено. Оновіть графік.', 'The interval has changed. Refresh the schedule.'),
      CANNOT_CANCEL: t('Скасування доступне для підтвердженого запису щонайменше за 12 годин.', 'A confirmed appointment can be cancelled at least 12 hours before it begins.'),
      CANNOT_RESCHEDULE: t('Перенесення можна запропонувати щонайменше за 12 годин до початку.', 'A new time can be proposed at least 12 hours before the appointment starts.'),
      PROPOSAL_EXISTS: t('Цей запис уже має активну пропозицію перенесення.', 'This booking already has an active change request.'),
      OTHER_PARTICIPANT_ONLY: t('Пропозицію може розглянути інший учасник.', 'Only the other participant can decide on the proposal.'),
      INVALID_FIELDS: t('Перевірте обов’язкові поля, тривалість, вартість і формат.', 'Check the required fields, duration, price and formats.'),
      ALREADY_EXISTS: t('Такий запис або активна заявка вже є.', 'This item or an active request already exists.'),
      CATEGORY_UNAVAILABLE: t('Напрям більше недоступний. Оновіть перелік.', 'This practice area is unavailable. Refresh the list.'),
      SERVICE_IN_CATALOG: t('Послуга вже є в каталозі. Додайте її зі списку.', 'This service is already in the catalog. Add it from the list.'),
      SERVICE_UNAVAILABLE: t('Послуга недоступна. Оберіть іншу.', 'This service is unavailable. Choose another one.'),
      ACCOUNT_UNAVAILABLE: t('Акаунт недоступний для цієї дії.', 'This account is unavailable for this action.'),
      REPEAT_REQUIRES_COMPLETED: t('Повторна консультація доступна після завершення попередньої.', 'A follow-up is available after the previous consultation ends.'),
    };
    return messages[code] || t('Не вдалося виконати дію. Спробуйте ще раз.', 'The action failed. Try again.');
  };
  const report = (reason: unknown) => setError(reason instanceof ApiError ? reason.message : 'NETWORK');
  const go = (next: typeof page, target = lawyer) => {
    if (isBookingsPage(page) !== isBookingsPage(next)) setRecords(null);
    if (next === 'reschedule' || next === 'repeat') bookingReturnPage.current = page === 'client-bookings' ? 'client-bookings' : 'account';
    setProfileOpen(false);
    setMenuOpen(false); setError(''); setMessage(''); setCancelId(null); setHighlighted(null); setReviewing(false); setHomeProfileId(null); setPage(next);
    const path = next === 'home' ? '/' : next === 'catalog' ? '/lawyers'
      : next === 'profile' && target ? '/lawyers/' + target.id
      : ['settings', 'help', ...privatePages].includes(next) ? '/' + next : null;
    if (path && (location.pathname !== path || (next === 'home' && location.hash))) history.pushState(null, '', path);
    if (next === 'account' && location.pathname === '/account' && readFilter('view') !== 'calendar') setAccountView('list');
    if (next === 'catalog') setProfiles(null);
    window.scrollTo(0, 0);
  };

  function changeLanguage(next: Language) {
    setLanguage(next);
    try { localStorage.setItem(languagePreference, next); } catch {}
  }

  function changeTheme(next: Theme) {
    setTheme(next);
    try { localStorage.setItem(themePreference, next); } catch {}
  }

  useLayoutEffect(() => { document.documentElement.lang = language; }, [language]);
  useLayoutEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { document.documentElement.dataset.theme = theme === 'system' ? (system.matches ? 'dark' : 'light') : theme; };
    apply();
    if (theme !== 'system') return;
    system.addEventListener('change', apply);
    return () => system.removeEventListener('change', apply);
  }, [theme]);

  useEffect(() => {
    if (!profileOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !profileMenu.current?.contains(event.target)) setProfileOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [profileOpen]);

  function applyCatalogFilters(filters: HomeSearch) {
    setQuery(filters.query ?? ''); setArea(filters.area ?? ''); setFormat(filters.format ?? ''); setService(filters.service ?? '');
    setCatalogPage(1);
  }

  function searchCatalog(filters: HomeSearch) {
    applyCatalogFilters(filters);
    go('catalog');
  }

  function changeCatalogPage(target: number) {
    if (target === catalogPage) return;
    const url = new URL(window.location.href);
    if (target > 1) url.searchParams.set('page', String(target));
    else url.searchParams.delete('page');
    window.history.pushState(null, '', url);
    setCatalogPage(target);
    catalogResults.current?.focus({ preventScroll: true });
    catalogResults.current?.scrollIntoView();
  }

  function returnHome() {
    if (page !== 'home') {
      go('home');
      return;
    }
    setMenuOpen(false);
    setProfileOpen(false);
    if (window.location.hash) window.history.pushState(null, '', '/');
    scrollToHomeTop();
  }

  function joinLawyers() {
    if (user) {
      go(user.role === 'LAWYER' ? 'professional' : user.role === 'ADMIN' ? 'admin' : 'application');
      return;
    }
    setRegister(true);
    setAfterAuth('application');
    go('auth');
  }

  useLayoutEffect(() => {
    const header = siteHeader.current;
    if (!header) return;
    const style = document.documentElement.style;
    const updateHeight = () => style.setProperty('--site-header-height', `${header.getBoundingClientRect().height}px`);
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(header);
    return () => {
      observer.disconnect();
      style.removeProperty('--site-header-height');
    };
  }, []);

  useEffect(() => { api<User | null>('/me').then(setUser).catch(() => {}).finally(() => setSessionLoaded(true)); }, []);
  useEffect(() => {
    if (page !== 'home') return;
    let current = true;
    setHomeError(false);
    setHomeLoading(true);
    api<HomeDirectory>(`/home?page=${homePage}`).then(data => {
      if (!current) return;
      setHomeDirectory(data);
      if (data.page === 1) setFeaturedLawyers(data.lawyers.slice(0, 2));
    }).catch(() => {
      if (current) setHomeError(true);
    }).finally(() => {
      if (current) setHomeLoading(false);
    });
    return () => { current = false; };
  }, [page, homePage, refresh]);
  useEffect(() => {
    if (page !== 'home' || homeProfileId === null) return;
    let current = true;
    setError('');
    api<Lawyer>(`/lawyers/${homeProfileId}`).then(profile => {
      if (!current) return;
      setLawyer(profile);
      go('profile', profile);
    }).catch(reason => {
      if (current) report(reason);
    }).finally(() => {
      if (current) setHomeProfileId(null);
    });
    return () => { current = false; };
  }, [homeProfileId, page]);
  useEffect(() => {
    let current = true;
    if (page === 'catalog' && !profiles) api<Lawyer[]>('/lawyers').then(data => {
      if (current) { setProfiles(data); setCatalogError(false); }
    }).catch(() => { if (current) setCatalogError(true); });
    return () => { current = false; };
  }, [page, profiles, refresh]);
  useEffect(() => {
    let current = true;
    if (page === 'catalog') api<Category[]>('/categories').then(data => {
      if (current) setCategories(data);
    }).catch(() => {});
    return () => { current = false; };
  }, [page]);
  useEffect(() => {
    if (!sessionLoaded || !privatePages.some(name => name === page)) return;
    const restricted = page === 'admin' ? 'ADMIN' : ['schedule', 'professional'].includes(page) ? 'LAWYER'
      : ['application', 'client-bookings'].includes(page) ? 'CLIENT' : null;
    if (!user) { setAfterAuth(null); setRegister(false); setPage('auth'); }
    else if ((restricted && user.role !== restricted) || (user.role === 'ADMIN' && page === 'account')) {
      go(user.role === 'ADMIN' ? 'admin' : 'account');
    }
  }, [page, sessionLoaded, user]);
  useEffect(() => {
    const id = profileId();
    if (page !== 'profile' || !id || lawyer?.id === id) return;
    let active = true;
    api<Lawyer>('/lawyers/' + id).then(result => { if (active) setLawyer(result); })
      .catch(reason => { if (active) report(reason); });
    return () => { active = false; };
  }, [page, lawyer]);
  useEffect(() => {
    const restoreSearch = () => {
      setHighlighted(null); setCancelId(null); setReviewing(false);
      setAccountView(readFilter('view') === 'calendar' ? 'calendar' : 'list');
      if (profileId()) setLawyer(null);
      setQuery(readFilter('q')); setArea(readFilter('area')); setFormat(readFilter('format')); setService(readFilter('service'));
      setCatalogPage(readCatalogPage());
      setCatalogSort(readCatalogSort());
      setProfileOpen(false); setMenuOpen(false);
      setError(''); setMessage(''); setHomeProfileId(null); setPage(entryPage());
    };
    window.addEventListener('popstate', restoreSearch);
    return () => window.removeEventListener('popstate', restoreSearch);
  }, []);
  useEffect(() => {
    if (page !== 'catalog' || !publicCatalog()) return;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ q: query, area, format, service, sort: catalogSort })) {
      if (value) params.set(key, value);
    }
    if (catalogPage > 1) params.set('page', String(catalogPage));
    window.history.replaceState(null, '', '/lawyers' + (params.size ? '?' + params : ''));
  }, [page, query, area, format, service, catalogPage, catalogSort]);
  const slotsPath = page === 'repeat' && moving && repeatId ? `/bookings/${moving.id}/repeat/${repeatId}/slots` :
    page === 'reschedule' && moving ? `/bookings/${moving.id}/reschedule-slots` : `/offers/${offer?.id}/slots`;
  useEffect(() => {
    let current = true;
    if ((page === 'book' || page === 'reschedule' || page === 'repeat') && offer && date) {
      setTimes(null);
      api<string[]>(`${slotsPath}?date=${encodeURIComponent(date)}`).then(result => {
        if (current) setTimes(result);
      }).catch(reason => { if (current) report(reason); });
    }
    return () => { current = false; };
  }, [page, offer, slotsPath, date, refresh]);
  useEffect(() => {
    if (!isBookingsPage(page) || !user || user.role === 'ADMIN') return;
    let current = true;
    let fetching = false;
    let loadError: string | undefined;

    function fetchRecords(background = false) {
      if (fetching) return;
      fetching = true;
      void api<Booking[]>('/bookings').then(result => {
        if (!current) return;
        setRecords(result);
        if (loadError) {
          const resolvedError = loadError;
          loadError = undefined;
          setError(previous => previous === resolvedError ? '' : previous);
        }
      }).catch(reason => {
        if (current && !background) {
          loadError = reason instanceof ApiError ? reason.message : 'NETWORK';
          setError(loadError);
        }
      }).finally(() => { fetching = false; });
    }

    fetchRecords();


    function refreshWhenVisible() {
      if (document.visibilityState === 'visible') fetchRecords(true);
    }
    const interval = window.setInterval(refreshWhenVisible, 15_000);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    window.addEventListener('focus', refreshWhenVisible);
    return () => {
      current = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      window.removeEventListener('focus', refreshWhenVisible);
    };
  }, [page, refresh, user?.id, user?.role]);
  useEffect(() => {
    if (user?.role === 'LAWYER' && highlighted && records) {
      const card = document.getElementById('booking-' + highlighted);
      if (card) { card.scrollIntoView({ block: 'center' }); setHighlighted(null); }
    }
  }, [highlighted, records, accountView, user?.role]);

  async function submitAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true); setError('');
    try {
      const account = await api<User>('/auth', { ...Object.fromEntries(new FormData(event.currentTarget)), register });
      setUser(account);
      if (register && account.role === 'CLIENT') {
        go('choose-role');
        return;
      }
      const requested = entryPage();
      if (!afterAuth && privatePages.some(name => name === requested)) go(requested);
      else if (afterAuth === 'settings') go('settings');
      else if (account.role === 'ADMIN') go('admin');
      else if (account.role === 'CLIENT' && afterAuth) go(afterAuth);
      else go(account.role === 'LAWYER' && afterAuth === 'application' ? 'professional' : 'account');
      setAfterAuth(null);
    } catch (reason) { report(reason); }
    finally { setPending(false); }
  }

  function chooseRole(role: 'CLIENT' | 'LAWYER') {
    setAfterAuth(null);
    if (role === 'LAWYER') go('application');
    else if (afterAuth === 'book' && lawyer && offer) go('book');
    else searchCatalog({});
  }
  async function book(acceptOverlap = false) {
    if (!offer || !selectedTime || !reviewing || pending) return;
    setPending(true); setError('');
    try {
      const path = page === 'repeat' && moving ? `/bookings/${moving.id}/repeat/${repeatId}/slots` :
        page === 'reschedule' && moving ? `/bookings/${moving.id}/reschedule` : '/bookings';
      const created = await api<{ id: number }>(path, {
        offerId: offer.id,
        startAt: selectedTime,
        ...(page === 'book' && acceptOverlap && error === 'CLIENT_TIME_OVERLAP' ? { acceptClientOverlap: true } : {}),
      });
      const outcome = page === 'repeat' ? 'repeat' : page === 'reschedule' ? 'moved' : 'booked';
      go(page === 'book' ? 'account' : bookingReturnPage.current); setMessage(outcome);
      if (page === 'book') setHighlighted(created.id);
    } catch (reason) {
      report(reason);
      if (reason instanceof ApiError && reason.message === 'SLOT_TAKEN') {
        setSelectedTime(''); setReviewing(false); setRefresh(value => value + 1);
      }
    } finally { setPending(false); }
  }
  async function decide(event: React.FormEvent<HTMLFormElement>, booking: Booking) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    setPending(true); setError('');
    try {
      await api(`/bookings/${booking.id}/decision`, { decision: submitter?.value || 'CONFIRMED' });
      if (submitter?.value === 'CONFIRMED') {
        if (queue === 'PENDING') setQueue('meeting');
        setHighlighted(booking.id);
      }
      setRefresh(value => value + 1);
    } catch (reason) { report(reason); }
    finally { setPending(false); }
  }

  async function cancel(id: number) {
    setPending(true); setError('');
    try {
      await api(`/bookings/${id}/cancel`, {});
      setCancelId(null); setRefresh(value => value + 1);
    } catch (reason) { report(reason); }
    finally { setPending(false); }
  }

  async function decideMove(id: number, proposal: Proposal, decision: 'ACCEPTED' | 'REJECTED') {
    setPending(true); setError('');
    try {
      await api(`/bookings/${id}/reschedule/${proposal.id}/decision`, { decision });
      setRefresh(value => value + 1);
    } catch (reason) { report(reason); }
    finally { setPending(false); }
  }

  async function bookingAction(path: string, body: object = {}) {
    setPending(true); setError('');
    try {
      setMessage('');
      await api(path, body);
      if (path.endsWith('/meeting')) setMessage('meeting');
      setRefresh(value => value + 1);
    } catch (reason) { report(reason); }
    finally { setPending(false); }
  }

  function openBooking(id: number) {
    setQueue('all'); setClientSearch('');
    if (page === 'account' && accountView === 'calendar') changeAccountView('list');
    else go('account');
    setHighlighted(id);
  }

  function chooseRepeat(record: Booking, proposal: Repeat) {
    if (!proposal.duration) return;
    setMoving(record); setRepeatId(proposal.id);
    setOffer({ ...record.offer, price: record.price, format: record.format, duration: proposal.duration });
    setDate(calendarDate(1)); setSelectedTime(''); setTimes(null); go('repeat');
  }

  function chooseDuration(event: React.FormEvent<HTMLFormElement>, path: string) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void bookingAction(path, { duration: Number(data.get('duration')), meeting: data.get('meeting') });
  }

  const allOffers = [...new Map((profiles ?? []).flatMap(profile => profile.offers).map(item => [item.name, item])).values()];
  const profileOffers = new Map<number, Offer[]>();
  for (const item of lawyer?.offers ?? []) {
    const key = item.service?.id ?? -item.id;
    const group = profileOffers.get(key);
    if (group) group.push(item);
    else profileOffers.set(key, [item]);
  }
  const shown = (profiles ?? []).flatMap(profile => {
    const offers = profile.offers.filter(item =>
      (!format || format === item.format) && (!service || service === item.name) &&
      (!area || area === String(item.service?.category.id)) &&
      [profile.user.name, profile.specialization, profile.specializationEn, profile.description, profile.descriptionEn,
        item.service?.category.name, item.service?.category.nameEn, item.service?.description, item.service?.descriptionEn, item.name, item.nameEn]
        .join(' ').toLowerCase().includes(query.trim().toLowerCase()));
    const lowestOffer = offers.reduce<Offer | undefined>(
      (lowest, item) => !lowest || Number(item.price) < Number(lowest.price) ? item : lowest, undefined);
    return lowestOffer ? [{ profile, offer: lowestOffer }] : [];
  });
  if (catalogSort === 'experience') {
    shown.sort((left, right) => right.profile.years - left.profile.years);
  } else if (catalogSort) {
    const direction = catalogSort === 'price-asc' ? 1 : -1;
    shown.sort((left, right) => direction * (Number(left.offer.price) - Number(right.offer.price)));
  }
  const catalogPageCount = Math.ceil(shown.length / catalogPageSize);
  const currentCatalogPage = Math.min(catalogPage, Math.max(1, catalogPageCount));
  const catalogPageStart = (currentCatalogPage - 1) * catalogPageSize;
  useEffect(() => {
    if (page === 'catalog' && profiles && catalogPage !== currentCatalogPage) setCatalogPage(currentCatalogPage);
  }, [page, profiles, catalogPage, currentCatalogPage]);
  const status = (key: string) => ({
    PENDING: t('Очікує підтвердження', 'Awaiting confirmation'), CONFIRMED: t('Підтверджено', 'Confirmed'),
    REJECTED: t('Відхилено', 'Declined'), EXPIRED: t('Строк минув', 'Expired'),
    CANCELLED: t('Скасовано', 'Cancelled'), COMPLETED: t('Завершено', 'Completed'),
  }[key] || key);
  const workspace = { api, t, errorText };
  const notificationsLabel = t('Сповіщення', 'Notifications');
  const isClient = user?.role === 'CLIENT';
  const clientCalendarPage = isClient && page === 'account';
  const schedulePage = user?.role === 'LAWYER' && page === 'schedule';
  const roleLabel = user?.role === 'ADMIN' ? t('Адміністратор', 'Administrator')
    : user?.role === 'LAWYER' ? t('Юрист', 'Lawyer') : t('Клієнт', 'Client');
  const missing = (r: Booking) => r.status === 'CONFIRMED' && !r.meeting && r.clientId !== user?.id;
  const needsAction = (r: Booking) => Number.isFinite(deadline(r, user?.id)) || missing(r);
  const historyItem = (r: Booking) => !['PENDING', 'CONFIRMED'].includes(r.status) &&
    !['NEEDS_DURATION', 'NEEDS_SLOT', 'PENDING'].includes(r.repeatRequests[0]?.status);
  const priority = (r: Booking) => Number.isFinite(deadline(r, user?.id)) ? 0 : missing(r) ? 1 : historyItem(r) ? 3 : 2;
  const accountDetails = isClient ? records?.filter(record => record.id === highlighted) : records?.filter(r => {
    const match = queue === 'all' || (queue === 'action' && needsAction(r)) || (queue === 'meeting' && missing(r))
      || (queue === 'history' && historyItem(r)) || r.status === queue;
    return match && r.client.name.toLowerCase().includes(clientSearch.trim().toLowerCase());
  }).sort((a, b) => priority(a) - priority(b) || deadline(a, user?.id) - deadline(b, user?.id)
    || (historyItem(a) ? -1 : 1) * a.startAt.localeCompare(b.startAt));
  const clientDetailsOpen = isBookingsPage(page) && isClient && !!accountDetails?.length;
  function showClientBooking(id: number) {
    setError('');
    setCancelId(null);
    setHighlighted(id);
  }
  const refreshBookings = () => { setError(''); setRefresh(value => value + 1); };

  return <>
    <a className="skip-link" href="#main-content">{t('До основного вмісту', 'Skip to main content')}</a>
    <header ref={siteHeader} id="site-top" className="top" onKeyDown={event => {
      if (event.key === 'Escape' && menuOpen) { setMenuOpen(false); menuToggle.current?.focus(); }
    }}><div className="shell bar">
      <button className="brand" aria-current={page === 'home' ? 'page' : undefined} onClick={returnHome}><span className="brand-mark" aria-hidden="true" />ConsultSlot</button>
      <button ref={menuToggle} className="quiet menu-toggle" type="button" aria-label={t('Меню', 'Menu')}
        aria-expanded={menuOpen} aria-controls="site-nav" onClick={() => {
          setProfileOpen(false);
          setMenuOpen(value => !value);
        }}><span aria-hidden="true" /></button>
      <nav className="site-nav" id="site-nav" data-open={menuOpen} aria-label={t('Основна навігація', 'Main navigation')}>
        <button className="quiet" aria-current={page === 'catalog' ? 'page' : undefined} onClick={() => searchCatalog({})}>{t('Каталог юристів', 'Lawyer directory')}</button>
        {user?.role === 'ADMIN' && <button className="quiet" aria-current={page === 'admin' ? 'page' : undefined} onClick={() => go('admin')}>{t('Адміністрування', 'Administration')}</button>}
        {user && user.role !== 'ADMIN' && <button className="quiet" aria-current={page === 'account' ? 'page' : undefined} onClick={() => go('account')}>{user.role === 'LAWYER' ? t('Заявки', 'Requests') : t('Календар записів', 'Booking calendar')}</button>}
        {user?.role === 'LAWYER' && <button className="quiet" aria-current={page === 'schedule' ? 'page' : undefined} onClick={() => go('schedule')}>{t('Графік', 'Schedule')}</button>}
        {user?.role === 'LAWYER' && <button className="quiet" aria-current={page === 'professional' ? 'page' : undefined} onClick={() => go('professional')}>{t('Профіль і послуги', 'Profile and services')}</button>}
        {user?.role === 'CLIENT' && <button className="quiet" aria-current={page === 'application' ? 'page' : undefined} onClick={() => go('application')}>{t('Стати юристом', 'Become a lawyer')}</button>}
      </nav>
      <div className={user ? 'top-actions top-actions--signed-in' : 'top-actions'}>
        {user && user.role !== 'ADMIN' && <button type="button" className="quiet notification-button" aria-label={notificationsLabel}
          title={notificationsLabel} aria-current={page === 'notifications' ? 'page' : undefined} onClick={() => go('notifications')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21a2 2 0 0 0 4 0" />
          </svg>
        </button>}
        <button className="quiet language-button" aria-label={t('Switch to English', 'Перемкнути на українську')}
          onClick={() => changeLanguage(language === 'uk' ? 'en' : 'uk')}>{t('EN', 'UA')}</button>
        {user ? <div className="header-session" ref={profileMenu} onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setProfileOpen(false);
        }} onKeyDown={event => {
          if (event.key !== 'Escape' || !profileOpen) return;
          event.stopPropagation();
          setProfileOpen(false);
          profileToggle.current?.focus();
        }}>
          <button type="button" className="quiet header-profile-toggle" ref={profileToggle}
            aria-expanded={profileOpen} aria-controls="header-profile-panel" onClick={() => {
              setMenuOpen(false);
              setProfileOpen(value => !value);
            }}>
            <Avatar url={user.avatarUrl} className="header-avatar" />
            <span className="header-user"><strong>{user.name}</strong><span>{roleLabel}</span></span>
          </button>
          <div id="header-profile-panel" className="header-profile-panel" hidden={!profileOpen}>
            {isClient && <button type="button" className="quiet" aria-current={page === 'client-bookings' ? 'page' : undefined}
              onClick={() => {
                if (page === 'client-bookings') profileToggle.current?.focus();
                go('client-bookings');
              }}>{t('Мої записи', 'My bookings')}</button>}
            <button type="button" className="quiet" onClick={() => {
              if (page === 'settings') profileToggle.current?.focus();
              go('settings');
            }}>{t('Налаштування', 'Settings')}</button>
            <a href="/help" onClick={event => {
              if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
              event.preventDefault();
              if (page === 'help') profileToggle.current?.focus();
              go('help');
            }}>{t('Допомога', 'Help')}</a>
            <button type="button" className="quiet sign-out-button" onClick={async () => {
              try { await api('/logout', {}); setUser(null); setRecords(null); setQueue('all'); setClientSearch(''); go('home'); } catch (reason) { report(reason); }
            }}>{t('Вийти', 'Sign out')}</button>
          </div>
        </div> :
          <button className="outline sign-in-button" aria-current={page === 'auth' && !register ? 'page' : undefined}
            onClick={() => { setRegister(false); setAfterAuth(null); go('auth'); }}>{t('Увійти', 'Sign in')}</button>}
      </div>
    </div></header>
    <main id="main-content" tabIndex={-1} className={page === 'home' ? 'home-main' :
      `shell content${clientCalendarPage ? ' calendar-page client-calendar-content' : schedulePage ? ' calendar-page schedule-content' : ''}`}>
      <Suspense fallback={<p role="status">{t('Завантаження…', 'Loading…')}</p>}>
      <ScreenHeading screen={page === 'auth' ? `auth-${register}` : page} language={language} />
      {error && !bookingPage && !clientDetailsOpen && <p className="error" role="alert">{errorText(error)}</p>}
      {message && <p className="feedback" role="status">{message === 'meeting' ? t('Дані зустрічі збережено. Клієнту надіслано повідомлення.', 'Meeting details saved. The client has been notified.') : message === 'moved'
        ? t('Пропозицію надіслано. Поточний запис діє до погодження нового часу.', 'Proposal sent. The current booking stays in place until the new time is accepted.')
        : message === 'repeat' ? t('Час повторної консультації зарезервовано до рішення іншого учасника.', 'The follow-up time is held until the other participant decides.')
        : t('Заявку подано. Час зарезервовано до рішення юриста.', 'Request submitted. The time is held pending the lawyer’s decision.')}</p>}
      {page === 'home' && <Home t={t} categories={homeDirectory?.categories ?? []} services={homeDirectory?.services ?? []}
        lawyers={homeDirectory?.lawyers ?? null} featured={featuredLawyers} pagination={homeDirectory} loading={homeLoading}
        unavailable={homeError} search={searchCatalog} changePage={setHomePage}
        joinLawyers={joinLawyers} isLawyer={user?.role === 'LAWYER'}
        retry={() => setRefresh(value => value + 1)}
        openProfile={setHomeProfileId} />}
      {page === 'catalog' && <section className="lawyer-directory" aria-labelledby="directory-title">
        <header className="directory-heading">
          <h1 id="directory-title">{t('Каталог юристів', 'Lawyer directory')}</h1>
          <p>{t('Порівняйте послуги, ціни й формати консультацій.', 'Compare services, prices and consultation formats.')}</p>
        </header>
        <div className="directory-grid">
          <aside className="panel directory-filters" data-open={filtersOpen} aria-labelledby="directory-filters-title">
            <div className="directory-filter-head">
              <button className="outline filter-toggle" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
                {filtersOpen ? t('Сховати фільтри', 'Hide filters') : t('Фільтри', 'Filters')} ({[area, service, format].filter(Boolean).length})
              </button>
              <h2 id="directory-filters-title">{t('Фільтри', 'Filters')}</h2>
              {(query || area || service || format) && <button type="button" className="quiet directory-clear" onClick={() => applyCatalogFilters({})}>{t('Скинути фільтри', 'Clear filters')}</button>}
            </div>
            <label className="directory-name-filter">{t('Ім’я або послуга', 'Name or service')}
              <span className="directory-search">
                <input type="search" placeholder={t('Наприклад, сімейне право', 'For example, family law')} value={query} onChange={event => { setQuery(event.target.value); setCatalogPage(1); }} />
              </span>
            </label>
            <label>{t('Напрям', 'Practice area')}<select value={area} onChange={event => { setArea(event.target.value); setCatalogPage(1); }}>
              <option value="">{t('Усі напрями', 'All areas')}</option>
              {categories.map(category => <option key={category.id} value={category.id}>{localized(t, category)}</option>)}
            </select></label>
            <label>{t('Послуга', 'Service')}<select value={service} onChange={event => { setService(event.target.value); setCatalogPage(1); }}>
              <option value="">{t('Усі послуги', 'All services')}</option>{allOffers.map(item => <option key={item.name} value={item.name}>{named(t, item)}</option>)}
            </select></label>
            <label>{t('Формат', 'Format')}<select value={format} onChange={event => { setFormat(event.target.value); setCatalogPage(1); }}>
              <option value="">{t('Будь-який формат', 'Any format')}</option><option value="online">{fmt('online')}</option><option value="offline">{fmt('offline')}</option>
            </select></label>
          </aside>
          <section className="directory-results" aria-labelledby="directory-results-title">
            <div className="directory-results-head">
              <h2 id="directory-results-title" ref={catalogResults} tabIndex={-1}>{t('Результати пошуку', 'Search results')}{profiles && ' · ' + shown.length}</h2>
              {profiles && <div className="directory-results-controls">
                <p className="visually-hidden" aria-live="polite">{t(`Знайдено ${shown.length}`, `${shown.length} found`)}</p>
                <label>
                  <span id="directory-sort-label" className="visually-hidden">{t('Сортування', 'Sort by')}</span>
                  <select value={catalogSort} aria-labelledby="directory-sort-label" onChange={event => {
                    setCatalogSort(readCatalogSort(event.currentTarget.value));
                    setCatalogPage(1);
                  }}>
                    <option value="">{t('За замовчуванням', 'Default')}</option>
                    <option value="price-asc">{t('Спочатку дешевші', 'Lowest price first')}</option>
                    <option value="price-desc">{t('Спочатку дорожчі', 'Highest price first')}</option>
                    <option value="experience">{t('Спочатку досвідченіші', 'Most experienced first')}</option>
                  </select>
                </label>
              </div>}
            </div>
            {catalogError ? <div className="panel directory-state">
              <p role="alert">{t('Каталог тимчасово недоступний.', 'The directory is temporarily unavailable.')}</p>
              <button type="button" className="outline" onClick={() => { setCatalogError(false); setRefresh(v => v + 1); }}>{t('Повторити', 'Retry')}</button>
            </div> : !profiles ? <p className="panel directory-state" role="status">{t('Завантажуємо каталог…', 'Loading the catalog…')}</p>
              : !shown.length ? <div className="panel directory-state">
                <p>{t('За цими фільтрами юристів не знайдено.', 'No lawyers match these filters.')}</p>
                {(query || area || service || format) && <p>{t('Спробуйте змінити напрям, послугу або формат.', 'Try changing your practice area, service or format.')}</p>}
              </div> :
                <div className="directory-cards">
                  {shown.slice(catalogPageStart, catalogPageStart + catalogPageSize).map(({ profile, offer: sample }) => {
                    const category = sample.service ? localized(t, sample.service.category) : t(profile.area, profile.areaEn);
                    const specialization = t(profile.specialization, profile.specializationEn).trim();
                    const distinctSpecialization = specialization.length > 0 && specialization.localeCompare(category.trim(), locale, { sensitivity: 'accent' }) !== 0;
                    return <article className="panel directory-result" key={profile.id}>
                      <header className="directory-identity">
                        <Avatar url={profile.user.avatarUrl} className="directory-avatar" />
                        <div>
                          <h3>{profile.user.name}</h3>
                          <p className="directory-practice">{category}</p>
                          <p className="directory-facts">
                            {distinctSpecialization && <span>{specialization}</span>}
                            <span>{experience.format(profile.years)} {t('досвіду', 'of experience')}</span>
                          </p>
                        </div>
                      </header>
                      <div className="directory-result-service">
                        <p className="directory-service-name">{named(t, sample)}</p>
                        <p className="directory-facts"><span>{fmt(sample.format)}</span><span>{sample.duration} {t('хв', 'min')}</span></p>
                      </div>
                      <div className="directory-result-action">
                        <strong>{price(sample.price)}</strong>
                        <button type="button" className="quiet directory-link" onClick={() => { setLawyer(profile); go('profile', profile); }}>{t('Профіль', 'View profile')}</button>
                      </div>
                    </article>;
                  })}
                </div>}
            {!catalogError && profiles && <LawyerPagination currentPage={currentCatalogPage} pageCount={catalogPageCount}
              changePage={changeCatalogPage} t={t} />}
          </section>
        </div>
      </section>}
      {page === 'profile' && lawyer && <section className="lawyer-profile" aria-labelledby="profile-title">
        <button type="button" className="quiet directory-back" onClick={() => go('catalog')}>{t('До каталогу', 'Back to catalog')}</button>
        <header className="directory-profile-header">
          <Avatar url={lawyer.user.avatarUrl} className="directory-profile-avatar" />
          <div>
            <h1 id="profile-title">{lawyer.user.name}</h1>
            <p className="directory-specialization">{t(lawyer.specialization, lawyer.specializationEn)}</p>
            <p className="directory-facts"><span>{t(lawyer.qualification, lawyer.qualificationEn)}</span><span>{experience.format(lawyer.years)} {t('досвіду', 'of experience')}</span></p>
          </div>
        </header>
        <div className="directory-profile-grid">
          <section className="directory-services" aria-labelledby="profile-services-title">
            <h2 id="profile-services-title">{t('Послуги та формати', 'Services and formats')}</h2>
            {!user && <p>{t('Щоб обрати час, увійдіть або зареєструйтеся. Вибрану послугу буде збережено.', 'Sign in or register to choose a time. Your service selection will be kept.')}</p>}
            {[...profileOffers.values()].map(group => {
              const first = group[0];
              return <article className="panel directory-offer" key={first.id}>
                <header><h3>{named(t, first)}</h3>{first.service && <p>{t(first.service.description, first.service.descriptionEn)}</p>}</header>
                <ul className="directory-offer-list">{group.map(item => <li key={item.id}>
                  <div><strong>{fmt(item.format)}</strong><p>{item.duration} {t('хв', 'min')}</p></div>
                  <strong className="directory-offer-price">{price(item.price)}</strong>
                  <button type="button" className="primary directory-link" disabled={!!user && user.role !== 'CLIENT'}
                    aria-label={`${t('Обрати час', 'Choose a time')}, ${fmt(item.format)}`} onClick={() => {
                      setOffer(item); setSelectedTime(''); setDate(calendarDate(1)); setTimes(null);
                      if (user) go('book'); else { setRegister(false); setAfterAuth('book'); go('auth'); }
                    }}>{t('Обрати час', 'Choose a time')}</button>
                </li>)}</ul>
              </article>;
            })}
          </section>
          <section className="directory-profile-about" aria-labelledby="profile-about-title">
            <h2 id="profile-about-title">{t('Про юриста', 'About the lawyer')}</h2>
            <p>{t(lawyer.description, lawyer.descriptionEn)}</p>
            {!!lawyer.consultationLanguages?.length && <>
              <h3>{t('Мови консультацій', 'Consultation languages')}</h3>
              <p>{consultationLanguageLabels(t, lawyer.consultationLanguages).join(', ')}</p>
            </>}
          </section>
        </div>
      </section>}
      {page === 'auth' && <section className="panel directory-auth" aria-labelledby="auth-title">
        <header>
          <h1 id="auth-title">{register ? t('Створити акаунт', 'Create an account') : t('Увійти', 'Sign in')}</h1>
          {!register && afterAuth === 'application' && <p>{t('Після входу ви зможете подати заявку на профіль юриста.', 'Sign in to continue to your lawyer application.')}</p>}
          {!register && afterAuth === 'book' && <p>{t('Увійдіть, щоб обрати час консультації.', 'Sign in to choose your consultation time.')}</p>}
        </header>
        <form className="directory-auth-form" onSubmit={submitAuth}>
          {register && <label>{t('Ім’я та прізвище', 'Full name')}<input name="name" required minLength={2} maxLength={100} autoComplete="name" /></label>}
          <label>{t('Електронна пошта', 'Email')}<input name="email" type="email" required autoComplete="email" /></label>
          <label>{t('Пароль', 'Password')}<input name="password" type="password" required minLength={8} maxLength={128} autoComplete={register ? 'new-password' : 'current-password'} /></label>
          <button className="primary" disabled={pending}>{pending ? t('Зачекайте…', 'Please wait…') : register ? t('Зареєструватися', 'Register') : t('Увійти', 'Sign in')}</button>
        </form>
        <div className="directory-auth-switch">
          <button type="button" className="quiet" disabled={pending} onClick={() => { setRegister(!register); setError(''); }}>{register ? t('Увійти в наявний акаунт', 'Sign in to an existing account') : t('Створити акаунт', 'Create an account')}</button>
        </div>
      </section>}
      {page === 'choose-role' && user?.role === 'CLIENT' && <section className="panel directory-auth role-choice" aria-labelledby="role-choice-title">
        <header><h1 id="role-choice-title">{t('Хто ви?', 'Who are you?')}</h1></header>
        <div className="role-choice-options">
          <button type="button" onClick={() => chooseRole('CLIENT')} aria-labelledby="client-role-label" aria-describedby="client-role-description">
            <strong id="client-role-label">{t('Клієнт', 'Client')}</strong>
            <span id="client-role-description">{t('Знайти юриста й записатися на консультацію', 'Find a lawyer and book a consultation')}</span>
          </button>
          <button type="button" onClick={() => chooseRole('LAWYER')} aria-labelledby="lawyer-role-label" aria-describedby="lawyer-role-description">
            <strong id="lawyer-role-label">{t('Юрист', 'Lawyer')}</strong>
            <span id="lawyer-role-description">{t('Подати заявку на статус юриста', 'Apply for lawyer status')}</span>
          </button>
        </div>
      </section>}
      {bookingPage && offer && (page === 'book' ? lawyer : moving) && <BookingFlow
        t={t} locale={locale} mode={page === 'repeat' ? 'repeat' : page === 'reschedule' ? 'reschedule' : 'book'}
        title={bookingTitle} lawyer={(page === 'book' ? lawyer?.user.name : moving?.offer.lawyer.user.name) ?? ''}
        service={named(t, offer)} format={fmt(offer.format)} duration={offer.duration} price={price(offer.price)}
        previousTime={page === 'reschedule' && moving ? time(moving.startAt, true) : undefined}
        date={date} times={times} selectedTime={selectedTime} calendarDate={calendarDate} time={time}
        error={error && error !== 'CLIENT_TIME_OVERLAP' ? errorText(error) : ''} pending={pending}
        overlapWarning={page === 'book' && error === 'CLIENT_TIME_OVERLAP'}
        reviewing={reviewing} review={value => { setReviewing(value); setError(''); }}
        changeDate={value => {
          setDate(value); setSelectedTime(''); setTimes(null); setError(''); setReviewing(false);
        }}
        nextDay={async () => (await api<{ date: string | null }>(slotsPath + '?date=' + encodeURIComponent(date) + '&next=1')).date}
        pickTime={value => { setSelectedTime(value); setError(''); }}
        retry={() => { setError(''); setRefresh(value => value + 1); }}
        back={() => go(page === 'book' ? 'profile' : bookingReturnPage.current)}
        submit={book} />}
      {page === 'schedule' && user?.role === 'LAWYER' && <Schedule api={api} t={t} errorText={errorText} />}
      {page === 'professional' && user?.role === 'LAWYER' && <Professional {...workspace}
        accountName={user.name} avatarUrl={user.avatarUrl} openAvatarSettings={() => {
          go('settings');
          window.history.replaceState(null, '', '/settings#personal');
        }} />}
      {page === 'application' && user?.role === 'CLIENT' && <LawyerApplication {...workspace}
        applicantName={user.name} avatarUrl={user.avatarUrl} />}
      {page === 'notifications' && user && <Notifications {...workspace} openBooking={openBooking} />}
      {page === 'help' && <Help t={t} />}
      {page === 'settings' && user && <Settings
        t={t} api={api} formatError={reason => errorText(reason instanceof ApiError ? reason.message : 'NETWORK')}
        language={language} changeLanguage={changeLanguage} theme={theme} changeTheme={changeTheme}
        avatarUrl={user.avatarUrl}
        onAvatarSaved={avatarUrl => {
          setUser(current => current?.id === user.id ? { ...current, avatarUrl } : current);
          if (user.role === 'LAWYER') {
            setHomePage(1);
            setRefresh(value => value + 1);
          }
        }}
        openProfessional={user.role === 'LAWYER' ? () => go('professional') : undefined}
        onProfileSaved={name => setUser(current => current?.id === user.id ? { ...current, name } : current)} />}
      {page === 'settings' && !user && <section className="stack workspace-page">
        <div className="page-head"><h1>{t('Налаштування', 'Settings')}</h1></div>
        {sessionLoaded ? <div className="panel stack workspace-form">
          <p>{t('Увійдіть до облікового запису, щоб відкрити налаштування.', 'Sign in to access your settings.')}</p>
          <div><button className="primary" type="button" onClick={() => {
            setRegister(false); setAfterAuth('settings'); go('auth');
          }}>{t('Увійти', 'Sign in')}</button></div>
        </div> : <p role="status">{t('Завантажуємо налаштування…', 'Loading settings…')}</p>}
      </section>}
      {page === 'admin' && user?.role === 'ADMIN' && <Administration {...workspace} />}
      {isBookingsPage(page) && user && user.role !== 'ADMIN' && <section className={isClient ? 'stack workspace-page client-bookings' : 'stack workspace-page'}>
        {clientCalendarPage ? <h1 className="visually-hidden">{t('Календар записів', 'Booking calendar')}</h1> : isClient ?
          <div className="page-head"><h1>{t('Мої записи', 'My bookings')}</h1></div> :
          <div className="page-head"><h1>{t('Заявки на консультації', 'Consultation requests')}</h1></div>}
        {isClient && <div className="workspace-tabs" role="group" aria-label={t('Мої записи', 'My bookings')}>
          <button className="outline" aria-pressed={clientCalendarPage} onClick={() => go('account')}>{t('Календар', 'Calendar')}</button>
          <button className="outline" aria-pressed={!clientCalendarPage} onClick={() => go('client-bookings')}>{t('Список', 'List')}</button>
        </div>}
        {user?.role === 'LAWYER' && <div className="workspace-tabs" role="group" aria-label={t('Заявки на консультації', 'Consultation requests')}>
          <button className="outline" aria-pressed={accountView === 'list'} onClick={() => changeAccountView('list')}>{t('Список заявок', 'Request list')}</button>
          <button className="outline" aria-pressed={accountView === 'calendar'} onClick={() => changeAccountView('calendar')}>{t('Календар', 'Calendar')}</button>
        </div>}
        {records === null ? <p role="status">{error ? errorText(error) : t('Завантажуємо записи…', 'Loading bookings…')}</p> :
          user?.role === 'LAWYER' && accountView === 'calendar' ? <Calendar records={records.filter(record => record.clientId !== user.id)} t={t} status={status} open={openBooking} /> :
          <>
          {!isClient && <div className="ux-filters">
            <label>{t('Пошук за ім’ям клієнта', 'Search by client name')}
              <input type="search" value={clientSearch} onChange={e => setClientSearch(e.target.value)} /></label>
            <label>{t('Показати', 'Show')}
              <select value={queue} onChange={e => setQueue(e.target.value)}>
                <option value="all">{t('Усі заявки', 'All requests')}</option>
                <option value="action">{t('Потребують дії', 'Needs action')} ({records.filter(needsAction).length})</option>
                <option value="meeting">{t('Без посилання або адреси', 'Missing meeting details')} ({records.filter(missing).length})</option>
                {['PENDING','CONFIRMED','COMPLETED','CANCELLED','EXPIRED','REJECTED'].map(key => <option key={key} value={key}>{status(key)}</option>)}
                <option value="history">{t('Історія', 'History')}</option>
              </select></label>
          </div>}
          {clientCalendarPage && <ClientCalendar records={records} t={t} status={status} selectedId={highlighted} open={showClientBooking} />}
          {page === 'client-bookings' && isClient && <ClientBookingList records={records} t={t} status={status} format={fmt} open={showClientBooking} />}
          {accountDetails?.length ? <div className={isClient ? 'client-booking-detail-slot' : 'stack account-bookings-list'} role={isClient ? undefined : 'list'}>{accountDetails.map(record => {
          const asProvider = user?.role === 'LAWYER' && record.clientId !== user.id;
          const proposal = record.reschedules[0];
          const repeat = record.repeatRequests[0];
          const openRepeat = repeat && ['NEEDS_DURATION', 'NEEDS_SLOT', 'PENDING'].includes(repeat.status);
          const repeatPath = `/bookings/${record.id}/repeat`;
          const canChange = record.status === 'CONFIRMED' && Date.parse(record.startAt) - Date.now() >= 12 * 3600000;
          const titleId = `booking-title-${record.id}`;
          const details = <article id={'booking-' + record.id} className={`panel stack workspace-card ${highlighted === record.id ? 'selected-booking' : ''}`}>
            <header className="workspace-card-heading">
              <h2 id={titleId}>{named(t, record.offer)}</h2>
              <span className={'status client-booking-status ' + record.status.toLowerCase()}>{status(record.status)}</span>
            </header>
            <dl className="workspace-facts">
              <div className="workspace-fact-date"><dt>{t('Дата й час', 'Date and time')}</dt><dd><time dateTime={record.startAt}>{time(record.startAt, true)}</time></dd></div>
              <div><dt>{asProvider ? t('Клієнт', 'Client') : t('Юрист', 'Lawyer')}</dt><dd>{asProvider ? record.client.name : record.offer.lawyer.user.name}</dd></div>
              <div><dt>{t('Формат', 'Format')}</dt><dd>{fmt(record.format)}</dd></div>
              <div><dt>{t('Вартість', 'Price')}</dt><dd>{price(record.price)}</dd></div>
            </dl>
            {record.previousBookingId && <p>{t('Повторна консультація до запису', 'Follow-up to booking')} #{record.previousBookingId}</p>}
            {record.status === 'PENDING' && <p>{t('Підтвердження до', 'Confirmation by')} <time dateTime={record.expiresAt}>{time(record.expiresAt, true)}</time> · {t('Залишилось ', 'Time left ')}{remaining(record.expiresAt, t)}</p>}
            {record.status === 'CONFIRMED' && !record.meeting && <p className="feedback">{asProvider
              ? t('Додайте посилання або адресу зустрічі, щоб повідомити клієнта.', 'Add meeting details to notify the client.')
              : t('Юрист надішле посилання або адресу зустрічі пізніше.', 'The lawyer will send meeting details later.')}</p>}
            {record.meeting && <p>{record.format === 'online' ? <a className="workspace-action-link" href={record.meeting}>{t('Приєднатися до зустрічі', 'Join meeting')}</a> : record.meeting}</p>}
            {record.status === 'CONFIRMED' && asProvider && <details open={!record.meeting}>
              <summary>{t('Дані зустрічі', 'Meeting details')}</summary>
              <form className="stack details-body workspace-form" onSubmit={event => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                void bookingAction(`/bookings/${record.id}/meeting`, { meeting: data.get('meeting') });
              }}>
                <label>{record.format === 'online' ? t('Посилання на зустріч', 'Meeting link') : t('Адреса', 'Address')}<input name="meeting" defaultValue={record.meeting ?? (record.format === 'offline' ? record.officeAddress ?? '' : '')} required maxLength={500} /></label>
                <div><button className="primary" disabled={pending}>{t('Зберегти й повідомити клієнта', 'Save and notify client')}</button></div>
              </form>
            </details>}
            {record.status === 'COMPLETED' && !openRepeat && (asProvider
              ? <details><summary>{t('Запропонувати повторну консультацію', 'Propose a follow-up')}</summary>
                <form className="stack details-body workspace-form" onSubmit={event => chooseDuration(event, repeatPath)}>
                  <label>{t('Тривалість, хв', 'Duration, min')}<input name="duration" type="number" min={1} max={1440} defaultValue={45} required /></label>
                  <ConfirmationMeetingField booking={record} t={t} />
                  <div><button className="primary" disabled={pending}>{t('Визначити тривалість', 'Set duration')}</button></div>
                </form></details>
              : <button className="outline back" disabled={pending} onClick={() => bookingAction(repeatPath)}>{t('Запросити повторну консультацію', 'Request a follow-up')}</button>)}
            {openRepeat && <div className="booking-proposal stack">
              <strong>{t('Повторна консультація', 'Follow-up consultation')}</strong>
              {repeat.status === 'NEEDS_DURATION' && (asProvider
                ? <form className="stack workspace-form" onSubmit={event => chooseDuration(event, `${repeatPath}/${repeat.id}/duration`)}>
                  <label>{t('Тривалість, хв', 'Duration, min')}<input name="duration" type="number" min={1} max={1440} defaultValue={45} required /></label>
                  <div><button className="primary" disabled={pending}>{t('Визначити тривалість', 'Set duration')}</button></div>
                </form> : <p>{t('Юрист ще визначає тривалість.', 'The lawyer is setting the duration.')}</p>)}
              {repeat.duration && <p>{t('Тривалість', 'Duration')} {repeat.duration} {t('хв', 'min')}</p>}
              {repeat.status === 'NEEDS_SLOT' && (user?.id === repeat.initiatorId
                ? <div><button className="outline" onClick={() => chooseRepeat(record, repeat)}>{t('Обрати час повторної консультації', 'Choose follow-up time')}</button></div>
                : <p>{t('Ініціатор обирає доступний час.', 'The initiator is choosing a time.')}</p>)}
              {repeat.startAt && repeat.expiresAt && <div className="workspace-meta">
                <time dateTime={repeat.startAt}>{time(repeat.startAt, true)}</time>
                <span>{t('Відповідь до', 'Decision by')} <time dateTime={repeat.expiresAt}>{time(repeat.expiresAt, true)}</time></span>
              </div>}
              {repeat.status === 'PENDING' && user?.id !== repeat.initiatorId && <form className="stack workspace-form" onSubmit={event => {
                event.preventDefault();
                const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
                void bookingAction(`${repeatPath}/${repeat.id}/decision`, {
                  decision: submitter?.value || 'ACCEPTED', meeting: new FormData(event.currentTarget).get('meeting'),
                });
              }}>
                {asProvider && <ConfirmationMeetingField booking={record} t={t} />}
                <div className="actions">
                  <button className="primary" value="ACCEPTED" disabled={pending}>{t('Підтвердити повторну', 'Confirm follow-up')}</button>
                  <button className="outline" value="REJECTED" formNoValidate disabled={pending}>{t('Відхилити повторну', 'Decline follow-up')}</button>
                </div>
              </form>}
            </div>}
            {record.status === 'CONFIRMED' && proposal?.status === 'PENDING' && <div className="booking-proposal stack">
              <strong>{t('Запропоновано новий час', 'New time proposed')} <time dateTime={proposal.startAt}>{time(proposal.startAt, true)}</time></strong>
              <p>{t('Відповідь до', 'Decision by')} {time(proposal.expiresAt, true)}</p>
              {user?.id !== proposal.initiatorId && <div className="actions">
                <button className="primary" disabled={pending} onClick={() => decideMove(record.id, proposal, 'ACCEPTED')}>{t('Погодити перенесення', 'Accept new time')}</button>
                <button className="outline" disabled={pending} onClick={() => decideMove(record.id, proposal, 'REJECTED')}>{t('Відхилити перенесення', 'Decline new time')}</button>
              </div>}
            </div>}
            {canChange && <div className="actions workspace-record-actions">
              {proposal?.status !== 'PENDING' && <button className="outline" onClick={() => {
                setMoving(record); setOffer({ ...record.offer, price: record.price, format: record.format,
                  duration: (Date.parse(record.endAt) - Date.parse(record.startAt)) / 60000 });
                setDate(calendarDate(1)); setSelectedTime(''); setTimes(null); go('reschedule');
              }}>{t('Перенести', 'Reschedule')}</button>}
              {cancelId === record.id ? <div className="stack workspace-cancel-confirm">
                <p>{t('Скасувати консультацію? Після цього час стане доступним для нового запису.', 'Cancel this consultation? Its time will be available for booking again.')}</p>
                <div className="actions"><button className="danger" disabled={pending} onClick={() => cancel(record.id)}>{t('Так, скасувати запис', 'Yes, cancel booking')}</button>
                  <button className="quiet" onClick={() => setCancelId(null)}>{t('Залишити запис', 'Keep booking')}</button></div>
              </div> : <button className="quiet" onClick={() => setCancelId(record.id)}>{t('Скасувати запис', 'Cancel booking')}</button>}
            </div>}
            {record.status === 'PENDING' && asProvider && <form className="stack workspace-form workspace-record-actions" onSubmit={event => decide(event, record)}>
              <p>{t('Після підтвердження вкажіть посилання або адресу зустрічі.', 'After confirming, enter the meeting link or address.')}</p>
              <div className="actions"><button className="primary" value="CONFIRMED" disabled={pending}>{t('Підтвердити', 'Confirm')}</button>
                <button className="outline" value="REJECTED" formNoValidate disabled={pending}>{t('Відхилити', 'Decline')}</button></div>
            </form>}
          </article>;
          return isClient
            ? <BookingDetailsDialog key={record.id} titleId={titleId} closeLabel={t('Закрити', 'Close')} onClose={() => {
              setError('');
              setHighlighted(null); setMessage('');
              setCancelId(null);
            }}>
              {error && <p className="error client-booking-dialog-error" role="alert">{errorText(error)}</p>}
              {details}
            </BookingDetailsDialog>
            : <div className="account-booking-item" role="listitem" key={record.id}>{details}</div>;
          })}</div> : !isClient && <p className="panel">{queue !== 'all' || clientSearch ? t('Заявок за цими умовами не знайдено.', 'No matching requests.') : t('Заявок поки немає.', 'There are no requests yet.')}</p>}
          </>}
        {!isClient && <button type="button" className="outline back" onClick={refreshBookings}>{t('Оновити список', 'Refresh list')}</button>}
      </section>}
      </Suspense>
    </main>
    {page === 'home' ? <HomeFooter t={t} hasAreas={!!homeDirectory?.categories.length}
      openCatalog={() => searchCatalog({})} joinLawyers={joinLawyers} openHelp={() => go('help')} /> :
      !clientCalendarPage && !schedulePage && <footer className="site-footer"><div className="shell footer"><strong>ConsultSlot</strong><span>{t('Запис на юридичні консультації', 'Book legal consultations')}</span></div></footer>}
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
