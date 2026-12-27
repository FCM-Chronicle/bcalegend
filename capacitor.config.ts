import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.bcalegend.app',
  appName: 'BCA Legend',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
