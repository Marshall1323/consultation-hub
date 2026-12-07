import type { FormEvent, MouseEvent } from 'react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { localized } from './directory-labels';
import { Avatar } from './avatar';
import type { Category, Translate } from './workspace';
import './home.css';

export type HomeSearch = { query?: string; area?: string; service?: string; format?: string };
type ServiceName = { name: string; nameEn: string };
type DirectoryProfile = {
  id: number; user: { name: string; avatarUrl?: string | null }; specialization: string; specializationEn: string; years: number;
  offers: (ServiceName & { price: string; format: string; service?: { category: Category } })[];
};
export type HomeDirectory = { page: number; pageSize: number; total: number; lawyers: DirectoryProfile[]; categories: Category[]; services: ServiceName[] };
type HomeProps = {
  t: Translate;
  categories: Category[];
  services: ServiceName[];
  lawyers: DirectoryProfile[] | null;
  featured: DirectoryProfile[];
  pagination: Pick<HomeDirectory, 'page' | 'pageSize' | 'total'> | null;
  loading: boolean;
  unavailable: boolean;
  retry: () => void;
  search: (filters: HomeSearch) => void;
  changePage: (target: number) => void;
  openProfile: (id: number) => void;
  joinLawyers: () => void;
  isLawyer: boolean;
};

const Arrow = () => <span className="arrow-right" aria-hidden="true" />;

export function LawyerPagination({ currentPage, pageCount, changePage, t }: {
  currentPage: number; pageCount: number; changePage: (page: number) => void; t: Translate;
}) {
  if (pageCount < 2) return null;
  const displayedPages = [...new Set([1, currentPage - 1, currentPage, currentPage + 1, pageCount])]
    .filter(page => page >= 1 && page <= pageCount).sort((a, b) => a - b);
  return <nav className="landing-pagination" aria-label={t('Сторінки юристів', 'Lawyer pages')}>
    <button type="button" className="outline" disabled={currentPage === 1}
      onClick={() => changePage(currentPage - 1)}>{t('Назад', 'Previous')}</button>
    {displayedPages.map((target, index) => <span className="landing-pagination-item" key={target}>
      {index > 0 && target - displayedPages[index - 1] > 1 && <span aria-hidden="true">…</span>}
      <button type="button" className="outline" aria-current={target === currentPage ? 'page' : undefined}
        aria-label={t('Сторінка', 'Page') + ' ' + target} onClick={() => changePage(target)}>{target}</button>
    </span>)}
    <button type="button" className="outline" disabled={currentPage === pageCount}
      onClick={() => changePage(currentPage + 1)}>{t('Далі', 'Next')}</button>
  </nav>;
}

const smoothHomeScroll = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';

export function scrollToHomeTop(behavior: ScrollBehavior = smoothHomeScroll()) {
  window.scrollTo({ top: 0, behavior });
}

function revealHomeSection(hash: string, animate: boolean) {
  const target = document.getElementById(hash.slice(1));
  if (!target) return;
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  target.focus({ preventScroll: true });
  const behavior = animate ? smoothHomeScroll() : 'instant';
  if (hash === '#site-top') scrollToHomeTop(behavior);
  else target.scrollIntoView({ behavior });
}

function scrollToHomeSection(event: MouseEvent<HTMLAnchorElement>) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const hash = event.currentTarget.hash;
  if (!document.getElementById(hash.slice(1))) return;
  event.preventDefault();
  if (window.location.hash !== hash) window.history.pushState(null, '', hash);
  revealHomeSection(hash, true);
}

