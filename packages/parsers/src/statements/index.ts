/**
 * Statement import (SPEC §6.8, Phases 11 and 12): reading, parsing and matching bank and card
 * statements in the browser. An entry of its own, so that the Inbox doesn't load it. SheetJS
 * (`xlsx`) is loaded with `import()` when a file is picked, never at the top of a module.
 */
export * from './types';
export { PARSERS, detectParser, parseTables, readStatement } from './registry';
export { STATEMENT_BYTES_MAX, readTables } from './read';
export { matchStatementAccount } from './account';
export { missingFromDraft, statementTransaction, typesFor } from './draft';
export { ledgerWindow, linesWindow, matchesToSend, reconcile } from './match';
export { align, comparePointOf, statementBalanceOn } from './align';
