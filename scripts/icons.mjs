// Renders the PNG and ICO icons from static/favicon.svg. Run after changing the SVG: npm run icons
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const svg = readFileSync('static/favicon.svg', 'utf8');
// iOS rounds the corners itself, so its icon fills the whole square
const square = svg.replace(' rx="7"', '');

const browser = await chromium.launch();
const page = await browser.newPage();

/** @param {string} source @param {number} size */
async function png(source, size) {
	await page.setViewportSize({ width: size, height: size });
	await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`);
	return page.screenshot({ omitBackground: true });
}

/** An .ico file that holds one PNG per size. @param {number[]} sizes */
async function ico(sizes) {
	const images = [];
	for (const size of sizes) images.push({ size, data: await png(svg, size) });
	const head = Buffer.alloc(6 + 16 * images.length);
	head.writeUInt16LE(1, 2); // type: icon
	head.writeUInt16LE(images.length, 4);
	let offset = head.length;
	images.forEach(({ size, data }, i) => {
		const at = 6 + 16 * i;
		head.writeUInt8(size, at);
		head.writeUInt8(size, at + 1);
		head.writeUInt16LE(1, at + 4); // colour planes
		head.writeUInt16LE(32, at + 6); // bits per pixel
		head.writeUInt32LE(data.length, at + 8);
		head.writeUInt32LE(offset, at + 12);
		offset += data.length;
	});
	return Buffer.concat([head, ...images.map((i) => i.data)]);
}

writeFileSync('static/favicon.ico', await ico([16, 32, 48]));
writeFileSync('static/apple-touch-icon.png', await png(square, 180));
writeFileSync('static/icon-192.png', await png(svg, 192));
writeFileSync('static/icon-512.png', await png(svg, 512));
await browser.close();
console.log('Icons written to static/');
