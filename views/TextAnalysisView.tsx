import React, { useMemo } from 'react';
import Card from '../components/Card';
import StatCard from '../components/StatCard';
import { DocumentsIcon } from '../components/icons/DocumentsIcon';
import { ConceptsIcon } from '../components/icons/ConceptsIcon';
import { DomainsIcon } from '../components/icons/DomainsIcon';
import { GraphData } from '../types';
import { CHUNK_SIZE, CHUNK_OVERLAP } from '../utils/chunking';

interface TextAnalysisViewProps {
  /** Last extracted text per document name (in memory only, truncated). */
  documents: Record<string, string>;
  graph: GraphData;
}

const TextAnalysisView: React.FC<TextAnalysisViewProps> = ({ documents, graph }) => {
  const names = Object.keys(documents);
  const text = names.map(n => documents[n]).join('\n\n');

  const { words, chars, chunks } = useMemo(() => {
    const trimmed = text.trim();
    const step = CHUNK_SIZE - CHUNK_OVERLAP;
    return {
      words: trimmed ? trimmed.split(/\s+/).length : 0,
      chars: text.length,
      // Same stepping as App's splitIntoChunks, computed arithmetically.
      chunks: text.length === 0 ? 0 : text.length <= CHUNK_SIZE ? 1 : 1 + Math.ceil((text.length - CHUNK_SIZE) / step),
    };
  }, [text]);

  const topNodes = useMemo(() => {
    const withSource = graph.nodes.filter(n => n.sourceText);
    // Group by domain, then show the first node of the largest domains.
    const byDomain = new Map<string, typeof withSource>();
    for (const n of withSource) {
      const d = n.domain || 'Uncategorized';
      byDomain.set(d, [...(byDomain.get(d) ?? []), n]);
    }
    return [...byDomain.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 10)
      .map(([domain, nodes]) => ({ domain, count: nodes.length, node: nodes[0] }));
  }, [graph]);

  if (names.length === 0) {
    return (
      <div className="max-w-3xl mx-auto">
        <Card>
          <h3 className="text-lg font-semibold">Text Analysis</h3>
          <p className="text-sm text-muted-foreground mt-2">Upload a document to see an analysis of its text. Source text is kept in memory only and is cleared on reload.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Text Analysis</h2>
        <p className="text-muted-foreground">{names.join(', ')}</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <StatCard title="Words" value={words.toLocaleString()} icon={DocumentsIcon} dense />
        <StatCard title="Characters" value={chars.toLocaleString()} icon={ConceptsIcon} dense />
        <StatCard title="Estimated chunks" value={chunks} icon={DomainsIcon} dense />
      </div>
      <Card>
        <h3 className="font-semibold mb-3">Top domains and example source passages</h3>
        {topNodes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No source passages available.</p>
        ) : (
          <ul className="space-y-4">
            {topNodes.map(({ domain, count, node }) => (
              <li key={domain}>
                <p className="text-sm font-medium">{domain} <span className="text-muted-foreground font-normal">({count} concepts)</span></p>
                <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">{node.label}:</span> {node.sourceText!.slice(0, 200)}{node.sourceText!.length > 200 ? '...' : ''}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
};

export default TextAnalysisView;
