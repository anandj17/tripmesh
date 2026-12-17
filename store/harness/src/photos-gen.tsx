// Writes square crops of each travel scene to out/photos/<scene><n>.svg.
import React from 'react';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { SceneArt, SCENES } from '../../../src/ui/art/Scenes';

export const CROPS = ['0 0 200 200', '200 0 200 200', '100 0 200 200', '40 20 160 160', '240 10 150 150', '120 40 150 150'];
const out = process.argv[2];
for (const k of SCENES) {
  CROPS.forEach((vb, i) => {
    const svg = renderToStaticMarkup(
      <svg xmlns="http://www.w3.org/2000/svg" viewBox={vb} width="300" height="300" preserveAspectRatio="xMidYMid slice">
        <SceneArt kind={k} id={`${k}${i}`} />
      </svg>,
    );
    writeFileSync(join(out, 'photos', `${k}${i}.svg`), svg);
  });
}