function LawyerCard({ lawyer, t, price, experience, onOpen }: {
  lawyer: DirectoryProfile; t: Translate; price: Intl.NumberFormat; experience: Intl.NumberFormat; onOpen: () => void;
}) {
  const lowestOffer = lawyer.offers.reduce<DirectoryProfile['offers'][number] | undefined>(
    (lowest, offer) => !lowest || Number(offer.price) < Number(lowest.price) ? offer : lowest, undefined);
  const formats = [...new Set(lawyer.offers.map(offer => offer.format))];
  return <article className="landing-lawyer">
    <header className="landing-lawyer-header">
      <Avatar url={lawyer.user.avatarUrl} />
      <div>
        <h3>{lawyer.user.name}</h3>
        <p>{t(lawyer.specialization, lawyer.specializationEn)}</p>
      </div>
    </header>
    <p className="landing-lawyer-experience">{t('Досвід', 'Experience')} · {experience.format(lawyer.years)}</p>
    <div className="landing-lawyer-service">
      {lowestOffer && <p>{t(lowestOffer.name, lowestOffer.nameEn)}</p>}
      <ul aria-label={t('Формати консультації', 'Consultation formats')}>
        {formats.map(format => <li key={format}>{format === 'online' ? t('Онлайн', 'Online') : t('Очно', 'In person')}</li>)}
      </ul>
    </div>
    <div className="landing-lawyer-footer">
      {lowestOffer && <p><span>{t('від', 'from')}</span> <strong>{price.format(Number(lowestOffer.price))}</strong></p>}
      <button type="button" className="quiet landing-profile-link" onClick={onOpen}>
        {t('Профіль', 'View profile')}<span className="visually-hidden">{' '}{lawyer.user.name}</span><Arrow />
      </button>
    </div>
  </article>;
}

