import { ipcMain } from 'electron';
import { ClusterService } from '@main/services/clusterService';

export function registerClusterIpc(): void {
  const service = new ClusterService();

  ipcMain.handle('clusters:list', () => service.listClusters());
  ipcMain.handle('clusters:get', (_event, clusterId: string) => service.getCluster(clusterId));
  ipcMain.handle('clusters:regenerate', () => service.regenerateClusters());
}
