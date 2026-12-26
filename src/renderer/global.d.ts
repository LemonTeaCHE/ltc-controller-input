import type { ElectronApi } from '../preload/preload';

declare global {
  interface Window {
    ltcApi: ElectronApi;
  }
}
