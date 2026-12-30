import { useState, type FormEvent } from 'react';
import { Bot, Send, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { NLQueryResult, PredictiveAnalyticsData } from '../types/api';
import { ForecastChart } from './Charts';
import { ActionButton } from './ActionButton';
import { StatusBadge } from './StatusBadge';

const SAMPLE_QUESTIONS = [
  'Show institutions with potential excess enrolment',
  'Which courses have the highest enrolment in Rajasthan?',
  'Show institutions with declining enrolment over three academic years',
  'Identify institutions with pending APAAR verifications',
  'Generate a report of potential duplicate enrolments',
];

export function NLAnalyticsAssistant() {
  const [question, setQuestion] = useState(SAMPLE_QUESTIONS[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NLQueryResult | null>(null);

  async function runQuery(qText: string) {
    if (!qText.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<NLQueryResult>('/intelligence/nl-query', {
        method: 'POST',
        body: JSON.stringify({ question: qText }),
      });
      setResult(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process analytics query.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void runQuery(question);
  }

  return (
    <div className="space-y-4">
      <div className="vs-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#1D4ED8] to-indigo-700 text-white flex items-center justify-center">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0B2A6B]">
                Natural Language Enrolment Intelligence Assistant
              </h3>
              <p className="text-[11px] text-slate-500">
                Permission-checked query templates only — unrestricted SQL execution is disabled.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal-200 px-2.5 py-1 text-[10px] font-bold text-teal-800">
            <ShieldCheck className="h-3 w-3" /> Safe Query Dispatcher
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SAMPLE_QUESTIONS.map((sq) => (
            <button
              key={sq}
              type="button"
              onClick={() => {
                setQuestion(sq);
                void runQuery(sq);
              }}
              className="rounded-full border border-[#DCE6F5] bg-[#EEF4FB] hover:bg-blue-600 hover:text-white hover:border-blue-600 text-[#0B2A6B] text-[11px] font-semibold px-3 py-1 transition-all duration-150 cursor-pointer active:scale-[0.98]"
            >
              {sq}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
          <input
            required
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about excess enrolment, regional courses, declining trends, pending APAAR..."
            className="flex-1 min-w-[240px] rounded-xl border border-slate-300 px-4 py-2.5 text-xs focus:border-blue-600 focus:outline-none"
          />
          <ActionButton
            type="submit"
            variant="primary"
            size="md"
            disabled={loading}
            className="h-10 px-5"
            icon={<Send className="h-3.5 w-3.5" />}
          >
            {loading ? 'Analyzing...' : 'Ask Assistant'}
          </ActionButton>
        </form>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
            {error}
          </div>
        )}
      </div>

      {result && (
        <div className="vs-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-blue-700" />
                <span className="text-sm font-bold text-slate-900">{result.answer_summary}</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">{result.safety_notice}</p>
            </div>
            <StatusBadge status={result.matched_template} />
          </div>

          {result.chart_series.length > 0 && (
            <div className="space-y-2">
              {result.chart_series.map((bar) => {
                const maxVal = Math.max(1, ...result.chart_series.map((b) => b.value));
                const pct = Math.round((bar.value / maxVal) * 100);
                return (
                  <div key={bar.label} className="text-xs">
                    <div className="flex justify-between mb-1">
                      <span className="font-medium text-slate-700">{bar.label}</span>
                      <span className="font-bold text-slate-900 tabular-nums">{bar.value}</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-blue-600 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {result.rows.length > 0 ? (
            <div className="overflow-x-auto border border-[#DCE6F5] rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4F8FF] text-slate-600 uppercase text-[10px] border-b border-[#DCE6F5]">
                  <tr>
                    {result.columns.map((col) => (
                      <th key={col} className="px-4 py-2.5">
                        {col.replace(/_/g, ' ')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      {result.columns.map((col) => (
                        <td key={col} className="px-4 py-2.5 text-slate-800">
                          {String(row[col] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-500">No matching rows returned for this template.</p>
          )}
        </div>
      )}
    </div>
  );
}

export function PredictiveAnalyticsPanel({ data }: { data: PredictiveAnalyticsData }) {
  return (
    <div className="space-y-5">
      <div className="vs-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-blue-700" />
            <h3 className="text-sm font-bold text-[#0B2A6B]">
              Actual vs Predicted Enrolment Forecast (with Uncertainty Bands)
            </h3>
          </div>
        </div>
        <p className="text-xs text-slate-500">{data.methodology_note}</p>

        <ForecastChart points={data.timeline} />

        <div className="grid sm:grid-cols-5 gap-2.5 pt-2">
          {data.timeline.map((pt) => (
            <div
              key={pt.academic_year}
              className={`rounded-xl border p-3 text-xs ${
                pt.is_predicted
                  ? 'bg-teal-50/60 border-teal-200'
                  : 'bg-[#F4F8FF] border-[#DCE6F5]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">{pt.academic_year}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                    pt.is_predicted ? 'bg-teal-100 text-teal-800' : 'bg-blue-100 text-blue-800'
                  }`}
                >
                  {pt.data_type}
                </span>
              </div>
              <div className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">
                {pt.enrolments}
              </div>
              {pt.is_predicted && (
                <div className="text-[10px] text-teal-800">
                  Range: {pt.lower_bound} – {pt.upper_bound}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <div className="vs-card p-5 space-y-3">
          <h4 className="text-sm font-bold text-[#0B2A6B]">Course Demand Forecast</h4>
          <div className="space-y-2 text-xs">
            {data.course_forecasts.map((cf) => (
              <div key={cf.course_name} className="rounded-xl bg-[#F7FAFF] border border-[#DCE6F5] p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900">{cf.course_name}</div>
                  <div className="text-[11px] text-slate-500">
                    {cf.latest_actual_year}: {cf.latest_actual} → {cf.forecast_year}:{' '}
                    <strong>{cf.predicted_demand}</strong> ({cf.lower_bound}–{cf.upper_bound})
                  </div>
                </div>
                <StatusBadge status={cf.trend} />
              </div>
            ))}
          </div>
        </div>

        {data.regional_forecasts.length > 0 && (
          <div className="vs-card p-5 space-y-3">
            <h4 className="text-sm font-bold text-[#0B2A6B]">Regional Enrolment Forecast</h4>
            <div className="space-y-2 text-xs">
              {data.regional_forecasts.map((rf) => (
                <div key={rf.state} className="rounded-xl bg-[#F7FAFF] border border-[#DCE6F5] p-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">{rf.state}</div>
                    <div className="text-[11px] text-slate-500">
                      Latest Actual: {rf.latest_actual} → {rf.forecast_year} Forecast:{' '}
                      <strong>{rf.predicted_enrolments}</strong>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-teal-800 bg-teal-50 border border-teal-200 rounded-md px-2 py-0.5">
                    ± [{rf.lower_bound}..{rf.upper_bound}]
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
