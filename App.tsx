import React, { Suspense, lazy, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Header from './components/Header';
import Navigation from './components/Navigation';
import OverviewView from './views/OverviewView';
import UploadView from './views/UploadView';
import LearningPathsView from './views/LearningPathsView';
import InsightsView from './views/InsightsView';
import SettingsView from './views/SettingsView';
import TextAnalysisView from './views/TextAnalysisView';
import { GraphData, ApiProvider } from './types';
import { extractKnowledgeGraphOllama } from './services/ollamaService';
import { extractKnowledgeGraphOpenRouter } from './services/openrouterService';
import { extractKnowledgeGraphZai } from './services/zaiService';
import AIProviderModal from './components/AIProviderModal';
import { linkKey } from './utils/graph';
import { CHUNK_SIZE, CHUNK_OVERLAP } from './utils/chunking';
import { Session, saveSession, loadSession, clearSession, exportSession } from './utils/persistence';
import { AiSettings, loadSettings, saveSettings } from './utils/settings';

// Heavy view (pulls in d3) is loaded on demand.
const SearchView = lazy(() => import('./views/SearchView'));
const KnowledgeGraphView = lazy(() => import('./views/KnowledgeGraphView'));

async function loadPdfjs() {
  const [pdfjsLib, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjsLib;
}

export type Tab = 'overview' | 'upload' | 'graph' | 'search' | 'learningPaths' | 'insights' | 'textAnalysis' | 'settings';

/** Max chars of extracted text kept in memory per document (not persisted). */
const MAX_STORED_TEXT = 200_000;

const MAX_ATTEMPTS = 3;

const PROVIDER_NAMES: Record<ApiProvider, string> = {
  'zai': 'Z.ai',
  'google-gemini': 'Google Gemini',
  'openrouter': 'OpenRouter',
  'ollama': 'Ollama',
};

const isAbortError = (e: unknown): boolean =>
  (e instanceof DOMException || e instanceof Error) && e.name === 'AbortError';

const isAuthError = (e: unknown): boolean =>
  e instanceof Error && /authentication|api key|\b40[13]\b|unauthori[sz]ed|forbidden/i.test(e.message);

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const t = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); };
    signal.addEventListener('abort', onAbort, { once: true });
  });

const splitIntoChunks = (text: string): string[] => {
  const chunks: string[] = [];
  const step = CHUNK_SIZE - CHUNK_OVERLAP;
  for (let i = 0; i < text.length; i += step) {
    chunks.push(text.substring(i, i + CHUNK_SIZE));
    // Last chunk reached the end: another one would be pure overlap.
    if (i + CHUNK_SIZE >= text.length) break;
  }
  return chunks;
};

const isTextFile = (file: File): boolean =>
  file.type === 'text/plain' || file.type === 'text/markdown' || /\.(txt|md|markdown)$/i.test(file.name);

const isPdfFile = (file: File): boolean =>
  file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

/** Rebuild page text from pdf.js items, keeping line and paragraph breaks. */
const pageItemsToText = (items: unknown[]): string => {
  let out = '';
  let lastY: number | null = null;
  let lastHeight = 0;
  for (const raw of items) {
    const item = raw as { str?: string; hasEOL?: boolean; transform?: number[]; height?: number };
    if (typeof item.str !== 'string') continue;
    const y = item.transform?.[5];
    if (lastY !== null && y !== undefined && out && !out.endsWith('\n')) {
      const dy = Math.abs(y - lastY);
      if (dy > Math.max(lastHeight, 1) * 0.5) out += dy > Math.max(lastHeight, 1) * 1.8 ? '\n\n' : '\n';
      else if (!/\s$/.test(out) && !/^\s/.test(item.str) && item.str) out += ' ';
    }
    out += item.str;
    if (item.hasEOL && !out.endsWith('\n')) out += '\n';
    if (y !== undefined) lastY = y;
    lastHeight = item.height || lastHeight;
  }
  return out.trim();
};

