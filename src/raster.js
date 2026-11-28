'use strict';
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const { FONTS } = require('./config');
const R = require('./certificate');

const fontFiles = fs.readdirSync(FONTS).filter((f) => f.endsWith('.ttf')).map((f) => path.join(FONTS, f));
const fontOpts = { fontFiles, loadSystemFonts: false, defaultFontFamily: 'Sora' };

function svgToPng(svg, width) { return new Resvg(svg, { font: fontOpts, fitTo: { mode: 'width', value: width } }).render().asPng(); }
function svgToRaw(svg, width) { const img = new Resvg(svg, { font: fontOpts, fitTo: { mode: 'width', value: width } }).render(); return { pixels: img.pixels, width: img.width, height: img.height }; }
const framePng = (spec, t, width, opts) => svgToPng(R.renderFrame(spec, t, opts), width);
const ogPng = (spec) => svgToPng(R.ogSVG(spec), 1200);
module.exports = { svgToPng, svgToRaw, framePng, ogPng, fontOpts };
