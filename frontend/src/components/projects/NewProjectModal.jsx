import { useRef, useState } from 'react';
import { LuFileArchive, LuGithub, LuUpload } from 'react-icons/lu';
import { api } from '../../api/endpoints';
import { Modal, Spinner } from '../ui';

const MB = 1024 * 1024;

export default function NewProjectModal({ onClose, onCreated, initialMode = 'upload' }) {
  const [mode, setMode] = useState(initialMode);
  const [file, setFile] = useState(null);
  const [over, setOver] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', repo: '', branch: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const pick = (f) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith('.zip')) {
      setError('Choose a .zip file. Compress the project folder first.');
      return;
    }
    if (f.size > 100 * MB) {
      setError('The zip is larger than 100 MB. Remove node_modules, target and build folders, then try again.');
      return;
    }
    setError(null);
    setFile(f);
  };

  const submit = async (e) => {
    e?.preventDefault();
    setError(null);
    if (mode === 'upload' && !file) return setError('Choose a .zip file to upload.');
    if (mode === 'github' && !form.repo.trim()) return setError('Enter a repository such as owner/name.');
    setBusy(true);
    try {
      const project =
        mode === 'upload'
          ? await api.projects.upload(file, form.name.trim(), form.description.trim())
          : await api.projects.importGithub(form.repo.trim(), form.branch.trim() || null, form.name.trim() || null);
      onCreated(project);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title="New project"
      description="BugLens keeps source files only. Dependencies, build output and binaries are skipped."
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn--primary" onClick={submit} disabled={busy}>
            {busy && <Spinner />}
            {mode === 'upload' ? (busy ? 'Uploading' : 'Upload project') : busy ? 'Importing' : 'Import repository'}
          </button>
        </>
      }
    >
      <div className="segmented" role="group" aria-label="Source" style={{ marginBottom: 20 }}>
        <button type="button" aria-pressed={mode === 'upload'} onClick={() => setMode('upload')}>
          Upload a zip
        </button>
        <button type="button" aria-pressed={mode === 'github'} onClick={() => setMode('github')}>
          Import from GitHub
        </button>
      </div>

      <form onSubmit={submit}>
        {mode === 'upload' ? (
          <>
            <div
              className={`dropzone${over ? ' is-over' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                pick(e.dataTransfer.files?.[0]);
              }}
            >
              {file ? <LuFileArchive aria-hidden /> : <LuUpload aria-hidden />}
              {file ? (
                <>
                  <strong>{file.name}</strong>
                  <span>{(file.size / MB).toFixed(1)} MB. Click to choose a different file.</span>
                </>
              ) : (
                <>
                  <strong>Drop a .zip here or click to browse</strong>
                  <span>Up to 100 MB</span>
                </>
              )}
              <input ref={inputRef} type="file" accept=".zip,application/zip" hidden onChange={(e) => pick(e.target.files?.[0])} />
            </div>
            <div className="field" style={{ marginTop: 18 }}>
              <label className="label" htmlFor="np-name">Name</label>
              <input id="np-name" className="input" placeholder={file ? file.name.replace(/\.zip$/i, '') : 'Defaults to the file name'} value={form.name} onChange={set('name')} />
            </div>
            <div className="field">
              <label className="label" htmlFor="np-desc">Description</label>
              <input id="np-desc" className="input" placeholder="Optional" value={form.description} onChange={set('description')} />
            </div>
          </>
        ) : (
          <>
            <div className="field">
              <label className="label" htmlFor="np-repo">Repository</label>
              <div className="input-group">
                <LuGithub aria-hidden />
                <input id="np-repo" className="input" placeholder="owner/name or https://github.com/owner/name" value={form.repo} onChange={set('repo')} />
              </div>
              <span className="hint">Private repositories need GITHUB_TOKEN on the server.</span>
            </div>
            <div className="field">
              <label className="label" htmlFor="np-branch">Branch</label>
              <input id="np-branch" className="input" placeholder="Default branch" value={form.branch} onChange={set('branch')} />
            </div>
            <div className="field">
              <label className="label" htmlFor="np-gname">Name</label>
              <input id="np-gname" className="input" placeholder="Defaults to the repository name" value={form.name} onChange={set('name')} />
            </div>
          </>
        )}
        {error && (
          <div className="form-error" role="alert" style={{ marginTop: 16 }}>
            {error}
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
