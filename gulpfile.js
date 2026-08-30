const { src, dest, parallel } = require('gulp');

function buildNodeIcons() {
	return src('nodes/**/*.svg').pipe(dest('dist/nodes'));
}

function buildNodeCodex() {
	return src('nodes/**/*.node.json').pipe(dest('dist/nodes'));
}

function buildPresets() {
	return src('shared/presets/*.json').pipe(dest('dist/shared/presets'));
}

exports['build:icons'] = parallel(buildNodeIcons, buildNodeCodex);
exports['build:presets'] = buildPresets;
