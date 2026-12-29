// Puts everything into one file, dist/index.html, so the page loads in a single request.
const fs = require('fs'), path = require('path'), at = f => path.join(__dirname, f);
const html = fs.readFileSync(at('index.html'), 'utf8').replace(/<script src="(\w+\.js)"><\/script>/g, (_, f) => `<script>\n${fs.readFileSync(at(f), 'utf8')}</script>`);
fs.mkdirSync(at('dist'), { recursive: true }); fs.writeFileSync(at('dist/index.html'), html);
