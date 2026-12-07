import React, { useMemo, useState } from 'react';
import Card from '../components/Card';
import { ChevronDownIcon } from '../components/icons/ChevronDownIcon';
import { PlayIcon } from '../components/icons/PlayIcon';
import { GraphData, GraphNode } from '../types';
import { buildLearningPath } from '../utils/learningPath';

interface LearningPathsViewProps {
    graph: GraphData;
    knownIds: Set<string>;
    onKnownChange: (ids: Set<string>) => void;
}

const LearningPathsView: React.FC<LearningPathsViewProps> = ({ graph, knownIds, onKnownChange }) => {
    const [query, setQuery] = useState('');
    const [goalId, setGoalId] = useState('');
    const [path, setPath] = useState<GraphNode[] | null>(null);

    const sortedNodes = useMemo(
        () => [...graph.nodes].sort((a, b) => a.label.localeCompare(b.label)),
        [graph.nodes],
    );
    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return q ? sortedNodes.filter(n => n.label.toLowerCase().includes(q)) : sortedNodes;
    }, [sortedNodes, query]);

    const toggleKnown = (id: string) => {
        const next = new Set(knownIds);
        if (next.has(id)) next.delete(id); else next.add(id);
        onKnownChange(next);
        setPath(null);
    };

    const generate = () => {
        if (!goalId) return;
        setPath(buildLearningPath(graph, knownIds, goalId));
    };

    if (graph.nodes.length === 0) {
        return (
            <div className="max-w-3xl mx-auto">
                <Card>
                    <h3 className="text-lg font-semibold">Personalized Learning Paths</h3>
                    <p className="text-sm text-muted-foreground mt-2">
                        No concepts yet. Upload a document to build a knowledge graph, then come back to plan a learning path.
                    </p>
                </Card>
            </div>
        );
    }

    return (
        <div className="max-w-3xl mx-auto space-y-6">
            <Card>
                <h3 className="text-lg font-semibold">Personalized Learning Paths</h3>
                <p className="text-sm text-muted-foreground mb-6">Generate optimized learning sequences based on your current knowledge and goals</p>

                <div className="space-y-6">
                    <fieldset>
                        <legend className="block text-sm font-medium text-foreground mb-2">
                            What do you already know? ({knownIds.size} selected)
                        </legend>
                        <label htmlFor="known-search" className="sr-only">Search concepts</label>
                        <input
                            id="known-search"
                            type="search"
                            value={query}
                            onChange={e => setQuery(e.target.value)}
                            placeholder="Search concepts..."
                            className="w-full px-4 py-2 mb-2 bg-secondary border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-ring"
                        />
                        <div className="max-h-48 overflow-auto border border-border rounded-lg divide-y divide-border">
                            {visible.length === 0 && (
                                <p className="p-3 text-sm text-muted-foreground">No concepts match "{query}".</p>
                            )}
                            {visible.map(n => (
                                <label key={n.id} className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-secondary">
                                    <input
                                        type="checkbox"
                                        checked={knownIds.has(n.id)}
                                        onChange={() => toggleKnown(n.id)}
                                    />
                                    <span>{n.label}</span>
                                    {n.domain && <span className="ml-auto text-xs text-muted-foreground">{n.domain}</span>}
                                </label>
                            ))}
                        </div>
                    </fieldset>

                    <div>
                        <label htmlFor="learning-goal" className="block text-sm font-medium text-foreground mb-2">What do you want to learn?</label>
                        <div className="relative">
                            <select
                                id="learning-goal"
                                value={goalId}
                                onChange={e => { setGoalId(e.target.value); setPath(null); }}
                                className="w-full appearance-none px-4 py-2 bg-secondary border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-ring"
                            >
                                <option value="">Select a learning goal</option>
                                {sortedNodes.map(n => <option key={n.id} value={n.id}>{n.label}</option>)}
                            </select>
                            <ChevronDownIcon className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground pointer-events-none" />
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={generate}
                        disabled={!goalId}
                        className="w-full flex items-center justify-center px-4 py-2.5 bg-primary text-primary-foreground font-semibold rounded-lg hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-ring transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <PlayIcon className="w-5 h-5 mr-2" />
                        Generate Learning Path
                    </button>
                </div>
            </Card>

            {path && (
                <Card aria-live="polite">
                    <h3 className="text-lg font-semibold mb-2">Your learning path</h3>
                    {path.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                            {knownIds.has(goalId)
                                ? 'You already know this concept.'
                                : 'No path found: this concept is not connected to anything you know.'}
                        </p>
                    ) : (
                        <ol className="space-y-4">
                            {path.map((n, i) => (
                                <li key={n.id} className="flex gap-3">
                                    <span className="flex-none w-7 h-7 rounded-full bg-primary text-primary-foreground text-sm font-semibold flex items-center justify-center">{i + 1}</span>
                                    <div>
                                        <p className="font-medium">{n.label}{n.domain && <span className="ml-2 text-xs text-muted-foreground">{n.domain}</span>}</p>
                                        {n.definition && <p className="text-sm text-muted-foreground">{n.definition}</p>}
                                    </div>
                                </li>
                            ))}
                        </ol>
                    )}
                </Card>
            )}
        </div>
    );
};

export default LearningPathsView;
