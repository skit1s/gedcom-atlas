'use strict';

importScripts('./assets/vendor/fflate.min.js', './gedcom.js');

self.onmessage = async ({data: file}) => {
  try {
    const model = await self.AtlasGED.readModel(file);
    self.postMessage({model});
  } catch (error) {
    self.postMessage({error: typeof error.code === 'string' ? error.code : 'invalidGedcom'});
  }
};
