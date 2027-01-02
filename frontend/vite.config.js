import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import process from "node:process";
import path, { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1"]);

const getApiProxyTarget = async (env) => {
  if (env.SEMS_TEST_MODE === "1") {
    const testTarget = env.SEMS_TEST_API_TARGET;
    const apiBase = env.VITE_API_URL;
    if (!testTarget || !apiBase) {
      throw new Error("Browser test mode requires explicit SEMS_TEST_API_TARGET and VITE_API_URL values.");
    }

    let target;
    let configuredApi;
    try {
      target = new URL(testTarget);
      configuredApi = new URL(apiBase);
    } catch {
      throw new Error("Browser test API targets must be absolute, verifiable URLs.");
    }

    const targetHost = target.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (
      target.protocol !== "http:"
      || !LOOPBACK_HOSTS.has(targetHost)
      || !target.port
      || target.port === "5000"
      || target.username
      || target.password
      || target.pathname !== "/"
      || target.search
      || target.hash
      || configuredApi.origin !== target.origin
      || configuredApi.username
      || configuredApi.password
      || configuredApi.search
      || configuredApi.hash
      || configuredApi.pathname.replace(/\/+$/, "") !== "/api"
    ) {
      throw new Error("Browser tests must use one explicit loopback API target, distinct from port 5000.");
    }

    let timeout;
    try {
      const controller = new AbortController();
      timeout = setTimeout(() => controller.abort(), 3000);
      const response = await fetch(new URL("/api/__test/isolation", target.origin), {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("Isolation endpoint unavailable.");
      const isolation = await response.json();
      if (
        isolation?.isolated !== true
        || isolation?.database !== "mongodb-memory-server"
        || isolation?.boundHost !== "127.0.0.1"
      ) {
        throw new Error("Backend did not confirm its isolated test database.");
      }
    } catch {
      throw new Error("Browser test backend isolation could not be verified; refusing to start Vite.");
    } finally {
      clearTimeout(timeout);
    }

    return target.origin;
  }

  const apiBase = env.VITE_API_URL;
  if (apiBase && /^https?:\/\//i.test(apiBase)) {
    return new URL(apiBase).origin;
  }
  return env.SEMS_DEV_API_TARGET || "http://127.0.0.1:5000";
};

// https://vite.dev/config/
export default defineConfig(async ({ mode }) => {
  const env = {
    ...loadEnv(mode, process.cwd(), ["VITE_", "SEMS_"]),
    ...process.env,
  };
  const apiProxyTarget = await getApiProxyTarget(env);
  // A preview may inherit the production API and realtime URLs. Prevent
  // background requests until preview credentials and storage are isolated.
  const sharedPreview = (env.VERCEL || env.VERCEL_ENV || env.VERCEL_TARGET_ENV) &&
    (env.VERCEL_ENV !== "production" ||
      (env.VERCEL_TARGET_ENV && env.VERCEL_TARGET_ENV !== "production"));

  return {
    plugins: [
      sharedPreview && {
        name: "sems-preview-isolation",
        transformIndexHtml() {
          return [{
            tag: "meta",
            attrs: {
              "http-equiv": "Content-Security-Policy",
              content: "connect-src 'none'; form-action 'none'; img-src 'self' data: blob:",
            },
            injectTo: "head-prepend",
          }];
        },
      },
      react({
        babel: {
          plugins: [
            ["styled-jsx/babel", { "plugins": ["styled-jsx-plugin-sass"] }]
          ]
        }
      })
    ],

    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
        react: path.resolve(__dirname, "node_modules/react"),
        "react-dom": path.resolve(__dirname, "node_modules/react-dom"),
      },
    },

    server: {
      host: true,
      port: env.SEMS_TEST_MODE === "1"
        ? Number(env.SEMS_TEST_FRONTEND_PORT || 5174)
        : 5173,
      proxy: {
        "/api": {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },

    build: {
      outDir: "dist",
      sourcemap: false,
      rollupOptions: {
        output: {
          // manualChunks should be a FUNCTION, not an object
          manualChunks(id) {
            // Vendor chunks
            if (id.includes('node_modules')) {
              // React vendor
              if (id.includes('react') || id.includes('react-dom') || id.includes('react-router-dom')) {
                return 'vendor-react';
              }
              // UI vendors
              if (id.includes('lucide-react') || id.includes('framer-motion')) {
                return 'vendor-ui';
              }
              // Chart vendors
              if (id.includes('chart.js') || id.includes('react-chartjs-2')) {
                return 'vendor-chart';
              }
              // Three.js vendors
              if (id.includes('three') || id.includes('@react-three')) {
                return 'vendor-three';
              }
              // Other vendors
              return 'vendor-other';
            }
          }
        },
      },
    },

    css: {
      postcss: './postcss.config.js',
    },
  };
});
