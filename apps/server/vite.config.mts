import { fileURLToPath, pathToFileURL } from 'node:url';
import { vendureDashboardPlugin } from '@vendure/dashboard/vite';
import { defaultClientConditions, defineConfig, type Plugin, searchForWorkspaceRoot } from 'vite';
import { dashboardBrandingPlugin } from './src/config/dashboard-branding.vite.js';
import { dashboardDevApi } from './src/config/dashboard-dev-api.js';
import { DASHBOARD_BASE_PATH } from './src/config/dashboard-route.js';
import { DASHBOARD_THEME } from './src/config/dashboard-theme.vite.js';

/**
 * Workspace packages are read from their source, like the host-run server does. `vendureDashboardPlugin`
 * (3.8.1) replaces `resolve` wholesale in its `config` hook, so a top-level `resolve.conditions` would be
 * dropped: this plugin adds the conditions back after it.
 */
const workspaceSourceConditions: Plugin = {
  name: 'cod:workspace-source-conditions',
  enforce: 'post',
  config: () => ({ resolve: { conditions: ['@cod/source', ...defaultClientConditions] } }),
};

/** The dashboard of the api role (ADR 0010): `build:dashboard` writes it where `DashboardPlugin` serves it. */
export default defineConfig(({ mode }) => {
  const production = mode === 'production';
  return {
    base: DASHBOARD_BASE_PATH,
    // The plugin moves Vite's root into @vendure/dashboard, so this outDir lies outside it, and Vite only
    // empties an outDir outside its root when told to: otherwise old hashed assets pile up.
    build: { outDir: 'dist/dashboard', emptyOutDir: true },
    // The plugin dashboards and the font files live outside this package.
    server: { fs: { allow: [searchForWorkspaceRoot(process.cwd())] } },
    plugins: [
      vendureDashboardPlugin({
        vendureConfigPath: pathToFileURL('./src/vendure-config.ts'),
        // The built dashboard calls the api that serves it; `vite dev` calls the host-run api (API_HOST, API_PORT).
        api: production ? { host: 'auto', port: 'auto' } : dashboardDevApi(process.env),
        gqlOutputPath: './src/gql',
        // Colours and radius of DESIGN.md, as data.
        theme: DASHBOARD_THEME,
        // The plugin guesses the folder from where @vendure/core resolves, which under pnpm is the store; the
        // workspace plugins are linked into this package's node_modules, so it must scan this one.
        pluginPackageScanner: { nodeModulesRoot: fileURLToPath(new URL('./node_modules', import.meta.url)) },
      }),
      // Its `pre` hook runs before the stock base-path rewrite, whatever the plugin order.
      dashboardBrandingPlugin(DASHBOARD_BASE_PATH),
      workspaceSourceConditions,
    ],
  };
});
