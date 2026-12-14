import {
  storageKey, emptyData, parseData, dateKey, fromKey, addDays, periodDays, movePeriod, summarize, summarizeRatings,
  defaultRatingRange, validRatingRange, ratingInRange, subHabitsUnlocked, validDate
} from './model.js';

const view = document.querySelector('#view');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const navigation = document.querySelector('nav');
const tabs = [...navigation.querySelectorAll('button')];
const backupInput = document.querySelector('#backup');
let data = emptyData();
let storageError = '';
let readOnly = false;
let recovering = false;
let page = 'habits';
let mode = 'week';
let anchor = new Date();
let journalDate = dateKey(new Date());
let search = '';
let statsDays = 7;
let showArchived = false;
let latestToday = dateKey(new Date());
let taskUndo;

function hasPersonalData(state) {
  return state.habits.length > 0 || state.groups.length > 0 || state.tasks.length > 0 || Boolean(state.notes.trim()) ||
    Object.values(state.journal).some(entry => entry.trim());
}

function load() {
  try {
    const raw = localStorage.getItem(storageKey);
    data = raw === null ? emptyData() : parseData(raw);
    readOnly = false;
    recovering = !hasPersonalData(data) && data.startedFresh !== true;
    storageError = '';
  } catch {
    data = emptyData();
    readOnly = true;
    recovering = true;
    storageError = '';
  }
}

function save(update, { restore = false } = {}) {
  try {
    if (readOnly && !restore) throw new Error();
    const raw = localStorage.getItem(storageKey);
    const next = restore ? emptyData() : raw === null ? emptyData() : parseData(raw);
    if (!restore && !hasPersonalData(next) && hasPersonalData(data)) {
      load();
      queueMicrotask(() => {
        if (recovering && dialog.open) dialog.close();
        render();
      });
      return false;
    }
    const result = update(next) ?? next;
    if (result === false) return false;
    if (hasPersonalData(result)) delete result.startedFresh;
    localStorage.setItem(storageKey, JSON.stringify(result));
    data = result;
    storageError = '';
    readOnly = false;
    if (restore) recovering = !hasPersonalData(data);
    message('');
    return true;
  } catch {
    storageError = 'Could not save this change. Check available device storage and try again.';
    message(storageError);
    return false;
  }
}

