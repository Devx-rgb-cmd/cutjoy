// Builds transformers.js in this folder: the library with only its Whisper speech model, so visitors download less.
// To rebuild: npm install @huggingface/transformers@4.3.2 esbuild in an empty folder, then run node <path to this file> there.
import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { build } = createRequire(path.resolve('x.js'))('esbuild'), src = path.resolve('node_modules/@huggingface/transformers/src'), only = {
  'models.js': "export * from './whisper/modeling_whisper.js';", 'tokenizers.js': "export * from './whisper/tokenization_whisper.js';", 'processors.js': "export * from './whisper/processing_whisper.js';",
  'feature_extractors.js': "export * from './whisper/feature_extraction_whisper.js'; export { FeatureExtractor } from '../feature_extraction_utils.js';", 'image_processors.js': 'export {};',
};
await build({
  entryPoints: [path.join(src, 'transformers.js')], bundle: true, minify: true, format: 'esm', platform: 'browser', target: 'es2022', legalComments: 'inline', outfile: path.join(path.dirname(fileURLToPath(import.meta.url)), 'transformers.js'),
  plugins: [{ name: 'whisper-only', setup(b) {
    b.onResolve({ filter: /^onnxruntime-/ }, () => ({ path: './ort.js', external: true }));
    b.onResolve({ filter: /^(node:.*|fs|path|url|stream|stream\/promises|sharp)$/ }, () => ({ path: 'none', namespace: 'none' }));
    b.onLoad({ filter: /onnx-node\.js$/ }, () => ({ contents: 'export default {};' })); // only for running outside a browser
    b.onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'module.exports = {};' }));
    b.onLoad({ filter: /[\\/]src[\\/]models[\\/][a-z_]+\.js$/ }, a => { const n = path.basename(a.path); if (only[n]) return { contents: only[n], resolveDir: path.dirname(a.path) }; if (n === 'registry.js') return { contents: readFileSync(a.path, 'utf8').replace(/^\s*\['[^']+', (?:'[^']+'|\[[^\]]*\])\],\r?\n/gm, l => /whisper/i.test(l) ? l : ''), resolveDir: path.dirname(a.path) }; });
  } }],
});