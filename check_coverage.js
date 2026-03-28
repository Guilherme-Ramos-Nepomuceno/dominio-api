const fs = require('fs');
const path = require('path');

const cov = JSON.parse(fs.readFileSync(path.join(__dirname, 'coverage', 'coverage-final.json'), 'utf8'));
let result = '';

Object.keys(cov).forEach(file => {
    const statementMap = cov[file].statementMap;
    const s = cov[file].s;

    const uncoveredLines = [];
    Object.keys(s).forEach(key => {
        if (s[key] === 0) {
            const line = statementMap[key].start.line;
            if (!uncoveredLines.includes(line)) uncoveredLines.push(line);
        }
    });

    if (uncoveredLines.length > 0) {
        result += `${file.replace(__dirname, '')} is missing coverage on lines: ${uncoveredLines.join(', ')}\n`;
    }
});

fs.writeFileSync('result.txt', result, 'utf8');
