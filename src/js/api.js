/** The only bridge between the interface and the backend. */

function invoke(command, args = {}) {
  return window.__TAURI__.core.invoke(command, args);
}

let platform = '';

/** Remembers the operating system the backend reported. */
export function setPlatform(name) {
  platform = name || '';
}

export const onAndroid = () => platform === 'android';

function toPath(result) {
  if (!result) return null;
  if (typeof result === 'string') return result;
  if (Array.isArray(result)) return toPath(result[0]);
  if (typeof result === 'object' && typeof result.path === 'string') return result.path;
  return null;
}

export const api = {
  startup: () => invoke('startup'),
  chapter: (module, book, chapter) => invoke('chapter', { module, book, chapter }),
  resolve: (module, refs) => invoke('resolve', { module, refs }),
  toCanon: (module, book, chapter, verse) => invoke('to_canon', { module, book, chapter, verse }),
  verseTexts: (module, refs) => invoke('verse_texts', { module, refs }),
  parallel: (modules, book, chapter) => invoke('parallel', { modules, book, chapter }),
  search: (query, modules, books, offset, limit) => invoke('search', { query, modules, books, offset, limit }),
  votd: (day) => invoke('votd', { day }),
  liturgy: (date) => invoke('liturgy', { date }),
  liturgyNotice: () => invoke('liturgy_notice'),
  saveUser: (data) => invoke('user_save', { data }),
  exportUser: (path) => invoke('user_export', { path }),
  importUser: (path) => invoke('user_import', { path }),
  librarySearch: (query, module = null, offset = 0, limit = 5) => invoke('library_search', { query, module, offset, limit }),
  mergeUser: (path) => invoke('user_merge', { path }),
  backups: () => invoke('user_backups'),
  restoreBackup: (name) => invoke('user_restore', { name }),
  saveSettings: (settings) => invoke('settings_save', { settings }),
  videos: () => invoke('videos_list'),
  importVideos: (path) => invoke('videos_import', { path }),
  openVideo: (id) => invoke('video_open', { id }),
  openChannel: (id) => invoke('channel_open', { id }),
  inspectImport: (path) => invoke('import_inspect', { path }),
  importModule: (path, choices) => invoke('import_module', { path, choices }),
  removeModule: (module) => invoke('module_remove', { module }),
  moduleReport: (module) => invoke('module_report', { module }),
  installModule: (path) => invoke('module_install', { path }),
  passage: (module, first, last) => invoke('passage', { module, first, last }),
  chapterWords: (module, book, chapter) => invoke('chapter_words', { module, book, chapter }),
  bookWords: (module, book) => invoke('book_words', { module, book }),
  wordStudy: (module, strong, lemma, gloss = '') => invoke('word_study', { module, strong, lemma, gloss }),
  commentary: (module, at) => invoke('commentary', { module, at }),
  commentaryStep: (module, at, forward) => invoke('commentary_step', { module, at, forward }),
  crossrefs: (at) => invoke('crossrefs', { at }),
  topics: (at) => invoke('topics', { at }),
  entry: (module, id) => invoke('entry', { module, id }),
  entryByKey: (module, key) => invoke('entry_by_key', { module, key }),
  lookup: (module, text, limit = 60) => invoke('lookup', { module, text, limit }),
  sections: (module, parent = null) => invoke('sections', { module, parent }),
  saveText: (path, text) => invoke('save_text', { path, text }),
  // Raw bytes: a JSON list of a million numbers took a minute on Android.
  savePng: (path, data) => invoke('save_png', { path, data }),
  protections: () => invoke('protections'),
  readText: (path) => invoke('read_text', { path }),
  apparatus: (at) => invoke('apparatus', { at }),
  harmony: (at) => invoke('harmony', { at }),
  synopsis: (first, last) => invoke('synopsis', { first, last }),
  atlasPlaces: (first, last) => invoke('atlas_places', { first, last }),
  atlasSearch: (text) => invoke('atlas_search', { text }),
  atlasTimeline: () => invoke('atlas_timeline'),
  atlasShapes: () => invoke('atlas_shapes'),
  booksCiting: (at) => invoke('books_citing', { at }),
  peopleIn: (first, last) => invoke('people_in', { first, last }),
  peopleSearch: (text) => invoke('people_search', { text }),
  person: (id) => invoke('person', { id }),
  verifyModule: (module) => invoke('module_verify', { module }),
  plans: () => invoke('plans'),
  planSchedule: (id) => invoke('plan_schedule', { id }),
  guide: () => invoke('guide'),
  printPage: (width, height) => invoke('print_page', { width, height }),
};

// Android's picker filters by MIME type, and these file types have none, so it offers every file.
export async function pickFile(title, filters) {
  return toPath(await invoke('plugin:dialog|open', { options: { title, multiple: false, directory: false, filters: onAndroid() ? [] : filters } }));
}

export async function pickFolder(title) {
  return toPath(await invoke('plugin:dialog|open', { options: { title, multiple: false, directory: true } }));
}

export async function pickSave(title, defaultPath, filters) {
  const kinds = onAndroid() ? [{ name: filters[0]?.name || 'File', extensions: ['application/octet-stream'] }] : filters;
  return toPath(await invoke('plugin:dialog|save', { options: { title, defaultPath, filters: kinds } }));
}

export async function ask(message, title = 'GRT Bible') {
  try {
    return await invoke('plugin:dialog|ask', { options: { message, title, kind: 'warning' } });
  } catch {
    return false;
  }
}

export async function tell(message, title = 'GRT Bible') {
  try {
    await invoke('plugin:dialog|message', { options: { message, title } });
  } catch {
    // A dialog that will not open must not stop the program.
  }
}
