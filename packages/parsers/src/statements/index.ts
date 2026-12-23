/**
 * Statement import (SPEC §6.8, Phases 11 and 12): reading, parsing and matching bank and card
 * statements in the browser. An entry of its own, so that the Inbox doesn't load it. SheetJS
 * (`xlsx`) is loaded with `import()` when a file is picked, never at the top of a module.
 */
export * from './types';
