import { formatTokenCount } from './change-count';
const uk = {
	// spec/bots#cases, spec/bots#case-page
	'Asked for approval': 'Просить дозволу',
	'Asks to post a message': 'Просить надіслати повідомлення',
	'Asks to start a task': 'Просить запустити задачу',
	Trust: 'Довіра',
	'Each action': 'Кожна дія',
	'Start tasks': 'Запускати задачі',
	'Write to running tasks': 'Писати в активні задачі',
	'Post to Slack channels': 'Писати в канали Slack',
	'Send direct messages': 'Писати особисті повідомлення',
	'Not allowed': 'Заборонено',
	'Asks first': 'Спершу питає',
	'Without asking': 'Без запиту',
	'Tasks a day': 'Задач на день',
	'Messages a day': 'Повідомлень на день',
	'Without asking today: {n}': 'Сьогодні без запиту: {n}',
	'Daily limits': 'Денні ліміти',
	'After the limit triggers ask first. Three failures in a row pause a trigger.':
		'Після ліміту тригери спершу питають. Три помилки поспіль призупиняють тригер.',
	'Earned trust': 'Заслужена довіра',
	'You sent the last {n} messages without changes.': 'Останні {n} повідомлень надіслано без змін.',
	'Stop asking': 'Не питати',
	'Post without asking?': 'Надсилати без запиту?',
	'“{trigger}” will send its messages at once. Triggers set to ask keep asking, and the daily limit still applies.':
		'«{trigger}» надсилатиме повідомлення одразу. Тригери, що питають, питатимуть і далі, денний ліміт діє.',
	'A trigger that asks keeps asking.': 'Тригер, який питає, питатиме й далі.',
	'For Brigadir’s triggers. What you ask for in a chat follows Settings.':
		'Для тригерів Бригадира. Прохання в чаті виконуються за Налаштуваннями.',
	'Not allowed on the Trust tab.': 'Заборонено на вкладці «Довіра».',
	'Asks first because of the Trust tab.': 'Спершу питає: так задано на вкладці «Довіра».',
	'Open Trust': 'Відкрити «Довіру»',
	'Stopped after failures': 'Зупинено через помилки',
	'Three runs in a row failed, so the trigger is paused. Its runs show the errors.':
		'Три запуски поспіль завершилися помилкою, тож тригер на паузі. Помилки видно в його запусках.',
	'Keep paused': 'Залишити на паузі',
	'The bot reached its daily limit.': 'Бот вичерпав денний ліміт.',
	'The bot’s Trust tab says to ask first.': 'Вкладка «Довіра» велить спершу питати.',
	'Stop all bots': 'Зупинити всіх ботів',
	'Resume bots': 'Відновити ботів',
	'Could not change every bot.': 'Не вдалося змінити всіх ботів.',
	'{bot} may not do this.': '{bot} не має на це дозволу.',
	'While you were away': 'Поки тебе не було',
	'Not right': 'Не так',
	'Delete message': 'Видалити повідомлення',
	'Deleted from Slack': 'Видалено зі Slack',
	'Could not delete the message.': 'Не вдалося видалити повідомлення.',
	'What should be different?': 'Що має бути інакше?',
	'Rule for this trigger': 'Правило для цього тригера',
	'Propose a rule': 'Запропонувати правило',
	'Save rule': 'Зберегти правило',
	'Could not propose a rule.': 'Не вдалося запропонувати правило.',
	'Could not save the rule.': 'Не вдалося зберегти правило.',
	'Could not change the rule.': 'Не вдалося змінити правило.',
	'Your rules': 'Твої правила',
	'Finished a task': 'Завершив задачу',
	'Tried the task again': 'Спробував задачу ще раз',
	'No answer in time': 'Без відповіді вчасно',
	'Waits for your answer until {time}.': 'Чекає на твою відповідь до {time}.',
	'What went wrong': 'Що пішло не так',
	'Tried twice.': 'Дві спроби.',
	'Would run': 'Спрацював би',
	'On past events': 'На минулих подіях',
	'would run {n} of {count}': 'спрацював би {n} із {count}',
	'No events like this were heard yet.': 'Таких подій ще не було.',
	'Asks you first': 'Спершу питає тебе',
	'Not allowed in Trust': 'Заборонено в «Довірі»',
	'Bots are talking': 'Боти спілкуються',
	Cases: 'Справи',
	'Earlier messages': 'Попередні повідомлення',
	'Edit text': 'Змінити текст',
	'Edited (message)': 'Змінено',
	'Filter cases': 'Фільтр справ',
	'Has a question': 'Має запитання',
	'Heard: {event}': 'Подія: {event}',
	'How it got here': 'Чому саме так',
	'Message text': 'Текст повідомлення',
	'Missed run': 'Пропущений запуск',
	'Next case': 'Наступна справа',
	'Prepared a task': 'Підготував задачу',
	'Previous case': 'Попередня справа',
	'Restore the original': 'Повернути початковий текст',
	'Sent as written': 'Надіслано без змін',
	'Sent message': 'Надіслане повідомлення',
	'Sent without changes: {n} of {total}': 'Без змін: {n} із {total}',
	'Show in the list': 'Показувати у списку',
	'Stopped for your approval': 'Чекає твого дозволу',
	'The bot asks': 'Бот питає',
	'This trigger asks before posting.': 'Цей тригер питає перед надсиланням.',
	'This trigger asks before starting a task.': 'Цей тригер питає перед запуском задачі.',
	'in a thread': 'у треді',
	'What the bot wants to do': 'Що бот хоче зробити',
	'Wrote a message': 'Написав повідомлення',
	// spec/bots#passed-over
	'A bot’s pull request': 'PR від бота',
	'Another author': 'Інший автор',
	'Another branch': 'Інша гілка',
	'Another label': 'Інша мітка',
	'A bot’s issue': 'Issue від бота',
	Labels: 'Мітки',
	'Add label': 'Додати мітку',
	Issues: 'Issues',
	'Issue opened': 'Issue відкрито',
	'Issue labeled': 'Issue отримав мітку',
	'Another list': 'Інший список',
	'Another project': 'Інший проєкт',
	'Another repo': 'Інший репозиторій',
	'Another tag': 'Інший тег',
	'Not from a Brigadir task': 'Не із задачі Бригадира',
	'Passed over': 'Пропущені події',
	'Started by another bot': 'Запустив інший бот',
	// spec/pull-requests-and-ci#pr-queue
	'A bot reads new commits, drafts comments for you and says when a pull request needs your decision.':
		'Бот читає нові коміти, готує тобі чернетки коментарів і каже, коли PR потребує твого рішення.',
	'Earlier this week': 'Раніше цього тижня',
	'Finish review': 'Завершити ревʼю',
	'Go through': 'Переглянути',
	'Let Scout review pull requests': 'Доручити ревʼю боту Scout',
	'Next pull request': 'Наступний PR',
	'Previous pull request': 'Попередній PR',
	'Next: {title}': 'Далі: {title}',
	'No summary yet. The agent tells what changed and splits the files into parts to read in order.':
		'Підсумку ще немає. Агент розповість, що змінилося, і поділить файли на частини в порядку читання.',
	'Nothing right now': 'Зараз нічого',
	'Other files': 'Інші файли',
	'PR #{n}': 'PR #{n}',
	'Part viewed': 'Частину переглянуто',
	Queue: 'Черга',
	'Reading order': 'Порядок читання',
	'Reading {n}. The code is ready to read meanwhile.': 'Читаю {n}. Код уже можна дивитися.',
	'Resize the comments': 'Змінити ширину коментарів',
	'Review comment, optional': 'Коментар до ревʼю, необовʼязково',
	'Splitting into parts': 'Ділю на частини',
	Stuck: 'Застрягло',
	'The agent has a question': 'Агент чекає відповіді',
	'The agent is working': 'Агент працює',
	'Watches: {n}': 'Стежить: {n}',
	'reviews now: {n}': 'читає зараз: {n}',
	'When a pull request needs your decision, it comes first in the queue.':
		'Коли PR потребуватиме твого рішення, він стане першим у черзі.',
	'Your review is not sent': 'Твоє ревʼю не надіслано',
	'a day or more without a move': 'день або довше без руху',
	'pushed branches without a pull request': 'гілки запушено, PR ще немає',
	'{n} from the agent go out too. You have not gone through them.':
		'Разом із ревʼю піде й непереглянуте: {n} від агента.',
	'Choose a pull request': 'Вибери PR',
	'No open pull requests': 'Немає відкритих PR',
	'Waiting on others': 'Чекає на інших',
	'Done (PRs)': 'Завершено',
	Suggestions: 'Пропозиції',
	'ntn_…': 'ntn_…',
	'Find suggestions': 'Знайти пропозиції',
	'Scheduled checks': 'Перевірки за розкладом',
	'Once a day while Brigadir is open.': 'Раз на день, поки Brigadir відкритий.',
	'Don’t suggest this again': 'Більше цього не пропонувати',
	'View evidence': 'Переглянути підстави',
	'Could not find suggestions.': 'Не вдалося знайти пропозиції.',
	'No suggestions': 'Немає пропозицій',
	Startup: 'Запуск',
	'Open at login': 'Відкривати під час входу',
	'Start Brigadir when you sign in.': 'Запускати Brigadir під час входу в систему.',
	'Brigadir was offline for {t}.': 'Brigadir не працював {t}.',
	'{n} hr': '{n} год',
	'{n} scheduled run was missed.': 'Пропущено {n} запуск за розкладом.',
	'{n} scheduled runs were missed. (few)': 'Пропущено {n} запуски за розкладом.',
	'{n} scheduled runs were missed. (many)': 'Пропущено {n} запусків за розкладом.',
	'{n} scheduled runs were missed.': 'Пропущено {n} запуску за розкладом.',
	'Slack mentions may have been missed.': 'Деякі згадки у Slack могли загубитися.',
	'Review missed runs': 'Переглянути пропущені',
	'Status changed to': 'Стан змінився на',
	'Assigned to me': 'Призначено мені',
	'Property changed': 'Властивість змінилася',
	Database: 'База даних',
	'Property values': 'Значення властивостей',
	'Notion user ID or name': 'ID або імʼя в Notion',
	'Notion integration token': 'Токен інтеграції Notion',
	'Brigadir reads the databases shared with this integration.':
		'Brigadir читає бази даних, доступні цій інтеграції.',
	'In Notion, open Settings ▸ Connections ▸ {page}.':
		'У Notion відкрий Settings ▸ Connections ▸ {page}.',
	'Develop or manage integrations': 'Develop or manage integrations',
	'Create an internal integration and copy its secret.':
		'Створи внутрішню інтеграцію і скопіюй її токен.',
	'Share the database with the integration.': 'Надай інтеграції доступ до бази даних.',
	'Could not connect to Notion.': 'Не вдалося підключитися до Notion.',
	'No shared databases': 'Немає доступних баз даних',
	'Choose a database': 'Вибрати базу даних',
	// spec/bots#pr-reviewer
	'Ready for you': 'Готовий для тебе',
	'Watched by {bot}': 'Стежить {bot}',
	'Open in {bot}': 'Відкрити в {bot}',
	'Review your change request': 'Переглянь свій запит на зміни',
	'I’ll review it': 'Перегляну самостійно',
	'Done today': 'Завершено сьогодні',
	'Review failed': 'Не вдалося провести ревʼю',
	'Reviewing · Round {n}': 'Ревʼю · Раунд {n}',
	'Checking fixes · Round {n}': 'Перевірка виправлень · Раунд {n}',
	'Round {n} of {max}': 'Раунд {n} з {max}',
	'Waiting for author': 'Очікування автора',
	'Agent fixing': 'Агент виправляє',
	'CI running': 'Триває CI',
	'Reviewed by you': 'Ти завершив ревʼю',
	'Stop watching': 'Припинити стежити',
	'Keep watching': 'Стежити далі',
	'Pause reviews': 'Призупинити ревʼю',
	'Resume reviews': 'Відновити ревʼю',
	'Review comments on {pr}': 'Коментарі до ревʼю {pr}',
	'Please fix the blocking defects in the review comments.':
		'Виправ блокувальні помилки з коментарів до ревʼю.',
	'From Brigadir tasks': 'Із задач Бригадира',
	'Other pull requests': 'Інші PR',
	'Include bots': 'Включати ботів',
	'Project notes': 'Нотатки проєкту',
	'Save drafts': 'Зберігати чернетки',
	'Drafts wait in the review for you.': 'Чернетки чекають на тебе в ревʼю.',
	'Post confident comments': 'Публікувати впевнені коментарі',
	'Posts findings it is sure about.': 'Публікує знахідки, у яких упевнений.',
	'GitHub account': 'Обліковий запис GitHub',
	'GitHub reviews appear under @{login}.': 'У GitHub ревʼю зʼявляються від імені @{login}.',
	'Post as @{login} on GitHub': 'Публікувати від імені @{login} на GitHub',
	'Your autonomy settings keep comments as drafts.':
		'За твоїми налаштуваннями автономії коментарі залишаються чернетками.',
	'Open Autonomy': 'Відкрити автономію',
	Rework: 'Доопрацювання',
	'Hand findings to the PR task': 'Передавати знахідки в задачу PR',
	'The agent of the task that opened the PR fixes them.':
		'Їх виправляє агент задачі, з якої відкрито PR.',
	'Ask before sending': 'Запитувати перед надсиланням',
	Automatically: 'Автоматично',
	'Requesting changes can prevent a PR from merging.': 'Запит на зміни може заблокувати мердж PR.',
	'Message the author in Slack': 'Писати автору в Slack',
	'Verified teammate': 'Підтверджений колега',
	'GitHub login and Slack member ID': 'Логін GitHub та ID учасника Slack',
	'Confirm this Slack account belongs to @{login}.':
		'Підтвердь, що цей обліковий запис Slack належить @{login}.',
	'Require passing checks': 'Вимагати успішних перевірок',
	'Allow PRs without checks': 'Дозволяти PR без перевірок',
	Limits: 'Ліміти',
	'Concurrent reviews': 'Одночасні ревʼю',
	'Rounds per PR': 'Раундів на PR',
	'Per provider': 'На кожного провайдера',
	'Send me a Slack DM': 'Писати мені в Slack',
	'Notify me when a review stops': 'Сповіщати про зупинку ревʼю',
	'Review settings': 'Налаштування ревʼю',

	GitHub: 'GitHub',
	// spec/bots#trigger-ui
	'Task finished': 'Задача завершилась',
	'Task needs you': 'Задача потребує твоєї уваги',
	'Task failed or hit a limit': 'Задача завершилась із помилкою або досягла ліміту',
	'Review returned fixes': 'Є правки після ревʼю',
	'New to-do': 'Нова справа',
	'New note with tag': 'Нова нотатка з тегом',
	'Approval required': 'Потрібне підтвердження',
	Covered: 'Задача вже є',
	Repeat: 'Повторювати',
	'By {bot}': 'Від {bot}',
	'Weekdays at 9:00 · Reply in chat': 'У будні о 9:00 · Відповісти в чаті',
	'Weekdays at 9:30 · Reply in chat': 'У будні о 9:30 · Відповісти в чаті',
	'Fridays at 17:00 · Reply in chat': 'Щопʼятниці о 17:00 · Відповісти в чаті',
	'Reply in chat': 'Відповісти в чаті',
	'Start a task': 'Запустити задачу',
	'At set times': 'У заданий час',
	'PRs, CI and issues': 'PR, CI та issues',
	Notion: 'Notion',
	'A database': 'База даних',
	'Messages, reactions': 'Повідомлення, реакції',
	'Tasks, reviews, notes': 'Задачі, ревʼю, нотатки',
	'Trigger saved': 'Тригер збережено',
	'Could not save the trigger.': 'Не вдалося зберегти тригер.',
	'Could not run the trigger.': 'Не вдалося запустити тригер.',
	'Delete trigger?': 'Видалити тригер?',
	'Filter triggers': 'Фільтр тригерів',
	'New trigger': 'Новий тригер',
	'Bots run while Brigadir is open.': 'Боти працюють, поки Бригадир відкритий.',
	'Open settings': 'Відкрити налаштування',
	'Draft saved': 'Чернетку збережено',
	State: 'Стан',
	Action: 'Дія',
	'Edit trigger': 'Редагувати тригер',
	'Trigger name': 'Назва тригера',
	'Enter a name.': 'Введи назву.',
	'Listens to': 'Слухає',
	Tag: 'Тег',
	'Enter a tag.': 'Введи тег.',
	'All lists': 'Усі списки',
	'Started by': 'Хто запустив',
	'Started by {bot}': 'Запустив {bot}',
	'From Brigadir · Slack': 'Від Бригадира · Slack',
	'From Brigadir · Chat': 'Від Бригадира · Чат',
	'Handed to {bot}': 'Передав {bot}',
	'Given to the bot {bot}': 'Доручив боту {bot}',
	'Create the task «{title}»?': 'Створити задачу «{title}»?',
	'Write to «{title}»?': 'Дописати в «{title}»?',
	'Give it to {bot}?': 'Доручити боту {bot}?',
	'Message to a task': 'Повідомлення в задачу',
	'Another bot': 'Інший бот',
	'Write to task': 'Дописати',
	'The coordinator sorts it out': 'Координатор розбирає',
	'Created the task «{title}»': 'Створено задачу «{title}»',
	'Wrote to the task «{title}»': 'Дописав у задачу «{title}»',
	'Nothing to do': 'Нічого робити не треба',
	'Waits for tomorrow: the bot’s daily limit': 'Чекає до завтра: денний ліміт бота',
	'Waits: Brigadir is paused': 'Чекає: Бригадира призупинено',
	'Waits: the agent is out of quota': 'Чекає: у агента вичерпано квоту',
	'The coordinator could not sort it out': 'Координатор не зміг розібрати',
	'Handing a case to the coordinator': 'Передає справу координатору',
	'Handed a case to the coordinator': 'Передав справу координатору',
	'Could not hand the case over': 'Не вдалося передати справу',
	'Sort out now': 'Розібрати зараз',
	'From {bot}': 'Від {bot}',
	'The same from {bot}, {time}': 'Те саме від {bot}, {time}',
	'From bots': 'Від ботів',
	// spec/composer#chat-context, spec/bots#ask-bot: tasks and pull requests in a chat with a bot.
	'Ask a bot': 'Спитати бота',
	'Opens a chat with this task': 'Відкриє чат із цією задачею',
	'Read: {items}': 'Прочитано: {items}',
	'the task «{title}»': 'задача «{title}»',
	'Goes to the bot as a PR summary: description, checks, comments and files.':
		'Піде боту як підсумок PR: опис, checks, коментарі й файли.',
	'merged (PR row)': 'змерджено',
	'closed (PR row)': 'закрито',
	'Title, number or link': 'Назва, номер або посилання',
	'Task, PR, photo or file': 'Задача, PR, фото або файл',
	'Could not read the PR. The message was not sent.':
		'Не вдалося прочитати PR. Повідомлення не надіслано.',
	'A message takes up to 10 tasks and PRs.': 'У повідомленні може бути до 10 задач і PR.',
	'Hand to the coordinator': 'Передавати координатору',
	'Cases outside the bot’s role': 'Справи поза роллю бота',
	'Handovers a day': 'Передач на день',
	'Handed over today: {n}': 'Сьогодні: {n}',
	'With the coordinator': 'Передав координатору',
	'With the coordinator of {project}': 'Передав координатору {project}',
	'What the bot handed over': 'Що бот передав',
	'What happened next': 'Що було далі',
	'Handed over to the coordinator': 'Передав координатору',
	'Where to': 'Куди',
	'Also handed over by': 'Схоже передав',
	'Open in the coordinator': 'Відкрити в координатора',
	'Not right (case)': 'Не так',
	'About the case «{title}» from {bot}:': 'Про справу «{title}» від {bot}:',
	'The coordinator asks you': 'Координатор питає тебе',
	'You answered': 'Твоя відповідь',
	'Open {bot}’s chat': 'Відкрити чат {bot}',
	'Who takes it?': 'Хто візьме?',
	'No bot handles this.': 'Жоден бот за це не відповідає.',
	'Create a bot': 'Створити бота',
	'Do it myself': 'Зробити самостійно',
	'Passed to {bot} — {responsibility}.': 'Передав {bot} — {responsibility}.',
	'{bot} is paused.': 'Бота {bot} призупинено.',
	'No answer — the request is closed.': 'Відповіді немає — запит закрито.',
	'{bot} proposed a task; it waits for approval in Brigadir.':
		'{bot} пропонує задачу. Вона чекає на підтвердження в Бригадирі.',
	'{bot} stopped before answering.': '{bot} зупинився до відповіді.',
	'Handed a request to {bot}': 'Передав запит боту {bot}',
	'{bot} · via Brigadir · Chat': '{bot} · через Бригадира · Чат',
	'{bot} · via Brigadir · in the thread': '{bot} · через Бригадира · у треді',
	'Could not get a reply from {bot}.': 'Не вдалося отримати відповідь від {bot}.',
	'Add chat:write.customize to Brigadir’s bot scopes and reinstall the Slack app to show bot names and icons.':
		'Щоб показувати імена й іконки ботів, додай chat:write.customize до дозволів бота Бригадира й перевстанови застосунок Slack.',
	'Idle · next run {time}': 'Очікує · наступний запуск {time}',
	'Create a bot in Brigadir.': 'Створи бота в Бригадирі.',
	Anyone: 'Будь-хто',
	'{bot} needs permission to start tasks.': 'Боту {bot} потрібен дозвіл запускати задачі.',
	'First chat': 'Перший чат',
	'Choose project': 'Вибрати проєкт',
	Approval: 'Підтвердження',
	'Enter instructions.': 'Введи інструкції.',
	'{bot} already starts a task when {when}.': '{bot} вже запускає задачу, коли {when}.',
	"Can't read this trigger.": 'Не вдається прочитати цей тригер.',
	'Queue full': 'Черга заповнена',
	'a task finishes': 'задача завершується',
	'a task needs you': 'задача потребує твоєї уваги',
	'a task fails or hits a limit': 'задача завершується з помилкою або досягає ліміту',
	'a review passes': 'ревʼю проходить успішно',
	'a review returns fixes': 'після ревʼю є правки',
	'a to-do is added': 'зʼявляється нова справа',
	'a note gets this tag': 'нотатка отримує цей тег',
	'Open trigger': 'Відкрити тригер',
	'Create anyway': 'Усе одно створити',
	'Create trigger': 'Створити тригер',
	'Save changes': 'Зберегти зміни',
	'A task already covers this.': 'Для цього вже є задача.',
	'Send to task': 'Надіслати в задачу',
	'Start another task': 'Запустити ще одну задачу',
	'Start another task?': 'Запустити ще одну задачу?',
	'Trigger not created': 'Тригер не створено',
	'Trigger created': 'Тригер створено',

	// spec/search-menus-and-commands#search-tabs: Search Everywhere — All, Text, PR, Actions.
	in: 'у',
	line: 'рядок',
	'PR open': 'Відкритий',
	'PR draft': 'Чернетка',
	'PR merged': 'Змерджено',
	'PR closed': 'Закрито',
	'Find in Files': 'Знайти в файлах',
	'Find Action': 'Знайти дію',
	Text: 'Текст',
	PR: 'PR',
	'All repos': 'Усі repo',
	'Change shortcut': 'Змінити поєднання',
	'Invalid regular expression': 'Неправильний регулярний вираз',
	'Line to chat': 'Рядок у чат',
	Mask: 'Маска',
	'Match case': 'Враховувати регістр',
	'Whole word': 'Ціле слово',
	'Regular expression': 'Регулярний вираз',
	'Next file': 'Наступний файл',
	'No task is open: searching the main tree of': 'Пошук в основному дереві',
	'Nothing found for «{query}»': 'Нічого не знайдено за «{query}»',
	'Open at the line': 'Відкрити на рядку',
	'Open in Settings': 'Відкрити в налаштуваннях',
	'Open in the PR panel': 'Відкрити в панелі PR',
	'Open in the main tree': 'Відкрити в основному дереві',
	Options: 'Параметри',
	'Searching further': 'Пошук далі',
	'Select a project': 'Вибери проєкт',
	'Show task': 'Показати задачу',
	'Showing the first 2,000 matches': 'Показано перші 2 000 збігів',
	'Tasks, files, text, PR, actions': 'Задачі, файли, текст, PR, дії',
	'Type to search the text of the files': 'Пошук у вмісті файлів',
	'Whole group': 'Уся група',
	'in the file': 'у файлі',
	'no matches': 'збігів немає',
	of: 'з',
	'searching the text': 'пошук у тексті',
	searching: 'пошук',
	'Searched tasks of every project, files, text, PR, actions and settings.':
		'Перевірено задачі всіх проєктів, файли, текст, PR, дії й налаштування.',
	'Searched tasks of every project, files, text, actions and settings.':
		'Перевірено задачі всіх проєктів, файли, текст, дії й налаштування.',
	'Recently opened': 'Нещодавні',
	'Toggle the setting': 'Перемкнути',
	'Run the action': 'Виконати',
	'Set up': 'Налаштувати',
	Prompt: 'Промпт',
	check: 'перевірка',
	'Remove check': 'Прибрати перевірку',
	Templates: 'Шаблони',
	Crews: 'Бригади',
	'Agent templates': 'Шаблони агентів',
	'Empty agent': 'Порожній агент',
	'For a branch': 'для гілки',
	'Save as crew template': 'Зберегти як шаблон бригади',
	'Save as agent template': 'Зберегти як шаблон агента',
	'Save branch as template': 'Зберегти гілку як шаблон',
	'Remove agent': 'Прибрати агента',
	'Remove with subordinates': 'Прибрати з підлеглими',
	Duplicate: 'Дублювати',
	Import: 'Імпортувати',
	Export: 'Експортувати',
	'New role': 'Нова роль',
	Roles: 'Ролі',
	'New crew': 'Нова бригада',
	'New template': 'Новий шаблон',
	Zone: 'Зона',
	Subordinates: 'Підлеглі',
	'Checked by': 'Перевіряють',
	nobody: 'ніхто',
	'nobody · the foreman accepts the branch': 'ніхто · гілку приймає бригадир',
	none: 'немає',
	'whole project · name folders': 'весь проєкт · вкажи теки',
	'parent zone': 'зона батька',
	'When to use': 'Коли брати',
	'Rules of every developer': 'Правила кожного розробника',
	'Rules of every checker': 'Правила кожного перевіряльника',
	'One line, in English.': 'Один рядок, англійською.',
	'{provider} is off': '{provider} вимкнено',
	own: 'своє',
	'has subordinates': 'має підлеглих',
	'read only': 'лише читання',
	'only this agent': 'лише цей агент',
	'from the catalog': 'з каталогу',
	'the catalog appears after the first launch': 'каталог зʼявиться після першого запуску',
	'Template instructions «{name}»': 'Інструкції шаблону «{name}»',
	'Additionally for {name}': 'Додатково для {name}',
	'What this agent does differently from the template. In English.':
		'Додаткові інструкції, англійською.',
	'Has subordinates: it gets the foreman tools in its zone: split, delegate, read reports and diffs, accept. It writes no code itself. Remove the subordinates and the template comes back.':
		'Керує підлеглими у своїй зоні. Код не пише. Без підлеглих використовує початковий шаблон.',
	'delegates and accepts': 'делегує й приймає',
	'checks directly, up to 2 rounds, then up': 'до 2 перевірок, потім передача ліду',
	'«+» under an agent adds a subordinate. Drag an agent onto an agent to add a check.':
		'Перетягни агента на агента, щоб додати перевірку.',
	'Select an agent in the tree': 'Вибери агента в дереві',
	'A branch deeper than two levels. Each level is one more relay and one more context.':
		'Понад два рівні. Кожен рівень додає передачу контексту.',
	'Instructions here add to the briefing, they do not replace it.': 'Доповнюють брифінг.',
	Rights: 'Права',
	Checker: 'Перевіряльник',
	'writes no code · read_report · read_diff · submit_review · approve on the agents it checks':
		'Читає звіти й зміни, надсилає ревʼю та схвалює роботу. Код не пише.',
	Instructions: 'Інструкції',
	'in English: who you are, not what to do': 'Роль агента, англійською',
	'Model «{model}» is unavailable in {provider} — {agent} starts with the provider default.':
		'Модель «{model}» недоступна в {provider} — {agent} стартує з дефолтом провайдера.',
	'The template could not be saved.': 'Не вдалося зберегти шаблон.',
	'Edit (action)': 'Редагувати',
	'Remove?': 'Прибрати?',
	Foreman: 'Бригадир',
	Developer: 'Розробник',
	'Developer 1': 'Розробник 1',
	'Developer 2': 'Розробник 2',
	'Senior developer': 'Старший розробник',
	Tester: 'Тестувальник',
	'Technical writer': 'Технічний автор',
	Designer: 'Дизайнер',
	'Security reviewer': 'Ревʼюер безпеки',
	'Crew with tests': 'Бригада з тестами',
	'Splits the work, accepts the parts': 'Ділить роботу, приймає частини',
	'Parts with a clear spec': 'Частини з чіткою специфікацією',
	'Migrations, refactors, unclear specs': 'Міграції, рефактори, нечіткі специфікації',
	Role: 'Роль',
	'No role': 'Без ролі',
	'Checks the work, writes no code': 'Перевіряє роботу, коду не пише',
	'Writes code': 'Пише код',
	'Default model': 'Типова модель',
	'Writes tests, changes no production code': 'Пише тести, робочий код не змінює',
	'Writes docs, changes no behaviour': 'Пише документацію, поведінку не змінює',
	'Checks screens against the design': 'Звіряє екрани з дизайном',
	'Looks for security defects in changes': 'Шукає дефекти безпеки у змінах',
	'Theme, buttons, layout and fonts': 'Тема, кнопки, макет і шрифти',
	'Diff base, code, indentation and Git': 'База змін, код, відступи й Git',
	'Language, updates and startup': 'Мова, оновлення й запуск',
	'What to tell you about, and the sound': 'Про що казати і яким звуком',
	'Who works, and by which rules': 'Хто працює і за якими правилами',
	'What the agent decides, and what it asks about': 'Що агент вирішує сам, а про що питає',
	'Roles and crews for large tasks': 'Ролі й бригади для великих задач',
	'A module that is off leaves the app': 'Вимкнений модуль зникає із застосунку',
	'Strongest · Medium': 'Найсильніша · Medium',
	'Faster · Medium': 'Швидша · Medium',
	'Strong · High': 'Сильна · High',
	"Author's model or stronger": 'Як автор або сильніша',
	'Best for': 'Найкраще для',
	'Clear parts': 'Чіткі частини',
	'Hard parts': 'Складні частини',
	'Leading and checking': 'Керування й перевірка',
	'An effort above High costs about as much as a stronger model.':
		'Effort вище High коштує приблизно як сильніша модель.',
	'Subagent model': 'Модель субагентів',
	'Same as the agent': 'Як в агента',
	"Claude's own subagents search and read on this model.":
		'На цій моделі власні субагенти Claude шукають і читають.',
	// spec/agents-and-providers#compaction-window, spec/chat#context-compacted
	'Compaction window': 'Вікно стиснення',
	// spec/agents-and-providers#task-budget, spec/composer#task-usage, spec/chat-turns-plans-and-questions#budget-card
	'Task budget': 'Бюджет задачі',
	'A task pauses and asks when its agents use this many tokens. New tasks only.':
		'Задача стає на паузу й питає, коли її агенти використають стільки токенів. Лише для нових задач.',
	'No limit': 'Без ліміту',
	'{provider} budget': 'Бюджет {provider}',
	'Task usage': 'Токени задачі',
	'{provider} {used} of {budget}': '{provider} {used} з {budget}',
	'{text} · paused': '{text} · на паузі',
	'New input {a} · written to cache {b} · output {c} · re-read from cache {d}, not counted':
		'Новий вхід {a} · записано в кеш {b} · вихід {c} · перечитано з кешу {d}, не враховано',
	'Account limits since the task started': 'Ліміти акаунта від початку задачі',
	'since it reset': 'після скидання',
	'Counted in the budget of {task}.': 'Враховано в бюджеті задачі «{task}».',
	'{provider} budget reached': 'Бюджет {provider} вичерпано',
	'{used} of {budget} tokens': '{used} з {budget} токенів',
	'The task is paused.': 'Задача на паузі.',
	'Turns that run now finish. Nothing new starts: no hires, no deliveries, no queued messages.':
		'Турни, що вже йдуть, завершаться. Нового нічого не почнеться: ні найму, ні доставок, ні повідомлень із черги.',
	'Turns that run now finish; nothing new starts.':
		'Турни, що йдуть, завершаться; нового нічого не почнеться.',
	'Stop now': 'Зупинити зараз',
	'Finish turns, then stop': 'Дати турнам завершитись і зупинити',
	'Finish turns': 'Завершити турни',
	'Raise to {n}': 'Підняти до {n}',
	'More budgets': 'Інші бюджети',
	'No limit for this task': 'Без ліміту для цієї задачі',
	'Budget reached': 'Бюджет вичерпано',
	'Budget question': 'Питання бюджету',
	'Paused at the budget': 'Пауза через бюджет',
	'Could not change the budget.': 'Не вдалося змінити бюджет.',
	"Agent's default": 'Як задано в агенті',
	'New sessions compact their context when it reaches this many tokens.':
		'Нові сесії стискають контекст, коли він сягає стількох токенів.',
	'Context compacted': 'Контекст стиснуто',
	Reviewer: 'Ревʼюер',
	'The plan has no parts.': 'У плані немає частин.',
	'No agent named {agent}. Crew agents: {agents}.':
		'Немає агента {agent}. Агенти бригади: {agents}.',
	'{agent} is a reviewer and takes no part of the code.':
		'{agent} перевіряє код і не виконує частини плану.',
	'{agent} already has part {n}. One agent works on one part at a time.':
		'{agent} уже має частину {n}. Один агент працює над однією частиною за раз.',
	'{agent} owns {zone}; outside the zone: {files}.': '{agent} володіє {zone}; поза зоною: {files}.',
	'{agent} has no part.': '{agent} без частини.',
	'assigned to': 'виконує',
	'Whole prompt': 'Весь промпт',
	'Collapse prompt': 'Згорнути промпт',
	'Edit prompt': 'Редагувати',
	'{names} checks each': '{names} перевіряє кожну',
	'{names} check each': '{names} перевіряють кожну',
	'Part {n}: differences with the crew. Start waits for a fix.':
		'Частина {n} не відповідає бригаді. Виправ перед запуском.',
	'Parts {n}: differences with the crew. Start waits for a fix.':
		'Частини {n} не відповідають бригаді. Виправ перед запуском.',
	'Every part needs a title and a prompt.': 'Кожній частині потрібні назва й промпт.',
	'the foreman will make a new plan': 'бригадир складе новий план',
	Plan: 'План',
	Risks: 'Ризики',
	'Open findings': 'Відкриті зауваження',
	'Start task (action)': 'Запустити задачу',
	'{bot} leads · up to 12 messages between bots': 'Веде {bot} · до 12 повідомлень між ботами',
	'Turn limit reached · 12 of 12 messages': 'Ліміт ходів вичерпано · 12 з 12 повідомлень',
	'Continue gives 12 more messages.': 'Після продовження доступні ще 12 повідомлень.',
	'The same question came up twice': 'Питання повторилося двічі',
	'Reply in the chat.': 'Відповідай у чаті.',
	'{bot} had nothing to add.': '{bot} не має що додати.',
	'{bots} stopped before a summary.': '{bots} зупинилися до підсумку.',
	'Applies to the joint chat for all its bots.':
		'Застосовується до спільного чату для всіх його ботів.',
	'Archive the chat?': 'Архівувати чат?',
	'The joint chat stopped after a restart.': 'Спільний чат зупинено після перезапуску.',
	'The joint chat stopped before the summary.': 'Спільний чат зупинено до підсумку.',
	'The summary could not be posted to Slack.': 'Не вдалося надіслати підсумок у Slack.',
	'Summary in this chat': 'Підсумок у цьому чаті',
	'Summary for the Slack thread': 'Підсумок для треду Slack',
	'No project available for this task.': 'Для цієї задачі немає доступного проєкту.',
	done: 'виконано',
	'Plan parts': 'Частини плану',
	// spec/tasks#sheet-rail: the `Crew` group of the sheet — `Auto` (spec/crew#auto) first, then the crews.
	'A CLI task runs one agent.': 'Задача в CLI — це один агент.',
	'Crew “{name}” was deleted.': 'Бригаду «{name}» видалено.',
	// spec/autonomy#levels: the levels, their lines and who answers a point (docs/glossary.md ▸ Autonomy).
	Autonomy: 'Автономність',
	'Off (autonomy)': 'Вимкнено',
	'Light (autonomy)': 'Легкий',
	'Medium (autonomy)': 'Середній',
	'Full (autonomy)': 'Повний',
	'Custom (autonomy)': 'Власний',
	'Agents ask you at every decision.': 'Агенти питають тебе на кожному рішенні.',
	'An arbiter settles review disputes; the rest asks you.':
		'Суперечки ревʼю вирішує арбітр, решту питають тебе.',
	'You approve the plan. Agents take it to the pull request.':
		'Ти погоджуєш план. Далі агенти самі доводять до pull request.',
	'Agents bring you a reviewed pull request.': 'Агенти приносять тобі pull request з ревʼю.',
	'Your own choices in Settings.': 'Твій вибір у налаштуваннях.',
	Arbiter: 'Арбітр',
	// spec/autonomy#rows, spec/autonomy#arbiter-who: the arbiter's round while it reads, and why a point went back to the person.
	'arbiter reading': 'арбітр читає',
	'cancelled by you': 'скасовано тобою',
	'the arbiter failed': 'арбітр не впорався',
	// spec/autonomy#stop-list: the list and its default entries.
	'Stop list': 'Стоп-список',
	'Merge a pull request': 'Злити pull request',
	'Push to the default branch': 'Пушити в основну branch',
	'Delete branches, data, or files outside the task':
		'Видаляти branch, дані або файли поза задачею',
	'Run migrations on a shared or production database':
		'Запускати міграції на спільній чи робочій базі',
	'Read, change, or send secrets': 'Читати, змінювати чи надсилати секрети',
	'Publish anything outside the repository': 'Публікувати будь-що поза репозиторієм',
	'Post or reply in Slack': 'Писати чи відповідати в Slack',
	'Comment on or review pull requests and issues': 'Коментувати чи ревʼюїти pull request та issue',
	'Send email or messages to other services': 'Надсилати пошту чи повідомлення в інші сервіси',
	'Publish anything else outside the repository': 'Публікувати будь-що інше поза репозиторієм',
	// spec/autonomy#stop-guard: what holds an entry, and a session without the hold.
	'Instruction only': 'Лише інструкція',
	'Brigadir holds common commands for these actions until you answer. Scripts and unusual commands can pass.':
		'Brigadir затримує звичайні команди для цих дій до твоєї відповіді. Скрипти й незвичні команди можуть пройти.',
	'Commands are not held in this session': 'Команди в цій сесії не затримуються',
	'the stop list is only an instruction': 'стоп-список — лише інструкція',
	// spec/autonomy#stop-ask: an entry's switch.
	'Ask (stop list)': 'Питати',
	Deploy: 'Деплоїти',
	'Release a version': 'Випускати версію',
	// spec/autonomy#points: the decision points by name.
	'Plan approval': 'Погодження плану',
	'Open findings of the plan review': 'Відкриті зауваження ревʼю плану',
	"The agent's question": 'Питання агента',
	'Hiring workers': 'Найм воркерів',
	'A model outside the roles': 'Модель поза ролями',
	'Open findings of a code review': 'Відкриті зауваження ревʼю коду',
	"A worker's question nobody answered": 'Питання воркера без відповіді',
	'Opening the pull request': 'Відкриття pull request',
	'A failed CI check': 'Збій перевірки CI',
	'The task budget': 'Бюджет задачі',
	'PR review comments': 'Коментарі ревʼю PR',
	// spec/pull-requests-and-ci#review-posting, spec/pull-requests-and-ci#review-deck, spec/pull-requests-and-ci#review-watch
	'Posted a comment to the PR': 'Опублікував коментар у PR',
	'{n} in the PR': '{n} у PR',
	'{n} for you': '{n} для тебе',
	'no comments yet': 'коментарів ще немає',
	'In the PR': 'У PR',
	'For you': 'Для тебе',
	'Watch new commits': 'Стежити за новими комітами',
	'new commits': 'нові коміти',
	merged: 'змерджено',
	closed: 'закрито',
	'Pull request comments': 'Коментарі pull request',
	'sent by you': 'надіслав ти',
	'from the agent': 'від агента',
	// spec/autonomy#tile, spec/autonomy#settings, spec/autonomy#task-level
	'Applies to running tasks too.': 'Діє й на запущені задачі.',
	'The level could not be changed.': 'Не вдалося змінити рівень.',
	Level: 'Рівень',
	'Decision points': 'Точки рішень',
	'Add entry': 'Додати пункт',
	'Restore defaults': 'Повернути типові',
	'A new action': 'Нова дія',
	'As for all projects · {level}': 'Як для всіх проєктів · {level}',
	'As in Settings · {level}': 'Як у налаштуваннях · {level}',
	'Needs a Git repository.': 'Потрібен Git-репозиторій.',
	// spec/autonomy#rows: the chat's service rows of autonomy.
	autonomy: 'автономність',
	'from now on': 'відтепер',
	'as in Settings': 'як у налаштуваннях',
	'the move into a worktree failed': 'не вдалося перейти у worktree',
	'plan approved by Brigadir': 'план погодив Бригадир',
	'decided by Brigadir': 'вирішив Бригадир',
	'decided by {agent}': 'вирішив {agent}',
	'decided by the arbiter': 'вирішив арбітр',
	arbiter: 'арбітр',
	'hired by Brigadir': 'найняв Бригадир',
	'model {model} · chosen by Brigadir': 'модель {model} · вибрав Бригадир',
	'arbiter answered': 'відповів арбітр',
	'pull request #{n}': 'pull request #{n}',
	'opened by {agent}': 'відкрив {agent}',
	'CI fix': 'виправлення CI',
	'stopped at the budget': 'зупинено на бюджеті',
	'after the plan review': 'після ревʼю плану',
	'{gaps} in the ticket': '{gaps} у тикеті',
	'fix {n}': 'виправити {n}',
	'accept {n}': 'прийняти {n}',
	fix: 'виправити',
	accept: 'прийняти',
	'draft pull request #{n}': 'чернетка pull request #{n}',
	'goes to you': 'переходить до тебе',
	'no arbiter is available': 'немає доступного арбітра',
	'no plan review': 'немає ревʼю плану',
	'the stop list': 'стоп-список',
	'two CI fixes failed': 'два виправлення CI не вдалися',
	'no pull request': 'немає PR',
	'Stop list · {entry}': 'Стоп-список · {entry}',
	// spec/autonomy#decisions: the chat's row of `record_decision`.
	'Recording a decision': 'Записує рішення',
	'Recorded a decision': 'Записав рішення',
	'Could not record the decision': 'Не вдалося записати рішення',
	Reason: 'Причина',
	// spec/settings-modules-and-onboarding#settings-keys: Settings ▸ Auto.
	'Any catalog model': 'Будь-яка модель каталогу',
	'Off: for a model outside the roles the agent asks first.':
		'Вимкнено: про модель поза ролями агент спершу питає.',
	'On: the agent picks a model for a part without asking.':
		'Увімкнено: агент сам вибирає модель для частини.',
	'Part budget': 'Бюджет частини',
	'A worker over its budget stops and asks.': 'Воркер понад бюджет зупиняється й питає.',
	'k tokens': 'тис. токенів',
	'min (budget)': 'хв',
	'Crew members': 'Склад',
	'Edit crew': 'Редагувати склад',
	edited: 'змінено',
	'checks {names}': 'перевіряє {names}',
	'crew from the foreman': 'склад від бригадира',
	'Could not apply the edited crew.': 'Не вдалося застосувати змінений склад.',
	'The templates could not be read.': 'Не вдалося прочитати шаблони.',
	'The foreman is already working: its settings stay.':
		'Бригадир уже працює: його налаштування не змінюються.',
	'The foreman proposes a split': 'Бригадир пропонує розбиття',
	// spec/crew#attention: notifications of an Auto task's hire card and model question.
	'The agent wants to hire workers.': 'Агент хоче найняти воркерів.',
	'The agent asks for another model.': 'Агент просить іншу модель.',
	'The task could not move into a worktree and runs at Light autonomy.':
		'Задача не змогла перейти у worktree і працює на легкому рівні автономності.',
	'The task stopped at its budget.': 'Задача зупинилась на своєму бюджеті.',
	'Start workers': 'Запустити воркерів',
	'Plan approved': 'План погоджено',
	// spec/chat-turns-plans-and-questions#hire-card, spec/chat-turns-plans-and-questions#model-card, spec/sidebar#crew-card: the Auto agent's hire, its model question and its workers.
	'{agent} wants to hire {n} {workers}': '{agent} хоче найняти {n} {workers}',
	'Hired {n} {workers}': 'Найнято {n} {workers}',
	'{parts} for {n} {workers}': '{parts} для {n} {workers}',
	'{n} tokens': '{n} токенів',
	'Not independent: part {n} writes {path} too.': 'Не незалежна: частина {n} теж пише в {path}.',
	'Not independent: {worker} already writes {path}.': 'Не незалежна: {worker} уже пише в {path}.',
	'Too small for a worker: about {lines} in one file.':
		'Замала для воркера: близько {lines} в одному файлі.',
	'Too small for a worker: about {lines} in {files}.':
		'Замала для воркера: близько {lines} у {files}.',
	and: 'і',
	'Part {n} stays with {agent}.': 'Частина {n} лишається за {agent}.',
	'Parts {n} stay with {agent}.': 'Частини {n} лишаються за {agent}.',
	'Do it yourself': 'Роби сам',
	Hire: 'Найняти',
	'Hire {n}': 'Найняти {n}',
	'Not hired': 'Не найнято',
	'{agent} does it itself': '{agent} робить сам',
	Budget: 'Бюджет',
	'Minutes of work': 'Хвилин роботи',
	'Thousands of tokens': 'Тисяч токенів',
	'More time': 'Більше часу',
	'Less time': 'Менше часу',
	'More tokens': 'Більше токенів',
	'Fewer tokens': 'Менше токенів',
	'A worker over its budget stops and waits for you.':
		'Воркер понад бюджет зупиняється й чекає на тебе.',
	dismissed: 'відпущено',
	'part accepted': 'частину прийнято',
	'part not accepted': 'частину не прийнято',
	commit: 'коміт',
	'Edits before hiring': 'Правки перед наймом',
	'Edits before accepting': 'Правки перед прийняттям',
	// spec/crew#auto-move: the row of the move into a worktree.
	workspace: 'середовище',
	'Moving to a worktree': 'Перенесення у worktree',
	'Could not move to a worktree': 'Не вдалося перенести у worktree',
	moved: 'перенесено',
	'no worktree': 'без worktree',
	'changed while {agent} worked': 'змінено, поки працював {agent}',
	'changed while moving': 'змінено під час перенесення',
	'conflicts with edits made before the task': 'конфлікт із правками до задачі',
	'ignored by git': 'ігнорує git',
	'outside git': 'поза git',
	// spec/tasks#move-to-worktree: the person's move — menus, the row's extra states and the refusals.
	'Move to a worktree': 'Перенести у worktree',
	'Waiting for the turn to end': 'Очікування завершення турну',
	'Move to a worktree cancelled': 'Перенесення у worktree скасовано',
	'Only a solo or Auto task moves into a worktree.':
		'У worktree переноситься лише задача з одним агентом або Авто.',
	'A task in the terminal cannot move: its agent would stop.':
		'Задачу в терміналі не перенести: її агент зупиниться.',
	'The task cannot restart now.': 'Задачу зараз не можна перезапустити.',
	'The project has no Git repository.': 'У проєкті немає Git-репозиторію.',
	'The task already has a worktree.': 'Задача вже має worktree.',
	'The move has already started.': 'Перенесення вже почалося.',
	'Could not cancel the move.': 'Не вдалося скасувати перенесення.',
	// spec/tasks#agent-worktrees: the rows of a worktree the agent made.
	worktree: 'worktree',
	'joined the task': 'приєднано до задачі',
	'you allowed it': 'з твого дозволу',
	'holds the task’s work': 'тут робота задачі',
	removed: 'видалено',
	'branch {branch} kept': 'branch {branch} збережено',
	'branch deleted': 'branch видалено',
	'Add worktree {name} to the task': 'Додати worktree {name} до задачі',
	// spec/crew#auto-move: what the move's restart stopped.
	command: 'команда',
	console: 'консоль',
	'in the background': 'у фоні',
	'started again': 'запущено знову',
	'over budget': 'понад бюджет',
	'{used} of {budget}': '{used} з {budget}',
	zone: 'зона',
	'changed by the agent: {files}': 'змінив агент: {files}',
	model: 'модель',
	'Keep {role}': 'Лишити {role}',
	'chosen by {agent}': 'вибрав {agent}',
	'saved as role “{name}”': 'збережено як роль «{name}»',
	'{agent} asks for another model': '{agent} просить іншу модель',
	'the model of this task': 'модель цієї задачі',
	'the model of role {role}': 'модель ролі {role}',
	'Loading models': 'Завантаження моделей',
	'No other models.': 'Інших моделей немає.',
	'Save as role': 'Зберегти як роль',
	'Role name': 'Назва ролі',
	'Use this model': 'Взяти цю модель',
	'The role could not be saved to the library.': 'Не вдалося зберегти роль у бібліотеку.',
	'Dismiss worker': 'Відпустити воркера',
	'Plan rejected': 'План відхилено',
	'The plan does not match the crew.': 'План не збігається з бригадою.',
	// spec/notifications-slack-notes-and-schedules#message-classes: the crew editor words each crewIssues code itself; the agent's name stands undeclined after the text.
	'The foreman cannot be checked.': 'Бригадира не можна перевіряти.',
	'Two agents have the same id: {name}.': 'Два агенти мають однаковий id: {name}.',
	'Two agents have the same name: {name}.': 'Два агенти мають однакову назву: {name}.',
	'The agent template is not found: {name}.': 'Шаблон агента не знайдено: {name}.',
	'The zone goes beyond the zone of the agent above: {name}.':
		'Зона виходить за зону агента рівнем вище: {name}.',
	'A reviewer cannot have subordinates: {name}.': 'Ревʼюер не може мати підлеглих: {name}.',
	'An agent cannot check itself: {name}.': 'Агент не може перевіряти сам себе: {name}.',
	'The same checker is added twice: {name}.': 'Того самого перевіряльника додано двічі: {name}.',
	'The checker is not under the same lead: {name}.':
		'Перевіряльник не під тим самим лідом: {name}.',
	'Only a reviewer can check: {name}.': 'Перевіряти може лише ревʼюер: {name}.',
	'Only a developer can be checked: {name}.': 'Перевіряти можна лише розробника: {name}.',
	'Could not add the check: the agents are under different leads.':
		'Не вдалося додати перевірку: агенти під різними лідами.',
	Part: 'Частина',
	report: 'звіт',
	note: 'нотатка',
	question: 'питання',
	worker: 'воркер',
	'merge aborted, part withdrawn': 'мердж скасовано, частину знято',
	accepted: 'прийнято',
	stopped: 'зупинено',
	'waiting for the foreman': 'чекає бригадира',
	'answered by the foreman': 'відповів бригадир',
	'waiting for the agent': 'чекає агента',
	'answered by the agent': 'відповів агент',
	'answered by the arbiter': 'відповів арбітр',
	'answered by you': 'твоя відповідь',
	approved: 'схвалено',
	disputed: 'спір',
	'round {n} of 2': 'коло {n} з 2',
	'outside the zone: {n}': 'поза зоною: {n}',
	'new notes: {n}': 'нових нотаток: {n}',
	'The foreman did not answer in five minutes. You can answer for it.':
		'Бригадир не відповів за 5 хвилин. Можеш відповісти замість нього.',
	'Merge conflicts: {files}': 'Конфлікти merge: {files}',
	'The worker stopped: {reason}': 'Воркер зупинився: {reason}',
	'Collapse crew': 'Згорнути бригаду',
	'Expand crew': 'Розгорнути бригаду',
	// spec/sidebar#task-sections: the sections of the Tasks list, their review states and the grouping.
	'In review (section)': 'У ревʼю',
	'Awaiting review': 'Очікує ревʼю',
	'In review': 'В ревʼю',
	'Collapse section': 'Згорнути секцію',
	'Expand section': 'Розгорнути секцію',
	'Task grouping': 'Групування задач',
	'By project': 'За проєктами',
	Together: 'Разом',
	'Waiting for {name}': 'Чекає на {name}',
	Workers: 'Воркери',
	'Workers working now': 'Активні воркери',
	checks: 'перевіряє',
	'Own template': 'Свій шаблон',
	'Levels: {n}': 'Рівні: {n}',
	'no branch · queued': 'без branch · черга',
	Saving: 'Збереження',
	'Rename task': 'Перейменувати задачу',
	'Task title': 'Назва задачі',
	'Pin task': 'Закріпити задачу',
	'Unpin task': 'Відкріпити задачу',
	Pinned: 'Закріплено',
	'Rate limited': 'Ліміт вичерпано',
	'Subscription limit reached.': 'Досягнуто ліміту підписки.',
	'Reset time is unavailable. Waiting for the provider.':
		'Час скидання невідомий. Очікуємо даних провайдера.',
	'in {minutes} min': 'за {minutes} хв',
	'Resets in {minutes} min': 'Скидання за {minutes} хв',
	'Queued messages will resume after the reset.':
		'Надсилання з черги відновиться після скидання ліміту.',
	// spec/agents-and-providers#limit-resume
	'{agent} limit reached': 'Ліміт {agent} вичерпано',
	'Continue after the reset': 'Продовжити після скидання',
	'The agent continues the turn that the limit interrupted.':
		'Агент сам продовжить турн, який перервав ліміт.',
	'Limit reset · the agent continues': 'Ліміт скинуто · агент продовжує',
	'Agents in work': 'Активні агенти',
	'Waiting for a prompt': 'Чекає промпт',
	'No live agents': 'Немає активних агентів',
	'Some agents could not be read.': 'Не вдалося отримати дані частини агентів.',
	'Agent actions': 'Дії агента',
	'Kill process': 'Завершити примусово',
	'End this session?': 'Завершити цю сесію?',
	'Stop the turn; keep the session alive.': 'Зупиняє турн без завершення сесії.',
	'Live sessions across all projects': 'Активні сесії всіх проєктів',
	'Stop all': 'Зупинити всіх',
	'Open Recent': 'Недавні проєкти',
	'Clear Recent': 'Очистити список недавніх',
	'No recent projects': 'Немає недавніх проєктів',
	'Recent projects could not be read.': 'Не вдалося прочитати недавні проєкти.',
	'The project could not be opened.': 'Не вдалося відкрити проєкт.',
	Unreviewed: 'Непроглянуті зміни',
	'Filter by status': 'Фільтр за станом',
	'All tasks': 'Усі задачі',
	'Collapse project': 'Згорнути проєкт',
	'Expand project': 'Розгорнути проєкт',
	'Current file': 'Поточний файл',
	'Project knowledge': 'Знання проєкту',
	'Repeated question': 'Повторне запитання',
	'Add the answer to the project instructions so future tasks can use it.':
		'Додай відповідь в інструкції для наступних задач.',
	'Show text': 'Показати текст',
	Reject: 'Відхилити',
	Add: 'Додати',
	Addition: 'Доповнення',
	Destination: 'Куди',
	'Instruction file': 'Файл інструкцій',
	'At the end of the file': 'У кінець файлу',
	Sources: 'Джерела',
	'An agent writes this text using your subscription. You can edit it before adding.':
		'Використовує підписку.',
	'Refresh the preview': 'Оновити перегляд',
	'The file changed. Review it again.': 'Файл змінився. Переглянь його ще раз.',
	'Choose a text file smaller than 128 KB.': 'Вибери текстовий файл розміром до 128 КБ.',
	'The proposal is no longer available': 'Пропозиція вже недоступна',
	'Review the destination again.': 'Переглянь місце запису ще раз.',
	'The agent did not return an addition.': 'Агент не надав доповнення.',
	'Enter the addition.': 'Введи доповнення.',
	'Added to': 'Додано у',
	'Uncommitted change': 'Незакомічена зміна',
	'Show the file': 'Показати файл',
	'Rejected proposals': 'Відхилені пропозиції',
	'No rejected proposals': 'Немає відхилених пропозицій',
	Restore: 'Повернути',

	'New file': 'Новий файл',
	Collapse: 'Згорнути',

	'Prompt suggestion': 'Підказка промпту',
	'Suggest the next prompt': 'Підказувати наступний промпт',
	'Update CLIs in the background': 'Оновлювати CLI у фоні',
	'Check now': 'Перевірити зараз',
	Checking: 'Перевірка',
	'Not checked yet': 'Ще не перевірено',
	'Checked {time} · no new versions': 'Перевірено {time} · нових версій немає',
	'{agent} updated to {version}': '{agent} оновлено до {version}',
	'{agent} to {version}': '{agent} — до {version}',
	'Could not update {agent}': 'Не вдалося оновити {agent}',
	'today at {time}': 'сьогодні о {time}',
	'yesterday at {time}': 'вчора о {time}',
	'{date} at {time}': '{date} о {time}',
	// spec/architecture-and-platform#auto-update: Brigadir's own updates — the menu item, Settings ▸ System ▸ Updates and the toasts.
	'Check for Updates': 'Перевірити оновлення',
	// spec/architecture-and-platform#whats-new
	'What’s new': 'Що нового',
	'Next version': 'Наступна версія',
	'Also new': 'Ще нове',
	'New features': 'Нові можливості',
	Improvements: 'Покращення',
	'No changes to show': 'Немає змін',
	Updates: 'Оновлення',
	'Download in the background': 'Завантажувати у фоні',
	'Restart to update': 'Перезапустити й оновити',
	'Download update': 'Завантажити оновлення',
	'Cancel restart': 'Скасувати перезапуск',
	'Brigadir {version} is ready': 'Бригадир {version} готовий до встановлення',
	'Brigadir {version} is available': 'Доступний Бригадир {version}',
	'Brigadir is up to date': 'Встановлено останню версію Бригадира',
	'Could not check for updates.': 'Не вдалося перевірити оновлення.',
	'Could not download the update.': 'Не вдалося завантажити оновлення.',
	'Could not install the update.': 'Не вдалося встановити оновлення.',
	'Downloading {version} · {percent}%': 'Завантаження {version} · {percent}%',
	'Version {version}': 'Версія {version}',
	'checked {time}': 'перевірено {time}',
	'This build does not check for updates.': 'Ця збірка не перевіряє оновлення.',
	'Turns running: {count}. Brigadir restarts when they end.':
		'Турнів у роботі: {count}. Бригадир перезапуститься, коли вони завершаться.',
	'Mac sleep': 'Без сну',
	'Keep the Mac awake while agents work': 'Тримати компʼютер активним, поки працюють агенти',
	'The display still sleeps; closing a laptop lid still puts the Mac to sleep.':
		'Екран може вимикатися. Сон при закритті кришки визначає система.',
	'Now working: {count} — the Mac stays awake.': 'У роботі: {count}',
	'Lid-close sleep follows system settings.': 'Сон при закритті кришки визначає система.',
	Display: 'Екран',
	'Keep the display on while agents work': 'Не вимикати екран, поки працюють агенти',
	'While the display is on, the screen does not lock by itself.':
		'Поки екран увімкнений, він не блокується сам.',
	// spec/appearance#evolution-redesign: the Helper agent (spec/composer-steering-queue-and-ghost#ghost-headless) and its in-place capsule.
	'Helper agent': 'Помічник',
	'Short one-off jobs: PR summaries, commit and PR texts, branch names, prompt suggestions. Change it for one run where you start it.':
		'Короткі разові дії: підсумки PR, тексти комітів і PR, назви гілок, підказки промпту.',
	'New tasks, Review with an agent, Agent fixes it, resolving conflicts.':
		'Нові задачі, ревʼю з агентом, виправлення агентом, розвʼязання конфліктів.',
	'Written by the helper agent.': 'Пише помічник.',
	'Only this time. Default: Helper agent in Settings ▸ Agents.':
		'Лише цього разу. Типово — помічник у Налаштування ▸ Агенти.',
	'Only this review. Default: Default agent.': 'Лише для цього ревʼю. Типово — типовий агент.',
	'Summary agent': 'Агент підсумку',
	// spec/appearance#evolution-redesign: an agent per action — Settings ▸ Agents ▸ Customize per action and `Remember for …` in the capsule.
	'Customize per action': 'Налаштувати для кожної дії',
	'One-off texts': 'Разові тексти',
	'Suggestions in review': 'Пропозиції в ревʼю',
	'And the verdict hint': 'І підказка вердикту',
	'PR title and description': 'Назва й опис PR',
	'Prompt hint': 'Підказка промпту',
	'Same as Default agent': 'Як типовий агент',
	'Same as Helper agent': 'Як помічник',
	'Reset all': 'Скинути все',
	'Saved in Settings ▸ Agents.': 'Збережено в Налаштування ▸ Агенти.',
	'Remember for reviews with an agent': 'Запамʼятати для ревʼю з агентом',
	'Remember for agent suggestions in review': 'Запамʼятати для пропозицій у ревʼю',
	// spec/pull-requests-and-ci#review-crew: review by a crew — the Agent · Crew switch of «Review with an agent ▾».
	'Agent · Crew': 'Агент · Бригада',
	'No crews': 'Бригад немає',
	'Settings ▸ Templates': 'Налаштування ▸ Шаблони',
	'Only this review. The foreman merges the findings.': 'Лише для цього ревʼю.',
	'Remember for PR summaries': 'Запамʼятати для підсумків PR',
	'Remember for commit messages': 'Запамʼятати для повідомлень комітів',
	'Remember for PR titles and descriptions': 'Запамʼятати для назв і описів PR',
	'Remember for splitting with the agent': 'Запамʼятати для поділу з агентом',
	lowest: 'найнижчий',
	'Agent for this run': 'Агент для цього запуску',
	'· off': '· вимкнено',
	'Catalog unavailable': 'Каталог недоступний',
	'{provider} is off. The helper uses {model}.': '{provider} вимкнено. Помічник: {model}.',
	'Model “{model}” is unavailable in {provider}. The helper uses {default}.':
		'Моделі «{model}» немає в {provider}. Помічник: {default}.',
	'{provider} is off. Helper jobs are unavailable.':
		'{provider} вимкнено. Дії помічника недоступні.',
	Title: 'Заголовок',
	'GitHub status could not be read.': 'Не вдалося прочитати стан GitHub.',
	'Install GitHub CLI (gh) to create pull requests.':
		'Установи GitHub CLI (gh), щоб створювати PR.',
	'Sign in with gh auth login to use GitHub.':
		'Увійди через gh auth login, щоб користуватися GitHub.',
	'GitHub is unavailable': 'GitHub недоступний',
	'Push commits': 'Відправити коміти',
	Checks: 'Checks',
	Merged: 'Змерджено',
	Closed: 'Закрито',
	'A branch will be created automatically.': 'Branch буде створено автоматично.',
	'Uncommitted changes stay local and are not included in this PR.':
		'Незакомічені зміни залишаться локально й не ввійдуть у цей PR.',
	'Create PR': 'Створити PR',
	'Commits to push': 'Коміти для відправлення',
	'Update branch': 'Оновлення branch',
	'First push': 'Перший push',
	'Showing the most recent 100 commits.': 'Показано останні 100 комітів.',
	'New pull request': 'Новий PR',
	'Create branch': 'Створити branch',
	'This push updates PR': 'Цей push оновить PR',
	Description: 'Опис',
	Generate: 'Згенерувати',
	'Generate the title and description': 'Згенерувати заголовок і опис',
	'The description could not be generated. You can edit it and create the PR.':
		'Не вдалося згенерувати опис. Введи його вручну й створи PR.',
	'Submodule commits must be available upstream before merging:':
		'Перед злиттям коміти submodule мають бути доступні у віддаленому репозиторії:',
	'Create a branch, commit your changes, then create the PR.':
		'Створи branch, закоміть зміни, а потім створи PR.',
	passed: 'пройшло',
	failed: 'помилка',
	pending: 'триває',
	skipped: 'пропущено',
	cancelled: 'скасовано',
	'No checks': 'Перевірок немає',
	'This pull request has merge conflicts.': 'Цей PR має конфлікти злиття.',
	'Open on GitHub': 'Відкрити на GitHub',
	'Open PR': 'Відкрити PR',
	'Open form in browser': 'Відкрити форму в браузері',
	'Working (action)': 'Виконання',
	Push: 'Відправити',
	'No origin remote': 'Немає remote origin',
	'Commit changes first': 'Спочатку закоміть зміни',
	'Create a branch first': 'Спочатку створи branch',
	'Base branch is unavailable': 'Базова branch недоступна',
	'No commits ahead of base': 'Немає комітів попереду базової branch',
	'A pull request is already open': 'PR уже відкритий',
	// spec/pull-requests-and-ci#from-into: the `From → Into` pickers of the «New pull request» dialog; `Into` is the merge dialog's.
	From: 'Звідки',
	'Choose different branches': 'Вибери різні branch',
	// spec/pull-requests-and-ci#ready-card: «New PR» in the PR panel's header and the card of a branch ready for a PR.
	'New PR': 'Новий PR',
	'Ready for a PR': 'Готові до PR',
	'Hide until the next push': 'Сховати до наступного push',
	'pushed {time} ago': 'push {time} тому',
	'pushed just now': 'push щойно',
	'pushed yesterday': 'push вчора',

	Commit: 'Коміт',
	'Commit message': 'Повідомлення коміту',
	Committing: 'Створення коміту',
	// spec/remote-access-and-mobile#phone-commit, spec/remote-access-and-mobile#phone-comments: commit, push and line comments from the phone.
	Pushing: 'Відправлення',
	Pushed: 'Відправлено',
	'Could not push the commits.': 'Не вдалося відправити коміти.',
	'No changes to commit.': 'Немає змін для коміту.',
	'Open a file and tap a line to leave a comment for the agent.':
		'Відкрий файл і торкнись рядка, щоб лишити коментар агенту.',
	'Comment on this line': 'Коментар до цього рядка',
	'not sent': 'не надіслано',
	'Sent to the agent': 'Надіслано агенту',
	Committed: 'Закомічено',
	'Generate message': 'Згенерувати',
	Generating: 'Генерація',
	'Generate again': 'Згенерувати ще раз',
	'Commit preview': 'Перегляд коміту',

	'Wait for the agent to finish before committing':
		'Зачекай завершення роботи агента перед комітом',

	'Continue in a new task': 'Продовжити в новій задачі',
	'Continuation of': 'Продовження ←',
	'the conversation and the files as of {time}': 'розмова й файли станом на {time}',
	'the conversation as of {time}': 'розмова станом на {time}',
	'Continued in': 'Продовжено в →',
	'Task summary': 'Підсумок задачі',
	'Task diff': 'Зміни задачі',
	'Full patch': 'Повний патч',
	'As in': 'Як у',
	'Generating summary': 'Підготовка підсумку',
	'The summary could not be generated. You can start without it.':
		'Не вдалося підготувати підсумок. Можна запустити задачу без нього.',
	'Try again': 'Спробувати ще раз',
	// spec/notifications-slack-notes-and-schedules#note-split
	'Split into tasks': 'Розбити на задачі',
	'Reading the note': 'Читаю нотатку',
	'No tasks found in the note': 'У нотатці немає задач',
	'Could not split the note': 'Не вдалося розбити нотатку',
	'Could not create the tasks': 'Не вдалося створити задачі',
	'The Helper agent is off': 'Помічника вимкнено',
	'The Helper agent is out of quota': 'Помічник вичерпав ліміт',
	'Remove summary': 'Прибрати підсумок',
	'Remove diff': 'Прибрати зміни',
	'The patch was shortened to fit the attachment limit.': 'Патч скорочено до ліміту вкладення.',
	'Previous task unavailable': 'Попередня задача недоступна',
	'Related tasks': 'Повʼязані задачі',

	Repos: 'Repo',
	'Shown repos': 'Repo зі змінами',
	'Project defaults': 'Типові параметри проєкту',
	'Stop the task before changing write access.': 'Зупини задачу перед зміною прав запису.',
	Writable: 'Читання й запис',
	'Read-only': 'Лише читання',
	'read-only': 'лише читання',
	'Repo actions': 'Дії repo',
	// spec/task-window#repo-line: the lock of a repo another task holds; entering the main tree from the project menu.
	Busy: 'Зайнято',
	'Open main tree': 'Відкрити основне дерево',
	'Could not open the main tree.': 'Не вдалося відкрити основне дерево.',
	// spec/projects-and-board#repo-selection: a repo is either in the task or not.
	'Add to the task': 'Додати в задачу',
	'Remove from the task': 'Прибрати із задачі',
	'Outside the task': 'Поза задачею',
	'outside the task': 'поза задачею',
	'Stop the task before changing its repos.': 'Зупини задачу перед зміною repo.',
	// spec/projects-and-board#external-folders: a folder from outside the project, with or without git.
	'Add folder': 'Додати теку',
	'no git': 'без git',
	'Repos and folders': 'Repo і теки',
	'The folder is unavailable': 'Тека недоступна',
	// spec/tasks#sheet-layout, spec/tasks#sheet-footer: the launch sheet in two columns.
	from: 'від',
	'file, agent or someone from the crew': 'файл, агент або учасник бригади',
	Mention: 'Згадка',
	'Slash commands': 'Slash-команди',
	'Commands appear once the agent starts': 'Команди доступні після запуску агента',
	Skills: 'Скіли',
	'MCP tools': 'MCP-інструменти',
	'skill (kind)': 'скіл',
	'slash command (kind)': 'slash-команда',
	'MCP tool (kind)': 'MCP-інструмент',
	'Works only as the first word of the message.': 'Лише на початку повідомлення.',
	Actions: 'Дії',
	'MCP server': 'MCP-сервер',
	'Preliminary list: the agent has not started': 'Попередній список. Агент не запущено.',
	'Browser screenshot': 'Знімок браузера',
	'Simulator screenshot': 'Знімок симулятора',
	'Worktree actions': 'Дії worktree',
	'Remove the worktree?': 'Прибрати worktree?',
	Remove: 'Прибрати',
	"The task's copy of the repos will be removed. Branches and commits stay, and the next start prepares a new worktree.":
		'Копії repo буде видалено. Branch і коміти зберігаються. Наступний запуск створить worktree.',
	'Stop the task before removing its worktree.': 'Зупини задачу, перш ніж прибирати її worktree.',
	'The agent may write to this repo': 'Агент може писати в це репо',
	'Hidden from the diff': 'Поза змінами',
	'Open first change': 'Відкрити першу зміну',
	'A repo found after setup comes in read-only.':
		'Нові repo після налаштування доступні лише для читання.',

	'Detached HEAD': 'Detached HEAD',
	'No repositories': 'Немає репозиторіїв',
	'Repo warnings': 'Попередження repo',
	'A read-only repo changed.': 'Змінився repo лише для читання.',
	'Repo locks could not be read.': 'Не вдалося перевірити блокування repo.',
	'Repo is busy': 'Repo зайнятий',
	'is busy with the task': 'зайнятий задачею',
	'It took the lock {minutes} min ago.': 'Заблоковано {minutes} хв тому.',
	'Isolate in a worktree': 'Ізолювати у worktree',
	'Wait in queue': 'Стати в чергу',
	'Work despite the lock': 'Працювати попри лок',
	'Waiting for the lock': 'Чекає звільнення repo',
	// spec/agents-and-providers#tools-awareness: the line of a crew worker queued for the project's one simulator device.
	'Waiting for the simulator': 'Чекає симулятор',
	'This task has already used its workspace. Create a new task to use a worktree.':
		'Ця задача вже працювала у своєму середовищі. Щоб використати worktree, створи нову задачу.',
	'The task works in its own copy of every repo and takes no locks. Preparation takes longer, because each repository gets a branch and the setup command runs.':
		'Окремі копії repo без блокувань. Створення branch і команда підготовки подовжують запуск.',
	'The task waits and starts by itself when the lock is free. If the task that holds the lock dies, the queue notices within 3 seconds.':
		'Запуск після звільнення repo. Збій іншої задачі виявляється протягом 3 секунд.',
	'Both tasks write to one repo. The diff of this task will show the changes of the other one, and the other way round. While this lasts, the repo is marked contended and both diffs carry a warning.':
		'Обидві задачі змінюють один repo. Їхні зміни змішуються; обидві показують попередження.',
	// spec/notifications-slack-notes-and-schedules#repo-contention: a contended repo is a chip (composer footer, Changes heading) with a popover, not a banner.
	'Mixed changes': 'Змішані зміни',
	'{repo} · mixed changes': '{repo} · змішані зміни',
	'{repos} · mixed changes': '{repos} · змішані зміни',
	'Mixed changes: {repos}': 'Змішані зміни: {repos}',
	'this task': 'ця задача',
	'Got it': 'Зрозуміло',
	'The tasks write to one repo without isolation. Each diff also shows the others’ changes.':
		'Задачі змінюють один repo без ізоляції. Кожен диф містить зміни всіх задач.',
	'Opened because another task writes to this repo.':
		'Автоматично відкрито через запис іншої задачі в repo.',
	'Opens by itself when another task joins the repo.':
		'Відкривається, коли інша задача починає запис у repo.',

	'Running setup': 'Налаштування',
	'Creating working copies': 'Створення робочих копій',
	'Setup log': 'Журнал налаштування',
	'No setup output yet.': 'Виводу налаштування ще немає.',
	Preparing: 'Підготовка',
	'Preparing workspace': 'Підготовка середовища',
	'Cancel preparation': 'Скасувати підготовку',
	'Preparation failed': 'Підготовка не вдалася',
	'Launch options': 'Параметри запуску',
	Isolation: 'Ізоляція',
	'The agent works in its own copy. Your branch does not change.':
		'Агент працює у власній копії. Твоя branch не змінюється.',
	'The agent writes straight into your project folder.': 'Агент пише просто в теку проєкту.',
	'From (branch)': 'Від branch',
	'Own copy from {ref}': 'Власна копія від {ref}',
	'Own copy': 'Власна копія',
	'In the project folder': 'У теці проєкту',
	'The draft is kept': 'Чернетка зберігається',
	'What do we do in': 'Що робимо в',
	'The task in': 'Задача в',
	'Describe the task: @ a file, an agent or someone from the crew':
		'Опиши задачу: @ файл, агент або хтось із бригади',
	'All settings': 'Усі налаштування',
	'Reset changes': 'Скинути зміни',
	'How to start': 'Як почати',
	'The agent gets to work at once.': 'Агент одразу береться до роботи.',
	'You start it when you have time.': 'Запустиш, коли буде час.',
	'Once, at the time you choose.': 'Один раз у вибраний час.',
	'Who does it': 'Хто робить',
	'Where it works': 'Де працює',
	'None chosen': 'Нічого не вибрано',
	'Files and images can be pasted or dragged in.':
		'Файли й зображення можна вставити або перетягнути.',
	'⌘↩ starts the task. Files and images can be pasted or dragged in.':
		'{shortcut} запускає задачу. Файли й зображення можна вставити або перетягнути.',
	'Where it works and the repos are remembered for the project. The rest is for this task only.':
		'Де працює задача і вибрані repo запамʼятовуються для проєкту. Решта лише для цієї задачі.',
	'No isolation': 'Без ізоляції',
	Worktree: 'Worktree',
	'Branch name': 'Назва branch',
	'Base ref': 'Базова ревізія',
	'Setup command': 'Команда підготовки',
	Repo: 'Repo',
	'Launch settings are saved for this project.': 'Зберігає параметри запуску для проєкту.',
	'Enter a valid ASCII branch name.': 'Введи коректну назву branch символами ASCII.',
	'A Git repository is required for worktree isolation.':
		'Для ізоляції у worktree потрібен Git-репозиторій.',
	Provider: 'Провайдер',
	'Launch in': 'Запускати в',
	'Close task': 'Закрити задачу',
	'Reopen closed tab': 'Відкрити закриту вкладку',
	'Jump to source': 'Перейти до файла',
	'Next agent mode': 'Наступний режим агента',
	// spec/notifications-slack-notes-and-schedules#notification-center: the notification center.
	Earlier: 'Раніше',
	'Mark all as read': 'Позначити все прочитаним',
	'Clear (notices)': 'Очистити',
	'Dismiss (notice)': 'Прибрати',
	'Answer (notice)': 'Відповісти',
	'Notification settings': 'Налаштування сповіщень',
	'No notifications': 'Немає сповіщень',
	'No unread notifications': 'Немає непрочитаних',
	'History is empty': 'Історія порожня',
	'{n} m': '{n} хв',
	'{n} h': '{n} год',
	'Next agent needing you': 'Наступний агент, що чекає відповіді',
	'Previous agent needing you': 'Попередній агент, що чекає відповіді',
	'Next document': 'Наступний документ',
	'Previous document': 'Попередній документ',
	'Toggle sidebar': 'Показати/сховати сайдбар',
	'Toggle the right side': 'Показати/сховати праву частину',
	'Toggle the editor': 'Показати/сховати редактор',
	'Hide the editor': 'Сховати редактор',
	'Show the editor': 'Показати редактор',
	'Hide the right side': 'Сховати праву частину',
	'Show the right side': 'Показати праву частину',
	'Hide panel': 'Сховати панель',
	'Hide sidebar': 'Сховати сайдбар',
	'Show sidebar': 'Показати сайдбар',
	'Filter tasks': 'Фільтр задач',
	Substitutions: 'Заміни',
	'Show Substitutions': 'Показати заміни',
	'Smart Quotes': 'Розумні лапки',
	'Smart Dashes': 'Розумні тире',
	'Text Replacement': 'Заміна тексту',
	Speech: 'Мовлення',
	'Start Speaking': 'Почати читання',
	'Stop Speaking': 'Зупинити читання',
	Edit: 'Правка',
	Cut: 'Вирізати',
	Copy: 'Копіювати',
	Paste: 'Вставити',
	'Paste and match style': 'Вставити й узгодити стиль',
	'Select all': 'Вибрати все',
	Window: 'Вікно',
	Minimize: 'Згорнути',
	Zoom: 'Змінити розмір',
	'Bring all to front': 'Усі вікна наперед',
	'Toggle full screen': 'Повноекранний режим',
	'Developer tools': 'Інструменти розробника',
	Theme: 'Тема',
	System: 'Системна',
	Light: 'Світла',
	Dark: 'Темна',
	Accent: 'Акцент',
	Blue: 'Синій',
	Indigo: 'Індиго',
	Purple: 'Фіолетовий',
	Pink: 'Рожевий',
	Teal: 'Бірюзовий',
	Yellow: 'Жовтий',
	Graphite: 'Графіт',
	Terminal: 'Термінал',
	Font: 'Шрифт',
	'System mono': 'Системний моно',
	Size: 'Розмір',
	'Line height': 'Висота рядка',
	'Scroll speed': 'Швидкість прокрутки',
	'Font weight': 'Насиченість',
	'Light weight': 'Світла',
	Regular: 'Звичайна',
	Medium: 'Середня',
	Semibold: 'Напівжирна',
	Ligatures: 'Лігатури',
	Interface: 'Інтерфейс',
	// spec/appearance#chat-text-size: Settings ▸ Appearance ▸ Chat — back to following the interface's size.
	'Match interface': 'Як в інтерфейсі',
	'System font': 'Системний шрифт',
	'Search fonts': 'Пошук шрифтів',
	'No fonts match': 'Шрифтів не знайдено',
	'This font is unavailable. Using the system font.': 'Шрифт недоступний. Застосовано системний.',
	'Installed fonts could not be loaded.': 'Не вдалося завантажити встановлені шрифти.',
	'This font is unavailable. Using system mono.':
		'Шрифт недоступний. Застосовано системний моноширинний.',
	'This font does not include every box-drawing character.':
		'У цьому шрифті бракує деяких символів для малювання рамок.',
	'Unavailable fonts: {fonts}. Using the system font.':
		'Недоступні шрифти: {fonts}. Використовується системний шрифт.',
	'Increase font size': 'Збільшити розмір шрифту',
	'Decrease font size': 'Зменшити розмір шрифту',
	'Reset font size': 'Скинути розмір шрифту',
	'Toolbar labels': 'Підписи кнопок',
	'Icons only': 'Лише іконки',
	'Icons and names': 'Іконки з назвами',
	'Compact toolbar. Hover over an icon to see its name.': 'Назви кнопок при наведенні.',
	'Names beside surface icons. Labels collapse in narrow windows.': 'У вузьких вікнах приховані.',
	'Interface language': 'Мова інтерфейсу',
	'Follow system': 'Як у системі',
	'Settings sections': 'Розділи налаштувань',
	'The language will change after restart.': 'Зміна мови потребує перезапуску.',
	Restart: 'Перезапустити',
	'The settings could not be loaded.': 'Не вдалося прочитати налаштування.',
	'The settings could not be saved.': 'Не вдалося зберегти налаштування.',
	'The app could not restart.': 'Не вдалося перезапустити застосунок.',
	'About Brigadir': 'Про Бригадир',
	Services: 'Служби',
	'Hide Brigadir': 'Сховати Бригадир',
	'Hide Others': 'Сховати інші',
	'Show All': 'Показати всі',
	'Quit Brigadir': 'Завершити Бригадир',

	'The agent exited with code {code}.': 'Агент завершив роботу з кодом {code}.',
	'The terminal could not be opened.': 'Не вдалося відкрити термінал.',
	'Installing {agent}': 'Встановлення {agent}',
	'The agent installation is incomplete.': 'Встановлення агента не завершено.',
	'Starting {agent}': 'Запускається {agent}',
	'Opening terminal': 'Відкривається термінал',
	'Checking the saved session.': 'Перевірка збереженої сесії.',
	'The agent is starting in this task’s terminal.': 'Агент запускається в терміналі цієї задачі.',
	'Continue the saved agent session in the terminal.': 'Продовж збережену сесію в терміналі.',
	'Start the agent to work on this task in the terminal.': 'Запусти агента в терміналі задачі.',
	tokens: 'токенів',
	'The agent reports total context usage without a breakdown.': 'Без розбивки.',
	'This file was edited by you. There is no agent turn.': 'Твоя правка. Без турну агента.',
	'These lines were edited by you. There is no agent turn.': 'Твої правки. Без турну агента.',
	'will be deleted along with the general note. This cannot be undone.':
		'буде видалено разом із загальною нотаткою. Це не скасувати.',
	'will be deleted. This cannot be undone.': 'буде видалено. Це не скасувати.',
	'The review changed. Cancel and check the comments before deleting.':
		'Ревʼю змінилося. Скасуй видалення й перевір коментарі.',
	'The general note draft will be deleted. This cannot be undone.':
		'Чернетку загальної нотатки буде видалено. Це не скасувати.',
	'Review comments': 'Коментарі рев’ю',
	'No review comments yet': 'Ще немає коментарів рев’ю',
	'Select lines in the editor or diff to add a comment.':
		'Виділи код у редакторі чи дифі, щоб прокоментувати.',
	'Continue with a new agent': 'Продовжити з новим агентом',
	'Duplicate task': 'Дублювати',
	'Show task diff': 'Показати зміни',
	'Open task': 'Відкрити задачу',
	'Copy task title': 'Копіювати назву задачі',
	'Delete task': 'Видалити задачу',
	'Remove project': 'Прибрати проєкт',
	'Local history will move to Trash. Repository files will stay in place. Running agents and terminals will stop.':
		'Локальну історію буде перенесено до Смітника. Файли репозиторію залишаться на місці. Запущені агенти й термінали буде зупинено.',
	'Task worktrees will be removed; branches stay.':
		'Worktree задач буде прибрано, branch лишаються.',
	'Crew workers are deleted too: {n}.': 'Воркерів бригади теж буде видалено: {n}.',
	'Uncommitted changes in worktrees will be lost: {files}.':
		'Незакомічені зміни у worktree буде втрачено: {files}.',
	'Diff options': 'Параметри змін',
	'Compare snapshots': 'Порівняння знімків',
	'From first to latest snapshot': 'Від першого до останнього знімка',
	Navigate: 'Навігація',
	'Next tool or hunk': 'Наступний виклик або хунк',
	'Previous tool or hunk': 'Попередній виклик або хунк',
	'Next turn': 'Наступний турн',
	'Previous turn': 'Попередній турн',
	'Conversation turns': 'Турни розмови',
	'Expand conversation': 'Розгорнути розмову',
	'Collapse conversation': 'Згорнути розмову',
	'To latest': 'До останнього',
	'Only the last 128 KiB are shown.': 'Показано лише останні 128 KiB.',
	'Tool output': 'Вивід інструмента',
	'Tool output is unavailable.': 'Вивід інструмента недоступний.',
	'Copy response': 'Копіювати відповідь',
	'Turn actions': 'Дії турну',
	'Open current diff': 'Відкрити поточні зміни',
	'This file has no changes in the current snapshot.': 'У поточному знімку цей файл не має змін.',
	'Open link': 'Відкрити посилання',
	'Open in system browser': 'Відкрити в системному браузері',
	'Open in task browser': 'Відкрити в браузері задачі',
	'⌘+click opens the link': '{shortcut} відкриває посилання',
	'Copy link': 'Копіювати посилання',
	// spec/appearance#evolution-redesign: the menu of a PR list row.
	'Copy branch name': 'Копіювати назву branch',
	'Copy message': 'Копіювати повідомлення',
	'Reply with quote': 'Відповісти з цитатою',
	'Copy image': 'Копіювати зображення',
	'Copy code': 'Копіювати код',
	'Collapse code': 'Згорнути код',
	'Expand code': 'Розгорнути код',
	Code: 'Код',
	Copied: 'Скопійовано',
	'The text could not be copied.': 'Не вдалося скопіювати текст.',
	'Attach files': 'Прикріпити файли',
	'The files could not be attached. Check the attachment limits.':
		'Не вдалося прикріпити файли. Перевір ліміти вкладень.',
	'Pasted image': 'Вставлене зображення',
	'could not be opened': 'не вдалося відкрити',
	'The image could not be opened': 'Не вдалося відкрити зображення',
	'The attachment file is gone from the task data or has changed.':
		'Файла вкладення вже немає в даних задачі або його змінено.',
	'Previous image': 'Попереднє зображення',
	'Next image': 'Наступне зображення',
	'Message images': 'Зображення повідомлення',
	// spec/chat#image-marks: drawing on an unsent picture in the image viewer.
	'Drawing tools': 'Інструменти малювання',
	Pencil: 'Олівець',
	Arrow: 'Стрілка',
	'Frame (drawing)': 'Рамка',
	'Text (drawing)': 'Текст',
	'Hide an area': 'Закрити ділянку',
	'Drawing color': 'Колір малювання',
	'Undo (drawing)': 'Скасувати',
	'Text on the picture': 'Текст на зображенні',
	'Add to message': 'Додати в повідомлення',
	'Could not save the drawing.': 'Не вдалося зберегти малюнок.',
	'Release to attach': 'Відпусти, щоб прикріпити',
	'Up to 10 files, 8 MB together; images up to 4 MB':
		'До 10 файлів, разом 8 МБ. Зображення до 4 МБ.',
	'The image could not be attached. Check the attachment limits.':
		'Не вдалося прикріпити зображення. Перевір ліміти вкладень.',
	'Up to 10 files, 8 MB total; images up to 4 MB.': 'До 10 файлів, разом 8 МБ. Зображення до 4 МБ.',
	'Agent options': 'Параметри агента',
	'Fast on': 'Fast on',
	'Fast off': 'Fast off',
	// spec/composer#agent-capsule: the capsule shows Fast only when it is on, so the segment is the name alone.
	Fast: 'Fast',
	'Task repos': 'Repo задачі',
	Compact: 'Компактно',
	Full: 'Повністю',
	'Capsule view': 'Вигляд капсули',
	On: 'Увімкнено',
	repos: 'repo',
	on: 'увімкнено',
	off: 'вимкнено',
	'Add context from files': 'Додати контекст із файлів',
	'Queued messages': 'Повідомлення в черзі',
	'The queue is paused.': 'Чергу призупинено.',
	'Resume queue': 'Продовжити чергу',
	'Add to queue': 'Додати в чергу',
	// spec/composer-steering-queue-and-ghost#steering-hold: send now or queue while the agent works.
	'Send now': 'Надіслати зараз',
	'To the queue': 'В чергу',
	'The agent sees it at its next step': 'Надсилання на наступному кроці агента',
	'Waits until the agent finishes': 'Надсилання після завершення турну',
	'Send now · ↩ · To the queue · {queue}': 'Надіслати зараз · ↩ · В чергу · {queue}',
	'↩ send now · {queue} to the queue': '↩ надіслати зараз · {queue} в чергу',
	'↩ send now': '↩ надіслати зараз',
	'↩ to the queue': '↩ в чергу',
	// spec/composer#agent-capsule: the empty composer teaches its keys; {send} and {newline} come from the keymap helper.
	'{send} send · {newline} new line · @ files · / commands':
		'{send} надіслати · {newline} новий рядок · @ файли · / команди',
	// spec/composer#agent-capsule: the context popover sends /compact.
	'Compact (conversation)': 'Стиснути',
	'Sends /compact: the agent summarises the conversation and frees context':
		'Стиснути розмову (/compact)',
	'Waiting for the agent': 'Чекає агента',
	'Arrives after you answer the request': 'Надсилання після відповіді на запит',
	'Edit message': 'Редагувати повідомлення',
	'Remove message': 'Прибрати повідомлення',
	'Edit queued message': 'Редагувати повідомлення в черзі',
	'Edit queued review': 'Редагувати ревʼю в черзі',
	'Remove queued message': 'Прибрати повідомлення з черги',
	'The draft cannot hold this queued message.': 'Це повідомлення не вміщується в чернетку.',
	'Comment location is unavailable.': 'Позиція коментаря недоступна.',
	'The chat draft could not be saved.': 'Не вдалося зберегти чернетку чату.',
	'The chat draft could not be read.': 'Не вдалося прочитати чернетку чату.',
	'The general note draft will also be removed.': 'Чернетку загальної нотатки також буде видалено.',
	'Delete all review comments?': 'Видалити всі коментарі ревʼю?',
	'Delete all': 'Видалити всі',
	'Remove file comments': 'Прибрати коментарі файла',
	'Show comments': 'Показати коментарі',
	'Review files': 'Файли ревʼю',
	'Unknown repository': 'Невідомий репозиторій',
	You: 'Ти',
	Pending: 'Очікує',
	Draft: 'Чернетка',
	'Base snapshot': 'Базовий знімок',
	'To composer': 'У композер',
	'Open terminal here': 'Відкрити термінал тут',
	'Copy relative path': 'Копіювати відносний шлях',
	'Copy absolute path': 'Копіювати абсолютний шлях',
	'Copy path:line': 'Копіювати шлях:рядок',
	'Hide console': 'Сховати консоль',
	'Hide browser': 'Сховати браузер',
	'Select result': 'Вибрати',
	'Open result': 'Відкрити',
	'Switch tab': 'Змінити вкладку',
	'Filter the tree': 'Фільтр файлів',
	'Open Changes': 'Відкрити Зміни',
	'Hide ignored files': 'Сховати ігноровані файли',
	'Ignored files are shown': 'Ігноровані файли показані',
	'Ignored files are hidden': 'Ігноровані файли сховані',
	Hide: 'Сховати',
	Show: 'Показати',
	'Create snapshot and refresh changes': 'Створити знімок і оновити зміни',
	'Open in default browser': 'Відкрити в системному браузері',
	'Show ignored files': 'Показати ігноровані файли',
	// spec/task-window#detached-panel: a panel tab in a window of its own.
	'Open in a separate window': 'Відкрити в окремому вікні',
	'Return to the main window': 'Повернути в головне вікно',
	'Opened in a separate window': 'Відкрито в окремому вікні',
	'Return here': 'Повернути сюди',
	'No task is open': 'Жодна задача не відкрита',
	'{tab} — {task}': '{tab} — {task}',
	Ignored: 'Ігнорується',
	Modified: 'Змінено',
	Added: 'Додано',
	Deleted: 'Видалено',
	Renamed: 'Перейменовано',
	Untracked: 'Не відстежується',
	Conflict: 'Конфлікт',
	'Expand folder': 'Розгорнути теку',
	'Collapse folder': 'Згорнути теку',
	'Tool diff': 'Зміни інструмента',
	'The tool diff could not be read.': 'Не вдалося прочитати зміни інструмента.',
	'You can give a task to one agent or to a crew. The foreman divides the task between the agents and accepts their work.':
		'Один агент або бригада.',
	'gives work and accepts it': 'доручає й приймає',
	'Select a provider': 'Вибери провайдера',
	// spec/settings-modules-and-onboarding#intro-steps: the Crew step's footer when the built-in templates could not be read.
	'Could not read the role templates.': 'Не вдалося прочитати шаблони ролей.',
	Developers: 'Розробники',
	'Turn on a second agent to use two providers in one crew.':
		'Увімкни другого агента, щоб розвести бригаду між провайдерами.',
	'One crew can use agents from different providers. Set the model and effort in Settings ▸ Templates.':
		'Агенти різних провайдерів в одній бригаді.',
	'To use a crew, press ⌘N and select Foreman. You make your own crew in the crew editor.':
		'Вибери «Бригадир» у новій задачі.',
	'divides and accepts': 'ділить і приймає',
	'writes code': 'пише код',
	'writes no code': 'коду не пише',
	'CSV export': 'CSV-експорт',
	'Table button': 'Кнопка в таблиці',
	'checks both': 'перевіряє обидві',
	'There are two independent parts. I give them to two developers. The reviewer checks both.':
		'Тут дві незалежні частини. Даю їх двом розробникам, ревʼюер перевірить обидві.',
	'2 parts': '2 частини',
	'Export button in the table': 'Кнопка в таблиці',
	'The reviewer checks both': 'Ревʼюер перевіряє обидві',
	Started: 'Запущено',
	'Developer 1 started · CSV export': 'Розробник 1 почав · CSV-експорт',
	'Developer 2 started · Table button': 'Розробник 2 почав · Кнопка в таблиці',
	'Chat and changes': 'Чат і зміни',
	'Chat, editor and changes': 'Чат, редактор і зміни',
	Next: 'Далі',
	'Other font': 'Інший шрифт',
	crew: 'бригада',
	'12 min': '12 хв',
	'2 d': '2 дн',
	'2 parts for 2 agents · The reviewer checks both':
		'2 частини для 2 агентів · Ревʼюер перевіряє обидві',
	'A button in the orders table toolbar.': 'Кнопка в тулбарі таблиці замовлень.',
	'A free second coffee for regular guests.': 'Друга кава в подарунок для постійних гостей.',
	'Add an Export button to the orders table toolbar. It calls ordersToCsv. Your files: orders/OrdersTable.tsx.':
		'Додай кнопку «Експорт» у тулбар таблиці замовлень, вона викликає ordersToCsv. Твої файли: orders/OrdersTable.tsx.',
	'Add ordersToCsv(rows) to orders/export.ts: an id,total header and one line for each order. Your files: orders/export.ts.':
		'Додай ordersToCsv(rows) в orders/export.ts: заголовок id,total і рядок на кожне замовлення. Твої файли: orders/export.ts.',
	'Color tokens from kit and a switch in the profile.':
		'Токени кольорів з kit і перемикач у профілі.',
	'Daily reports count from UTC, not from the venue time.':
		'Звіти за день рахують від UTC, а не від часу закладу.',
	Default: 'Типовий',
	'Drag a folder here, or': 'Перетягни теку сюди або',
	'Full prompt': 'Весь промпт',
	'Put kit and apps/* in one workspace and remove duplicate dependencies.':
		'Перенести kit і apps/* на один workspace, прибрати дублікати залежностей.',
	'Ready · signed in with ChatGPT': 'Готовий · вхід через ChatGPT',
	'Ready · signed in with Claude Code': 'Готовий · вхід через Claude Code',
	'The menu comes from a CDN and refreshes on publish.':
		'Меню віддається з CDN, інвалідація при публікації.',
	'does it': 'виконує',
	'One agent will work. You can see it in the chat.': 'Один агент у чаті.',
	'Both agents are ready. The chat shows the default one.': 'Обидва агенти готові.',
	Settings: 'Налаштування',
	'Show the intro again': 'Повторити налаштування',
	General: 'Загальні',
	Keyboard: 'Клавіші',
	Keymap: 'Набір',
	Customize: 'Налаштувати',
	changed: 'змінено',
	'Code theme': 'Тема коду',
	'Font styles': 'Накреслення',
	'Default agent': 'Типовий агент',
	'Isolation for CLI tasks': 'Ізоляція задач у CLI',
	'Choose a keymap and change any shortcut. You see conflicts at once.':
		'Набір поєднань, редагування й перевірка конфліктів.',
	'Search an action or a shortcut': 'Шукати дію або поєднання',
	'Nothing found': 'Нічого не знайдено',
	'Press keys': 'Натисни клавіші',
	'Reset to keymap': 'Повернути з набору',
	'{key} is already used by “{name}”.': '{key} уже використовується для «{name}».',
	'{key} is reserved by macOS: {name}.': '{key} зайняте macOS: {name}.',
	'{key} is reserved by the app: {name}.': '{key} зайняте застосунком: {name}.',
	Spotlight: 'Spotlight',
	'App Switcher': 'перемикач програм',
	Quit: 'вихід з програми',
	'Toggle Developer Tools': 'інструменти розробника',
	'VS Code': 'VS Code',
	IntelliJ: 'IntelliJ',
	Ready: 'Готовий',
	'Not found': 'Не знайдено',
	'Get started': 'Почати',
	Folder: 'Тека',
	'Separate repo': 'Окремий репо',
	Submodule: 'Сабмодуль',
	Root: 'Корінь',
	'5 hr': '5 год',
	'3 min': '3 хв',
	'1 d': '1 дн',
	'214 lines': '214 рядків',
	'Add a CSV export for orders': 'Додай експорт замовлень у CSV',
	'All set': 'Усе готово',
	'Another folder': 'Інша тека',
	'Brigadir runs agents through their CLIs and works only with your subscription. API keys are not supported.':
		'Агенти працюють через CLI з підпискою. API-ключі не підтримуються.',
	'Checking git and GitHub CLI': 'Перевірка Git і GitHub CLI',
	'Choose a folder with code. Brigadir finds every git repository inside it.':
		'Вибери теку з кодом для пошуку repo.',
	'Choose a folder': 'Вибрати теку',
	'Choose how you follow your tasks.': 'Вибери, як стежити за задачами.',
	'Code font and colors. The diff uses the same theme.':
		'Шрифт і кольори коду в редакторі та змінах.',
	'Completion, go to definition, problems. About 0.45 GB of memory for each project.':
		'Доповнення коду, визначення й діагностика. Орієнтовно 0,45 ГБ на проєкт.',
	'Dark theme for the admin': 'Темна тема для адмінки',
	'Done. The Export button is now in the table toolbar.':
		'Готово. Кнопка «Експорт» тепер у тулбарі таблиці.',
	'Each task gets its own worktree and branch.':
		'Кожна задача у своєму worktree і на своїй branch.',
	'First project': 'Перший проєкт',
	'Fix the time zone in reports': 'Виправити часовий пояс у звітах',
	'Format on save': 'Форматувати при збереженні',
	'Found ': 'Знайшли ',
	'Git and GitHub': 'Git і GitHub',
	'Git and GitHub CLI are ready.': 'Git і GitHub CLI готові.',
	'Git is ready. You can install GitHub CLI later.': 'Git готовий.',
	'I will look at how the orders table is built now.':
		'Подивлюсь, як зараз будується таблиця замовлень.',
	Intro: 'Початкові налаштування',
	'Keyboard shortcuts': 'Клавіші',
	Larger: 'Більше',
	Later: 'Пізніше',
	'Look at the window: it changes as you choose.': 'Тема, акцент, розмір тексту й макет.',
	'Looking for agents on this Mac': 'Пошук агентів',
	'Loyalty 1+1': 'Loyalty 1+1',
	'Menu cache on a CDN': 'Кеш меню на CDN',
	'Move to a pnpm workspace': 'Міграція на pnpm workspace',
	'No banners. A task that waits for you glows in the sidebar.':
		'Без банерів. Задачі, що чекають відповіді, позначені в сайдбарі.',
	'Not found. You need it for pull requests and checks.': 'Не знайдено. Потрібен для PR і checks.',
	'Not requested yet. macOS asks one time.': 'Дозвіл ще не запитано.',
	'Notifications are allowed': 'Сповіщення дозволено',
	'Orders CSV export': 'Експорт замовлень у CSV',
	'Orders export': 'Експорт замовлень',
	'Go through again': 'Пройти ще раз',
	'Settings are always in ': 'Налаштування будь-коли в ',
	'Signed in to github.com': 'Увійшли в github.com',
	Smaller: 'Менше',
	'Start work': 'Почати роботу',
	'Text size': 'Розмір тексту',
	'The agent asks: “Remove the old API?”': 'Агент питає: «Прибрати старий API?»',
	'The agent finished a turn · 2 files, +48 −3': 'Агент закінчив турн · 2 файли, +48 −3',
	'The agent works in the project folder. You can change this for each task.':
		'Робота в теці проєкту.',
	'The chat shows the default one.': 'Типового видно в чаті.',
	'The diff shows all that the agent changed since the task started.':
		'Усі зміни від початку задачі.',
	'The diff shows only uncommitted changes, as git status does.': 'Незакомічені зміни.',
	'The project Prettier. If there is none, the language server.':
		'Prettier проєкту або мовний сервер, якщо Prettier немає.',
	'The repositories appear in the sidebar on the left.': 'Знайдені repo в сайдбарі.',
	'There is no agent. You need at least one.': 'Потрібен хоча б один агент.',
	'You need an agent to continue. Install Claude Code or Codex, then check again.':
		'Установи Claude Code або Codex і перевір ще раз.',
	now: 'зараз',
	'since last commit': 'від останнього коміту',
	'since task start': 'від старту задачі',
	'this is how a task looks': 'так виглядатиме задача',
	Looking: 'Пошук',
	'Not found on this Mac': 'Не знайдено на компʼютері',
	'Found. You need to sign in.': 'Знайдено. Потрібно увійти.',
	'Downloads on the first launch': 'Завантажиться при першому запуску',
	// The environment check itself failed (intro, Settings ▸ Agents).
	'Not checked': 'Не перевірено',
	'Could not check the agents.': 'Не вдалося перевірити агентів.',
	'Check again. You can also set up the agents later in Settings ▸ Agents.':
		'Перевір ще раз. Агентів можна налаштувати й пізніше: Налаштування ▸ Агенти.',
	'How to install': 'Як встановити',
	Check: 'Перевірити',
	'Task layout': 'Макет задачі',
	// spec/chat#calls-in-chat: which tool calls the chat shows — Settings ▸ Appearance, View, and the turn footer's list.
	'Calls in chat': 'Виклики в чаті',
	'Show all (calls)': 'Показувати всі',
	'Errors only': 'Лише помилки',
	'Hide all (calls)': 'Сховати всі',
	'All tool calls and thoughts.': 'Усі виклики інструментів і думки.',
	'The agent’s text and failed calls.': 'Текст агента й невдалі виклики.',
	'Only the agent’s text.': 'Лише текст агента.',
	'Two columns': 'Два стовпці',
	'Three columns': 'Три стовпці',
	// spec/task-window-workspace#two-columns: the layout choice — Layout ▾, Settings ▸ Appearance, the intro — and the pinned Chat tab of two columns.
	'The chat is the first tab of the work area.': 'Чат — перша вкладка робочої області.',
	'The chat, the work area and the panel side by side.': 'Чат, робоча область і панель поруч.',
	'Chat as a tab': 'Чат вкладкою',
	'Chat as a column': 'Чат стовпцем',
	'Open chat': 'Відкрити чат',
	'Resize chat': 'Змінити ширину чату',
	'Resize the files': 'Змінити ширину файлів',
	'Resize the list': 'Змінити ширину списку',
	'Resize sidebar': 'Змінити ширину сайдбару',
	// spec/task-window#narrow-toolbar: «…» of the narrow task toolbar and the Panel section of its menu.
	More: 'Ще',
	Panel: 'Панель',
	Panels: 'Панелі',
	'Panels (closed)': 'Панелі (закрито)',
	'Close panel': 'Закрити панель',
	Documents: 'Документи',
	'Close diff': 'Закрити зміни',
	'Files panel': 'Панель файлів',
	'Open a project': 'Відкрити проєкт',
	'Some repositories are unavailable.': 'Деякі репозиторії недоступні.',
	'Toggle diff layout': 'Перемкнути вигляд змін',
	'Expand all context': 'Розгорнути весь контекст',
	'Collapse all context': 'Згорнути весь контекст',
	'Comment on selection': 'Коментувати виділення',
	'Next hunk': 'Наступний хунк',
	'Previous hunk': 'Попередній хунк',
	'Focus address': 'Фокус на адресу',
	'Find in view': 'Пошук у поточній панелі',
	'Previous match': 'Попередній збіг',
	'Next match': 'Наступний збіг',
	'Review requested from you': 'Запит на твоє ревʼю',
	'New commits': 'Нові коміти',
	'CI failed twice in a row': 'Дві помилки CI поспіль',
	'New PR comment': 'Новий коментар у PR',
	'Merge conflict': 'Конфлікт мерджу',
	'Bot mentioned': 'Згадка бота',
	'Message contains': 'Повідомлення містить',
	'Reaction added': 'Додано реакцію',
	Everyone: 'Усі',
	'Only these people': 'Лише ці люди',
	'Everyone except': 'Усі, крім',
	'Only PRs from Brigadir tasks': 'Лише PR із задач Бригадира',
	'From tasks': 'Із задач',
	Authors: 'Автори',
	'Channel ID': 'ID каналу',
	'Member ID': 'ID учасника',
	'Member IDs': 'ID учасників',
	Phrase: 'Фраза',
	Emoji: 'Емодзі',
	'In the thread': 'У треді',
	'Post to Slack': 'Написати в Slack',
	'Ask before posting': 'Запитувати перед надсиланням',
	'Post without asking': 'Надсилати без запиту',
	'Connect Slack first': 'Спочатку підключи Slack',
	'Could not post to Slack.': 'Не вдалося написати в Slack.',
	'Some pull requests are missing': 'Деякі PR відсутні',
	'Review existing PRs': 'Переглянути наявні PR',
	'GitHub events': 'Події GitHub',
	'Comma-separated; * matches any part.': 'Розділяй комами. * відповідає будь-якій частині.',
	'Add repo': 'Додати repo',
	'Any channel': 'Будь-який канал',
	'Any emoji': 'Будь-який емодзі',
	'Use emoji name': 'Використати назву емодзі',
	'Use GitHub name': 'Використати імʼя GitHub',
	'Slack app needs reaction access': 'Застосунку Slack бракує доступу до реакцій',
	'Open setup': 'Відкрити налаштування',
	'Slack destination unavailable': 'Канал або отримувач Slack недоступні',
	'Could not load Slack channels and people.': 'Не вдалося завантажити канали й людей зі Slack.',
	'Invalid watches skipped · {count}': 'Пропущено недійсних відстежень · {count}',
	'Proposing a trigger': 'Пропонує тригер',
	'Proposed a trigger': 'Запропонував тригер',
	'Could not propose a trigger': 'Не вдалося запропонувати тригер',
	'GitHub names': 'Імена на GitHub',
	'{bot} already starts a task for this event.': '{bot} уже запускає задачу за цією подією.',
	'CI passed or failed': 'CI завершився успіхом або помилкою',
	'Slack mentions': 'Згадки в Slack',
	'Bot mentioned · Reply in chat': 'Згадка бота · Відповісти в чаті',
	'{bot} · via Brigadir': '{bot} · через Бригадира',
	'No matches': 'Збігів немає',
	'Selected lines': 'Вибрані рядки',
	'These lines': 'Ці рядки',
	'Some history could not be checked.': 'Частину історії не вдалося перевірити.',
	Submit: 'Підтвердити',
	'Submit and go or allow always': 'Підтвердити й перейти або дозволяти завжди',
	'Deny permission': 'Відмовити в доступі',
	'Request details': 'Деталі запиту',
	'Response headers': 'Заголовки відповіді',
	'Response body': 'Тіло відповіді',
	'Response body is unavailable.': 'Тіло відповіді недоступне.',
	'Response body was truncated.': 'Тіло відповіді скорочено.',
	'Resize files panel': 'Змінити ширину панелі файлів',
	'Resize browser': 'Змінити ширину браузера',
	'Resize console': 'Змінити висоту консолі',
	'The layout could not be saved or restored.':
		'Не вдалося зберегти або відновити розміри панелей.',
	'Selected code': 'Вибраний код',
	'Send to chat': 'Надіслати в чат',
	'Screenshot to chat': 'Знімок у чат',
	DevTools: 'DevTools',
	'Send to chat and go': 'Надіслати в чат і перейти',
	'Attach comment': 'Прикріпити коментар',
	'Attach comment and go': 'Прикріпити коментар і перейти',
	Running: 'Виконується',
	Turn: 'Турн',
	'No turns': 'Ще немає турнів',
	Failed: 'Помилка',
	'This turn is no longer in the terminal buffer.': 'Цього турну вже немає в буфері термінала.',
	'Description from a .md file': 'Опис з файла .md',
	'⌘V or drag: images and files': '{shortcut} або перетягни файли й зображення',
	'The .md file could not be read.': 'Не вдалося прочитати файл .md.',
	Attachments: 'Вкладення',
	'Attach screenshot': 'Прикріпити знімок',
	'Remove attachment': 'Прибрати вкладення',
	'Context attached to your next CLI prompt.': 'Контекст прикріплено до наступного промпту CLI.',
	'Copy path': 'Копіювати шлях',
	'Reveal in Finder': 'Показати у файловому менеджері',
	'This file': 'Цей файл',
	'Your edit': 'Твоя правка',
	'During agent turn': 'Під час турну агента',
	'Unattributed change': 'Джерело зміни невідоме',
	'Go to turn': 'Перейти до турну',
	'Earlier checkpoints are not shown.': 'Попередні знімки не показано.',
	'Back to diff': 'Назад до змін',
	'File comment': 'Коментар у файлі',
	'In composer and go': 'Додати в композер і перейти',
	'Revert file changes': 'Відкотити зміни у файлі',
	'Restore the file to the base of the displayed diff.': 'Відновити файл до бази показаних змін.',
	Revert: 'Відкотити',
	Checkpoints: 'Знімки',
	'All changes': 'Усі зміни',
	Base: 'База',
	End: 'Кінець',
	'Why did this change?': 'Чому це змінилось?',
	// spec/settings-modules-and-onboarding#modules, spec/browser-and-simulator#simulator: modules and the simulator column.
	Modules: 'Модулі',
	// spec/remote-access-and-mobile#module-and-settings: the remote access module.
	'Remote access': 'Віддалений доступ',
	// spec/settings-modules-and-onboarding#module-settings-popup: the ⚙ of a module row in Settings ▸ Modules — its popup of settings; the providers card of Settings ▸ Agents.
	'Browser settings': 'Налаштування браузера',
	'Pull request settings': 'Налаштування pull requests',
	'Remote access settings': 'Налаштування віддаленого доступу',
	Providers: 'Провайдери',
	Simulator: 'Симулятор',
	Home: 'Home',
	'Send screenshot to chat': 'Надіслати знімок у чат',
	'Shut down simulator': 'Вимкнути симулятор',
	'Xcode not found': 'Xcode не знайдено',
	'Install Xcode from the App Store to run iOS simulators.':
		'Встанови Xcode з App Store, щоб запускати iOS-симулятори.',
	// spec/architecture-and-platform#linux-package: Linux has no iOS simulators; without the Android SDK the column says what to install.
	'Android SDK not found': 'Android SDK не знайдено',
	'Install Android Studio to run Android simulators. iOS simulators need macOS.':
		'Встанови Android Studio, щоб запускати Android-симулятори. iOS-симулятори потребують macOS.',
	'{device} is off': '{device} вимкнений',
	'{device} is starting': '{device} стартує',
	'Shut down {device}': 'Вимкнути {device}',
	queued: 'у черзі',
	'{device} · waits for {task}': '{device} · чекає на {task}',
	'Memory is low. New devices are off.': 'Мало памʼяті. Нові пристрої не запускаються.',
	'Memory is low.': 'Мало памʼяті.',
	'Start anyway': 'Усе одно запустити',
	'Local devices': 'Локальні пристрої',
	'How many simulators run at once.': 'Ліміт одночасно запущених симуляторів.',
	'Simulator settings': 'Налаштування симулятора',
	'started with low memory': 'запущено попри брак памʼяті',
	'Hide simulator': 'Сховати симулятор',
	Rotate: 'Повернути',
	'No simulators': 'Немає симуляторів',
	'Create a simulator in Xcode or Android Studio, then check again.':
		'Створи симулятор у Xcode чи Android Studio й перевір ще раз.',
	'Create a simulator in Xcode, then check again.': 'Створи симулятор у Xcode й перевір ще раз.',
	'Create a virtual device in Android Studio, then check again.':
		'Створи віртуальний пристрій в Android Studio й перевір ще раз.',
	'Simulator screen': 'Екран симулятора',
	'Resize simulator': 'Змінити ширину симулятора',
	'Reload app': 'Перезавантажити',
	'React Native DevTools': 'React Native DevTools',
	'No Metro': 'Немає Metro',
	'Metro is not running in this task': 'Metro не запущено в цій задачі',
	Browser: 'Браузер',
	Address: 'Адреса',
	Go: 'Перейти',
	Back: 'Назад',
	Forward: 'Уперед',
	Mobile: 'Мобільний',
	Desktop: 'Компʼютер',
	'Page console': 'Консоль сторінки',
	Network: 'Мережа',
	'Select node': 'Вибрати елемент',
	// spec/browser-and-simulator#page-notes
	'Page notes': 'Нотатки на сторінці',
	'What to change': 'Що змінити',
	'Select another element': 'Вибрати ще один елемент',
	'Add page screenshot': 'Додати знімок сторінки',
	'Could not send the page notes.': 'Не вдалося надіслати нотатки.',
	Screenshot: 'Знімок',
	'Web Inspector': 'Web Inspector',
	'Agent is not running.': 'Агент не запущений.',
	'Next terminal': 'Наступний термінал',
	'Previous terminal': 'Попередній термінал',
	Console: 'Консоль',
	Transport: 'Транспорт',
	'New terminal': 'Новий термінал',
	'Close terminal': 'Закрити термінал',
	'Clear terminal': 'Очистити термінал',
	'Terminal output': 'Вивід термінала',
	'Show the agent': 'Показати агенту',
	Exit: 'Завершення',
	'Stop this terminal process?': 'Зупинити процес цього термінала?',
	'Show diff': 'Показати зміни',
	'Disk and buffer': 'Файл на диску та незбережені правки',
	Search: 'Пошук',
	'Open Quickly': 'Відкрити швидко',
	'Open Quickly (alias)': 'Відкрити швидко (аліас)',
	'Search Everywhere': 'Шукати всюди',
	'Search files': 'Пошук файлів',
	Agents: 'Агенти',
	'No results': 'Немає результатів',
	'Search is incomplete.': 'Пошук охопив лише частину файлів.',
	'Show changes': 'Показати зміни',
	'Show files': 'Показати файли',
	'Focus composer': 'Фокус у композер',
	Indent: 'Збільшити відступ',
	Outdent: 'Зменшити відступ',
	'Toggle comment': 'Перемкнути коментар',
	'Go to definition': 'Перейти до визначення',
	'Find references': 'Знайти використання',
	'Show completions': 'Показати доповнення',
	'Show parameters': 'Показати параметри',
	'Next problem': 'Наступна проблема',
	'Previous problem': 'Попередня проблема',
	'Previous location': 'Попереднє місце',
	'Next location': 'Наступне місце',
	References: 'Використання',
	'By name': 'За назвою',
	'No definition found.': 'Визначення не знайдено.',
	'Could not find the definition.': 'Не вдалося знайти визначення.',
	'No references found.': 'Використань не знайдено.',
	Searching: 'Пошук',
	'Found by name: no language server for {language}.':
		'Знайдено за назвою: мовного сервера для {language} немає.',
	'Text matches: no language server for {language}.':
		'Текстові збіги: мовного сервера для {language} немає.',
	'This file is outside the project. Read only.': 'Файл поза проєктом. Лише читання.',
	'The list is shortened.': 'Список скорочено.',
	'Outside the project': 'Поза проєктом',
	'Open the location': 'Відкрити місце',
	'This file is too large for review.': 'Цей файл завеликий для коментарів ревʼю.',
	'Select up to 100 lines for a comment.': 'Для коментаря виділи не більше 100 рядків.',
	'Select a declaration': 'Виділити оголошення',
	'Syntax highlighting is unavailable.': 'Підсвітка синтаксису недоступна.',
	'Syntax highlighting limit reached.': 'Досягнуто межі підсвітки синтаксису.',
	'This file is outside the task repos.': 'Файл поза repo задачі.',
	'Save or refresh the file to add a comment.':
		'Збережи файл або онови знімок, щоб додати коментар.',
	'File comments': 'Коментарі файла',
	'current match': 'поточний збіг',
	'on line': 'у рядку',
	'replaced match on line $': 'Замінено збіг у рядку $',
	'replaced $ matches': 'Замінено збігів: $',
	Replace: 'Замінити',
	next: 'далі',
	previous: 'назад',
	all: 'усі',
	'match case': 'враховувати регістр',
	regexp: 'регулярний вираз',
	'by word': 'ціле слово',
	replace: 'замінити',
	'replace all': 'замінити все',
	close: 'закрити',
	// spec/editor#editor-chrome: the floating find panel and the change map of the editor.
	'Find in file': 'Пошук у файлі',
	'Show replace': 'Показати заміну',
	'Hide replace': 'Сховати заміну',
	'Select all matches': 'Вибрати всі збіги',
	'Replace all': 'Замінити все',
	'Invalid regex': 'Неправильний regex',
	'Changes in this file': 'Зміни у файлі',
	'Added · {lines} · +{count}': 'Додано · {lines} · +{count}',
	'Changed · {lines}': 'Змінено · {lines}',
	'Deleted · after {line} · −{count}': 'Видалено · після {line} · −{count}',
	'Deleted · before {line} · −{count}': 'Видалено · перед {line} · −{count}',
	File: 'Файл',
	Save: 'Зберегти',
	Find: 'Знайти',
	'Find and replace': 'Знайти й замінити',
	// spec/search-menus-and-commands#menu-structure: Editor ▸ Find next / Find previous, the open find panel's steps.
	'Find next': 'Знайти наступний',
	'Find previous': 'Знайти попередній',
	Undo: 'Скасувати правку',
	Redo: 'Повторити правку',
	'Open in editor': 'Відкрити в редакторі',
	'Show in Files': 'Показати у Файлах',
	'⌘+click opens in editor': '{shortcut} відкриває в редакторі',
	'File content': 'Вміст файла',
	'Project files': 'Файли проєкту',
	'Plain text': 'Звичайний текст',
	'Large file. Plain text mode.': 'Великий файл. Режим звичайного тексту.',
	'This file changed on disk.': 'Цей файл змінився на диску.',
	'A stray carriage return (CR) in this line': 'Зайвий символ CR у рядку',
	Reload: 'Перечитати',
	'Keep mine': 'Лишити мої правки',
	'This file is open in another task.': 'Цей файл відкрито в іншій задачі.',
	// spec/editor#save-during-turn: Save during a turn is held by the host until the turn ends.
	'Save after the turn': 'Зберегти після турну',
	'The save waits for the turn to end.': 'Збереження чекає кінця турну.',
	'Worktree removed': 'Worktree прибрано',
	'The files return when the task continues and its worktree is created again.':
		'Продовження задачі відновить worktree й файли.',
	'Discard changes': 'Відкинути правки',
	'Keep editing': 'Продовжити редагування',
	'There are unsaved changes.': 'Є незбережені правки.',
	'Close file': 'Закрити файл',
	// spec/editor#tab-menu: the document tab's menu, JetBrains' close group.
	'Close other tabs': 'Закрити інші вкладки',
	'Close all tabs': 'Закрити всі вкладки',
	'Close unmodified tabs': 'Закрити вкладки без правок',
	'Close tabs to the right': 'Закрити вкладки праворуч',
	// spec/editor#editor-groups: editor groups, JetBrains' split items; «Перенести» moves the tab, «Розділити» shows it in both groups.
	'Split right': 'Розділити праворуч',
	'Split down': 'Розділити вниз',
	'Split and move right': 'Перенести праворуч',
	'Split and move down': 'Перенести вниз',
	'Move to the other group': 'Перенести в іншу групу',
	Unsplit: 'Зняти поділ',
	'Unsplit all': 'Зняти всі поділи',
	'Next group': 'Наступна група',
	'Previous group': 'Попередня група',
	'Editor group': 'Група редактора',
	'Editor groups': 'Групи редактора',
	'Resize editor groups': 'Змінити розмір груп',
	'Move here': 'Перенести сюди',

	'New comment': 'Новий коментар',
	'What is wrong with these lines?': 'Коментар до виділеного коду',
	Comment: 'Коментар',
	'Add a comment': 'Додати коментар',
	'Edit comment': 'Редагувати коментар',
	'Remove comment': 'Прибрати коментар',
	'Send review': 'Надіслати ревʼю',
	Review: 'Ревʼю',
	Addressed: 'Змінено агентом',
	Resolve: 'Вирішити',
	Reopen: 'Відкрити знову',
	Sent: 'Надіслано',
	Outdated: 'Застарілий',
	Relocated: 'Переміщений',
	'In composer': 'У композер',
	'Select a function': 'Виділити функцію',
	'The draft has not been added.': 'Чернетку ще не додано.',
	'Select lines again to attach this draft.': 'Виділи код знову, щоб прикріпити цю чернетку.',
	'Compact review': 'Компактне ревʼю',
	'Expand review panel': 'Розгорнути панель ревʼю',
	'Collapse review panel': 'Згорнути панель ревʼю',
	'Attach review': 'Прикріпити ревʼю',
	'Review attached to your next CLI prompt.': 'Ревʼю додане до наступного промпту в CLI.',
	'Remove queued review': 'Прибрати ревʼю з черги',
	'Add note': 'Додати нотатку',
	'General note': 'Загальна нотатка',

	Changes: 'Зміни',
	Refresh: 'Оновити',
	'Refresh pull requests': 'Оновити PR',
	Unified: 'Єдиний',
	'Side by side': 'Поруч',
	'Wrap lines': 'Переносити рядки',
	wrap: 'перенос',
	// spec/editor#markdown-views: Markdown preview in the editor and the diff.
	Preview: 'Перегляд',
	'Markdown view': 'Вигляд Markdown',
	'Markdown preview': 'Перегляд Markdown',
	'Changes preview': 'Перегляд змін',
	'Lines always wrap in the preview': 'У перегляді рядки переносяться завжди',
	'The file is too large for the preview': 'Файл завеликий для перегляду',
	'No snapshots yet': 'Знімків ще немає',
	'No changes': 'Немає змін',
	'No Git snapshots': 'Немає Git-знімків',
	'Select a file': 'Вибери файл',
	'Before the task': 'До задачі',
	'Current snapshot': 'Поточний знімок',
	'Binary file': 'Бінарний файл',
	// spec/diff-and-review#image-diff: a changed picture.
	'Image comparison': 'Порівняння зображень',
	Swipe: 'Шторка',
	Overlay: 'Накласти',
	Before: 'Було',
	After: 'Стало',
	'Border between the images': 'Межа між зображеннями',
	'Visibility of the new image': 'Видимість нового зображення',
	'Submodule reference': 'Посилання на submodule',
	'This file is too large to display.': 'Цей файл завеликий для перегляду.',
	'Show unchanged lines': 'Показати незмінені рядки',
	'Generated file': 'Згенерований файл',
	'No newline at end of file': 'Немає переносу в кінці файла',
	'Filter files': 'Фільтр файлів',
	'Saved snapshots': 'Збережені знімки',
	'The file changed. Refresh the changes.': 'Файл змінився. Онови зміни.',

	'Add a project': 'Додати проєкт',
	Claude: 'Claude',
	Message: 'Повідомлення',
	Send: 'Надіслати',
	Stop: 'Зупинити',
	Resume: 'Продовжити',
	'Starting (action)': 'Запуск',
	Conversation: 'Розмова',
	Thinking: 'Думає',
	thinking: 'думає',
	thought: 'думав',
	Writing: 'Пише',
	Permission: 'Дозвіл',
	Question: 'Питання',
	Skip: 'Пропустити',
	'No answer': 'Без відповіді',
	'Your answer': 'Своя відповідь',
	Answer: 'Відповідь',
	'Submit answer': 'Відповісти',
	'waiting {age}': 'чекає {age}',
	'{key} to answer': '{key} відповісти',
	'{n} selected': 'Вибрано: {n}',
	Dismiss: 'Відхилити',
	'The request failed.': 'Не вдалося виконати запит.',
	'Could not rename the task.': 'Не вдалося перейменувати задачу.',
	Details: 'Подробиці',
	'The host is disconnected.': 'Зв’язок із сесією втрачено.',
	'The conversation cannot be continued.': 'Не вдалося продовжити розмову.',
	'Write a message': 'Напиши повідомлення',
	'No messages': 'Немає повідомлень',
	'Tool calls': 'Виклики інструментів',
	Codex: 'Codex',
	Mode: 'Режим',
	Context: 'Контекст',
	Resolved: 'Вирішено',

	Brigadir: 'Бригадир',
	Projects: 'Проєкти',
	Tasks: 'Задачі',
	'No projects': 'Немає проєктів',
	'No tasks': 'Немає задач',
	'Select a task': 'Вибери задачу',
	'No task is selected.': 'Задачу не вибрано.',
	'The workspace is empty.': 'Поки немає проєктів і задач.',
	'Some data could not be read.': 'Не вдалося прочитати частину даних.',
	'The file is invalid.': 'Файл має неправильний формат.',
	'The file uses a newer schema.': 'Файл має новішу версію формату.',
	'The file could not be read.': 'Не вдалося прочитати файл.',
	// spec/remote-access-and-mobile#remote-button: the phone's errors in its own words, not the host's.
	'The changes could not be read.': 'Не вдалося прочитати зміни.',
	'The folder could not be read.': 'Не вдалося прочитати теку.',
	'The data location is not allowed.': 'Це розташування даних недоступне.',
	'Git could not read the repository.': 'Git не зміг прочитати репозиторій.',
	'The worktree is not ready.': 'Worktree не готовий.',
	// spec/architecture-and-platform#read-issues: what could not be read, beside the project and task.
	'Task names': 'Назви задач',
	'App data': 'Дані застосунку',
	Loading: 'Завантаження',
	Retry: 'Спробувати ще',
	Queued: 'У черзі',
	Working: 'Працює',
	'Needs you': 'Потрібен ти',
	Done: 'Готово',
	Interrupted: 'Перервано',
	Error: 'Помилка',
	View: 'Вигляд',
	Workspace: 'Проєкти й задачі',
	Kit: 'Kit',
	Controls: 'Елементи керування',
	Typography: 'Типографіка',
	Colors: 'Кольори',
	Create: 'Створити',
	Cancel: 'Скасувати',
	Name: 'Назва',
	'built-in': 'вбудований',
	Reset: 'Скинути',
	'Task name': 'Назва задачі',
	'From the prompt': 'З промпту',
	'Task name (optional)': 'Назва задачі (необовʼязково)',
	'Write a message (optional)': 'Напиши повідомлення (необовʼязково)',
	Notifications: 'Сповіщення',
	Disabled: 'Недоступно',
	Buttons: 'Кнопки',
	Fields: 'Поля',
	Toggle: 'Перемикач',
	'The task is saved.': 'Задачу збережено.',
	// spec/appearance#bundled-fonts: the control kit.
	'Control kit': 'Набір елементів',
	'Shared controls in both themes, as on the canvas. The light column answers the pointer and the keyboard; the dark one mirrors it.':
		'Спільні елементи в обох темах, як на канві. Світла колонка відповідає курсору й клавіатурі, темна — її дзеркало.',
	'Palette, type and spacing': 'Палітра, шрифт і відступи',
	'Controls: sizes and states': 'Контроли: розміри й стани',
	'Menus, popovers, containers and rows': 'Меню, поповери, контейнери й ряди',
	Surfaces: 'Поверхні',
	'fg — main, fg2 — second line and glyphs, fg3 — placeholder and off.':
		'fg — основний, fg2 — другий рядок і гліфи, fg3 — плейсхолдер і недоступне.',
	'A fill under selfg; the soft sel marks the selected row.':
		'Заливка під selfg; мʼякий sel — вибраний рядок.',
	States: 'Стани',
	'amber — waits for you, red — failure, green — done.':
		'amber — чекає на тебе, red — збій, green — готово.',
	'Warning and danger fills': 'Заливки warning і danger',
	'Contrast of 4.5:1 or more in both themes.': 'Контраст від 4,5:1 в обох темах.',
	Continue: 'Продовжити',
	Layers: 'Шари',
	'Hover and press lie over a fill, not in place of it.':
		'Ховер і натиск лягають шаром над заливкою, а не замість неї.',
	Syntax: 'Синтаксис',
	'The Brigadir code theme; bold keywords, italic comments.':
		'Тема коду «Бригадир»; ключові слова жирні, коментарі курсивом.',
	'Shadow and scrim': 'Тінь і затемнення',
	Fonts: 'Шрифти',
	'Geist and Geist Mono on every OS.': 'Geist і Geist Mono на всіх ОС.',
	'Code ligatures': 'Лігатури коду',
	'Stylistic Set 11 in the editor, the diff and code blocks, behind a switch.':
		'Stylistic Set 11 у редакторі, дифі й блоках коду, з перемикачем.',
	'--text-N × --ui-scale; the chat is 13.5 / 22.': '--text-N × --ui-scale; чат — 13,5 / 22.',
	Spacing: 'Відступи',
	Radii: 'Радіуси',
	Motion: 'Рух',
	'No motion with Reduce motion on.': 'Без руху, коли ввімкнено «Зменшити рух».',
	Scale: 'Шкала',
	'One size sets everything; a control with none takes its group’s, then M.':
		'Один розмір задає все; без розміру — розмір групи, далі M.',
	'Icon button': 'Іконкова кнопка',
	'Neutral is soft by default; primary is solid.': 'Типово neutral — soft, primary — solid.',
	Rest: 'Спокій',
	Hover: 'Ховер',
	Pressed: 'Натиск',
	Selected: 'Вибрано',
	'Ghost; selected is aria-pressed; a dot over the glyph.':
		'Ghost; вибрана — aria-pressed; точка над гліфом.',
	Filter: 'Фільтр',
	Dot: 'Точка',
	'Split button': 'Split-кнопка',
	'One capsule, a 1 px line; hover and focus take the whole capsule.':
		'Одна капсула, лінія 1 px; ховер і фокус — на всю капсулу.',
	'Menu open': 'Меню відкрито',
	'A glyph for the second part': 'Друга частина — гліф',
	'No second part': 'Без другої частини',
	Popup: 'Попап',
	'A tinted button; open and focused — a soft accent ring around it.':
		'Кнопка на tint; відкритий і у фокусі — мʼяке кільце accent довкола.',
	'Popup list': 'Попап · список',
	'The row under the pointer is accent-fill under selfg.':
		'Рядок під курсором — accent-fill під selfg.',
	'List under the field': 'Список під полем',
	'A 10 px fg2 label; a branch is mono; invalid — a 1 px red frame.':
		'Підпис 10 px fg2; гілка — моно; помилка — рамка 1 px red.',
	Placeholder: 'Плейсхолдер',
	Value: 'Значення',
	'The buttons take the full height; typed digits are a draft until Return.':
		'Кнопки на всю висоту; набрані цифри — чернетка до Enter.',
	Minimum: 'Мінімум',
	'A tint track with 2 px inside; the chosen one is seg-on with its shadow. Arrows, Home and End move it.':
		'Підкладка tint, відступ 2 px; вибраний — seg-on зі своєю тінню. Стрілки, Home і End переносять вибір.',
	'With glyphs': 'З гліфами',
	'Glyphs only': 'Лише гліфи',
	'In a Settings row the hover covers the whole row.': 'У рядку налаштувань ховер — на весь рядок.',
	'The mark grows with the size; the target is the row with its label.':
		'Позначка росте з розміром; ціль — рядок із підписом.',
	'A chip is always S 24.': 'Чип завжди S 24.',
	Warning: 'Попередження',
	'Popover shell': 'Оболонка поповера',
	'One shell for every popover on a button; Esc first, focus goes back to the anchor.':
		'Одна оболонка для поповерів на кнопці; Esc першим, фокус повертається на якір.',
	'Choice menu': 'Меню вибору',
	'Focus opens on the chosen row; hover is accent-fill under selfg.':
		'Фокус відкривається на вибраному; ховер — accent-fill під selfg.',
	'Choice with a second line': 'Вибір із другим рядком',
	'An XL row; the second line is 11 fg2, selfg under the pointer.':
		'Пункт XL; другий рядок 11 fg2, під курсором — selfg.',
	'Actions: section, count, unavailable, dangerous':
		'Дії: секція, лічильник, недоступна, небезпечна',
	'The reason under an unavailable row; a dangerous one is red.':
		'Причина під недоступним пунктом; небезпечний — червоний.',
	'Checks and shortcuts': 'Галочки й шорткати',
	'A 16 fg2 glyph, a count, a 12 fg3 shortcut.': 'Гліф 16 fg2, лічильник, шорткат 12 fg3.',
	'Esc in the header': 'Esc у шапці',
	'No frame; in the header with the name; S 24; title «Close (Esc)».':
		'Без рамки; у шапці з назвою; S 24; підказка «Close (Esc)».',
	'Esc takes the row size': 'Esc бере розмір ряду',
	'A header of M controls declares M, and Esc is M 28 (spec/appearance#one-row-one-height).':
		'Шапка з M-контролами оголошує M — і Esc M 28 (spec/appearance#one-row-one-height).',
	'One row, one height': 'Один ряд — одна висота',
	'The row declares data-size and its controls set none; the composer row too, Send M 28.':
		'Ряд оголошує data-size, контроли свого не ставлять; ряд композера теж, Send M 28.',
	'Hover covers the whole target': 'Ховер на всю ціль',
	'The fill reaches the divider: name, second line and empty space.':
		'Заливка доходить до роздільника: назва, другий рядок і порожнє місце.',
	'Target at least 24 × 24': 'Ціль від 24 × 24',
	'A 14–16 glyph, the button around it with its hover, never smaller than S.':
		'Гліф 14–16, кнопка навколо з ховером, не менша за S.',
	'Popover with a nub': 'Поповер зі стрілкою',
	'Hover popovers (context, limits): the nub on the edge facing the anchor.':
		'Ховер-поповери (контекст, ліміти): стрілка на краю до якоря.',
	'Below the anchor': 'Під якорем',
	'Above the anchor': 'Над якорем',
	Confirmation: 'Підтвердження',
	'The popover glass as a modal, 320 wide, radius 14; focus on Cancel; an M footer. A failed action shows a red line; a running one turns both buttons off.':
		'Скло поповера як модалка, ширина 320, радіус 14; фокус на Cancel; підвал M. Збій — червоний рядок, поки дія йде — обидві кнопки недоступні.',
	'Open with an error': 'Відкрити зі збоєм',
	'Open while it runs': 'Відкрити під час дії',
	Modal: 'Модалка',
	'Radius 14, a 48 header 14 / 600 with Esc, a 13 / 18 body, a footer under a hairline; pop-shadow.':
		'Радіус 14, шапка 48 — 14 / 600 з Esc, тіло 13 / 18, підвал під лінією; pop-shadow.',
	'Sheet and container card': 'Аркуш і картка-контейнер',
	'The real ModalDialog (radius 14) and ListCard (a tint card, radius 10, rows apart by a line).':
		'Справжні ModalDialog (радіус 14) і ListCard (картка tint, радіус 10, рядки через лінію).',
	'Dark / light palette': 'Палітра — темна / світла',
	Segments: 'Сегменти',
	Automatic: 'Автоматично',
	Manual: 'Вручну',
	Agent: 'Агент',
	'Add agent': 'Додати агента',
	'Task type': 'Тип задачі',
	Start: 'Запустити',
	Delete: 'Видалити',
	Small: 'Мала',
	'Popup and menu': 'Попап і меню',
	Crew: 'Бригада',
	'Review crew': 'Бригада ревʼю',
	'Restore built-in crews': 'Повернути вбудовані бригади',
	'Developers + Reviewer': 'Розробники + Ревʼюер',
	'Create crew': 'Створити бригаду',
	Stepper: 'Лічильник',
	Increase: 'Збільшити',
	Decrease: 'Зменшити',
	'Checkbox and radio': 'Прапорці й перемикачі',
	Unchecked: 'Не вибрано',
	Checked: 'Вибрано',
	'First option': 'Перший варіант',
	'Second option': 'Другий варіант',
	Optional: 'Необовʼязково',
	Branch: 'Branch',
	'Invalid name': 'Недійсна назва',
	Chips: 'Чипи',
	Off: 'Вимкнено',
	Contended: 'Зайнято',
	'Window tabs': 'Вкладки вікна',
	Chat: 'Чат',
	Editor: 'Редактор',
	Files: 'Файли',
	Diff: 'Зміни',
	Turns: 'Турни',
	Appearance: 'Вигляд',
	Language: 'Мова',
	'States and badges': 'Стани й бейджі',
	Containers: 'Контейнери',
	Sheet: 'Аркуш',
	Popover: 'Поповер',
	'Container card': 'Картка-контейнер',
	'Child row': 'Вкладений рядок',
	'New task': 'Нова задача',
	'Transcript and list text': 'Текст транскрипту й рядок списку',
	'Comment text': 'Текст коментаря в картці',
	'Group title': 'Заголовок секції',
	'Caption and metadata': 'Підпис і метадані',
	'Text sizes': 'Шкала тексту',
	'Spacing and radii': 'Відступи й радіуси',
	Density: 'Щільність',
	Focus: 'Фокус',
	Unread: 'Непрочитане',
	Saved: 'Збережено',
	Close: 'Закрити',
	'Controls only; no workspace data is changed.':
		'Приклади елементів. Дані проєктів не змінюються.',
	Never: 'Ніколи',
	'macOS permission': 'Системний дозвіл',
	Allowed: 'Дозволено',
	'Allow in this task': 'Дозволити в цій задачі',
	'Allowed in this task': 'Дозволено в цій задачі',
	'Not requested yet': 'Ще не запитано',
	'Brigadir notifications are turned off in macOS.': 'Сповіщення Бригадира вимкнено в системі.',
	'Notifications are turned off in macOS': 'Сповіщення вимкнено в системі',
	When: 'Коли',
	'When you are needed': 'Потрібен ти',
	'When a turn ends': 'Кінець турну',
	'Brigadir does not show notifications.': 'Сповіщення вимкнено.',
	'The agent asks a question or asks for permission.': 'Агент питає або просить дозволу.',
	'When the agent finishes each turn.': 'Коли агент закінчує кожен турн.',
	Sound: 'Звук',
	'Turn ended': 'Кінець турну',
	None: 'Немає',
	'Quiet while I am viewing the task': 'Без сповіщень у відкритій задачі',
	Allow: 'Дозволити',
	Deny: 'Відмовити',
	Open: 'Відкрити',
	'Open System Settings': 'Відкрити Системні налаштування',
	'The sound could not be played.': 'Не вдалося відтворити звук.',
	'The agent is waiting for your permission.': 'Агент чекає дозволу.',
	'The agent asked a question.': 'Агент поставив питання.',
	'A worker is waiting for your answer.': 'Воркер чекає відповіді.',
	'The turn ended.': 'Турн завершився.',
	'The session failed.': 'Сесія завершилась помилкою.',
	'Max concurrent': 'Одночасних агентів',
	Unlimited: 'Без обмеження',
	'Waiting for a free agent slot.': 'Чекає вільного слота.',
	'Start now': 'Почати зараз',
	'Submit review': 'Надіслати ревʼю',
	Proceed: 'Продовжити',
	'Accept the suggestion with Tab': 'Tab приймає підказку',
	'Turn completed': 'Турн завершено',
	'Mark completed': 'Позначити завершеною',
	'Move to in progress': 'Перенести у роботу',
	'Project view': 'Вигляд проєкту',
	'Agent options are available after the first launch.':
		'Параметри агента доступні після першого запуску.',
	Board: 'Дошка',
	List: 'Список',
	Backlog: 'Беклог',
	'In progress': 'У роботі',
	Completed: 'Завершені',
	'Completed task': 'Завершена',
	'Not started': 'Не розпочата',
	Stopped: 'Зупинена',
	'Start task': 'Почати задачу',
	'Edit task': 'Редагувати задачу',
	'All projects': 'Усі проєкти',
	'Set aside for later': 'Відкладені задачі',
	'Drop here and the agent starts': 'Перетягни для запуску',
	'Drop here what you have accepted': 'Прийняті задачі',
	'Clear the list': 'Очистити список',
	'Clear the field': 'Очистити поле',
	'Their worktrees and diff snapshots are removed with them.':
		'Разом із ними зникнуть їхні worktree та знімки змін.',
	Model: 'Модель',
	Effort: 'Effort',
	Now: 'зараз',
	'{count} repos': '{count} repo',
	'No tasks yet': 'Задач ще немає',
	Task: 'Задача',
	'Add to backlog': 'У беклог',
	'New task in backlog': 'Нова задача в беклог',
	'The task could not be moved.': 'Не вдалося перенести задачу.',
	'The project is not selected.': 'Проєкт не вибрано.',
	History: 'Історія',
	'Changes view': 'Вигляд змін',
	'Merge a branch': 'Змерджити branch',
	Merge: 'Змерджити',
	Into: 'Куди',
	'What to merge': 'Що змерджити',
	'Search branches': 'Пошук branch',
	current: 'поточна',
	Recent: 'Недавні',
	'Remote branches': 'Віддалені',
	'Already up to date': 'Нічого нового',
	'No conflicts expected': 'Конфліктів не очікується',
	'Conflict expected': 'Очікується конфлікт',
	'The merge did not resolve itself': 'Є невирішені конфлікти',
	'Resolve it myself': 'Вирішити вручну',
	'Conflict places open in the editor': 'Відкриває конфлікти в редакторі',
	'Let the agent resolve': 'Доручити агенту',
	'A separate turn; you accept the result': 'Окремий турн. Результат потребує твого підтвердження.',
	'Abort merge': 'Скасувати мердж',
	'The tree returns to its state before the merge': 'дерево повернеться до стану перед мерджем',
	'Merge in progress': 'Мердж у процесі',
	Left: 'Лишилось',
	'Conflict resolved': 'вирішено',
	'No conflicts': 'Немає конфліктів',
	Ours: 'Наше',
	Theirs: 'Їхнє',
	Both: 'Обидва',
	'Edit by hand': 'Редагувати вручну',
	'Mark resolved': 'Позначити вирішеним',
	Accept: 'Прийняти',
	'Resolved by the agent': 'вирішено агентом',
	// A modify/delete conflict: one side deleted the file, the other changed it.
	'deleted in {branch}': 'видалено в {branch}',
	'deleted on both sides': 'видалено з обох боків',
	'Keep the file': 'Лишити файл',
	'Delete the file': 'Видалити файл',
	'Finish merge': 'Завершити мердж',
	'Let the agent finish resolving': 'Доручити решту агенту',
	'Add the repo to the task before merging.': 'Додай repo в задачу перед мерджем.',
	'Wait for the agent to finish before merging.':
		'Дочекайся завершення роботи агента перед мерджем.',
	'Commit or stash the changes before merging.': 'Зроби коміт або stash перед мерджем.',
	'Merge into the current branch only.': 'Мерджити можна лише в поточну branch.',
	'A merge is already in progress.': 'Мердж уже в процесі.',
	'Resolve every conflict place first.': 'Спершу виріши всі конфлікти.',
	'No conflict places are left.': 'Усі конфлікти вирішено.',
	'The branch is unavailable': 'Branch недоступна',
	'Merge into a repo outside the worktree?': 'Змерджити в repo поза worktree?',
	'The task runs in a worktree, but this repo stays in place: the merge writes to your working tree.':
		'Задача працює у worktree, але це repo лишається на місці: мердж пише у твоє робоче дерево.',
	'Merge here': 'Змерджити тут',
	'No commits': 'Комітів немає',
	'Select a branch': 'Вибери branch',
	'Folder unavailable': 'тека недоступна',
	'A selected repo is unavailable': 'Обране repo недоступне',
	'Merge commit': 'мердж',
	'Local branches': 'Локальні',
	'No branches match': 'Жодна branch не підходить',
	'Conflict place': 'Конфлікт',
	// spec/appearance#evolution-redesign: the dot of an unsaved file in its tab, in the ×'s place.
	Unsaved: 'Не збережено',
	// spec/editor#line-author: the line author and a file's history.
	'Ignored .env files go into a new worktree.': 'Копіює ігноровані файли .env у новий worktree.',
	'Copy .env': 'Копіювати .env',
	'Copying .env': 'Копіювання .env',
	'brigadir/auto': 'brigadir/auto',
	// spec/tasks#worktree-preparation: the branch row of a «Preparing…» card while the agent names the branch.
	'brigadir/…': 'brigadir/…',
	'Naming the branch': 'Добір назви branch',
	'File history': 'Історія файла',
	'Commit of this line': 'Коміт цього рядка',
	'Show line author': 'Показувати автора рядка',
	'Line author': 'Автор рядка',
	Git: 'Git',
	'Open commit': 'Відкрити коміт',
	'Copy hash': 'Копіювати хеш',
	'Remove the file filter': 'Прибрати фільтр файла',
	'renamed from {path}': 'перейменовано з {path}',
	'Show 100 more': 'Показати ще 100',
	'No commits with this file yet: Git does not track it.':
		'Git ще не відстежує файл. Комітів немає.',
	'outside Git': 'поза git',
	'Commit of line {line}': 'Коміт рядка {line}',
	'Subscription limits': 'Ліміти підписки',
	'Token usage': 'Витрати токенів',
	'{n} days': '{n} днів',
	'Total for {n} days': 'Разом за {n} днів',
	'{n}% more than in the previous {d} days': 'на {n} % більше, ніж за попередні {d} днів',
	'{n}% less than in the previous {d} days': 'на {n} % менше, ніж за попередні {d} днів',
	'the same as in the previous {d} days': 'стільки ж, як за попередні {d} днів',
	'Average per day': 'За день у середньому',
	'most on {day}: {n}': 'найбільше {day}: {n}',
	'Tasks (count)': 'Задач',
	'{n} per task on average': 'у середньому {n} на задачу',
	'By day': 'За днями',
	Day: 'День',
	'Tokens by day': 'Токени за днями',
	'Costliest tasks': 'Найдорожчі задачі',
	'Unknown model': 'Невідома модель',
	'No tokens used in this period': 'За цей період токенів не витрачено',
	'Could not read the token usage.': 'Не вдалося прочитати витрати токенів.',
	'5-hour limit': '5-годинний ліміт',
	'Weekly · all models': 'Тижневий · усі моделі',
	'Weekly · {model}': 'Тижневий · {model}',
	'Weekly limit': 'Тижневий ліміт',
	'Limit · {window}': 'Ліміт · {window}',
	left: 'лишилось',
	'Limit reached': 'ліміт вичерпано',
	'resets in {time}': 'скидання через {time}',
	'resets {day}, {time}': 'скидання {day}, {time}',
	'reset time unknown': 'час скидання невідомий',
	'updated just now': 'оновлено щойно',
	'updated {time} ago': 'оновлено {time} тому',
	'default (branch)': 'типова',
	'{commits} not pushed': '{commits} не відправлено',
	'{commits} behind': '{commits} позаду',
	'Find or create': 'Знайти або створити',
	'Merge {branch}': 'Змерджити {branch}',
	'into {branch}': 'у {branch}',
	'The merge stopped. Pick a side or hand it to the agent.':
		'Мердж зупинився. Вибери бік або віддай агенту.',
	'The rebase stopped. Pick a side or hand it to the agent.':
		'Rebase зупинився. Вибери бік або віддай агенту.',
	'Which side to keep': 'Який бік лишити',
	'Both sides': 'Обидва',
	'Commit {files}': 'Закомітити {files}',
	'Include {file}': 'Додати {file} до коміту',
	'Several commits': 'Кілька комітів',
	'Split by hand': 'Поділити вручну',
	'One commit': 'Один коміт',
	'Signed in with an API key. There is no subscription limit here.':
		'Вхід через API-ключ. Ліміту підписки тут немає.',
	'Subscription limits: {summary}': 'Ліміти підписки: {summary}',
	'Show «{window}» in the indicator': 'Показувати «{window}» в індикаторі',
	'Show in the indicator': 'Показувати в індикаторі',
	// spec/editor-code-intelligence#format-on-save: format on save.
	'Diff base': 'База змін',
	'Task start': 'Старт задачі',
	'What changed since the task started.': 'Зміни від початку задачі.',
	'Last commit': 'Останній коміт',
	'What is not committed yet, as in git status.': 'Незакомічені зміни.',
	// spec/diff-and-review#changes-header: the base chip in the changes panel header.
	'{label}: {value}': '{label}: {value}',
	'Change in Settings ▸ Editor': 'Змінити: Налаштування ▸ Редактор',
	'Snapshots #{base}–#{current}': 'Знімки #{base}–#{current}',
	'Show all changes': 'Показати всі зміни',
	'Restore the file to the last commit. Changes made before the task are lost too.':
		'Відновити файл до останнього коміту. Зміни, зроблені до задачі, теж зникнуть.',
	'Next change': 'Наступна зміна',
	'Previous change': 'Попередня зміна',
	'Revert change': 'Відкотити зміну',
	'Open diff': 'Відкрити зміни',
	'Task base': 'База задачі',
	'Change {index} of {count}': 'Зміна {index} з {count}',
	'{index} of {count}': '{index} з {count}',
	'Format document': 'Форматувати документ',
	Formatting: 'Форматування',
	Bold: 'Жирний',
	Italic: 'Курсив',
	Link: 'Посилання',
	'On save': 'При збереженні',
	'As default': 'Типово',
	'Language server': 'Мовний сервер',
	Prettier: 'Prettier',
	'Language servers': 'Мовні сервери',
	// spec/editor-code-intelligence#language-server-restart: Editor ▸ Restart language servers, its toasts and the agent's tool in the chat.
	'Restart language servers': 'Перезапустити мовні сервери',
	'Language servers restarted: {names}': 'Мовні сервери перезапущено: {names}',
	'No language servers are running': 'Немає запущених мовних серверів',
	'Language servers are off in Settings': 'Мовні сервери вимкнено в налаштуваннях',
	'Restarting the language servers': 'Перезапускає мовні сервери',
	'Restarted the language servers': 'Перезапустив мовні сервери',
	'Could not restart the language servers': 'Мовні сервери не перезапущено',
	'nothing to restart': 'нічого перезапускати',
	'Bracket pairs': 'Пари дужок',
	'Closing tags': 'Закривальні теги',
	'Call parentheses': 'Дужки виклику',
	'Found by name: language servers are off.': 'Знайдено за назвою: мовні сервери вимкнено.',
	'Text matches: language servers are off.': 'Текстові збіги: мовні сервери вимкнено.',
	// spec/editor#indentation: indentation in Settings ▸ Editor and the config line of a project.
	Indentation: 'Відступи',
	'Indent style': 'Відступ',
	'Indent size': 'Розмір відступу',
	'Tab width': 'Ширина табу',
	Tabs: 'Таби',
	Spaces: 'Пробіли',
	tabs: 'таби',
	spaces: 'пробіли',
	'width {n}': 'ширина {n}',
	'width {n} · your setting': 'ширина {n} · твоє налаштування',
	Auto: 'Авто',
	'Prettier {version}': 'Prettier {version}',
	'Prettier not found': 'Prettier не знайдено',
	'Formatter for {project}': 'Форматер для {project}',
	'Not formatted: syntax error on {line}. The file is saved.':
		'Не відформатовано: синтаксична помилка в {line}. Файл збережено.',
	'line {line}': 'рядку {line}',
	'The formatter did not respond. The file is saved without formatting.':
		'Форматер не відповів. Файл збережено без форматування.',
	'The formatter did not respond.': 'Форматер не відповів.',
	'Not formatted: syntax error on {line}.': 'Не відформатовано: синтаксична помилка в {line}.',
	'Prettier was not found in the project.': 'Prettier не знайдено в проєкті.',
	'The language server does not format this file.': 'Мовний сервер не форматує цей файл.',
	'Nothing formats this file.': 'Немає форматера для цього файла.',
	'Prettier does not format this file.': 'Prettier не форматує цей файл.',
	'Not formatted: syntax error. The file is saved.':
		'Не відформатовано: синтаксична помилка. Файл збережено.',
	'Not formatted: syntax error.': 'Не відформатовано: синтаксична помилка.',
	'The formatters could not be loaded.': 'Не вдалося прочитати форматери.',
	Commands: 'Команди',
	'Project commands': 'Команди проєкту',
	'Run current command': 'Запустити поточну команду',
	'Stop current command': 'Зупинити поточну команду',
	'New command': 'Нова команда',
	'Edit command': 'Редагувати команду',
	Run: 'Запустити',
	'Run again': 'Запустити знову',
	'Show in console': 'Показати в консолі',
	'Open in browser': 'Відкрити в браузері',
	'The PR did not open here. Opened in the browser.':
		'Не вдалося відкрити PR у застосунку. Відкрито в браузері.',
	Command: 'Команда',
	'Folder inside the repo': 'Тека всередині repo',
	optional: 'необовʼязково',
	'In this task': 'У цій задачі',
	'Without a task': 'Без задачі',
	'Save and run': 'Зберегти й запустити',
	'Run once': 'Виконати один раз',
	'Save as command': 'Зберегти як команду',
	'Running now': 'Працюють',
	New: 'Нова',
	'Open a task to run a command': 'Відкрий задачу, щоб запустити команду',
	'No commands': 'Немає команд',
	'Add command': 'Додати команду',
	// spec/search-menus-and-commands#package-scripts: package.json scripts in the editor menu and the command editor.
	'Run script': 'Запустити скрипт',
	'Add to commands': 'Додати в команди',
	Scripts: 'Скрипти',
	// spec/search-menus-and-commands#task-ports
	'Task ports': 'Порти задач',
	'Each task in a worktree gets {count} ports of its own. Commands read the first one from {name}.':
		'Кожна задача у worktree отримує свої {count} портів. Команди бачать перший у змінній {name}.',
	'nothing is running': 'нічого не запущено',
	'No tasks with ports': 'Немає задач із портами',
	'Could not read the task ports.': 'Не вдалося прочитати порти задач.',
	'Could not save the task ports.': 'Не вдалося зберегти порти задач.',
	'Could not read the scripts of package.json.': 'Не вдалося прочитати скрипти package.json.',
	'Could not run the script.': 'Не вдалося запустити скрипт.',
	starting: 'запускається',
	running: 'працює',
	crashed: 'помилка',
	finished: 'готово',
	'not run yet': 'не запускалась',
	'Stopped by you · the output stays until the tab is closed':
		'Зупинено вручну. Вивід зберігається до закриття вкладки.',
	'Command or a new line': 'Команда або новий рядок',
	'Run and show': 'запустити й показати',
	'Run in the background': 'Запустити у фоні',
	'Stop command': 'зупинити',
	'Current command': 'Поточна команда',
	'Run {name}': 'Запустити {name}',
	'Stop {name}': 'Зупинити {name}',
	'Restart {name}': 'Перезапустити {name}',
	'The command is no longer saved.': 'Команду вже не збережено.',
	'Commands of the project': 'Команди проєкту',
	'Pull requests': 'PR',
	'Find file': 'Знайти файл',
	'Find a turn': 'Знайти турн',
	'Changes of turn {n}': 'Зміни турну {n}',
	'Find a commit': 'Знайти коміт',
	"Couldn't read a supervision record": 'Не вдалося прочитати запис про нагляд за PR',
	'Waiting for you': 'Чекають тебе',
	Yours: 'Твої',
	Others: 'Інші',
	'Recently closed': 'Нещодавно закриті',
	you: 'ти',
	'Waiting for your review': 'Чекає твого ревʼю',
	'Changes requested': 'Потрібні зміни',
	Approved: 'Схвалено',
	Comments: 'Коментарі',
	'Checks passed': 'Checks пройшли',
	'Checks failed': 'Checks не пройшли',
	'Checks are running': 'Checks виконуються',
	'Approve workflows to run': 'Схвалити запуск workflow',
	'Let the workflows that wait for approval run on the PR':
		'Запустити на PR workflow, що чекають на схвалення',
	'Could not approve the workflows.': 'Workflow не схвалено.',
	'Find a PR': 'Знайти PR',
	'No PRs': 'немає PR',
	'Reading PRs from GitHub': 'Завантаження PR з GitHub',
	'PRs could not be read: the network is unavailable.':
		'Не вдалося прочитати PR: мережа недоступна.',
	'No open PRs in {repo}': 'Відкритих PR у {repo} немає',
	'No open PRs': 'Відкритих PR немає',
	'Show closed': 'Показати закриті',
	'Older closed PRs are on GitHub': 'Давніші закриті PR у GitHub',
	'Back to the list': 'До переліку',
	Overview: 'Огляд',
	'Review with an agent': 'Ревʼю з агентом',
	'With an agent': 'З агентом',
	'Pull request': 'PR',
	Commits: 'Коміти',
	'The PR could not be read.': 'Не вдалося прочитати PR.',
	'Reading the PR from GitHub': 'Завантаження PR з GitHub',
	'Unresolved only': 'Лише невирішені',
	'Every thread is resolved': 'Усі треди вирішено',
	'No comments on the lines': 'Коментарів на рядках немає',
	'{n} of {total} viewed': '{n} з {total} переглянуто',
	Viewed: 'Переглянуто',
	'Not viewed': 'Не переглянуто',
	'Log on GitHub': 'Лог на GitHub',
	'Open thread': 'Відкритий тред',
	'Main tree': 'Основне дерево',
	'main tree': 'основне дерево',
	'New quick task': 'Нова швидка задача',
	'What should the agent do?': 'Що має зробити агент?',
	'The task gets its own worktree on the PR branch': 'Задача отримає свій worktree на branch PR',
	'A quick task writes straight into the project working tree':
		'Швидка задача пише прямо в робоче дерево проєкту',
	'The main tree has uncommitted changes on {current}, so the task gets a worktree on {branch}.':
		'В основному дереві на {current} є незакомічені зміни, тож задача отримає worktree на {branch}.',
	'The main tree switches from {current} to {branch}: the working tree is clean. The branch stays after the task.':
		'Основне дерево перемкнеться з {current} на {branch}: робоче дерево чисте. Після задачі branch лишиться.',
	'More options': 'Більше параметрів',
	'New quick task in {branch}': 'Нова швидка задача в {branch}',
	'The settings could not be read.': 'Не вдалося прочитати налаштування.',
	outdated: 'застаріло',
	'lines {start}–{end}': 'рядки {start}–{end}',
	'line {n}': 'рядок {n}',
	'Reply (action)': 'Відповідь',
	'Reopen thread': 'Відкрити тред знову',
	'Resolve thread': 'Вирішити тред',
	'Reply now': 'Відповісти одразу',
	'Add to review': 'Додати в ревʼю',
	Reply: 'Відповісти',
	draft: 'чернетка',
	'Remove the draft': 'Прибрати чернетку',
	'Draft review': 'Чернетка ревʼю',
	'Leave a comment': 'Залишити коментар',
	'Comment now': 'Коментувати одразу',
	cancel: 'скасувати',
	Approve: 'Схвалити',
	'Request changes': 'Попросити змін',
	'Agent fixes it': 'Агенту на виправлення',
	'You commented': 'Твій коментар',
	'You approved': 'Твоє схвалення',
	'You requested changes': 'Твій запит змін',
	'Handed to the agent': 'Передано агенту',
	'Review sent to PR #{n}': 'Ревʼю надіслано в PR #{n}',
	'No drafts': 'Чернеток немає',
	'Another review': 'Нове ревʼю',
	'Send the review': 'Надіслати ревʼю',
	'Review comment': 'Коментар ревʼю',
	'A general comment on the PR': 'Загальний коментар до PR',
	Decision: 'Рішення',
	'you cannot approve your own PR': 'свій PR схвалити не можна',
	'you cannot request changes on your own PR': 'у свого PR не можна попросити змін',
	'The agent of the PR task makes the fixes. Push only after you confirm.':
		'Правки робить агент задачі, з якої вийшов PR. Push — лише після твого підтвердження.',
	'Also send the comments to the PR': 'Також надіслати коментарі в PR',
	Drafts: 'Чернетки',
	'Hand to the agent': 'Передати агенту',
	'Send again': 'Надіслати ще раз',

	'The commit could not be read.': 'Не вдалося прочитати коміт.',
	'just now': 'щойно',
	'An approval is required': 'Потрібне схвалення',
	'Checks did not pass': 'Checks не пройшли',
	'Conflicts with {base}': 'Конфлікт із {base}',
	'The PR is a draft': 'PR — чернетка',
	'The PR is closed': 'PR закрито',
	'The PR is merged': 'PR змерджено',
	'Can be merged': 'Можна мерджити',
	'Ready for review': 'Готовий до ревʼю',
	'Could not take the PR out of draft.': 'Не вдалося позначити PR готовим до ревʼю.',
	'Take the PR out of draft: GitHub asks the reviewers, and the PR can be merged':
		'Позначає PR готовим і сповіщає ревʼюерів. Мердж залежить від правил repo.',
	'You cannot merge in this repo': 'У цьому repo мерджити не можна',
	'GitHub does not allow merging yet': 'GitHub поки не дозволяє мердж',
	'Generate a summary': 'Згенерувати підсумок',
	'Merge the PR into {base}': 'Змерджити PR у {base}',
	'Merge PR': 'Змерджити PR',
	'PRs of the task': 'PR цієї задачі',
	'Other PRs of the task': 'Інші PR цієї задачі',
	'This pull request': 'Цей PR',
	'Merge from top to bottom': 'Мердж іде зверху вниз',
	'Merge {prs} first': 'Спершу змердж {prs}',
	'wants to merge {n} from': 'хоче влити {n} з',
	into: 'у',
	Reviewers: 'Ревʼюери',
	'Nobody yet': 'Поки нікого',
	'{n} approvals required': 'Потрібно схвалень: {n}',
	description: 'опис',
	Timeline: 'Стрічка',
	All: 'Усе',
	'{n} unresolved': 'Невирішених: {n}',
	'Nothing here yet': 'Тут поки нічого',
	'PR #{n} merged': 'PR #{n} змерджено',
	'Waiting for the review': 'Чекає ревʼю',
	Commented: 'Коментував',
	'Ask the agent': 'Спитати агента',
	'The PR’s agent': 'Агент PR',
	'Files and changes of the agent': 'Файли та зміни агента',
	'Start with a new agent': 'Почати з новим агентом',
	'Start with a new agent?': 'Почати з новим агентом?',
	'Archive the chat': 'Архівувати чат',
	'This chat goes to the archive with its history. A new agent does not remember it. Comments and drafts stay in the pull request.':
		'Цей чат перейде в архів разом з історією. Новий агент його не памʼятає. Коментарі та чернетки залишаться в PR.',
	'Hide the agent’s chat': 'Сховати чат агента',
	'Show the agent’s chat': 'Показати чат агента',
	'The review waits to start': 'Ревʼю чекає на старт',
	'It was asked in Slack.': 'Його попросили в Slack.',
	'Could not reach the agent.': 'Не вдалося звʼязатися з агентом.',
	'Review this pull request': 'Зробити ревʼю цього PR',
	'Run the tests with two testers': 'Прогнати тести з двома тестерами',
	'Explain the changes': 'Пояснити зміни',
	'One agent for this pull request': 'Один агент на весь PR',
	'It reviews, answers and fixes in this chat and remembers what it found. It can ask the agent of the original task and bring in testers and reviewers.':
		'Робить ревʼю, відповідає й виправляє в цьому чаті та памʼятає, що знайшов. Може спитати агента задачі й залучити тестерів та ревʼюерів.',
	'Open the agent’s chat': 'Відкрити чат агента',
	'Agent’s chat': 'Чат агента',
	'The agent reviews PR #{n}': 'Агент робить ревʼю PR #{n}',
	'The PR’s agent makes the fixes in its chat. Push only after you confirm.':
		'Правки зробить агент PR у своєму чаті. Push лише після твого підтвердження.',
	'You cannot push to {branch}: the fixes stay as commits in the agent’s worktree.':
		'Ти не можеш робити push у {branch}: правки залишаться комітами в worktree агента.',
	'The PR’s agent hires them and gathers what they found':
		'Їх найме агент PR і збере їхні знахідки',
	'The PR’s agent merges {base} into {head} in its worktree, resolves the conflict and says what it chose. It pushes after you agree.':
		'Агент PR зіллє {base} у {head} у своєму worktree, розведе конфлікт і скаже, що обрав. Push зробить після твоєї згоди.',
	'The PR’s agent merges {base} and resolves the conflict; it pushes after you agree.':
		'Агент PR зіллє {base} і розведе конфлікт; push зробить після твоєї згоди.',
	'The PR’s agent makes the fixes from the comments': 'Правки за коментарями зробить агент PR',
	'It is there already and remembers this pull request': 'Уже працює з цим PR і памʼятає його',
	'requested changes': 'попросив змін',
	reviewed: 'переглянув',
	'The agent is thinking': 'Агент думає',
	'The agent could not answer.': 'Агент не зміг відповісти.',
	Discard: 'Відкинути',
	'Only for your own PR': 'Лише для свого PR',
	Apply: 'Застосувати',
	Addressee: 'Адресат',
	'To the PR': 'У PR',
	'To the agent': 'Агенту',
	'Ask the agent about this PR': 'Спитай агента про цей PR',
	'Comment on this PR': 'Коментар до PR',
	Squash: 'Squash',
	Rebase: 'Rebase',
	'Squash makes one commit in {base}.': 'Squash зробить один коміт у {base}.',
	'Rebase puts the commits on top of {base} one by one.':
		'Rebase поставить коміти поверх {base} по одному.',
	'A merge commit joins the branch into {base}.': 'Merge commit обʼєднує branch із {base}.',
	'Merge PR #{n} into {base}?': 'Змерджити PR #{n} у {base}?',
	'Merge method': 'Спосіб мерджу',
	'the repo default': 'типово в repo',
	'{n} will go': 'До мерджу: {n}',
	'Delete the branch': 'Видалити branch',
	'GitHub did not merge the PR. The dialog stays open.': 'GitHub не змерджив PR.',
	// spec/pull-requests-and-ci#pr-definition: ⌘+click in a PR file goes to a definition in the PR head tree.
	'Unchanged in the PR': 'Без змін у PR',
	'Definition of {name}': 'Визначення {name}',
	'Back to {file}': 'До {file}',
	'Found by name in the PR branch.': 'Знайдено за назвою в гілці PR.',
	'The file changed. Refresh the PR.': 'Файл змінився. Онови PR.',
	'From the summary: {text}': 'З підсумку: {text}',
	'Back to Overview': 'До Огляду',
	'check failed': 'помилка',
	'check running': 'виконується',
	'checks green': 'успішні',
	Merging: 'Мердж',
	'Without conflicts': 'Без конфліктів',
	'Merge commit method': 'Merge commit',
	Fixes: 'Виправлення',
	'PR task': 'Задача PR',
	'A draft from the agent': 'Чернетка від агента',
	'Your draft': 'Твоя чернетка',
	'{n} handed to the agent': '{n} передано агенту',
	'{n} of {total} chosen': '{n} з {total} вибрано',
	'Reply in the PR': 'Відповісти в PR',
	'Quick task started': 'Швидку задачу запущено',
	'Show the commits': 'Показати коміти',
	Opening: 'Відкриття',
	// spec/pull-requests-and-ci#pr-files: a PR file that is opening, and «Переглянуто» that GitHub has not saved yet.
	'Downloading the PR branch from GitHub': 'Завантаження branch PR з GitHub',
	'Reading the file changes': 'Завантаження змін файла',
	saving: 'збереження',
	'GitHub did not save the «Viewed» mark for {file}.':
		'GitHub не зберіг позначку «Переглянуто» для {file}.',
	Quickly: 'Швидко',
	'In a worktree': 'У worktree',
	'In the main tree, the branch stays': 'Основне дерево без перемикання branch',
	'Branch {branch}, dependencies can be installed and run':
		'Branch {branch}. Можна встановлювати залежності й запускати код.',
	// spec/pull-requests-and-ci#review-launch, spec/pull-requests-and-ci#review-notes
	'Open the review': 'Відкрити ревʼю',
	'What should the reviewer look at? (optional)': 'На що подивитися ревʼюеру? (необовʼязково)',
	'What should the reviewers look at? (optional)': 'На що подивитися ревʼюерам? (необовʼязково)',
	'Notes for the reviewer': 'Нотатки для ревʼюера',
	'Who reviews': 'Хто',
	'file or folder': 'файл або тека',
	'Project review notes': 'Нотатки проєкту для ревʼю',
	'Review notes': 'Нотатки для ревʼю',
	'Every review with an agent in this project gets these notes.':
		'Ці нотатки отримує кожне ревʼю з агентом у цьому проєкті.',
	'In the project': 'У проєкті',
	'REVIEW.md in the repo': 'REVIEW.md у repo',
	'The agent reads it at the PR base.': 'Агент читає його з бази PR.',
	'Could not save the review notes.': 'Не вдалося зберегти нотатки для ревʼю.',
	'Review notes text': 'Текст нотаток для ревʼю',
	'Reply to the agent': 'Відповісти агенту',
	'Send to the agent': 'Надіслати агенту',
	'Write to the agent (action)': 'Напиши агенту',
	'updated by the agent': 'оновлено агентом',
	'The agent’s chat is in the archive': 'Чат агента в архіві',
	'New (plan)': 'Нове',
	'Changes (plan)': 'Змінюється',
	'Stays (plan)': 'Без змін',
	'Weak spot (plan)': 'Слабке місце',
	'Comparison (drawing)': 'Порівняння',
	'Flow (drawing)': 'Хід',
	'Diagram (drawing)': 'Схема',
	'Screen (drawing)': 'Екран',
	'Steps (drawing)': 'Кроки',
	'Choice (drawing)': 'Вибір',
	'Risks (drawing)': 'Ризики',
	'Rollout (drawing)': 'Розгортання',
	'Chart (drawing)': 'Графік',
	'Files (drawing)': 'Файли',
	'Copy as text': 'Копіювати як текст',
	'Open large': 'Відкрити на весь екран',
	'Order (plan)': 'Порядок',
	'Harm (plan)': 'Шкода',
	'Chance (plan)': 'Імовірність',
	'New lines by folder': 'Нові рядки за теками',
	'Steps in one group run at the same time.': 'Кроки в одній групі виконуються одночасно.',
	'the agent advises': 'радить агент',
	'Comment on “{section}”': 'Коментувати «{section}»',
	'What should change here?': 'Що тут змінити?',
	'Send edits · {n}': 'Надіслати правки · {n}',
	'Plan for approval': 'План на погодження',
	'{agent} is waiting for approval': '{agent} чекає погодження',
	'{agent} is writing': '{agent} пише',
	'Whole plan · {n}': 'Увесь план · {n}',
	'Collapse plan': 'Згорнути план',
	'Show the changes or the plan': 'Показати зміни або план',
	'since revision {n}': 'від ревізії {n}',
	'most lines changed since revision {n}': 'більшість рядків змінено від ревізії {n}',
	'no changes since revision {n}': 'без змін від ревізії {n}',
	'since your edits': 'від твоїх правок',
	Rewritten: 'Переписано',
	Introduction: 'Вступ',
	unchanged: 'без змін',
	'All changes · {n}': 'Усі зміни · {n}',
	'Collapse changes': 'Згорнути зміни',
	'Plan further': 'Планувати далі',
	'Ask about the plan or say what to change': 'Спитай про план або скажи, що змінити',
	'How to approve': 'Як погодити',
	'How to approve · the agent’s options': 'Як погодити · варіанти агента',
	'Send edits': 'Надіслати правки',
	'edited in the editor': 'змінено в редакторі',
	'What should change in the plan?': 'Що змінити в плані?',
	'⌘↩ send · Esc cancel': '{shortcut} надіслати · Esc скасувати',
	'Plan in revision': 'План на доопрацюванні',
	'Plan sent back': 'План повернуто',
	'The plan copy could not be opened.': 'Копію плану не вдалося відкрити.',
	'Reject the plan and tell the agent what to change':
		'Відхилити план і сказати агенту, що змінити',
	'Approve plan': 'Погодити',
	'The plan is approved': 'План погоджено',
	'Back to chat': 'До чату',
	'The window stopped because of an error': 'Помилка вікна',
	'Agents and commands continue to run. When the window reloads, your tasks and chats stay in their places.':
		'Агенти й команди працюють далі.',
	'The application files changed. Restart Brigadir.':
		'Файли застосунку змінились. Перезапусти Бригадир.',
	'Reload the window': 'Перезавантажити вікно',
	'The app code changed. Save your changes and reload the window.':
		'Код застосунку змінився. Збережи зміни й перезавантаж вікно.',
	'Copy the details': 'Копіювати деталі',
	'Error details': 'Деталі помилки',
	'Show again': 'Показати знову',
	'The task window stopped because of an error': 'Помилка вікна задачі',
	'The board stopped because of an error': 'Помилка дошки',
	'The chat stopped because of an error': 'Помилка чату',
	'The document stopped because of an error': 'Помилка документа',
	'The panel stopped because of an error': 'Помилка панелі',
	'The console stopped because of an error': 'Помилка консолі',
	'The browser stopped because of an error': 'Помилка браузера',
	'The simulator stopped because of an error': 'Помилка симулятора',
	'The Brigadir window crashes again': 'Повторний збій вікна Бригадира',
	'The window process stopped two times in one minute.': 'Процес вікна зупинився двічі за хвилину.',
	// spec/chat#mcp-calls: MCP calls in the log — the verb by state (doing, done, not done), the second-line words and the fields of the expanded row.
	'Proposing a split': 'Пропонує розбиття',
	'Proposed a split': 'Запропонував розбиття',
	'Could not propose a split': 'Розбиття не запропоновано',
	'Assigning a part': 'Доручає частину',
	'Assigned a part': 'Доручив частину',
	'Could not assign the part': 'Частину не доручено',
	'Sending a prompt': 'Надсилає промпт',
	'Sent a prompt': 'Надіслав промпт',
	'Could not send the prompt': 'Промпт не надіслано',
	'Answering the worker': 'Відповідає воркеру',
	'Answered the worker': 'Відповів воркеру',
	'Could not send the answer': 'Відповідь не надіслано',
	'Checking the status': 'Перевіряє стан',
	'Checked the status': 'Перевірив стан',
	'Could not get the status': 'Стан не отримано',
	'Reading the report': 'Читає звіт',
	'Read the report': 'Прочитав звіт',
	'Could not read the report': 'Звіт не прочитано',
	'Reading the chat': 'Читає чат',
	'Read the chat': 'Прочитав чат',
	'Could not read the chat': 'Чат не прочитано',
	'Reading the changes': 'Переглядає зміни',
	'Read the changes': 'Переглянув зміни',
	'Could not read the changes': 'Зміни не прочитано',
	'Sending the review': 'Надсилає ревʼю',
	'Sent the review': 'Надіслав ревʼю',
	'Could not send the review': 'Ревʼю не надіслано',
	'Approving the work': 'Схвалює роботу',
	'Approved the work': 'Схвалив роботу',
	'Could not approve the work': 'Роботу не схвалено',
	'Accepting the part': 'Приймає частину',
	'Accepted the part': 'Прийняв частину',
	'Could not accept the part': 'Частину не прийнято',
	'Asking the foreman': 'Питає бригадира',
	'Asked the foreman': 'Спитав бригадира',
	'Could not ask the foreman': 'Питання бригадиру не надіслано',
	'Writing a log entry': 'Пише запис',
	'Left a log entry': 'Залишив запис',
	'Could not leave the log entry': 'Запис не залишено',
	'Reading the crew log': 'Читає записи бригади',
	'Read the crew log': 'Прочитав записи бригади',
	'Could not read the crew log': 'Записи бригади не прочитано',
	'Asking you': 'Питає тебе',
	'Asked you': 'Спитав тебе',
	'Could not ask you': 'Питання тобі не надіслано',
	// spec/tasks#agent-created-tasks: create_task and its card.
	'Proposing a task': 'Пропонує задачу',
	'Proposed a task': 'Запропонував задачу',
	'Could not propose a task': 'Задачу не запропоновано',
	// spec/todo-and-slack-inbox#todo: the Todo section — lists, items, the module, the menu items and the chat tools.
	Todo: 'Todo',
	'To-do lists, by project or without one.': 'Списки справ — за проєктом чи без нього.',
	'Filter to-dos': 'Фільтр справ',
	'New list': 'Новий список',
	'Untitled list': 'Список без назви',
	'The list was deleted': 'Список видалено',
	'The chat was deleted': 'Чат видалено',
	'The bot was deleted': 'Бота видалено',
	'Continue on the computer.': 'Продовж на компʼютері.',
	'Undo (toast)': 'Скасувати',
	Empty: 'Порожньо',
	'All done': 'Усе виконано',
	'{done} of {total} done': '{done} з {total} виконано',
	'Move to project': 'Перемістити в проєкт',
	'Move to list': 'Перемістити в список',
	'Delete the list?': 'Видалити список?',
	'The list and its items are deleted.': 'Список і його справи буде видалено.',
	'Rename the list': 'Перейменувати список',
	'Select a list': 'Вибери список',
	'No lists yet': 'Списків ще немає',
	'Add a to-do': 'Додати справу',
	'Done · {n}': 'Виконано · {n}',
	'Edit (to-do)': 'Редагувати',
	'Make a task': 'Створити задачу',
	Inbox: 'Вхідні',
	'To-do deleted': 'Справу видалено',
	'Could not save the to-do.': 'Не вдалося зберегти справу.',
	'Could not create the list.': 'Не вдалося створити список.',
	'Could not rename the list.': 'Не вдалося перейменувати список.',
	'Could not delete the list.': 'Не вдалося видалити список.',
	'Could not move the to-do.': 'Не вдалося перемістити справу.',
	'To-do actions': 'Дії зі справою',
	'List actions': 'Дії зі списком',
	'List project': 'Проєкт списку',
	'Drag to reorder': 'Перетягни, щоб змінити порядок',
	'Done (to-do)': 'Виконано',
	'Open in Slack': 'Відкрити в Slack',
	'Previous to-do': 'Попередня справа',
	'Next to-do': 'Наступна справа',
	'Unfold to-do': 'Розгорнути справу',
	'Fold to-do': 'Згорнути справу',
	'Edit to-do': 'Редагувати справу',
	'Toggle done': 'Змінити стан виконання',
	'Delete to-do': 'Видалити справу',
	'Move up': 'Перемістити вище',
	'Move down': 'Перемістити нижче',
	'Open list': 'Відкрити список',
	'Adding a to-do': 'Додає справу',
	'Added a to-do': 'Додав справу',
	Remembering: 'Запамʼятовує',
	Remembered: 'Запамʼятав',
	'Could not remember': 'Не запамʼятовано',
	'Updating a memory': 'Оновлює памʼять',
	'Updated a memory': 'Оновив памʼять',
	'Could not update the memory': 'Памʼять не оновлено',
	Forgetting: 'Забуває',
	Forgot: 'Забув',
	'Could not forget': 'Не забуто',
	'Searching memory': 'Шукає в памʼяті',
	'Searched memory': 'Пошукав у памʼяті',
	'Could not search memory': 'Памʼять не прочитано',
	'Could not add the to-do': 'Справу не додано',
	'Reading to-do lists': 'Читає списки справ',
	'Read to-do lists': 'Прочитав списки справ',
	'Could not read the to-do lists': 'Списки справ не прочитано',
	// spec/settings-modules-and-onboarding#brigadir-chat: the Brigadir section and its chat.
	'Brigadir (section)': 'Бригадир',
	Setups: 'Налаштування',
	Chats: 'Чати',
	'Filter chats': 'Фільтр чатів',
	'New chat': 'Новий чат',
	'Not set up': 'Не налаштовано',
	'{n} of {total} · {step}': '{n} з {total} · {step}',
	'Ask about tasks, code or settings': 'Питай про задачі, код чи налаштування',
	'Set up a Slack bot for me': 'Налаштуй Slack-бота для мене',
	'Make the code font one size bigger': 'Збільш шрифт коду на 1',
	'Three columns instead of two': 'Три колонки замість двох',
	'What is up with my tasks in {project}?': 'Що з моїми задачами в {project}?',
	'How is the main flow built in {project}?': 'Як у {project} побудовано основний сценарій?',
	'Turn on access from my laptop': 'Увімкни доступ з ноутбука',
	'Ask Brigadir: «{query}»': 'Спитати Бригадира: «{query}»',
	'Ask Brigadir': 'Спитати Бригадира',
	'Ask about {project}': 'Спитай про {project}',
	Coordinator: 'Координатор',
	'Coordinator of {project}': 'Координатор {project}',
	'Knows all tasks, PRs and agents of this project. Assign work, ask how things stand or change the order. Agents in tasks write the code.':
		'Знає всі задачі, PR і агентів цього проєкту. Доручи роботу, спитай про стан або зміни порядок. Код пишуть агенти в задачах.',
	'What is happening now?': 'Що зараз відбувається?',
	'All tasks in short': 'Коротко про всі задачі',
	'What should come first?': 'Що робити першим?',
	'Order and dependencies': 'Порядок і залежності',
	'Split the work into tasks': 'Розбий роботу на задачі',
	'Describe the goal, get a plan': 'Опиши мету, решту запропонує',
	'Split this work into tasks:': 'Розбий цю роботу на задачі:',
	'What do you decide yourself?': 'Що ти вирішуєш сам?',
	'By the autonomy level': 'За рівнем автономності',
	'Assign work, ask, change the order': 'Доручи, спитай, зміни порядок',
	'Ask the coordinator of {project}: «{query}»': 'Спитати координатора {project}: «{query}»',
	'Could not open the coordinator.': 'Не вдалося відкрити координатора.',
	'View plan': 'Переглянути план',
	'Coordinator of all projects': 'Координатор усіх проєктів',
	'Ask about any project or assign work': 'Спитай про будь-який проєкт або доручи роботу',
	'Whole conversation': 'Уся розмова',
	'Updated {time}': 'Оновлено {time}',
	'Give the coordinator work, and it will hand it to the agents.':
		'Доручи роботу координатору, і він передасть її агентам.',
	'Waits for you:': 'Чекає на тебе:',
	'In progress:': 'У роботі:',
	'Completed today:': 'Завершено сьогодні:',
	'Merge #{n}': 'Змерджити #{n}',
	'The agent asks': 'Питання агента',
	'The pull request needs you': 'PR чекає на тебе',
	'And {n} more': 'І ще {n}',
	'Proposing tasks': 'Пропонує задачі',
	'Proposed tasks': 'Запропонував задачі',
	'Could not propose tasks': 'Задачі не запропоновано',
	// spec/team
	'Shared plan': 'Спільний план',
	'Go on by the shared plan.': 'Продовжуй за спільним планом.',
	'Agreed on {n} of {total}': 'Погодили {n} з {total}',
	'The agents did not agree': 'Агенти не домовились',
	'Conversation of the agents': 'Розмова агентів',
	'proposal (team)': 'пропозиція',
	'Reading the project and writing': 'Читає проєкт і пише',
	'No proposal': 'Без пропозиції',
	'Whole proposal': 'Уся пропозиція',
	'In short': 'Коротко',
	'to {name}': 'для {name}',
	'Let them decide': 'Хай домовляться самі',
	'{names} agreed on a plan': '{names} узгодили план',
	'The conversation of {names} was stopped': 'Розмову {names} зупинено',
	'The agents begin when {name} finishes its turn.': 'Агенти почнуть, коли {name} закінчить хід.',
	'{name} dropped out': '{name} далі не бере участі',
	'Answering now: {names}': 'Зараз відповідають: {names}',
	'The plan so far': 'План на зараз',
	'The agents could not agree on a plan': 'Агенти не змогли узгодити план',
	'The conversation is stopped': 'Розмову агентів зупинено',
	'Start without a shared plan': 'Почати без спільного плану',
	Proposals: 'Пропозиції',
	'up to {n} rounds': 'до {n} раундів',
	'your decision': 'вирішуєш ти',
	'round {n} of {total}': 'раунд {n} із {total}',
	'{name} writes': 'пише {name}',
	'Check (step)': 'Перевірка',
	'by {names}': 'перевіряє {names}',
	'by {names} (several)': 'перевіряють {names}',
	'Steps of the work': 'Кроки роботи',
	'{names} agree on a plan': '{names} узгоджують план',
	'{names} and {n} more': '{names} і ще {n}',
	'{a} and {b}': '{a} і {b}',
	'The agents wait for your decision': 'Агенти чекають на твоє рішення',
	'Write to everyone · {names} to one only': 'Напиши всім · {names} лише одному',
	'{a} or {b}': '{a} або {b}',
	'Agents of the task': 'Агенти задачі',
	// spec/tasks#hand-over
	'Hand over to another agent': 'Передати іншому агенту',
	'Same task and chat. The new agent reads what is done and goes on.':
		'Та сама задача і чат. Новий агент прочитає, що зроблено, і продовжить.',
	'Hand over': 'Передати',
	'{agent} gets': '{agent} отримає',
	'Conversation summary': 'Підсумок розмови',
	'Plan · {done} of {total}': 'План · {done} з {total}',
	'No limit data': 'без даних про ліміт',
	'{agent} reads the conversation': '{agent} читає розмову',
	'Turn {agent} on in Settings ▸ Agents.': 'Увімкни {agent}: Налаштування ▸ Агенти.',
	'Wait for the end of the turn.': 'Дочекайся кінця турну.',
	'Could not hand over the task.': 'Не вдалося передати задачу.',
	'{agent} goes on from here': 'Далі працює {agent}',
	'Or do not wait:': 'Або не чекай:',
	'Writes the code': 'Пише код',
	'Let it write': 'Хай пише',
	'Remove {name}': 'Прибрати {name}',
	'One writes the code, the others agree on the plan with it and check the work. Each of them spends tokens.':
		'Один пише код, решта узгоджує з ним план і перевіряє роботу. Кожен витрачає токени.',
	'Whole crew': 'Уся бригада',
	'The new agent reads the chat and the changes first.':
		'Новий агент спершу прочитає розмову і зміни.',
	'Could not change the agents of the task.': 'Не вдалося змінити агентів задачі.',
	'Could not send your word to the agents.': 'Не вдалося передати це агентам.',
	'The agents did not agree. Decide what they left open.':
		'Агенти не домовились. Виріши те, що вони лишили відкритим.',
	// spec/coordinator#goals
	Goal: 'Ціль',
	'Goal «{title}»': 'Ціль «{title}»',
	'Goal «{title}» changed': 'Ціль «{title}» змінено',
	'Goal «{title}» closed': 'Ціль «{title}» закрито',
	'Goal reached': 'Ціль досягнуто',
	'Remove goal': 'Прибрати ціль',
	'Set a goal': 'Поставити ціль',
	'Set a goal for the open tasks. Ask me what to call it and when it is due.':
		'Постав ціль для відкритих задач. Спитай мене, як її назвати і на коли вона.',
	'Held back by': 'Тримає',
	'Other tasks start after it': 'Після неї почнуться інші задачі',
	'by {date}': 'до {date}',
	'Could not change the goal.': 'Не вдалося змінити ціль.',
	'Setting a goal': 'Ставить ціль',
	'Set a goal (done)': 'Поставив ціль',
	'Could not set the goal': 'Ціль не поставлено',
	'Setting the order of tasks': 'Задає порядок задач',
	'Set the order of tasks': 'Задав порядок задач',
	'Could not set the order of tasks': 'Порядок задач не задано',
	'After «{title}»': 'Після «{title}»',
	'Do not wait for another task': 'Не чекати іншої задачі',
	'Which tasks to create?': 'Які задачі створити?',
	'Could not create': 'Не вдалося створити',
	'Not created': 'Не створено',
	'Starts now': 'Почнеться одразу',
	'Waits in the backlog': 'Чекатиме в беклозі',
	'Task «{title}» no longer waits': 'Задача «{title}» більше не чекає',
	'«{title}» starts after «{first}»': '«{title}» почнеться після «{first}»',
	'Could not undo the order.': 'Не вдалося скасувати порядок.',
	'The same files': 'Ті самі файли',
	'Which goes first?': 'Що перше?',
	'Which should go first: «{one}» or «{two}»? They change the same files.':
		'Що робити першим: «{one}» чи «{two}»? Вони змінюють ті самі файли.',
	'Decided without you': 'Вирішено без тебе',
	'Completed today': 'Завершено сьогодні',
	'The agent withdrew the question': 'Агент відкликав питання',
	'The agent withdrew the plan': 'Агент відкликав план',
	'A worker waits for you': 'На тебе чекає воркер',
	'What changed in {project} this week?': 'Що змінилось у {project} за тиждень?',
	'Set up with Brigadir': 'Налаштувати з Бригадиром',
	Undone: 'Повернуто',
	Secret: 'Секрет',
	'Goes to the Keychain, not to the agent.':
		'Зберігається в системному сховищі ключів. Агент не отримує значення.',
	'Checking with Slack': 'Перевірка в Slack',
	// spec/settings-modules-and-onboarding#secret-guide: what a secret card's token is and how to get it; Slack's own names stay English.
	"The bot's token: Brigadir posts and hears mentions as the bot.":
		'Токен бота: від імені бота Бригадир пише в Slack і чує згадки.',
	'The app-level token: it keeps Brigadir connected to Slack (Socket Mode).':
		'Токен рівня застосунку: тримає зʼєднання Бригадира зі Slack (Socket Mode).',
	'Your own Slack token: Brigadir reads your mentions with it.':
		'Твій власний токен Slack: з ним Бригадир читає згадки про тебе.',
	'Open {page} in your Slack app.': 'Відкрий {page} у своєму Slack-застосунку.',
	'Open {page} in your Slack app: pick the app first.':
		'Відкрий {page} у своєму Slack-застосунку: спершу вибери застосунок.',
	'Press Install to Workspace, then Allow.': 'Натисни Install to Workspace, потім Allow.',
	'Copy the Bot User OAuth Token (xoxb-…) and paste it here.':
		'Скопіюй Bot User OAuth Token (xoxb-…) і встав сюди.',
	'Under App-Level Tokens, press Generate Token and Scopes, add connections:write and press Generate.':
		'У розділі App-Level Tokens натисни Generate Token and Scopes, додай connections:write і натисни Generate.',
	'Copy the token (xapp-…) and paste it here.': 'Скопіюй токен (xapp-…) і встав сюди.',
	'Under User Token Scopes, add the ones that are missing: {scopes}.':
		'У User Token Scopes додай ті, яких бракує: {scopes}.',
	'Press Reinstall to Workspace, then Allow.': 'Натисни Reinstall to Workspace, потім Allow.',
	'Copy the User OAuth Token (xoxp-…) and paste it here.':
		'Скопіюй User OAuth Token (xoxp-…) і встав сюди.',
	'Connected as {who}': 'Підключено як {who}',
	'Missing scopes: {scopes}': 'Бракує scopes: {scopes}',
	'Add them in OAuth & Permissions, then Reinstall to Workspace.':
		'Додай їх в OAuth & Permissions, потім Reinstall to Workspace.',
	'Slack setup': 'Налаштування Slack',
	'Bot token (field)': 'Токен бота',
	'App-level token (field)': 'Токен застосунку',
	'Could not change the setting.': 'Не вдалося змінити налаштування.',
	'Could not undo the change.': 'Не вдалося скасувати зміну.',
	Rename: 'Перейменувати',
	'Rename the chat': 'Перейменувати чат',
	'Brigadir chat': 'Чат Бригадира',
	// spec/settings-modules-and-onboarding#brigadir-memory: Brigadir memory — the screen, the notices, the action.
	'Brigadir: memory': 'Бригадир: памʼять',
	'Brigadir memory': 'Памʼять Бригадира',
	Memory: 'Памʼять',
	'Remembered:': 'Запамʼятав:',
	'Open memory': 'Відкрити памʼять',
	'Forgot:': 'Забув:',
	People: 'Люди',
	Channels: 'Канали',
	Procedures: 'Процедури',
	Preferences: 'Вподобання',
	Other: 'Інше',
	Person: 'Людина',
	Place: 'Місце',
	Procedure: 'Процедура',
	Preference: 'Вподобання',
	Fact: 'Факт',
	'Filter memory': 'Фільтр памʼяті',
	'No memories yet': 'Ще нічого не запамʼятав',
	'Memory is full. Forget some facts.': 'Памʼять заповнена. Забудь кілька фактів.',
	'This looks like a secret: secrets are never kept.': 'Схоже на секрет: секретів не зберігаю.',
	'The fact changed since. Undo is off.': 'Факт уже змінився. Скасувати не можна.',
	'This fact is gone.': 'Цього факту вже немає.',
	'Could not change the memory.': 'Не вдалося змінити памʼять.',
	was: 'було',
	'Added by you': 'Додано тобою',
	'A fact in one line': 'Факт одним рядком',
	'Fact kind': 'Вид факту',
	'Undo (memory)': 'Скасувати',
	'Edit (memory)': 'Змінити',
	'Chat with them, or let them watch your projects.':
		'Спілкуйся з ними в чаті або доручи стежити за проєктами.',
	'Answers about tasks and code, changes settings, sets things up.':
		'Відповідає про задачі й код, змінює налаштування, підключає інтеграції.',
	'Brigadir is ready. Add the others in Bots ▸ New bot':
		'Бригадир уже готовий. Інших можна додати в «Боти ▸ Новий бот»',
	'Who makes the decisions in a task.': 'Хто приймає рішення в задачі.',
	'Change it any time: the Autonomy button at the bottom left.':
		'Рівень можна змінити будь-коли: кнопка «Автономність» унизу ліворуч.',
	'Could not archive the chat.': 'Не вдалося архівувати чат.',
	'Could not delete the chat.': 'Не вдалося видалити чат.',
	'Could not rename the chat.': 'Не вдалося перейменувати чат.',
	'Delete the chat?': 'Видалити чат?',
	'The chat and its history are deleted. Settings it changed stay.':
		'Чат і його історія видаляються. Змінені ним налаштування лишаються.',
	Declined: 'Відхилено',
	Cancelled: 'Скасовано',
	// spec/settings-modules-and-onboarding#brigadir-chat-tools: tool rows of the Brigadir chat.
	'Reading the bot list': 'Читає список ботів',
	'Read the bot list': 'Прочитав список ботів',
	'Could not read the bot list': 'Не вдалося прочитати список ботів',
	'Routing the request': 'Вибирає бота для запиту',
	'Checked who can take the request': 'Перевірив, хто може взяти запит',
	'Could not route the request': 'Не вдалося передати запит',
	'Looking up settings': 'Шукає налаштування',
	'Looked up settings': 'Знайшов налаштування',
	'Could not look up settings': 'Налаштування не знайдено',
	'Changing a setting': 'Змінює налаштування',
	'Changed a setting': 'Змінив налаштування',
	'Could not change the setting': 'Налаштування не змінено',
	'Opening Settings': 'Відкриває налаштування',
	'Opened Settings': 'Відкрив налаштування',
	'Could not open Settings': 'Налаштування не відкрито',
	'Starting a setup': 'Починає налаштування',
	'Started a setup': 'Почав налаштування',
	'Could not start the setup': 'Налаштування не почато',
	'Asking for a token': 'Просить токен',
	'Got a token': 'Токен збережено',
	'No token came': 'Токена немає',
	'Showing a link': 'Показує посилання',
	'Showed a link': 'Показав посилання',
	'Could not show the link': 'Посилання не показано',
	'Asking a task': 'Питає агента задачі',
	'Asked a task': 'Спитав агента задачі',
	'Could not ask the task': 'Не вдалося спитати агента задачі',
	'Opening a task': 'Відкриває задачу',
	'Opened a task': 'Відкрив задачу',
	'Could not open the task': 'Задачу не відкрито',
	'Saving a note': 'Зберігає нотатку',
	'Saved a note': 'Зберіг нотатку',
	'Could not save the note': 'Нотатку не збережено',
	'Watching a task': 'Стежить за задачею',
	'Could not watch the task': 'Не вдалося стежити за задачею',
	'Stopping a watch': 'Перестає стежити',
	'Stopped watching': 'Більше не стежить',
	'Could not stop watching': 'Не вдалося перестати стежити',
	'Open note': 'Відкрити нотатку',
	'Note saved': 'Нотатку збережено',
	'CI passed': 'CI пройшов',
	'CI failed': 'Помилка CI',
	'CI cancelled': 'CI скасовано',
	'Could not restore the chat.': 'Не вдалося повернути чат.',
	'The agent proposes a new task.': 'Агент пропонує нову задачу.',
	'Proposed in': 'Запропоновано в',
	'full patch': 'повний патч',
	'{agent} proposes a task': '{agent} пропонує задачу',
	'The task could not be created.': 'Не вдалося створити задачу.',
	'Starts once created · new branch': 'Запуск одразу · нова branch',
	'Goes to the backlog · new branch': 'У беклог · нова branch',
	Decline: 'Відхилити',
	'Open in the sheet': 'Параметри задачі',
	'Task created': 'Задачу створено',
	'Task not created': 'Задачу не створено',
	'Created from': 'Створено з',
	// spec/projects-and-board#folders-mid-task: a folder joins a running task.
	'Adding a folder': 'Додає теку',
	'Added a folder': 'Додав теку',
	'Could not add the folder': 'Теку не додано',
	'Posting to Slack': 'Пише в Slack',
	'Posted to Slack': 'Написав у Slack',
	'Could not post to Slack': 'Не вдалося написати в Slack',
	'the task’s Slack thread': 'тред задачі в Slack',
	// spec/tasks#task-messages: an agent writes to another task of the project.
	'Looking up tasks': 'Шукає задачі',
	'Looked up tasks': 'Знайшов задачі',
	'Could not look up tasks': 'Не вдалося знайти задачі',
	'Writing to a task': 'Пише в задачу',
	'Wrote to a task': 'Написав у задачу',
	'Offering a review': 'Пропонує ревʼю',
	'Offered a review': 'Запропонував ревʼю',
	'Could not offer a review': 'Не вдалося запропонувати ревʼю',
	'Answering a reviewer': 'Відповідає ревʼюеру',
	'Answered a reviewer': 'Відповів ревʼюеру',
	'Could not answer the reviewer': 'Не вдалося відповісти ревʼюеру',
	'Review before PR': 'Ревʼю перед PR',
	// spec/reviews: the steps, the strip, the findings and the person's answers.
	'Plan review': 'Ревʼю плану',
	'Mid-task review': 'Ревʼю посеред задачі',
	'mid-task': 'посеред задачі',
	'before PR': 'перед PR',
	'Mid-task': 'Посеред задачі',
	'Before PR': 'Перед PR',
	'not started': 'не почато',
	Findings: 'Зауваження',
	open: 'відкрите',
	new: 'нове',
	'Fix {n}': 'Виправити {n}',
	'Review closed': 'Ревʼю закрито',
	'{reviewer} reading': '{reviewer} читає',
	'{reviewer} checks the fixes': '{reviewer} звіряє правки',
	'{agent} revises the plan': '{agent} переписує план',
	'Plan vs ticket': 'План і тикет',
	'Plan vs code': 'План і код',
	'Gaps in the ticket': 'Прогалини в тикеті',
	missed: 'пропущено',
	contradicts: 'суперечить',
	'out of scope': 'поза задачею',
	'wrong assumption': 'хибне припущення',
	'left open': 'не вирішено',
	'cannot verify': 'не перевірити',
	split: 'поділ',
	gap: 'прогалина',
	'ended by the approval': 'завершено погодженням',
	'Open the source': 'Відкрити джерело',
	'Saving a source': 'Зберігає джерело',
	'Saved a source': 'Зберіг джерело',
	'Could not save the source': 'Не вдалося зберегти джерело',
	// spec/design-review#card: the design review card, its viewer and its service row.
	'Filing the design review': 'Подає ревʼю дизайну',
	'Filed the design review': 'Подав ревʼю дизайну',
	'Could not file the design review': 'Не вдалося подати ревʼю дизайну',
	'Design review': 'Ревʼю дизайну',
	'Design review passed': 'Ревʼю дизайну пройдено',
	Figma: 'Figma',
	Property: 'Властивість',
	Expected: 'Очікується',
	'On device': 'На пристрої',
	mismatch: 'розбіжність',
	'old screenshot': 'старий знімок',
	'no screenshot': 'без знімка',
	'no design image': 'без зображення дизайну',
	'before the last change': 'до останньої зміни',
	'No screenshot': 'Без знімка',
	'No design image': 'Без зображення дизайну',
	design: 'дизайн',
	'{agent} takes new screenshots': '{agent} робить нові знімки',
	'{n} with an old screenshot': '{n} зі старим знімком',
	'{n} without a screenshot': '{n} без знімка',
	'{n} without a design image': '{n} без зображення дизайну',
	'{rows} not accepted': '{rows} не прийнято',
	'Images of {node}': 'Зображення: {node}',
	'Reading the plan': 'Читає план',
	'Read the plan': 'Прочитав план',
	'Could not read the plan': 'Не вдалося прочитати план',
	'Reading the sources': 'Читає джерела',
	'Read the sources': 'Прочитав джерела',
	'Could not read the sources': 'Не вдалося прочитати джерела',
	'Sending the plan review': 'Надсилає ревʼю плану',
	'Sent the plan review': 'Надіслав ревʼю плану',
	'Could not send the plan review': 'Не вдалося надіслати ревʼю плану',
	'{count} open': 'відкрито {count}',
	'{n} accepted': 'прийнято {n}',
	'no findings': 'без зауважень',
	'by you': 'тобою',
	'after {reason}': 'після: {reason}',
	'Code reviews': 'Ревʼю коду',
	Reviews: 'Ревʼю',
	'Another signed-in agent, else a fresh session': 'Інший авторизований агент або нова сесія',
	'Remember for code reviews': 'Запамʼятати для ревʼю коду',
	'One read: findings go to {agent}, the reviewer checks only that they are closed':
		'Одне читання: зауваження йдуть {agent}, ревʼюер лише звіряє, чи їх закрито',
	'{files} after the review': '{files} після ревʼю',
	'{reviewers} and {agent} did not close them; your call':
		'{reviewers} і {agent} їх не закрили; вирішуєш ти',
	'The review left findings open; your call.':
		'Залишилися зауваження ревʼю. Потрібне твоє рішення.',
	// spec/reviews#classes: the task's class — the tool, the chat row and Settings ▸ Agents ▸ Reviews.
	'Setting the task class': 'Визначає клас задачі',
	'Set the task class': 'Визначив клас задачі',
	'Could not set the task class': 'Не вдалося визначити клас задачі',
	// spec/smoke-run: the smoke run with its limit, and Ready to look.
	'Starting the smoke run': 'Запускає smoke-прогін',
	'Started the smoke run': 'Запустив smoke-прогін',
	'Could not start the smoke run': 'Не вдалося запустити smoke-прогін',
	'Starting a smoke step': 'Починає крок smoke-прогону',
	'Started a smoke step': 'Почав крок smoke-прогону',
	'Could not start the smoke step': 'Не вдалося почати крок smoke-прогону',
	// spec/smoke-run#video
	'Smoke run video': 'Відео smoke-прогону',
	'Records the page or the device during the run. Videos stay for 14 days.':
		'Записує сторінку або пристрій під час прогону. Відео зберігається 14 днів.',
	'Only failed runs (video)': 'Лише коли не пройшов',
	'Always (video)': 'Завжди',
	'Never (video)': 'Ніколи',
	'Step {n} · {step}': 'Крок {n} · {step}',
	'Time in the video': 'Час у відео',
	'Play the video': 'Відтворити відео',
	'Pause the video': 'Призупинити відео',
	'Save the video': 'Зберегти відео',
	'Show in full size': 'Показати на все вікно',
	'Could not save the video.': 'Не вдалося зберегти відео.',
	'The video could not be read.': 'Не вдалося прочитати відео.',
	'Filing the smoke report': 'Надсилає звіт smoke-прогону',
	'Filed the smoke report': 'Надіслав звіт smoke-прогону',
	'Could not file the smoke report': 'Не вдалося надіслати звіт smoke-прогону',
	'Telling you a screen is ready': 'Повідомляє про готовність екрана',
	'Told you a screen is ready': 'Повідомив про готовність екрана',
	'Could not tell you about the screen': 'Не вдалося повідомити про готовність екрана',
	'Smoke run': 'Smoke-прогін',
	'{time} left of {n} min': 'лишилось {time} з {n} хв',
	'stopped at {n} min': 'зупинено на {n} хв',
	'{agent} writes the report': '{agent} пише звіт',
	'+5 min': '+5 хв',
	'Give 5 more minutes': 'Дати ще 5 хвилин',
	'Stop the smoke run': 'Зупинити smoke-прогін',
	'Smoke run steps': 'Кроки smoke-прогону',
	smoke: 'smoke',
	'stopped at the limit': 'зупинено за лімітом',
	'{checked} of {all} steps': 'кроки: {checked} з {all}',
	'{n} failed': 'не пройшли: {n}',
	'no report': 'без звіту',
	'stopped with the turn': 'зупинено разом із турном',
	'the agent did not report': 'агент не надіслав звіт',
	'not in the report': 'немає у звіті',
	'failed (step)': 'не пройшло',
	'unchecked (step)': 'не перевірено',
	ready: 'готово',
	'Ready to look': 'Можна дивитись',
	'Ready to merge': 'Готово до мерджу',
	'Review required': 'Потрібне ревʼю',
	'Merge blocked': 'Мердж заблоковано',
	'Behind {base}': 'Відстає від {base}',
	'Merged (PR)': 'Змерджено',
	'Draft (PR)': 'Чернетка',
	'Ready to look: {screen} on {device}.': 'Можна дивитись: {screen} на {device}.',
	'Ready to look: {screen}.': 'Можна дивитись: {screen}.',
	'Smoke run limit': 'Ліміт smoke-прогону',
	'At the limit the run stops and the agent reports.':
		'Після вичерпання часу прогін зупиняється. Агент готує звіт.',
	'min (limit)': 'хв',
	'Could not change the smoke run.': 'Не вдалося змінити smoke-прогін.',
	'Small (class)': 'Мала',
	'Medium (class)': 'Середня',
	'Large (class)': 'Велика',
	class: 'клас',
	'review before PR': 'ревʼю перед PR',
	'plan · plan review': 'план · ревʼю плану',
	'plan · reviews': 'план · ревʼю',
	'plan · reviews · workers': 'план · ревʼю · воркери',
	'hires workers': 'наймає воркерів',
	'more than a small task': 'більше за малу задачу',
	'after the hired parts': 'після виконання доручених частин',
	'after PR #{n}': 'після PR #{n}',
	'plan mode': 'режим плану',
	'for a Medium task': 'для середньої задачі',
	'for a Large task': 'для великої задачі',
	'after the approved plan': 'після погодженого плану',
	'Small task limit': 'Ліміт малої задачі',
	'A small task that grows past this gets a mid-task review.':
		'Мала задача, що виросла понад цю межу, дістає ревʼю посеред задачі.',
	'files (limit)': 'файлів',
	'lines (limit)': 'рядків',
	'Asking for a review': 'Просить ревʼю',
	'Asked for a review': 'Попросив ревʼю',
	'Could not ask for a review': 'Не вдалося попросити ревʼю',
	'Changed since the review': 'Змінено після ревʼю',
	'Could not start the review': 'Не вдалося почати ревʼю',
	Fixing: 'Виправляє',
	resolved: 'закрито',
	sent: 'надіслано',
	'round {n}': 'раунд {n}',
	waits: 'чекає',
	answered: 'з відповіддю',
	'From the task start': 'Від початку задачі',
	Log: 'Лог',
	'Not reviewed': 'Без ревʼю',
	'Review again': 'Повторити ревʼю',
	'Review first': 'Спершу ревʼю',
	'Review in progress': 'Ревʼю триває',
	'Review skipped': 'Ревʼю пропущено',
	'Review passed': 'Ревʼю пройдено',
	'Your call': 'Вирішуєш ти',
	'Review stopped': 'Ревʼю зупинено',
	'Review did not start': 'Ревʼю не почалося',
	'Review has no result': 'Ревʼю без результату',
	'{reviewer} ended two turns without a result': '{reviewer} двічі закінчив хід без результату',
	'No result': 'Без результату',
	'no result': 'без результату',
	'No reviewer is available.': 'Немає ревʼюера.',
	'No reviewer is available: no agent is signed in.': 'Немає ревʼюера: жоден агент не підключений.',
	'No reviewer is available: every agent is out of usage or failed to start.':
		'Немає ревʼюера: усі агенти вичерпали ліміт або не запустилися.',
	Reviewed: 'Переглянуто',
	'Since the last review': 'Після останнього ревʼю',
	'Start again': 'Почати знову',
	What: 'Що',
	'What the reviewers read': 'Що читають ревʼюери',
	checking: 'перевіряє',
	'did not start': 'не почав',
	reading: 'читає',
	review: 'ревʼю',
	started: 'почалося',
	'stopped by you': 'зупинено тобою',
	'changed after the review': 'змінено після ревʼю',
	'{agent} fixes': '{agent} править',
	'{agent} thinks the task is done': '{agent} вважає задачу готовою',
	'{files} changed since the task start': '{files} змінено від початку задачі',
	'{n} answered': '{n} з відповіддю',
	'{n} fixed': '{n} виправлено',
	fixed: 'виправлено',
	'Could not write to the task': 'Не вдалося написати в задачу',
	'No task with this ID in this project. Call tasks_list for the IDs.': 'немає такої задачі',
	'This is your own task.': 'це ця сама задача',
	'A crew worker takes messages through its crew’s task: use crewTaskId.': 'воркер бригади',
	'The task is archived.': 'задача в архіві',
	'The task is in the backlog and has not started.': 'задача в беклозі',
	'The task runs in a CLI terminal and takes no messages.': 'задача в CLI',
	'The task’s agent could not start. Try again later.': 'агент не запустився',
	'The person declined the message.': 'відхилено',
	// The agent asked, the folder did not join: refused by the person or already in the task.
	'Did not add the folder': 'Не додав теку',
	'The person declined adding the folder.': 'відхилено',
	'The folder is already in the task.': 'вже в задачі',
	'The folder could not be added.': 'Не вдалося додати теку.',
	'reading only': 'лише читання',
	'The folder is locked by another task.': 'Теку зайнято іншою задачею.',
	'Opening the page': 'Відкриває сторінку',
	'Opened the page': 'Відкрив сторінку',
	'Could not open the page': 'Сторінку не відкрито',
	'Checking the browser': 'Перевіряє браузер',
	'Checked the browser': 'Перевірив браузер',
	'Could not check the browser': 'Браузер не перевірено',
	'Reading the page': 'Читає сторінку',
	'Read the page': 'Прочитав сторінку',
	'Could not read the page': 'Сторінку не прочитано',
	'Reading the page console': 'Читає консоль сторінки',
	'Read the page console': 'Прочитав консоль сторінки',
	'Could not read the page console': 'Консоль сторінки не прочитано',
	'Reading the page requests': 'Переглядає запити сторінки',
	'Read the page requests': 'Переглянув запити сторінки',
	'Could not read the page requests': 'Запити сторінки не прочитано',
	'Taking a page screenshot': 'Знімає сторінку',
	'Took a page screenshot': 'Зняв сторінку',
	'Could not take a page screenshot': 'Знімок сторінки не зроблено',
	'Reading the page elements': 'Читає елементи сторінки',
	'Read the page elements': 'Прочитав елементи сторінки',
	'Could not read the page elements': 'Елементи сторінки не прочитано',
	'Acting on the page': 'Діє на сторінці',
	'Acted on the page': 'Виконав дію на сторінці',
	'Could not act on the page': 'Дію на сторінці не виконано',
	Clicking: 'Клікає',
	Clicked: 'Клікнув',
	Hovering: 'Наводить',
	Hovered: 'Навів',
	'Scrolling the page': 'Прокручує сторінку',
	'Scrolled the page': 'Прокрутив сторінку',
	'Choosing an option': 'Вибирає варіант',
	'Chose an option': 'Вибрав варіант',
	'Going back': 'Повертається назад',
	'Went back': 'Повернувся назад',
	'Going forward': 'Іде вперед',
	'Went forward': 'Пішов уперед',
	'Reloading the page': 'Перезавантажує сторінку',
	'Reloaded the page': 'Перезавантажив сторінку',
	'Asking to show the page': 'Просить показати сторінку',
	'Asked to show the page': 'Попросив показати сторінку',
	'Could not show the page': 'Сторінку не показано',
	'Setting the dialog answer': 'Задає відповідь діалогу',
	'Set the dialog answer': 'Задав відповідь діалогу',
	'Reading the task clipboard': 'Читає буфер задачі',
	'Read the task clipboard': 'Прочитав буфер задачі',
	'Pasting text': 'Вставляє текст',
	'Pasted text': 'Вставив текст',
	// spec/browser-and-simulator#background: the agent's browser in a task that is not on screen.
	'Agent in the browser': 'Агент у браузері',
	'The agent needs the page on screen': 'Агенту потрібна сторінка на екрані',
	'Decline (show the page)': 'Відмовити',
	'Agents can act on any site without confirmation':
		'Агенти можуть діяти на будь-якому сайті без підтвердження',
	'No permission card for actions. Local pages never ask.':
		'Без картки дозволу на дії. Локальні сторінки не питають.',
	// spec/notifications-slack-notes-and-schedules#slack-agent-post: Settings ▸ Modules ▸ Slack.
	'Agents can post without confirmation': 'Агенти можуть писати без підтвердження',
	"No permission card before an agent's message. The message still shows in the chat.":
		'Без картки дозволу перед повідомленням агента. Повідомлення все одно видно в чаті.',
	// spec/todo-and-slack-inbox#slack-inbox: the Slack section.
	'Slack: summaries': 'Slack: підсумки',
	Mentions: 'Згадки',
	'This week (row)': 'Цей тиждень',
	'Last week': 'Минулий тиждень',
	'Direct message (mention)': 'Особисте повідомлення',
	'all answered': 'на все відповів',
	'Asked of you': 'Просять тебе',
	'You did': 'Що ти зробив',
	'Worth knowing': 'Варто знати',
	'People (Slack)': 'Люди',
	'green — answered, amber — waiting': 'зелений — відповів, бурштиновий — чекає',
	'Made at {time}': 'Зроблено о {time}',
	'Add to Todo': 'Додати в Todo',
	'In Todo · {target}': 'У Todo · {target}',
	FYI: 'До відома',
	'What they want': 'Чого хочуть',
	'{name} is waiting for your answer': '{name} чекає на відповідь',
	'Draft reply': 'Чернетка відповіді',
	'by Brigadir, not sent yet': 'написав Бригадир, ще не надіслано',
	'Edit (draft)': 'Правити',
	'Filter and sort': 'Фільтр і сортування',
	'Archive (Slack)': 'Архів',
	'Slack with only what is yours': 'Slack, де видно лише твоє',
	'Brigadir finds who waits for you and drafts the replies. Nothing is sent without your click.':
		'Бригадир знаходить, хто чекає на тебе, і пише чернетки. Без твого натискання нічого не надішле.',
	'Reads your direct messages, mentions and threads': 'Читає твої особисті, згадки й треди',
	'Keeps the messages only on this computer': 'Зберігає повідомлення лише на цьому компʼютері',
	'Prepares replies, you send them': 'Готує відповіді, надсилаєш ти',
	'Nothing — for your information': 'Нічого — до відома',
	'By {date}': 'До {date}',
	'Due {date}': 'Термін: {date}',
	'Suggested to-do': 'Пропонована справа',
	'Added to {target}': 'Додано в {target}',
	'Undo (Slack)': 'Скасувати',
	'Open Slack settings': 'Відкрити налаштування Slack',
	'Connect my Slack account for mentions': 'Підʼєднай мій акаунт Slack для згадок',
	'Summary not made: the agent is out of quota.':
		'Підсумок не зроблено: в агента закінчилась квота.',
	'Could not make the summary.': 'Не вдалося зробити підсумок.',
	'Making the summary': 'Створення підсумку',
	'No summary yet': 'Підсумку ще немає',
	'Could not add to Todo.': 'Не вдалося додати в Todo.',
	'Could not read Slack.': 'Не вдалося прочитати Slack.',
	'Could not attach the Slack conversation.': 'Не вдалося додати розмову зі Slack.',
	'Your account': 'Твій акаунт',
	'User token': 'Токен користувача',
	'The Slack section: your mentions and day summaries. OAuth & Permissions ▸ User OAuth Token':
		'Розділ Slack: твої згадки й підсумки днів. OAuth & Permissions ▸ User OAuth Token',
	'Slack refused the token · {code}': 'Slack не прийняв токен · {code}',
	'Count @here and @channel': 'Рахувати @here і @channel',
	'User token (field)': 'Токен користувача',
	'Slack (section)': 'Slack',
	// spec/todo-and-slack-inbox#slack-inbox-entry: the Slack section's folders, list, reader and keys.
	'Filter conversations': 'Фільтр розмов',
	'Needs reply': 'Чекають відповіді',
	'Waiting on them': 'Чекаєш на них',
	Snoozed: 'Відкладені',
	// spec/tasks#task-later: a task put off.
	'For 1 hour': 'На 1 годину',
	'Until this evening': 'До вечора',
	'Until tomorrow': 'До завтра',
	'Until Monday': 'До понеділка',
	'After the PR merge': 'Після мерджу PR',
	'Snoozed till the PR merge': 'Відкладено до мерджу PR',
	'Could not bring the task back.': 'Не вдалося повернути задачу.',
	'Done (folder)': 'Готові',
	'Mark as VIP': 'Позначити як VIP',
	'Remove from VIP': 'Прибрати з VIP',
	VIP: 'VIP',
	Sort: 'Сортування',
	Newest: 'Найновіші',
	'Longest waiting': 'Найдовше чекають',
	'Person (sort)': 'Людина',
	'Channel (sort)': 'Канал',
	'Group by day': 'Групувати за днями',
	'30 days': '30 днів',
	'Pick a day': 'Вибрати день',
	'Previous month': 'Попередній місяць',
	'Next month': 'Наступний місяць',
	DMs: 'Особисті',
	Threads: 'Треди',
	Groups: 'Групи',
	'Conversation types': 'Типи розмов',
	Period: 'Період',
	Conversations: 'Розмови',
	'{channel} thread': 'тред {channel}',
	'Group: {names}': 'Група: {names}',
	'You promised': 'Ти пообіцяв',
	'Draft reminder': 'Чернетка нагадування',
	'No answer from {name}': '{name} ще не відповідає',
	'A reminder is ready below': 'Нижче готове нагадування',
	'Nobody has written since then': 'Відтоді ніхто не писав',
	'Select a conversation': 'Вибери розмову',
	'Nothing to answer': 'Немає на що відповідати',
	'Nothing here': 'Тут нічого немає',
	Snooze: 'Відкласти',
	'Archived · read-only': 'В архіві · лише читання',
	'{count} today': '{count} сьогодні',
	'Reply to {name}': 'Відповідь для {name}',
	'Reply in thread': 'Відповідь у треді',
	'Reply (field)': 'Відповідь',
	Rewrite: 'Переписати',
	'Remind in Slack': 'Нагадати в Slack',
	Remind: 'Нагадати',
	'Remind about #{n}': 'Нагадати про #{n}',
	'To (message)': 'Кому',
	'Choose a person': 'Вибери людину',
	'Find a person': 'Знайти людину',
	'Nobody found': 'Нікого не знайдено',
	'Send in Slack': 'Надіслати в Slack',
	'Sent to {name}': 'Надіслано: {name}',
	'Goes from your Slack account as a direct message.':
		'Піде з твого акаунта Slack особистим повідомленням.',
	'Could not read the people of your Slack.': 'Не вдалося прочитати людей із твого Slack.',
	'Could not delete the message from Slack.': 'Не вдалося видалити повідомлення зі Slack.',
	'The agent is out of quota.': 'Агент вичерпав ліміт.',
	'Sent · moved to {folder}': 'Надіслано · тепер у «{folder}»',
	'Could not send to Slack.': 'Не вдалося надіслати в Slack.',
	'Could not write a draft.': 'Не вдалося написати чернетку.',
	'Replying needs the chat:write permission.': 'Для відповіді потрібен дозвіл chat:write.',
	'Reinstall Slack app': 'Перевстановити Slack-застосунок',
	'Later today': 'Пізніше сьогодні',
	Tomorrow: 'Завтра',
	'Monday (snooze)': 'У понеділок',
	'Pick a date': 'Вибрати дату',
	'Snoozed till {time}': 'Відкладено до {time}',
	'Snoozed till tomorrow {time}': 'Відкладено до завтра, {time}',
	'Snoozed till Monday {time}': 'Відкладено до понеділка, {time}',
	'Snoozed till {date} {time}': 'Відкладено до {date}, {time}',
	'Marked done': 'Позначено як готове',
	'Could not change the conversation.': 'Не вдалося змінити розмову.',
	'Still waiting': 'Досі чекають',
	'Previous conversation': 'Попередня розмова',
	'Next conversation': 'Наступна розмова',
	'Mark done': 'Позначити як готове',
	'Reply (Slack)': 'Відповісти',
	'Send reply': 'Надіслати відповідь',
	// spec/todo-and-slack-inbox#slack-inbox-entry: a row's Done, its menu and a selection of rows.
	'Undo Done': 'Повернути з готових',
	'Wake up': 'Не відкладати',
	'Mark as read': 'Позначити прочитаним',
	'Mark as unread': 'Позначити непрочитаним',
	'Open in Todo': 'Відкрити в Todo',
	'Mark {name} as VIP': 'Позначити {name} як VIP',
	'Remove {name} from VIP': 'Прибрати {name} з VIP',
	'Extend selection up': 'Розширити вибір угору',
	'Extend selection down': 'Розширити вибір униз',
	'Clear selection': 'Скинути вибір',
	'Checking the simulator': 'Перевіряє симулятор',
	'Checked the simulator': 'Перевірив симулятор',
	'Could not check the simulator': 'Симулятор не перевірено',
	'Starting the simulator': 'Запускає симулятор',
	'Started the simulator': 'Запустив симулятор',
	'Could not start the simulator': 'Симулятор не запущено',
	'Reading the screen': 'Читає екран',
	'Read the screen': 'Прочитав екран',
	'Could not read the screen': 'Екран не прочитано',
	Tapping: 'Торкається',
	Tapped: 'Торкнувся',
	'Long-pressing': 'Утримує',
	'Long-pressed': 'Утримав',
	Swiping: 'Свайпає',
	Swiped: 'Свайпнув',
	'Typing text': 'Набирає текст',
	'Typed text': 'Набрав текст',
	'Pressing a key': 'Натискає клавішу',
	'Pressed a key': 'Натиснув клавішу',
	'Pressing a button': 'Натискає кнопку',
	'Pressed a button': 'Натиснув кнопку',
	'Rotating the simulator': 'Повертає симулятор',
	'Rotated the simulator': 'Повернув симулятор',
	'Could not act on the simulator': 'Дію на симуляторі не виконано',
	'Waiting for the screen': 'Чекає екран',
	'Waited for the screen': 'Чекав екран',
	'Could not wait for the screen': 'Очікування екрана перервано',
	'Taking a simulator screenshot': 'Знімає екран симулятора',
	'Took a simulator screenshot': 'Зняв екран симулятора',
	'Could not take a simulator screenshot': 'Знімок екрана не зроблено',
	'Reading the app logs': 'Читає логи застосунку',
	'Read the app logs': 'Прочитав логи застосунку',
	'Could not read the app logs': 'Логи застосунку не прочитано',
	'Reading the app requests': 'Переглядає запити застосунку',
	'Read the app requests': 'Переглянув запити застосунку',
	'Could not read the app requests': 'Запити застосунку не прочитано',
	'Writing a draft comment': 'Пише чернетку коментаря',
	'Left a draft comment': 'Залишив чернетку коментаря',
	'Could not save the draft comment': 'Чернетку коментаря не збережено',
	'Replying in the thread': 'Відповідає в треді',
	'Replied in the thread': 'Відповів у треді',
	'Could not reply in the thread': 'Відповідь у треді не надіслано',
	// spec/agents-and-providers#context-tools: what the person is looking at.
	'Looking at your editor': 'Читає редактор',
	'Looked at your editor': 'Прочитав редактор',
	'Could not see your editor': 'Редактор не прочитано',
	'Looking at the PR': 'Переглядає PR',
	'Looked at the PR': 'Переглянув PR',
	'Could not read the PR': 'PR не прочитано',
	'Checking the project commands': 'Переглядає команди',
	'Checked the project commands': 'Переглянув команди',
	'Could not read the project commands': 'Команди не прочитано',
	'Running a command': 'Запускає команду',
	'Ran a command': 'Запустив команду',
	'Could not run the command': 'Команду не запущено',
	'Reading the command output': 'Читає вивід команди',
	'Read the command output': 'Прочитав вивід команди',
	'Could not read the command output': 'Вивід команди не прочитано',
	'Stopping a command': 'Зупиняє команду',
	'Stopped a command': 'Зупинив команду',
	'Could not stop the command': 'Команду не зупинено',
	// spec/terminal-and-cli-agents#agent-console-tools: the agent reads the console of its task.
	'Checking the console': 'Переглядає консоль',
	'Checked the console': 'Переглянув консоль',
	'Reading the console': 'Читає консоль',
	'Read the console': 'Прочитав консоль',
	'Could not read the console': 'Консоль не прочитано',
	'no console is open': 'консоль не відкрита',
	'Agents can run it without confirmation': 'Агенти можуть запускати без підтвердження',
	'the window is closed': 'вікно закрите',
	'nothing is open': 'нічого не відкрито',
	'no PR is open': 'PR не відкрито',
	'in the backlog': 'у беклозі',
	'in the queue': 'у черзі',
	preparing: 'готується',
	'is working': 'працює',
	'waits for you': 'чекає тебе',
	'is finished': 'завершено',
	interrupted: 'перервано',
	'stopped with an error': 'з помилкою',
	'at the limit': 'на ліміті',
	agreed: 'погоджено',
	rejected: 'відхилено',
	'part {n}': 'частина {n}',
	'commit {sha}': 'коміт {sha}',
	yes: 'так',
	no: 'ні',
	Status: 'Стан',
	'Changed files': 'Змінені файли',
	'Working now': 'Працює зараз',
	Accepted: 'Прийнято',
	Conflicts: 'Конфлікти',
	Response: 'Відповідь',
	'Page title': 'Заголовок сторінки',
	// spec/chat#subagents: the subagent block.
	Subagent: 'Сабагент',
	Watch: 'Стеження',
	'Show in full': 'Показати повністю',
	'Show less': 'Згорнути',
	'Show all': 'Показати всі',
	error: 'помилка',
	'The answer comes when the subagent finishes': 'Відповідь після завершення роботи сабагента',
	'Stopped before the answer': 'Перервано до відповіді',
	'Show JSON': 'Показати JSON',
	'last message': 'останнє повідомлення',
	'and {files} more': 'ще {files}',
	'Hide JSON': 'Сховати JSON',
	Input: 'Вхід',
	Result: 'Результат',
	'Brigadir tool': 'Інструмент Бригадира',
	'Tool of another server': 'Інструмент іншого сервера',
	// spec/agents-and-providers#sign-in-recovery: an expired agent sign-in.
	'{agent} asks you to sign in again': '{agent} просить увійти знову',
	'{agent} asked you to sign in again': '{agent} просив увійти знову',
	'Claude Code · subscription': 'Claude Code · підписка',
	'The subscription sign-in expired and did not renew, so the message did not reach the agent. After you sign in, Brigadir sends it again.':
		'Сесія входу завершилася. Увійди знову для автоматичного повторного надсилання.',
	'The subscription sign-in expired and did not renew, so the agent did not start. After you sign in, it starts again.':
		'Сесія входу завершилася. Увійди знову для автоматичного запуску агента.',
	'Sign in to {agent}': 'Увійти в {agent}',
	'Waiting for the sign-in in the browser': 'Очікування входу в браузері',
	'The browser opened the {agent} sign-in page. Once you sign in, the message goes to the agent by itself.':
		'Відкрито вхід у {agent}. Після входу повідомлення надішлеться автоматично.',
	'Open the page again': 'Відкрити сторінку ще раз',
	'Enter the code': 'Ввести код',
	'Code from the page': 'Код зі сторінки',
	'Sign in': 'Увійти',
	'Sign-in was not finished: the page closed before the end of the sign-in.':
		'Вхід не завершено. Сторінку закрито.',
	'Signed in to {agent} · the message was sent again':
		'Вхід у {agent} виконано. Повідомлення надіслано повторно.',
	'{agent} sign-in needed': 'Потрібен вхід у {agent}',
	'Sign-in expired': 'Сесія входу завершилася',
	'The sign-in could not start.': 'Вхід не вдалося запустити.',
	'The code was not accepted.': 'Код не прийнято.',
	// spec/composer-steering-queue-and-ghost#quick-question: a quick question to the agent from a selection.
	'Go back': 'Повернутися',
	'Go back to this message': 'Повернутися до цього повідомлення',
	'What goes back': 'Що повернути',
	'The files too': 'Повернути й файли',
	'The conversation only': 'Лише розмову',
	'Changes in the files stay': 'Зміни у файлах залишаться',
	'Checking the files': 'Перевіряю файли',
	'The files could not be checked': 'Не вдалося перевірити файли',
	'Their state from before this message was not saved':
		'Стан файлів до цього повідомлення не збережено',
	'The agent has not changed files since': 'Відтоді агент не змінював файлів',
	'You changed {files} after this message. They stay.':
		'Є твої правки після цього повідомлення: {files}. Вони залишаться.',
	'The agent is working. It will stop.': 'Агент працює. Він зупиниться.',
	'Went back to an earlier message': 'Розмову повернуто до попереднього повідомлення',
	'the files stayed as they were': 'файли не змінилися',
	'Your changes stayed:': 'Твої правки залишилися:',
	'Could not go back to this message.': 'Не вдалося повернутися до цього повідомлення.',
	'The draft cannot hold this message.': 'Повідомлення не вміщується в чернетку.',
	'Quick question': 'Швидке питання',
	'outside the task chat': 'поза чатом задачі',
	'“{task}” holds the repo. The agent only answers.':
		'Repo зайняв «{task}». Агент лише відповість.',
	Ask: 'Спитати',
	'Ask more': 'Спитати ще',
	'Ask about the task': 'Спитай про задачу',
	'The agent keeps working': 'Агент працює далі',
	'the agent keeps working': 'агент працює далі',
	'The answer stays out of the chat': 'Відповідь не потрапляє в розмову',
	'Ways to send': 'Способи надіслати',
	'To a new task': 'У нову задачу',
	'Ask {agent}': 'Спитати {agent}',
	task: 'задача',
	'A new {agent} session. It gets the selection, not the answers above.':
		'Нова сесія {agent}. Відповіді вище не передаються.',
	'New session': 'Нова сесія',
	'{agent} limit · {time}': 'Ліміт {agent} · {time}',
	'GitHub limit · {time}': 'Ліміт GitHub · {time}',
	'Ask again with {agent}': 'Спитати ще раз у {agent}',
	'Pick another model below.': 'Вибери іншу модель нижче.',
	'What do you want to know about these lines?': 'Питання про виділені рядки',
	'Question to the agent': 'Питання агенту',
	Starting: 'Запускається',
	'Applied to {file}': 'Застосовано у {file}',
	'Undo the apply': 'Скасувати застосування',
	'The lines changed after the answer. Ask again.':
		'Рядки змінилися після відповіді. Спитай знову.',
	'Open the file in the editor to apply.': 'Відкрий файл у редакторі для застосування.',
	Changed: 'Змінено',
	'View diff': 'Переглянути диф',
	'Reverted: {file}': 'Відкочено: {file}',
	'Hold to revert {file}': 'Утримуй, щоб відкотити {file}',
	'The file changed after the question. It cannot be reverted.':
		'Файл змінився після питання. Відкотити не можна.',
	'The answer stays until the window closes.': 'Відповідь доступна до закриття вікна.',
	'New question': 'Нове питання',
	'The agent did not answer: {reason}.': 'Агент не відповів: {reason}.',
	'the subscription limit is used up': 'вичерпано ліміт підписки',
	'The answer was stopped': 'відповідь зупинено',
	'Ask the agent about the selected lines': 'Спитати агента про виділені рядки',
	// spec/tasks#archive task archive
	'Archive task': 'Архівувати задачу',
	Archive: 'Архівувати',
	'Archive (action)': 'Архів',
	'Archive (noun)': 'Архів',
	'Restore from archive': 'Повернути з архіву',
	'Restore {n}': 'Повернути {n}',
	'All (archive)': 'Усі',
	'Open the Archive window': 'Відкрити вікно «Архів»',
	'Open the Archive window with this project': 'Відкрити вікно «Архів» з цим проєктом',
	'{n} more': 'Ще {n}',
	'«{title}» is in the archive': '«{title}» в архіві',
	Complete: 'Завершити',
	'«{title}» is completed': '«{title}» завершена',
	'The task is in the archive. The transcript is read-only.':
		'Задача в архіві. Транскрипт лише для читання.',
	'Archive the list': 'Архівувати список',
	'Archive hides the tasks and deletes nothing.':
		'Зберігає задачі й історію. Видаляє чисті worktree; незакомічені зміни зберігає.',
	'Delete all from the archive': 'Видалити все з архіву',
	'Archive hides the task and deletes nothing.':
		'Зберігає задачу й історію. Видаляє чистий worktree; незакомічені зміни зберігає.',
	'Search the archive: title, prompt, branch': 'Шукати в архіві: назва, промпт, branch',
	Manually: 'Вручну',
	'Auto (archive)': 'Авто',
	manually: 'вручну',
	'auto (archive)': 'авто',
	Today: 'Сьогодні',
	'This week': 'Цього тижня',
	'Archived manually': 'Архівовано вручну',
	'Archived automatically': 'Архівовано автоматично',
	'Auto-archive is off': 'Авто-архів вимкнено',
	'Select (archive)': 'вибрати',
	restore: 'повернути',
	'open (archive)': 'відкрити',
	delete: 'видалити',
	'Selected {n}': 'Вибрано {n}',
	// spec/task-window#files-delete: a file or folder of the Files tree goes to the Trash.
	'Delete {name}?': 'Видалити {name}?',
	'The file goes to the Trash.': 'Файл піде у Смітник.',
	'The folder and everything in it go to the Trash.': 'Тека й усе в ній підуть у Смітник.',
	'The archive has no «{query}».': 'В архіві немає «{query}».',
	'Search all tasks': 'Шукати в усіх задачах',
	'The archive is empty.': 'Архів порожній.',
	'Chat logs and change snapshots go to the Trash': 'Журнали чату й знімки змін ідуть у Смітник',
	'Branches stay: {branches}': 'Branch лишаються: {branches}',
	// spec/tasks#terminal-chats: conversations with an agent that began in a terminal.
	'Conversations from the terminal': 'Розмови з термінала',
	'Claude Code and Codex keep conversations on this computer. Choose the ones to continue in Brigadir.':
		'Claude Code і Codex зберігають розмови на цьому компʼютері. Вибери ті, які продовжиш у Бригадирі.',
	'Search conversations': 'Пошук розмов',
	'Which conversations': 'Які розмови',
	'This project': 'Цей проєкт',
	'All (conversations)': 'Усі',
	'No conversations': 'Немає розмов',
	'The conversation files in the terminal do not change': 'Файли розмов у терміналі не зміняться',
	'Could not read the conversations.': 'Не вдалося прочитати розмови.',
	'Could not add “{title}”: {reason}': 'Не вдалося додати «{title}»: {reason}',
	'Tasks added: {n}': 'Додано задач: {n}',
	// spec/tasks#branch-cleanup: the Branches and Worktrees views of the Archive window.
	'Clean up branches': 'Прибрати branch',
	'Archive view': 'Вигляд архіву',
	'Tasks (archive view)': 'Задачі',
	'Branches (archive view)': 'Branch',
	'Worktrees (archive view)': 'Worktree',
	'Search branches: name, task, repo': 'Шукати branch: назва, задача, repo',
	'Search worktrees: path, branch, task': 'Шукати worktree: шлях, branch, задача',
	'Merged (branches)': 'Змерджені',
	'Not merged (branches)': 'Незмерджені',
	'Branches in the archive': 'Branch в архіві',
	'Worktrees in the archive': 'Worktree в архіві',
	'This month': 'Цього місяця',
	'Older than a month': 'Старші за місяць',
	'Older than three months': 'Старші за три місяці',
	'merged (branch)': 'змерджено',
	'PR #{n} closed': 'PR #{n} закрито',
	'Worktree without a task': 'Worktree без задачі',
	'The default branch.': 'Branch за замовчуванням.',
	'Checked out in the project folder.': 'Вибрана в теці проєкту.',
	'The task is not archived.': 'Задача не в архіві.',
	'A process works in {path}.': 'У {path} працює процес.',
	'The worktree is locked.': 'Worktree заблоковано.',
	'The worktree is locked: {reason}': 'Worktree заблоковано: {reason}',
	'last commit {when}': 'останній коміт {when}',
	'last used {when}': 'востаннє {when}',
	'Merged into {branch}': 'Змерджено в {branch}',
	'merged into {branch}': 'змерджено в {branch}',
	'PR #{n} merged {when}': 'PR #{n} змерджено {when}',
	'PR #{n} closed without merge': 'PR #{n} закрито без мерджу',
	'{commits} are not in {branch}': '{commits} немає в {branch}',
	'{commits} are not in {branch} ({repo})': '{commits} немає в {branch} ({repo})',
	'{commits} is not in {branch}': '{commits} немає в {branch}',
	'{commits} is not in {branch} ({repo})': '{commits} немає в {branch} ({repo})',
	'Task «{title}» · in the archive': 'Задача «{title}» · в архіві',
	'Task «{title}»': 'Задача «{title}»',
	'No task': 'Без задачі',
	'Worktree {path} · {size}': 'Worktree {path} · {size}',
	'Worktree {path} · {size} · {uncommitted}': 'Worktree {path} · {size} · {uncommitted}',
	'No worktree': 'Без worktree',
	'Also on origin': 'Є й на origin',
	'Only local': 'Лише локально',
	'Deleted from origin': 'Видалено з origin',
	'Also delete on origin': 'Видалити й на origin',
	'Delete branch': 'Видалити branch',
	'Worktrees · {size}': 'Worktree · {size}',
	'Delete all merged': 'Видалити всі змерджені',
	'open task (key hint)': 'відкрити задачу',
	'remove (key hint)': 'прибрати',
	'Worktrees {size}': 'Worktree {size}',
	'No merged branches': 'Немає змерджених branch',
	'No branches': 'Немає branch',
	'No branches match «{query}».': 'Немає branch за «{query}».',
	'Worktrees are removed: {size}': 'Worktree буде прибрано: {size}',
	'Commits only on these branches are lost: {commits}':
		'Буде втрачено коміти, що є лише в цих branch: {commits}',
	'Uncommitted worktree changes are lost: {files}':
		'Буде втрачено незакомічені зміни у worktree: {files}',
	'Also deleted on origin: {names}': 'Також видаляється на origin: {names}',
	'Could not delete {branch} in {repo}.': 'Не вдалося видалити {branch} у {repo}.',
	'Could not delete {branch}.': 'Не вдалося видалити {branch}.',
	'Could not remove the worktree {path}.': 'Не вдалося прибрати worktree {path}.',
	'Could not read branches and worktrees.': 'Не вдалося прочитати branch і worktree.',
	'Could not restore the branches.': 'Не вдалося повернути branch.',
	'Deleted {branches}': 'Видалено {branches}',
	'Removed {worktrees} · freed {size}': 'Прибрано {worktrees} · звільнено {size}',
	'detached (worktree)': 'detached',
	'Branch {branch} · {state}': 'Branch {branch} · {state}',
	'Branch {branch}': 'Branch {branch}',
	'Detached head · in {branch}': 'Detached head · є в {branch}',
	'Detached head': 'Detached head',
	'No uncommitted changes': 'Незакомічених змін немає',
	'Made by Brigadir': 'Створив Бригадир',
	'Made by another tool': 'Створив інший інструмент',
	'Remove worktree': 'Прибрати worktree',
	'Frees {size}': 'Звільнить {size}',
	'{size} can be removed': '{size} можна прибрати',
	'No worktrees': 'Немає worktree',
	'No worktrees match «{query}».': 'Немає worktree за «{query}».',
	'Counting the size': 'Рахуємо розмір',
	'Worktrees were already removed by the archive; nothing is lost':
		'Worktree вже видалено під час архівування.',
	'Worktrees with uncommitted changes are removed: {files}':
		'Буде втрачено незакомічені зміни у worktree: {files}',
	'Branch {branch} stays': 'Branch {branch} лишилась',
	'The worktree is removed. Continuing the task creates it again from this branch.':
		'Worktree видалено. Продовження задачі створить його з цієї branch.',
	'No worktree: the task worked in the main tree.':
		'Без worktree: задача працювала в основному дереві.',
	'change snapshots are in place': 'знімки змін збережено',
	'in the archive {when}': 'в архіві {when}',
	'In the archive': 'В архіві',
	'In chats': 'У чатах',
	'+{n} in this chat': 'ще {n} у чаті',
	'searching the chats': 'шукаю в чатах',
	'in the archive': 'в архіві',
	'Uncommitted changes in the worktree': 'У worktree є незакомічені зміни',
	'Goes to the archive today': 'Архівування сьогодні',
	'Goes to the archive tomorrow': 'Архівування завтра',
	'Archive completed': 'Архівувати завершені',
	'After 1 day': 'Через 1 день',
	'After 3 days': 'Через 3 дні',
	'After 7 days': 'Через 7 днів',
	'After 30 days': 'Через 30 днів',
	'Only tasks you marked completed. Stopped and failed tasks stay in the sidebar.':
		'Лише позначені завершеними задачі.',
	'Completed tasks go to the archive after {days}': 'Архівування завершених задач через {days}',
	'completed {when}': 'завершена {when}',
	'The task cannot go to the archive while its agent works.':
		'Архівування недоступне, поки агент працює.',
	'Archive actions': 'Дії архіву',
	'Tasks in the archive': 'Задачі в архіві',
	// spec/architecture-and-platform#window-frame: the window on Windows and Linux — the menu button, its File and Help items, and the keys the desktop keeps.
	'Application menu': 'Меню застосунку',
	Help: 'Довідка',
	'Exit Brigadir': 'Вийти',
	'{key} is reserved by the system: {name}.': '{key} зайняте системою: {name}.',
	'Close the window': 'закриття вікна',
	'Window switcher': 'перемикач вікон',
	'Window menu': 'меню вікна',
	'Start menu': 'меню «Пуск»',
	'Task Manager': 'диспетчер задач',
	'Security screen': 'екран безпеки',
	'Lock screen': 'блокування екрана',
	'Unicode input': 'введення Unicode',
	Workspaces: 'робочі столи',
	// spec/composer#mentions: mentions in the composer text and the tabs of the `@` menu.
	'All mentions': 'Усі',
	Models: 'Моделі',
	'Mention groups': 'Групи згадок',
	'next tab': 'наступна',
	'task model': 'модель задачі',
	'Goes to the agent as text: the model id and the provider. The task model does not change.':
		'Модель задачі не змінюється.',
	'The attachment is no longer available.': 'Вкладення вже недоступне.',
	'The task summary could not be attached.': 'Не вдалося прикріпити підсумок задачі.',
	'The agent template could not be attached.': 'Не вдалося прикріпити шаблон агента.',
	'Goes to the agent as a role for a subagent: the agent starts one when you ask.':
		'Роль для сабагента. Агент запускає його на твій запит.',
	'Goes to the agent as a task summary: state, branch, requests and changes.':
		'Підсумок задачі для агента: стан, branch, запити й зміни.',
	// spec/composer#chat-composer: the Brigadir chat's task and project pills.
	'Goes to Brigadir as the project: its name and folder.':
		'Надсилає Бригадиру назву й теку проєкту.',
	'Goes to the agent as the text of these lines.': 'Надсилає агенту текст цих рядків.',
	'Goes to the agent as a path: the agent reads the file itself.':
		'Надсилає шлях до файлу. Агент читає файл самостійно.',
	'Goes to the agent as a path: the agent reads the folder itself.':
		'Надсилає шлях до теки. Агент читає теку самостійно.',
	'Goes to the agent as text.': 'Надсилає агенту текст.',
	// spec/notifications-slack-notes-and-schedules#message-classes: class T toasts — the region and texts that name the action and its object.
	'Notifications (toasts)': 'Сповіщення',
	'{repo} · changed': '{repo} · змінено',
	'{repos} · changed': '{repos} · змінено',
	'A read-only repo changed: {repos}': 'Змінився repo лише для читання: {repos}',
	'A read-only repo changed': 'Змінився repo лише для читання',
	'Opened because files changed in a read-only repo.':
		'Автоматично відкрито через зміни в repo лише для читання.',
	'Opens by itself when other files change there.':
		'Відкривається при зміні інших файлів у цих repo.',
	'The task only reads these repos, but files in them changed during the turn.':
		'У цих repo дозволено лише читання. Файли змінилися під час турну.',
	'new (file)': 'нове',
	'unavailable (repo)': 'недоступне',
	'{repo} · unavailable': '{repo} · недоступне',
	'{repos} · unavailable': '{repos} · недоступні',
	'Unavailable repos: {repos}': 'Недоступні repo: {repos}',
	'Unavailable repos': 'Недоступні repo',
	'Opened because a repo of the task is unavailable.':
		'Автоматично відкрито через недоступний repo.',
	'Opens by itself when another repo becomes unavailable.':
		'Відкривається, коли інший repo стає недоступним.',
	'Brigadir does not see these repos on disk. Their changes are not tracked until the folder comes back.':
		'Repo недоступні на диску. Відстеження змін відновиться після відновлення доступу.',
	'Limit · {time}': 'Ліміт · {time}',
	'Subscription limit': 'Ліміт підписки',
	'Opened because the agent reached the subscription limit.':
		'Автоматично відкрито через ліміт підписки.',
	'Opens by itself at the next limit.': 'Відкривається при наступному досягненні ліміту.',
	'{agent} · sign-in needed': '{agent} · потрібен вхід',
	'The message has already left the queue.': 'Повідомлення вже не в черзі.',
	'Could not close the file.': 'Не вдалося закрити файл.',
	'Could not add {file} to the composer.': 'Не вдалося додати {file} у композер.',
	'Could not open a terminal in {file}.': 'Не вдалося відкрити термінал у {file}.',
	'Could not compare {file} with the disk.': 'Не вдалося порівняти {file} з версією на диску.',
	'Could not remove the file comments.': 'Не вдалося прибрати коментарі файла.',
	'Could not open {file} from the commit.': 'Не вдалося відкрити {file} з коміту.',
	'Could not check {file} on disk.': 'Не вдалося перевірити {file} на диску.',
	'Could not save {file}.': 'Не вдалося зберегти {file}.',
	'Could not open the file.': 'Не вдалося відкрити файл.',
	'Could not copy the commit hash.': 'Не вдалося скопіювати хеш коміту.',
	'Could not read the commit list.': 'Не вдалося завантажити список змін для коміту.',
	'Could not generate the commit message.': 'Не вдалося згенерувати повідомлення коміту.',
	'Could not commit the changes.': 'Не вдалося закомітити зміни.',
	'Files changed. Review the commit list again.': 'Файли змінилися. Перевір зміни для коміту.',
	'The branch changed. Refresh the commit list.': 'Branch змінилася. Онови список змін для коміту.',
	'Files or staging changed. Review the commit list again.':
		'Файли або індекс Git змінилися. Перевір зміни для коміту.',
	'Could not read the Git history.': 'Не вдалося прочитати історію Git.',
	'Could not open the commit.': 'Не вдалося відкрити коміт.',
	'Could not resolve the conflict in {file}.': 'Не вдалося вирішити конфлікт у {file}.',
	'Could not mark {file} resolved.': 'Не вдалося позначити конфлікти в {file} вирішеними.',
	'Could not abort the merge.': 'Не вдалося скасувати мердж.',
	'Could not hand the conflicts to the agent.': 'Не вдалося передати конфлікти агенту.',
	'Could not finish the merge.': 'Не вдалося завершити мердж.',
	'GitHub did not accept the comment.': 'GitHub не прийняв коментар.',
	'Could not save the draft.': 'Не вдалося зберегти чернетку.',
	'Could not delete the draft.': 'Не вдалося видалити чернетку.',
	'Could not resolve the thread.': 'Не вдалося вирішити тред.',
	'Could not reopen the thread.': 'Не вдалося відкрити тред знову.',
	'Could not save the review.': 'Не вдалося зберегти ревʼю.',
	'Could not send the review. The drafts are saved.':
		'Не вдалося надіслати ревʼю. Чернетки збережено.',
	'Could not read the chat history.': 'Не вдалося прочитати історію чату.',
	'Could not attach the file.': 'Не вдалося прикріпити файл.',
	'Could not search the files.': 'Не вдалося знайти файли.',
	'Could not run the menu action.': 'Не вдалося виконати дію меню.',
	'Could not change the agent mode.': 'Не вдалося змінити режим агента.',
	'Could not change the agent setting.': 'Не вдалося змінити налаштування агента.',
	'Could not send the decision on the plan.': 'Не вдалося надіслати рішення щодо плану.',
	'Could not remove the message from the queue.': 'Не вдалося прибрати повідомлення з черги.',
	'Could not resume the queue.': 'Не вдалося продовжити чергу.',
	'Could not retry the turn.': 'Не вдалося повторити турн.',
	'Could not send the command to the agent.': 'Не вдалося передати команду агенту.',
	'Could not start the agent.': 'Не вдалося запустити агента.',
	'Could not read the terminal list.': 'Не вдалося прочитати список терміналів.',
	'Could not open a new terminal.': 'Не вдалося відкрити новий термінал.',
	'Could not read the terminal output.': 'Не вдалося прочитати вивід термінала.',
	'Could not send the input to the terminal.': 'Не вдалося передати введення в термінал.',
	'Could not resize the terminal.': 'Не вдалося змінити розмір термінала.',
	'Could not clear the terminal.': 'Не вдалося очистити термінал.',
	'Could not interrupt the terminal process.': 'Не вдалося перервати процес термінала.',
	'Could not run the command.': 'Не вдалося запустити команду.',
	'Could not close the terminal.': 'Не вдалося закрити термінал.',
	// spec/task-window-workspace#restore-window: a terminal tab after a restart whose host session ended.
	'Session ended': 'Сеанс завершено',
	'Open again': 'Відкрити знову',
	'Could not show the terminal output to the agent.': 'Не вдалося показати агенту вивід термінала.',
	'Could not open the port in the browser.': 'Не вдалося відкрити порт у браузері.',
	'Could not stop the command.': 'Не вдалося зупинити команду.',
	'Could not read the setup log.': 'Не вдалося прочитати журнал налаштування.',
	'Could not cancel the preparation.': 'Не вдалося скасувати підготовку.',
	'Could not start the task.': 'Не вдалося запустити задачу.',
	'Could not open the page.': 'Не вдалося відкрити сторінку.',
	'Could not reload the page.': 'Не вдалося перезавантажити сторінку.',
	'Could not open the page in the default browser.':
		'Не вдалося відкрити сторінку в системному браузері.',
	'Could not switch the browser view.': 'Не вдалося перемкнути вигляд браузера.',
	'Could not switch node selection.': 'Не вдалося перемкнути вибір елемента.',
	'Could not read the request details.': 'Не вдалося прочитати деталі запиту.',
	'Could not take a page screenshot.': 'Не вдалося зробити знімок сторінки.',
	'Could not attach the screenshot.': 'Не вдалося прикріпити знімок.',
	'Could not show the browser.': 'Не вдалося показати браузер.',
	'Could not show the page console to the agent.': 'Не вдалося показати агенту консоль сторінки.',
	'Could not show the network requests to the agent.': 'Не вдалося показати агенту запити мережі.',
	'Could not show the request details to the agent.': 'Не вдалося показати агенту деталі запиту.',
	'Could not read the simulator state.': 'Не вдалося прочитати стан симулятора.',
	'Could not show the simulator screen.': 'Не вдалося показати екран симулятора.',
	'Could not switch the simulator.': 'Не вдалося змінити симулятор.',
	'Could not start the simulator.': 'Не вдалося запустити симулятор.',
	'Could not shut down the simulator.': 'Не вдалося вимкнути симулятор.',
	'Could not send the input to the simulator.': 'Не вдалося передати введення на симулятор.',
	'Could not rotate the simulator.': 'Не вдалося повернути симулятор.',
	'Could not reload the app.': 'Не вдалося перезавантажити застосунок.',
	'Could not open DevTools.': 'Не вдалося відкрити DevTools.',
	'Could not take a simulator screenshot.': 'Не вдалося зробити знімок екрана симулятора.',
	'Could not remove the attachment.': 'Не вдалося прибрати вкладення.',
	'Could not read the turn changes.': 'Не вдалося прочитати зміни турну.',
	'Could not copy the response.': 'Не вдалося скопіювати відповідь.',
	'Could not decline the task.': 'Не вдалося відхилити задачу.',
	'Could not read the repo list.': 'Не вдалося прочитати список repo.',
	'Could not add {repo} to the task.': 'Не вдалося додати {repo} в задачу.',
	'Could not remove {repo} from the task.': 'Не вдалося прибрати {repo} із задачі.',
	'Could not collapse the repo list.': 'Не вдалося згорнути список repo.',
	'Could not expand the repo list.': 'Не вдалося розгорнути список repo.',
	'Could not remove the worktree.': 'Не вдалося прибрати worktree.',
	'Could not read the project view.': 'Не вдалося прочитати вигляд проєкту.',
	'Could not save the project view.': 'Не вдалося зберегти вигляд проєкту.',
	'Could not move the task.': 'Не вдалося перенести задачу.',
	'Could not archive the list.': 'Не вдалося архівувати список.',
	'Could not read the project knowledge.': 'Не вдалося прочитати знання проєкту.',
	'Could not close the card.': 'Не вдалося закрити картку.',
	'Could not undo the addition.': 'Не вдалося скасувати доповнення.',
	'Could not read the instruction file.': 'Не вдалося прочитати файл інструкцій.',
	'Could not generate the text.': 'Не вдалося згенерувати текст.',
	'Could not add the text. It is kept.': 'Не вдалося додати текст. Текст збережено.',
	'Could not reject the proposal.': 'Не вдалося відхилити пропозицію.',
	'Could not open the task.': 'Не вдалося відкрити задачу.',
	'Could not read the rejected proposals.': 'Не вдалося прочитати відхилені пропозиції.',
	'Could not restore the proposal.': 'Не вдалося повернути пропозицію.',
	'Could not stop the agent.': 'Не вдалося зупинити агента.',
	'Could not kill the process.': 'Не вдалося примусово завершити процес.',
	'Could not run «{name}».': 'Не вдалося запустити «{name}».',
	'Could not stop «{name}».': 'Не вдалося зупинити «{name}».',
	'Could not open localhost:{port}.': 'Не вдалося відкрити localhost:{port}.',
	'Could not duplicate «{name}».': 'Не вдалося дублювати «{name}».',
	'Could not delete «{name}».': 'Не вдалося видалити «{name}».',
	'Could not save the command.': 'Не вдалося зберегти команду.',
	'Could not delete the command.': 'Не вдалося видалити команду.',
	'Not all files are shown.': 'Показано не всі файли.',
	'Could not read the folder.': 'Не вдалося прочитати теку.',
	'Could not filter the tree.': 'Не вдалося відфільтрувати файли.',
	'Could not restore «{title}».': 'Не вдалося повернути «{title}».',
	'Could not restore from the archive.': 'Не вдалося повернути з архіву.',
	'Could not delete from the archive.': 'Не вдалося видалити з архіву.',
	'Could not export the template.': 'Не вдалося експортувати шаблон.',
	'Could not import the template.': 'Не вдалося імпортувати шаблон.',
	'Could not delete the template.': 'Не вдалося видалити шаблон.',
	'Could not restore the built-in crews.': 'Не вдалося повернути вбудовані бригади.',
	'Could not create the template.': 'Не вдалося створити шаблон.',
	'Could not duplicate the template.': 'Не вдалося дублювати шаблон.',
	'Could not save the formatter.': 'Не вдалося зберегти вибір форматера.',
	'Could not save the comment.': 'Не вдалося зберегти коментар.',
	'Could not update the comment.': 'Не вдалося змінити коментар.',
	'Could not delete the comment.': 'Не вдалося видалити коментар.',
	'Could not delete the review comments.': 'Не вдалося видалити коментарі ревʼю.',
	'Could not delete the general note draft.': 'Не вдалося видалити чернетку загальної нотатки.',
	'Could not read why this changed.': 'Не вдалося визначити причину зміни.',
	'Could not add the project.': 'Не вдалося додати проєкт.',
	'The task menu action failed.': 'Не вдалося виконати дію з меню задачі.',
	'The project menu action failed.': 'Не вдалося виконати дію з меню проєкту.',
	'Could not archive the task.': 'Не вдалося архівувати задачу.',
	'Could not complete the task.': 'Не вдалося завершити задачу.',
	'Could not pin the task.': 'Не вдалося закріпити задачу.',
	'Could not unpin the task.': 'Не вдалося відкріпити задачу.',
	'Could not stop the task.': 'Не вдалося зупинити задачу.',
	'Could not delete the task.': 'Не вдалося видалити задачу.',
	'Could not read the sidebar state.': 'Не вдалося прочитати стан сайдбару.',
	'Could not save the collapsed projects.': 'Не вдалося зберегти стан згортання проєктів.',
	'Could not save the collapsed crews.': 'Не вдалося зберегти стан згортання бригад.',
	'Could not save the collapsed sections.': 'Не вдалося зберегти стан згортання секцій.',
	'Could not save the task grouping.': 'Не вдалося зберегти групування задач.',
	'Could not send the message.': 'Не вдалося надіслати повідомлення.',
	'Could not attach the selection to the chat.': 'Не вдалося прикріпити виділені рядки до чату.',
	'Could not send the answer to the agent.': 'Не вдалося надіслати відповідь агенту.',
	'Could not read the task changes.': 'Не вдалося прочитати зміни задачі.',
	'Could not take a snapshot of the changes.': 'Не вдалося створити знімок змін.',
	'Could not read the review comments.': 'Не вдалося прочитати коментарі ревʼю.',
	'Could not send the review to the agent.': 'Не вдалося надіслати ревʼю агенту.',
	'Could not stop the turn.': 'Не вдалося зупинити турн.',
	'Could not read the changes in {file}.': 'Не вдалося прочитати зміни в {file}.',
	'The binary file {file} does not open in the editor.':
		'Редактор не підтримує бінарний файл {file}.',
	'{file} is too large for the editor.': '{file} завеликий для редактора.',
	'Could not open {file}.': 'Не вдалося відкрити {file}.',
	'Could not close {file}.': 'Не вдалося закрити {file}.',
	'Could not refresh the changes.': 'Не вдалося оновити зміни.',
	'Could not add the note to the review.': 'Не вдалося додати нотатку до ревʼю.',
	'Could not read the pull request.': 'Не вдалося прочитати PR.',
	'Could not hand the fixes to the agent.': 'Не вдалося передати виправлення агенту.',
	'Could not start the review.': 'Не вдалося почати ревʼю.',
	'Could not hand the threads to the agent.': 'Не вдалося передати треди агенту.',
	'Could not hand the review to the agent.': 'Не вдалося передати ревʼю агенту.',
	'Could not revert {file}.': 'Не вдалося відкотити {file}.',
	'{file} is not among the task changes.': '{file} немає серед змін задачі.',
	'Could not open the menu.': 'Не вдалося відкрити меню.',
	'Could not remove the queued review.': 'Не вдалося прибрати ревʼю з черги.',

	'No worktrees to remove': 'Немає worktree для видалення',
	'Development server': 'Сервер розробки',
	// spec/git#main-tree-branches: the main tree's branch and the git tools.
	'Switch branch': 'Перемкнути branch',
	'New branch': 'Нова branch',
	'Checked out in the worktree of {task}.': 'Відкрита у worktree задачі {task}.',
	'Checked out in another worktree.': 'Відкрита в іншому worktree.',
	'The task {task} is working in {repo} without isolation. You can switch the branch once it stops.':
		'У {repo} працює задача {task} без ізоляції. Branch можна перемкнути, коли вона зупиниться.',
	'Git won’t switch the branch while they are in the tree.':
		'Git не перемкне branch, поки вони в дереві.',
	'Stash and switch': 'Stash і перемкнути',
	'The changes go to the stash. Bring them back from ⋯ ▸ Restore from stash.':
		'Зміни підуть у stash. Повернути — з меню ⋯ ▸ Повернути зі stash.',
	'Bring the changes': 'Взяти зміни з собою',
	'Works when {branch} doesn’t touch these files.':
		'Перемкнеться, якщо {branch} не чіпає ці файли.',
	'Commit first': 'Спершу закомітити',
	'Discard and switch': 'Відкинути й перемкнути',
	'The changes are lost. You confirm first.': 'Зміни зникнуть.',
	'To the list': 'До списку',
	'Uncommitted changes move to the new branch.': 'Незакомічені зміни перейдуть на нову branch.',
	'Create and switch': 'Створити й перемкнути',
	'A branch with this name already exists.': 'Branch із такою назвою вже є.',
	Pull: 'Pull',
	'Stash changes': 'Stash змін',
	'Restore from stash': 'Повернути зі stash',
	'Undo last commit': 'Скасувати останній коміт',
	'Discard changes (action)': 'Відкинути зміни',
	'The branch {branch} was deleted from origin after the PR merged.':
		'Branch {branch} видалено з origin після мерджу PR.',
	'The branch has no upstream on origin.': 'Branch не має upstream на origin.',
	'Nothing new on origin.': 'Нічого нового на origin.',
	'The commit is already on origin. Only a new commit (revert) can undo it.':
		'Коміт уже на origin. Скасувати його можна лише новим комітом (revert).',
	'This is the first commit of the repo.': 'Це перший коміт repo.',
	'There are no changes.': 'Змін немає.',
	'No stash entries.': 'Записів у stash немає.',
	Stash: 'Stash',
	'before switching to {branch}': 'перед переходом на {branch}',
	'by hand': 'вручну',
	'«Restore» puts the changes into the current branch and removes the entry. On a conflict the entry stays.':
		'«Повернути» кладе зміни в поточну branch і прибирає запис. Конфлікт — запис лишається.',
	'Delete the stash entry?': 'Видалити запис зі stash?',
	'The changes in it will be lost. This cannot be undone.':
		'Зміни в ньому зникнуть. Скасувати це не можна.',
	'Discard changes in {repo}?': 'Відкинути зміни в {repo}?',
	'They go back to the last commit, and new files are deleted. This cannot be undone.':
		'Вони повернуться до останнього коміту, а нові файли буде видалено. Скасувати це не можна.',
	'Undo the last commit?': 'Скасувати останній коміт?',
	'It leaves the branch, and its changes stay in the tree uncommitted.':
		'Він зникне з branch, а його зміни лишаться в дереві незакоміченими.',
	'Undo commit': 'Скасувати коміт',
	'Could not switch the branch.': 'Не вдалося перемкнути branch.',
	'Could not switch: origin is unreachable.': 'Не вдалося перемкнути: origin недоступний.',
	'Switch without pull': 'Перемкнути без pull',
	'Your changes conflict with {branch}. Nothing was changed.':
		'Зміни конфліктують з {branch}. Нічого не змінено.',
	'Changes stashed.': 'Зміни в stash.',
	'Restored from the stash.': 'Зміни повернуто зі stash.',
	'Could not restore: the changes conflict. The entry stays in the stash.':
		'Не вдалося повернути: зміни конфліктують. Запис лишився в stash.',
	'The branch has diverged from origin. Pull only fast-forwards.':
		'Branch розійшлась з origin. Pull лише перемотує вперед.',
	'The commit is undone. Its changes are in the tree.': 'Коміт скасовано, його зміни в дереві.',
	'Changes discarded.': 'Зміни відкинуто.',
	'The git action failed.': 'Дія git не вдалася.',
	'Another Git operation is in progress.': 'Триває інша операція git.',
	'The repo is busy with another task.': 'Repo зайняте іншою задачею.',
	'Before the start, {repo} switches from {from} to {to}.':
		'Перед стартом {repo} перейде з {from} на {to}.',
	'Before the start, {repo} switches from {from} to {to} and pulls {commits} from origin.':
		'Перед стартом {repo} перейде з {from} на {to} і підтягне {commits} з origin.',
	'Before the start, {repo} switches to a new branch {to} from {from}.':
		'Перед стартом {repo} перейде на нову branch {to} від {from}.',
	'What to do with them before the start:': 'Що з ними зробити перед стартом:',
	'{repo} has {changes}.': 'У {repo} {changes}.',
	'Bring them': 'Взяти з собою',
	'The task goes to the backlog with this branch, and the main tree opens on Changes.':
		'Задача ляже в беклог із цією branch, а основне дерево відкриється на Змінах.',
	'{repo} is held by the task {task}. You can change its branch here once it stops.':
		'{repo} тримає задача {task}. Branch тут можна змінити, коли вона зупиниться.',
	'Switching the branch': 'Перемикаю branch',
	// spec/git#pull: pull and ↓N.
	'Pulling from origin': 'Підтягую з origin',
	'Pull · {commits}': 'Pull · {commits}',
	'Push commits · {commits}': 'Push commits · {commits}',
	'Before the start, {repo} pulls {commits} from origin.':
		'Перед стартом {repo} підтягне {commits} з origin.',
	'Pull before the start': 'Підтягнути перед стартом',
	'Branch of {repo}': 'Branch {repo}',
	'pulled {commits}': 'підтягнуто {commits}',
	// spec/git#pull: a diverged branch pulls by rebase; a conflict stops it and goes to an agent.
	'{commits} on top': '{commits} зверху',
	'{repo}: the pull stopped on a conflict in {files}. Nothing changed.':
		'{repo}: pull зупинився на конфлікті в {files}. Нічого не змінено.',
	'Commit or stash the changes first: a diverged branch pulls by rebase.':
		'Спершу зроби коміт або stash: branch розійшлась, і pull робить rebase.',
	'Resolve with agent': 'Розвести з агентом',
	'The conflict is with the agent.': 'Конфлікт у агента.',
	'Could not hand the conflict to the agent.': 'Не вдалося передати конфлікт агенту.',
	// spec/chat-turns-plans-and-questions#background-commands: the agent's background work (the Background deck, footer chip, Output, sidebar, notifications).
	'In the background · {count}': 'У фоні · {count}',
	'In the background · {name}': 'У фоні · {name}',
	'Background commands': 'Фонові команди',
	'in background': 'у фоні',
	Output: 'Вивід',
	'Output of the background command': 'Вивід фонової команди',
	'Show the output': 'Показати вивід',
	'Stop the background command': 'Зупинити фонову команду',
	'No output yet': 'Виводу ще немає',
	'Last lines · updates every second': 'Останні рядки',
	'The output file is gone.': 'Файла виводу вже немає.',
	'background finished': 'закінчилась',
	'background command': 'фонова команда',
	'The background command finished.': 'Фонова команда закінчилась.',
	'The background command failed.': 'Фонова команда закінчилась з помилкою.',
	'The background command is stopped': 'Фонову команду зупинено',
	'Could not stop the background command.': 'Не вдалося зупинити фонову команду.',
	'Could not read the output.': 'Не вдалося прочитати вивід.',
	'Show background commands': 'Показати фонові команди',
	// spec/chat-turns-plans-and-questions#background-subagents: a subagent that outlived its turn, in the same deck, chip and sidebar line.
	'Background work': 'Фонова робота',
	'Show background work': 'Показати фонову роботу',
	subagent: 'сабагент',
	'subagent finished': 'закінчив',
	'Open the subagent': 'Відкрити сабагента',
	'Stop the subagent': 'Зупинити сабагента',
	'The subagent is stopped': 'Сабагента зупинено',
	'The subagent failed.': 'Сабагент закінчив з помилкою.',
	'Could not stop the subagent.': 'Не вдалося зупинити сабагента.',
	'Subagent {name}': 'Сабагент {name}',
	'Resolve conflicts': 'Розвести конфлікт',
	'How to resolve': 'Як розвести',
	'Merge {base} into the PR branch and resolve the conflict':
		'Змерджити {base} у гілку PR і розвести конфлікт',
	'The agent resolves; you finish the merge and push': 'Агент розводить, мердж і push — за тобою',
	'Conflict places open in the merge strip': 'Конфліктні місця — у смузі мерджу',
	'You cannot push to the PR branch.': 'Немає права push у гілку PR.',
	'The PR branch is in a fork: resolve the conflict on GitHub.':
		'Гілка PR у форку: розведи конфлікт на GitHub.',
	'The PR branch is checked out in another tree.': 'Гілка PR уже відкрита в іншому дереві.',
	'The local PR branch has commits that are not in the PR.':
		'Локальна гілка PR має коміти, яких немає в PR.',
	'Could not start resolving the conflict.': 'Не вдалося почати розведення конфлікту.',
	'The PR branch already has the base. GitHub updates the state shortly.':
		'Гілка PR уже містить base. GitHub оновить стан згодом.',
	'The merge went through by itself: push it to update the PR.':
		'Мердж зійшовся сам: зроби push, щоб оновити PR.',
	'Resolve the conflict in the merge strip.': 'Конфлікт — у смузі мерджу.',
	'Resolve (conflict)': 'Розвести',
	// spec/pull-requests-and-ci#ci: CI after a merge — runs, steps and deploys.
	'After merge': 'Після мерджу',
	'PR · before merge': 'PR · до мерджу',
	'Updates while the run is going': 'Оновлюється, поки run іде',
	'Run finished': 'Run завершено',
	'Deploying to {env}': 'Деплой у {env} іде',
	'Deployed to {env}': 'Задеплоєно в {env}',
	'Deploy to {env} failed': 'Помилка деплою в {env}',
	'step {n} of {total}': 'крок {n} з {total}',
	'step {n}/{total}': 'крок {n}/{total}',
	'Open {env}': 'Відкрити {env}',
	'GitHub annotation': 'Анотація GitHub',
	'merge commit': 'merge-коміт',
	'started by {who}': 'запустив {who}',
	'{n}/{total} green': '{n}/{total} зелені',
	'{time} ago': '{time} тому',
	'deploy {n}/{total}': 'деплой {n}/{total}',
	deployed: 'задеплоєно',
	'deploy failed': 'помилка деплою',
	'run going': 'run іде',
	'run passed': 'run пройшов',
	'run failed': 'помилка run',
	'#{n} deployed to {env}.': '#{n} задеплоєно в {env}.',
	'Deploy to {env} failed.': 'Помилка деплою в {env}.',
	'Open the run': 'Відкрити run',
	'Pull requests (segment)': 'Pull requests',
	'PR (segment)': 'PR',
	CI: 'CI',
	Workflow: 'Workflow',
	'Older runs are on GitHub': 'Старші запуски — на GitHub',
	'Reading runs from GitHub': "Завантаження run'ів з GitHub",
	'Runs could not be read: the network is unavailable.': "Run'и не прочиталися: мережа недоступна.",
	'No runs': "Run'ів немає",
	'No runs after the merge': "Після мерджу run'ів немає",
	'Back to the runs': "До переліку run'ів",
	'The run could not be read.': 'Run не прочитався.',
	'Workflow runs': "Run'и workflow",
	'Steps of {job}': 'Кроки {job}',
	'Could not hand the failure to the agent.': 'Не вдалося передати збій агенту.',
	'The failure is with the agent': 'Збій передано агенту',
	// spec/pull-requests-and-ci#ci-bell: the bell on a run.
	'Notify when the run finishes': 'Сповістити, коли run завершиться',
	'Stop notifying': 'Не сповіщати',
	'Notifies when the run finishes': 'Сповістить, коли run завершиться',
	'{run} passed': '{run} пройшов',
	'{run} failed': '{run} упав',
	'{run} cancelled': '{run} скасовано',
	// spec/task-window-workspace#work-area, spec/task-window-workspace#layout-switch: the work area, Tools and the Layout switch.
	Layout: 'Макет',
	'Work area': 'Робоча область',
	'Show all (layout)': 'Показати все',
	'System (settings)': 'Системне',
	'Reset column widths': 'Скинути ширини стовпців',
	// spec/editor#new-file: New file… — Tools, File, the Files tree's menu.
	'File already exists': 'Файл уже є',
	'File path': 'Шлях до файла',
	'The path is outside the task': 'Шлях поза задачею',
	'Not inside .git or .brigadir': 'Не всередині .git чи .brigadir',
	'Could not create {file}.': 'Не вдалося створити {file}.',
	'Hide the chat': 'Сховати чат',
	'Agent line': 'Рядок агента',
	'Hide the agent line': 'Сховати рядок агента',
	'The agent waits for the next message': 'Агент чекає на наступне повідомлення',
	'Message to the agent': 'Повідомлення агенту',
	'Write to the agent': 'Написати агенту',
	'Add to the current turn': 'Дописати до цього турну',
	'Or write your answer': 'Або своя відповідь',
	'Or write what to do instead': 'Або напиши, що зробити інакше',
	'Show requests': 'Показати запити',
	'Hide requests': 'Сховати запити',
	'All tabs': 'Усі вкладки',
	'Search tabs': 'Пошук вкладок',
	'No tabs match': 'Немає таких вкладок',
	'Tab group {number}': 'Група {number}',
	'Unsaved changes in a tab': 'Незбережені зміни у вкладці',
	'Show the chat': 'Показати чат',
	'Hide the work area': 'Сховати робочу область',
	'Show the work area': 'Показати робочу область',
	'Show panel': 'Показати панель',
	Tools: 'Інструменти',
	'Task tools': 'Інструменти задачі',
	'New browser': 'Новий браузер',
	'Open · {count}': 'Відкрито · {count}',
	'Where to open': 'Куди відкривати',
	'In the focused group': 'У групі з фокусом',
	'In the bottom group': 'У нижній групі',
	'Under the chat': 'Під чатом',
	'Bottom group': 'Нижня група',
	'agent (tab)': 'агент',
	'In chat': 'У чаті',
	"Show the agent's actions in the chat": 'Показати дії агента в чаті',
	'The agent is waiting until you finish': 'Агент чекає, поки ти закінчиш',
	'next: {action}': 'далі: {action}',
	'Close tab': 'Закрити вкладку',
	'Page snapshot': 'Знімок сторінки',
	'New page': 'Нова сторінка',
	'clicks {target}': 'клікає {target}',
	'hovers {target}': 'наводить на {target}',
	'types into {target}': 'друкує в {target}',
	'presses {key}': 'натискає {key}',
	'scrolls the page': 'гортає сторінку',
	'selects in {target}': 'вибирає в {target}',
	'goes back': 'повертається назад',
	'goes forward': 'іде вперед',
	'reloads the page': 'перезавантажує сторінку',
	'allows notifications': 'дозволяє сповіщення',
	'blocks notifications': 'блокує сповіщення',
	'resets notifications': 'скидає сповіщення',
	'opens {url}': 'відкриває {url}',
	'reads the page': 'читає сторінку',
	'takes a screenshot': 'робить знімок',
	'will click {target}': 'клікне {target}',
	'will hover {target}': 'наведе на {target}',
	'will type into {target}': 'надрукує в {target}',
	'will press {key}': 'натисне {key}',
	'will scroll the page': 'прогорне сторінку',
	'will select in {target}': 'вибере в {target}',
	'will go back': 'повернеться назад',
	'will go forward': 'піде вперед',
	'will reload the page': 'перезавантажить сторінку',
	'will allow notifications': 'дозволить сповіщення',
	'will block notifications': 'заблокує сповіщення',
	'will reset notifications': 'скине сповіщення',
	'the page': 'сторінку',
	Toolbar: 'Тулбар',
	'Resize the bottom group': 'Змінити висоту нижньої групи',
	// spec/remote-access-and-mobile#module-and-settings: remote access — Settings ▸ Remote, pairing, File ▸ Connect…, the window chip, the cover, toasts.
	Remote: 'Віддалено',
	Connect: 'Підключитися',
	'Allow control from other devices': 'Дозволити керування з інших пристроїв',
	'Remote access is off': 'Віддалений доступ вимкнено',
	'Control this machine from Brigadir on another computer: tasks, terminal, browser and simulator run here.':
		'Керування цією машиною з іншого компʼютера.',
	'Needs a password and a one-time pairing of each device.':
		'Потрібні пароль і одноразове спарювання кожного пристрою.',
	Password: 'Пароль',
	'Again (password)': 'Ще раз',
	'Repeat the password': 'Повтори пароль',
	'At least 10 characters · now {count}': 'Щонайменше 10 символів · зараз {count}',
	'The passwords do not match.': 'Паролі не збігаються.',
	'Turn on': 'Увімкнути',
	'Listening · {networks}': 'Слухає · {networks}',
	'Port {port}. No port forwarding on the router.': 'Порт {port}. Без проброса портів на роутері.',
	'Not listening: no LAN or Tailscale network.': 'Не слухає: немає мережі LAN чи Tailscale.',
	'Not listening: {error}': 'Не слухає: {error}',
	'Other devices see this machine by this name. By default, the system name.':
		'Типово — назва системи.',
	'The name cannot be empty.': 'Назва не може бути порожньою.',
	'Machine name': 'Назва машини',
	'While remote access is on, the machine stays awake. A closed laptop lid still puts it to sleep.':
		'Поки доступ увімкнено, машина не засинає. Закрита кришка ноутбука все одно присипляє машину.',
	Devices: 'Пристрої',
	'Signed in {when} · {address} · {network}': 'Вхід {when} · {address} · {network}',
	'Paired {when}': 'Спарено {when}',
	'Blocked: 10 wrong passwords · {age} ago': 'Заблоковано: 10 невдалих паролів · {age} тому',
	'Blocked: 10 wrong passwords': 'Заблоковано: 10 невдалих паролів',
	'controls now': 'керує зараз',
	Revoke: 'Відкликати',
	Unblock: 'Розблокувати',
	'Add device': 'Додати пристрій',
	'Revoke all': 'Відкликати всі',
	'Log (remote access)': 'Журнал',
	'A device with no sign-in for 30 days is revoked by itself.':
		'Пристрій без входу 30 днів відкликається сам.',
	'Remote access changes only on **{machine}** itself: the name, password, devices and switch are not available from here.':
		'Віддалений доступ змінюється лише на самій **{machine}**: назва, пароль, пристрої й тумблер звідси недоступні.',
	'Could not change remote access.': 'Не вдалося змінити віддалений доступ.',
	'Change password': 'Змінити пароль',
	'New password': 'Новий пароль',
	'At least 10 characters. Kept only as a hash; devices stay paired. Current connections are dropped, the next one asks for the new password.':
		'Щонайменше 10 символів. Поточні підключення розірвуться.',
	'Change (password)': 'Змінити',
	'Remote access log': 'Журнал віддаленого доступу',
	Time: 'Час',
	Device: 'Пристрій',
	Event: 'Подія',
	Yesterday: 'Вчора',
	'The log is empty.': 'Журнал порожній.',
	'Could not read the log.': 'Не вдалося прочитати журнал.',
	'Who, when and from where: pairing, sign-ins, failed tries (and those refused at TLS), revocation, blocking. File:':
		'Файл:',
	'Access turned on': 'Доступ увімкнено',
	'Access turned off': 'Доступ вимкнено',
	'Password set': 'Пароль задано',
	'Password changed': 'Пароль змінено',
	'Machine renamed': 'Назву машини змінено',
	'Pairing opened': 'Спарювання відкрито',
	'Pairing closed': 'Спарювання закрито',
	'Wrong pairing code': 'Невірний код спарювання',
	'Pairing stopped: 5 wrong codes': 'Спарювання зупинено: 5 невдалих кодів',
	'Pairing code expired': 'Код спарювання протух',
	'Pairing declined': 'Спарювання відхилено',
	Paired: 'Спарено',
	'Signed in': 'Підключився',
	'Wrong password': 'Неправильний пароль',
	Refused: 'Відмовлено',
	'Refused: device not paired': 'Відхилено: пристрій не спарений',
	'Blocked after 10 passwords': 'Заблоковано після 10 паролів',
	Unblocked: 'Розблоковано',
	Revoked: 'Відкликано',
	'All devices revoked': 'Усі пристрої відкликано',
	'Revoked: 30 days without sign-in': 'Відкликано: 30 днів без входу',
	Disconnected: 'Відʼєднався',
	'Control taken back': 'Керування забрали назад',
	'Took control': 'Забрав керування',
	'Another version': 'Інша версія',
	'Call refused': 'Виклик заборонено',
	'Changed settings': 'Змінив налаштування',
	'Disconnected from this machine': 'Відʼєднано з цієї машини',
	'Module turned on': 'Модуль увімкнено',
	'Module turned off': 'Модуль вимкнено',
	// spec/remote-access-and-mobile#phone-network: the phone's lines in the log.
	'Phone access turned on': 'Доступ із телефона увімкнено',
	'Phone access turned off': 'Доступ із телефона вимкнено',
	'Phone notifications on': 'Сповіщення на телефоні ввімкнено',
	'Phone notifications off': 'Сповіщення на телефоні вимкнено',
	// spec/remote-access-and-mobile#phone-network: the phone's sign-in page.
	'Brigadir on {machine}': 'Бригадир на {machine}',
	'Sign in with a passkey': 'Увійти ключем входу',
	'Pair this phone': 'Спарити цей телефон',
	'On {machine}: Settings ▸ Remote ▸ Add a device, then enter the code it shows.':
		'На {machine}: Налаштування ▸ Модулі ▸ Віддалений доступ ▸ Додати пристрій, потім введи код, який там видно.',
	'Phone name': 'Назва телефона',
	Pair: 'Спарити',
	'The code matched. Create a passkey for {machine}.':
		'Код підійшов. Створи ключ входу для {machine}.',
	'Create a passkey': 'Створити ключ входу',
	'Confirm this phone on {machine}.': 'Підтверди цей телефон на {machine}.',
	'Paired. Sign in with the passkey.': 'Спарено. Увійди ключем входу.',
	'The code did not match.': 'Код не підійшов.',
	'Pairing is not open on {machine}.': 'Спарювання на {machine} не відкрите.',
	'Too many wrong codes. Open pairing on {machine} again.':
		'Забагато неправильних кодів. Відкрий спарювання на {machine} знову.',
	'Declined on {machine}.': 'На {machine} відхилили.',
	'Another device is pairing now.': 'Зараз спарюється інший пристрій.',
	'The passkey was not accepted.': 'Ключ входу не прийнято.',
	'This passkey is not paired with {machine}. Pair the phone again.':
		'Цей ключ не спарений з {machine}. Спари телефон знову.',
	'Try again in a moment.': 'Спробуй ще раз за мить.',
	'This phone is blocked on {machine}. Unblock it there.':
		'Цей телефон заблоковано на {machine}. Розблокуй його там.',
	'Access from a phone is off on {machine}.': 'Доступ із телефона на {machine} вимкнено.',
	'{machine} does not answer.': '{machine} не відповідає.',
	'Signed in to {machine}': 'Увійшли на {machine}',
	'Turn on notifications': 'Увімкнути сповіщення',
	'Notifications are on': 'Сповіщення ввімкнено',
	'Revoke all devices?': 'Відкликати всі пристрої?',
	'Add a device': 'Додати пристрій',
	'On the other computer: **File ▸ Connect ▸ New machine**, choose **{machine}** and enter the code.':
		'На іншому компʼютері: **Файл ▸ Підключитися ▸ Нова машина**, вибери **{machine}** і введи код.',
	'Valid for {time}': 'Діє ще {time}',
	'Waiting for a device': 'Чекаю на пристрій',
	'New code': 'Новий код',
	'The code no longer works': 'Код більше не діє',
	'The device entered the right code and wants to control this machine.':
		'Пристрій ввів правильний код і хоче керувати цією машиною.',
	'Device key': 'Ключ пристрою',
	'Pairing code': 'Код спарювання',
	'Pairing stopped: 5 wrong codes from {address}.':
		'Спарювання зупинено: 5 невдалих кодів з {address}.',
	'Pairing stopped: 5 wrong codes.': 'Спарювання зупинено: 5 невдалих кодів.',
	'{device} paired. Connect with the password.': '{device} спарено. Підключатися — з паролем.',
	'Available (machine)': 'Доступна',
	'Unavailable (machine)': 'Недоступна',
	'Unavailable outside the LAN without Tailscale': 'Недоступна поза LAN без Tailscale',
	'No answer on the LAN or through Tailscale': 'Не відповідає ні в LAN, ні через Tailscale',
	'last {when}': 'востаннє {when}',
	'paired {when}': 'спарено {when}',
	'Last {when}': 'Востаннє {when}',
	'Pair with a code the working machine shows': 'Спарити з кодом, який покаже робоча машина',
	'Remote access password set on {machine}. Not kept here.':
		'Пароль віддаленого доступу, заданий на {machine}. Тут не зберігається.',
	Connecting: 'Підключення',
	'Via {network} · {address}': 'Через {network} · {address}',
	'Password for {machine}': 'Пароль від {machine}',
	'Wrong password. Next try in {seconds} s.':
		'Неправильний пароль. Наступна спроба через {seconds} с.',
	'Too many tries. Next try in {seconds} s.': 'Забагато спроб. Наступна спроба через {seconds} с.',
	'{seconds} s': '{seconds} с',
	'{device} is blocked on {machine} after 10 wrong passwords. Only {machine} can unblock it.':
		'{device} заблоковано на {machine} після 10 невдалих паролів. Розблокувати можна лише на {machine}.',
	'{machine} does not answer on the LAN or through Tailscale. Check that {machine} is awake, Brigadir runs there and remote access is on.':
		'{machine} не відповідає ні в LAN, ні через Tailscale. Перевір, що {machine} не спить, Бригадир на ній запущено і віддалений доступ увімкнено.',
	'Try again (connection)': 'Спробувати ще',
	'Tried: {addresses}': 'Пробували: {addresses}',
	'Brigadir on {machine} is another version. **Update Brigadir on {machine}**, then connect.':
		'На {machine} інша версія Бригадира. **Онови Бригадир на {machine}**, потім підключайся.',
	'Remote access is off on {machine}.': 'На {machine} віддалений доступ вимкнено.',
	'{machine} no longer knows this device: pair it again.':
		'{machine} більше не знає цей пристрій: спар його знову.',
	'This computer could not keep its key.': 'Цей компʼютер не зміг зберегти свій ключ.',
	// spec/remote-access-and-mobile#architecture: a computer that cannot keep its key in the OS key store.
	'No secret service (GNOME Keyring or KWallet): Brigadir cannot keep the key of this computer. Install one and start Brigadir again.':
		'Немає служби секретів (GNOME Keyring чи KWallet): Бригадир не може зберегти ключ цього компʼютера. Встанови її й запусти Бригадир знову.',
	'The system key store is not available: Brigadir cannot keep the key of this computer.':
		'Сховище ключів системи недоступне: Бригадир не може зберегти ключ цього компʼютера.',
	Machines: 'Машини',
	Forget: 'Забути',
	'Forget {machine}?': 'Забути {machine}?',
	'To connect to {machine} again, pair with it again.':
		'Щоб знову підключитися до {machine}, її треба спарити ще раз.',
	'Could not forget the machine.': 'Не вдалося забути машину.',
	'Could not connect.': 'Не вдалося підключитися.',
	'Take control?': 'Забрати керування?',
	'Someone works on {machine} now. If you connect, a cover closes the window on {machine}, and control can be taken back there.':
		'На {machine} зараз працюють локально. Якщо підключитися, вікно на {machine} закриє заслона, а там зможуть забрати керування назад.',
	'Take control': 'Забрати керування',
	'New machine': 'Нова машина',
	'On this network': 'У цій мережі',
	'{address} · found on the LAN': '{address} · знайдено в LAN',
	'already paired': 'уже спарено',
	'Tailscale or IP, if the machine is not on the list':
		'Tailscale або IP, якщо машини немає в списку',
	'On the working machine: Settings ▸ Remote ▸ **Add device** shows the code.':
		'На робочій машині: Налаштування ▸ Модулі ▸ Віддалений доступ ▸ **Додати пристрій** — там зʼявиться код.',
	'Enter an address': 'Ввести адресу',
	Port: 'Порт',
	'IP or name on the LAN or Tailscale. The port is 7420 unless it was changed on the working machine.':
		'IP або імʼя в LAN чи Tailscale. Порт — 7420, якщо його не міняли на робочій машині.',
	'Pair with {machine}': 'Спарити з {machine}',
	'The code is shown on **{machine}**: Settings ▸ Remote ▸ Add device. Valid for 5 min.':
		'Код показано на **{machine}**: Налаштування ▸ Модулі ▸ Віддалений доступ ▸ Додати пристрій. Діє 5 хв.',
	'This computer’s name': 'Назва цього компʼютера',
	'Code character {n}': 'Символ коду {n}',
	'The code no longer works. On {machine} press «New code» and enter it here.':
		'Код більше не діє. На {machine} натисни «Новий код» і введи його тут.',
	'Too many wrong codes. On {machine} open «Add device» again.':
		'Забагато невдалих кодів. На {machine} відкрий «Додати пристрій» знову.',
	'The device was declined on {machine}.': 'На {machine} відхилили цей пристрій.',
	'Another device is pairing with {machine} now. Try again in a minute.':
		'Зараз із {machine} спарюється інший пристрій. Спробуй за хвилину.',
	'Could not reach {machine}.': 'Не вдалося дістатися до {machine}.',
	'Waiting for confirmation on {machine}': 'Чекаю підтвердження на {machine}',
	'On {machine} check the name **{device}** and press «Pair».':
		'На {machine} перевір назву **{device}** і натисни «Спарити».',
	'{machine} added': '{machine} додано',
	'Next, the remote access password. No need to pair again.':
		'Далі — пароль віддаленого доступу. Спарювати ще раз не треба.',
	'Remote machine {machine}': 'Віддалена машина {machine}',
	'Remote access is on': 'Віддалений доступ увімкнено',
	'Connected via {network}': 'Підключено через {network}',
	'{address} · {latency} ms · since {time}': '{address} · {latency} мс · з {time}',
	'{address} · since {time}': '{address} · з {time}',
	'Choose a folder on {machine}': 'Вибрати теку на {machine}',
	Disconnect: 'Відʼєднатися',
	Reconnecting: 'Перепідключення',
	'Control was taken back on {machine}': 'На {machine} забрали керування',
	'Someone pressed «Take back» at {machine}. The agents keep working.':
		'Хтось натиснув «Забрати назад» біля {machine}. Агенти працюють далі.',
	'Take control again': 'Забрати знову',
	'The connection to {machine} closed': 'Звʼязок із {machine} закрито',
	'This device was revoked on {machine}.': 'На {machine} відкликали цей пристрій.',
	'Remote access was turned off on {machine}.': 'На {machine} вимкнули віддалений доступ.',
	'The password changed on {machine}. Connect with the new one.':
		'На {machine} змінили пароль. Підключися з новим.',
	'The connection was lost for too long. Connect again.':
		'Звʼязку не було надто довго. Підключися знову.',
	'This device connected to {machine} again elsewhere.':
		'Цей пристрій знову підключився до {machine} в іншому вікні.',
	'{machine} disconnected this device.': 'На {machine} відʼєднали цей пристрій.',
	'The connection closed.': 'Зʼєднання закрито.',
	'Connect again': 'Підключитися знову',
	'Close window': 'Закрити вікно',
	'{machine} — Brigadir': '{machine} — Бригадир',
	// spec/remote-access-and-mobile#browser-from-device: the browser and the simulator of the working machine on a device.
	'The page is open on {machine}': 'Сторінка відкрита на {machine}',
	'The simulator runs on {machine}': 'Симулятор працює на {machine}',
	'Page on {machine}': 'Сторінка на {machine}',
	OK: 'OK',
	'Leave this page?': 'Покинути сторінку?',
	'Changes you made may not be saved.': 'Зроблені зміни можуть не зберегтися.',
	"Don't show more dialogs from this page": 'Не показувати більше діалогів цієї сторінки',
	Stay: 'Лишитися',
	Leave: 'Покинути',
	'Controlled from {device}': 'Керування з {device}',
	'Since {time} · {address} · {network}. Agents, terminals, browser and simulator work here; {device} controls them.':
		'З {time} · {address} · {network}',
	'Take back': 'Забрати назад',
	'Disconnect {device}': 'Відʼєднати {device}',
	'Working now (cover)': 'Зараз працюють',
	'Port {port} · nobody connected': 'Порт {port} · ніхто не підключений',
	'Port {port} · connected: {devices}': 'Порт {port} · підключено: {devices}',
	// spec/remote-access-and-mobile#remote-button: the Remote button's hint, the port left to the menu.
	'connected: {devices}': 'підключено: {devices}',
	'Turn off remote access': 'Вимкнути віддалений доступ',
	'Not listening': 'Не слухає',
	'{device} connected · {address}': 'Підключився {device} · {address}',
	'{device}: wrong password · {address}': '{device}: неправильний пароль · {address}',
	'{device} is blocked after 10 wrong passwords.':
		'{device} заблоковано після 10 невдалих паролів.',
	// spec/remote-access-and-mobile#client-ui-seam: menus, dialogs and the folder browser of the working machine on a device.
	'Add a project from {machine}': 'Додати проєкт з {machine}',
	'Add a folder from {machine}': 'Додати теку з {machine}',
	'Import a template from {machine}': 'Імпортувати шаблон з {machine}',
	'Description from a .md file on {machine}': 'Опис з файла .md на {machine}',
	'Folder up': 'Вище',
	'New folder': 'Нова тека',
	'Folder name': 'Назва теки',
	'Choose (folder)': 'Вибрати',
	'Double-click or → opens a folder. Path on {machine}:': 'Шлях на {machine}:',
	'The folder is empty': 'Тека порожня',
	'Could not create the folder.': 'Не вдалося створити теку.',
	'Showing the first 2,000 items': 'Показано перші 2 000 елементів',
	'Folders of {machine}': 'Теки {machine}',
	'git · {time}': 'git · {time}',
	'today (folder)': 'сьогодні',
	'yesterday (folder)': 'вчора',
	'{minutes} min ago': '{minutes} хв тому',
	'a month (folder)': 'місяць',
	'A folder of this computer cannot be a project of {machine}. Choose a folder on {machine}.':
		'Тека цього компʼютера не може бути проєктом на {machine}. Вибери теку на {machine}.',
	// spec/settings-modules-and-onboarding#intro-remote: the Modules and Remote access steps of the intro, and the same look in Settings ▸ Modules and ▸ Remote.
	'Pull requests (module)': 'Pull requests',
	'A module that is off leaves the window, menus and agent tools.':
		'Вимкнений модуль зникає з вікна, меню й інструментів агентів.',
	'Pages in the task window, for you and the agent.': 'Сторінки у вікні задачі, для тебе й агента.',
	'iOS and Android': 'iOS і Android',
	'PR list and review from GitHub.': 'Перелік і ревʼю PR з GitHub.',
	'A button that runs project commands.': 'Кнопка запуску команд проєкту.',
	'Control this machine from another computer.': 'Керування цією машиною з іншого компʼютера.',
	// spec/notifications-slack-notes-and-schedules#notes: Notes
	'Markdown notes with their own agent chat.': 'Markdown-нотатки з власним чатом агента.',
	Notes: 'Нотатки',
	'New note': 'Нова нотатка',
	// spec/notifications-slack-notes-and-schedules#schedules: scheduled tasks — what main says (notices); the screens add theirs.
	'Scheduled tasks are off in Settings.': 'Задачі за розкладом вимкнено в налаштуваннях.',
	'Scheduled tasks': 'Задачі за розкладом',
	Schedules: 'Розклади',
	'New schedule': 'Новий розклад',
	Schedule: 'Розклад',
	'Schedule (verb)': 'Запланувати',
	Once: 'Один раз',
	'Repeat (schedule)': 'Повторювати',
	'Repeat (field)': 'Повтор',
	Quick: 'Швидко',
	Date: 'Дата',
	At: 'О',
	'Add time': 'Додати час',
	'Remove the time': 'Прибрати час',
	Days: 'Дні',
	Every: 'Кожні',
	Between: 'Між',
	'At minute': 'На хвилині',
	'Time zone': 'Часовий пояс',
	'This computer': 'Цей компʼютер',
	'Search time zones': 'Пошук поясу',
	'No time zones match': 'Таких поясів немає',
	'Every hour': 'Щогодини',
	'Every few hours': 'Кожні кілька годин',
	Daily: 'Щодня',
	Weekdays: 'Щобудня',
	Weekly: 'Щотижня',
	Cron: 'Cron',
	'minute · hour · day · month · weekday': 'хвилина · година · день · місяць · день тижня',
	'Cron needs 5 fields: minute, hour, day, month, weekday.':
		'Cron має пʼять полів: хвилина, година, день, місяць, день тижня.',
	'A cron field is out of range.': 'Значення поля cron поза межами.',
	'Use numbers, *, lists, ranges and steps.': 'Лише числа, *, списки, діапазони й кроки.',
	'Choose at least one day.': 'Вибери хоча б один день.',
	'This time has passed.': 'Цей час уже минув.',
	'No runs (schedule)': 'Запусків не буде',
	'Next: {list}': 'Далі: {list}',
	'In 30 min': 'За 30 хв',
	'In 1 h': 'За 1 год',
	'In 3 h': 'За 3 год',
	'Tonight 22:00': 'Сьогодні о 22:00',
	'Tomorrow 09:00': 'Завтра о 09:00',
	'If missed': 'Якщо пропущено',
	'Catch up': 'Наздогнати',
	'Ask (missed)': 'Спитати',
	'In Tasks': 'У задачах',
	'When they need you': 'Коли потрібен ти',
	Always: 'Завжди',
	'Catches up once on wake or start, if the slot was within 24 h.':
		'Один раз наздоганяє після пробудження чи старту, якщо минуло до 24 год.',
	'Only writes «Skipped» to the history.': 'Лише пише «Пропущено» в історію.',
	'Asks in Notifications: run once or skip.': 'Питає в сповіщеннях: запустити раз чи пропустити.',
	'Each run starts a new task.': 'Кожен запуск — нова задача.',
	'Now (when)': 'Зараз',
	'Run now': 'Запустити зараз',
	Pause: 'Призупинити',
	'Resume (schedule)': 'Відновити',
	Runs: 'Запуски',
	'Runs · {n}': 'Запуски · {n}',
	'All schedules': 'Усі розклади',
	'Running now (schedule)': 'Іде зараз',
	'Scheduled (group)': 'Заплановано',
	'last time: {result}': 'минулого разу: {result}',
	'What the agent does': 'Що робить агент',
	'When (schedule)': 'Коли',
	'Where and how': 'Де і як',
	'next run (fact)': 'наступний запуск',
	'Last 30 days': 'За останні 30 днів',
	'{ok} of {total} without errors': '{ok} з {total} без помилок',
	'Edit the schedule': 'Правка розкладу',
	'Next run: {when}': 'Наступний запуск: {when}',
	'Every run is listed in Tasks': 'Кожен запуск видно в задачах',
	'Off: only the runs that need you': 'Вимкнено: лише ті, де потрібен ти',
	Active: 'Активні',
	'Filter schedules': 'Фільтр розкладів',
	'No schedules': 'Розкладів немає',
	'Delete schedule': 'Видалити розклад',
	'Delete the schedule?': 'Видалити розклад?',
	'Its tasks stay; the run history is deleted.':
		'Задачі запусків лишаються; історію запусків буде видалено.',
	'Edit schedule': 'Змінити розклад',
	'Open last run': 'Відкрити останній запуск',
	'Next run': 'Наступний запуск',
	'Last run': 'Останній запуск',
	Missed: 'Пропущено',
	Paused: 'На паузі',
	'Last run failed': 'Останній запуск упав',
	'The schedule was deleted': 'Розклад видалено',
	'Missed · needs your answer': 'Пропущено · чекає відповіді',
	'Only here': 'Лише тут',
	'Shown in Tasks': 'Показано в задачах',
	'Not shown in Tasks: finished without changes': 'Не показано в задачах: завершено без змін',
	'Run of {name}': 'Запуск «{name}»',
	'Quiet scheduled runs': 'Тихі запуски за розкладом',
	'Previous run still active': 'Попередній запуск ще триває',
	'The computer slept or the app was closed': 'Компʼютер спав або застосунок був закритий',
	'You skipped it': 'Пропущено тобою',
	'Could not start': 'Не вдалося почати',
	'No runs yet': 'Запусків ще не було',
	'First run: {when}': 'Перший запуск: {when}',
	'Could not save the schedule.': 'Не вдалося зберегти розклад.',
	'Agent, repos and isolation': 'Агент, репозиторії та ізоляція',
	'Schedule saved': 'Розклад збережено',
	'Schedule created': 'Розклад створено',
	'Schedule not created': 'Розклад не створено',
	'Open schedule': 'Відкрити розклад',
	'Could not read the schedules.': 'Не вдалося прочитати розклади.',
	'Could not start the run.': 'Не вдалося почати запуск.',
	'Run a task later or on repeat.': 'Запуск задачі пізніше або за розкладом.',
	'Started a run': 'Почався запуск',
	'Run finished without changes': 'Запуск завершено без змін',
	'The scheduled run could not start.': 'Запуск за розкладом не вдалося почати.',
	'Waiting for your answer: run once or skip.': 'Чекає на відповідь: запустити раз чи пропустити.',
	'Untitled note': 'Нотатка без назви',
	'Copy note': 'Копіювати нотатку',
	'Copy Markdown': 'Копіювати Markdown',
	'Copy as file': 'Копіювати як файл',
	'Could not copy the note.': 'Не вдалося скопіювати нотатку.',
	'No notes yet': 'Нотаток ще немає',
	'Filter notes': 'Фільтр нотаток',
	'Note scopes': 'Нотатки за проєктом',
	'No project': 'Без проєкту',
	'Note project': 'Проєкт нотатки',
	'Note text': 'Текст нотатки',
	'Write a note in Markdown': 'Пиши нотатку в Markdown',
	// spec/notifications-slack-notes-and-schedules#note-slash-menu: the rows of the note's `/` menu.
	'Heading 1': 'Заголовок 1',
	'Heading 2': 'Заголовок 2',
	'Heading 3': 'Заголовок 3',
	'Bulleted list': 'Маркований список',
	'Numbered list': 'Нумерований список',
	Checklist: 'Чекліст',
	'Single choice': 'Один варіант',
	Quote: 'Цитата',
	'Code block': 'Блок коду',
	Table: 'Таблиця',
	Divider: 'Розділювач',
	'Note actions': 'Дії з нотаткою',
	'Create task from note': 'Створити задачу з нотатки',
	'Create task': 'Створити задачу',
	'From the note': 'З нотатки',
	'From a link. Read the text before you start.': 'З посилання. Прочитай текст перед запуском.',
	'Close this page to open the link': 'Закрий цю сторінку, щоб відкрити посилання',
	'Brigadir cannot open this link': 'Brigadir не може відкрити це посилання',
	'Add a project to open the link': 'Додай проєкт, щоб відкрити посилання',
	'The task from the link was not found': 'Задачу з посилання не знайдено',
	'No project “{name}”. Choose one on the page.':
		'Немає проєкту «{name}». Вибери його на сторінці.',
	'Open the task': 'Відкрити задачу',
	'Task deleted': 'Задачу видалено',
	'Chat about the note': 'Чат про нотатку',
	'Delete note': 'Видалити нотатку',
	'Delete the note?': 'Видалити нотатку?',
	'The note and its chat will be deleted. Tasks from it stay.':
		'Нотатку і її чат буде видалено. Задачі з неї лишаться.',
	'Could not save the note. Changes are kept.': 'Нотатку не збережено. Зміни лишились.',
	'Could not open the note.': 'Не вдалося відкрити нотатку.',
	'Could not delete the note.': 'Не вдалося видалити нотатку.',
	'Could not create the note.': 'Не вдалося створити нотатку.',
	// spec/remote-access-and-mobile#phone-notes
	'Empty note': 'Порожня нотатка',
	Write: 'Писати',
	'The note was deleted': 'Нотатку видалено',
	'Could not read the notes.': 'Не вдалося прочитати нотатки.',
	'Select a note': 'Вибери нотатку',
	'The note is too large to open': 'Нотатка завелика, щоб її відкрити',
	'Tasks from this note': 'Задачі з цієї нотатки',
	'Hide chat': 'Сховати чат',
	'Show chat': 'Показати чат',
	'sees only this note': 'бачить лише її',
	'edited just now': 'змінено щойно',
	'edited {time} ago': 'змінено {time} тому',
	'Chat about this note': 'Чат про цю нотатку',
	'Edited the note': 'Змінив нотатку',
	'Saved to the note': 'Збережено в нотатці',
	'Undone. The note is as before the answer.': 'Скасовано. Нотатка така, як до відповіді.',
	'You edited the note after the answer. Undo is off.':
		'Ти змінив нотатку після відповіді. Скасувати не можна.',
	'You edited the note': 'Ти змінив нотатку',
	'The note changed since the last message': 'Нотатка змінилась після останнього повідомлення',
	'Ask about this note': 'Спитай про цю нотатку',
	'Could not undo the edit.': 'Не вдалося скасувати правку.',
	'This machine': 'Ця машина',
	'Another computer': 'Інший компʼютер',
	// spec/remote-access-and-mobile#tailscale-guidance: Tailscale is installed by the person — said where it is needed, with the download.
	'On the same home network nothing else is needed. Away from home and from a phone, Tailscale on both devices.':
		'Вдома в одній мережі більше нічого не потрібно. Поза домом і з телефона — Tailscale на обох пристроях.',
	'Download Tailscale': 'Завантажити Tailscale',
	'Outside the LAN, only through Tailscale on both computers.':
		'Поза LAN — лише через Tailscale на обох компʼютерах.',
	'Add devices in Settings ▸ Remote.':
		'Пристрої додаються в Налаштування ▸ Модулі ▸ Віддалений доступ.',
	// spec/remote-access-and-mobile#phone-app: the phone — sign-in states, home, project, chat, composer, sheets.
	'1. Share': '1. Поділитися',
	'2. Add to Home Screen': '2. На початковий екран',
	'3. Open Brigadir from the Home Screen': '3. Відкрий Бригадир з початкового екрана',
	'Actions are unavailable.': 'Дії недоступні.',
	'Add Brigadir to the Home Screen': 'Додай Бригадир на початковий екран',
	'Add a photo or file': 'Додати фото чи файл',
	'After the turn ends': 'Після кінця турну',
	'Almost done': 'Майже готово',
	'Brigadir is running on {machine}': 'Бригадир запущений на {machine}',
	'Brigadir on {machine} asks whether to add this phone.':
		'Бригадир на {machine} питає, чи додати цей телефон.',
	'Changes not reviewed': 'Зміни без перегляду',
	'Choose file': 'Вибрати файл',
	'Choose photo': 'Вибрати фото',
	'Complete task': 'Завершити задачу',
	Connected: 'Підключено',
	'Continue in Safari': 'Продовжити в Safari',
	'Data as of {time}.': 'Дані станом на {time}.',
	'Into this turn, at the agent’s next step': 'У цей турн, на найближчому кроці агента',
	'Last successful sign-in: {time}': 'Остання вдала спроба: {time}',
	Menu: 'Меню',
	'Name it «Brigadir»': 'Назва — «Бригадир»',
	'Name of this phone': 'Назва цього телефона',
	'No connection to {machine}': 'Немає звʼязку з {machine}',
	'No pull request': 'Немає pull request',
	'Not now': 'Не зараз',
	'Bring back': 'Повернути',
	'Put off until tomorrow or new commits': 'Відкладено до завтра або нових комітів',
	'Could not put the pull request off.': 'Не вдалося відкласти pull request.',
	'Notifications on this phone': 'Сповіщення на цьому телефоні',
	'Only then can iPhone show notifications when an agent is waiting for you.':
		'Лише так iPhone покаже сповіщення, коли агент чекає тебе.',
	'Other tasks': 'Інші задачі',
	'Output only': 'Лише перегляд виводу',
	'Pair again': 'Спарити знову',
	Project: 'Проєкт',
	'Queued · {count}': 'У черзі · {count}',
	'Resets in {minutes} min. Queued messages go after the reset.':
		'Скидання за {minutes} хв. Повідомлення з черги підуть після скидання.',
	'Retry (link)': 'Повторити',
	// The phone: a project's frame opens it, a crew's waiting worker, a failed turn, an attachment on its way.
	'Open project': 'Відкрити проєкт',
	'A worker is waiting for you': 'Воркер чекає на тебе',
	'Retry (turn)': 'Повторити',
	'new task (state)': 'нова задача',
	Attaching: 'Прикріплення',
	'Try again (asleep)': 'Спробувати знову',
	'Search tasks': 'Пошук задач',
	'Sending at the next step': 'Надсилається на наступному кроці',
	'Show in the home header': 'Показувати в шапці головної',
	'Sign in again with the same passkey.': 'Увійди знову тим самим ключем входу.',
	'Sign in with the passkey': 'Вхід — ключем входу',
	'Sign out on this phone': 'Вийти на цьому телефоні',
	'Stop turn': 'Зупинити турн',
	'Tailscale is on on this phone': 'Tailscale увімкнено на цьому телефоні',
	'Take photo': 'Зняти фото',
	'Task menu': 'Меню задачі',
	'The agent stopped with an error.': 'Агент зупинився з помилкою.',
	'The button at the bottom of Safari': 'Кнопка внизу Safari',
	'The change applies from the next turn.': 'Зміна діє з наступного турну.',
	'The code is shown on {machine}: Settings ▸ Remote ▸ Add device. It lasts 5 min.':
		'Код показано на {machine}: Налаштування ▸ Модулі ▸ Віддалений доступ ▸ Додати пристрій. Діє 5 хв.',
	'The code matches': 'Код підійшов',
	'The passkey of this phone can be revoked on {machine} in Settings ▸ Remote.':
		'Ключ входу цього телефона можна відкликати на {machine} в Налаштування ▸ Модулі ▸ Віддалений доступ.',
	'The phone is paired with {machine}. One passkey instead of a password is left.':
		'Телефон спарено з {machine}. Лишився ключ входу замість пароля.',
	'The screen failed to draw.': 'Екран не вдалося показати.',
	'The session has ended': 'Сесія закінчилась',
	'The task is gone.': 'Задачі вже немає.',
	'The {agent} subscription limit is reached.': 'Досягнуто ліміту підписки {agent}.',
	'This phone was revoked on {machine}': 'Цей телефон відкликали на {machine}',
	'To come back, open «Add device» on {machine} and pair the phone again.':
		'Щоб повернутися, на {machine} відкрий «Додати пристрій» і спарь телефон знову.',
	Tool: 'Інструмент',
	'View only': 'Лише перегляд',
	'What to do': 'Що зробити',
	'What you send goes after the limit resets': 'Надіслане піде після скидання ліміту',
	'When an agent is waiting for you': 'Коли агент чекає тебе',
	'When an agent is waiting for you: a question, a permission or a plan. A notification shows only the task title and type.':
		'Коли агент чекає тебе: питання, дозвіл або план. У сповіщенні лише назва задачі й тип.',
	'Working machine': 'Робоча машина',
	'after the reset': 'після скидання',
	connecting: 'підключення',
	'from {base}': 'від {base}',
	ms: 'мс',
	'needs you': 'потрібен ти',
	permission: 'дозвіл',
	plan: 'план',
	slow: 'повільно',
	'subscription limit': 'ліміт підписки',
	'the foreman is waiting for you': 'бригадир чекає на тебе',
	'unavailable (machine)': 'недоступна',
	working: 'працює',
	'{device} · passkey': '{device} · ключ входу',
	'{machine} is asleep or unreachable': '{machine} спить або недоступна',
	'{machine} is on and awake': '{machine} увімкнена й не спить',
	'{percent} left': 'лишилось {percent}',
	// spec/remote-access-and-mobile#phone-app: the phone in Settings ▸ Remote on the working machine; the web listener's reasons (spec/remote-access-and-mobile#phone-network).
	Phone: 'Телефон',
	'Access from a phone': 'Доступ із телефона',
	'The machine’s name in the tailnet goes into public certificate logs.':
		'Назва машини в tailnet потрапляє в публічні журнали сертифікатів.',
	'tailscale serve does not send this address here yet.':
		'tailscale serve ще не веде цю адресу сюди.',
	'Tailscale is not found on this machine.': 'Tailscale не знайдено на цій машині.',
	Steps: 'Кроки',
	'Done (step)': 'Зроблено',
	'Install Tailscale on the phone and sign in to the same tailnet.':
		'Встанови Tailscale на телефон і ввійди в той самий tailnet.',
	'Turn on HTTPS in the tailnet’s DNS settings.': 'Увімкни HTTPS у налаштуваннях DNS tailnet.',
	'Open the admin console': 'Відкрити адмінку',
	'Run once on this machine:': 'Виконай раз на цій машині:',
	'Click Add device below to get a code.': 'Натисни «Додати пристрій» нижче: машина покаже код.',
	'Scan the QR in Add device with the phone’s camera, or open {address} on the phone and enter the code.':
		'Відскануй камерою телефона QR у «Додати пристрій» або відкрий на телефоні {address} і введи код.',
	// spec/remote-access-and-mobile#phone-pairing-qr
	'Pairing QR': 'QR для спарювання',
	'On a phone': 'На телефоні',
	'Scan it with the camera: Brigadir opens with the code filled in.':
		'Відскануй камерою — Brigadir відкриється з уже введеним кодом.',
	'the machine’s tailnet address': 'адресу машини в tailnet',
	'Check again': 'Перевірити знову',
	'The phone bundle is not built (out/renderer-mobile).':
		'Застосунок телефона не зібрано (out/renderer-mobile).',
	'Tailscale is not running here, or this machine has no name in the tailnet.':
		'Tailscale тут не запущено, або ця машина не має назви в tailnet.',
	'Tailscale Funnel publishes this address on the internet; turn Funnel off for it.':
		'Tailscale Funnel публікує цю адресу в інтернеті; вимкни Funnel для неї.',
	'Another service shares https://{host} through tailscale serve; give it another port.':
		'Інший сервіс ділить https://{host} через tailscale serve; дай йому інший порт.',
	// spec/remote-access-and-mobile#phone-task-tools: the phone's changes, PR, files and terminal; the swipe and the version in the machine sheet.
	'from (base)': 'від',
	'Previous (file)': 'Попередній',
	'Next (file)': 'Наступний',
	'{n} of {total}': '{n} з {total}',
	'view only': 'лише перегляд',
	'{count} changed': '{count} змінено',
	'File actions': 'Дії файла',
	'To the end': 'До кінця',
	'output only': 'лише перегляд виводу',
	'No commands run in this task': 'У задачі не запущено жодної команди',
	'Review (verb)': 'Ревʼю',
	'Review (noun)': 'Ревʼю',
	'all passed': 'усі пройшли',
	'failed (check)': 'не пройшла',
	'Reply to {author}': 'Відповідь {author}',
	'review requested': 'чекає ревʼю',
	'commented (review)': 'коментар',
	'Waiting for checks and {approvals}': 'Чекає на checks і {approvals}',
	'Waiting for checks': 'Чекає на checks',
	'Waiting for {approvals}': 'Чекає на {approvals}',
	'Comment (review)': 'Коментар',
	'No decision': 'Без рішення',
	'Goes to GitHub as {login}.': 'Піде на GitHub від {login}.',
	'Goes to GitHub.': 'Піде на GitHub.',
	'General comment': 'Загальний коментар',
	'Repo default': 'Типово в repo',
	'A merge on GitHub cannot be undone.': 'Мердж на GitHub не скасувати.',
	'Cancel the reply': 'Скасувати відповідь',
	'Send the comment': 'Надіслати коментар',
	'Brigadir {version} on {machine}.': 'Бригадир {version} на {machine}.',
	'Resets in {time}. Queued messages go after the reset.':
		'Скидання за {time}. Повідомлення з черги підуть після скидання.',
	// spec/remote-access-and-mobile#remote-button: the «Remote» chip's popover and the two parts of Settings ▸ Remote.
	'Remote access and other machines': 'Віддалений доступ і інші машини',
	'To this machine': 'До цієї машини',
	'Connect to another': 'Підключитися до іншої',
	'{network} · reachable': '{network} · доступна',
	'Checking (machine)': 'Перевіряю',
	'Checking LAN and Tailscale': 'Перевіряю LAN і Tailscale',
	'Window open (machine)': 'Вікно відкрите',
	'{network} · {latency} ms': '{network} · {latency} мс',
	'window open (machine)': 'вікно відкрите',
	'Show window': 'Показати вікно',
	'Go to (machines)': 'Перейти',
	'This machine · task window': 'Ця машина · вікно задач',
	'This window': 'Це вікно',
	'Control Brigadir on another computer from this window. A machine is paired once with a code, and you sign in with the password set on it.':
		'Керування Бригадиром на іншому компʼютері.',
	'No paired machines yet': 'Ще немає спарених машин',
	'On the other machine turn on remote access and press «Add device»: it shows a code.':
		'На іншій машині увімкни віддалений доступ і натисни «Додати пристрій»: вона покаже код.',
	'Outside home both computers need Tailscale.':
		'Поза домом потрібен Tailscale на обох компʼютерах.',
	// spec/remote-access-and-mobile#phone-pr-list: the phone's project PR list and board.
	'All (PRs)': 'Усі',
	'This phone': 'Цей телефон',
	'Running (command)': 'Працює',
	'Stopped (command)': 'Зупинено',
	'port {port}': 'порт {port}',
	'Not saved': 'Не збережено',
	'Of any project': 'Будь-якого проєкту',
	'Release to refresh': 'Відпусти, щоб оновити',
	'Refreshing from GitHub': 'Оновлюю з GitHub',
	'PRs could not be read.': 'Не вдалося прочитати PR.',
	'GitHub is not connected on {machine}': 'GitHub не підключено на {machine}',
	'The command is run in the terminal of {machine}; it cannot be typed from a phone.':
		'Команду запускають у терміналі {machine}; з телефона її не ввести.',
	'The PR gets an agent of its own: it leaves draft comments and stays in one chat.':
		'У PR буде свій агент: він лишить чернетки коментарів, а розмова триватиме в одному чаті.',
	'The agent rereads the PR and leaves comments on the lines. They become drafts of your review: nothing goes to GitHub without you.':
		'Коментарі агента стануть чернетками ревʼю.',
	'The project’s default agent': 'Типовий агент проєкту',
	'Start the review': 'Запустити ревʼю',
	'Resolving by hand is on the computer: the merge strip and the editor are there.':
		'Вирішити вручну — на компʼютері.',
	'Hand to the agent (conflict)': 'Доручити агенту',
	'Release — the agent starts': 'Відпусти — агент почне',
	'Release to complete the task': 'Відпусти — задачу буде завершено',
	'Release — back to the backlog': 'Відпусти — задача повернеться в беклог',
	'Release — back to work': 'Відпусти — задача повернеться в роботу',
	'From the backlog only to “In progress”': 'З беклогу — лише в «У роботі»',
	'From completed only to “In progress”': 'Із завершених — лише в «У роботі»',
	'Release here': 'Відпусти тут',
	'Stop the agent?': 'Зупинити агента?',
	'The agent of «{title}» is working: its turn stops and the task moves to «{column}».':
		'Агент задачі «{title}» працює: турн зупиниться, а задача перейде в «{column}».',
	'Stop and move': 'Зупинити й перенести',
	// spec/appearance#evolution-redesign: the project icon and its picker.
	'Project icon': 'Іконка проєкту',
	'Project icon · {project}': 'Іконка проєкту · {project}',
	Icon: 'Іконка',
	Monogram: 'Монограма',
	// spec/projects-and-board#project-icon: the Image tab — the person's image and Codex's.
	Image: 'Зображення',
	'Your image': 'Своє зображення',
	'Drawn by Codex': 'Намалював Codex',
	'No image yet': 'Зображення ще немає',
	'Or drag or paste it': 'Або перетягни чи встав',
	'Generate with Codex': 'Згенерувати в Codex',
	'What should it show?': 'Що на ній зобразити?',
	'Codex is not available.': 'Codex недоступний.',
	'Could not generate an icon.': 'Не вдалося згенерувати іконку.',
	'Could not use this image.': 'Не вдалося використати зображення.',
	'Picked by the agent': 'Вибрав агент',
	'Not picked by the agent': 'Агент ще не вибрав',
	'Picking an icon': 'Вибір іконки',
	'Pick again': 'Вибрати ще раз',
	'Search icons': 'Пошук іконок',
	Suggested: 'Запропоновані',
	'All icons': 'Усі іконки',
	'No icons found': 'Іконок не знайдено',
	Colour: 'Колір',
	'Reset to monogram': 'Повернути монограму',
	'Found in the repo': 'Знайдено в repo',
	'Looking in the repo': 'Пошук у repo',
	'No app icon in the repo': 'У repo немає іконки застосунку',
	'App icon': 'Іконка застосунку',
	'Adaptive icon': 'Адаптивна іконка',
	Favicon: 'Favicon',
	Logo: 'Логотип',
	Red: 'Червоний',
	Orange: 'Помаранчевий',
	Green: 'Зелений',
	Gray: 'Сірий',
	'Could not save the project icon.': 'Не вдалося зберегти іконку проєкту.',
	'Could not pick an icon.': 'Не вдалося вибрати іконку.',
	'The suggestion model is off.': 'Модель підказки вимкнена.',
	// spec/appearance#evolution-redesign: a collapsed crew's summary line.
	'{n} working': '{n} у роботі',
	'{n} done (workers)': '{n} готово',
	// spec/appearance#evolution-redesign, spec/git#commit-dialog: the commit dialog «Кошики».
	'Commit (action)': 'Закомітити',
	// spec/git#commit-dialog: the strip's button — a verb («Commit» above it is the noun, «Коміт»); EN shows «Commit».
	'Commit changes': 'Закомітити',
	'Commit {n}': 'Закомітити {n}',
	'Commit and push': 'Закомітити й відправити',
	'Commit actions': 'Дії коміту',
	'Split with the agent': 'Поділити з агентом',
	'Split again': 'Поділити ще раз',
	'{agent} proposes commits from the diff. You can undo.': '{agent} запропонує коміти за дифом.',
	'{agent} is splitting the changes into commits': '{agent} ділить зміни на коміти',
	'{agent} proposed {commits}': '{agent} пропонує {commits}',
	'They replaced your {commits}. Edit them like any other.': 'Замість попередніх: {commits}.',
	'Back to your commits': 'Повернути попередні коміти',
	'Could not split the changes.': 'Не вдалося поділити зміни.',
	'Your commits did not change.': 'Коміти не змінились.',
	'Generate messages': 'Згенерувати повідомлення',
	'Generate the empty messages': 'Згенерувати порожні повідомлення',
	'Generate missing': 'Згенерувати відсутні',
	'Generating {n} messages': 'Генерація повідомлень: {n}',
	'Waiting for the messages': 'Очікування повідомлень',
	'Write a message or generate one.': 'Напиши повідомлення або згенеруй.',
	'{commit} needs a message': '{commit} без повідомлення',
	'{commit} is empty and will be skipped': '{commit} порожній, його буде пропущено',
	'An empty commit is skipped.': 'Порожній коміт буде пропущено.',
	'1 commit · all files': '1 коміт · усі файли',
	'1 commit · {files} not in a commit': '1 коміт · поза комітами: {files}',
	'{commits} · in order {first} → {last}': '{commits} · по черзі {first} → {last}',
	'{commits} in {repos}': '{commits} у {repos}',
	'Committing {n} of {total}': 'Коміт {n} з {total}',
	'{done} of {total} committed · fix {commit} and retry':
		'Закомічено {done} з {total} · виправ {commit} і повтори',
	'Retry {commit}': 'Повторити {commit}',
	'Retry {first} and {last}': 'Повторити {first} і {last}',
	'Retry {first}–{last}': 'Повторити {first}–{last}',
	'Hook failed': 'Хук не пройшов',
	Waiting: 'Чекає',
	Skipped: 'Пропущено',
	'No files': 'Без файлів',
	'Drag files here': 'Перетягни файли сюди',
	'New commit': 'Новий коміт',
	'drop files here': 'кинь файли сюди',
	'Move {n} to': 'Перенести {n} в',
	'Move {files} to': 'Перенести {files} в',
	'Move to': 'Перенести в',
	'Move its files to another commit first.': 'Спершу перенеси його файли в інший коміт.',
	'Remove commit': 'Прибрати коміт',
	'Leave out of the commit': 'Прибрати з коміту',
	'Not in a commit': 'Поза комітами',
	'Only commits of {repo}': 'Лише коміти {repo}',
	Select: 'Вибрати',
	'No preview for this file.': 'Для цього файла немає перегляду.',
	'Committed {commits} to {repo}.': 'Закомічено {commits} у {repo}.',
	'Committed {commits} in {repos}.': 'Закомічено {commits} у {repos}.',
	'Push all': 'Відправити все',
	'Push all repos': 'Відправити всі репо',
	'Already pushed: {repos}.': 'Вже відправлено: {repos}.',
	'Commit stopped: a hook or Git refused it.': 'Коміти зупинено: відмовив хук або Git.',
	// spec/appearance#evolution-redesign: the Conflicts dialog, the merge in three columns, the banner in Changes.
	'Merging {from} into {into}': 'Мердж {from} у {into}',
	'Rebasing {branch} onto {base}': 'Rebase {branch} на {base}',
	'commit {n} of {m}': 'коміт {n} з {m}',
	'Resolve with the agent': 'Розвести з агентом',
	'Resolve {n} with the agent': 'Розвести {n} з агентом',
	'Resolve this file with the agent': 'Розвести цей файл з агентом',
	'{n} with conflicts': '{n} з конфліктами',
	'all resolved': 'усе розведено',
	'Accept yours': 'Взяти твоє',
	'Accept theirs': 'Взяти їхнє',
	'Merge by hand': 'Мердж',
	'The file is not text: accept one side.': 'Файл не текстовий: візьми одну сторону.',
	'Side: yours': 'Твоє',
	'Side: theirs': 'Їхнє',
	'Resolved: merged': 'Зведено',
	'Resolved: kept': 'Лишено',
	'Resolved: deleted': 'Видалено',
	'Resolved by the agent ·': 'Розвів агент ·',
	'review (conflict)': 'переглянути',
	Resolving: 'Розводить',
	'Agent failed': 'Агент не розвів',
	'Back to the conflict': 'Повернути конфлікт',
	'Abort rebase': 'Скасувати rebase',
	'{n} of {m} resolved': '{n} з {m} розведено',
	'All {n} resolved': 'Усі {n} розведено',
	'{n} to review': '{n} на перегляд',
	'Commit the merge': 'Закомітити мердж',
	'Continue the rebase': 'Продовжити rebase',
	'{agent} is resolving {files}': '{agent} розводить {files}',
	'Each file opens for review in the merge view. You can keep resolving the others.':
		'Кожен файл відкриється на перегляд у мерджі.',
	'The agent could not resolve {file}.': 'Агент не розвів {file}.',
	'Ready for review: {n}.': 'Готово до перегляду: {n}.',
	'The agent could not resolve the files.': 'Агент не розвів файли.',
	'Abort the merge?': 'Скасувати мердж?',
	'Abort the rebase?': 'Скасувати rebase?',
	'The tree goes back to {sha} on {branch}.': 'Дерево повернеться до {sha} на {branch}.',
	'Resolved files will be lost: {n}.': 'Розведені файли буде втрачено: {n}.',
	"The agent's result will be lost.": 'Результат агента буде втрачено.',
	'Merged {from} into {into}.': 'Змерджено {from} у {into}.',
	'Rebased {branch} onto {base}.': 'Rebase {branch} на {base} завершено.',
	'Merge aborted. The tree is back to {sha}.': 'Мердж скасовано. Дерево повернулось до {sha}.',
	'Rebase aborted. The branch is back to {sha}.': 'Rebase скасовано. Branch повернулась до {sha}.',
	'The next commit stopped with conflicts.': 'Наступний коміт зупинився з конфліктами.',
	'Could not commit the merge.': 'Не вдалося закомітити мердж.',
	'Could not resolve {file} with the agent.': 'Не вдалося розвести {file} з агентом.',
	'Could not read the conflicts.': 'Не вдалося прочитати конфлікти.',
	'Could not open {file} for merging.': 'Не вдалося відкрити {file} для мерджу.',
	'Could not apply {file}.': 'Не вдалося застосувати {file}.',
	'Could not bring the conflict in {file} back.': 'Не вдалося повернути конфлікт у {file}.',
	'Result (merge)': 'Результат',
	editable: 'можна правити',
	'Accept both': 'Взяти обидва',
	'Yours, then theirs': 'Твоє, потім їхнє',
	'Apply non-conflicting changes': 'Застосувати неконфліктні зміни',
	'Non-conflicting': 'Неконфліктні',
	'Previous conflict': 'Попередній конфлікт',
	'Next conflict': 'Наступний конфлікт',
	'filled by the agent': 'заповнив агент',
	'Take yours into the result': 'Взяти твоє в результат',
	'Take theirs into the result': 'Взяти їхнє в результат',
	'Add yours as well': 'Додати й твоє',
	'Add theirs as well': 'Додати й їхнє',
	'Ignore yours': 'Відкинути твоє',
	'Ignore theirs': 'Відкинути їхнє',
	'All conflicts resolved': 'Усі конфлікти розведено',
	'Apply accepts them': 'Застосувати — прийняти',
	'{agent} resolved {conflicts} in {file}': '{agent} розвів {conflicts} у {file}',
	'{agent} is resolving {file}': '{agent} розводить {file}',
	'The result is read-only until the agent is done.':
		'Результат лише для читання, поки агент працює.',
	'Conflict {n} · the agent': 'Конфлікт {n} · агент',
	'Kept yours.': 'Лишив твоє.',
	'Kept theirs.': 'Лишив їхнє.',
	'Kept both: yours, then theirs.': 'Лишив обидва: твоє, потім їхнє.',
	'Kept the base.': 'Лишив базу.',
	'Wrote its own version from both sides.': 'Написав свою версію з обох боків.',
	'Close without applying?': 'Закрити без застосування?',
	'Your choices in {file} are lost. The file stays in conflict.':
		'Вибір у {file} буде втрачено. Файл лишиться в конфлікті.',
	'Merge stopped': 'Мердж зупинився',
	'Rebase stopped': 'Rebase зупинився',
	'onto {base}': 'на {base}',
	'Resolve (action)': 'Розвести',
	'Conflicts resolved': 'Конфлікти розведено',
	'Continue commits the merge': 'Продовжити — закомітити мердж',
	'Rebase in progress': 'Rebase у процесі',
	'Resolve conflicts (action)': 'Розвести конфлікти',
	'Finish or abort the merge first.': 'Спершу заверши або скасуй мердж.',
	'Resolve in the dialog': 'Розвести в діалозі',
	'Merge {base} into the PR branch, then pick per file':
		'Мердж {base} у гілку PR, далі — вибір по файлах',
	'The agent resolves; you review, finish the merge and push':
		'Агент розводить; ти переглядаєш, завершуєш мердж і робиш push',
	'In the task «{task}» on the PR branch': 'У задачі «{task}» на гілці PR',
	// spec/appearance#evolution-redesign: the PR review in a modal — steps, the agent summary, the entries.
	'Start review': 'Почати ревʼю',
	'Continue review': 'Продовжити ревʼю',
	'New review': 'Нове ревʼю',
	'Suggestions from the agent': 'Пропозиції агента',
	'Review steps': 'Кроки ревʼю',
	Read: 'Читання',
	Verdict: 'Рішення',
	Summary: 'Підсумок',
	'Generated by {agent} · head {sha}': 'Написав {agent} · head {sha}',
	Regenerate: 'Написати заново',
	Expand: 'Розгорнути',
	'Update summary': 'Оновити підсумок',
	'The PR changed since the summary.': 'PR змінився після підсумку.',
	'Risky spots': 'Ризики',
	'What to check': 'Що перевірити',
	Lines: 'Рядки',
	'{n} min': '{n} хв',
	'Nothing to summarize.': 'Нема що підсумовувати.',
	'No risky spots found.': 'Ризиків не знайдено.',
	'Nothing beyond the diff.': 'Нічого поза дифом.',
	'Nothing to summarize: the PR changes no files.': 'Нема що підсумовувати: PR не змінює файлів.',
	'Sign in to {agent} to get a summary. The review works without it.':
		'Увійди в {agent}, щоб отримати підсумок.',
	'Could not write the summary: {reason}. The review works without it.':
		'Не вдалося написати підсумок: {reason}.',
	'No agent can write a summary: Claude and Codex are off in Settings ▸ Agents.':
		'Підсумок нікому писати: Claude і Codex вимкнені в Налаштуваннях ▸ Агенти.',
	'Open Settings': 'Відкрити налаштування',
	'Reading the summary': 'Читання підсумку',
	// spec/appearance#evolution-redesign: the summary in the step column, its tab on steps 2–5 and the badges on the files.
	'{n} since the summary.': '{n} після підсумку.',
	'What changed': 'Що змінилось',
	'Less (summary)': 'Менше',
	'only for you': 'лише для тебе',
	'Risky spot': 'Ризик',
	'To check': 'Перевірити',
	// spec/appearance#evolution-redesign: a marker of the summary under its line and its popover.
	'From the summary': 'З підсумку',
	'Comment on it': 'Прокоментувати',
	'Dismiss (marker)': 'Сховати',
	// spec/appearance#evolution-redesign: step 5's merge row when the PR can be merged.
	'The summary found nothing risky.': 'Підсумок не знайшов ризиків.',
	'Open threads': 'Відкриті треди',
	'No open threads.': 'Відкритих тредів немає.',
	'The PR head and {base} have the same tree.': 'Head PR і {base} мають те саме дерево.',
	'{n}, but together they change nothing against {base}.':
		'{n}, але разом вони нічого не змінюють відносно {base}.',
	'Go to the code': 'До коду',
	'Edit the comment': 'Редагувати коментар',
	Drop: 'Відкинути',
	'{n} to go through': 'лишилось {n}',
	'Accept all': 'Прийняти всі',
	'Drop all': 'Відкинути всі',
	'Drop all suggestions?': 'Відкинути всі пропозиції?',
	'The agent’s suggestions will be removed. Your comments stay. You can ask the agent again.':
		'Пропозиції агента буде видалено. Твої коментарі лишаться.',
	'No comments yet': 'Коментарів ще немає',
	'From the agent': 'Від агента',
	'The agent read {n} and has no suggestions.': 'Агент прочитав {n} і пропозицій не має.',
	'Ask again': 'Спитати ще раз',
	'in a worktree': 'у worktree',
	'Not asked.': 'Не просили.',
	'GitHub: {reason} Move the comment to a changed line or remove it.':
		'GitHub: {reason} Перенеси коментар на змінений рядок або прибери його.',
	'Feedback only. Merging stays as it is.': 'Лише відгук. Мердж — як і був.',
	'You are fine with merging. GitHub counts your approval.': 'GitHub зарахує схвалення.',
	'Merging waits until {author} pushes fixes and you review again.':
		'Мердж чекає, доки {author} надішле правки і ти переглянеш знову.',
	'GitHub does not take this on your own PR.': 'GitHub не приймає цього на твоєму PR.',
	'The agent suggests {decision}: {reason}': 'Агент радить «{decision}»: {reason}',
	'Generate from the drafts': 'Згенерувати з чернеток',
	'Asking the task’s agent': 'Питає агента задачі',
	'Asked the task’s agent': 'Спитав агента задачі',
	'Could not ask the task’s agent': 'Не вдалося спитати агента задачі',
	'Suggestions on review threads': 'Пропозиції до тредів ревʼю',
	'The agent reads the threads and the code and suggests what to do':
		'Агент прочитає треди й код і підкаже, що робити',
	'The task of this PR makes the change': 'Зміну зробить задача цього PR',
	Fix: 'Виправити',
	'No comments to write from': 'Нема коментарів, з яких писати',
	'Could not write the summary.': 'Не вдалося написати підсумок.',
	'What GitHub gets': 'Що отримає GitHub',
	'as you, {name}': 'від тебе, {name}',
	'approved these changes': 'схвалив ці зміни',
	'No summary': 'Без підсумку',
	'No summary · no comments': 'Без підсумку · без коментарів',
	Sending: 'Надсилання',
	'Send as a comment': 'Надіслати коментарем',
	'or don’t send': 'або не надсилати',
	'or don’t send — fix it': 'або не надсилати — виправити',
	'Hand to the agent to fix': 'Передати агенту на виправлення',
	'No agent can take the fixes here': 'Тут нема агента, що візьме правки',
	'No comments or text to hand over': 'Нема коментарів чи тексту для передачі',
	'GitHub did not accept the review: {reason} The drafts are saved.':
		'GitHub не прийняв ревʼю: {reason} Чернетки збережено.',
	'Go to the comment': 'До коментаря',
	'Agent · draft': 'Агент · чернетка',
	'A comment needs text or comments on lines.': 'Коментарю потрібен текст або коментарі на рядках.',
	'PR summary': 'Підсумок PR',
	'Summarize a PR when its review opens': 'Підсумовувати PR, коли відкривається ревʼю',
	// spec/projects-and-board: the route and the team views.
	Route: 'Маршрут',
	'Team (view)': 'Команда',
	'Plan (stage)': 'План',
	'Work (stage)': 'Робота',
	'Review (stage)': 'Ревʼю',
	'PR and CI': 'PR і CI',
	'Merge (stage)': 'Мердж',
	'Approves: {who}': 'Схвалює: {who}',
	'Questions: {who}': 'Питання: {who}',
	'Disputes: {who}': 'Суперечки: {who}',
	'CI failures: {who}': 'Збої CI: {who}',
	'Always you': 'Завжди ти',
	'Passed (stage)': 'Пройдено',
	'Skipped (stage)': 'Пропущено',
	'Not reached yet': 'Ще попереду',
	'No findings (stage)': 'Без зауважень',
	'Who decides · {level}': 'Хто вирішує · {level}',
	'Start (task)': 'Почати',
	'Hand to {bot}': 'Доручити {bot}',
	'Hand to a bot': 'Доручити боту',
	'Back to the backlog': 'Повернути в беклог',
	'Start it yourself': 'Почати самостійно',
	'This move is not allowed': 'Сюди цю задачу не перенести',
	'This bot is gone.': 'Цього бота вже немає.',
	'Your tasks': 'Твої задачі',
	'Nothing in progress': 'Нічого в роботі',
	'Autonomy · {level}': 'Автономність · {level}',
	'Completed this week: {n}': 'Завершено за тиждень: {n}',
	'No bots yet': 'Ботів ще немає',
	'A bot takes tasks from the backlog and works by its own instructions.':
		'Бот бере задачі з беклогу й працює за власними інструкціями.',
	'Only a backlog task can be handed to a bot.': 'Боту можна доручити лише задачу з беклогу.',
	'This bot is paused.': 'Бота призупинено.',
	'This bot is not allowed to start tasks.': 'Цьому боту не дозволено запускати задачі.',
	'This bot does not work in this project.': 'Цей бот не працює в цьому проєкті.',
	'This task waits for your approval.': 'Ця задача чекає на твоє схвалення.',
	// spec/task-window#panel-status
	'Waits for you': 'Чекає на тебе',
	'less than a minute': 'менше хвилини',
	'Who is reviewing': 'Хто ревʼює',
	'After the merge': 'Після мерджу',
	'No isolation, in the project folder': 'Без ізоляції, у папці проєкту',
	'Open plan': 'Відкрити план',
	'Open pull request': 'Відкрити pull request',
	'Open comments': 'Відкриті коментарі',
	'Open the comments': 'Відкрити коментарі',
	'Answer in the chat': 'Відповідь чекають у чаті',
	Spent: 'Витрачено',
	'This task has no plan.': 'У цій задачі немає плану.',
	'Steps done: {n}': 'Виконано кроків: {n}',
	'#{n} into {base}': '#{n} у {base}',
	'Completed (task)': 'Завершена',
	// spec/pull-requests-and-ci#pr-queue: PR mode on the project screen.
	'Project tabs': 'Вкладки проєкту',
	'Pull requests (tab)': 'Pull requests',
	'PR (tab)': 'PR',
	'PR filter': 'Фільтр PR',
	// spec/sidebar#section-rail: the section rail.
	Sections: 'Розділи',
	'Tasks (section)': 'Задачі',
	'Pull requests (section)': 'Pull requests',
	'All pull requests': 'Усі pull requests',
	'Filter pull requests': 'Фільтр pull requests',
	'Settings (rail)': 'Налаштування',
	'7 days': '7 днів',
	'Could not load pull requests.': 'Не вдалося завантажити PR.',
	'PR #{n} · Open the review': 'PR #{n} · Відкрити ревʼю',
	'Review requested': 'Запитано ревʼю',
	// spec/browser-and-simulator#notifications: notifications of a page in the task's browser.
	'{host} wants to show notifications': '{host} хоче показувати сповіщення',
	Block: 'Блокувати',
	'Site notifications': 'Сповіщення сайту',
	'Ask (notifications)': 'Питати',
	'Allow (notifications)': 'Дозволяти',
	'Block (notifications)': 'Блокувати',
	'Could not save the site notifications.': 'Не вдалося зберегти сповіщення сайту.',
	// spec/browser-and-simulator#tab-sound: the sound of a browser tab.
	'Mute tab': 'Вимкнути звук вкладки',
	'Unmute tab': 'Увімкнути звук вкладки',
	// spec/notifications-slack-notes-and-schedules#slack: Slack
	Slack: 'Slack',
	'@ mentions': '@згадки',
	'Slack settings': 'Налаштування Slack',
	'Task and CI messages from your CI bot.': 'Задачі й CI від твого CI-бота.',
	Bot: 'Бот',
	'Bot token': 'Токен бота',
	'Your own CI bot: api.slack.com/apps · bot scope chat:write · Install to Workspace':
		'Твій CI-бот: api.slack.com/apps · bot scope chat:write · Install to Workspace',
	'Your member ID': 'Твій member ID',
	'Profile ▸ ⋯ ▸ Copy member ID — for direct messages':
		'Профіль ▸ ⋯ ▸ Copy member ID — для особистих повідомлень',
	'A member ID starts with U.': 'Member ID починається з U.',
	'Retry now': 'Повторити зараз',
	'Replace token': 'Замінити токен',
	'Move to Keychain': 'Перенести в сховище ключів',
	'Token in Keychain': 'Токен у сховищі ключів',
	'From SLACK_CI_BOT_TOKEN': 'З SLACK_CI_BOT_TOKEN',
	'No token in Keychain, in SLACK_CI_BOT_TOKEN or in a project’s .env.local.':
		'Токена немає в сховищі ключів, SLACK_CI_BOT_TOKEN чи .env.local проєкту.',
	'The bot token is no longer valid': 'Токен бота більше не дійсний',
	'messages are not sent': 'повідомлення не надсилаються',
	'Slack is unreachable': 'Slack недоступний',
	'Retrying in 30 s · {count} waiting': 'Повтор за 30 с · чекають: {count}',
	'Slack did not take a message:': 'Slack не прийняв повідомлення:',
	Where: 'Куди',
	'Without a channel, messages come to you as direct messages. One task, one thread.':
		'Без каналу повідомлення приходять тобі в особисті. Одна задача — один тред.',
	'Direct message': 'Особисті повідомлення',
	Channel: 'Канал',
	'Mention group (S…)': 'Згадати групу (S…)',
	Events: 'Події',
	'CI finished': 'CI завершився',
	'PR merged (event)': 'PR змерджено',
	'Task completed': 'Задачу завершено',
	'Scheduled run failed': 'Запуск за розкладом не вдався',
	// spec/notifications-slack-notes-and-schedules#slack: @ mentions in Slack
	'@ mentions in Slack': '@згадки в Slack',
	'Create tasks from Slack': 'Задачі зі Slack',
	'App-level token': 'App-level токен',
	'api.slack.com/apps ▸ Basic Information ▸ App-Level Tokens':
		'api.slack.com/apps ▸ Basic Information ▸ App-Level Tokens',
	'Needs the bot token above.': 'Потрібен токен бота вище.',
	'Listening for mentions': 'Слухає згадки',
	'Slack refused the app-level token': 'Slack не прийняв app-level токен',
	'No app-level token': 'Немає app-level токена',
	'Socket Mode: on, with an app-level token (connections:write).':
		'Socket Mode: увімкнути, з app-level токеном (connections:write).',
	'Bot scopes: app_mentions:read, channels:history, groups:history, im:history.':
		'Bot scopes: app_mentions:read, channels:history, groups:history, im:history.',
	'Bot events app_mention, message.channels, message.groups, message.im and Interactivity on, then Reinstall to Workspace.':
		'Події бота app_mention, message.channels, message.groups, message.im та Interactivity, потім Reinstall to Workspace.',
	Who: 'Хто',
	'Your member ID is always on the list.': 'Твій member ID завжди в списку.',
	'These people': 'Ці люди',
	'Anyone in the channel': 'Будь-хто в каналі',
	'Add person': 'Додати людину',
	'Ask in Brigadir': 'Спитати в Бригадирі',
	'New task from Slack': 'Нова задача зі Slack',
	'Note from Slack': 'Нотатка зі Slack',
	'From Slack': 'Зі Slack',
	'Slack thread': 'Тред у Slack',
	// spec/notifications-slack-notes-and-schedules#slack: the agent of Slack's tasks and Slack's two actions in Customize per action.
	'Agent for tasks': 'Агент задач',
	'New tasks from Slack.': 'Нові задачі зі Slack.',
	'Slack: answers': 'Slack: відповіді',
	'Slack: code questions': 'Slack: питання про код',
	'And questions about a task': 'І питання про задачу',
	// spec/voice: the module, the tile and its popover, its cards and problems, the module's popup.
	'Talk to Brigadir': 'Говорити з Бригадиром',
	Listening: 'Слухає',
	Speaking: 'Говорить',
	'Muted (microphone)': 'Мікрофон вимкнено',
	'Mute microphone': 'Вимкнути мікрофон',
	'Unmute microphone': 'Увімкнути мікрофон',
	'End (voice)': 'Завершити',
	'Sent to the task': 'Надіслано в задачу',
	'Setting changed': 'Налаштування змінено',
	'Microphone access is off': 'Немає доступу до мікрофона',
	'Voice limit reached': 'Ліміт голосу вичерпано',
	'Voice limit reached · resets in {time}': 'Ліміт голосу вичерпано · скидання через {time}',
	'Connection lost. Voice ended.': 'Звʼязок втрачено. Голос завершено.',
	'Voice is not available for this Codex account':
		'Голос недоступний для цього облікового запису Codex',
	Voice: 'Голос',
	'Talk to Brigadir by voice from any screen.': 'Розмова з Бригадиром голосом з будь-якого екрана.',
	'Voice settings': 'Налаштування голосу',
	'Window snapshots': 'Знімки вікон',
	'Window snapshot settings': 'Налаштування знімків вікон',
	'Add a window of any app to a task as an image.':
		'Додає вікно будь-якого застосунку до задачі як зображення.',
	'Window snapshot': 'Знімок вікна',
	'Window snapshot to task': 'Знімок вікна в задачу',
	'Screen recording': 'Запис екрана',
	'Allow screen recording for Brigadir, then restart it.':
		'Дозволь Бригадиру запис екрана, потім перезапусти його.',
	'No permission to record the screen.': 'Немає дозволу на запис екрана.',
	'No window of another app on screen.': 'На екрані немає вікна іншого застосунку.',
	'Could not take the window snapshot.': 'Не вдалося зробити знімок вікна.',
	'Open a project to add a window snapshot.': 'Відкрий проєкт, щоб додати знімок вікна.',
	'System-wide shortcut': 'Системне поєднання',
	'Works when Brigadir is in the background.': 'Працює, коли Бригадир у фоні.',
	Microphone: 'Мікрофон',
	'System default': 'Типовий у системі',
	'Taken by another app': 'Зайнято іншим застосунком',
	// spec/voice#voice-sample: the sample button and its caption; the sentence the voice says.
	'Play a sample': 'Прослухати зразок',
	'Stop the sample': 'Зупинити зразок',
	'Playing a sample': 'Звучить зразок',
	"Hi, I'm Brigadir. This is how I sound.": 'Привіт, я Бригадир. Ось як я звучу.',
	// spec/voice#voice-session: the greeting the voice says once the connection is ready, one of these.
	"Hi, I'm listening.": 'Привіт, слухаю.',
	'Hi, go ahead.': 'Привіт, кажи.',
	"Hello, I'm here.": 'Привіт, я тут.',
	'Voice is off in Settings.': 'Голос вимкнено в Налаштуваннях.',
	// spec/todo-and-slack-inbox#todo-reminder: reminders on to-dos — the menu, the popover, the chip, the toasts, the banner.
	'Remind Me': 'Нагадати',
	'In 1 hour': 'За годину',
	'Custom (reminder)': 'Свій час',
	'Edit Reminder': 'Змінити нагадування',
	'Remove Reminder': 'Прибрати нагадування',
	'10 minutes': '10 хвилин',
	'1 hour (snooze)': '1 година',
	Reminder: 'Нагадування',
	'Never (repeat)': 'Ніколи',
	'Every day': 'Щодня',
	'Every week': 'Щотижня',
	'Every month': 'Щомісяця',
	'Default · {sound}': 'Типовий · {sound}',
	'Remove (reminder)': 'Прибрати',
	'Pick a time in the future.': 'Вибери час у майбутньому.',
	'Tomorrow {time}': 'Завтра {time}',
	'Yesterday {time}': 'Учора {time}',
	'{date}, {time}': '{date}, {time}',
	'Every day {time}': 'Щодня {time}',
	'Weekdays {time}': 'У будні {time}',
	'Every {weekday} {time}': 'Щотижня, {weekday} {time}',
	'Every month, {day} {time}': 'Щомісяця, {day} {time}',
	'Due · {time}': 'Пора · {time}',
	'Reminder set · {when}': 'Нагадування · {when}',
	'Next · {when}': 'Далі · {when}',
	'Snoozed · {when}': 'Відкладено · {when}',
	'Snooze · 10 min': 'Відкласти · 10 хв',
	'Reminder (sound)': 'Нагадування',
	'Reminder (event)': 'Нагадування',
	'A to-do’s reminder went off.': 'Настав час нагадування справи.',
	'The to-do is gone.': 'Справи вже немає.',
	// spec/todo-and-slack-inbox#todo-event: a reminder that waits for something to happen.
	'the PR': 'PR',
	'Task completed (reminder)': 'задачу завершено',
	'Task is gone (reminder)': 'задачі вже немає',
	'{pr} merged (reminder)': '{pr} злито',
	'{pr} closed (reminder)': '{pr} закрито',
	'CI failed · {pr}': 'CI впав · {pr}',
	'When the task is completed': 'Коли завершиться задача',
	'When {pr} is merged': 'Коли зіллють {pr}',
	'When CI fails · {pr}': 'Коли впаде CI · {pr}',
	'At a time': 'За часом',
	'On an event': 'За подією',
	'A PR is merged': 'PR злито',
	'A task is completed': 'Задачу завершено',
	'CI fails': 'Впав CI',
	'Task or PR': 'Задача або PR',
	'Choose (reminder)': 'Вибери',
	'No open tasks': 'Відкритих задач немає',
	'No open tasks or PRs': 'Відкритих задач і PR немає',
	'Open pull requests': 'Відкриті PR',
	// spec/todo-and-slack-inbox#todo-today
	'Overdue (to-dos)': 'Настав час',
	'Next 7 days': 'Наступні 7 днів',
	'Waiting for an event': 'Чекають на подію',
	'Nothing for today': 'На сьогодні нічого немає',
	'To-dos with a reminder are shown here.': 'Тут зʼявляються справи з нагадуваннями.',
	'Due to-dos': 'Справи, яким настав час',
	// spec/todo-and-slack-inbox#todo-when
	'Reminder · {when}': 'Нагадування · {when}',
	'Leave the time in the text': 'Залишити час у тексті',
	// spec/todo-and-slack-inbox#todo-task, spec/todo-and-slack-inbox#todo-offer
	'Done by agent': 'Зроблено агентом',
	// spec/todo-and-slack-inbox#todo-take, spec/todo-and-slack-inbox#todo-progress
	'Take on': 'Взяти в роботу',
	'Take the list on': 'Взяти список у роботу',
	'The coordinator splits the list into tasks and shows them to you first':
		'Координатор розділить список на задачі й спершу покаже їх тобі',
	'Take on the to-do list «{name}»': 'Взяти в роботу список справ «{name}»',
	'Take on the to-do «{title}» from the list «{name}»':
		'Взяти в роботу справу «{title}» зі списку «{name}»',
	'Ready, the rest is in progress': 'Готово, решта в роботі',
	'PR closed, the to-do stays open': 'PR закрито, справа лишилась відкритою',
	'Open PR #{n}': 'Відкрити PR #{n}',
	'To-do lists': 'Списки справ',
	'To-dos of the task': 'Справи',
	'{n} of {total} ready': '{n} з {total} готові',
	'Ready (to-do)': 'Готово',
	// spec/coordinator#propose-list
	'Left for you': 'Лишаються тобі',
	'Change where the to-do goes': 'Змінити, куди піде справа',
	'Now in the task «{title}»': 'Зараз у задачі «{title}»',
	'Now left for you': 'Зараз лишається тобі',
	'As a separate task': 'Окремою задачею',
	'Its own agent and its own PR': 'Свій агент і свій PR',
	'Move to a task': 'Перенести до задачі',
	'Leave it to me': 'Лишити мені',
	'The to-do stays in Todo without a task': 'Справа залишиться в Todo без задачі',
	'Marking a to-do ready': 'Позначає справу готовою',
	'Marked a to-do ready': 'Позначив справу готовою',
	'Could not mark the to-do ready': 'Справу не позначено готовою',
	'Could not link the task to the to-do.': 'Не вдалося повʼязати задачу зі справою.',
	'Added to Todo': 'Додано в Todo',
	'Suggesting a to-do': 'Пропонує справу',
	'Suggested a to-do': 'Запропонував справу',
	'Could not suggest the to-do': 'Справу не запропоновано',
	'Setting a reminder': 'Ставлю нагадування',
	'Set a reminder': 'Поставив нагадування',
	'Could not set the reminder': 'Не вдалося поставити нагадування',
	// spec/bots: the Bots section, the bot panel, the New bot sheet and the templates.
	Bots: 'Боти',
	Idle: 'Без роботи',
	'This Slack app is connected to {bot}.': 'Цей застосунок Slack уже підключено до бота {bot}.',
	'Test message from {bot}.': 'Тестове повідомлення від бота {bot}.',
	'{bot} is read-only.': '{bot} має доступ лише для читання.',
	'Send a direct message to {person}?': 'Надіслати особисте повідомлення для {person}?',
	'Only people in {bot}’s Slack access list can ask.':
		'Писати можуть лише люди зі списку доступу до Slack бота {bot}.',
	'Copy the Bot User OAuth Token (xoxb-…).': 'Скопіюй Bot User OAuth Token (xoxb-…).',
	'Copy the app-level token (xapp-…).': 'Скопіюй токен застосунку (xapp-…).',
	'Checking the token': 'Перевірка токена',
	'Slack setup unfinished': 'Налаштування Slack не завершено',
	'Slack handle': 'Імʼя в Slack',
	'Slack workspace': 'Робочий простір Slack',
	Offline: 'Не в мережі',
	'Access lost': 'Доступ втрачено',
	'Disconnect Slack': 'Відключити Slack',
	'Continue setup': 'Продовжити налаштування',
	'You · Owner': 'Ти · Власник',
	'Slack refused the token.': 'Slack не прийняв токен.',
	'The app needs additional permissions.': 'Застосунку потрібні додаткові дозволи.',
	'This token belongs to another Slack app.': 'Цей токен належить іншому застосунку Slack.',
	'This token belongs to another workspace.': 'Цей токен належить іншому робочому простору.',
	'Slack is unreachable.': 'Slack недоступний.',
	'Slack could not verify this member ID.': 'Slack не зміг підтвердити цей member ID.',
	'Create the Slack app': 'Створити застосунок Slack',
	'Install it in your workspace': 'Встановити в робочому просторі',
	'Connect the bot token': 'Підключити токен бота',
	'Connect the app-level token': 'Підключити токен застосунку',
	'Verify your Slack account': 'Підтвердити свій акаунт Slack',
	'Slack app for {bot}': 'Застосунок Slack для бота {bot}',
	'Slack connected': 'Slack підключено',
	'Send test message': 'Надіслати тестове повідомлення',
	'Send a test message to {member}?': 'Надіслати тестове повідомлення для {member}?',
	'Test message sent.': 'Тестове повідомлення надіслано.',
	'In OAuth & Permissions, choose Install to Workspace, then Allow.':
		'В OAuth & Permissions вибери Install to Workspace, потім Allow.',
	'Profile ▸ ⋯ ▸ Copy member ID': 'Профіль ▸ ⋯ ▸ Copy member ID',
	'Slack is off.': 'Slack вимкнено.',
	'Waiting for workspace approval': 'Очікування дозволу адміністратора',
	'Set up later': 'Налаштувати пізніше',
	'Create in Slack': 'Створити в Slack',
	Installed: 'Встановлено',
	'Paste and connect': 'Вставити й підключити',
	'Verify account': 'Підтвердити акаунт',
	'Slack access': 'Доступ до Slack',
	'Brigadir’s Slack access': 'Доступ до Slack Бригадира',
	Shared: 'Спільна',
	'Shared with all bots': 'Спільна для всіх ботів',
	'{bot} only': 'Тільки для {bot}',
	'Share with all bots': 'Поділитися з усіма ботами',
	'Conflicts with a shared fact': 'Суперечить спільному факту',
	'Keep this fact': 'Лишити цей факт',
	'Keep the other fact': 'Лишити інший факт',
	'View all': 'Переглянути все',
	'Replied in chat': 'Відповів у чаті',
	'Started a task': 'Запустив задачу',
	'Posted a message': 'Опублікував повідомлення',
	'Requests handed off': 'Передані запити',
	'Check completed': 'Перевірку завершено',
	'Task proposal': 'Пропозиція задачі',
	'Bot paused': 'Бота призупинено',
	'Resume the bot to send a message. Running tasks continue.':
		'Віднови бота, щоб надіслати повідомлення. Запущені задачі тривають.',
	'Could not answer the request.': 'Не вдалося відповісти на запит.',
	'Could not load memory.': 'Не вдалося завантажити памʼять.',
	'Could not load bots.': 'Не вдалося завантажити ботів.',
	Triggers: 'Тригери',
	'All bots': 'Усі боти',
	'New bot': 'Новий бот',
	'Filter bots and chats': 'Фільтр ботів і чатів',
	'Collapse bot': 'Згорнути бота',
	'Expand bot': 'Розгорнути бота',
	'No chats yet': 'Чатів ще немає',
	'Show more': 'Показати більше',
	'Bot icon': 'Іконка бота',
	'Bot settings': 'Налаштування бота',
	'Pause bot': 'Призупинити бота',
	'Resume bot': 'Відновити бота',
	'Delete bot': 'Видалити бота',
	'Duplicate bot': 'Дублювати бота',
	'Delete {bot}?': 'Видалити {bot}?',
	'{bot}’s chats, private memory and triggers will be deleted. Existing tasks and shared memory will stay. The Slack app will remain in your workspace.':
		'Чати, власна памʼять і тригери {bot} буде видалено. Наявні задачі й спільна памʼять залишаться. Застосунок Slack лишиться у твоєму робочому просторі.',
	'Could not change the bot.': 'Не вдалося змінити бота.',
	'Could not create the bot.': 'Не вдалося створити бота.',
	'Could not delete the bot.': 'Не вдалося видалити бота.',
	'Ask {bot}': 'Запитай {bot}',
	'Bot panel': 'Панель бота',
	'Panel width': 'Ширина панелі',
	'Recent activity': 'Нещодавно',
	'Show all {n}': 'Показати всі {n}',
	'No triggers yet': 'Тригерів ще немає',
	'Nothing needs you': 'Нічого не чекає на тебе',
	'Bot management': 'Керування ботом',
	'Brigadir is the main bot: it cannot be deleted.':
		'Бригадир — головний бот: його не можна видалити.',
	'Let {bot} do more?': 'Дозволити {bot} більше?',
	'{bot} will read {project} and start tasks there.':
		'{bot} читатиме {project} і запускатиме там задачі.',
	'Add project': 'Додати проєкт',
	'Slack app': 'Застосунок Slack',
	'Through Brigadir': 'Через Бригадира',
	'Own Slack app': 'Власний застосунок Slack',
	Permissions: 'Дозволи',
	'Can start tasks': 'Може запускати задачі',
	'Can post to Slack without asking': 'Може писати в Slack без запиту',
	'Answers questions and suggests work.': 'Відповідає на запитання й пропонує роботу.',
	'Starts tasks in its projects. Asks before posting to Slack.':
		'Запускає задачі у своїх проєктах. Питає, перш ніж писати в Slack.',
	'Starts tasks and posts to its Slack channels.': 'Запускає задачі й пише у свої канали Slack.',
	'Needs Can start tasks': 'Потрібен дозвіл «Може запускати задачі»',
	'{bot} is read-only: it answers questions and suggests work.':
		'{bot} лише читає: відповідає на запитання й пропонує роботу.',
	'Bot name': 'Назва бота',
	'Bot options': 'Параметри бота',
	Template: 'Шаблон',
	Change: 'Змінити',
	'Choose projects': 'Вибрати проєкти',
	'Create bot': 'Створити бота',
	'Replace your instructions?': 'Замінити твої інструкції?',
	'The {template} template has its own instructions.': 'Шаблон «{template}» має власні інструкції.',
	'People reach the bot by asking Brigadir in Slack.':
		'До бота звертаються через Бригадира в Slack.',
	'The bot gets its own Slack app: its first chat walks you through it.':
		'Бот отримає власний застосунок Slack: перший чат проведе крізь налаштування.',
	'People reach {bot} by asking Brigadir in Slack.':
		'До {bot} звертаються через Бригадира в Slack.',
	'{bot} gets its own Slack app: its first chat walks you through it.':
		'{bot} отримає власний застосунок Slack: перший чат проведе крізь налаштування.',
	Blank: 'Порожній',
	'Your own instructions': 'Твої власні інструкції',
	'PR reviewer': 'Рев’юер PR',
	'Reviews PRs, follows fixes, says when a PR is ready':
		'Рев’юїть PR, стежить за виправленнями, каже, коли PR готовий',
	'PR reviewer instructions':
		'Рев’юїть пул-реквести, стежить за виправленнями й каже тобі, коли вони готові.\n\nЗапускає задачу рев’ю, коли хтось просить твого рев’ю або коли PR із задачі Бригадира відкривається чи стає готовим до рев’ю. Передає знахідки агентові початкової задачі, готує коментарі для інших авторів і перевіряє нові коміти. Зберігає чернетки; готові PR додає в «Чекає на тебе».',
	'Requested from you · Start a task': 'Запит на тебе · Запустити задачу',
	'PR opened': 'PR відкрито',
	'From Brigadir tasks · Start a task': 'Із задач Бригадира · Запустити задачу',
	'PR ready for review': 'PR готовий до рев’ю',
	'CI watcher': 'Стеження за CI',
	'Explains CI failures: flaky or caused by a change':
		'Пояснює падіння CI: нестабільний тест чи наслідок зміни',
	'CI watcher instructions':
		'Пояснює падіння CI у твоїх проєктах.\n\nКоли перевірка падає, дивиться журнал і останні зміни й каже, чи це нестабільний тест, чи падіння через зміну, і що з цим робити. Раз на будній день підсумовує стан CI.',
	'Your projects · Reply in chat': 'Твої проєкти · Відповісти в чаті',
	'CI digest': 'Підсумок CI',
	'Daily standup': 'Щоденний стендап',
	'A morning summary of tasks, PRs and CI': 'Ранковий підсумок задач, PR і CI',
	'Daily standup instructions':
		'Щоранку підсумовує, що сталося від учора: завершені й заблоковані задачі, PR, що чекають на рев’ю, і стан CI. Коротко, по проєктах.',
	'Morning summary': 'Ранковий підсумок',
	'Release notes': 'Нотатки до релізу',
	'Drafts release notes from merged PRs': 'Готує чернетку нотаток до релізу зі злитих PR',
	'Release notes instructions':
		'Готує чернетку нотаток до релізу зі злитих PR: що нового, що виправлено, що змінилося для людей. Пише просто, без внутрішніх подробиць.',
	'Release notes draft': 'Чернетка нотаток до релізу',
	'Docs upkeep': 'Догляд за документацією',
	'Finds docs that need an update after merges':
		'Знаходить документацію, яку треба оновити після злиттів',
	'Docs upkeep instructions':
		'Після злиття PR перевіряє, чи документація ще відповідає коду, і пропонує задачу на оновлення, коли щось застаріло.',
	'Your projects · Start a task': 'Твої проєкти · Запустити задачу',
	'Weekly docs check': 'Щотижнева перевірка документації',
	'Mondays at 10:00 · Reply in chat': 'Понеділки о 10:00 · Відповісти в чаті',
	'Notion triage': 'Розбір Notion',
	'Sorts new Notion tasks by project and priority':
		'Розкладає нові задачі Notion за проєктами й пріоритетом',
	'Notion triage instructions':
		'Розбирає нові задачі в Notion: визначає проєкт і пріоритет, питає, коли не певен, і каже, що з цього можна взяти в роботу.',
	'A database · Reply in chat': 'База даних · Відповісти в чаті',
	'Assigned to {bot}': 'Призначено {bot}',
	'What can you do?': 'Що ти вмієш?',
	'Which PRs are waiting for me?': 'Які PR чекають на мене?',
	'What is left on my open PRs?': 'Що лишилося в моїх відкритих PR?',
	'Suggest a trigger for review requests': 'Запропонуй тригер для запитів на рев’ю',
	'Why did CI fail last time?': 'Чому CI впав минулого разу?',
	'Which tests are flaky?': 'Які тести нестабільні?',
	'Suggest a trigger for CI failures': 'Запропонуй тригер для падінь CI',
	'What happened yesterday?': 'Що сталося вчора?',
	'What is blocked right now?': 'Що зараз заблоковано?',
	'Suggest a morning schedule': 'Запропонуй ранковий розклад',
	'Draft release notes for this week': 'Підготуй нотатки до релізу за цей тиждень',
	'What was merged since the last release?': 'Що злили від останнього релізу?',
	'Suggest a weekly schedule': 'Запропонуй щотижневий розклад',
	'Which docs need an update?': 'Яку документацію треба оновити?',
	'Suggest a trigger for merged PRs': 'Запропонуй тригер для злитих PR',
	'Which new tasks need a project?': 'Яким новим задачам потрібен проєкт?',
	'What is assigned to me?': 'Що призначено мені?',
	'Suggest a trigger for new pages': 'Запропонуй тригер для нових сторінок',
} as const;
export type MessageKey = keyof typeof uk;
export type Locale = 'en' | 'uk';
export function selectLocale(locale: string): Locale {
	return locale.toLowerCase().startsWith('uk') ? 'uk' : 'en';
}
/** spec/chat#images: a pasted image is named by its kind in the interface language; older attachments stored the name already translated. */
const pastedImageNames: ReadonlySet<string> = new Set(['Pasted image', uk['Pasted image']]);
export function attachmentLabel(
	locale: Locale,
	item: { kind: 'text' | 'image'; name: string }
): string {
	return item.kind === 'image' && pastedImageNames.has(item.name)
		? t(locale, 'Pasted image')
		: item.name;
}
/** Keys whose English text is shared with another key of a different Ukrainian word. */
const english: Partial<Record<MessageKey, string>> = {
	'the task «{title}»': 'the task “{title}”',
	'merged (PR row)': 'merged',
	'closed (PR row)': 'closed',
	'Edit (action)': 'Edit',
	'Start task (action)': 'Start task',
	'Working (action)': 'Working',
	'Starting (action)': 'Starting',
	'Reply (action)': 'Reply',
	'Write to the agent (action)': 'Write to the agent',
	'Archive (action)': 'Archive',
	'Discard changes (action)': 'Discard changes',
	'Commit (action)': 'Commit',
	'Resolve (action)': 'Resolve',
	'Resolve conflicts (action)': 'Resolve conflicts',
	'{n} scheduled runs were missed. (few)': '{n} scheduled runs were missed.',
	'{n} scheduled runs were missed. (many)': '{n} scheduled runs were missed.',
	'PR reviewer instructions':
		"Reviews pull requests, follows fixes and tells you when they're ready.\n\nStarts a review task when someone requests your review or a PR from a Brigadir task opens or becomes ready for review. Hands findings to the original task's agent, prepares comments for other authors and checks new commits. Saves drafts; adds ready PRs to Needs you.",
	'CI watcher instructions':
		'Explains CI failures in your projects.\n\nWhen a check fails, reads the log and the latest changes and says whether the test is flaky or the failure comes from a change, and what to do about it. Sums up CI once every weekday.',
	'Daily standup instructions':
		'Every morning sums up what happened since yesterday: tasks done and blocked, PRs waiting for review and the state of CI. Short, by project.',
	'Release notes instructions':
		'Drafts release notes from merged PRs: what is new, what is fixed, what changed for people. Writes plainly, without internal details.',
	'Docs upkeep instructions':
		'After a PR is merged, checks whether the docs still match the code and suggests a task to update them when something is out of date.',
	'Notion triage instructions':
		'Sorts new tasks in Notion: picks the project and priority, asks when unsure, and says what of it can be taken into work.',
	'Tasks (archive view)': 'Tasks',
	'Branches (archive view)': 'Branches',
	'Worktrees (archive view)': 'Worktrees',
	'Merged (branches)': 'Merged',
	'Not merged (branches)': 'Not merged',
	'merged (branch)': 'merged',
	'open task (key hint)': 'open task',
	'remove (key hint)': 'remove',
	'detached (worktree)': 'detached',
	'Muted (microphone)': 'Muted',
	'End (voice)': 'End',
	'Off (autonomy)': 'Off',
	'Ask (stop list)': 'Ask',
	'Light (autonomy)': 'Light',
	'Medium (autonomy)': 'Medium',
	'Full (autonomy)': 'Full',
	'Custom (autonomy)': 'Custom',
	'you allowed it': 'with your permission',
	'Memory is low. New devices are off.': 'Low memory. New devices cannot start.',
	'How many simulators run at once.': 'Maximum concurrent simulators.',
	'Toggle done': 'Toggle completion',
	'Ask Brigadir: «{query}»': 'Ask Brigadir: “{query}”',
	'Ask the coordinator of {project}: «{query}»': 'Ask the coordinator of {project}: “{query}”',
	'Goes to the Keychain, not to the agent.':
		'Stored in the system key store. The agent never receives the value.',
	'Got a token': 'Token saved',
	'Asking a task': 'Asking the task’s agent',
	'Asked a task': 'Asked the task’s agent',
	'Could not ask the task': 'Could not ask the task’s agent',
	'The review left findings open; your call.':
		'Review findings remain open. Your decision is needed.',
	'Telling you a screen is ready': 'Reporting a ready screen',
	'Told you a screen is ready': 'Reported a ready screen',
	'Could not tell you about the screen': 'Could not report the ready screen',
	'At the limit the run stops and the agent reports.':
		'At the time limit, the run stops. The agent prepares a report.',
	'Goes to the agent as a role for a subagent: the agent starts one when you ask.':
		'A subagent role. The agent starts the subagent when you ask.',
	'Goes to the agent as a task summary: state, branch, requests and changes.':
		'Task summary for the agent: state, branch, requests and changes.',
	'Goes to Brigadir as the project: its name and folder.':
		'Sends Brigadir the project’s name and folder.',
	'Goes to the agent as the text of these lines.': 'Sends the text of these lines to the agent.',
	'Goes to the agent as a path: the agent reads the file itself.':
		'Sends the file path. The agent reads the file.',
	'Goes to the agent as a path: the agent reads the folder itself.':
		'Sends the folder path. The agent reads the folder.',
	'Goes to the agent as text.': 'Sends text to the agent.',
	'Move to Keychain': 'Move to key store',
	'Token in Keychain': 'Token in key store',
	'No token in Keychain, in SLACK_CI_BOT_TOKEN or in a project’s .env.local.':
		'No token in the key store, SLACK_CI_BOT_TOKEN or the project’s .env.local.',

	'Who reviews': 'Who',
	'PR merged (event)': 'PR merged',
	'Repeat (schedule)': 'Repeat',
	'From (branch)': 'From',
	'⌘↩ starts the task. Files and images can be pasted or dragged in.':
		'{shortcut} starts the task. Files and images can be pasted or dragged in.',
	'Schedule (verb)': 'Schedule',
	'Repeat (field)': 'Repeat',
	'No runs (schedule)': 'No runs',
	'Ask (missed)': 'Ask',
	'Now (when)': 'Now',
	'min (budget)': 'min',
	'Small (class)': 'Small',
	'Medium (class)': 'Medium',
	'Large (class)': 'Large',
	'files (limit)': 'files',
	'lines (limit)': 'lines',
	'min (limit)': 'min',
	'Only failed runs (video)': 'Only when a run fails',
	'Always (video)': 'Always',
	'Never (video)': 'Never',
	'failed (step)': 'failed',
	'unchecked (step)': 'unchecked',
	'Resume (schedule)': 'Resume',
	'Running now (schedule)': 'Running now',
	'Scheduled (group)': 'Scheduled',
	'When (schedule)': 'When',
	'next run (fact)': 'next run',
	// spec/notifications-slack-notes-and-schedules#notification-center: the notification center's own words beside keys of other meanings.
	'Clear (notices)': 'Clear',
	'Dismiss (notice)': 'Dismiss',
	'Answer (notice)': 'Answer',
	// spec/settings-modules-and-onboarding#module-settings-popup: remote access settings live in Settings ▸ Modules ▸ Remote access, so the English text differs from the key.
	'On {machine}: Settings ▸ Remote ▸ Add a device, then enter the code it shows.':
		'On {machine}: Settings ▸ Modules ▸ Remote access ▸ Add device, then enter the code it shows.',
	'On the working machine: Settings ▸ Remote ▸ **Add device** shows the code.':
		'On the working machine: Settings ▸ Modules ▸ Remote access ▸ **Add device** shows the code.',
	'The code is shown on **{machine}**: Settings ▸ Remote ▸ Add device. Valid for 5 min.':
		'The code is shown on **{machine}**: Settings ▸ Modules ▸ Remote access ▸ Add device. Valid for 5 min.',
	'Add devices in Settings ▸ Remote.': 'Add devices in Settings ▸ Modules ▸ Remote access.',
	'The code is shown on {machine}: Settings ▸ Remote ▸ Add device. It lasts 5 min.':
		'The code is shown on {machine}: Settings ▸ Modules ▸ Remote access ▸ Add device. It lasts 5 min.',
	'The passkey of this phone can be revoked on {machine} in Settings ▸ Remote.':
		'The passkey of this phone can be revoked on {machine} in Settings ▸ Modules ▸ Remote access.',
	'Compact (conversation)': 'Compact',
	'Done (step)': 'Done',
	'Pull requests (module)': 'Pull requests',
	'Choose (folder)': 'Choose',
	'today (folder)': 'today',
	'yesterday (folder)': 'yesterday',
	'a month (folder)': 'a month',
	'Folder up': 'Up',
	'Pull requests (segment)': 'Pull requests',
	'PR (segment)': 'PR',
	'All (PRs)': 'All',
	'Done (PRs)': 'Done',
	'Hand to the agent (conflict)': 'Hand to the agent',
	'Resolve (conflict)': 'Resolve',
	'Notifications (toasts)': 'Notifications',
	'new (file)': 'new',
	'unavailable (repo)': 'unavailable',
	'Light weight': 'Light',
	'Completed task': 'Completed',
	'Archive (noun)': 'Archive',
	'All (archive)': 'All',
	'All (conversations)': 'All',
	'Auto (archive)': 'Auto',
	'auto (archive)': 'auto',
	'Select (archive)': 'select',
	'open (archive)': 'open',
	'All mentions': 'All',
	'next tab': 'next',
	'skill (kind)': 'skill',
	'slash command (kind)': 'slash command',
	'MCP tool (kind)': 'MCP tool',
	'No task is open: searching the main tree of': 'Searching the main tree of',
	'Type to search the text of the files': 'Search file contents',
	'searching the text': 'searching text',
	'read only': 'read-only',
	'What this agent does differently from the template. In English.':
		'Additional instructions, in English.',
	'Has subordinates: it gets the foreman tools in its zone: split, delegate, read reports and diffs, accept. It writes no code itself. Remove the subordinates and the template comes back.':
		'Manages subordinates in its zone. Writes no code. Without subordinates, uses the original template.',
	'checks directly, up to 2 rounds, then up': 'up to 2 review rounds, then escalation to the lead',
	'A branch deeper than two levels. Each level is one more relay and one more context.':
		'More than two levels. Each level adds a context handoff.',
	'Instructions here add to the briefing, they do not replace it.': 'Add to the briefing.',
	'writes no code · read_report · read_diff · submit_review · approve on the agents it checks':
		'Reads reports and changes, submits reviews, and approves work. Writes no code.',
	'in English: who you are, not what to do': 'Agent role, in English',
	'{agent} is a reviewer and takes no part of the code.':
		'{agent} reviews code and takes no plan parts.',
	'Part {n}: differences with the crew. Start waits for a fix.':
		'Part {n} does not match the crew. Fix before starting.',
	'Parts {n}: differences with the crew. Start waits for a fix.':
		'Parts {n} do not match the crew. Fix before starting.',
	'The foreman did not answer in five minutes. You can answer for it.':
		'No foreman response in 5 minutes. You can answer instead.',
	'Workers working now': 'Active workers',
	'Queued messages will resume after the reset.': 'Queued messages resume after the limit resets.',
	'Agents in work': 'Active agents',
	'No live agents': 'No active agents',
	'Some agents could not be read.': 'Could not load some agent data.',
	'Kill process': 'Force quit process',
	'Stop the turn; keep the session alive.': 'Stops the turn without ending the session.',
	'Live sessions across all projects': 'Active sessions across all projects',
	'Open Recent': 'Recent projects',
	'Clear Recent': 'Clear recent projects',
	'Add the answer to the project instructions so future tasks can use it.':
		'Add the answer to the instructions for future tasks.',
	'An agent writes this text using your subscription. You can edit it before adding.':
		'Uses your subscription.',
	'Refresh the preview': 'Refresh preview',
	'The agent did not return an addition.': 'The agent returned no addition.',
	'Mac sleep': 'Keep awake',
	'Keep the Mac awake while agents work': 'Keep the computer awake while agents work',
	'The display still sleeps; closing a laptop lid still puts the Mac to sleep.':
		'The display can turn off. Lid-close sleep follows system settings.',
	'Now working: {count} — the Mac stays awake.': 'Working: {count}',
	'Generate the title and description': 'Generate title and description',
	'The description could not be generated. You can edit it and create the PR.':
		'Could not generate the description. Enter it manually and create the PR.',
	Writable: 'Read and write',
	'file, agent or someone from the crew': 'file, agent, or crew member',
	'Commands appear once the agent starts': 'Commands appear after the agent starts',
	'Works only as the first word of the message.': 'Only at the start of a message.',
	'Preliminary list: the agent has not started': 'Preliminary list. Agent not started.',
	"The task's copy of the repos will be removed. Branches and commits stay, and the next start prepares a new worktree.":
		'Removes the task’s repo copies. Branches and commits stay. The next start creates worktrees.',
	'A repo found after setup comes in read-only.': 'Repos found after setup are read-only.',
	'Repo locks could not be read.': 'Could not check repo locks.',
	'It took the lock {minutes} min ago.': 'Locked {minutes} min ago.',
	'Waiting for the lock': 'Waiting for the repo',
	'The task works in its own copy of every repo and takes no locks. Preparation takes longer, because each repository gets a branch and the setup command runs.':
		'Separate repo copies without locks. Branch creation and setup commands take extra time.',
	'The task waits and starts by itself when the lock is free. If the task that holds the lock dies, the queue notices within 3 seconds.':
		'Starts when the repo is free. Detects the other task’s failure within 3 seconds.',
	'Both tasks write to one repo. The diff of this task will show the changes of the other one, and the other way round. While this lasts, the repo is marked contended and both diffs carry a warning.':
		'Both tasks write to one repo. Their changes mix; both show a warning.',
	'The tasks write to one repo without isolation. Each diff also shows the others’ changes.':
		'Tasks share one repo without isolation. Each diff includes all tasks’ changes.',
	'Opened because another task writes to this repo.':
		'Opened automatically because another task writes to this repo.',
	'Opens by itself when another task joins the repo.':
		'Opens when another task starts writing to the repo.',
	'Launch settings are saved for this project.': 'Saves launch settings for this project.',
	'Next agent needing you': 'Next agent awaiting input',
	'Previous agent needing you': 'Previous agent awaiting input',
	'No fonts match': 'No matching fonts',
	'This font is unavailable. Using the system font.': 'Font unavailable. Using the system font.',
	'This font is unavailable. Using system mono.':
		'Font unavailable. Using the system monospace font.',
	'Compact toolbar. Hover over an icon to see its name.': 'Button names on hover.',
	'Names beside surface icons. Labels collapse in narrow windows.': 'Hidden in narrow windows.',
	'The language will change after restart.': 'Language changes require a restart.',
	'Continue the saved agent session in the terminal.':
		'Continue the saved session in the terminal.',
	'Start the agent to work on this task in the terminal.': 'Start the agent in the task terminal.',
	'This file was edited by you. There is no agent turn.': 'Your edit. No agent turn.',
	'These lines were edited by you. There is no agent turn.': 'Your edits. No agent turn.',
	'The review changed. Cancel and check the comments before deleting.':
		'The review changed. Cancel deletion and check the comments.',
	'Select lines in the editor or diff to add a comment.':
		'Select code in the editor or diff to comment.',
	'Select lines again to attach this draft.': 'Select code again to attach this draft.',
	'The files could not be attached. Check the attachment limits.':
		'Could not attach the files. Check attachment limits.',
	'Up to 10 files, 8 MB together; images up to 4 MB':
		'Up to 10 files, 8 MB total. Images up to 4 MB.',
	'The image could not be attached. Check the attachment limits.':
		'Could not attach the image. Check attachment limits.',
	'Up to 10 files, 8 MB total; images up to 4 MB.':
		'Up to 10 files, 8 MB total. Images up to 4 MB.',
	'The agent sees it at its next step': 'Sent at the agent’s next step',
	'Waits until the agent finishes': 'Sent after the turn ends',
	'Arrives after you answer the request': 'Sent after you answer the request',
	'Filter the tree': 'Filter files',
	'You can give a task to one agent or to a crew. The foreman divides the task between the agents and accepts their work.':
		'One agent or a crew.',
	'One crew can use agents from different providers. Set the model and effort in Settings ▸ Templates.':
		'Agents from different providers in one crew.',
	'To use a crew, press ⌘N and select Foreman. You make your own crew in the crew editor.':
		'Select Foreman in a new task.',
	'One agent will work. You can see it in the chat.': 'One agent in the chat.',
	'Both agents are ready. The chat shows the default one.': 'Both agents are ready.',
	'Show the intro again': 'Repeat setup',
	'Choose a keymap and change any shortcut. You see conflicts at once.':
		'Keymap, shortcut editing, and conflict checks.',
	'Brigadir runs agents through their CLIs and works only with your subscription. API keys are not supported.':
		'Agents use their CLI subscriptions. API keys are unsupported.',
	'Checking git and GitHub CLI': 'Checking Git and GitHub CLI',
	'Choose a folder with code. Brigadir finds every git repository inside it.':
		'Choose a code folder to find repos.',
	'Choose how you follow your tasks.': 'Task board or list.',
	'Code font and colors. The diff uses the same theme.':
		'Code font and colors in the editor and diff.',
	'Completion, go to definition, problems. About 0.45 GB of memory for each project.':
		'Code completion, definitions, and diagnostics. About 0.45 GB per project.',
	'Git is ready. You can install GitHub CLI later.': 'Git is ready.',
	Intro: 'Initial setup',
	'Look at the window: it changes as you choose.': 'Theme, accent, text size, and layout.',
	'Looking for agents on this Mac': 'Finding agents',
	'No banners. A task that waits for you glows in the sidebar.':
		'No banners. Tasks awaiting input are marked in the sidebar.',
	'Not found. You need it for pull requests and checks.': 'Not found. Required for PRs and checks.',
	'Not requested yet. macOS asks one time.': 'Permission not requested yet.',
	'Notifications are allowed': 'Notifications allowed',
	'The agent works in the project folder. You can change this for each task.':
		'Works in the project folder.',
	'The diff shows all that the agent changed since the task started.':
		'All changes since task start.',
	'The diff shows only uncommitted changes, as git status does.': 'Uncommitted changes.',
	'The project Prettier. If there is none, the language server.':
		'Project Prettier, or the language server if Prettier is unavailable.',
	'The repositories appear in the sidebar on the left.': 'Discovered repos in the sidebar.',
	'There is no agent. You need at least one.': 'At least one agent is required.',
	'You need an agent to continue. Install Claude Code or Codex, then check again.':
		'Install Claude Code or Codex, then check again.',
	Looking: 'Searching',
	'Not found on this Mac': 'Not found on this computer',
	'Find in view': 'Find in current panel',
	'Reveal in Finder': 'Show in file manager',
	'Select node': 'Select element',
	'Show diff': 'Show changes',
	'Disk and buffer': 'Disk file and unsaved edits',
	'replaced $ matches': 'Replaced $ matches',
	'A stray carriage return (CR) in this line': 'Stray CR character on this line',
	'The files return when the task continues and its worktree is created again.':
		'Resuming the task recreates its worktree and files.',
	'What is wrong with these lines?': 'Comment on the selected code',
	'{n} selected': 'Selected: {n}',
	'No task is selected.': 'No task selected.',
	'Checkbox and radio': 'Checkboxes and radio buttons',
	'Controls only; no workspace data is changed.': 'Control examples. Project data is unchanged.',
	'macOS permission': 'System permission',
	'Brigadir notifications are turned off in macOS.':
		'Brigadir notifications are off in system settings.',
	'Notifications are turned off in macOS': 'Notifications are off in system settings',
	'Brigadir does not show notifications.': 'Notifications are off.',
	'Quiet while I am viewing the task': 'Mute the task being viewed',
	'The agent is waiting for your permission.': 'The agent is waiting for permission.',
	'Max concurrent': 'Concurrent agents',
	'Waiting for a free agent slot.': 'Waiting for a free slot.',
	'Agent options are available after the first launch.':
		'Agent options appear after the first launch.',
	'Set aside for later': 'Deferred tasks',
	'Drop here and the agent starts': 'Drop to start',
	'Drop here what you have accepted': 'Accepted tasks',
	'The merge did not resolve itself': 'Unresolved merge conflicts',
	'Resolve it myself': 'Resolve manually',
	'Conflict places open in the editor': 'Opens conflicts in the editor',
	'Let the agent resolve': 'Ask the agent to resolve',
	'A separate turn; you accept the result': 'Separate turn. You confirm the result.',
	'Conflict resolved': 'resolved',
	'Edit by hand': 'Edit manually',
	'Resolved by the agent': 'resolved by the agent',
	'Let the agent finish resolving': 'Ask the agent to finish',
	'Commit or stash the changes before merging.': 'Commit or stash changes before merging.',
	'Resolve every conflict place first.': 'Resolve all conflicts first.',
	'No conflict places are left.': 'All conflicts resolved.',
	'Conflict place': 'Conflict',
	'Ignored .env files go into a new worktree.': 'Copies ignored .env files into a new worktree.',
	'No commits with this file yet: Git does not track it.':
		'Git does not track this file yet. No commits.',
	'What changed since the task started.': 'Changes since task start.',
	'What is not committed yet, as in git status.': 'Uncommitted changes.',
	'As default': 'Default',
	'Nothing formats this file.': 'No formatter for this file.',
	'The PR did not open here. Opened in the browser.':
		'Could not open the PR in the app. Opened in the browser.',
	crashed: 'failed',
	'Stopped by you · the output stays until the tab is closed':
		'Stopped manually. Output stays until the tab closes.',
	'Reading PRs from GitHub': 'Loading PRs from GitHub',
	'Older closed PRs are on GitHub': 'Older closed PRs on GitHub',
	'Reading the PR from GitHub': 'Loading the PR from GitHub',
	'Reading runs from GitHub': 'Loading runs from GitHub',
	'Another review': 'New review',
	'Could not take the PR out of draft.': 'Could not mark the PR ready for review.',
	'Take the PR out of draft: GitHub asks the reviewers, and the PR can be merged':
		'Marks the PR ready and notifies reviewers. Merging depends on repo rules.',
	'{n} unresolved': 'Unresolved: {n}',
	'{n} will go': 'To merge: {n}',
	'GitHub did not merge the PR. The dialog stays open.': 'GitHub did not merge the PR.',
	'check failed': 'failed',
	'check running': 'running',
	'checks green': 'passed',
	'Downloading the PR branch from GitHub': 'Fetching the PR branch',
	'Reading the file changes': 'Loading file changes',
	'In the main tree, the branch stays': 'Main tree, without switching branches',
	'Branch {branch}, dependencies can be installed and run':
		'Branch {branch}. Dependencies can be installed and code run.',
	'The window stopped because of an error': 'Window error',
	'Agents and commands continue to run. When the window reloads, your tasks and chats stay in their places.':
		'Agents and commands keep running.',
	'Copy the details': 'Copy details',
	'The task window stopped because of an error': 'Task window error',
	'The board stopped because of an error': 'Board error',
	'The chat stopped because of an error': 'Chat error',
	'The document stopped because of an error': 'Document error',
	'The panel stopped because of an error': 'Panel error',
	'The console stopped because of an error': 'Console error',
	'The browser stopped because of an error': 'Browser error',
	'The simulator stopped because of an error': 'Simulator error',
	'The Brigadir window crashes again': 'Repeated Brigadir window crash',
	'The task could not be created.': 'Could not create the task.',
	'Starts once created · new branch': 'Starts immediately · new branch',
	'Goes to the backlog · new branch': 'Backlog · new branch',
	'Open in the sheet': 'Task options',
	'The folder could not be added.': 'Could not add the folder.',
	'reading only': 'read-only',
	'The person declined adding the folder.': 'declined',
	'The person declined the message.': 'declined',
	'Merge commit method': 'Merge commit',
	'The folder is already in the task.': 'already in the task',
	'Looking at your editor': 'Reading the editor',
	'Looked at your editor': 'Read the editor',
	'Looking at the PR': 'Reading the PR',
	'Looked at the PR': 'Read the PR',
	'is finished': 'finished',
	'The answer comes when the subagent finishes': 'Answer after the subagent finishes',
	'The subscription sign-in expired and did not renew, so the message did not reach the agent. After you sign in, Brigadir sends it again.':
		'Sign-in expired. Sign in again to resend automatically.',
	'The subscription sign-in expired and did not renew, so the agent did not start. After you sign in, it starts again.':
		'Sign-in expired. Sign in again to restart the agent automatically.',
	'Waiting for the sign-in in the browser': 'Waiting for browser sign-in',
	'The browser opened the {agent} sign-in page. Once you sign in, the message goes to the agent by itself.':
		'{agent} sign-in opened. The message sends automatically after sign-in.',
	'Sign-in was not finished: the page closed before the end of the sign-in.':
		'Sign-in incomplete. The page was closed.',
	'Signed in to {agent} · the message was sent again': 'Signed in to {agent}. Message resent.',
	'What do you want to know about these lines?': 'Question about the selected lines',
	'Undo the apply': 'Undo changes',
	'The lines changed after the answer. Ask again.': 'Lines changed after the answer. Ask again.',
	'The answer stays until the window closes.': 'Answer available until the window closes.',
	'«{title}» is completed': '“{title}” completed',
	'Archive hides the tasks and deletes nothing.':
		'Keeps tasks and history. Removes clean worktrees; preserves uncommitted changes.',
	'Archive hides the task and deletes nothing.':
		'Keeps the task and history. Removes its clean worktree; preserves uncommitted changes.',
	'Worktrees were already removed by the archive; nothing is lost':
		'Worktrees were removed during archiving.',
	'Worktrees with uncommitted changes are removed: {files}':
		'Uncommitted worktree changes will be lost: {files}',
	'The worktree is removed. Continuing the task creates it again from this branch.':
		'Worktree removed. Resuming recreates it from this branch.',
	'change snapshots are in place': 'change snapshots saved',
	'Goes to the archive today': 'Archives today',
	'Goes to the archive tomorrow': 'Archives tomorrow',
	'Only tasks you marked completed. Stopped and failed tasks stay in the sidebar.':
		'Only tasks marked completed.',
	'Completed tasks go to the archive after {days}': 'Completed tasks archive after {days}',
	'The task cannot go to the archive while its agent works.':
		'Cannot archive while the agent is working.',
	'Goes to the agent as text: the model id and the provider. The task model does not change.':
		'Task model stays unchanged.',
	'Opened because files changed in a read-only repo.':
		'Opened automatically because a read-only repo changed.',
	'Opens by itself when other files change there.': 'Opens when other files change in these repos.',
	'The task only reads these repos, but files in them changed during the turn.':
		'These repos are read-only for this task. Files changed during the turn.',
	'Opened because a repo of the task is unavailable.':
		'Opened automatically because a repo is unavailable.',
	'Opens by itself when another repo becomes unavailable.':
		'Opens when another repo becomes unavailable.',
	'Brigadir does not see these repos on disk. Their changes are not tracked until the folder comes back.':
		'Repos unavailable on disk. Change tracking resumes when access returns.',
	'Opened because the agent reached the subscription limit.':
		'Opened automatically because the subscription limit was reached.',
	'Opens by itself at the next limit.': 'Opens when the limit is reached again.',
	'The message has already left the queue.': 'The message is no longer queued.',
	'Could not compare {file} with the disk.': 'Could not compare {file} with its disk version.',
	'Could not read the commit list.': 'Could not load the changes to commit.',
	'Files changed. Review the commit list again.': 'Files changed. Review the changes to commit.',
	'Commit changes': 'Commit',
	'The branch changed. Refresh the commit list.': 'Branch changed. Refresh the changes to commit.',
	'Files or staging changed. Review the commit list again.':
		'Files or staging changed. Review the changes to commit.',
	'Could not mark {file} resolved.': 'Could not mark conflicts in {file} as resolved.',
	'Could not switch node selection.': 'Could not toggle element selection.',
	'Could not add the text. It is kept.': 'Could not add the text. Text saved.',
	'Could not kill the process.': 'Could not force quit the process.',
	'Could not filter the tree.': 'Could not filter the files.',
	'Could not save the formatter.': 'Could not save the formatter selection.',
	'Could not read why this changed.': 'Could not determine why this changed.',
	'Could not save the collapsed projects.': 'Could not save which projects are collapsed.',
	'Could not save the collapsed crews.': 'Could not save which crews are collapsed.',
	'Could not save the collapsed sections.': 'Could not save which sections are collapsed.',
	'In review (section)': 'In review',
	'Could not attach the selection to the chat.': 'Could not attach the selected lines to the chat.',
	'The binary file {file} does not open in the editor.':
		'The editor cannot open binary file {file}.',
	'⌘V or drag: images and files': '{shortcut} or drag files and images',
	'⌘+click opens in editor': '{shortcut} opens in editor',
	'⌘+click opens the link': '{shortcut} opens the link',
	'⌘↩ send · Esc cancel': '{shortcut} send · Esc cancel',
	'No worktrees to remove': 'No worktrees to remove',
	'Development server': 'Development server',
	'Show all (layout)': 'Show all',
	'Show all (calls)': 'Show all',
	'Hide all (calls)': 'Hide all',
	'System (settings)': 'System',
	'agent (tab)': 'agent',
	'will click {target}': 'click {target}',
	'will hover {target}': 'hover {target}',
	'will type into {target}': 'type into {target}',
	'will press {key}': 'press {key}',
	'will scroll the page': 'scroll the page',
	'will select in {target}': 'select in {target}',
	'will go back': 'go back',
	'will go forward': 'go forward',
	'will reload the page': 'reload the page',
	'will allow notifications': 'allow notifications',
	'will block notifications': 'block notifications',
	'will reset notifications': 'reset notifications',
	'Decline (show the page)': 'Decline',
	'Again (password)': 'Again',
	'Log (remote access)': 'Log',
	'Change (password)': 'Change',
	'Available (machine)': 'Available',
	'Merged (PR)': 'Merged',
	'Draft (PR)': 'Draft',
	'Checking (machine)': 'Checking',
	'Window open (machine)': 'Window open',
	'window open (machine)': 'window open',
	'Go to (machines)': 'Go to',
	'Unavailable (machine)': 'Unavailable',
	'Try again (connection)': 'Try again',
	'Add a device': 'Add device',
	'Working now (cover)': 'Working now',
	'Retry (link)': 'Retry',
	'Retry (turn)': 'Retry',
	'new task (state)': 'new task',
	'Try again (asleep)': 'Try again',
	'from (base)': 'from',
	'Previous (file)': 'Previous',
	'Next (file)': 'Next',
	'Review (verb)': 'Review',
	'Review (noun)': 'Review',
	'failed (check)': 'failed',
	'commented (review)': 'commented',
	'Less (summary)': 'Less',
	'Dismiss (marker)': 'Dismiss',
	'Comment (review)': 'Comment',
	'unavailable (machine)': 'unavailable',
	'{n} done (workers)': '{n} done',
	'Merge by hand': 'Merge',
	'Side: yours': 'Yours',
	'Side: theirs': 'Theirs',
	'Resolved: merged': 'Merged',
	'Resolved: kept': 'Kept',
	'Resolved: deleted': 'Deleted',
	'review (conflict)': 'review',
	'Result (merge)': 'Result',
	'Team (view)': 'Team',
	'Plan (stage)': 'Plan',
	'New (plan)': 'New',
	'Changes (plan)': 'Changes',
	'Stays (plan)': 'Stays',
	'Weak spot (plan)': 'Weak spot',
	'Comparison (drawing)': 'Comparison',
	'Flow (drawing)': 'Flow',
	'Diagram (drawing)': 'Diagram',
	'Screen (drawing)': 'Screen',
	'Steps (drawing)': 'Steps',
	'Choice (drawing)': 'Choice',
	'Risks (drawing)': 'Risks',
	'Rollout (drawing)': 'Rollout',
	'Chart (drawing)': 'Chart',
	'Files (drawing)': 'Files',
	'Order (plan)': 'Order',
	'Harm (plan)': 'Harm',
	'Chance (plan)': 'Chance',
	'Completed (task)': 'Completed',
	'Set a goal (done)': 'Set a goal',
	'Work (stage)': 'Work',
	'Review (stage)': 'Review',
	'Merge (stage)': 'Merge',
	'Passed (stage)': 'Passed',
	'Skipped (stage)': 'Skipped',
	'No findings (stage)': 'No findings',
	'Start (task)': 'Start',
	'Running (command)': 'Running',
	'Stopped (command)': 'Stopped',
	'PR (tab)': 'PR',
	'Pull requests (tab)': 'Pull requests',
	'Tasks (section)': 'Tasks',
	'Tasks (count)': 'Tasks',
	'Pull requests (section)': 'Pull requests',
	'Brigadir (section)': 'Brigadir',
	'Edit (to-do)': 'Edit',
	'Done (to-do)': 'Done',
	'Custom (reminder)': 'Custom',
	'1 hour (snooze)': '1 hour',
	'Never (repeat)': 'Never',
	'Remove (reminder)': 'Remove',
	'Reminder (sound)': 'Reminder',
	'Reminder (event)': 'Reminder',
	'Task completed (reminder)': 'task completed',
	'Task is gone (reminder)': 'the task is gone',
	'Choose (reminder)': 'Choose',
	'{pr} merged (reminder)': '{pr} merged',
	'{pr} closed (reminder)': '{pr} closed',
	'Overdue (to-dos)': 'Due now',
	'Bot token (field)': 'Bot token',
	'App-level token (field)': 'App-level token',
	'This week (row)': 'This week',
	'Direct message (mention)': 'Direct message',
	'People (Slack)': 'People',
	'Archive (Slack)': 'Archive',
	'Edit (draft)': 'Edit',
	'Undo (Slack)': 'Undo',
	'To (message)': 'To',
	'Undo (toast)': 'Undo',
	'Undo (drawing)': 'Undo',
	'Frame (drawing)': 'Frame',
	'Text (drawing)': 'Text',
	'proposal (team)': 'proposal',
	'Check (step)': 'Check',
	'by {names} (several)': 'by {names}',
	'Undo (memory)': 'Undo',
	'Edit (memory)': 'Edit',
	'Edited (message)': 'Edited',
	'User token (field)': 'User token',
	'Slack (section)': 'Slack',
	'Done (folder)': 'Done',
	'Person (sort)': 'Person',
	'Channel (sort)': 'Channel',
	'Reply (field)': 'Reply',
	'Monday (snooze)': 'Monday',
	'Reply (Slack)': 'Reply',
	'Settings (rail)': 'Settings',
	'Ask (notifications)': 'Ask',
	'Allow (notifications)': 'Allow',
	'Block (notifications)': 'Block',
	'«+» under an agent adds a subordinate. Drag an agent onto an agent to add a check.':
		'Drag an agent onto an agent to add a check.',
	'Short one-off jobs: PR summaries, commit and PR texts, branch names, prompt suggestions. Change it for one run where you start it.':
		'Short one-off jobs: PR summaries, commit and PR texts, branch names, prompt suggestions.',
	'Only this review. The foreman merges the findings.': 'Only this review.',
	'The agent reports total context usage without a breakdown.': 'No breakdown.',
	'Sends /compact: the agent summarises the conversation and frees context':
		'Compact the conversation (/compact)',
	'A new {agent} session. It gets the selection, not the answers above.':
		'New {agent} session. Answers above are not passed on.',
	'The changes are lost. You confirm first.': 'The changes are lost.',
	'Last lines · updates every second': 'Last lines',
	'Control this machine from Brigadir on another computer: tasks, terminal, browser and simulator run here.':
		'Control this machine from another computer.',
	'Other devices see this machine by this name. By default, the system name.':
		'Defaults to the system name.',
	'At least 10 characters. Kept only as a hash; devices stay paired. Current connections are dropped, the next one asks for the new password.':
		'At least 10 characters. Current connections will drop.',
	'Who, when and from where: pairing, sign-ins, failed tries (and those refused at TLS), revocation, blocking. File:':
		'File:',
	'Since {time} · {address} · {network}. Agents, terminals, browser and simulator work here; {device} controls them.':
		'Since {time} · {address} · {network}',
	'Double-click or → opens a folder. Path on {machine}:': 'Path on {machine}:',
	'Control Brigadir on another computer from this window. A machine is paired once with a code, and you sign in with the password set on it.':
		'Control Brigadir on another computer.',
	'The agent rereads the PR and leaves comments on the lines. They become drafts of your review: nothing goes to GitHub without you.':
		'The agent’s comments become review drafts.',
	'Resolving by hand is on the computer: the merge strip and the editor are there.':
		'Resolving by hand is on the computer.',
	'{agent} proposes commits from the diff. You can undo.':
		'{agent} proposes commits from the diff.',
	'They replaced your {commits}. Edit them like any other.': 'They replaced your {commits}.',
	'Each file opens for review in the merge view. You can keep resolving the others.':
		'Each file opens for review in the merge view.',
	'Sign in to {agent} to get a summary. The review works without it.':
		'Sign in to {agent} to get a summary.',
	'Could not write the summary: {reason}. The review works without it.':
		'Could not write the summary: {reason}.',
	'The agent’s suggestions will be removed. Your comments stay. You can ask the agent again.':
		'The agent’s suggestions will be removed. Your comments stay.',
	'You are fine with merging. GitHub counts your approval.': 'GitHub counts your approval.',
};
/** spec/pull-requests-and-ci#resolve-conflicts: a reason main throws in English is shown translated when it is one of ours. */
export function isMessageKey(value: string): value is MessageKey {
	return Object.hasOwn(uk, value);
}
export function t(locale: Locale, key: MessageKey): string {
	return locale === 'uk' ? uk[key] : (english[key] ?? key);
}
/** spec/appearance#evolution-redesign: «2 changed» above Customize per action; Ukrainian agrees with «дія» in four forms (rule 9). */
export function changedActionCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? { one: 'змінена', few: 'змінені', many: 'змінених', other: 'зміненої' }
			: { one: 'changed', few: 'changed', many: 'changed', other: 'changed' };
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[form as keyof typeof forms] ?? forms.other}`;
}
/**
 * spec/todo-and-slack-inbox#slack-inbox-entry: the Slack section's counts — `15 conversations`, `4 waiting`, `9 answered`, `21 you wrote`, `12 messages`,
 * `4 replies`, `12 new`, `3 short replies`; four forms for uk
 * (rule 9). `word` alone is the label under a number.
 */
export function slackInboxCount(
	locale: Locale,
	kind:
		| 'conversation'
		| 'waiting'
		| 'answered'
		| 'wrote'
		| 'message'
		| 'reply'
		| 'new'
		| 'ack'
		| 'mention'
		| 'thread'
		| 'selected'
		| 'done'
		| 'added',
	count: number
): { number: string; word: string; text: string } {
	const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other';
	const forms = {
		conversation:
			locale === 'uk'
				? { one: 'розмова', few: 'розмови', many: 'розмов', other: 'розмови' }
				: {
						one: 'conversation',
						few: 'conversations',
						many: 'conversations',
						other: 'conversations',
					},
		answered:
			locale === 'uk'
				? { one: 'з відповіддю', few: 'з відповіддю', many: 'з відповіддю', other: 'з відповіддю' }
				: { one: 'answered', few: 'answered', many: 'answered', other: 'answered' },
		message:
			locale === 'uk'
				? { one: 'повідомлення', few: 'повідомлення', many: 'повідомлень', other: 'повідомлення' }
				: { one: 'message', few: 'messages', many: 'messages', other: 'messages' },
		reply:
			locale === 'uk'
				? { one: 'відповідь', few: 'відповіді', many: 'відповідей', other: 'відповіді' }
				: { one: 'reply', few: 'replies', many: 'replies', other: 'replies' },
		new:
			locale === 'uk'
				? { one: 'нове', few: 'нові', many: 'нових', other: 'нового' }
				: { one: 'new', few: 'new', many: 'new', other: 'new' },
		ack:
			locale === 'uk'
				? {
						one: 'коротка відповідь',
						few: 'короткі відповіді',
						many: 'коротких відповідей',
						other: 'короткої відповіді',
					}
				: {
						one: 'short reply',
						few: 'short replies',
						many: 'short replies',
						other: 'short replies',
					},
		mention:
			locale === 'uk'
				? { one: 'згадка', few: 'згадки', many: 'згадок', other: 'згадки' }
				: { one: 'mention', few: 'mentions', many: 'mentions', other: 'mentions' },
		thread:
			locale === 'uk'
				? { one: 'тред', few: 'треди', many: 'тредів', other: 'треду' }
				: { one: 'thread', few: 'threads', many: 'threads', other: 'threads' },
		waiting:
			locale === 'uk'
				? { one: 'чекає', few: 'чекають', many: 'чекають', other: 'чекають' }
				: { one: 'waiting', few: 'waiting', many: 'waiting', other: 'waiting' },
		wrote:
			locale === 'uk'
				? { one: 'твоє', few: 'твої', many: 'твоїх', other: 'твого' }
				: { one: 'you wrote', few: 'you wrote', many: 'you wrote', other: 'you wrote' },
		selected:
			locale === 'uk'
				? {
						one: 'розмову вибрано',
						few: 'розмови вибрано',
						many: 'розмов вибрано',
						other: 'розмови вибрано',
					}
				: {
						one: 'conversation selected',
						few: 'conversations selected',
						many: 'conversations selected',
						other: 'conversations selected',
					},
		done:
			locale === 'uk'
				? {
						one: 'розмову позначено як готову',
						few: 'розмови позначено як готові',
						many: 'розмов позначено як готові',
						other: 'розмови позначено як готові',
					}
				: { one: 'marked done', few: 'marked done', many: 'marked done', other: 'marked done' },
		added:
			locale === 'uk'
				? {
						one: 'розмову додано в Todo',
						few: 'розмови додано в Todo',
						many: 'розмов додано в Todo',
						other: 'розмови додано в Todo',
					}
				: {
						one: 'added to Todo',
						few: 'added to Todo',
						many: 'added to Todo',
						other: 'added to Todo',
					},
	}[kind];
	const number = new Intl.NumberFormat(locale).format(count),
		word = forms[form] ?? forms.other;
	return { number, word, text: `${number} ${word}` };
}
/** spec/team#decision: «Agreed on 3 of 4», or that nothing is agreed yet. */
export function agreedPoints(locale: Locale, settled: number, total: number): string {
	return settled
		? t(locale, 'Agreed on {n} of {total}')
				.replace('{n}', String(settled))
				.replace('{total}', String(total))
		: t(locale, 'The agents did not agree');
}
/** spec/team#decision: how many questions the person decides; four forms for uk (rule 9). */
export function pointsLeft(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count),
		number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'uk') {
		const forms = { one: 'питання', few: 'питання', many: 'питань', other: 'питання' };
		return `${number} ${forms[form as keyof typeof forms] ?? forms.other} вирішуєш ти`;
	}
	return `${number} ${count === 1 ? 'question' : 'questions'} for you to decide`;
}
/** spec/team#talk: «Claude and Codex», «Claude, Codex and 2 more»; `or` joins two with «or». */
export function teamNamesText(
	locale: Locale,
	members: readonly { name: string }[],
	or = false
): string {
	const names = members.slice(0, 2).map((member) => member.name),
		more = members.length - names.length;
	if (more > 0)
		return t(locale, '{names} and {n} more')
			.replace('{names}', () => names.join(', '))
			.replace('{n}', String(more));
	return names.length < 2
		? (names[0] ?? '')
		: t(locale, or ? '{a} or {b}' : '{a} and {b}')
				.replace('{a}', () => names[0]!)
				.replace('{b}', () => names[1]!);
}
/** spec/pull-requests-and-ci#review-launch: «3 lines» of the project review notes; four forms for uk (rule 9). */
export function noteLineCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? { one: 'рядок', few: 'рядки', many: 'рядків', other: 'рядка' }
			: { one: 'line', few: 'lines', many: 'lines', other: 'lines' };
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[form as keyof typeof forms] ?? forms.other}`;
}
/** spec/pull-requests-and-ci#approve-workflows: «2 workflows awaiting approval»; four forms for uk (rule 9). */
export function workflowsAwaiting(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count),
		number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'uk') {
		const verbs = { one: 'чекає', few: 'чекають', many: 'чекають', other: 'чекають' };
		return `${number} workflow ${verbs[form as keyof typeof verbs] ?? verbs.other} на схвалення`;
	}
	return `${number} ${count === 1 ? 'workflow' : 'workflows'} awaiting approval`;
}
/** spec/browser-and-simulator#sim-cap: «2 of 2 devices run.» — the list footer at the cap; four forms for uk (rule 9). */
export function devicesRunning(locale: Locale, running: number, max: number): string {
	const form = new Intl.PluralRules(locale).select(max) as 'one' | 'few' | 'many' | 'other';
	const number = new Intl.NumberFormat(locale);
	if (locale === 'uk') {
		const forms = { one: 'пристрою', few: 'пристроїв', many: 'пристроїв', other: 'пристрою' };
		return `Працює ${number.format(running)} з ${number.format(max)} ${forms[form]}.`;
	}
	return `${number.format(running)} of ${number.format(max)} ${max === 1 ? 'device runs' : 'devices run'}.`;
}

export function botCount(locale: Locale, kind: 'trigger' | 'event', count: number): string {
	const forms =
		kind === 'trigger'
			? { one: 'тригер', few: 'тригери', many: 'тригерів', other: 'тригера' }
			: { one: 'подія', few: 'події', many: 'подій', other: 'події' };
	const form = new Intl.PluralRules(locale).select(count);
	const unit =
		locale === 'uk'
			? (forms[form as keyof typeof forms] ?? forms.other)
			: form === 'one'
				? kind
				: kind + 's';
	return new Intl.NumberFormat(locale).format(count) + ' ' + unit;
}

/** spec/remote-access-and-mobile#phone-sections: how much a section of the phone holds — «6 нотаток», «1 розклад», «5 справ»; four forms for uk. */
export function sectionCount(
	locale: Locale,
	kind: 'note' | 'schedule' | 'item' | 'agent',
	count: number
): string {
	const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other';
	const forms: Record<typeof kind, Record<typeof form, string>> = {
		note: { one: 'нотатка', few: 'нотатки', many: 'нотаток', other: 'нотатки' },
		schedule: { one: 'розклад', few: 'розклади', many: 'розкладів', other: 'розкладу' },
		item: { one: 'справа', few: 'справи', many: 'справ', other: 'справи' },
		agent: { one: 'агент', few: 'агенти', many: 'агентів', other: 'агента' },
	};
	const word = locale === 'uk' ? forms[kind][form] : count === 1 ? kind : `${kind}s`;
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}
/** spec/coordinator#bot-matters: the cases of one bot that wait for the next day; four forms for uk (rule 9). */
export function moreCases(locale: Locale, count: number, bot: string): string {
	const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other',
		number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'uk') {
		const forms = { one: 'справа', few: 'справи', many: 'справ', other: 'справи' };
		return `Ще ${number} ${forms[form]} від ${bot}`;
	}
	return `${number} more ${count === 1 ? 'case' : 'cases'} from ${bot}`;
}
/** spec/todo-and-slack-inbox#todo-progress: `2 wait for you`, four forms for uk. */
export function todoStandCount(
	locale: Locale,
	stand: 'done' | 'you' | 'working' | 'own',
	count: number
): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'uk') {
		const forms = {
			done: { one: 'виконана', few: 'виконані', many: 'виконано', other: 'виконано' },
			you: { one: 'чекає тебе', few: 'чекають тебе', many: 'чекають тебе', other: 'чекають тебе' },
			working: { one: 'у роботі', few: 'у роботі', many: 'у роботі', other: 'у роботі' },
			own: { one: 'твоя', few: 'твої', many: 'твоїх', other: 'твої' },
		}[stand];
		return `${number} ${ukForm(count, forms)}`;
	}
	return `${number} ${
		{
			done: 'done',
			you: count === 1 ? 'waits for you' : 'wait for you',
			working: 'in progress',
			own: 'yours',
		}[stand]
	}`;
}
/** The pull requests of a list's tasks: `2 PRs · 1 merged`; empty without any. */
export function todoPRCount(locale: Locale, count: number, merged: number): string {
	if (!count) return '';
	const number = (value: number) => new Intl.NumberFormat(locale).format(value),
		prs = locale === 'uk' || count === 1 ? 'PR' : 'PRs';
	return [
		`${number(count)} ${prs}`,
		...(merged ? [`${number(merged)} ${locale === 'uk' ? 'змерджено' : 'merged'}`] : []),
	].join(' · ');
}
/** spec/coordinator#propose-list: `6 of 8 to-dos`; uk names the to-dos by the first number. */
export function splitTodosCount(locale: Locale, count: number, total: number): string {
	const number = (value: number) => new Intl.NumberFormat(locale).format(value);
	if (locale === 'uk') {
		const forms = { one: 'справа', few: 'справи', many: 'справ', other: 'справи' };
		return `${number(count)} ${forms[new Intl.PluralRules('uk').select(count) as keyof typeof forms]} із ${number(total)}`;
	}
	return `${number(count)} of ${number(total)} ${total === 1 ? 'to-do' : 'to-dos'}`;
}
/** spec/coordinator#propose-tasks: `Create 2 tasks`, four forms for uk. */
export function createTasksLabel(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other',
		forms: Record<typeof form, string> =
			locale === 'uk'
				? { one: 'задачу', few: 'задачі', many: 'задач', other: 'задачі' }
				: { one: 'task', few: 'tasks', many: 'tasks', other: 'tasks' };
	return `${locale === 'uk' ? 'Створити' : 'Create'} ${new Intl.NumberFormat(locale).format(count)} ${forms[form]}`;
}
/** spec/coordinator#all-projects: how many projects wait for the person, in the app's own words; four forms for uk. */
export function coordinatorHeadline(
	locale: Locale,
	waiting: number,
	todos = 0,
	matters = 0
): string {
	if (!waiting && matters) {
		const count = sectionCount(locale, 'item', matters);
		return locale === 'uk'
			? `${count} від ботів ${ukForm(matters, { one: 'чекає', few: 'чекають', many: 'чекають', other: 'чекають' })} на тебе`
			: `${matters} ${matters === 1 ? 'case' : 'cases'} from bots ${matters === 1 ? 'waits' : 'wait'} for you`;
	}
	if (!waiting && todos) {
		const count = todoCount(locale, todos);
		return locale === 'uk'
			? `${count} ${ukForm(todos, { one: 'чекає', few: 'чекають', many: 'чекають', other: 'чекають' })} на тебе`
			: `${count} ${todos === 1 ? 'waits' : 'wait'} for you`;
	}
	if (!waiting) return locale === 'uk' ? 'Нічого не чекає на тебе' : 'Nothing waits for you';
	const n = new Intl.NumberFormat(locale).format(waiting),
		form = new Intl.PluralRules(locale).select(waiting) as 'one' | 'few' | 'many' | 'other';
	const forms: Record<typeof form, string> =
		locale === 'uk'
			? {
					one: `${n} проєкт чекає на тебе`,
					few: `${n} проєкти чекають на тебе`,
					many: `${n} проєктів чекають на тебе`,
					other: `${n} проєкту чекають на тебе`,
				}
			: {
					one: `${n} project waits for you`,
					few: `${n} projects wait for you`,
					many: `${n} projects wait for you`,
					other: `${n} projects wait for you`,
				};
	return forms[form];
}
/** spec/coordinator#coordinator-view: the strip's counts — waiting, in progress, completed today; four forms for uk. */
export function coordinatorCount(
	locale: Locale,
	kind: 'waiting' | 'working' | 'completed',
	count: number
): string {
	const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other',
		forms: Record<typeof kind, Record<typeof form, string>> = locale === 'uk'
			? {
					waiting: { one: 'чекає', few: 'чекають', many: 'чекають', other: 'чекають' },
					working: { one: 'у роботі', few: 'у роботі', many: 'у роботі', other: 'у роботі' },
					completed: {
						one: 'завершена',
						few: 'завершені',
						many: 'завершено',
						other: 'завершено',
					},
				}
			: {
					waiting: { one: 'waits', few: 'wait', many: 'wait', other: 'wait' },
					working: {
						one: 'in progress',
						few: 'in progress',
						many: 'in progress',
						other: 'in progress',
					},
					completed: {
						one: 'completed',
						few: 'completed',
						many: 'completed',
						other: 'completed',
					},
				};
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[kind][form]}`;
}
export function taskCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? { one: 'задача', few: 'задачі', many: 'задач', other: 'задачі' }
			: { one: 'task', few: 'tasks', many: 'tasks', other: 'tasks' };
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[form as keyof typeof forms] ?? forms.other}`;
}
/** spec/tasks#terminal-chats-dialog: «Додати 2 задачі»; nothing checked — «Додати задачі». */
export function addTasksLabel(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other',
		forms =
			locale === 'uk'
				? { one: 'задачу', few: 'задачі', many: 'задач', other: 'задачі' }
				: { one: 'task', few: 'tasks', many: 'tasks', other: 'tasks' },
		verb = locale === 'uk' ? 'Додати' : 'Add';
	return count
		? `${verb} ${new Intl.NumberFormat(locale).format(count)} ${forms[form]}`
		: `${verb} ${forms.few}`;
}
/** spec/search-menus-and-commands#search-tabs: counts in Search Everywhere — matches, files («у N файлах» as `file-in`), actions and settings; four forms for uk. */
export function searchCount(
	locale: Locale,
	kind: 'match' | 'file' | 'file-in' | 'action' | 'setting',
	count: number
): string {
	const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other';
	const forms: Record<typeof kind, Record<'one' | 'few' | 'many' | 'other', string>> = locale ===
	'uk'
		? {
				match: { one: 'збіг', few: 'збіги', many: 'збігів', other: 'збігу' },
				file: { one: 'файл', few: 'файли', many: 'файлів', other: 'файлу' },
				'file-in': { one: 'файлі', few: 'файлах', many: 'файлах', other: 'файла' },
				action: { one: 'дія', few: 'дії', many: 'дій', other: 'дії' },
				setting: {
					one: 'налаштування',
					few: 'налаштування',
					many: 'налаштувань',
					other: 'налаштування',
				},
			}
		: {
				match: { one: 'match', few: 'matches', many: 'matches', other: 'matches' },
				file: { one: 'file', few: 'files', many: 'files', other: 'files' },
				'file-in': { one: 'file', few: 'files', many: 'files', other: 'files' },
				action: { one: 'action', few: 'actions', many: 'actions', other: 'actions' },
				setting: { one: 'setting', few: 'settings', many: 'settings', other: 'settings' },
			};
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[kind][form] ?? forms[kind].other}`;
}
/** spec/notifications-slack-notes-and-schedules#schedules: «2 runs missed» — «Пропущено 2 запуски»; four forms for uk (rule 9). */
export function missedRunsText(locale: Locale, count: number): string {
	const n = new Intl.NumberFormat(locale).format(count),
		form = new Intl.PluralRules(locale).select(count);
	if (locale !== 'uk') return `${n} ${count === 1 ? 'run' : 'runs'} missed`;
	const forms: Record<string, string> = {
		one: 'запуск',
		few: 'запуски',
		many: 'запусків',
		other: 'запуску',
	};
	return `Пропущено ${n} ${forms[form] ?? forms.other}`;
}
/** spec/notifications-slack-notes-and-schedules#message-classes: the toast's duplicate counter for screen readers — «2 рази», «5 разів», «21 раз». */
export function timesCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? { one: 'раз', few: 'рази', many: 'разів', other: 'разу' }
			: { one: 'time', few: 'times', many: 'times', other: 'times' };
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[form as keyof typeof forms] ?? forms.other}`;
}
export function commandCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? { one: 'команда', few: 'команди', many: 'команд', other: 'команди' }
			: { one: 'command', few: 'commands', many: 'commands', other: 'commands' };
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[form as keyof typeof forms] ?? forms.other}`;
}
/**
 * spec/chat-turns-plans-and-questions#rewind: what became of the files: «4 файли стануть такими, як були о 14:02» before going back,
 * «повернуто 4 файли» in the log's row after it.
 */
export function rewindFilesText(locale: Locale, count: number, at?: string): string {
	const form = new Intl.PluralRules(locale).select(count),
		number = new Intl.NumberFormat(locale).format(count);
	if (locale !== 'uk') {
		const files = `${number} ${form === 'one' ? 'file' : 'files'}`;
		return at === undefined
			? `${files} restored`
			: `${files} will be as ${form === 'one' ? 'it was' : 'they were'} at ${at}`;
	}
	const [word, become, were] =
		{
			one: ['файл', 'стане таким', 'був'],
			few: ['файли', 'стануть такими', 'були'],
			many: ['файлів', 'стануть такими', 'були'],
			other: ['файлу', 'стануть такими', 'були'],
		}[form as 'one' | 'few' | 'many' | 'other'] ?? [];
	return at === undefined
		? `повернуто ${number} ${word}`
		: `${number} ${word} ${become}, як ${were} ${/^\d{1,2}:/.test(at) ? 'о ' : ''}${at}`;
}
/** A foreman's subordinates in the crew tree — «1 підлеглий», «3 підлеглі», «5 підлеглих» (rule 9: four forms for uk). */
export function subordinateCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? { one: 'підлеглий', few: 'підлеглі', many: 'підлеглих', other: 'підлеглого' }
			: { one: 'subordinate', few: 'subordinates', many: 'subordinates', other: 'subordinates' };
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[form as keyof typeof forms] ?? forms.other}`;
}
/** spec/chat-turns-plans-and-questions#background-commands: «1 фонова команда», «2 фонові команди», «5 фонових команд», «1,5 фонової команди». */
export function backgroundCommandCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? {
					one: 'фонова команда',
					few: 'фонові команди',
					many: 'фонових команд',
					other: 'фонової команди',
				}
			: {
					one: 'background command',
					few: 'background commands',
					many: 'background commands',
					other: 'background commands',
				};
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[form as keyof typeof forms] ?? forms.other}`;
}
/** spec/chat-turns-plans-and-questions#background-subagents: «1 сабагент», «3 сабагенти», «5 сабагентів» (rule 9: four uk forms). */
export function subagentCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? { one: 'сабагент', few: 'сабагенти', many: 'сабагентів', other: 'сабагента' }
			: { one: 'subagent', few: 'subagents', many: 'subagents', other: 'subagents' };
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[form as keyof typeof forms] ?? forms.other}`;
}
/** spec/chat-turns-plans-and-questions#background-subagents: several items of background work — «2 сабагенти · 1 фонова команда»; one kind alone reads as its count. */
export function backgroundWorkCount(locale: Locale, count: number, subagents = 0): string {
	const commands = count - subagents;
	return [
		...(subagents > 0 ? [subagentCount(locale, subagents)] : []),
		...(commands > 0 || subagents === 0 ? [backgroundCommandCount(locale, commands)] : []),
	].join(' · ');
}
/** spec/chat#tool-groups: the tool group header — «21 виклик», «4 виклики», «5 викликів» (GLOSSARY: «N викликів», rule 9: four uk forms). */
export function toolCallCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? { one: 'виклик', few: 'виклики', many: 'викликів', other: 'виклику' }
			: { one: 'tool call', few: 'tool calls', many: 'tool calls', other: 'tool calls' };
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[form as keyof typeof forms] ?? forms.other}`;
}
/** spec/chat#calls-in-chat: the turn footer's count — «сховано 31 виклик», `31 tool calls hidden`. */
export function hiddenCallCount(locale: Locale, count: number): string {
	const calls = toolCallCount(locale, count);
	return locale === 'uk' ? `сховано ${calls}` : `${calls} hidden`;
}
/** spec/chat#tool-groups: failed calls in a tool group — «1 помилка», «2 помилки», «5 помилок». */
export function toolErrorCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? { one: 'помилка', few: 'помилки', many: 'помилок', other: 'помилки' }
			: { one: 'error', few: 'errors', many: 'errors', other: 'errors' };
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[form as keyof typeof forms] ?? forms.other}`;
}
/**
 * spec/chat#subagents: the tokens a subagent spent, as the adapter reported them — «1 токен», «3 токени», «34k токенів».
 * spec/appearance#evolution-redesign: from 1000 the count is short (`formatTokenCount`); a short count takes the plural of «many».
 */
export function tokenCount(locale: Locale, count: number): string {
	const short = count >= 1000,
		form = short ? 'many' : new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? { one: 'токен', few: 'токени', many: 'токенів', other: 'токена' }
			: { one: 'token', few: 'tokens', many: 'tokens', other: 'tokens' };
	return `${short ? formatTokenCount(count) : new Intl.NumberFormat(locale).format(count)} ${forms[form as keyof typeof forms] ?? forms.other}`;
}
/** spec/chat-turns-plans-and-questions#budget-card: «The task and its 3 workers are paused.» — «Задача і 3 воркери на паузі.» (four `uk` forms, rule 9). */
export function pausedWorkersText(locale: Locale, count: number): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale !== 'uk')
		return count === 1
			? 'The task and its worker are paused.'
			: `The task and its ${number} workers are paused.`;
	const word =
		(
			{ one: 'воркер', few: 'воркери', many: 'воркерів', other: 'воркера' } as Record<
				string,
				string
			>
		)[new Intl.PluralRules('uk').select(count)] ?? 'воркерів';
	return `Задача і ${number} ${word} на паузі.`;
}
/** spec/autonomy#rows: the workers Brigadir hired — «1 воркер», «3 воркери», «5 воркерів», «1,5 воркера» (rule 9). */
export function workerCount(locale: Locale, count: number): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale !== 'uk') return `${number} ${count === 1 ? 'worker' : 'workers'}`;
	const word =
		(
			{ one: 'воркер', few: 'воркери', many: 'воркерів', other: 'воркера' } as Record<
				string,
				string
			>
		)[new Intl.PluralRules('uk').select(count)] ?? 'воркерів';
	return `${number} ${word}`;
}
/** spec/chat#tool-groups: changed files past the header's chips — «ще 1 файл», «ще 3 файли», «ще 23 файли», «ще 5 файлів». */
export function moreFileCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count),
		number = new Intl.NumberFormat(locale).format(count);
	if (locale !== 'uk') return `${number} more ${count === 1 ? 'file' : 'files'}`;
	const word =
		({ one: 'файл', few: 'файли', many: 'файлів', other: 'файлу' } as Record<string, string>)[
			form
		] ?? 'файлів';
	return `ще ${number} ${word}`;
}

export function commentCount(locale: Locale, count: number): string {
	if (locale === 'en') return `${count} ${count === 1 ? 'comment' : 'comments'}`;
	const form = new Intl.PluralRules('uk').select(count);
	const word =
		{ one: 'коментар', few: 'коментарі', many: 'коментарів', other: 'коментаря' }[
			form as 'one' | 'few' | 'many' | 'other'
		] ?? 'коментаря';
	return `${count} ${word}`;
}

/** spec/reviews#findings: a reviewer's findings — «1 зауваження», «3 зауваження», «5 зауважень», «1,5 зауваження». */
export function findingCount(locale: Locale, count: number): string {
	if (locale === 'en') return `${count} ${count === 1 ? 'finding' : 'findings'}`;
	const form = new Intl.PluralRules('uk').select(count);
	const word =
		{ one: 'зауваження', few: 'зауваження', many: 'зауважень', other: 'зауваження' }[
			form as 'one' | 'few' | 'many' | 'other'
		] ?? 'зауваження';
	return `${new Intl.NumberFormat('uk').format(count)} ${word}`;
}

/** spec/reviews#plan-verdict: gaps in the ticket — «1 прогалина», «3 прогалини», «5 прогалин» (rule 9). */
export function gapCount(locale: Locale, count: number): string {
	if (locale === 'en') return `${count} ${count === 1 ? 'gap' : 'gaps'}`;
	const form = new Intl.PluralRules('uk').select(count);
	const word =
		{ one: 'прогалина', few: 'прогалини', many: 'прогалин', other: 'прогалини' }[
			form as 'one' | 'few' | 'many' | 'other'
		] ?? 'прогалини';
	return `${new Intl.NumberFormat('uk').format(count)} ${word}`;
}

/** spec/remote-access-and-mobile#phone-task-tools: approvals a merge still waits for — «1 схвалення», «3 схвалення», «5 схвалень». */
export function approvalCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? { one: 'схвалення', few: 'схвалення', many: 'схвалень', other: 'схвалення' }
			: { one: 'approval', few: 'approvals', many: 'approvals', other: 'approvals' };
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[form as keyof typeof forms] ?? forms.other}`;
}
/** spec/remote-access-and-mobile#phone-task-tools: failed checks in the PR header — «1 не пройшла», «2 не пройшли», «5 не пройшли». */
export function failedCheckCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? { one: 'не пройшла', few: 'не пройшли', many: 'не пройшли', other: 'не пройшли' }
			: { one: 'failed', few: 'failed', many: 'failed', other: 'failed' };
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[form as keyof typeof forms] ?? forms.other}`;
}
/** spec/remote-access-and-mobile#phone-task-tools: unresolved threads — «1 невирішений», «2 невирішені», «5 невирішених». */
export function unresolvedCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? { one: 'невирішений', few: 'невирішені', many: 'невирішених', other: 'невирішеного' }
			: { one: 'unresolved', few: 'unresolved', many: 'unresolved', other: 'unresolved' };
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[form as keyof typeof forms] ?? forms.other}`;
}

/** Code locations in the references list (spec/editor-code-intelligence#references-and-problems): four `uk` forms. */
export function locationCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const word =
		locale === 'en'
			? count === 1
				? 'location'
				: 'locations'
			: ({ one: 'місце', few: 'місця', many: 'місць', other: 'місця' }[
					form as 'one' | 'few' | 'many' | 'other'
				] ?? 'місця');
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}
const ukForm = (count: number, forms: { one: string; few: string; many: string; other: string }) =>
	(forms as Record<string, string>)[new Intl.PluralRules('uk').select(count)] ?? forms.many;
/** spec/todo-and-slack-inbox#todo-today: «1 справа», «2 справи», «5 справ». */
export function todoCount(locale: Locale, count: number): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en') return `${number} ${count === 1 ? 'to-do' : 'to-dos'}`;
	return `${number} ${ukForm(count, { one: 'справа', few: 'справи', many: 'справ', other: 'справи' })}`;
}
/** spec/todo-and-slack-inbox#todo-reminder: `3 reminders missed` — «3 нагадування пропущено», «5 нагадувань пропущено». */
export function remindersMissedCount(locale: Locale, count: number): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en') return `${number} ${count === 1 ? 'reminder' : 'reminders'} missed`;
	return `${number} ${ukForm(count, { one: 'нагадування пропущено', few: 'нагадування пропущено', many: 'нагадувань пропущено', other: 'нагадування пропущено' })}`;
}
/** spec/appearance#evolution-redesign: risky spots of the PR summary — «1 ризикове місце», «2 ризикові місця», «5 ризикових місць». */
export function riskyCount(locale: Locale, count: number): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en') return `${number} risky ${count === 1 ? 'spot' : 'spots'}`;
	return `${number} ${ukForm(count, { one: 'ризикове місце', few: 'ризикові місця', many: 'ризикових місць', other: 'ризикового місця' })}`;
}
/** spec/appearance#evolution-redesign: commits pushed after the summary — «1 новий коміт», «2 нові коміти», «5 нових комітів». */
export function newCommitCount(locale: Locale, count: number): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en') return `${number} new ${count === 1 ? 'commit' : 'commits'}`;
	return `${number} ${ukForm(count, { one: 'новий коміт', few: 'нові коміти', many: 'нових комітів', other: 'нового коміту' })}`;
}
/** spec/appearance#evolution-redesign: open review threads — «1 тред», «2 треди», «5 тредів». */
function reviewThreadCount(locale: Locale, count: number): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en') return `${number} ${count === 1 ? 'thread' : 'threads'}`;
	return `${number} ${ukForm(count, { one: 'тред', few: 'треди', many: 'тредів', other: 'треду' })}`;
}
/** spec/appearance#evolution-redesign: what the agent gets to fix — «2 коментарі й 1 тред», «2 comments and 1 thread». */
export function handedCount(locale: Locale, comments: number, threads: number): string {
	if (!threads) return commentCount(locale, comments);
	if (!comments) return reviewThreadCount(locale, threads);
	return `${commentCount(locale, comments)} ${locale === 'en' ? 'and' : 'й'} ${reviewThreadCount(locale, threads)}`;
}
/** spec/browser-and-simulator#page-notes: «Надіслати 1 нотатку», «Надіслати 3 нотатки», «Надіслати 5 нотаток» (rule 9). */
export function sendNoteCount(locale: Locale, count: number): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en') return `Send ${number} note${count === 1 ? '' : 's'}`;
	const word =
		(
			{ one: 'нотатку', few: 'нотатки', many: 'нотаток', other: 'нотатки' } as Record<
				string,
				string
			>
		)[new Intl.PluralRules('uk').select(count)] ?? 'нотаток';
	return `Надіслати ${number} ${word}`;
}
/** «1 чернетка», «2 чернетки», «5 чернеток» (rule 9: four uk forms). */
export function draftCount(locale: Locale, count: number): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en') return `${number} draft${count === 1 ? '' : 's'}`;
	const word =
		(
			{ one: 'чернетка', few: 'чернетки', many: 'чернеток', other: 'чернетки' } as Record<
				string,
				string
			>
		)[new Intl.PluralRules('uk').select(count)] ?? 'чернеток';
	return `${number} ${word}`;
}
/** spec/pull-requests-and-ci#pr-panel: the age of a PR in the list — «12 хв», «3 год», «вчора», «3 дні». */
export function prAge(locale: Locale, iso: string, now = Date.now()): string {
	const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000)),
		number = new Intl.NumberFormat(locale);
	if (minutes < 1) return locale === 'en' ? 'now' : 'зараз';
	if (minutes < 60) return locale === 'en' ? `${minutes} min` : `${number.format(minutes)} хв`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return locale === 'en' ? `${hours} h` : `${number.format(hours)} год`;
	const days = Math.floor(hours / 24);
	if (days === 1) return locale === 'en' ? 'yesterday' : 'вчора';
	if (locale === 'en') return `${days} d`;
	const form = new Intl.PluralRules('uk').select(days);
	return `${number.format(days)} ${({ one: 'день', few: 'дні', many: 'днів', other: 'дня' } as Record<string, string>)[form] ?? 'днів'}`;
}
/**
 * spec/pull-requests-and-ci#ready-card: how far a branch is ahead of its base — the card's `3 commits ahead of stage`, the compact list's and the
 * menu's `3 ahead of stage` (`short`). Four forms for uk (rule 9).
 */
export function commitsAhead(locale: Locale, count: number, base: string, short = false): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en')
		return short
			? `${number} ahead of ${base}`
			: `${number} ${count === 1 ? 'commit' : 'commits'} ahead of ${base}`;
	if (short) return `${number} попереду ${base}`;
	const form = new Intl.PluralRules('uk').select(count);
	const word =
		{ one: 'коміт', few: 'коміти', many: 'комітів', other: 'коміту' }[
			form as 'one' | 'few' | 'many' | 'other'
		] ?? 'коміту';
	return `${number} ${word} попереду ${base}`;
}
/** spec/pull-requests-and-ci#ready-card: when the branch last moved on origin — `pushed 2 min ago`, the time as in a PR row (`prAge`). */
export function pushedAgo(locale: Locale, iso: string, now = Date.now()): string {
	const age = prAge(locale, iso, now);
	if (now - Date.parse(iso) < 60_000) return t(locale, 'pushed just now');
	if (age === prAge(locale, new Date(now - 86_400_000).toISOString(), now))
		return t(locale, 'pushed yesterday');
	return t(locale, 'pushed {time} ago').replace('{time}', age);
}
/** The tooltip of the PR counter in the repo row (spec/pull-requests-and-ci#repo-counter): words only here, the badge has signs and numbers. */
export function prCountTitle(
	locale: Locale,
	open: number,
	closed: number,
	waiting: boolean
): string {
	const number = new Intl.NumberFormat(locale).format,
		uk = (count: number, one: string, few: string, many: string) =>
			(({ one, few, many, other: few }) as Record<string, string>)[
				new Intl.PluralRules('uk').select(count)
			] ?? many;
	const parts =
		locale === 'en'
			? [
					`${open} open PR${open === 1 ? '' : 's'}`,
					`${closed} closed in 7 days`,
					...(waiting ? ['some wait for you'] : []),
				]
			: [
					`${number(open)} ${uk(open, 'відкритий', 'відкриті', 'відкритих')} PR`,
					`${number(closed)} ${uk(closed, 'закритий', 'закриті', 'закритих')} за 7 днів`,
					...(waiting ? ['є ті, що чекають тебе'] : []),
				];
	return parts.join(' · ');
}
/** spec/tasks#backlog-edit: the paperclip on a backlog card — «3 вкладення», «5 вкладень». */
export function attachmentCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const word =
		locale === 'en'
			? count === 1
				? 'attachment'
				: 'attachments'
			: ({ one: 'вкладення', few: 'вкладення', many: 'вкладень', other: 'вкладення' }[
					form as 'one' | 'few' | 'many' | 'other'
				] ?? 'вкладення');
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}
/** spec/git#main-tree-branches: «3 незакомічені зміни», «5 незакомічених змін». */
export function uncommittedCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const words =
		locale === 'en'
			? count === 1
				? 'uncommitted change'
				: 'uncommitted changes'
			: ({
					one: 'незакомічена зміна',
					few: 'незакомічені зміни',
					many: 'незакомічених змін',
					other: 'незакоміченої зміни',
				}[form as 'one' | 'few' | 'many' | 'other'] ?? 'незакоміченої зміни');
	return `${new Intl.NumberFormat(locale).format(count)} ${words}`;
}
export function fileCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const word =
		locale === 'en'
			? count === 1
				? 'file'
				: 'files'
			: ({ one: 'файл', few: 'файли', many: 'файлів', other: 'файла' }[
					form as 'one' | 'few' | 'many' | 'other'
				] ?? 'файла');
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}

/** spec/task-window-workspace#tabs-in-the-toolbar: the tabs of a hidden work area, «5 вкладок». */
export function tabCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other';
	const word =
		locale === 'en'
			? count === 1
				? 'tab'
				: 'tabs'
			: { one: 'вкладка', few: 'вкладки', many: 'вкладок', other: 'вкладки' }[form];
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}

/** spec/task-window-workspace#agent-line: the requests that wait for the person, «3 запити». */
export function agentRequestCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other';
	const word =
		locale === 'en'
			? count === 1
				? 'request'
				: 'requests'
			: { one: 'запит', few: 'запити', many: 'запитів', other: 'запиту' }[form];
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}

/** spec/remote-access-and-mobile#client-ui-seam: when a folder of the working machine changed, as the folder browser says it. */
export function folderAge(locale: Locale, at: number | null, now: number = Date.now()): string {
	if (at === null || !Number.isFinite(at)) return '';
	const minutes = Math.floor((now - at) / 60_000);
	if (minutes < 60)
		return t(locale, '{minutes} min ago').replace('{minutes}', String(Math.max(1, minutes)));
	const day = (value: number) => {
		const date = new Date(value);
		return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
	};
	const days = Math.round((day(now) - day(at)) / 86_400_000);
	if (days <= 0) return t(locale, 'today (folder)');
	if (days === 1) return t(locale, 'yesterday (folder)');
	const counted = (
		count: number,
		en: [string, string],
		uk: Record<'one' | 'few' | 'many' | 'other', string>
	) => {
		const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other';
		return `${new Intl.NumberFormat(locale).format(count)} ${locale === 'en' ? en[count === 1 ? 0 : 1] : (uk[form] ?? uk.other)}`;
	};
	if (days < 7)
		return counted(days, ['day', 'days'], { one: 'день', few: 'дні', many: 'днів', other: 'дня' });
	if (days < 30)
		return counted(Math.floor(days / 7), ['week', 'weeks'], {
			one: 'тиждень',
			few: 'тижні',
			many: 'тижнів',
			other: 'тижня',
		});
	if (days < 60) return t(locale, 'a month (folder)');
	const date = new Date(at);
	return date.getFullYear() === new Date(now).getFullYear()
		? new Intl.DateTimeFormat(locale, { month: 'long' }).format(date)
		: String(date.getFullYear());
}

/** `+3 рядки` after a multi-line command headline (spec/agents-and-providers#mapper-rules). */
export function moreLineCount(locale: Locale, count: number): string {
	if (locale === 'en') return `+${count} ${count === 1 ? 'line' : 'lines'}`;
	const form = new Intl.PluralRules('uk').select(count);
	return `+${count} ${{ one: 'рядок', few: 'рядки', many: 'рядків', other: 'рядка' }[form as 'one' | 'few' | 'many' | 'other'] ?? 'рядка'}`;
}
export function selectedLineCount(locale: Locale, count: number): string {
	if (locale === 'en') return `${count} ${count === 1 ? 'line' : 'lines'} selected`;
	const form = new Intl.PluralRules('uk').select(count);
	const word =
		{ one: 'рядок', few: 'рядки', many: 'рядків', other: 'рядка' }[
			form as 'one' | 'few' | 'many' | 'other'
		] ?? 'рядка';
	return `${count} ${word} виділено`;
}

/** spec/appearance#evolution-redesign: the tail of a quote cut to its first lines — `+4 lines`. */
export function moreLinesCount(locale: Locale, count: number): string {
	if (locale === 'en') return `+${count} ${count === 1 ? 'line' : 'lines'}`;
	const form = new Intl.PluralRules('uk').select(count);
	const word =
		{ one: 'рядок', few: 'рядки', many: 'рядків', other: 'рядка' }[
			form as 'one' | 'few' | 'many' | 'other'
		] ?? 'рядка';
	return `+${count} ${word}`;
}

export function reviewRemovalScope(locale: Locale, files: number, hasNote: boolean): string {
	const form = new Intl.PluralRules('uk').select(files),
		word = { one: 'файлі', few: 'файлах', many: 'файлах', other: 'файла' }[
			form as 'one' | 'few' | 'many' | 'other'
		];
	const scope = files
		? locale === 'uk'
			? ` у ${files} ${word}`
			: ` in ${fileCount(locale, files)}`
		: '';
	return `${scope} ${t(locale, hasNote ? 'will be deleted along with the general note. This cannot be undone.' : 'will be deleted. This cannot be undone.')}`;
}

/** Short relative age for cards and lists (spec/projects-and-board#project-screen RelativeAge): `now`, minutes, hours, days. */
/** «edited 5 min ago»: a note's line in the list and under its title. */
export function editedAgo(locale: Locale, at: string, now: number = Date.now()): string {
	return Date.parse(at) > now - 60_000
		? t(locale, 'edited just now')
		: t(locale, 'edited {time} ago').replace('{time}', relativeAge(locale, at, now));
}
/** «updated 5 min ago»: a branch's line in the picker and the merge dialog. */
export function updatedAgo(locale: Locale, at: number, now: number = Date.now()): string {
	return at > now - 60_000
		? t(locale, 'updated just now')
		: t(locale, 'updated {time} ago').replace(
				'{time}',
				relativeAge(locale, new Date(at).toISOString(), now)
			);
}
export function relativeAge(
	locale: Locale,
	at: string | undefined,
	now: number = Date.now()
): string {
	if (!at) return '';
	const time = Date.parse(at);
	if (!Number.isFinite(time)) return '';
	const seconds = Math.max(0, Math.round((now - time) / 1000));
	if (seconds < 60) return locale === 'uk' ? 'зараз' : 'now';
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return locale === 'uk' ? `${minutes} хв` : `${minutes} min`;
	const hours = Math.round(minutes / 60);
	if (hours < 24) return locale === 'uk' ? `${hours} год` : `${hours} hr`;
	const days = Math.round(hours / 24);
	return locale === 'uk' ? `${days} дн` : `${days} d`;
}
export function taskCountShort(locale: Locale, count: number): string {
	return taskCount(locale, count);
}

export function scopeCount(locale: Locale, count: number): string {
	const category = new Intl.PluralRules(locale).select(count);
	const forms =
		locale === 'uk'
			? { one: 'repo', few: 'repo', many: 'repo', other: 'repo' }
			: { one: 'repo', few: 'repos', many: 'repos', other: 'repos' };
	return `${new Intl.NumberFormat(locale).format(count)} ${forms[category as keyof typeof forms] ?? forms.other}`;
}

/** «бригадир + N агентів · M рівні» (spec/crew-templates-and-editor#crew-editor header, spec/tasks#sheet-rail popup tail). */
export function crewAgentCountLabel(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const word =
		locale === 'en'
			? count === 1
				? 'agent'
				: 'agents'
			: ({ one: 'агент', few: 'агенти', many: 'агентів', other: 'агента' }[
					form as 'one' | 'few' | 'many' | 'other'
				] ?? 'агента');
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}
export function crewLevelCountLabel(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const word =
		locale === 'en'
			? count === 1
				? 'level'
				: 'levels'
			: ({ one: 'рівень', few: 'рівні', many: 'рівнів', other: 'рівня' }[
					form as 'one' | 'few' | 'many' | 'other'
				] ?? 'рівня');
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}

export function commitCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const word =
		locale === 'en'
			? count === 1
				? 'commit'
				: 'commits'
			: ({ one: 'коміт', few: 'коміти', many: 'комітів', other: 'коміту' }[
					form as 'one' | 'few' | 'many' | 'other'
				] ?? 'коміту');
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}
/** spec/appearance#evolution-redesign: `2 conflicts` / `2 конфлікти`, four uk forms. */
export function conflictCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other';
	const word =
		locale === 'en'
			? count === 1
				? 'conflict'
				: 'conflicts'
			: ({ one: 'конфлікт', few: 'конфлікти', many: 'конфліктів', other: 'конфлікту' }[form] ??
				'конфлікти');
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}
/** `1 of 5 conflicts` / `1 з 5 конфліктів`: the counter of the merge view (spec/appearance#evolution-redesign). */
export function conflictOf(locale: Locale, current: number, total: number): string {
	const n = new Intl.NumberFormat(locale);
	if (locale === 'en') return `${n.format(current)} of ${conflictCount(locale, total)}`;
	// «з 5 конфліктів»: the genitive plural after «з», «з 1 конфлікту», «з 21 конфлікту».
	const form = new Intl.PluralRules(locale).select(total);
	return `${n.format(current)} з ${n.format(total)} ${form === 'one' ? 'конфлікту' : 'конфліктів'}`;
}
/** `5 conflicts left` / `Лишилось 5 конфліктів`. */
export function conflictsLeftCount(locale: Locale, count: number): string {
	if (locale === 'en') return `${conflictCount(locale, count)} left`;
	const form = new Intl.PluralRules(locale).select(count);
	return `${form === 'one' ? 'Лишився' : 'Лишилось'} ${conflictCount(locale, count)}`;
}
/** `3 changes applied` / `3 changes not applied` (spec/appearance#evolution-redesign). */
export function changesAppliedCount(locale: Locale, count: number, applied: boolean): string {
	const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other';
	const n = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en')
		return `${n} ${count === 1 ? 'change' : 'changes'} ${applied ? 'applied' : 'not applied'}`;
	const word = { one: 'зміну', few: 'зміни', many: 'змін', other: 'зміни' }[form] ?? 'зміни';
	return applied ? `Застосовано ${n} ${word}` : `Не застосовано ${n} ${word}`;
}
export function conflictPlaceCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const word =
		locale === 'en'
			? count === 1
				? 'place'
				: 'places'
			: ({ one: 'місце', few: 'місця', many: 'місць', other: 'місця' }[
					form as 'one' | 'few' | 'many' | 'other'
				] ?? 'місця');
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}
/** spec/chat-turns-plans-and-questions#plan-row: `3 частини` / `3 parts`, four uk forms. */
export function planPartCountLabel(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const word =
		locale === 'en'
			? count === 1
				? 'part'
				: 'parts'
			: ({ one: 'частина', few: 'частини', many: 'частин', other: 'частини' }[
					form as 'one' | 'few' | 'many' | 'other'
				] ?? 'частини');
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}
/** spec/crew#auto-move: `2 repos`; a repo does not decline in Ukrainian (docs/glossary.md). */
export function moveRepoCount(locale: Locale, count: number): string {
	const n = new Intl.NumberFormat(locale).format(count);
	return locale === 'en' ? `${n} ${count === 1 ? 'repo' : 'repos'}` : `${n} repo`;
}
/** spec/crew#auto-move: `2 paths stayed` in amber on the move's row. */
export function movePathsStayed(locale: Locale, count: number): string {
	const n = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en') return count === 1 ? `${n} path stayed` : `${n} paths stayed`;
	const form = new Intl.PluralRules('uk').select(count) as 'one' | 'few' | 'many' | 'other';
	return {
		one: `${n} шлях лишився`,
		few: `${n} шляхи лишилися`,
		many: `${n} шляхів лишилося`,
		other: `${n} шляху лишилося`,
	}[form];
}
/** spec/chat-turns-plans-and-questions#plan-row: `3 частини для 3 агентів`; the agent count is genitive in uk. */
export function planSplitLabel(locale: Locale, parts: number, agents: number): string {
	const form = new Intl.PluralRules(locale).select(agents);
	const number = new Intl.NumberFormat(locale).format(agents);
	const word =
		locale === 'en'
			? agents === 1
				? 'agent'
				: 'agents'
			: ({ one: 'агента', few: 'агентів', many: 'агентів', other: 'агента' }[
					form as 'one' | 'few' | 'many' | 'other'
				] ?? 'агента');
	return `${planPartCountLabel(locale, parts)} ${locale === 'en' ? 'for' : 'для'} ${number} ${word}`;
}
/** spec/chat-turns-plans-and-questions#plan-approval: `18 рядків` / `18 lines`, four uk forms. */
/** spec/chat-turns-plans-and-questions#plan-page: the word under a number at the top of a plan; four forms for uk (rule 9). */
export function planTotalLabel(
	locale: Locale,
	kind: 'steps' | 'files' | 'risks' | 'decisions',
	count: number
): string {
	const words = {
		en: {
			steps: ['step', 'steps', 'steps', 'steps'],
			files: ['file', 'files', 'files', 'files'],
			risks: ['risk', 'risks', 'risks', 'risks'],
			decisions: ['decision', 'decisions', 'decisions', 'decisions'],
		},
		uk: {
			steps: ['крок', 'кроки', 'кроків', 'кроку'],
			files: ['файл', 'файли', 'файлів', 'файлу'],
			risks: ['ризик', 'ризики', 'ризиків', 'ризику'],
			decisions: ['рішення', 'рішення', 'рішень', 'рішення'],
		},
	}[locale][kind];
	const at = ['one', 'few', 'many', 'other'].indexOf(new Intl.PluralRules(locale).select(count));
	return words[at] ?? words[3]!;
}
export function planLinesLabel(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const word =
		locale === 'en'
			? count === 1
				? 'line'
				: 'lines'
			: ({ one: 'рядок', few: 'рядки', many: 'рядків', other: 'рядка' }[
					form as 'one' | 'few' | 'many' | 'other'
				] ?? 'рядків');
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}

/** spec/task-window-workspace#work-area: the agent's actions on its page, «12 дій» in the bar over it; four forms for uk. */
export function actionCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count);
	const word =
		locale === 'en'
			? count === 1
				? 'action'
				: 'actions'
			: ({ one: 'дія', few: 'дії', many: 'дій', other: 'дії' }[
					form as 'one' | 'few' | 'many' | 'other'
				] ?? 'дії');
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}

/** spec/remote-access-and-mobile#module-and-settings: «12 символів» under the new password. */
export function characterCount(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other';
	const word =
		locale === 'uk'
			? { one: 'символ', few: 'символи', many: 'символів', other: 'символу' }[form]
			: count === 1
				? 'character'
				: 'characters';
	return `${new Intl.NumberFormat(locale).format(count)} ${word}`;
}
/** spec/remote-access-and-mobile#module-and-settings: «Код не підійшов. Лишилось 3 спроби.» */
export function pairingAttemptsLeft(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other';
	const n = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en')
		return `The code is not correct. ${n} ${count === 1 ? 'attempt is' : 'attempts are'} left.`;
	return {
		one: `Код не підійшов. Лишилась ${n} спроба.`,
		few: `Код не підійшов. Лишилось ${n} спроби.`,
		many: `Код не підійшов. Лишилось ${n} спроб.`,
		other: `Код не підійшов. Лишилось ${n} спроби.`,
	}[form];
}
/** spec/remote-access-and-mobile#module-and-settings: the text of «Revoke all devices?». */
export function revokeAllText(locale: Locale, count: number): string {
	const form = new Intl.PluralRules(locale).select(count) as 'one' | 'few' | 'many' | 'other';
	const n = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en')
		return `${n} ${count === 1 ? 'device' : 'devices'} will not connect until paired again. The log and the machine name stay.`;
	return {
		one: `${n} пристрій більше не підключиться, поки його не спарити знову. Журнал і назва машини лишаються.`,
		few: `${n} пристрої більше не підключаться, поки їх не спарити знову. Журнал і назва машини лишаються.`,
		many: `${n} пристроїв більше не підключаться, поки їх не спарити знову. Журнал і назва машини лишаються.`,
		other: `${n} пристрою більше не підключаться, поки їх не спарити знову. Журнал і назва машини лишаються.`,
	}[form];
}
/** spec/design-review#card: rows of a design review — «1 рядок», «3 рядки», «5 рядків» (rule 9). */
export function designRowCount(locale: Locale, count: number): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en') return `${number} ${count === 1 ? 'row' : 'rows'}`;
	return `${number} ${ukForm(count, { one: 'рядок', few: 'рядки', many: 'рядків', other: 'рядка' })}`;
}
/** spec/design-review#card: rows that match — «1 збігається», «3 збігаються». */
export function designMatchCount(locale: Locale, count: number): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en') return `${number} match`;
	return `${number} ${ukForm(count, { one: 'збігається', few: 'збігаються', many: 'збігаються', other: 'збігається' })}`;
}
/** spec/design-review#card: mismatched rows — «1 розбіжність», «3 розбіжності», «5 розбіжностей». */
export function designMismatchCount(locale: Locale, count: number): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en') return `${number} ${count === 1 ? 'mismatch' : 'mismatches'}`;
	return `${number} ${ukForm(count, { one: 'розбіжність', few: 'розбіжності', many: 'розбіжностей', other: 'розбіжності' })}`;
}
/** spec/design-review#card: «1 знімок», «2 знімки», «5 знімків». */
export function designShotCount(locale: Locale, count: number): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en') return `${number} ${count === 1 ? 'screenshot' : 'screenshots'}`;
	return `${number} ${ukForm(count, { one: 'знімок', few: 'знімки', many: 'знімків', other: 'знімка' })}`;
}
/** spec/design-review#card: «1 вузол Figma», «2 вузли Figma», «5 вузлів Figma». */
export function designNodeCount(locale: Locale, count: number): string {
	const number = new Intl.NumberFormat(locale).format(count);
	if (locale === 'en') return `${number} Figma ${count === 1 ? 'node' : 'nodes'}`;
	return `${number} ${ukForm(count, { one: 'вузол', few: 'вузли', many: 'вузлів', other: 'вузла' })} Figma`;
}

export function matchingPRCount(locale: Locale, n: number) {
	const count = new Intl.NumberFormat(locale).format(n);
	return locale === 'en'
		? 'Matches ' + count + (n === 1 ? ' open PR now' : ' open PRs now')
		: ukForm(n, {
				one: 'Зараз підходить ' + count + ' відкритий PR',
				few: 'Зараз підходять ' + count + ' відкриті PR',
				many: 'Зараз підходить ' + count + ' відкритих PR',
				other: 'Зараз підходить ' + count + ' відкритого PR',
			});
}

export function reviewerCount(
	locale: Locale,
	kind: 'fixed' | 'days' | 'timeout' | 'drafts' | 'open',
	count: number
) {
	const n = count.toLocaleString(locale);
	if (locale === 'en') {
		const days = n + (count === 1 ? ' day' : ' days');
		switch (kind) {
			case 'days':
				return days;
			case 'timeout':
				return 'No new commits for ' + days;
			case 'fixed':
				return findingCount(locale, count) + ' fixed';
			case 'open':
				return findingCount(locale, count) + ' open';
			case 'drafts':
				return draftCount(locale, count) + ' for you';
		}
	}
	const days = n + ' ' + ukForm(count, { one: 'день', few: 'дні', many: 'днів', other: 'дня' });
	switch (kind) {
		case 'days':
			return days;
		case 'timeout':
			return 'Немає нових комітів уже ' + days;
		case 'fixed':
			return 'Виправлено ' + findingCount(locale, count);
		case 'open':
			return 'Відкрито ' + findingCount(locale, count);
		case 'drafts':
			return draftCount(locale, count) + ' для тебе';
	}
}

export function offlineCopy(locale: Locale, milliseconds: number, count: number) {
	const hours = milliseconds >= 3600000;
	const time = Math.max(1, Math.round(milliseconds / (hours ? 3600000 : 60000)));
	const duration = t(locale, hours ? '{n} hr' : '{n} min').replace(
		'{n}',
		time.toLocaleString(locale)
	);
	const forms = {
		one: '{n} scheduled run was missed.',
		few: '{n} scheduled runs were missed. (few)',
		many: '{n} scheduled runs were missed. (many)',
		other: '{n} scheduled runs were missed.',
	} as const;
	const form = new Intl.PluralRules(locale).select(count) as keyof typeof forms;
	return {
		title: t(locale, 'Brigadir was offline for {t}.').replace('{t}', duration),
		note: t(locale, forms[form]).replace('{n}', count.toLocaleString(locale)),
	};
}
