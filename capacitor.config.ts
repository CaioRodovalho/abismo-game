import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.abismo.game',
  appName: 'Abismo',
  webDir: 'dist',
  android: {
    backgroundColor: '#0a121c',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 600,
      backgroundColor: '#0a121c',
      showSpinner: false,
    },
  },
};

export default config;
