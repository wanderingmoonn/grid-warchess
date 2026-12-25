const { build } = require('esbuild');
(async () => {
  const r = await build({ entryPoints: ['src/main.ts'], bundle: true, format: 'iife', write: false, loader: { '.css': 'text' }, target: 'es2022', logLevel: 'silent' });
  const fs = require('fs');
  fs.writeFileSync('/tmp/bundle.js', r.outputFiles[0].text);
  console.log('bundle bytes', r.outputFiles[0].text.length);
})();
