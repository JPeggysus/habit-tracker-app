export const storageKey = 'habit-tracker.data';
export const emptyData = () => ({
  version: 7, habits: [], groups: [], ungroupedIndex: 0, tasks: [], journal: {}, notes: '', theme: 'system'
});

export function dateKey(date) {
  return [String(date.getFullYear()).padStart(4, '0'), date.getMonth() + 1, date.getDate()]
    .map(value => String(value).padStart(2, '0')).join('-');
}

export function fromKey(key) {
  return new Date(key + 'T12:00:00');
}

export function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function periodStart(date, mode) {
  if (mode === 'week') return addDays(date, -((date.getDay() + 6) % 7));
  const start = new Date(date);
  start.setDate(1);
  return start;
}

export function periodDays(date, mode) {
  const start = periodStart(date, mode);
  const end = new Date(start);
  end.setMonth(end.getMonth() + 1, 0);
  const count = mode === 'week' ? 7 : end.getDate();
  return Array.from({ length: count }, (_, index) => addDays(start, index));
}

export function movePeriod(date, mode, direction) {
  const start = periodStart(date, mode);
  if (mode === 'week') return addDays(start, direction * 7);
  start.setMonth(start.getMonth() + direction);
  return start;
}

export function summarize(records, today, start = '', end = today) {
  let done = 0;
  let marked = 0;
  let longest = 0;
  let run = 0;
  let previous = '';
  const yesterday = dateKey(addDays(fromKey(today), -1));
  for (const key of Object.keys(records).sort()) {
    if (key > today) break;
    if (key >= start && key <= end) {
      marked++;
      if (records[key] === 'done') done++;
    }
    if (records[key] !== 'done') continue;
    run = dateKey(addDays(fromKey(key), -1)) === previous ? run + 1 : 1;
    previous = key;
    longest = Math.max(longest, run);
  }
  const current = previous === today || (previous === yesterday && !records[today]) ? run : 0;
  return { done, marked, current, longest, percent: marked ? Math.round(done * 100 / marked) : null };
}

export const defaultRatingRange = Object.freeze({ min: 1, max: 10 });

export function validRatingRange(range) {
  return isObject(range) && Number.isSafeInteger(range.min) &&
    Number.isSafeInteger(range.max) && range.min < range.max;
}

export function ratingInRange(rating, { min, max }) {
  return Number.isSafeInteger(rating) && rating >= min && rating <= max;
}

export function summarizeRatings(records, start, today) {
  const ratings = Object.entries(records)
    .filter(([key]) => key >= start && key <= today)
    .map(([, rating]) => rating);
  const total = ratings.reduce((sum, rating) => sum + rating, 0);
  return { count: ratings.length, average: ratings.length ? total / ratings.length : null };
}

export function validDate(key) {
  return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && dateKey(fromKey(key)) === key;
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function subHabitsUnlocked(habit, date) {
  const record = habit.records[date];
  return habit.tracking === 'rating' ? record !== undefined : record === 'done';
}

function validSubHabits(habit) {
  if (!Array.isArray(habit.subHabits) || !isObject(habit.subHabitRecords)) return false;
  const ids = new Set();
  for (const subHabit of habit.subHabits) {
    if (!isObject(subHabit) || typeof subHabit.id !== 'string' || !subHabit.id || ids.has(subHabit.id) ||
        typeof subHabit.name !== 'string' || !subHabit.name.trim()) return false;
    ids.add(subHabit.id);
  }
  return Object.entries(habit.subHabitRecords).every(([date, selected]) =>
    validDate(date) && Array.isArray(selected) && new Set(selected).size === selected.length &&
    selected.every(id => ids.has(id)));
}

export function parseData(raw) {
  const value = JSON.parse(raw);
  if (!isObject(value) || ![1, 2, 3, 4, 5, 6, 7].includes(value.version) || !Array.isArray(value.habits) ||
      !isObject(value.journal) || (value.version >= 2 && typeof value.notes !== 'string') || !['system', 'light', 'dark'].includes(value.theme)) {
    throw new Error('This file is not a supported Habit Tracker backup.');
  }
  const legacyTracking = value.version === 1;
  const legacyGroups = value.version < 3;
  const legacyRatings = value.version < 5;
  if (legacyGroups) value.groups = [];
  if (!Array.isArray(value.groups)) throw new Error('The backup contains invalid habit groups.');
  if (value.version < 4) value.ungroupedIndex = 0;
  if (!Number.isInteger(value.ungroupedIndex) ||
      value.ungroupedIndex < 0 || value.ungroupedIndex > value.groups.length) {
    throw new Error('The backup contains an invalid group order.');
  }
  const groupIds = new Set();
  for (const group of value.groups) {
    if (!isObject(group) || typeof group.id !== 'string' || !group.id || groupIds.has(group.id) ||
        typeof group.name !== 'string' || !group.name.trim()) {
      throw new Error('The backup contains an invalid habit group.');
    }
    groupIds.add(group.id);
  }
  const ids = new Set();
  for (const habit of value.habits) {
    const tracking = legacyTracking ? 'check' : habit?.tracking;
    const range = legacyRatings ? defaultRatingRange : habit?.ratingRange;
    if (!['check', 'rating'].includes(tracking) || !isObject(habit) || typeof habit.id !== 'string' || !habit.id || ids.has(habit.id) ||
        typeof habit.name !== 'string' || !habit.name.trim() || typeof habit.archived !== 'boolean' ||
        (!legacyGroups && habit.groupId !== null && !groupIds.has(habit.groupId)) ||
        (tracking === 'rating' && !validRatingRange(range)) ||
        !isObject(habit.records) || !Object.entries(habit.records).every(([key, state]) =>
          validDate(key) && (tracking === 'check' ? ['done', 'missed'].includes(state) :
            ratingInRange(state, range)))) {
      throw new Error('The backup contains an invalid habit.');
    }
    if (value.version < 6) {
      habit.subHabits = [];
      habit.subHabitRecords = {};
    } else if (!validSubHabits(habit)) {
      throw new Error('The backup contains invalid sub-habits.');
    }
    if (legacyRatings && tracking === 'rating') habit.ratingRange = { ...defaultRatingRange };
    ids.add(habit.id);
  }
  if (!Object.entries(value.journal).every(([key, entry]) => validDate(key) && typeof entry === 'string')) {
    throw new Error('The backup contains an invalid journal entry.');
  }
  if (legacyTracking) {
    value.notes = '';
    for (const habit of value.habits) habit.tracking = 'check';
  }
  if (legacyGroups) {
    for (const habit of value.habits) habit.groupId = null;
  }
  if (value.version < 7) value.tasks = [];
  const taskIds = new Set();
  if (!Array.isArray(value.tasks)) throw new Error('The backup contains invalid tasks.');
  for (const task of value.tasks) {
    if (!isObject(task) || typeof task.id !== 'string' || !task.id || taskIds.has(task.id) ||
        typeof task.name !== 'string' || !task.name.trim() || !validDate(task.date) ||
        !['', 'done', 'missed'].includes(task.status)) {
      throw new Error('The backup contains an invalid task.');
    }
    taskIds.add(task.id);
  }
  value.version = 7;
  return value;
}
