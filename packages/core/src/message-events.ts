/**
 * The message decision log (SPEC §6.7, v0.30–0.31, UX_PLAN U2) and the Message dataset (§6.10):
 * which draft fields the owner changed before confirming, and the JSON Lines file built in the
 * browser from the exported `raw_messages`, `message_events` and `transactions` tables (R19).
 */
import type { ExportedTable } from './backup';
import { enteredRow } from './owed';
import type { InboxDraft, MessageEventKind, Transaction } from './schemas';

/** The draft fields a saved transaction also carries (`currency` is the account's own). */
export const DRAFT_FIELDS = [
  'type',
  'accountId',
  'counterAccountId',
  'amount',
  'originalAmount',
  'originalCurrency',
  'categoryId',
  'merchant',
  'note',
  'refNo',
  'date',
  'occurredAt',
  'utcOffset',
  'latitude',
  'longitude',
  'folioId',
  'quantity',
] as const satisfies readonly (keyof InboxDraft)[];
export type DraftField = (typeof DRAFT_FIELDS)[number];

/** A value as compared: absent and empty are null, text is trimmed, a moment is UTC ISO. */
function comparable(field: DraftField, value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return value;
  const text = value.trim();
  if (text === '') return null;
  if (field === 'occurredAt') {
    const ms = Date.parse(text);
    return Number.isNaN(ms) ? text : new Date(ms).toISOString();
  }
  return text;
}

/** The draft fields the saved transaction differs in, in DRAFT_FIELDS order. */
export function changedFields(
  draft: InboxDraft,
  result: Partial<Record<DraftField, unknown>>,
): DraftField[] {
  return DRAFT_FIELDS.filter((f) => comparable(f, draft[f]) !== comparable(f, result[f]));
}

// ---------- Message dataset ----------

type Cell = string | number | null;
type Row = Record<string, Cell>;

/** snake_case → camelCase, for the column names of an exported table. */
const camel = (name: string) => name.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

/** An exported table's rows as objects with camelCase keys. */
export function tableObjects(table: Pick<ExportedTable, 'columns' | 'rows'>): Row[] {
  const keys = table.columns.map(camel);
  return table.rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? null])));
}

