import {copyFileSync, mkdirSync, rmSync} from 'node:fs';
mkdirSync('dist', {recursive:true});
// Retire artifacts from the former two-script build.
rmSync('dist/anzeige.js', {force:true});
copyFileSync('public/beispiel.json','dist/beispiel.json');
copyFileSync('public/handy.html','dist/handy.html');
copyFileSync('device/burner_logger.js','dist/burner_logger.js');
