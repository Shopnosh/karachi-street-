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

const VEHICLE_KEYWORDS = [
  'car',
  'bus',
  'truck',
  'van',
  'bike',
  'quad',
  'moto',
  'atv',
  'scooter',
  'lamborghini',
  'mercedes',
  'mustang',
  'pontiac',
  'shelby',
  'diablo',
  'interceptor',
  'patrol',
  'hypersport',
  'sport',
  'sedan',
  'suv',
  'rickshaw',
  'vino',
];

const BUILDING_KEYWORDS = [
  'restaurant',
  'mcdonalds',
  'storefront',
  'window_display',
  'building',
  'house',
  'shop',
  'mall',
  'tower',
  'hotel',
];

function isModelFile(name: string): boolean {
  return /\.(glb|gltf)$/i.test(name);
}

function isBuildingProp(filename: string): boolean {
  const lower = filename.toLowerCase();
  if (lower === 'cafe.glb' || lower.startsWith('cafe-')) return true;
  return BUILDING_KEYWORDS.some((kw) => lower.includes(kw));
}

function isCharacterModel(filename: string): boolean {
  const lower = filename.toLowerCase();
  // Always classify police interceptor cars, patrol Mercedes, etc. as VEHICLES, never walking pedestrians!
  if (VEHICLE_KEYWORDS.some((kw) => lower.includes(kw))) return false;
  return CHAR_KEYWORDS.some((kw) => lower.includes(kw));
}

function baseStem(filename: string): string {
  return filename
    .toLowerCase()
    .replace(/\.(glb|gltf)$/i, '')
    .replace(/-v\d+$/i, '');
}

function versionRank(filename: string): number {
  const m = filename.match(/-v(\d+)\.(glb|gltf)$/i);
  return m ? parseInt(m[1], 10) : 0;
}

function formatModelName(filename: string): string {
  return filename
    .replace(/\.(glb|gltf)$/i, '')
    .replace(/-v\d+$/i, '')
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

  // Deduplicate by base stem (preferring higher -vN version when duplicates exist)
  const bestByStem = new Map<string, string>();
  const considerFile = (filename: string) => {
    if (!isModelFile(filename) || isBuildingProp(filename)) return;
    const stem = baseStem(filename);
    const prev = bestByStem.get(stem);
    if (!prev || versionRank(filename) >= versionRank(prev)) {
      bestByStem.set(stem, filename);
    }
  };

  if (fs.existsSync(modelsDir)) {
    for (const f of fs.readdirSync(modelsDir)) {
      considerFile(f);
    }
  }

  const rootFiles: string[] = [];
  for (const f of fs.readdirSync(rootDir)) {
    const full = path.resolve(rootDir, f);
    if (isModelFile(f) && fs.statSync(full).isFile()) {
      rootFiles.push(f);
      considerFile(f);
    }
  }

  const registered = new Set<string>();
  for (const entry of [...manifest.cars, ...manifest.characters]) {
    if (entry?.file) {
      registered.add(baseStem(decodeURIComponent(path.basename(entry.file))));
    }
  }

  for (const [stem, filename] of bestByStem.entries()) {
    if (registered.has(stem)) continue;
    registered.add(stem);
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
  }

  const activeRootFiles = rootFiles.filter((f) =>
    [...manifest.cars, ...manifest.characters].some(
      (entry) => decodeURIComponent(path.basename(entry.file)).toLowerCase() === f.toLowerCase()
    )
  );

  return {manifest, rootFiles: activeRootFiles};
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
