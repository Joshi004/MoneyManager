/**
 * SMS parsing for the Inbox (SPEC §6.7, Phase 9b): built-in templates, parsing, account matching,
 * grouping, suggestions and inbox items. Pure TypeScript: runs in the browser, the Worker and Node.
 */
export * from './templates';
export * from './templates-version';
export * from './parse';
export * from './group';
export * from './suggest';
export * from './match';
export * from './items';
