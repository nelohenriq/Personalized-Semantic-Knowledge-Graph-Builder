import React, { useMemo } from 'react';
import Card from '../components/Card';
import StatCard from '../components/StatCard';
import { ConceptsIcon } from '../components/icons/ConceptsIcon';
import { RelationshipsIcon } from '../components/icons/RelationshipsIcon';
import { DomainsIcon } from '../components/icons/DomainsIcon';
import { DocumentsIcon } from '../components/icons/DocumentsIcon';
import { ProgressBarIcon } from '../components/icons/ProgressBarIcon';
import { GraphData } from '../types';
import { idOf } from '../utils/graph';

interface InsightsViewProps {
    stats: {
        concepts: number;
        relationships: number;
        domains: number;
        documents: number;
    };
    graph: GraphData;
    knownIds: Set<string>;
}

const InsightsView: React.FC<InsightsViewProps> = ({ stats, graph, knownIds }) => {
    // All insights are derived locally from the graph (no AI call); memo keeps them in sync.
    const { topNodes, domainCounts, isolated } = useMemo(() => {
        const degree = new Map<string, number>(graph.nodes.map(n => [n.id, 0]));
        for (const l of graph.links) {
            for (const id of [idOf(l.source), idOf(l.target)]) {
                if (degree.has(id)) degree.set(id, degree.get(id)! + 1);
            }
        }
        const top = [...graph.nodes]
            .map(n => ({ node: n, degree: degree.get(n.id) ?? 0 }))
            .sort((a, b) => b.degree - a.degree || a.node.label.localeCompare(b.node.label))
            .slice(0, 5);
        const domains = new Map<string, number>();
        for (const n of graph.nodes) {
            const d = n.domain || 'Uncategorized';
            domains.set(d, (domains.get(d) ?? 0) + 1);
        }
        return {
            topNodes: top,
            domainCounts: [...domains.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
            isolated: [...degree.values()].filter(d => d === 0).length,
        };
    }, [graph]);

    const conceptsMastered = [...knownIds].filter(id => graph.nodes.some(n => n.id === id)).length;
    const progress = stats.concepts > 0 ? (conceptsMastered / stats.concepts) * 100 : 0;
    const maxDomain = domainCounts[0]?.[1] ?? 1;

    return (
        <div className="space-y-6 max-w-5xl mx-auto">
            <div>
                <h2 className="text-xl font-semibold">Knowledge Insights & Analytics</h2>
                <p className="text-muted-foreground">Computed live from your knowledge graph</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <Card className="lg:col-span-1">
                    <div className="flex items-center space-x-3 mb-2">
                        <ProgressBarIcon className="w-5 h-5 text-muted-foreground" />
                        <h3 className="font-semibold text-card-foreground">Overall Learning Progress</h3>
                    </div>
                    <p className="text-2xl font-bold">{progress.toFixed(1)}%</p>
                    <p className="text-sm text-muted-foreground">{conceptsMastered} of {stats.concepts} concepts mastered</p>
                    <div className="w-full bg-secondary rounded-full h-2.5 mt-4">
                        <div className="bg-green-500 h-2.5 rounded-full" style={{ width: `${progress}%` }}></div>
                    </div>
                </Card>
                <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-6">
                     <StatCard title="Total Concepts" value={stats.concepts} icon={ConceptsIcon} dense />
                     <StatCard title="Relationships" value={stats.relationships} icon={RelationshipsIcon} dense />
                     <StatCard title="Domains" value={stats.domains} icon={DomainsIcon} dense />
                     <StatCard title="Documents" value={stats.documents} icon={DocumentsIcon} dense />
                </div>
            </div>

            {stats.concepts === 0 ? (
                <Card><p className="text-sm text-muted-foreground">Upload a document to see insights.</p></Card>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <Card>
                        <h3 className="font-semibold mb-3">Most connected concepts</h3>
                        <ol className="space-y-2 text-sm">
                            {topNodes.map(({ node, degree }) => (
                                <li key={node.id} className="flex justify-between gap-4">
                                    <span>{node.label}</span>
                                    <span className="text-muted-foreground">{degree} link{degree === 1 ? '' : 's'}</span>
                                </li>
                            ))}
                        </ol>
                        <p className="text-xs text-muted-foreground mt-4">
                            {isolated} isolated concept{isolated === 1 ? '' : 's'} (no relationships)
                        </p>
                    </Card>
                    <Card>
                        <h3 className="font-semibold mb-3">Domain breakdown</h3>
                        <ul className="space-y-2 text-sm">
                            {domainCounts.map(([domain, count]) => (
                                <li key={domain}>
                                    <div className="flex justify-between">
                                        <span>{domain}</span>
                                        <span className="text-muted-foreground">{count}</span>
                                    </div>
                                    <div className="w-full bg-secondary rounded-full h-1.5 mt-1">
                                        <div className="bg-primary h-1.5 rounded-full" style={{ width: `${(count / maxDomain) * 100}%` }}></div>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </Card>
                </div>
            )}
        </div>
    );
};

export default InsightsView;
