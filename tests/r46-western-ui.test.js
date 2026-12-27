const test=require('node:test');const assert=require('node:assert');
const fs=require('fs');const css=fs.readFileSync(__dirname+'/../web/css/style.css','utf8');
const r46=css.slice(css.indexOf('R46 — Western'));
test('r46 western material present',()=>{assert.ok(r46.length>500);for(const s of ['wood-dark','brass-lo','repeating-linear-gradient','★','double'])assert.ok(r46.includes(s),s)});
test('r46 click targets >=40 core',()=>{for(const s of ['.tab-btn { padding: 11px 6px; font-size: 12.5px; min-height: 42px; }','.px-btn, .preset-btn { min-height: 40px','.icon-btn { min-width: 34px; min-height: 34px','.ctx-item { min-height: 38px'])assert.ok(r46.includes(s),s)});
test('r46 no external assets',()=>{assert.ok(!/url\(https?:/.test(r46))});