const escapeText = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const today = () => dateKey(new Date());
const fmt = (date, options) => date.toLocaleDateString(undefined, options);
const longDate = key => fmt(fromKey(key), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const colors = ['sage', 'plum', 'sand', 'sky'];
const dot = index => '<span class="dot ' + colors[index % colors.length] + '" aria-hidden="true"></span>';

function message(text) {
  taskUndo = undefined;
  notice.textContent = dialog.open ? '' : text;
  const dialogNotice = dialog.querySelector('.dialog-notice');
  if (dialogNotice) dialogNotice.textContent = dialog.open ? text : '';
}

function segments(group, items, active) {
  return '<div class="segments" role="group" aria-label="' + group + '">' +
    items.map(([action, label]) => '<button data-action="' + action + '" aria-pressed="' +
      (action === active) + '">' + label + '</button>').join('') + '</div>';
}

function orderedGroups(state) {
  const groups = [...state.groups];
  groups.splice(state.ungroupedIndex, 0, { id: null, name: 'Ungrouped' });
  return groups;
}

function habitSections(habits) {
  const sections = orderedGroups(data).map(group => ({ ...group, habits: [] }));
  const byId = new Map(sections.map(section => [section.id, section]));
  habits.forEach(habit => byId.get(habit.groupId).habits.push(habit));
  return sections;
}

const taskMarks = { '': { symbol: '·', label: 'Open' }, done: { symbol: '✓', label: 'Done' },
  missed: { symbol: '×', label: 'Skipped' } };

function renderTasks(date, tasks) {
  if (!tasks.length) return '';
  return `<section class="panel task-panel" aria-labelledby="tasks-heading">
    <header><h2 id="tasks-heading">Tasks</h2>
      <p>${escapeText(fmt(fromKey(date), { weekday: 'short', month: 'short', day: 'numeric' }))}</p></header>
    <ul>${tasks.map(({ id, name, status }) => `<li>
      <button class="cell ${status}" data-action="cycle-task" data-id="${escapeText(id)}"
        aria-label="${escapeText(name + ': ' + taskMarks[status].label)}">${taskMarks[status].symbol}</button>
      <button class="task-name" data-action="edit-task" data-id="${escapeText(id)}"
        aria-label="${escapeText('Edit task: ' + name)}" aria-haspopup="dialog">${escapeText(name)}</button>
    </li>`).join('')}</ul>
  </section>`;
}

function renderHabits() {
  const days = periodDays(anchor, mode);
  const first = days[0];
  const last = days.at(-1);
  const dateLabel = mode === 'month' ? fmt(first, { month: 'long', year: 'numeric' }) :
    (first.getFullYear() !== last.getFullYear() ?
      fmt(first, { month: 'short', day: 'numeric', year: 'numeric' }) :
      fmt(first, { month: 'short', day: 'numeric' })) + ' – ' +
    fmt(last, { month: 'short', day: 'numeric', year: 'numeric' });
  const current = today();
  const selected = dateKey(anchor);
  const taskDays = new Map();
  const selectedTasks = [];
  for (const task of data.tasks) {
    if (task.date === selected) selectedTasks.push(task);
    taskDays.set(task.date, taskDays.get(task.date) || task.status === '');
  }
  const habits = data.habits.filter(habit => !habit.archived);
  const checkHabits = habits.filter(habit => habit.tracking === 'check');
  const ratingHabits = habits.filter(habit => habit.tracking === 'rating');
  const done = checkHabits.filter(habit => habit.records[current] === 'done').length;
  const rated = ratingHabits.filter(habit => habit.records[current] !== undefined).length;
  const progress = checkHabits.length ? Math.round(done * 100 / checkHabits.length) : 0;
  const headers = days.map(date => {
    const key = dateKey(date);
    const hasOpenTasks = taskDays.get(key);
    const state = hasOpenTasks === undefined ? '' : !hasOpenTasks ? 'settled' : key < current ? 'overdue' : 'open';
    const label = { settled: ', tasks dealt with', overdue: ', overdue tasks', open: ', open tasks' }[state] ?? '';
    return `<th scope="col" class="date-column ${key === current ? 'today' : ''}">
      <button class="date-picker ${state}" data-action="select-date" data-date="${key}"
        aria-label="${escapeText(longDate(key) + label)}" aria-pressed="${key === selected}"
        ${key === current ? 'aria-current="date"' : ''}>
        <span>${fmt(date, { weekday: 'short' }).slice(0, 2)}</span><b>${date.getDate()}</b>
      </button></th>`;
  }).join('');
  const renderCell = (habit, date) => {
    const key = dateKey(date);
    const state = habit.records[key];
    const rating = habit.tracking === 'rating';
    const label = rating ? (state === undefined ? 'Unrated' : state + ' on a scale from ' + ratingRangeLabel(habit.ratingRange)) :
      ({ done: 'Done', missed: 'Missed' }[state] ?? 'Blank');
    const opensEntry = rating || habit.subHabits.length > 0;
    const symbol = rating ? (state ?? '·') : ({ done: '✓', missed: '×' }[state] ?? '·');
    return `<td class="${key === current ? 'today' : ''}"><button class="cell ${rating ? (state !== undefined ? 'rated' : '') : (state ?? '')}"
      data-action="${opensEntry ? 'daily-entry' : 'cycle'}" data-id="${escapeText(habit.id)}" data-date="${key}"
      aria-label="${escapeText(habit.name + ', ' + longDate(key) + ': ' + label)}"
      ${opensEntry ? 'aria-haspopup="dialog"' : ''}>${symbol}</button></td>`;
  };
  const rows = habitSections(habits).filter(section => section.habits.length).map(section => `
    <tbody>
      ${data.groups.length ? `<tr class="grid-group"><th scope="rowgroup" colspan="${days.length + 1}">
        <span>${escapeText(section.name)}</span></th></tr>` : ''}
      ${section.habits.map((habit, index) => `<tr><th scope="row"><button class="row-name"
        data-action="edit" data-id="${escapeText(habit.id)}">${dot(index)}<span>${escapeText(habit.name)}</span></button></th>
        ${days.map(date => renderCell(habit, date)).join('')}</tr>`).join('')}
    </tbody>`).join('');
  return `
    <section class="heading habit-heading"><div><p class="eyebrow">${escapeText(fmt(new Date(), { weekday: 'long', month: 'long', day: 'numeric' }))}</p>
      <h1>Habits</h1></div><div class="habit-actions">
      <button class="primary" data-action="add">＋ Add habit</button>
      <button class="secondary" data-action="add-task" aria-haspopup="dialog">＋ Add task</button>
      </div></section>
    <section class="overview" aria-label="Today's progress">
      <div><h2>Today’s progress</h2>${checkHabits.length || !ratingHabits.length ? `<p><strong>${done}</strong> of ${checkHabits.length} habits complete</p>` : ''}
      ${ratingHabits.length ? `<p><strong>${rated}</strong> of ${ratingHabits.length} habits rated</p>` : ''}</div>
      ${checkHabits.length || !ratingHabits.length ? `<div class="progress-value"><b>${progress}%</b><progress value="${progress}" max="100" aria-label="Today's completion"></progress></div>` : ''}
    </section>
    <section class="panel">
      <div class="toolbar">${segments('Calendar view', [['week', 'Week'], ['month', 'Month']], mode)}
        <button class="plain" data-action="today">Today</button></div>
      <div class="period">
        <button class="icon" aria-label="Previous ${mode}" data-action="previous">‹</button>
        <h2>${escapeText(dateLabel)}</h2>
        <button class="icon" aria-label="Next ${mode}" data-action="next">›</button>
      </div>
      <div class="grid-scroll ${mode}" tabindex="0" aria-label="Habit calendar">
        <table style="--calendar-days: ${days.length}"><thead><tr><th scope="col">Habit</th>${headers}</tr></thead>
        ${rows}</table>
      </div>
      ${habits.length ? '' : '<div class="empty"><span aria-hidden="true">✓</span><h3>No active habits yet</h3><p>Add a habit to start tracking it.</p><button class="secondary" data-action="add">Add first habit</button></div>'}
    </section>
    <div class="section-end"><button class="plain" data-action="manage">Manage habits</button></div>
    ${renderTasks(selected, selectedTasks)}`;
}

function journalResults() {
  const query = search.trim().toLocaleLowerCase();
  const entries = Object.entries(data.journal).sort(([a], [b]) => b.localeCompare(a)).filter(([key, text]) =>
    text.trim() && (!query || (key + ' ' + longDate(key) + ' ' + text).toLocaleLowerCase().includes(query)));
  return entries.length ? entries.map(([key, entry]) =>
    '<button class="entry" data-action="journal-entry" data-date="' + key + '"><strong>' +
    escapeText(longDate(key)) + '</strong><span>' + escapeText(entry.trim()) + '</span></button>').join('') :
    '<p class="muted">' + (query ? 'No matching entries.' : 'Your saved entries will appear here.') + '</p>';
}

function renderJournal() {
  return `
    <section class="heading"><div><h1>Journal</h1><p class="muted">One entry per day.</p></div></section>
    <section class="panel pad">
      <div class="editor-head"><label for="journal-date">Entry date</label><input type="date" id="journal-date" value="${journalDate}" required>
      <button class="plain" data-action="journal-today">Today</button></div>
      <label class="sr-only" for="journal-text">Daily journal entry</label>
      <textarea id="journal-text" rows="8" placeholder="What’s on your mind?">${escapeText(data.journal[journalDate] || '')}</textarea>
      <p class="muted save-caption" id="journal-save">Changes save as you type.</p>
    </section>
    <section class="panel pad"><h2>Past entries</h2><label class="sr-only" for="search">Search entries</label>
    <input id="search" type="search" value="${escapeText(search)}" placeholder="Search entries">
    <div id="journal-results">${journalResults()}</div></section>`;
}

function renderNotes() {
  return `
    <section class="heading"><div><h1>Notes</h1><p class="muted">Reminders and instructions for yourself.</p></div></section>
    <section class="panel pad">
      <label class="sr-only" for="notes-text">Personal notes</label>
      <textarea id="notes-text" rows="10" placeholder="e.g. Keep my phone away while I work.">${'\n' + escapeText(data.notes)}</textarea>
      <p class="muted save-caption" id="notes-save">Changes save as you type.</p>
    </section>`;
}

function ratingRangeLabel({ min, max }) {
  return min + ' to ' + max;
}

function ratingStats(habit, start, current) {
  const { count, average } = summarizeRatings(habit.records, start, current);
  return `<dl><div><dt>Average rating (${ratingRangeLabel(habit.ratingRange)})</dt><dd>${average === null ? '—' : average.toFixed(1)}</dd></div>
    <div><dt>Days rated</dt><dd>${count}</dd></div></dl>`;
}

function renderStats() {
  const current = today();
  const start = statsDays ? dateKey(addDays(fromKey(current), 1 - statsDays)) : '';
  const stats = data.habits.map(habit => ({
    habit,
    check: habit.tracking === 'check' ? summarize(habit.records, current, start) : null
  }));
  const done = stats.reduce((total, { check }) => total + (check?.done ?? 0), 0);
  const marked = stats.reduce((total, { check }) => total + (check?.marked ?? 0), 0);
  return `
    <section class="heading"><div><h1>Statistics</h1><p class="muted">Completion, streaks and ratings.</p></div></section>
    <section class="overview"><div><h2>Overall completion</h2><p>${done} of ${marked} marked days complete</p></div>
      <div class="progress-value"><b>${marked ? Math.round(done * 100 / marked) + '%' : '—'}</b></div></section>
    <section class="panel pad"><div class="toolbar flush"><h2>By habit</h2>
      ${segments('Statistics period', [['stats-7', '7 days'], ['stats-30', '30 days'], ['stats-0', 'All time']], 'stats-' + statsDays)}</div>
      ${stats.map(({ habit, check }, index) => `<article class="stat-row">
        <h3>${dot(index)} ${escapeText(habit.name)} ${habit.archived ? '<small>Archived</small>' : ''}</h3>
        ${check ? `<dl><div><dt>Completion</dt><dd>${check.percent === null ? '—' : check.percent + '%'}</dd></div>
        <div><dt>Current streak</dt><dd>${check.current}d</dd></div><div><dt>Best streak</dt><dd>${check.longest}d</dd></div></dl>`
          : ratingStats(habit, start, current)}</article>`).join('') ||
        '<p class="muted">Add a habit to see its statistics here.</p>'}
      <p class="muted">Completion uses marked days through today. A missed or blank past day breaks a streak. Streaks use your full history.</p>
    </section>`;
}

function renderRecovery() {
  return `<section class="panel pad recovery">
    <h1>${readOnly ? 'Saved data couldn’t be read' : 'No saved data found on this device'}</h1>
    <p>${readOnly ? 'Choose an existing JSON backup to recover your tracker.' :
      'If you’ve used Habit Tracker before, choose your existing JSON backup. If you’re setting up a new tracker, you can start fresh.'}</p>
    <p class="muted">Export is unavailable until there’s personal data to back up.</p>
    <div class="actions">
      <button class="primary" data-action="import">Restore backup</button>
      ${readOnly ? '' : '<button class="secondary" data-action="start-fresh">Start fresh</button>'}
    </div>
  </section>`;
}

function renderSettings() {
  return `
    <section class="heading"><div><h1>Settings</h1></div></section>
    <section class="panel pad"><h2>Appearance</h2>
      ${segments('Appearance', [['theme-system', 'System'], ['theme-light', 'Light'], ['theme-dark', 'Dark']], 'theme-' + data.theme)}</section>
    <section class="panel pad"><h2>Daily reminder</h2>
      <p>Use Apple Reminders for a daily notification at the time you choose.</p>
      <ol><li>Copy this app’s link.</li><li>In Reminders, create a reminder called “Log habits” and paste the link into its URL or notes.</li>
      <li>Set a time and choose Repeat → Daily.</li></ol>
      <button class="secondary" data-action="copy">Copy app link</button>
      <details><summary>Set up with Shortcuts</summary><p>In Shortcuts → Automation, create a Time of Day automation. Choose Daily and Run Immediately. Add a Show Notification action with the text “Log today’s habits.”</p></details>
    </section>
    <section class="panel pad"><h2>Backup and restore</h2>
      <p>Your habits and journal are stored on this device. Save a JSON backup before switching devices, changing the site URL, or clearing Safari data.</p>
      <div class="actions"><button class="secondary" data-action="export" ${hasPersonalData(data) ? '' : 'disabled'}>Export backup</button>
      <button class="secondary" data-action="import">Restore backup</button></div>
      <p class="muted">${hasPersonalData(data) ? 'To replace a backup in Files, save to the same folder and choose Replace if prompted.' :
        'There’s no personal data to export yet. Restore your previous backup here if you have one.'}</p>
    </section>
    <section class="panel pad"><h2>Install on iPhone</h2>
      <p>In Safari, tap Share → Add to Home Screen. Enable Open as Web App if shown, then tap Add. Open the Home Screen app online once to prepare offline use.</p>
    </section>`;
}

function applyTheme() {
  document.documentElement.dataset.theme = data.theme;
  const dark = data.theme === 'dark' || (data.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]').content = dark ? '#171d1a' : '#f5f5ef';
}

function render(options = {}) {
  const scroll = view.querySelector('.grid-scroll')?.scrollLeft ?? 0;
  applyTheme();
  navigation.hidden = recovering;
  if (recovering) {
    view.innerHTML = renderRecovery();
    if (storageError) message(storageError);
    return;
  }
  tabs.forEach(tab => {
    if (tab.dataset.page === page) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  view.innerHTML = ({ habits: renderHabits, journal: renderJournal, notes: renderNotes, stats: renderStats, settings: renderSettings })[page]();
  const grid = view.querySelector('.grid-scroll');
  if (grid) {
    if (options.keepScroll) grid.scrollLeft = scroll;
    else {
      const selected = grid.querySelector('.date-picker[aria-pressed="true"]')?.closest('th');
      if (selected && (mode === 'month' || selected.offsetLeft + selected.offsetWidth > grid.clientWidth)) {
        const labelWidth = grid.querySelector('thead th').offsetWidth;
        const center = (grid.clientWidth + labelWidth - selected.offsetWidth) / 2;
        grid.scrollLeft = Math.max(0, selected.offsetLeft - center);
      }
    }
  }
  if (storageError) message(storageError);
}

function openDialog(title, content) {
  dialog.innerHTML = '<div class="dialog-head"><h2 id="dialog-title">' + title +
    '</h2><button class="icon" data-action="close" aria-label="Close">×</button></div>' + content + '<p class="dialog-notice" role="status"></p>';
  dialog.setAttribute('aria-labelledby', 'dialog-title');
  if (!dialog.open) dialog.showModal();
}

function editTask(task) {
  const id = escapeText(task?.id ?? '');
  openDialog(task ? 'Edit task' : 'Add task', `<form id="task-form" data-id="${id}">
    <label for="task-name">Task</label>
    <input id="task-name" name="name" required value="${escapeText(task?.name ?? '')}">
    ${task ? '' : `<label for="task-date">Date</label>
      <input id="task-date" type="date" name="date" required value="${dateKey(anchor)}">`}
    <div class="actions">
      <button class="primary" type="submit">${task ? 'Save' : 'Add task'}</button>
      ${task ? `<button class="secondary" type="button" data-action="reschedule-task" data-id="${id}">Reschedule</button>
        <button class="danger" type="button" data-action="delete-task" data-id="${id}">Delete</button>` : ''}
    </div>
  </form>`);
  dialog.querySelector('#task-name').focus();
}

const tomorrow = () => dateKey(addDays(new Date(), 1));

function rescheduleTask(task) {
  const id = escapeText(task.id);
  const nextDay = tomorrow();
  openDialog('Reschedule task', `<form id="reschedule-form" data-id="${id}">
    <div class="actions">
      <button class="secondary" type="button" data-action="task-tomorrow" data-id="${id}">Tomorrow</button>
    </div>
    <label for="task-date">Choose a date</label>
    <input id="task-date" type="date" name="date" min="${nextDay}" required value="${task.date > nextDay ? task.date : nextDay}">
    <div class="actions"><button class="primary" type="submit">Move task</button></div>
  </form>`);
}

function focusTask(id, action, preventScroll = true) {
  const target = [...view.querySelectorAll(`[data-action="${action}"]`)].find(button => button.dataset.id === id)
    ?? view.querySelector('.date-picker[aria-pressed="true"]');
  target?.focus({ preventScroll });
}

function changeTaskDate(id, date) {
  if (!validDate(date) || date < tomorrow()) {
    message('Choose a future date.');
    return;
  }
  let previousDate;
  if (!save(next => {
    const task = next.tasks.find(item => item.id === id);
    if (!task) return false;
    previousDate = task.date;
    task.date = date;
  })) return;
  dialog.close();
  render({ keepScroll: true });
  focusTask(id, 'edit-task');
  if (previousDate !== date) offerTaskUndo('Task moved.', { id, date, previousDate });
}

function deleteTask(id) {
  let removed;
  let index;
  if (!save(next => {
    index = next.tasks.findIndex(item => item.id === id);
    if (index < 0) return false;
    [removed] = next.tasks.splice(index, 1);
    if (!hasPersonalData(next)) next.startedFresh = true;
  })) return;
  dialog.close();
  render({ keepScroll: true });
  focusTask(id, 'edit-task');
  offerTaskUndo('Task deleted.', { id, removed, index });
}

function offerTaskUndo(text, change) {
  message(text + ' ');
  taskUndo = change;
  const button = document.createElement('button');
  button.textContent = 'Undo';
  button.dataset.action = 'undo-task';
  notice.append(button);
}

function undoTask() {
  const change = taskUndo;
  if (!change) return;
  const undone = save(next => {
    const task = next.tasks.find(item => item.id === change.id);
    if (change.removed && !task) next.tasks.splice(change.index, 0, change.removed);
    else if (!change.removed && task?.date === change.date) task.date = change.previousDate;
    else return false;
  });
  if (undone) {
    render({ keepScroll: true });
    focusTask(change.id, 'edit-task');
  } else if (!storageError) message('This task has already changed.');
}

function orderButtons(item, index, total, prefix = '') {
  return ['up', 'down'].map((direction, offset) => `<button class="icon"
    data-action="${prefix}${direction}" data-id="${escapeText(item.id ?? '')}"
    aria-label="${escapeText('Move ' + (prefix ? 'group ' : '') + item.name + ' ' + direction)}"
    ${index === (offset === 0 ? 0 : total - 1) ? 'disabled' : ''}>${offset === 0 ? '↑' : '↓'}</button>`).join('');
}

function renderManager(previousButton) {
  const list = data.habits.filter(habit => habit.archived === showArchived);
  const sections = habitSections(list).filter(section => section.habits.length || (!showArchived && data.groups.length));
  openDialog('Manage habits', `
    <div class="manager-toolbar">
      ${segments('Habit status', [['active', 'Active'], ['archived', 'Archived']], showArchived ? 'archived' : 'active')}
      ${showArchived ? '' : '<button class="secondary" data-action="add-group">＋ Add group</button>'}
    </div>
    <div class="manage-list">
      ${sections.map((section, index) => `<section class="manage-section">
        ${data.groups.length ? `<div class="manage-row manage-group">
          ${section.id && !showArchived ? `<button class="row-name" data-action="edit-group" data-id="${escapeText(section.id)}"
            aria-label="${escapeText('Edit group ' + section.name)}"><span>${escapeText(section.name)}</span></button>`
            : `<h3>${escapeText(section.name)}</h3>`}
          ${showArchived ? '' : orderButtons(section, index, sections.length, 'group-')}
        </div>` : ''}
        ${section.habits.map((habit, index) => `<div class="manage-row"><button class="row-name"
          data-action="edit" data-id="${escapeText(habit.id)}">${dot(index)}<span>${escapeText(habit.name)}</span></button>
          ${showArchived ? '' : orderButtons(habit, index, section.habits.length)}
        </div>`).join('') || '<p class="muted manage-empty">No habits in this group.</p>'}
      </section>`).join('') || `<p class="muted">No ${showArchived ? 'archived' : 'active'} habits.</p>`}
    </div>
    <button class="primary" data-action="add">＋ Add habit</button>`);
  if (previousButton) {
    const { id, action } = previousButton.dataset;
    const buttons = [...dialog.querySelectorAll('button[data-id]')].filter(button => button.dataset.id === id);
    (buttons.find(button => button.dataset.action === action && !button.disabled) ?? buttons.find(button => !button.disabled))?.focus();
  }
}

function editGroup(group) {
  openDialog(group ? 'Edit group' : 'New group', `
    <form id="group-form" data-id="${escapeText(group?.id ?? '')}">
      <label for="group-name">Group name</label>
      <input type="text" id="group-name" name="name" value="${escapeText(group?.name ?? '')}" required placeholder="e.g. Sleep">
      <div class="actions">
        <button class="primary" type="submit">${group ? 'Save group' : 'Add group'}</button>
        ${group ? `<button class="secondary" type="button" data-action="confirm-remove-group"
          data-id="${escapeText(group.id)}">Remove group</button>` : ''}
      </div>
    </form>`);
  dialog.querySelector('#group-name').focus();
}

function swapNeighbors(items, item, neighbor) {
  if (!neighbor) return;
  const from = items.indexOf(item);
  const to = items.indexOf(neighbor);
  [items[from], items[to]] = [items[to], items[from]];
}

function subHabitField({ id, name }) {
  return `<div class="sub-habit-field">
    <input name="sub-habit" data-id="${escapeText(id)}" value="${escapeText(name)}" aria-label="Sub-habit name" required>
    <button type="button" class="secondary" data-action="remove-sub-habit">Remove</button>
  </div>`;
}

function editHabit(habit, fromManager) {
  openDialog(habit ? 'Edit habit' : 'New habit', `
    <form id="habit-form" data-id="${escapeText(habit?.id || '')}" data-from-manager="${fromManager}">
      <label for="habit-name">Habit name</label>
      <input id="habit-name" name="name" value="${escapeText(habit?.name || '')}" required autofocus placeholder="e.g. Read for 10 minutes">
      ${habit ? '' : `<label for="habit-tracking">Tracking type</label>
      <select id="habit-tracking" name="tracking">
        <option value="check">Check or X</option>
        <option value="rating">1–10 rating</option>
      </select>`}
      ${habit?.tracking === 'rating' ? `<fieldset class="rating-range">
        <legend>Rating range</legend>
        <label>Minimum<input name="minimum" type="number" step="1" value="${habit.ratingRange.min}" required></label>
        <label>Maximum<input name="maximum" type="number" step="1" value="${habit.ratingRange.max}" required></label>
      </fieldset>` : ''}
      ${data.groups.length ? `<label for="habit-group">Group</label>
      <select id="habit-group" name="group">
        ${orderedGroups(data).map(group => `<option value="${escapeText(group.id ?? '')}"
          ${group.id === (habit?.groupId ?? null) ? 'selected' : ''}>${escapeText(group.name)}</option>`).join('')}
      </select>` : ''}
      <fieldset class="sub-habits">
        <legend>Sub-habits</legend>
        <div id="sub-habit-fields">${(habit?.subHabits ?? []).map(subHabitField).join('')}</div>
        <button class="secondary" type="button" data-action="add-sub-habit">Add sub-habit</button>
        ${habit?.subHabits.length ? '<p class="muted">Saving after removing a sub-habit also removes its recorded selections.</p>' : ''}
      </fieldset>
      <div class="actions"><button class="primary" type="submit">${habit ? 'Save habit' : 'Add habit'}</button>
      ${habit ? `<button class="secondary" type="button" data-action="archive" data-id="${escapeText(habit.id)}">${habit.archived ? 'Unarchive' : 'Archive'}</button>
      <button class="danger" type="button" data-action="confirm-delete" data-id="${escapeText(habit.id)}">Delete</button>` : ''}</div>
    </form>`);
  dialog.querySelector('#habit-name').focus();
}

function updateHabit(id, change) {
  return save(next => {
    const habit = next.habits.find(item => item.id === id);
    if (habit) return change(habit, next);
  });
}

function ratingPicker(habit, date, attrs) {
  const { min, max } = habit.ratingRange;
  const rangeLabel = ratingRangeLabel(habit.ratingRange);
  const count = max - min + 1;
  return count <= 20 && min >= -999 && max <= 9999 ? `
    <div class="rating-picker" role="group" aria-label="Choose a rating from ${rangeLabel}">
      ${Array.from({ length: count }, (_, index) => {
        const value = min + index;
        return `<button class="secondary" data-action="set-rating" ${attrs} data-rating="${value}"
          aria-pressed="${value === habit.records[date]}">${value}</button>`;
      }).join('')}
    </div>` : `<form id="rating-form" ${attrs}>
      <label for="rating-value">Rating (${rangeLabel})</label>
      <input id="rating-value" type="number" name="rating" min="${min}" max="${max}" step="1"
        value="${habit.records[date] ?? ''}" required>
      <button class="primary" type="submit">Save rating</button>
    </form>`;
}

function renderDailyEntry(habit, date) {
  const attrs = `data-id="${escapeText(habit.id)}" data-date="${date}"`;
  const rating = habit.tracking === 'rating';
  const state = habit.records[date];
  const status = rating ? `${ratingPicker(habit, date, attrs)}
    <div class="actions rating-clear"><button class="secondary" data-action="set-rating" ${attrs}
      data-rating="">Clear rating</button></div>` : `
    <div class="segments" role="group" aria-label="Habit status">
      ${[['done', 'Done'], ['missed', 'Missed'], ['', 'Blank']].map(([value, label]) =>
        `<button data-action="set-check" ${attrs} data-state="${value}"
          aria-pressed="${value === (state ?? '')}">${label}</button>`).join('')}
    </div>`;
  const selected = new Set(habit.subHabitRecords[date]);
  const checklist = subHabitsUnlocked(habit, date) ? `<fieldset class="sub-habits daily-sub-habits">
    <legend>Sub-habits</legend>
    ${habit.subHabits.map(item => `<label class="sub-habit-check">
      <input type="checkbox" ${attrs} data-sub-habit="${escapeText(item.id)}" ${selected.has(item.id) ? 'checked' : ''}>
      <span>${escapeText(item.name)}</span></label>`).join('')}
    </fieldset>` : `<p class="muted daily-sub-habits">${rating ?
      'Enter a score to see sub-habits.' : 'Mark this habit Done to see sub-habits.'}</p>`;
  openDialog(escapeText(rating ? 'Rate ' + habit.name : habit.name),
    `<p>${escapeText(longDate(date))}</p>${status}${habit.subHabits.length ? checklist : ''}`);
}

function setDailyRecord(id, date, tracking, value) {
  if (!updateHabit(id, habit => {
    if (habit.tracking !== tracking) return false;
    if (value === null) delete habit.records[date];
    else {
      if (tracking === 'rating' && !ratingInRange(value, habit.ratingRange)) {
        message('Enter a whole-number rating from ' + ratingRangeLabel(habit.ratingRange) + '.');
        return false;
      }
      habit.records[date] = value;
    }
  })) return;
  render({ keepScroll: true });
  const habit = data.habits.find(item => item.id === id);
  if (habit?.subHabits.length) {
    renderDailyEntry(habit, date);
    (dialog.querySelector('[aria-pressed="true"]') ?? dialog.querySelector('#rating-value') ??
      dialog.querySelector('[data-action="close"]')).focus({ preventScroll: true });
    return;
  }
  dialog.close();
  [...view.querySelectorAll('[data-action="daily-entry"]')].find(cell =>
    cell.dataset.id === id && cell.dataset.date === date)?.focus({ preventScroll: true });
}

function changePage(next) {
  if (next === 'habits' && page !== next) anchor = new Date();
  page = next;
  render();
  window.scrollTo(0, 0);
}

let pendingBackup;
document.body.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.page) {
    changePage(button.dataset.page);
    return;
  }
  const { action, id, date } = button.dataset;
  if (!action) return;
  switch (action) {
    case 'week': case 'month': mode = action; break;
    case 'previous': case 'next': anchor = movePeriod(anchor, mode, action === 'previous' ? -1 : 1); break;
    case 'today': anchor = new Date(); break;
    case 'select-date':
      anchor = fromKey(date);
      render({ keepScroll: true });
      view.querySelector('.date-picker[aria-pressed="true"]').focus({ preventScroll: true });
      return;
    case 'add': editHabit(null, dialog.contains(button)); return;
    case 'add-task': editTask(); return;
    case 'edit-task': case 'reschedule-task': {
      const task = data.tasks.find(item => item.id === id);
      if (task) {
        if (action === 'edit-task') editTask(task);
        else rescheduleTask(task);
      }
      return;
    }
    case 'task-tomorrow': changeTaskDate(id, tomorrow()); return;
    case 'delete-task': deleteTask(id); return;
    case 'undo-task': undoTask(); return;
    case 'cycle-task':
      if (save(next => {
        const task = next.tasks.find(item => item.id === id);
        if (!task) return false;
        task.status = { '': 'done', done: 'missed', missed: '' }[task.status];
      })) {
        render({ keepScroll: true });
        focusTask(id, 'cycle-task');
      }
      return;
    case 'edit': {
      const habit = data.habits.find(item => item.id === id);
      if (habit) editHabit(habit, dialog.contains(button));
      return;
    }
    case 'close': dialog.close(); return;
    case 'manage': showArchived = false; renderManager(); return;
    case 'active': case 'archived': showArchived = action === 'archived'; renderManager(); return;
    case 'add-group': editGroup(); return;
    case 'edit-group': {
      const group = data.groups.find(item => item.id === id);
      if (group) editGroup(group);
      return;
    }
    case 'confirm-remove-group':
      openDialog('Remove group?', `<p>Habits in this group will move to Ungrouped and keep their history.</p>
        <div class="actions"><button class="secondary" data-action="edit-group" data-id="${escapeText(id)}">Cancel</button>
        <button class="danger" data-action="remove-group" data-id="${escapeText(id)}">Remove group</button></div>`);
      return;
    case 'remove-group':
      if (save(next => {
        const index = next.groups.findIndex(group => group.id === id);
        if (index === -1) return;
        next.groups.splice(index, 1);
        if (index < next.ungroupedIndex) next.ungroupedIndex--;
        for (const habit of next.habits) if (habit.groupId === id) habit.groupId = null;
      })) { render({ keepScroll: true }); renderManager(); }
      return;
    case 'group-up': case 'group-down':
      if (save(next => {
        const groups = orderedGroups(next);
        const index = groups.findIndex(group => group.id === (id || null));
        if (index === -1) return;
        swapNeighbors(groups, groups[index], groups[index + (action === 'group-up' ? -1 : 1)]);
        next.ungroupedIndex = groups.findIndex(group => group.id === null);
        next.groups = groups.filter(group => group.id !== null);
      })) { render({ keepScroll: true }); renderManager(button); }
      return;
    case 'up': case 'down':
      if (updateHabit(id, (habit, next) => {
        if (habit.archived) return;
        const peers = next.habits.filter(item => !item.archived && item.groupId === habit.groupId);
        const neighbor = peers[peers.indexOf(habit) + (action === 'up' ? -1 : 1)];
        swapNeighbors(next.habits, habit, neighbor);
      })) { render({ keepScroll: true }); renderManager(button); }
      return;
    case 'archive':
      if (updateHabit(id, habit => { habit.archived = !habit.archived; })) dialog.close();
      break;
    case 'confirm-delete':
      openDialog('Delete habit?', '<p>This permanently removes the habit and its recorded days.</p>' +
        '<button class="danger" data-action="delete" data-id="' + escapeText(id) + '">Delete habit</button>');
      return;
    case 'delete':
      if (updateHabit(id, (habit, next) => { next.habits.splice(next.habits.indexOf(habit), 1); })) dialog.close();
      break;
    case 'add-sub-habit': {
      const fields = dialog.querySelector('#sub-habit-fields');
      fields.insertAdjacentHTML('beforeend', subHabitField({ id: crypto.randomUUID(), name: '' }));
      fields.lastElementChild.querySelector('input').focus();
      return;
    }
    case 'remove-sub-habit': {
      const row = button.closest('.sub-habit-field');
      const next = row.nextElementSibling ?? row.previousElementSibling;
      row.remove();
      (next?.querySelector('input') ?? dialog.querySelector('[data-action="add-sub-habit"]')).focus();
      return;
    }
    case 'daily-entry': {
      const habit = data.habits.find(item => item.id === id);
      if (habit) renderDailyEntry(habit, date);
      return;
    }
    case 'set-check':
      setDailyRecord(id, date, 'check', button.dataset.state || null);
      return;
    case 'set-rating':
      setDailyRecord(id, date, 'rating', button.dataset.rating === '' ? null : Number(button.dataset.rating));
      return;
    case 'cycle':
      if (updateHabit(id, habit => {
        const state = habit.records[date];
        if (state === 'missed') delete habit.records[date];
        else habit.records[date] = state === 'done' ? 'missed' : 'done';
      })) {
        const focused = document.activeElement === button;
        render({ keepScroll: true });
        if (focused) view.querySelectorAll('[data-action="cycle"]').forEach(cell => {
          if (cell.dataset.id === id && cell.dataset.date === date) cell.focus({ preventScroll: true });
        });
      }
      return;
    case 'journal-today': journalDate = today(); break;
    case 'journal-entry': journalDate = date; break;
    case 'copy':
      try {
        await navigator.clipboard.writeText(new URL('./', location.href).href);
        message('App link copied.');
      } catch {
        openDialog('App link', '<label for="app-link">Select and copy this link</label>' +
          '<input id="app-link" readonly value="' + escapeText(new URL('./', location.href).href) + '">');
        dialog.querySelector('#app-link').select();
      }
      return;
    case 'export': {
      load();
      if (!hasPersonalData(data)) {
        render();
        return;
      }
      const file = new File([JSON.stringify(data, null, 2)], 'habit-tracker-backup.json', { type: 'application/json' });
      const shareData = { files: [file] };
      if (navigator.canShare?.(shareData)) {
        try {
          await navigator.share(shareData);
          return;
        } catch (error) {
          if (error.name === 'AbortError') return;
        }
      }
      const link = document.createElement('a');
      const url = URL.createObjectURL(file);
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      message('Backup download started.');
      return;
    }
    case 'start-fresh':
      if (recovering && !readOnly && save(next => { next.startedFresh = true; })) {
        recovering = false;
        changePage('habits');
      }
      return;
    case 'import': backupInput.click(); return;
    case 'restore': {
      const fromRecovery = recovering;
      if (pendingBackup && save(() => pendingBackup, { restore: true })) {
        pendingBackup = undefined;
        dialog.close();
        if (fromRecovery) changePage('habits');
        else render();
        message('Backup restored.');
      }
      return;
    }
    default:
      if (action.startsWith('theme-')) save(next => { next.theme = action.slice(6); });
      if (action.startsWith('stats-')) statsDays = Number(action.slice(6));
  }
  render();
});