export function Home({ t, categories, services, lawyers, featured, pagination, loading, unavailable, retry, search, changePage, openProfile, joinLawyers, isLawyer }: HomeProps) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    search({
      query: String(values.get('query') ?? '').trim(),
      area: String(values.get('area') ?? ''),
      service: String(values.get('service') ?? ''),
      format: String(values.get('format') ?? ''),
    });
  }

  const locale = t('uk-UA', 'en-GB');
  const price = new Intl.NumberFormat(locale, { style: 'currency', currency: 'UAH', maximumFractionDigits: 2, minimumFractionDigits: 0 });
  const experience = new Intl.NumberFormat(locale, { style: 'unit', unit: 'year', unitDisplay: 'long' });
  const profiles = lawyers ?? [];
  const currentPage = pagination?.page ?? 1;
  const pageCount = pagination ? Math.ceil(pagination.total / pagination.pageSize) : 0;
  const directoryHeading = useRef<HTMLHeadingElement>(null);
  const previousPage = useRef(currentPage);
  const initialAboutLink = useRef(window.location.hash === '#about-service');
  const directoryReady = lawyers !== null || unavailable;
  useLayoutEffect(() => {
    if (!initialAboutLink.current) return;
    initialAboutLink.current = !directoryReady;
    if (window.location.hash === '#about-service') revealHomeSection('#about-service', false);
  }, [directoryReady]);
  useEffect(() => {
    if (previousPage.current !== currentPage) {
      directoryHeading.current?.focus({ preventScroll: true });
      directoryHeading.current?.scrollIntoView();
      previousPage.current = currentPage;
    }
  }, [currentPage]);
  const card = (lawyer: DirectoryProfile) => <LawyerCard key={lawyer.id} lawyer={lawyer} t={t} price={price} experience={experience} onOpen={() => openProfile(lawyer.id)} />;

  const benefits = [
    [t('Вартість відома до запису', 'See the price upfront'), t('Порівняйте ціни на послуги в профілях юристів.', 'Compare service prices in lawyer profiles.')],
    [t('Онлайн або очно', 'Online or in person'), t('Оберіть формат, у якому вам зручно спілкуватися.', 'Choose the format that works for you.')],
    [t('Час обираєте ви', 'Choose your own time'), t('Перегляньте вільні години для потрібної послуги.', 'Check available times for the service you need.')],
  ];
  const steps = [
    [t('Знайдіть юриста', 'Find a lawyer'), t('Скористайтеся пошуком за ім’ям, напрямом права або послугою. Порівняйте профілі й вартість консультацій.', 'Search by name, practice area or service. Compare profiles and consultation prices.')],
    [t('Оберіть час', 'Choose a time'), t('Відкрийте профіль, оберіть послугу й формат. Увійдіть у кабінет, щоб побачити вільні години.', 'Open a profile, pick a service and format, then sign in to see available times.')],
    [t('Перевірте й надішліть заявку', 'Review and submit your request'), t('Перевірте дані запису. Коли юрист підтвердить зустріч, у кабінеті з’явиться адреса або посилання.', 'Review the booking details. When the lawyer confirms, you’ll find the address or meeting link in your account.')],
  ];
  const capabilities = [
    [t('Календар консультацій', 'Consultation calendar'), t('Переглядайте свої записи на день, тиждень або місяць. У деталях запису є час, формат і статус.', 'See your bookings by day, week or month. Open a booking to check its time, format and status.')],
    [t('Сповіщення про зміни', 'Booking notifications'), t('Отримуйте сповіщення в кабінеті, коли юрист розгляне заявку або зміниться статус запису.', 'Get notified in your account when the lawyer reviews your request or the booking status changes.')],
    [t('Перенесення зустрічі', 'Rescheduling'), t('Запропонуйте інший час у кабінеті. Новий час набуде чинності після погодження іншою стороною.', 'Propose another time in your account. The booking changes once the other participant accepts.')],
    [t('Повторна консультація', 'Follow-up consultations'), t('Після завершення зустрічі можна надіслати запит на повторну консультацію з тим самим юристом.', 'Once a meeting is over, you can request a follow-up with the same lawyer.')],
  ];
  const questions = [
    [t('Де дізнатися вартість консультації?', 'Where can I see the consultation price?'), t('Юрист зазначає ціну окремо для кожної послуги й формату. Вона доступна в профілі та на екрані перевірки заявки.', 'The lawyer sets the price for each service and format. You can see it on the profile and when reviewing your request.')],
    [t('Чи потрібно створювати акаунт?', 'Do I need to create an account?'), t('Каталог і профілі відкриті для всіх. Увійдіть або зареєструйтеся, коли будете готові обрати час і надіслати заявку.', 'You can browse the directory and profiles without an account. Sign in or register when you’re ready to choose a time and send a request.')],
    [t('Коли запис вважається підтвердженим?', 'When is my booking confirmed?'), t('Спочатку заявка очікує відповіді юриста. Перевірити її статус можна в розділі «Мої записи».', 'Your request initially awaits the lawyer’s response. You can check its status in My bookings.')],
    [t('Де знайти адресу або посилання на зустріч?', 'Where do I find the address or meeting link?'), t('Після підтвердження відкрийте запис у кабінеті. Юрист додає адресу очної зустрічі або посилання на онлайн-консультацію.', 'After confirmation, open the booking in your account. The lawyer adds an address or a link to the online meeting.')],
    [t('Чи можна перенести або скасувати запис?', 'Can I reschedule or cancel a booking?'), t('Підтверджений запис можна скасувати або запропонувати перенесення щонайменше за 12 годин до початку. Перенесення має погодити інша сторона.', 'You can cancel a confirmed booking or propose a new time at least 12 hours before it starts. The other participant must accept a new time.')],
    [t('Як юристу з’явитися в каталозі?', 'How can a lawyer join the directory?'), t('Подайте заявку в кабінеті. Після схвалення налаштуйте профіль, опублікуйте послуги та додайте години прийому.', 'Apply through your account. Once approved, complete your profile, list your services and set your working hours.')],
  ];

  return <div className="public-home">
    <section className="landing-masthead" aria-labelledby="home-title">
      <div className="shell landing-hero">
        <div className="landing-hero-copy">
          <h1 id="home-title">{t('Юридична консультація', 'Legal advice')}{' '}<span>{t('у зручний час', 'on your schedule')}</span></h1>
          <p>{t('Знайдіть юриста для вашого питання, порівняйте послуги й запишіться на онлайн або очну консультацію.', 'Find a lawyer for your situation, compare services and book an online or in-person consultation.')}</p>
          <a className="landing-cta" href="#find-lawyer" onClick={scrollToHomeSection}>{t('Знайти юриста', 'Find a lawyer')}<Arrow /></a>
        </div>
        {featured.length > 0 && <div className="landing-hero-profiles" role="group" aria-labelledby="home-featured">
          <h2 className="visually-hidden" id="home-featured">{t('Юристи в каталозі', 'Lawyers in the directory')}</h2>
          {featured.map(card)}
        </div>}
      </div>
      <ul className="shell landing-benefits">
        {benefits.map(([title, description]) => <li key={title}><strong>{title}</strong><p>{description}</p></li>)}
      </ul>
    </section>

    <div className="landing-discovery">
      <section id="find-lawyer" tabIndex={-1} className="shell landing-section landing-find" aria-labelledby="home-find-title">
        <h2 id="home-find-title">{t('Пошук юриста', 'Find a lawyer')}</h2>
        <form className="panel landing-search" role="search" onSubmit={submit} aria-labelledby="home-find-title">
          <label htmlFor="home-query">{t('Ім’я, послуга або напрям', 'Name, service or practice area')}
            <input id="home-query" name="query" type="search" placeholder={t('Наприклад, перевірка договору', 'For example, contract review')} />
          </label>
          <label>{t('Напрям', 'Practice area')}<select name="area">
            <option value="">{t('Усі напрями', 'All areas')}</option>
            {categories.map(item => <option key={item.id} value={item.id}>{localized(t, item)}</option>)}
          </select></label>
          <label>{t('Послуга', 'Service')}<select name="service">
            <option value="">{t('Усі послуги', 'All services')}</option>
            {services.map(item => <option key={item.name} value={item.name}>{localized(t, item)}</option>)}
          </select></label>
          <label>{t('Формат', 'Format')}<select name="format">
            <option value="">{t('Будь-який', 'Any format')}</option>
            <option value="online">{t('Онлайн', 'Online')}</option>
            <option value="offline">{t('Очно', 'In person')}</option>
          </select></label>
          <button className="primary">{t('Показати результати', 'Show results')}<Arrow /></button>
        </form>
      </section>

      {categories.length > 0 && <section id="practice-areas" className="shell landing-section" aria-labelledby="home-areas">
        <h2 id="home-areas">{t('З чим допомагаємо', 'What we can help with')}</h2>
        <ul className="landing-areas">
          {categories.map(item => <li key={item.id}><button type="button" onClick={() => search({ area: String(item.id) })}>
            <span>{localized(t, item)}</span><Arrow />
          </button></li>)}
        </ul>
      </section>}
    </div>

    <section className="shell landing-section" aria-labelledby="home-directory-title">
      <header className="landing-section-head">
        <h2 id="home-directory-title" ref={directoryHeading} tabIndex={-1}>{t('Наші юристи', 'Our lawyers')}</h2>
        <button type="button" className="quiet landing-text-link" onClick={() => search({})}>
          {t('Усі юристи', 'All lawyers')}<Arrow />
        </button>
      </header>
      {unavailable && <div className="panel actions"><p role="alert">{t('Не вдалося завантажити каталог юристів.', 'The directory could not be loaded.')}</p><button className="outline" type="button" onClick={retry}>{t('Спробувати ще раз', 'Try again')}</button></div>}
      {!lawyers ? !unavailable && <p className="panel" role="status">{t('Завантажуємо профілі…', 'Loading profiles…')}</p>
        : !profiles.length ? <p className="panel">{t('Поки немає юристів, доступних для запису.', 'No lawyers are currently available to book.')}</p>
        : <div className="landing-directory" aria-busy={loading}>{profiles.map(card)}</div>}
      <LawyerPagination currentPage={currentPage} pageCount={pageCount} changePage={changePage} t={t} />
    </section>

    <section id="about-service" tabIndex={-1} className="landing-band" aria-labelledby="home-about-title">
      <div className="shell landing-section">
        <h2 id="home-about-title">{t('Як працює ConsultSlot', 'How ConsultSlot works')}</h2>
        <ol className="landing-steps">
          {steps.map(([title, description], index) => <li key={title}>
            <span className="landing-step-number" aria-hidden="true">{index + 1}</span><h3>{title}</h3><p>{description}</p>
          </li>)}
        </ol>
      </div>
    </section>

    <section id="capabilities" className="shell landing-section landing-capabilities" aria-labelledby="home-capabilities">
      <h2 id="home-capabilities">{t('Можливості ConsultSlot', 'What you can do with ConsultSlot')}</h2>
      <div>{capabilities.map(([title, description]) => <article key={title}><h3>{title}</h3><p>{description}</p></article>)}</div>
    </section>

    <section id="faq" className="shell landing-section landing-faq" aria-labelledby="home-faq">
      <h2 id="home-faq">{t('Часті запитання', 'Frequently asked questions')}</h2>
      <div className="landing-faq-list">
        {[0, 1].map(column => <div key={column}>
          {questions.filter((_, index) => index % 2 === column)
            .map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
        </div>)}
      </div>
    </section>

    <section id="for-lawyers" className="shell landing-join" aria-labelledby="home-join-title">
      <div>
        <h2 id="home-join-title">{t('Консультуєте клієнтів?', 'Do you advise clients?')}</h2>
        <p>{t('Долучайтеся до ConsultSlot, щоб публікувати послуги, керувати графіком і приймати заявки на консультації.', 'Join ConsultSlot to publish your services, manage your hours and receive consultation requests.')}</p>
      </div>
      <div><button type="button" className="landing-cta" onClick={joinLawyers}>{isLawyer
        ? t('До кабінету юриста', 'Lawyer workspace')
        : t('Долучитися як юрист', 'Join as a lawyer')}<Arrow /></button></div>
    </section>
  </div>;
}

