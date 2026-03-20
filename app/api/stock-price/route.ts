import { NextRequest, NextResponse } from 'next/server';
import YahooFinance from 'yahoo-finance2';

const yahooFinance = new YahooFinance({
  validation: { logErrors: false },
});

function isJapaneseTicker(ticker: string) {
  return ticker.endsWith('.T');
}

function round2(value: number | null) {
  if (value == null) return null;
  return Math.round(value * 100) / 100;
}

function toUnixSeconds(date: Date) {
  return Math.floor(date.getTime() / 1000);
}

function toDateRange(targetDate: string, daysBefore = 0, daysAfter = 1) {
  const start = new Date(targetDate);
  start.setDate(start.getDate() - daysBefore);

  const end = new Date(targetDate);
  end.setDate(end.getDate() + daysAfter);

  return { start, end };
}

async function getSafeChartCloses(symbol: string, targetDate: string) {
  const { start, end } = toDateRange(targetDate, 3, 1);

  const result = await yahooFinance.chart(
    symbol,
    {
      period1: toUnixSeconds(start),
      period2: toUnixSeconds(end),
      interval: '1d',
    },
    {
      validateResult: false,
    }
  );

  const quotes = (result as any)?.quotes;

  if (!Array.isArray(quotes) || quotes.length === 0) {
    return [];
  }

  return quotes.filter(
    (row: any) =>
      row &&
      row.date &&
      typeof row.close === 'number'
  );
}

async function getUsdJpyRate(targetDate: string) {
  const fxRows = await getSafeChartCloses('USDJPY=X', targetDate);

  if (fxRows.length === 0) {
    return null;
  }

  return fxRows[fxRows.length - 1].close ?? null;
}

async function getStockClose(ticker: string, targetDate: string) {
  const rows = await getSafeChartCloses(ticker, targetDate);

  if (rows.length === 0) {
    return null;
  }

  return rows[rows.length - 1].close ?? null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { tickers, targetDate } = body;

    if (!Array.isArray(tickers) || !targetDate) {
      return NextResponse.json(
        { error: 'tickers と targetDate は必須だよ' },
        { status: 400 }
      );
    }

    let fxRateUsdJpy: number | null = null;
    let fxErrorMessage = '';

    try {
      fxRateUsdJpy = await getUsdJpyRate(targetDate);
      if (fxRateUsdJpy == null) {
        fxErrorMessage = 'USD/JPYデータなし';
      }
    } catch (error) {
      console.error('為替取得失敗', error);
      fxErrorMessage =
        error instanceof Error ? error.message : '為替取得失敗';
    }

    const results = [];

    for (const item of tickers) {
      const ticker = item.ticker;
      const shares = Number(item.shares);
      const isJP = isJapaneseTicker(ticker);

      try {
        const close = await getStockClose(ticker, targetDate);

        if (close == null) {
          results.push({
            ticker,
            shares,
            target_date: targetDate,
            market: isJP ? 'JP' : 'US',
            currency: isJP ? 'JPY' : 'USD',
            close: null,
            position_value: null,
            fx_rate_usdjpy: null,
            close_jpy: null,
            position_value_jpy: null,
            status: 'no_data',
            message: 'データなし（休場日など）',
          });
          continue;
        }

        const positionValue = round2(close * shares);

        let closeJpy: number | null = null;
        let positionValueJpy: number | null = null;
        let message = 'success';

        if (!isJP) {
          if (fxRateUsdJpy != null) {
            closeJpy = Math.round(close * fxRateUsdJpy);
            positionValueJpy = Math.round(closeJpy * shares);
          } else {
            message = fxErrorMessage || '為替取得失敗';
          }
        } else {
          positionValueJpy = Math.round(close * shares);
        }

        results.push({
          ticker,
          shares,
          target_date: targetDate,
          market: isJP ? 'JP' : 'US',
          currency: isJP ? 'JPY' : 'USD',
          close: round2(close),
          position_value: positionValue,
          fx_rate_usdjpy:
            isJP || fxRateUsdJpy == null ? null : round2(fxRateUsdJpy),
          close_jpy: isJP ? null : closeJpy,
          position_value_jpy: positionValueJpy,
          status: 'ok',
          message,
        });
      } catch (error) {
        console.error(`Yahoo取得失敗: ${ticker}`, error);

        results.push({
          ticker,
          shares,
          target_date: targetDate,
          market: isJP ? 'JP' : 'US',
          currency: isJP ? 'JPY' : 'USD',
          close: null,
          position_value: null,
          fx_rate_usdjpy: null,
          close_jpy: null,
          position_value_jpy: null,
          status: 'error',
          message: error instanceof Error ? error.message : '取得失敗',
        });
      }
    }

    return NextResponse.json({ results });
  } catch (error) {
    console.error('API全体エラー', error);

    return NextResponse.json(
      { error: 'invalid request' },
      { status: 400 }
    );
  }
}