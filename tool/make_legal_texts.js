// This function is to be called from pre-commit as a git hook.

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const make_file = async filename => {
    const manifest_str = await readFile(
        path.join(__dirname, '..', 'browser-plugin', 'manifest.json'),
        'utf8'
    );
    const manifest = JSON.parse(manifest_str);

    const content = await readFile(
        path.join(__dirname, '..', 'templates', filename),
        'utf8'
    );
    const now = new Date();
    const year = now.getFullYear();
    now.setFullYear(now.getFullYear() + 4);
    const changeDate = now.toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric'
    });
    
    const replaced = content
        .replace(/#PROJECT#/g, 'Mimicker')
        .replace(/#YEAR#/g, year)
        .replace(/#CHANGE-DATE#/g, changeDate)
        .replace(/#VERSION#/g, manifest.version);

    const old_replaced = await readFile(
        path.join(__dirname, '..', filename),
        'utf8'
    );

    if (old_replaced != replaced) {
        await writeFile(
            path.join(__dirname, '..', filename),
            replaced,
            'utf8'
        )
    }
};

await make_file('LICENSE');
await make_file('NOTICE');
