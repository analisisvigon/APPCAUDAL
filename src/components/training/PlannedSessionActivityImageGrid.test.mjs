import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, esbuild: { jsx: 'automatic' },
  server: { middlewareMode: true }, appType: 'custom' });
try {
  const { default: ImageGrid } = await vite.ssrLoadModule('/src/components/training/PlannedSessionActivityImageGrid.jsx');
  for (const count of [0, 1, 2, 3, 4]) {
    const images = Array.from({ length: count }, (_, index) => ({
      id: `image-${index}`, signedUrl: `https://example.test/${index}.webp`, originalName: `${index}.webp`,
    }));
    const markup = renderToStaticMarkup(React.createElement(ImageGrid, { images, className: 'planned-print-activity-images' }));
    if (!count) assert.equal(markup, '', 'sin fotografías se conserva el comportamiento de pizarra');
    else {
      assert.match(markup, new RegExp(`data-image-count="${count}"`));
      assert.equal((markup.match(/<img /g) || []).length, count);
      assert.equal((markup.match(/https:\/\/example\.test\//g) || []).length, count);
    }
  }
  console.log('planned session activity image grid tests passed');
} finally {
  await vite.close();
}
