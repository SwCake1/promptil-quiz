import { writeFileSync } from 'node:fs';
import { demoPage } from './demo-page.mjs';

writeFileSync(new URL('../web/demo.html', import.meta.url), demoPage());