export function HomeFooter({ t, hasAreas, openCatalog, joinLawyers, openHelp }: {
  t: Translate; hasAreas: boolean; openCatalog: () => void; joinLawyers: () => void; openHelp: () => void;
}) {
  return <footer className="landing-footer">
    <div className="shell landing-footer-grid">
      <div className="landing-footer-brand">
        <a href="#site-top" onClick={scrollToHomeSection}><span className="brand-mark" aria-hidden="true" />ConsultSlot</a>
        <p>{t('Юридичні консультації онлайн і очно. Оберіть юриста, послугу й зручний час.', 'Online and in-person legal consultations. Choose a lawyer, a service and a time that suits you.')}</p>
      </div>
      <nav aria-label={t('Для клієнтів', 'For clients')}>
        <h2>{t('Клієнтам', 'For clients')}</h2>
        <a href="#find-lawyer" onClick={scrollToHomeSection}>{t('Пошук юриста', 'Find a lawyer')}</a>
        <a href="/lawyers" onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          openCatalog();
        }}>{t('Каталог юристів', 'Lawyer directory')}</a>
        <a href="#about-service" onClick={scrollToHomeSection}>{t('Етапи запису', 'Booking steps')}</a>
        {hasAreas && <a href="#practice-areas" onClick={scrollToHomeSection}>{t('Напрями права', 'Practice areas')}</a>}
      </nav>
      <nav aria-label={t('Про консультації', 'About consultations')}>
        <h2>{t('Консультації', 'Consultations')}</h2>
        <a href="#capabilities" onClick={scrollToHomeSection}>{t('Можливості платформи', 'Platform features')}</a>
        <a href="#faq" onClick={scrollToHomeSection}>{t('Часті запитання', 'Frequently asked questions')}</a>
        <a href="/help" onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          openHelp();
        }}>{t('Допомога', 'Help')}</a>
      </nav>
      <nav aria-label={t('Для юристів', 'For lawyers')}>
        <h2>{t('Юристам', 'For lawyers')}</h2>
        <button className="landing-footer-action" type="button" onClick={joinLawyers}>
          {t('Долучитися до ConsultSlot', 'Join ConsultSlot')}
        </button>
      </nav>
    </div>
    <div className="shell landing-footer-bottom">
      <span>© {new Date().getFullYear()} ConsultSlot</span>
      <a href="#site-top" onClick={scrollToHomeSection}>{t('До початку сторінки', 'Back to top')}</a>
    </div>
  </footer>;
}
