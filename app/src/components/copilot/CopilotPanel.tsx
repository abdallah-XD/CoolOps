import { Bot, CornerDownLeft, Sparkles, User } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { answerQuestion, suggestedQuestions, followUpQuestions } from '../../ai/copilotEngine';
import { llmAvailable, rewordAnswer } from '../../ai/llmProvider';
import { CopilotAnswer } from '../../domain/types';
import { useApp } from '../../store/AppContext';
import { EmptyState, PanelCard, Spinner } from '../ui/primitives';

interface ChatEntry {
  role: 'user' | 'copilot';
  text?: string;
  answer?: CopilotAnswer;
}

/** The question that produced the copilot entry at index i (scans back). */
function entryQuestion(entries: ChatEntry[], i: number): string {
  for (let j = i - 1; j >= 0; j--) {
    if (entries[j].role === 'user') return entries[j].text ?? '';
  }
  return '';
}

function AnswerCard({ answer }: { answer: CopilotAnswer }) {
  const block = (
    label: string,
    text: string,
    cls: string,
  ) =>
    text ? (
      <div className={cls}>
        <span className="font-bold uppercase tracking-wider opacity-70 text-[9px]">{label}</span>
        <span className="ml-1.5">{text}</span>
      </div>
    ) : null;

  return (
    <div className="space-y-1 text-[11px] leading-relaxed">
      {block('answer', answer.direct, 'text-mist-100 font-medium')}
      {block('why', answer.why, 'text-mist-400')}
      {block('action', answer.action, 'rounded bg-accent/10 px-2 py-1 text-accent font-medium')}
      {block('risk', answer.riskNote, 'text-risk-high/90')}
      <div className="flex items-center gap-2 pt-0.5">
        <span className="rounded-full border border-abyss-700 px-1.5 py-0.2 text-[8px] uppercase tracking-widest text-mist-500">
          {answer.intent.replace('_', ' ')}
        </span>
        <span className="text-[8px] text-mist-600">
          {answer.confidence === 'engine+llm' ? 'engine + LLM' : 'deterministic engine'}
        </span>
      </div>
    </div>
  );
}

export function CopilotPanel({ className = '' }: { className?: string }) {
  const { snapshots, tasks, selectedTaskId, hour } = useApp();
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const chatRef = useRef<HTMLDivElement>(null);

  // Scroll the CHAT CONTAINER ONLY — never the whole page.
  useEffect(() => {
    const el = chatRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [entries, busy]);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    setInput('');
    setEntries((e) => [...e, { role: 'user', text: question }]);
    setBusy(true);
    try {
      const answer = answerQuestion(question, {
        snapshots,
        tasks,
        selectedTaskId: selectedTaskId ?? undefined,
        atHour: hour,
      });
      // Optional LLM rewording layer — falls back silently.
      if (llmAvailable()) {
        const reworded = await rewordAnswer(answer).catch(() => null);
        if (reworded) {
          setEntries((e) => [
            ...e,
            {
              role: 'copilot',
              answer: {
                ...answer,
                direct: reworded.direct,
                why: reworded.why,
                action: reworded.action,
                riskNote: reworded.riskNote,
                confidence: 'engine+llm',
              },
            },
          ]);
          setBusy(false);
          return;
        }
      }
      setEntries((e) => [...e, { role: 'copilot', answer }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <PanelCard
      title="AI Copilot"
      icon={<Bot className="h-4 w-4 text-accent" />}
      actions={
        <span className="flex items-center gap-1 text-[9px] uppercase tracking-widest text-mist-600">
          <Sparkles className="h-3 w-3 text-accent" /> grounded
        </span>
      }
      className={className}
      bodyClassName="flex flex-col min-h-0 flex-1"
    >
      <div ref={chatRef} className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3">
        {entries.length === 0 && (
          <div className="flex flex-col items-center gap-2.5 my-auto">
            <EmptyState
              icon={<Bot className="h-7 w-7" />}
              title="Ask an operational question"
              hint="Every answer is computed by the deterministic risk engine."
            />
            <div className="flex w-full flex-col gap-1">
              {suggestedQuestions({ snapshots, atHour: hour }).map((q) => (
                <button
                  key={q}
                  onClick={() => ask(q)}
                  className="rounded-lg border border-abyss-700/60 bg-abyss-850 px-2.5 py-1.5 text-left text-[11px] text-mist-300 transition hover:border-accent/40 hover:text-accent"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
        {entries.map((entry, i) =>
          entry.role === 'user' ? (
            <div key={i} className="flex justify-end">
              <div className="flex max-w-[85%] items-start gap-1.5">
                <div className="rounded-xl rounded-tr-sm bg-accent/15 px-3 py-1.5 text-[11px] text-mist-100">
                  {entry.text}
                </div>
                <User className="mt-1 h-3 w-3 shrink-0 text-mist-500" />
              </div>
            </div>
          ) : (
            <div key={i} className="flex flex-col gap-1.5">
              <div className="flex justify-start">
                <div className="flex max-w-[92%] items-start gap-1.5">
                  <Bot className="mt-1 h-3 w-3 shrink-0 text-accent" />
                  <div className="rounded-xl rounded-tl-md border border-abyss-700/60 bg-abyss-850 px-3 py-2">
                    <AnswerCard answer={entry.answer!} />
                  </div>
                </div>
              </div>
              {/* Contextual follow-ups after the latest answer — 3 clicks deep */}
              {i === entries.length - 1 && !busy && (
                <div className="ml-6 flex flex-wrap gap-1">
                  {followUpQuestions({ snapshots, atHour: hour }, entryQuestion(entries, i)).map((q) => (
                    <button
                      key={q}
                      onClick={() => ask(q)}
                      className="rounded-full border border-accent/25 bg-accent/5 px-2 py-0.5 text-[10px] text-accent/90 transition hover:border-accent/50 hover:bg-accent/10"
                      title="Ask this follow-up"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ),
        )}
        {busy && (
          <div className="flex items-center gap-2 px-2 text-[11px] text-mist-500">
            <Spinner size={12} />
            consulting risk engine…
          </div>
        )}
      </div>

      {/* Input box */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
        className="flex shrink-0 items-center gap-1.5 border-t border-abyss-700/60 bg-abyss-950/60 p-2.5"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. safest window for substation task?"
          className="flex-1 rounded-lg border border-abyss-700 bg-abyss-850 px-2.5 py-1.5 text-xs text-mist-100 outline-none placeholder:text-mist-600 focus:border-accent/50"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-abyss-950 transition hover:bg-teal-400 disabled:opacity-30"
          title="Send query"
        >
          <CornerDownLeft className="h-3.5 w-3.5" />
        </button>
      </form>
    </PanelCard>
  );
}
