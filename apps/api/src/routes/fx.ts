import { FxRateQuerySchema, notFound, scaledToDecimal, type FxRateResponse } from '@mm/core';
import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { getDb } from '../lib/db';
import { currentCross, currentRates } from '../lib/fx';
import { readSettings } from '../lib/settings';
import { validate } from '../lib/validator';

export const fxRoute = new Hono<AppEnv>();

/**
 * The current rate "1 from = x to" (form prefill and estimates). Fetches the latest once if a
 * rate is missing or older than 7 days; `fresh: false` means the owner should check it.
 */
fxRoute.get('/rate', validate('query', FxRateQuerySchema), async (c) => {
  const { from, to } = c.req.valid('query');
  const db = getDb(c.env.DB);
  const { baseCurrency } = await readSettings(db);
  const rates = await currentRates(db, c.env, baseCurrency, [from, to]);
  const cross = currentCross(rates, from, to);
  if (!cross) throw notFound(`No exchange rate for ${from} → ${to}`);
  const body: FxRateResponse = {
    from,
    to,
    rateDate: cross.rateDate,
    fresh: cross.fresh,
    rateScaled: cross.rate,
    rate: scaledToDecimal(cross.rate),
  };
  return c.json(body);
});
