import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { LuCompass } from 'react-icons/lu';
import AppShell from './components/layout/AppShell';
import { useCrumbs } from './components/layout/ShellContext';
import { EmptyState, Loading } from './components/ui';
import { useAuth } from './context/AuthContext';
import AuthPage from './pages/AuthPage';
import Dashboard from './pages/Dashboard';
import ErrorExplainer from './pages/ErrorExplainer';
import History from './pages/History';
import Projects from './pages/Projects';
import RepoDetail from './pages/RepoDetail';
import Repos from './pages/Repos';
import Settings from './pages/Settings';
import Workspace from './pages/Workspace';

function RequireAuth({ children }) {
  const { status, leftOnPurpose } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Loading label="Starting BugLens" />;
  if (status === 'signed-out') return <Navigate to="/login" replace state={leftOnPurpose ? null : { from: location.pathname }} />;
  return children;
}

function PublicOnly({ children }) {
  const { status } = useAuth();
  if (status === 'loading') return <Loading label="Starting BugLens" />;
  if (status === 'signed-in') return <Navigate to="/" replace />;
  return children;
}

function NotFound() {
  useCrumbs([{ label: 'Not found' }]);
  return (
    <div className="page">
      <div className="panel">
        <EmptyState icon={LuCompass} title="This page does not exist" actions={<Link className="btn btn--primary" to="/">Go to the dashboard</Link>}>
          The link may be old, or the project may have been deleted.
        </EmptyState>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<PublicOnly><AuthPage mode="login" /></PublicOnly>} />
      <Route path="/register" element={<PublicOnly><AuthPage mode="register" /></PublicOnly>} />
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/projects/:id/:tab?" element={<Workspace />} />
        <Route path="/history" element={<History />} />
        <Route path="/explain" element={<ErrorExplainer />} />
        <Route path="/github" element={<Repos />} />
        <Route path="/github/:id" element={<RepoDetail />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
