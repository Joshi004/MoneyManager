import { createContext, useContext } from 'react';

/**
 * The page an overlay (Add, Edit, Paste) opened over, by its path, when it is a page of this
 * visit (app-shell.tsx keeps that page under the overlay): closing goes back to it. Null when
 * the overlay was opened directly (a reload, a link from outside), where Home (the Inbox under
 * Paste) is shown underneath. Read instead of `history.state.idx`, which a `replace` navigation
 * (the command palette's) leaves at 0.
 */
export const FormOverPageContext = createContext<string | null>(null);

/** Whether the overlay opened over a page of this visit. */
export function useFormOverPage(): boolean {
  return useContext(FormOverPageContext) !== null;
}

/** The path of the page the overlay opened over, or null when it was opened directly. */
export function useFormBackgroundPath(): string | null {
  return useContext(FormOverPageContext);
}
