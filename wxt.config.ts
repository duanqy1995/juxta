import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  srcDir: 'src',
  outDir: 'dist',
  outDirTemplate: 'juxta{{modeSuffix}}',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  hooks: {
    'entrypoints:resolved': (wxt, entrypoints) => {
      if (wxt.config.browser !== 'firefox') return;
      const idx = entrypoints.findIndex((e) => e.name === 'offscreen');
      if (idx !== -1) entrypoints.splice(idx, 1);
    },
  },
  manifest: ({ browser, manifestVersion }) => {
    const isFirefox = browser === 'firefox';
    const extensionPagesCsp = isFirefox
      ? "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src https: http:; object-src 'none'; base-uri 'none'; frame-ancestors 'none';"
      : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src https: http: file:; object-src 'none'; base-uri 'none'; frame-ancestors 'none';";

    return {
      default_locale: 'en',
      name: '__MSG_extName__',
      description: '__MSG_extDescription__',
      homepage_url: 'https://github.com/duanqy1995/juxta',
      permissions: isFirefox ? ['storage', 'activeTab'] : ['storage', 'activeTab', 'offscreen'],
      ...(isFirefox ? {} : { optional_permissions: ['tabCapture'] }),
      host_permissions: isFirefox
        ? ['https://*/*', 'http://*/*']
        : ['https://*/*', 'http://*/*', 'file://*/*.pdf', 'file://*/*.PDF'],
      commands: {
        'toggle-translate': {
          suggested_key: {
            default: 'Alt+S',
            mac: 'Alt+S',
          },
          description: '__MSG_cmdToggleTranslate__',
        },
      },
      icons: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        128: 'icon/128.png',
      },
      content_security_policy:
        manifestVersion === 2 ? extensionPagesCsp : { extension_pages: extensionPagesCsp },
      ...(isFirefox
        ? {
            browser_specific_settings: {
              gecko: {
                id: 'juxta@duanqy1995.github.io',
                strict_min_version: '142.0',
                data_collection_permissions: {
                  required: ['websiteContent'],
                },
              },
            },
          }
        : {}),
    };
  },
});
