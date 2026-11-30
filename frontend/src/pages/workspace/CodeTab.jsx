import { useEffect, useState } from 'react';
import { LuFileCode } from 'react-icons/lu';
import { api } from '../../api/endpoints';
import { EmptyState, ErrorNote, Loading } from '../../components/ui';
import CodeViewer from '../../components/workspace/CodeViewer';
import CopilotPanel from '../../components/workspace/CopilotPanel';
import FileTree from '../../components/workspace/FileTree';
import FixSheet from '../../components/workspace/FixSheet';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';

export default function CodeTab({ projectId, tree, openPath, focusLine, onOpen, onIssuesChanged, fixRequest, onFixHandled }) {
  const toast = useToast();
  const [results, setResults] = useState({});
  const [fixing, setFixing] = useState(null); // { issue } while the Fix it sheet is open
  const [undoing, setUndoing] = useState(false);
  const [version, setVersion] = useState(0);
  const file = useAsync(() => (openPath ? api.projects.file(projectId, openPath) : Promise.resolve(null)), [projectId, openPath, version]);
  const [jumpLine, setJumpLine] = useState(focusLine);

  useEffect(() => {
    setJumpLine(focusLine);
  }, [focusLine, openPath]);

  // "Fix" pressed somewhere else (the Findings tab) opens the sheet once that file has loaded.
  useEffect(() => {
    if (fixRequest && file.data && file.data.path === fixRequest.path) {
      setFixing({ issue: fixRequest.issue || null });
      onFixHandled?.();
    }
  }, [fixRequest, file.data, onFixHandled]);

  // After Apply or Undo: show the new text and findings, and drop copilot results computed on the old text.
  const afterChange = (newFile) => {
    file.setData(newFile);
    setResults((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith(`${newFile.path}::`))));
    onIssuesChanged?.();
  };

  const undo = async () => {
    setUndoing(true);
    try {
      const res = await api.projects.undoFix(projectId, openPath);
      afterChange(res.file);
      toast.info('Restored the previous version.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUndoing(false);
    }
  };

  const setResult = (key, value) => setResults((r) => ({ ...r, [key]: value }));
  const issuesChanged = () => {
    setVersion((v) => v + 1);
    onIssuesChanged?.();
  };

  return (
    <div className="ide">
      <div className="ide__pane ide__pane--tree">
        <FileTree tree={tree} activePath={openPath} onOpen={(p) => onOpen(p)} />
      </div>
      <div className="ide__pane ide__pane--code">
        {!openPath && (
          <EmptyState icon={LuFileCode} title="Choose a file">
            Files with findings show a count. Start with the highest numbers.
          </EmptyState>
        )}
        {openPath && file.loading && !file.data && <Loading label="Opening file" />}
        {openPath && file.error && (
          <div style={{ padding: 16 }}>
            <ErrorNote error={file.error} onRetry={file.reload} />
          </div>
        )}
        {file.data && (
          <CodeViewer
            file={file.data}
            focusLine={jumpLine}
            onFixIssue={(issue) => setFixing({ issue })}
            onUndo={undo}
            undoing={undoing}
          />
        )}
      </div>
      <div className="ide__pane copilot">
        <CopilotPanel
          projectId={projectId}
          path={openPath}
          results={results}
          setResult={setResult}
          onJump={(line) => setJumpLine(line)}
          onIssuesChanged={issuesChanged}
          onFix={() => setFixing({ issue: null })}
          findings={file.data?.issues?.length || 0}
        />
      </div>
      {fixing && file.data && (
        <FixSheet
          projectId={projectId}
          path={file.data.path}
          original={file.data.content}
          issue={fixing.issue}
          onClose={() => setFixing(null)}
          onApplied={afterChange}
        />
      )}
    </div>
  );
}