function parseJson(text: Cell | undefined): unknown {
  if (typeof text !== 'string') return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export interface DatasetMessage {
  id: string;
  body: string;
  sender: string | null;
  channel: string;
  receivedAt: string;
  utcOffset: number | null;
}

export interface DatasetDecision {
  kind: MessageEventKind;
  at: string;
  /** Null for a decision made before the log existed. */
  editorOpened: boolean | null;
  changedFields: string[] | null;
  ignoreReason: string | null;
  parserVersion: string | null;
}

export interface DatasetProposal {
  templateIds: (string | null)[] | null;
  parserVersion: string | null;
  groupKind: string | null;
  draft: unknown;
  flag: unknown;
  why: unknown;
  suggestIgnore: unknown;
  recordedAs: unknown;
  missing: unknown;
  spans: unknown;
}

/** One line of the Message dataset: one message group (SPEC §6.10, v0.31). */
export interface DatasetLine {
  input: { messages: DatasetMessage[] };
  /** What the app proposed: from the latest event that carried a proposal. */
  proposal: DatasetProposal | null;
  /** The latest decision. */
  decision: DatasetDecision;
  /** The earlier decisions on the same messages, oldest first. */
  history: DatasetDecision[];
  /** What was saved: the transaction body (confirmed) or `{ transactionId }` (merged). */
  result: unknown;
  /** The transaction as it is today (camelCase columns, with its `part` if it has one), or null. */
  current: Record<string, unknown> | null;
}

interface Event {
  id: string;
  kind: MessageEventKind;
  messageIds: string[];
  groupKind: string | null;
  templateIds: (string | null)[] | null;
  parserVersion: string | null;
  proposal: Record<string, unknown> | null;
  result: unknown;
  changedFields: string[] | null;
  editorOpened: boolean;
  ignoreReason: string | null;
  transactionId: string | null;
  createdAt: string;
}

function toEvent(r: Row): Event {
  const ids = parseJson(r.messageIdsJson);
  const proposal = parseJson(r.proposalJson);
  const templates = parseJson(r.templateIdsJson);
  const changed = parseJson(r.changedFieldsJson);
  return {
    id: String(r.id),
    kind: r.kind as MessageEventKind,
    messageIds: Array.isArray(ids) ? ids.map(String) : [],
    groupKind: (r.groupKind as string | null) ?? null,
    templateIds: Array.isArray(templates) ? (templates as (string | null)[]) : null,
    parserVersion: (r.parserVersion as string | null) ?? null,
    proposal:
      proposal && typeof proposal === 'object' ? (proposal as Record<string, unknown>) : null,
    result: parseJson(r.resultJson),
    changedFields: Array.isArray(changed) ? changed.map(String) : null,
    editorOpened: Boolean(r.editorOpened),
    ignoreReason: (r.ignoreReason as string | null) ?? null,
    transactionId: (r.transactionId as string | null) ?? null,
    createdAt: String(r.createdAt),
  };
}

/**
 * Unparsed messages ignored together ("Ignore all") are unrelated: one line each. Their
 * template ids, one per message, follow them.
 */
function splitUnparsed(e: Event): Event[] {
  if (e.groupKind !== 'unparsed' || e.messageIds.length < 2) return [e];
  return e.messageIds.map((id, i) => ({
    ...e,
    id: `${e.id}:${i}`,
    messageIds: [id],
    templateIds: e.templateIds ? [e.templateIds[i] ?? null] : null,
  }));
}

const decisionOf = (e: Event): DatasetDecision => ({
  kind: e.kind,
  at: e.createdAt,
  editorOpened: e.editorOpened,
  changedFields: e.changedFields,
  ignoreReason: e.ignoreReason,
  parserVersion: e.parserVersion,
});

function proposalOf(e: Event): DatasetProposal | null {
  if (!e.proposal) return null;
  const p = e.proposal;
  return {
    templateIds: e.templateIds,
    parserVersion: e.parserVersion,
    groupKind: e.groupKind,
    draft: p.draft ?? null,
    flag: p.flag ?? null,
    why: p.why ?? null,
    suggestIgnore: p.suggestIgnore ?? null,
    recordedAs: p.recordedAs ?? null,
    missing: p.missing ?? null,
    spans: p.spans ?? null,
  };
}

export interface DatasetTables {
  messages: Pick<ExportedTable, 'columns' | 'rows'>;
  events: Pick<ExportedTable, 'columns' | 'rows'>;
  transactions: Pick<ExportedTable, 'columns' | 'rows'>;
  /** For the currency an income with a part was received in. */
  accounts?: Pick<ExportedTable, 'columns' | 'rows'>;
}

/**
 * The Message dataset: one line per message group, oldest decision first.
 * - Events that share a message form one group: the latest is the decision, the rest history.
 * - Messages decided before the log existed: confirmed or merged ones grouped by transaction,
 *   ignored ones one per line; no proposal, and the linked transaction as result and current.
 * - Pending messages without an event are left out (nothing was decided).
 * - A payment with somebody else's part (owed.ts) is as it was entered, with its `part`.
 */
export function buildMessageDataset(tables: DatasetTables): DatasetLine[] {
  const messages = tableObjects(tables.messages);
  const byMessage = new Map(messages.map((m) => [String(m.id), m]));
  const transactions = new Map(tableObjects(tables.transactions).map((t) => [String(t.id), t]));
  const events = tableObjects(tables.events)
    .filter((r) => r.deletedAt === null)
    .map(toEvent)
    .flatMap(splitUnparsed)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

  // Groups: events joined by the messages they share (union-find over message ids).
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let root = x;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(x, root);
    return root;
  };
  for (const e of events) {
    for (const id of e.messageIds) if (!parent.has(id)) parent.set(id, id);
    const [first, ...rest] = e.messageIds;
    if (first) for (const id of rest) parent.set(find(id), find(first));
  }
  const groups = new Map<string, Event[]>();
  for (const e of events) {
    const first = e.messageIds[0];
    if (!first) continue;
    const key = find(first);
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }

  const input = (ids: Iterable<string>): DatasetLine['input'] => ({
    messages: [...new Set(ids)]
      .map((id) => byMessage.get(id))
      .filter((m): m is Row => Boolean(m))
      .sort((a, b) => String(a.receivedAt).localeCompare(String(b.receivedAt)))
      .map((m) => ({
        id: String(m.id),
        body: String(m.body),
        sender: (m.sender as string | null) ?? null,
        channel: String(m.channel),
        receivedAt: String(m.receivedAt),
        utcOffset: (m.utcOffset as number | null) ?? null,
      })),
  });
  const currencyOf = new Map(
    tableObjects(tables.accounts ?? { columns: [], rows: [] }).map((a) => [
      a.id,
      String(a.currency),
    ]),
  );
  const linkedOf = new Map(
    [...transactions.values()].filter((t) => t.deletedAt === null).map((t) => [t.partOfId, t]),
  );
  const transaction = (id: string | null | undefined): DatasetLine['current'] => {
    const row = id ? transactions.get(id) : undefined;
    const linked = row && linkedOf.get(row.id);
    if (!row || !linked) return row ?? null;
    return {
      ...enteredRow(
        row as unknown as Transaction,
        linked as unknown as Transaction,
        currencyOf.get(row.counterAccountId),
      ),
    };
  };

  const lines: DatasetLine[] = [];
  for (const list of groups.values()) {
    const last = list.at(-1)!;
    const proposed = [...list].reverse().find((e) => e.proposal);
    const linked = [...list].reverse().find((e) => e.transactionId);
    lines.push({
      input: input(list.flatMap((e) => e.messageIds)),
      proposal: proposed ? proposalOf(proposed) : null,
      decision: decisionOf(last),
      history: list.slice(0, -1).map(decisionOf),
      result: last.result,
      current:
        last.kind === 'confirmed' || last.kind === 'merged'
          ? transaction(last.transactionId ?? linked?.transactionId)
          : null,
    });
  }

  // Decided before the log existed.
  const logged = new Set(parent.keys());
  const earlier = new Map<string, Row[]>();
  for (const m of messages) {
    if (logged.has(String(m.id)) || m.status === 'pending' || m.deletedAt !== null) continue;
    const key =
      m.status === 'ignored' || !m.transactionId
        ? `one:${String(m.id)}`
        : `${String(m.status)}:${String(m.transactionId)}`;
    earlier.set(key, [...(earlier.get(key) ?? []), m]);
  }
  for (const group of earlier.values()) {
    const m = group[0]!;
    const current = transaction(m.transactionId as string | null);
    const at = group
      .map((x) => String(x.decidedAt ?? x.updatedAt))
      .sort()
      .at(-1)!;
    lines.push({
      input: input(group.map((x) => String(x.id))),
      proposal: null,
      decision: {
        kind: m.status as MessageEventKind,
        at,
        editorOpened: null,
        changedFields: null,
        ignoreReason: null,
        parserVersion: null,
      },
      history: [],
      result: current,
      current,
    });
  }

  return lines.sort((a, b) => a.decision.at.localeCompare(b.decision.at));
}

/** The dataset as JSON Lines: one JSON object per line, ending with a newline. */
export function datasetJsonl(lines: readonly DatasetLine[]): string {
  return lines.map((l) => JSON.stringify(l)).join('\n') + (lines.length ? '\n' : '');
}
