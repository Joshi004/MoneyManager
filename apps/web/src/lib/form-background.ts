import { createContext, useContext } from 'react';

/**
 * Whether Add or Edit opened over a page of this visit (app-shell.tsx keeps that page under the
 * form): closing goes back to it. False when the form was opened directly (a reload, a link from
 * outside), where Home is shown underneath and closing goes to Home. Read instead of
 * `history.state.idx`, which a `replace` navigation (the command palette's) leaves at 0.
 */
export const FormOverPageContext = createContext(false);

export function useFormOverPage(): boolean {
  return useContext(FormOverPageContext);
}
