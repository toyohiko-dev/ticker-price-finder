'use client';

import { useState } from 'react';

type TickerRow = {
  ticker: string;
  shares: number;
};

type ResultRow = {
  ticker: string;
  shares: number;
  target_date: string;
  market: string;
  currency: string;
  close: number | null;
  position_value: number | null;
  fx_rate_usdjpy: number | null;
  close_jpy: number | null;
  position_value_jpy: number | null;
  status: string;
  message: string;
};

export default function Home() {
  const [fileName, setFileName] = useState('');
  const [tickers, setTickers] = useState<TickerRow[]>([]);
  const [targetDate, setTargetDate] = useState('');
  const [error, setError] = useState('');
  const [results, setResults] = useState<ResultRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const totalUsStockUsd = results.reduce((sum, row) => {
    if (row.market === 'US' && row.position_value != null) {
      return sum + row.position_value;
    }
    return sum;
  }, 0);

  const totalUsStockJpy = results.reduce((sum, row) => {
    if (row.market === 'US' && row.position_value_jpy != null) {
      return sum + row.position_value_jpy;
    }
    return sum;
  }, 0);

  const totalJpStockJpy = results.reduce((sum, row) => {
    if (row.market === 'JP' && row.position_value_jpy != null) {
      return sum + row.position_value_jpy;
    }
    return sum;
  }, 0);

  const totalAllJpy = totalUsStockJpy + totalJpStockJpy;

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setError('');
    setTickers([]);
    setResults([]);

    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);

    if (!file.name.endsWith('.csv')) {
      setError('CSVファイルを選んでね。');
      return;
    }

    try {
      const text = await file.text();

      const lines = text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== '');

      if (lines.length === 0) {
        setError('CSVが空だよ。');
        return;
      }

      const header = lines[0];
      if (header !== 'ticker,shares') {
        setError('1行目の列名は ticker,shares にしてね。');
        return;
      }

      const values = lines.slice(1);

      const parsedRows: TickerRow[] = values
        .map((line) => {
          const [tickerRaw, sharesRaw] = line.split(',');

          const ticker = tickerRaw?.trim();
          const shares = Number(sharesRaw?.trim());

          if (!ticker || Number.isNaN(shares)) {
            return null;
          }

          return {
            ticker,
            shares,
          };
        })
        .filter((row): row is TickerRow => row !== null);

      setTickers(parsedRows);
    } catch {
      setError('CSVの読み込みに失敗したよ。');
    }
  };

  const handleFetch = async () => {
    setError('');
    setResults([]);

    if (tickers.length === 0) {
      setError('先にCSVを読み込んでね。');
      return;
    }

    if (!targetDate) {
      setError('日付を選んでね。');
      return;
    }

    try {
      setLoading(true);

      const response = await fetch('/api/stock-price', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tickers,
          targetDate,
        }),
      });

      if (!response.ok) {
        throw new Error('API error');
      }

      const data = await response.json();
      setResults(data.results);
    } catch {
      setError('株価取得に失敗したよ。');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadCsv = () => {
  if (results.length === 0) return;

  const headers = [
    'ticker',
    'shares',
    'target_date',
    'market',
    'currency',
    'close',
    'position_value',
    'fx_rate_usdjpy',
    'close_jpy',
    'position_value_jpy',
    'status',
    'message',
  ];

  const rows = results.map((row) => [
    row.ticker,
    row.shares,
    row.target_date,
    row.market,
    row.currency,
    row.close ?? '',
    row.position_value ?? '',
    row.fx_rate_usdjpy ?? '',
    row.close_jpy ?? '',
    row.position_value_jpy ?? '',
    row.status,
    row.message,
  ]);

  const csvContent = [
    headers.join(','),
    ...rows.map((row) =>
      row
        .map((value) => {
          const stringValue = String(value);
          if (
            stringValue.includes(',') ||
            stringValue.includes('"') ||
            stringValue.includes('\n')
          ) {
            return `"${stringValue.replace(/"/g, '""')}"`;
          }
          return stringValue;
        })
        .join(',')
    ),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `stock-results-${targetDate || 'export'}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
  };

  return (
    <main className="p-8 max-w-7xl mx-auto">
      <h1 className="text-3xl font-bold">株価・評価額チェックツール</h1>
      <p className="mt-2 text-sm text-gray-300">
        CSVで銘柄と株数をアップロードし、指定日時点の株価・評価額・円換算額を確認できます。
      </p>

      <div className="mt-6 rounded-lg border border-gray-700 bg-gray-900 p-4 text-sm text-gray-200">
        <p className="font-semibold">使い方</p>
        <ul className="mt-2 list-disc pl-5 space-y-1">
          <li>
            CSVは <code className="text-green-300">ticker,shares</code>{' '}
            の2列で作成してください。
          </li>
          <li>
            米国株は例:{' '}
            <code className="text-green-300">AAPL</code>、日本株は例:{' '}
            <code className="text-green-300">7203.T</code>{' '}
            の形式で入力してください。
          </li>
          <li>株数は数値で入力してください。</li>
          <li>指定日が休場日の場合、取得できる直近の有効データを参照することがあります。</li>
        </ul>
      </div>

      <div className="mt-4 rounded-lg border border-blue-800 bg-blue-950/40 p-4 text-sm text-blue-100">
        <p className="font-semibold">円換算について</p>
        <ul className="mt-2 list-disc pl-5 space-y-1">
          <li>米国株は USD/JPY の為替レートを用いて円換算しています。</li>
          <li>為替レートは指定日前後に取得可能な日次データの終値を参考値として使用しています。</li>
          <li>そのため、証券会社の正式な評価額や約定ベースの換算額とは一致しない場合があります。</li>
          <li>日本株はもともと円建てのため、為替換算は行っていません。</li>
        </ul>
      </div>

      <div className="mt-6 rounded-xl border border-gray-700 bg-gray-900 p-5">
        

        <div>
          <label className="block text-sm font-medium">CSVファイル</label>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => {
              setIsDragging(false);
            }}
            onDrop={async (e) => {
              e.preventDefault();
              setIsDragging(false);

              const file = e.dataTransfer.files?.[0];
              if (!file) return;

              const fakeEvent = {
                target: {
                  files: [file],
                },
              } as unknown as React.ChangeEvent<HTMLInputElement>;

              await handleFileChange(fakeEvent);
            }}
            className={`mt-2 rounded-xl border-2 border-dashed p-6 text-center transition ${
              isDragging
                ? 'border-blue-400 bg-blue-950/40'
                : 'border-gray-600 bg-gray-800'
            }`}
          >
            <p className="text-sm text-gray-200">
              ここにCSVファイルをドラッグ＆ドロップ
            </p>
            <p className="mt-2 text-xs text-gray-400">または</p>

            <label className="mt-3 inline-block cursor-pointer rounded bg-white px-4 py-2 text-sm font-medium text-black hover:bg-gray-200">
              ファイルを選択
              <input
                type="file"
                accept=".csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {fileName && (
          <p className="mt-4 text-sm">選択ファイル: {fileName}</p>
        )}

        <div className="mt-6">
          <label className="block text-sm font-medium">対象日</label>
          <input
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className="mt-2 border rounded px-3 py-2 text-black bg-white"
          />
        </div>

        <button
          onClick={handleFetch}
          disabled={loading}
          className="mt-6 rounded bg-white text-black px-4 py-2 disabled:opacity-50"
        >
          {loading ? '取得中...' : '株価を取得'}
        </button>
      </div>

      {error && (
        <p className="mt-4 text-red-400 font-medium">{error}</p>
      )}

      {tickers.length > 0 && (
        <section className="mt-6">
          <h2 className="text-xl font-semibold">
            読み込んだティッカー ({tickers.length}件)
          </h2>
          <ul className="mt-3 list-disc pl-6">
            {tickers.map((row, index) => (
              <li key={`${row.ticker}-${index}`}>
                {row.ticker} / 株数: {row.shares}
              </li>
            ))}
          </ul>
        </section>
      )}

      {results.length > 0 && (
        <section className="mt-8">
          <h2 className="text-xl font-semibold">取得結果</h2>
          <p className="mt-2 text-sm text-gray-300">
            米国株はUSD建て評価額と円換算評価額を表示します。日本株は円建て評価額を表示します。
          </p>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded border p-4 bg-white text-black">
              <p className="text-sm text-gray-600">米国株 USD合計</p>
              <p className="mt-2 text-xl font-bold">
                {totalUsStockUsd.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{' '}
                USD
              </p>
            </div>

            <div className="rounded border p-4 bg-white text-black">
              <p className="text-sm text-gray-600">米国株 円換算合計</p>
              <p className="mt-2 text-xl font-bold">
                {totalUsStockJpy.toLocaleString()} 円
              </p>
            </div>

            <div className="rounded border p-4 bg-white text-black">
              <p className="text-sm text-gray-600">日本株 円合計</p>
              <p className="mt-2 text-xl font-bold">
                {totalJpStockJpy.toLocaleString()} 円
              </p>
            </div>

            <div className="rounded border p-4 bg-white text-black">
              <p className="text-sm text-gray-600">全体 円合計</p>
              <p className="mt-2 text-xl font-bold">
                {totalAllJpy.toLocaleString()} 円
              </p>
            </div>
          </div>

          <div className="mt-4">
            <button
              onClick={handleDownloadCsv}
              className="rounded bg-green-600 text-white px-4 py-2 hover:bg-green-500"
            >
              結果をCSVダウンロード
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full border border-gray-300">
              <thead className="bg-gray-100 text-black">
                <tr>
                  <th className="border px-3 py-2 text-left">ticker</th>
                  <th className="border px-3 py-2 text-left">shares</th>
                  <th className="border px-3 py-2 text-left">target_date</th>
                  <th className="border px-3 py-2 text-left">market</th>
                  <th className="border px-3 py-2 text-left">currency</th>
                  <th className="border px-3 py-2 text-left">close</th>
                  <th className="border px-3 py-2 text-left">position_value</th>
                  <th className="border px-3 py-2 text-left">fx_rate_usdjpy</th>
                  <th className="border px-3 py-2 text-left">close_jpy</th>
                  <th className="border px-3 py-2 text-left">position_value_jpy</th>
                  <th className="border px-3 py-2 text-left">status</th>
                  <th className="border px-3 py-2 text-left">message</th>
                </tr>
              </thead>
              <tbody>
                {results.map((row, index) => (
                  <tr key={`${row.ticker}-${index}`}>
                    <td className="border px-3 py-2">{row.ticker}</td>
                    <td className="border px-3 py-2">{row.shares}</td>
                    <td className="border px-3 py-2">{row.target_date}</td>
                    <td className="border px-3 py-2">{row.market}</td>
                    <td className="border px-3 py-2">{row.currency}</td>
                    <td className="border px-3 py-2">
                      {row.close != null
                        ? row.close.toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })
                        : ''}
                    </td>
                    <td className="border px-3 py-2">
                      {row.position_value != null
                        ? row.position_value.toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })
                        : ''}
                    </td>
                    <td className="border px-3 py-2">
                      {row.fx_rate_usdjpy != null
                        ? row.fx_rate_usdjpy.toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })
                        : ''}
                    </td>
                    <td className="border px-3 py-2">
                      {row.close_jpy != null
                        ? row.close_jpy.toLocaleString()
                        : ''}
                    </td>
                    <td className="border px-3 py-2">
                      {row.position_value_jpy != null
                        ? row.position_value_jpy.toLocaleString()
                        : ''}
                    </td>
                    <td className="border px-3 py-2">{row.status}</td>
                    <td className="border px-3 py-2">{row.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}