const App: React.FC = () => {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [isProviderModalOpen, setIsProviderModalOpen] = useState(false);

  // Global state for graph data and processing
  // Restored once from localStorage via lazy initializers.
  const [initialSession] = useState<Session | null>(loadSession);
  const [graphData, setGraphData] = useState<GraphData>(() => initialSession?.graph ?? { nodes: [], links: [] });
  const [documentNames, setDocumentNames] = useState<string[]>(() => initialSession?.documents ?? []);
  const documentCount = documentNames.length;
  const [knownIds, setKnownIds] = useState<Set<string>>(() => new Set(initialSession?.knownIds ?? []));
  const [documentTexts, setDocumentTexts] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>("Upload documents to get started.");
  const abortRef = useRef<AbortController | null>(null);

  // AI provider settings (lazy-loaded from localStorage, persisted on change)
  const [settings, setSettings] = useState<AiSettings>(loadSettings);
  const updateSettings = useCallback((partial: Partial<AiSettings>) => {
    setSettings(prev => ({ ...prev, ...partial }));
  }, []);
  useEffect(() => { saveSettings(settings); }, [settings]);

  // Debounced autosave of graph, progress and document names. Skipped while extraction streams in.
  useEffect(() => {
    if (isLoading) return;
    const t = setTimeout(() => {
      if (graphData.nodes.length === 0 && knownIds.size === 0 && documentNames.length === 0) clearSession();
      else saveSession({ version: 1, graph: graphData, knownIds: [...knownIds], documents: documentNames });
    }, 500);
    return () => clearTimeout(t);
  }, [graphData, knownIds, documentNames, isLoading]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try { localStorage.setItem('theme', theme); } catch { /* storage unavailable */ }
  }, [theme]);

  const toggleTheme = () => setTheme(prev => (prev === 'light' ? 'dark' : 'light'));

  const handleCancel = () => abortRef.current?.abort();

  useEffect(() => () => abortRef.current?.abort(), []);

  const extractChunk = (chunk: string, signal: AbortSignal): Promise<GraphData> => {
    const { apiProvider, zaiModel, zaiApiKey, geminiApiKey, ollamaModel, openrouterModel, openrouterApiKey } = settings;
    switch (apiProvider) {
      case 'zai': return extractKnowledgeGraphZai(chunk, zaiModel, zaiApiKey, signal);
      case 'google-gemini': return import('./services/geminiService').then((m) => m.extractKnowledgeGraph(chunk, geminiApiKey, signal));
      case 'ollama': return extractKnowledgeGraphOllama(chunk, ollamaModel, signal);
      case 'openrouter': return extractKnowledgeGraphOpenRouter(chunk, openrouterModel, openrouterApiKey, signal);
      default: throw new Error("Invalid API provider");
    }
  };

  const extractWithRetry = async (chunk: string, signal: AbortSignal): Promise<GraphData> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await extractChunk(chunk, signal);
      } catch (err) {
        if (isAbortError(err) || signal.aborted) throw err;
        if (isAuthError(err) || attempt >= MAX_ATTEMPTS) throw err;
        await sleep(1000 * 2 ** (attempt - 1), signal);
      }
    }
  };

  const handleFileUpload = async (file: File) => {
    if (!file || isLoading) return;
    const { apiProvider, zaiApiKey, openrouterApiKey, geminiApiKey } = settings;
    if (apiProvider === 'zai' && !zaiApiKey) {
      setError("Z.ai API Key is required. Please add it via the provider settings in the header.");
      setIsProviderModalOpen(true);
      return;
    }
    if (apiProvider === 'openrouter' && !openrouterApiKey) {
      setError("OpenRouter API Key is required. Please add it via the provider settings in the header.");
      setIsProviderModalOpen(true);
      return;
    }
    if (apiProvider === 'google-gemini' && !geminiApiKey) {
      setError("Google Gemini API Key is required. Please add it via the provider settings in the header.");
      setIsProviderModalOpen(true);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;

    setIsLoading(true);
    setError(null);
    setNotice(null);
    setStatusMessage("Reading and preparing document...");
    setGraphData({ nodes: [], links: [] }); // Clear previous graph
    setDocumentNames([]);
    setKnownIds(new Set());
    setDocumentTexts({});

    let text: string;
    try {
      if (isPdfFile(file)) {
        setStatusMessage("Extracting text from PDF...");
        const pdfjsLib = await loadPdfjs();
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        const numPages = pdf.numPages;
        const pages: string[] = [];
        let failedPages = 0;
        for (let i = 1; i <= numPages; i++) {
          if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
          setStatusMessage(`Reading page ${i} of ${numPages}...`);
          try {
            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent();
            pages.push(pageItemsToText(textContent.items));
          } catch (pageErr) {
            failedPages++;
            console.error(`Failed to read PDF page ${i}`, pageErr);
          }
        }
        text = pages.filter(Boolean).join('\n\n');
        if (failedPages > 0) setNotice(`${failedPages} of ${numPages} PDF pages could not be read and were skipped.`);
      } else if (isTextFile(file)) {
        text = await file.text();
      } else {
        throw new Error(`Unsupported file type: ${file.type || file.name}. Please upload a PDF, TXT, or MD file.`);
      }
    } catch (err) {
      if (isAbortError(err)) {
        setNotice("Cancelled.");
        setStatusMessage("Cancelled.");
      } else {
        const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred while reading the file.';
        setError(`Failed to read or parse the file. ${errorMessage}`);
        setStatusMessage("Error reading file.");
        console.error(err);
      }
      setIsLoading(false);
      return;
    }

    if (!text.trim()) {
      setError("The document appears to be empty or contains no text.");
      setIsLoading(false);
      setStatusMessage("Processing failed: empty document.");
      return;
    }

    const chunks = splitIntoChunks(text);
    const providerName = PROVIDER_NAMES[apiProvider];
    setStatusMessage(`Document split into ${chunks.length} parts. Starting analysis with ${providerName}...`);

    let failedChunks = 0;
    let succeededChunks = 0;
    let lastError = '';
    let aborted = false;
    try {
      for (const [index, chunk] of chunks.entries()) {
        if (signal.aborted) { aborted = true; break; }
        setStatusMessage(`Processing chunk ${index + 1} of ${chunks.length} with ${providerName}...`);
        let newGraphData: GraphData;
        try {
          newGraphData = await extractWithRetry(chunk, signal);
        } catch (err) {
          if (isAbortError(err) || signal.aborted) { aborted = true; break; }
          failedChunks++;
          lastError = err instanceof Error ? err.message : 'An unknown error occurred';
          if (isAuthError(err)) {
            // Same credentials fail for every remaining chunk.
            failedChunks += chunks.length - index - 1;
            break;
          }
          continue;
        }
        succeededChunks++;
        setGraphData(prev => {
          const existingNodeIds = new Set(prev.nodes.map(n => n.id));
          const newNodes: GraphData['nodes'] = [];
          for (const n of newGraphData.nodes) {
            if (!existingNodeIds.has(n.id)) { existingNodeIds.add(n.id); newNodes.push(n); }
          }
          const existingLinkKeys = new Set(prev.links.map(linkKey));
          const newLinks: GraphData['links'] = [];
          for (const l of newGraphData.links) {
            const k = linkKey(l);
            if (!existingLinkKeys.has(k)) { existingLinkKeys.add(k); newLinks.push(l); }
          }
          return { nodes: [...prev.nodes, ...newNodes], links: [...prev.links, ...newLinks] };
        });
      }

      if (succeededChunks > 0) {
        setDocumentNames([file.name]);
        setDocumentTexts({ [file.name]: text.slice(0, MAX_STORED_TEXT) });
      }
      if (aborted) {
        setNotice(`Cancelled after ${succeededChunks} of ${chunks.length} chunks. Partial graph kept.`);
        setStatusMessage("Processing cancelled.");
        if (succeededChunks > 0) setActiveTab('graph');
      } else if (failedChunks > 0) {
        setError(`Failed to process ${failedChunks} of ${chunks.length} chunks. ${lastError}`);
        setStatusMessage(succeededChunks > 0 ? "Graph built with errors. Partial results kept." : "An error occurred during processing.");
        if (succeededChunks > 0) setActiveTab('graph');
      } else {
        setStatusMessage("Graph successfully built. View it in the 'Knowledge Graph' tab.");
        setActiveTab('graph');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setIsLoading(false);
    }
  };

  const handleClearGraph = () => {
    setGraphData({ nodes: [], links: [] });
    setDocumentNames([]);
    setKnownIds(new Set());
    setDocumentTexts({});
    setStatusMessage("Graph cleared. Upload a new document to begin.");
  };
  
  const handleExport = () => {
    const json = exportSession({ version: 1, graph: graphData, knownIds: [...knownIds], documents: documentNames });
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'knowledge-graph.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (session: Session, mode: 'replace' | 'merge') => {
    if (mode === 'replace') {
      setGraphData(session.graph);
      setKnownIds(new Set(session.knownIds));
      setDocumentNames(session.documents);
      setDocumentTexts({});
      return;
    }
    setGraphData(prev => {
      const ids = new Set(prev.nodes.map(n => n.id));
      const keys = new Set(prev.links.map(linkKey));
      return {
        nodes: [...prev.nodes, ...session.graph.nodes.filter(n => !ids.has(n.id))],
        links: [...prev.links, ...session.graph.links.filter(l => !keys.has(linkKey(l)))],
      };
    });
    setKnownIds(prev => new Set([...prev, ...session.knownIds]));
    setDocumentNames(prev => [...new Set([...prev, ...session.documents])]);
  };

  const handleClearSaved = () => {
    clearSession();
    handleClearGraph();
  };

  const stats = useMemo(() => {
    const domains = new Set(graphData.nodes.map(n => n.domain).filter(Boolean));
    return {
      concepts: graphData.nodes.length,
      relationships: graphData.links.length,
      domains: domains.size,
      documents: documentCount,
    };
  }, [graphData, documentCount]);


  const renderActiveView = () => {
    switch (activeTab) {
      case 'overview':
        return <OverviewView stats={stats} />;
      case 'upload':
        return <UploadView 
            onFileUpload={handleFileUpload} 
            isLoading={isLoading} 
            statusMessage={statusMessage} 
            error={error}
            notice={notice}
            onCancel={handleCancel}
        />;
      case 'graph':
        return <KnowledgeGraphView 
          graphData={graphData}
          isLoading={isLoading}
          statusMessage={statusMessage}
          error={error}
          onClearGraph={handleClearGraph}
        />;
      case 'search':
        return <SearchView graphData={graphData} settings={settings} />;
      case 'learningPaths':
        return <LearningPathsView graph={graphData} knownIds={knownIds} onKnownChange={setKnownIds} />;
      case 'insights':
        return <InsightsView stats={stats} graph={graphData} knownIds={knownIds} />;
      case 'textAnalysis':
        return <TextAnalysisView documents={documentTexts} graph={graphData} />;
      case 'settings':
        return <SettingsView onExport={handleExport} onImport={handleImport} onClearSaved={handleClearSaved} />;
      default:
        return <OverviewView stats={stats} />;
    }
  };

  return (
    <div className={`h-full w-full font-sans flex flex-col bg-background text-foreground`}>
      <Header 
        theme={theme} 
        toggleTheme={toggleTheme} 
        apiProvider={settings.apiProvider}
        onOpenProviderModal={() => setIsProviderModalOpen(true)}
      />
      <div className='border-b border-border'>
        <Navigation activeTab={activeTab} setActiveTab={setActiveTab} />
      </div>
      <main className="flex-1 overflow-auto p-4 sm:p-8 bg-muted/30">
        <Suspense fallback={<div className="p-8 text-sm text-muted-foreground">Loading...</div>}>
          {renderActiveView()}
        </Suspense>
      </main>
      <AIProviderModal 
        isOpen={isProviderModalOpen}
        onClose={() => setIsProviderModalOpen(false)}
        settings={settings}
        onChange={updateSettings}
      />
    </div>
  );
};

export default App;