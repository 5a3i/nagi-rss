import { useEffect } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ArticlesPage } from './routes/ArticlesPage';
import { ClusterDetailPage } from './routes/ClusterDetailPage';
import { ClustersPage } from './routes/ClustersPage';
import { FeedsPage } from './routes/FeedsPage';
import { ProfilePage } from './routes/ProfilePage';
import { SettingsPage } from './routes/SettingsPage';
import { ipcClient } from './lib/ipcClient';

export default function App(): JSX.Element {
  const navigate = useNavigate();

  useEffect(() => {
    return ipcClient.navigation.onClusterRequested((clusterId) => {
      navigate(`/clusters/${clusterId}`);
    });
  }, [navigate]);

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<ClustersPage />} />
        <Route path="/articles" element={<ArticlesPage />} />
        <Route path="/feeds" element={<FeedsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/clusters/:clusterId" element={<ClusterDetailPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