dialog.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const fields = new FormData(form);
  if (form.id === 'rating-form') {
    setDailyRecord(form.dataset.id, form.dataset.date, 'rating', Number(fields.get('rating')));
    return;
  }
  if (form.id === 'reschedule-form') {
    changeTaskDate(form.dataset.id, fields.get('date'));
    return;
  }
  const name = fields.get('name').trim();
  if (!name) { form.querySelector('input').focus(); return; }
  const id = form.dataset.id;
  if (form.id === 'task-form') {
    const date = fields.get('date');
    if (!id && !validDate(date)) {
      message('Choose a valid date.');
      return;
    }
    const taskId = id || crypto.randomUUID();
    if (save(next => {
      if (!id) next.tasks.push({ id: taskId, name, date, status: '' });
      else {
        const task = next.tasks.find(item => item.id === id);
        if (!task) return false;
        task.name = name;
      }
    })) {
      dialog.close();
      const stayOnDate = Boolean(id) || date === dateKey(anchor);
      if (!id) anchor = fromKey(date);
      render({ keepScroll: stayOnDate });
      focusTask(taskId, 'edit-task', Boolean(id));
    }
    return;
  }
  const groupForm = form.id === 'group-form';
  const subHabits = [...form.querySelectorAll('[name="sub-habit"]')].map(input => ({
    id: input.dataset.id, name: input.value.trim()
  }));
  if (subHabits.some(item => !item.name)) {
    message('Give each sub-habit a name or remove it.');
    return;
  }
  const ok = save(next => {
    if (groupForm) {
      if (!id) next.groups.push({ id: crypto.randomUUID(), name });
      else {
        const group = next.groups.find(item => item.id === id);
        if (group) group.name = name;
      }
      return;
    }
    const groupId = next.groups.find(group => group.id === fields.get('group'))?.id ?? null;
    if (!id) {
      const tracking = fields.get('tracking');
      const habit = { id: crypto.randomUUID(), name, groupId, tracking, archived: false, records: {}, subHabits, subHabitRecords: {} };
      if (tracking === 'rating') habit.ratingRange = { ...defaultRatingRange };
      next.habits.push(habit);
      return;
    }
    const habit = next.habits.find(item => item.id === id);
    if (!habit) return;
    if (habit.tracking === 'rating' && fields.has('minimum')) {
      const range = { min: Number(fields.get('minimum')), max: Number(fields.get('maximum')) };
      if (!validRatingRange(range)) {
        message('Enter whole numbers with the minimum lower than the maximum.');
        return false;
      }
      const conflicts = Object.entries(habit.records).filter(([, score]) => !ratingInRange(score, range));
      if (conflicts.length) {
        const examples = conflicts.slice(0, 3).map(([date, score]) => score + ' on ' + longDate(date)).join(' · ');
        const more = conflicts.length > 3 ? ' and ' + (conflicts.length - 3) + ' more' : '';
        message('Range not changed. Edit or clear the ratings outside it first. ' + examples + more + '.');
        return false;
      }
      habit.ratingRange = range;
    }
    habit.name = name;
    habit.subHabits = subHabits;
    const retainedIds = new Set(subHabits.map(item => item.id));
    for (const [date, selected] of Object.entries(habit.subHabitRecords)) {
      const retained = selected.filter(id => retainedIds.has(id));
      if (retained.length) habit.subHabitRecords[date] = retained;
      else delete habit.subHabitRecords[date];
    }
    if (habit.groupId !== groupId && fields.has('group')) {
      habit.groupId = groupId;
      next.habits.splice(next.habits.indexOf(habit), 1);
      next.habits.push(habit);
    }
  });
  if (ok) {
    if (groupForm || form.dataset.fromManager === 'true') renderManager();
    else dialog.close();
    render({ keepScroll: true });
  }
});

