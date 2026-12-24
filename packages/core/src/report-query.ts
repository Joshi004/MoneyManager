/** What GET /api/reports takes (SPEC §6.9). Apart from reports.ts, which the web app's main chunk uses. */
import { z } from 'zod';
import { monthCount, REPORT_MAX_MONTHS } from './reports';
import { CurrencySchema, IdSchema, MonthSchema } from './schemas';

export const ReportQuerySchema = z
  .object({
    /** First month; omitted = the first month with data ("All time"). */
    from: MonthSchema.optional(),
    /** Last month; omitted = the current month. */
    to: MonthSchema.optional(),
    accountId: IdSchema.optional(),
    categoryId: IdSchema.optional(),
    labelId: IdSchema.optional(),
    /** Show the figures in this currency (default: the base currency). */
    currency: CurrencySchema.optional(),
    /**
     * `false`: leave out an account filter's balances (U13: Stats' comparison request, which
     * doesn't show them; the balance pass reads every transaction of the account, R19).
     */
    withBalance: z.enum(['true', 'false']).optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: 'The period must start on or before the month it ends',
    path: ['from'],
  })
  .refine((q) => !q.from || !q.to || monthCount(q.from, q.to) <= REPORT_MAX_MONTHS, {
    message: `A report covers at most ${REPORT_MAX_MONTHS} months`,
    path: ['from'],
  });
export type ReportQuery = z.infer<typeof ReportQuerySchema>;
