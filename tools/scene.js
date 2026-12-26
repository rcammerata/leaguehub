// The night-game scene and the logo without its square, for the pictures (screenshots.js and social-preview.js)
const FONT = '<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&display=swap" rel="stylesheet">';
const BASE = '*{box-sizing:border-box;margin:0}html,body{width:1280px;height:640px;overflow:hidden}body{position:relative;font-family:Archivo,Arial,sans-serif;color:#fff;background:#070d1a}' +
  '.wm{font-weight:900;font-stretch:70%;letter-spacing:-.5px;line-height:.9}.abs{position:absolute}';
// The edition's full-color logo with nothing behind it: the gap around the ball is cut out instead of drawn
let n = 0;
const bare = (mark, size, style) => {
  const ring = /<path d="([^"]+)" fill="#GAP" stroke="#GAP" stroke-width="(\d+)"[^>]*\/>/.exec(mark.art), id = 'bm' + (++n);
  const under = ring ? mark.art.slice(0, ring.index) : '', over = ring ? mark.art.slice(ring.index + ring[0].length) : mark.art;
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="' + size + '" height="' + size + '" style="display:block;' + (style || '') + '">' +
    (ring ? '<mask id="' + id + '" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/><path d="' + ring[1] + '" fill="#000" stroke="#000" stroke-width="' + ring[2] + '" stroke-linejoin="round"/></mask><g mask="url(#' + id + ')">' + under + '</g>' : '') + over + '</svg>';
};
// A stadium at night: the sky, the field running away from you, and two banks of lights
const lights = (x, turn) => '<div class="abs" style="left:' + x + 'px;top:26px;transform:rotate(' + turn + 'deg)"><div class="abs" style="left:-170px;top:-190px;width:520px;height:460px;background:radial-gradient(closest-side,rgba(205,226,255,.55),rgba(120,170,255,.16) 45%,transparent)"></div>' +
  '<div style="position:relative;display:grid;grid-template-columns:repeat(6,22px);gap:8px;padding:9px;border-radius:8px;background:rgba(10,18,36,.8)">' + '<i style="height:15px;border-radius:7px;background:#fff;box-shadow:0 0 14px 5px rgba(200,224,255,.9)"></i>'.repeat(18) + '</div></div>';
const night = () => '<div class="abs" style="inset:0;background:radial-gradient(900px 420px at 50% 52%,rgba(64,132,255,.42),transparent 70%),linear-gradient(180deg,#050a16 0%,#0c1c3d 46%,#0b1830 60%)"></div>' +
  '<div class="abs" style="left:-25%;right:-25%;bottom:-300px;height:620px;transform:perspective(620px) rotateX(64deg);background:linear-gradient(180deg,rgba(6,14,26,.9),rgba(6,14,26,0) 46%),repeating-linear-gradient(0deg,rgba(255,255,255,.75) 0 5px,transparent 5px 124px),repeating-linear-gradient(0deg,#1c6b47 0 124px,#175c3c 124px 248px)"></div>' +
  '<div class="abs" style="inset:0;background:linear-gradient(180deg,transparent 48%,rgba(12,28,61,.55) 58%,transparent 76%),radial-gradient(1000px 260px at 50% 100%,rgba(5,10,20,0),rgba(5,10,20,.55))"></div>' + lights(70, -8) + lights(1030, 8);
// A phone showing a picture of the app
const phone = (src, w, style) => '<div class="abs" style="width:' + w + 'px;border-radius:' + w * 0.135 + 'px;padding:' + w * 0.028 + 'px;background:linear-gradient(160deg,#4a5a70,#1b2532 30%,#10161f);box-shadow:0 34px 70px rgba(0,0,0,.62),0 0 0 1px rgba(255,255,255,.08);' + style + '">' +
  '<div style="border-radius:' + w * 0.11 + 'px;overflow:hidden;background:#161c23"><img src="' + src + '" style="display:block;width:100%"></div></div>';
module.exports = { FONT, BASE, bare, night, phone };
