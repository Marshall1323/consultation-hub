import type { Translate } from './workspace';

export function Help({ t }: { t: Translate }) {
  const sections: { id: string; title: string; topics: [string, string[]][] }[] = [
    {
      id: 'visitor', title: t('Відвідувачам', 'Visitors'),
      topics: [
        [t('Знайти юриста', 'Find a lawyer'), [
          t('Відкрийте «Каталог юристів». Введіть ім’я, назву послуги або напрям права. За потреби уточніть напрям, послугу й формат консультації.', 'Open Lawyer directory. Enter a name, a service or a practice area. Narrow the results by practice area, service and consultation format.'),
          t('Відкрийте профіль юриста, щоб переглянути спеціалізацію, досвід, послуги, формати, ціни й тривалість консультацій.', 'Open a lawyer’s profile to see their specialization, experience, services, formats, prices and consultation lengths.'),
        ]],
        [t('Створити обліковий запис', 'Create an account'), [
          t('Натисніть «Увійти» і перейдіть до реєстрації. Заповніть ім’я, електронну пошту й пароль.', 'Select Sign in and switch to registration. Enter your name, email and password.'),
          t('Після реєстрації оберіть «Клієнт», щоб записуватися на консультації, або «Юрист», щоб перейти до заявки на статус юриста.', 'After registering, choose Client to book consultations or Lawyer to apply for lawyer status.'),
        ]],
      ],
    },
    {
      id: 'client', title: t('Клієнтам', 'Clients'),
      topics: [
        [t('Записатися на консультацію', 'Book a consultation'), [
          t('Увійдіть, відкрийте профіль юриста й оберіть потрібну послугу та формат. Перевірте вартість і тривалість.', 'Sign in, open the lawyer’s profile and select a service and format. Check the price and duration.'),
          t('Оберіть дату й вільний час. На екрані «Перевірте заявку» звірте дані й натисніть «Подати заявку».', 'Choose a date and an available time. On the Review your request screen, verify the details and select Submit request.'),
          t('Відкрийте «Календар записів» у шапці або «Мої записи» в меню профілю. Натисніть на консультацію, щоб побачити її статус і деталі. Після підтвердження там можна переглянути адресу очної зустрічі або посилання на онлайн-зустріч, коли юрист його додасть.', 'Open Booking calendar in the header or My bookings in the profile menu. Select an appointment to see its status and details. After confirmation, check there for the in-person address or the online meeting link once the lawyer adds it.'),
        ]],
        [t('Перенести або скасувати запис', 'Reschedule or cancel a booking'), [
          t('Відкрийте підтверджений запис у «Мої записи». Запропонувати перенесення або скасувати запис можна щонайменше за 12 годин до початку.', 'Open a confirmed booking in My bookings. You can propose a new time or cancel at least 12 hours before the appointment.'),
          t('Для перенесення натисніть «Перенести», оберіть новий час і надішліть пропозицію. Початковий час діє, доки інша сторона не погодить зміни.', 'For a reschedule, select Reschedule, choose a new time and send the proposal. The original booking stays in place until the other participant accepts the change.'),
          t('Для скасування натисніть «Скасувати запис» і підтвердьте дію. Результат видно в деталях запису.', 'To cancel, select Cancel booking and confirm. The result appears in the booking details.'),
        ]],
        [t('Запросити повторну консультацію', 'Request a follow-up'), [
          t('У «Мої записи» відкрийте завершену консультацію й натисніть «Запросити повторну консультацію». Юрист визначить її тривалість.', 'In My bookings, open a completed appointment and select Request a follow-up. The lawyer will set the duration.'),
          t('Коли тривалість визначено, відкрийте той самий запис, натисніть «Обрати час повторної консультації» й надішліть пропозицію. Відповідь юриста з’явиться в деталях запису.', 'Once the duration is set, open the same booking, select Choose follow-up time and send the proposal. The lawyer’s decision appears in the booking details.'),
        ]],
      ],
    },
    {
      id: 'lawyer', title: t('Юристам', 'Lawyers'),
      topics: [
        [t('Подати заявку на статус юриста', 'Apply for lawyer status'), [
          t('Після реєстрації оберіть «Юрист» або відкрийте «Стати юристом» з облікового запису клієнта.', 'Choose Lawyer after registering or open Become a lawyer from your client account.'),
          t('Вкажіть напрям, спеціалізацію, кваліфікацію, досвід, опис практики та формати консультацій. Якщо приймаєте очно, вкажіть адресу.', 'Enter your practice area, specialization, qualifications, experience, practice description and consultation formats. If you meet in person, enter the address.'),
          t('Натисніть «Подати на розгляд». На сторінці заявки можна перевірити її статус і коментар до рішення.', 'Select Submit for review. Check the application page for its status and decision note.'),
        ]],
        [t('Додати послуги й години прийому', 'Add services and working hours'), [
          t('Після схвалення відкрийте «Профіль і послуги» → «Мої послуги». Натисніть «Додати з каталогу», оберіть послугу й задайте вартість, тривалість і формати. Якщо послуги в каталозі немає, натисніть «Запропонувати послугу».', 'After approval, open Profile and services → My services. Select Add from catalog, choose a service and set its price, duration and formats. If the service is missing, select Propose a service.'),
          t('У розділі «Графік» натисніть «Додати інтервал». Вкажіть день тижня, початок і кінець прийому та крок запису. За потреби додайте перерви й натисніть «Зберегти години».', 'In Schedule, select Add working interval. Specify the weekday, opening and closing times, and booking step. Add breaks if needed and select Save hours.'),
          t('Для вихідного або змін на конкретну дату натисніть «Додати виняток». Збережений виняток з’явиться в графіку.', 'For a day off or changes on a particular date, select Add exception. The saved exception appears in the schedule.'),
        ]],
        [t('Опрацювати заявку на консультацію', 'Review a consultation request'), [
          t('Відкрийте «Заявки» й знайдіть запис у списку або календарі. Перевірте дані клієнта, послугу, формат і час.', 'Open Requests and find the booking in the list or calendar. Review the client, service, format and time.'),
          t('Щоб підтвердити онлайн-запис, введіть окреме HTTPS-посилання на зустріч. Для очної консультації перевірте адресу прийому або введіть її, якщо поле порожнє. Натисніть «Підтвердити». Щоб відмовити, натисніть «Відхилити».', 'To confirm an online booking, enter a separate HTTPS meeting link. For an in-person appointment, check the office address or enter it if the field is empty. Select Confirm. To decline the request, select Decline.'),
          t('Щоб змінити посилання або адресу в підтвердженому записі, відкрийте «Дані зустрічі», внесіть зміни й натисніть «Зберегти дані зустрічі».', 'To change the link or address for a confirmed booking, open Meeting details, update the information and select Save meeting details.'),
        ]],
      ],
    },
    {
      id: 'admin', title: t('Адміністраторам', 'Administrators'),
      topics: [
        [t('Розглянути заявки юристів і послуг', 'Review lawyer and service applications'), [
          t('Відкрийте «Адміністрування» → «Модерація» й оберіть «Заявки на статус юриста» або «Заявки на послуги».', 'Open Administration → Review queue and choose Lawyer applications or Service applications.'),
          t('Перевірте дані заявки. За потреби заповніть «Коментар до рішення» й натисніть «Схвалити» або «Відхилити».', 'Review the application. Add a decision note if needed, then select Approve or Reject.'),
        ]],
        [t('Вести довідник юридичних напрямів', 'Manage the practice area directory'), [
          t('Відкрийте «Адміністрування» → «Напрями». Натисніть «Новий напрям» або відкрийте наявний напрям для редагування.', 'Open Administration → Practice areas. Select New practice area or open an existing one for editing.'),
          t('Вкажіть назву, налаштуйте активність напряму й збережіть зміни. Результат можна перевірити в переліку напрямів.', 'Enter the name, set whether the practice area is active and save. Check the result in the practice area list.'),
        ]],
        [t('Перевірити облікові записи, записи й розклади', 'Check accounts, bookings and schedules'), [
          t('У вкладці «Акаунти» знайдіть користувача, перевірте його роль і стан. За потреби заблокуйте або розблокуйте обліковий запис і підтвердьте дію.', 'In Accounts, find the user and verify their role and status. Block or unblock the account if needed and confirm.'),
          t('У вкладці «Записи й розклади» відкрийте «Консультації» або «Розклади й послуги», щоб перевірити відомості щодо конкретного запису або графіка юриста.', 'In Bookings and schedules, open Consultations or Schedules and services to look up a booking or a lawyer’s working hours.'),
        ]],
      ],
    },
  ];

  return <div className="stack workspace-page">
    <div className="page-head">
      <h1>{t('Допомога', 'Help')}</h1>
      <p>{t('Покрокові інструкції з роботи в ConsultSlot.', 'Step-by-step instructions for ConsultSlot.')}</p>
    </div>
    {sections.map(({ id, title, topics }) => <section key={id} id={id} className="panel stack help-section" aria-labelledby={id + '-title'}>
      <h2 id={id + '-title'}>{title}</h2>
      {topics.map(([topic, steps]) => <details key={topic}>
        <summary>{topic}</summary>
        <ol>{steps.map(step => <li key={step}>{step}</li>)}</ol>
      </details>)}
    </section>)}
  </div>;
}
