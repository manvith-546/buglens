import { del, get, post, request } from './client';

export const api = {
  auth: {
    login: (email, password) => post('/auth/login', { email, password }),
    register: (name, email, password) => post('/auth/register', { name, email, password }),
    me: () => get('/auth/me'),
    updateProfile: (name) => request('PUT', '/auth/me', { body: { name } }),
    changePassword: (currentPassword, newPassword) => request('PUT', '/auth/password', { body: { currentPassword, newPassword } }),
  },

  dashboard: () => get('/dashboard'),

  history: {
    list: (params) => get('/history', params),
    get: (id) => get(`/history/${id}`),
    remove: (id) => del(`/history/${id}`),
    clear: (type) => request('DELETE', '/history', { params: { type } }),
  },

  projects: {
    list: () => get('/projects'),
    upload: (file, name, description) => {
      const form = new FormData();
      form.append('file', file);
      if (name) form.append('name', name);
      if (description) form.append('description', description);
      return request('POST', '/projects/upload', { form });
    },
    importGithub: (repo, branch, name) => post('/projects/import', { repo, branch, name }),
    get: (id) => get(`/projects/${id}`),
    remove: (id) => del(`/projects/${id}`),
    tree: (id) => get(`/projects/${id}/tree`),
    file: (id, path) => get(`/projects/${id}/file`, { path }),
    issues: (id, filters) => get(`/projects/${id}/issues`, filters),
    analyze: (id) => post(`/projects/${id}/analyze`),
    applyFix: (id, path, content) => post(`/projects/${id}/files/apply`, { path, content }),
    undoFix: (id, path) => post(`/projects/${id}/files/undo`, { path }),
    report: (id) => get(`/projects/${id}/report`),
  },

  ai: {
    bugs: (id, path) => post(`/projects/${id}/ai/bugs`, { path }),
    review: (id, path) => post(`/projects/${id}/ai/review`, { path }),
    tests: (id, path, framework) => post(`/projects/${id}/ai/tests`, { path, framework }),
    docs: (id, scope, path) => post(`/projects/${id}/ai/docs`, { scope, path }),
    chat: (id, messages, activePath, threadId) => post(`/projects/${id}/ai/chat`, { messages, activePath, threadId }),
    threads: (id) => get(`/projects/${id}/ai/chat/threads`),
    thread: (threadId) => get(`/ai/chat/threads/${encodeURIComponent(threadId)}`),
    deleteThread: (threadId) => del(`/ai/chat/threads/${encodeURIComponent(threadId)}`),
    fix: (id, path, issueIds, instruction) => post(`/projects/${id}/ai/fix`, { path, issueIds, instruction }),
    history: (id, type) => get(`/projects/${id}/ai/history`, { type }),
    explainError: (error, code, language) => post('/ai/explain-error', { error, code, language }),
    errorHistory: () => get('/ai/explain-error/history'),
  },

  github: {
    list: () => get('/github/repos'),
    track: (repo) => post('/github/repos', { repo }),
    get: (id) => get(`/github/repos/${id}`),
    sync: (id) => post(`/github/repos/${id}/sync`),
    remove: (id) => del(`/github/repos/${id}`),
  },

  system: {
    status: () => get('/system/status'),
  },
};
