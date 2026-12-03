// This function is to be called from pre-commit as a git hook.

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const make_amo_metadata = async () => {
    const amo_raw = await readFile(
        path.join(__dirname, '..', 'templates', 'amo-metadata.json'),
        'utf8'
    );
    const amo = JSON.parse(amo_raw);
    amo.version.custom_license.text["en-US"] = await readFile(
        path.join(__dirname, '..', 'LICENSE'),
        'utf8'
    );
    console.log(JSON.stringify(amo));
};

await make_amo_metadata();