dialog.addEventListener('change', event => {
  const input = event.target;
  const { id, date, subHabit } = input.dataset;
  if (!subHabit) return;
  if (!updateHabit(id, habit => {
    if (!subHabitsUnlocked(habit, date) || !habit.subHabits.some(item => item.id === subHabit)) {
      message('Reopen this entry to see the current sub-habits.');
      return false;
    }
    const selected = new Set(habit.subHabitRecords[date]);
    if (input.checked) selected.add(subHabit);
    else selected.delete(subHabit);
    if (selected.size) habit.subHabitRecords[date] = [...selected];
    else delete habit.subHabitRecords[date];
  })) input.checked = !input.checked;
});

view.addEventListener('input', event => {
  const { id, value } = event.target;
  if (id === 'notes-text') {
    const saved = save(next => { next.notes = value; });
    view.querySelector('#notes-save').textContent = saved ? 'Saved on this device.' : storageError;
    return;
  }
  if (id === 'search') search = value;
  else if (id === 'journal-text') {
    const saved = save(next => {
      if (value.trim()) next.journal[journalDate] = value;
      else delete next.journal[journalDate];
    });
    view.querySelector('#journal-save').textContent = saved ? 'Saved on this device.' : storageError;
  } else return;
  view.querySelector('#journal-results').innerHTML = journalResults();
});

