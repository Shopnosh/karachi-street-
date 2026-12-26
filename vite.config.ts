import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

interface BundledModelEntry {
  name: string;
  file: string;
  rotDeg?: number;
  scale?: number;
}

interface BundledManifest {
  cars: BundledModelEntry[];
  characters: BundledModelEntry[];
}

const CHAR_KEYWORDS = [
  'bilal',
  'kabir',
  'raza',
  'sara',
  'boy',
  'girl',
  'man',
  'woman',
  'person',
  'human',
  'char',
  'character',
  'adventurer',
  'soldier',
  'player',
  'npc',
  'walking',
  'police',
  'guard',
  'lady',
  'kid',
  'hero',
  'avatar',
  'male',
  'female',
];

function isModelFile(name: string): boolean {
  return /\.(glb|gltf)$/i.test(name);
}

function isCharacterModel(filename: string): boolean {
  const lower = filename.toLowerCase();
  return CHAR_KEYWORDS.some((kw) => lower.includes(kw));
}

function formatModelName(filename: string): string {
  return filename
    .replace(/\.(glb|gltf)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function buildAutoManifest(rootDir: string): {
  manifest: BundledManifest;
  rootFiles: string[];
} {
  const modelsDir = path.resolve(rootDir, 'public/models');
  const manifestPath = path.resolve(modelsDir, 'manifest.json');

  const manifest: BundledManifest = {cars: [], characters: []};
  if (fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (Array.isArray(parsed.cars)) manifest.cars = parsed.cars;
      if (Array.isArray(parsed.characters)) manifest.characters = parsed.characters;
    } catch {
      // Ignore malformed manifest and rebuild cleanly from discovered files
    }
  }

  const registered = new Set<string>();
  for (const entry of [...manifest.cars, ...manifest.characters]) {
    if (entry?.file) {
      registered.add(decodeURIComponent(path.basename(entry.file)).toLowerCase());
    }
  }

  const registerDiscovered = (filename: string) => {
    const key = filename.toLowerCase();
    if (registered.has(key)) return;
    registered.add(key);
    const entry: BundledModelEntry = {
      name: formatModelName(filename),
      file: `/models/${encodeURIComponent(filename)}`,
      rotDeg: 0,
      scale: 1,
    };
    if (isCharacterModel(filename)) {
      manifest.characters.push(entry);
    } else {
      manifest.cars.push(entry);
    }
  };

  if (fs.existsSync(modelsDir)) {
    for (const f of fs.readdirSync(modelsDir)) {
      if (isModelFile(f)) registerDiscovered(f);
    }
  }

  const rootFiles: string[] = [];
  for (const f of fs.readdirSync(rootDir)) {
    const full = path.resolve(rootDir, f);
    if (isModelFile(f) && fs.statSync(full).isFile()) {
      rootFiles.push(f);
      registerDiscovered(f);
    }
  }

  return {manifest, rootFiles};
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Auto-bundles any .glb/.gltf placed in EITHER the project root OR public/models/
      // and writes dist/models/manifest.json automatically on build (works cleanly on Netlify).
      {
        name: 'auto-bundle-glb-models',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const urlPath = (req.url || '').split('?')[0];
            if (urlPath === '/models/manifest.json') {
              const {manifest} = buildAutoManifest(__dirname);
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(manifest, null, 2));
              return;
            }
            if (urlPath.startsWith('/models/') && isModelFile(urlPath)) {
              const fileName = decodeURIComponent(path.basename(urlPath));
              const rootCandidate = path.resolve(__dirname, fileName);
              const publicCandidate = path.resolve(__dirname, 'public/models', fileName);
              if (
                fs.existsSync(rootCandidate) &&
                !fs.existsSync(publicCandidate) &&
                fs.statSync(rootCandidate).isFile()
              ) {
                res.setHeader('Content-Type', 'model/gltf-binary');
                fs.createReadStream(rootCandidate).pipe(res);
                return;
              }
            }
            next();
          });
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) return;
          const distModels = path.resolve(distDir, 'models');
          fs.mkdirSync(distModels, {recursive: true});

          const {manifest, rootFiles} = buildAutoManifest(__dirname);
          for (const filename of rootFiles) {
            const src = path.resolve(__dirname, filename);
            const dest = path.resolve(distModels, filename);
            if (!fs.existsSync(dest)) {
              fs.copyFileSync(src, dest);
            }
          }
          fs.writeFileSync(
            path.resolve(distModels, 'manifest.json'),
            JSON.stringify(manifest, null, 2),
          );
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
