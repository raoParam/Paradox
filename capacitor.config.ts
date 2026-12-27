import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.raoparam.paradox',
  appName: 'PARADOX',
  webDir: 'dist',
  backgroundColor: '#05070a',
  android: {
    backgroundColor: '#05070a',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
