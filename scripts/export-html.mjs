import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');
const outPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(distDir, 'striker-1st-standalone.html');

let html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');

// Inline CSS stylesheets from dist/assets
html = html.replace(
  /<link\s+rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g,
  (match, href) => {
    const filePath = path.join(distDir, href.replace(/^\//, ''));
    if (!fs.existsSync(filePath)) return match;
    const css = fs.readFileSync(filePath, 'utf8');
    return `<style>\n${css}\n</style>`;
  }
);

// Inline JS module scripts from dist/assets safely (avoiding $-pattern issues and </script> breaks)
html = html.replace(
  /<script\s+type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g,
  (match, src) => {
    const filePath = path.join(distDir, src.replace(/^\//, ''));
    if (!fs.existsSync(filePath)) return match;
    const js = fs.readFileSync(filePath, 'utf8').replace(/<\/script/gi, '<\\/script');
    return `<script type="module">\n${js}\n</script>`;
  }
);

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html, 'utf8');
const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
console.log(`Exported standalone HTML: ${outPath} (${kb} KB)`);
