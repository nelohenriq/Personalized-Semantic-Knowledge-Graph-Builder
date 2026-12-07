import React, { useRef, useState } from 'react';
import Card from '../components/Card';
import { Session, parseSession } from '../utils/persistence';

interface SettingsViewProps {
  onExport: () => void;
  onImport: (session: Session, mode: 'replace' | 'merge') => void;
  onClearSaved: () => void;
}

const buttonCls = 'px-4 py-2 rounded-lg text-sm font-medium bg-secondary text-secondary-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring transition-colors';

const SettingsView: React.FC<SettingsViewProps> = ({ onExport, onImport, onClearSaved }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'replace' | 'merge'>('replace');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file
    if (!file) return;
    try {
      const session = parseSession(await file.text());
      if (!session) {
        setMessage({ ok: false, text: 'Invalid file: not a knowledge graph export.' });
        return;
      }
      onImport(session, mode);
      setMessage({ ok: true, text: `Imported ${session.graph.nodes.length} concepts (${mode}).` });
    } catch {
      setMessage({ ok: false, text: 'Could not read the file.' });
    }
  };

  const handleClear = () => {
    if (window.confirm('Delete the saved graph and progress from this browser? This cannot be undone.')) {
      onClearSaved();
      setMessage({ ok: true, text: 'Saved data cleared.' });
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <Card>
        <h3 className="text-lg font-semibold">Export graph</h3>
        <p className="text-sm text-muted-foreground mb-4">Download your graph and learning progress as a .json file. API keys are not included.</p>
        <button type="button" className={buttonCls} onClick={onExport}>Download .json</button>
      </Card>

      <Card>
        <h3 className="text-lg font-semibold">Import graph</h3>
        <p className="text-sm text-muted-foreground mb-4">Load a previously exported file.</p>
        <div className="flex flex-wrap items-center gap-4">
          <label htmlFor="import-mode" className="text-sm font-medium">Mode</label>
          <select
            id="import-mode"
            value={mode}
            onChange={e => setMode(e.target.value as 'replace' | 'merge')}
            className="px-3 py-2 bg-secondary border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="replace">Replace current graph</option>
            <option value="merge">Merge into current graph</option>
          </select>
          <button type="button" className={buttonCls} onClick={() => fileRef.current?.click()}>Choose file...</button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" aria-label="Import graph file" onChange={handleFile} />
        </div>
      </Card>

      <Card>
        <h3 className="text-lg font-semibold">Clear saved data</h3>
        <p className="text-sm text-muted-foreground mb-4">Removes the graph, progress, and document list saved in this browser.</p>
        <button type="button" className={`${buttonCls} text-red-600`} onClick={handleClear}>Clear saved data</button>
      </Card>

      {message && (
        <p role="status" className={`text-sm ${message.ok ? 'text-green-600' : 'text-red-600'}`}>{message.text}</p>
      )}
    </div>
  );
};

export default SettingsView;
