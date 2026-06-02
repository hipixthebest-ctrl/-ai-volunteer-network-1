const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const outputDir = path.join(__dirname, '..', 'releases');
const sourceDir = path.join(__dirname, '..');

if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
}

const outputFile = path.join(outputDir, 'AI-Network-Source.zip');

// Удаляем старый архив
if (fs.existsSync(outputFile)) {
    fs.unlinkSync(outputFile);
}

// Создаём архив со всем проектом, исключая node_modules и releases
try {
    execSync(
        `cd "${sourceDir}" && zip -r "${outputFile}" . -x "node_modules/*" "releases/*" ".git/*" "desktop/node_modules/*"`,
        { stdio: 'inherit' }
    );
    console.log('✅ Исходный код упакован:', outputFile);
} catch (e) {
    console.error('❌ Ошибка упаковки:', e.message);
}
