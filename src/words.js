// The app speaks plain words. People who know Getting Things Done can switch its own terms on in Settings.
// Only what's shown changes: the saved data, section ids and what the AI is asked for stay the same.

let gtd = () => false;
/** store.js says how to read the setting, so this file needs nothing else. */
export const useTerms = (f) => { gtd = f; };
export const gtdTerms = () => gtd();

// "Next action" stays: it's plain enough, and it's the app's name.
const PLAIN = [
  ["Someday/Maybe", "Later"], ["Someday", "Later"], ["How GTD works", "How the app works"],
  ["Guided mind sweep", "Clear your head"], ["Mind sweep", "Clear your head"], ["Next physical action", "Next action"],
  ["Waiting [Ff]or", "Waiting on someone"], ["Clarify", "Sort"], ["clarify", "sort"], ["clarifying", "sorting"],
  ["Contexts", "Places and tools"], ["contexts", "places and tools"], ["Context", "Place or tool"], ["context", "place or tool"],
  ["Reference", "Things to keep"], ["Horizons", "Big picture"],
].map(([term, plain]) => [new RegExp(`(^|[^A-Za-z])${term}(?![A-Za-z])`, "g"), plain]);

/** What each plain name is called in GTD, for the page that explains them. */
export const NAMES = [
  ["Waiting on someone", "Waiting for"], ["Later", "Someday/Maybe"], ["Place or tool", "Context"], ["Talk to", "Agendas"],
  ["Sort", "Clarify"], ["Things to keep", "Reference"], ["Big picture", "Horizons"], ["Clear your head", "Mind sweep"],
];

/** The app's own text, in the words the person has chosen. Never pass it something they wrote themselves. */
export const w = (text) => (gtd() ? text : PLAIN.reduce((t, [re, plain]) => t.replace(re, (_, before) => before + plain), text));

/** The GTD wording or the plain wording, where swapping single terms wouldn't read well. */
export const say = (g, plain) => (gtd() ? g : plain);

/** "1 project", "2 projects". */
export const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

/** The context for things to talk about with someone. It's saved under this name whatever it's called on screen. */
export const AGENDAS = "Agendas";
const TALK_TO = "Talk to";
export const contextLabel = (c) => (c === AGENDAS ? say(AGENDAS, TALK_TO) : c);
/** On a task: "@Phone" in GTD terms, "Phone" in plain words. */
export const contextTag = (c) => say("@" + c, contextLabel(c));
export const contextFromLabel = (label) => (label.toLowerCase() === TALK_TO.toLowerCase() ? AGENDAS : label);
