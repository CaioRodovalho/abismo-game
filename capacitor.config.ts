import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.abismo.game',
  appName: 'Abismo',
  webDir: 'dist',
  android: {
    backgroundColor: '#090e1a',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 220,
      launchFadeOutDuration: 150,
      backgroundColor: '#090e1a',
      showSpinner: false,
    },
  },
};

export default config;