view.addEventListener('change', event => {
  const input = event.target;
  if (input.id === 'journal-date' && input.value && input.validity.valid) {
    journalDate = input.value;
    render();
  }
});

backupInput.addEventListener('change', async () => {
  const file = backupInput.files[0];
  if (!file) return;
  pendingBackup = undefined;
  try {
    const backup = parseData(await file.text());
    if (recovering && !hasPersonalData(backup)) {
      message('This backup has no habits, groups, tasks, journal entries, or notes. Choose another backup or start fresh if available.');
      return;
    }
    delete backup.startedFresh;
    pendingBackup = backup;
    openDialog('Restore backup?', '<p>This replaces the habits, sub-habits, groups, tasks, journal, notes, and appearance settings on this device.</p>' +
      '<button class="danger" data-action="restore">Replace with backup</button>');
  } catch (error) {
    message(error instanceof SyntaxError ? 'This file is not valid JSON.' : error.message);
  } finally {
    backupInput.value = '';
  }
});

window.addEventListener('storage', event => {
  if (event.key === storageKey || event.key === null) {
    load();
    if (recovering && dialog.open) dialog.close();
    if (recovering || !['journal-text', 'notes-text'].includes(document.activeElement?.id)) {
      message('');
      render({ keepScroll: true });
    }
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const wasRecovering = recovering;
  const wasReadOnly = readOnly;
  load();
  if (recovering !== wasRecovering || readOnly !== wasReadOnly) {
    if (recovering && dialog.open) dialog.close();
    message('');
    render({ keepScroll: true });
  }
  if (today() === latestToday) return;
  if (dateKey(anchor) === latestToday) anchor = new Date();
  if (journalDate === latestToday) journalDate = today();
  latestToday = today();
  if (page !== 'notes') render();
});

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
load();
render();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() =>
    message('Offline setup failed. Open the app over HTTPS and reload to try again.'));
}
