import type { PolicyChunk } from '../types';

interface PoliciesViewProps {
  policies: PolicyChunk[];
  onTestQuery: (message: string) => void;
}

export function PoliciesView({ policies, onTestQuery }: PoliciesViewProps) {
  const grouped = policies.reduce<Record<string, PolicyChunk[]>>((acc, chunk) => {
    if (!acc[chunk.source_filename]) acc[chunk.source_filename] = [];
    acc[chunk.source_filename].push(chunk);
    return acc;
  }, {});

  const samplePrompts: Record<string, string> = {
    'refund_policy.md': 'How long do refunds take after returning an unopened item?',
    'delivery_bn.txt': 'ঢাকার বাইরে ডেলিভারি চার্জ কত এবং ক্যাশ অন ডেলিভারি আছে কি?',
    'warranty_faq.md': 'What is the warranty coverage for manufacturing defects?',
  };

  return (
    <section id="policies-section" className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Knowledge Base Policies</h1>
        <p className="text-sm text-ink-secondary mt-1">
          Chunked Markdown and plain-text documents searched with Bangla-safe OR matching. Every
          grounded answer emits verbatim <span className="font-mono text-xs">Source: &lt;filename&gt;</span> citations.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {Object.entries(grouped).map(([filename, chunks]) => (
          <article
            key={filename}
            className="flex flex-col bg-canvas border border-border rounded-xl p-5"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-border">
              <h2 className="font-mono text-sm font-semibold text-ink truncate">{filename}</h2>
              <span className="text-xs text-ink-muted whitespace-nowrap shrink-0">
                {chunks[0].doc_language} · {chunks.length} chunks
              </span>
            </div>

            <div className="flex-1 divide-y divide-border mt-2">
              {chunks.map((chunk) => (
                <div key={`${filename}-${chunk.chunk_index}`} className="py-3.5">
                  <h3 className="text-xs font-semibold text-ink mb-1">{chunk.heading}</h3>
                  <p className="text-sm leading-relaxed text-ink-secondary">{chunk.content}</p>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onTestQuery(samplePrompts[filename] ?? `Tell me about ${filename}`)}
              className="mt-4 w-full px-4 py-2 text-xs font-medium text-accent bg-accent-soft border border-border rounded-lg hover:border-accent transition-colors whitespace-nowrap"
            >
              Test in Live Demo
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
