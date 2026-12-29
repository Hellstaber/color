(() => {
'use strict';
const $ = id => document.getElementById(id);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- Color math (OKLCH <-> sRGB) ---------- */

function oklchToLinear(L, C, h) {
  const a = C * Math.cos(h * TAU / 360), b = C * Math.sin(h * TAU / 360);
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3;
  const m = (L - .1055613458 * a - .0638541728 * b) ** 3;
  const s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
    -.0041960863 * l - .7034186147 * m + 1.707614701 * s,
  ];
}
const encode = v => (v = clamp(v), v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055);
const decode = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;

// Strongest chroma sRGB can show at this lightness and hue.
function maxChroma(L, h) {
  let lo = 0, hi = .4;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (oklchToLinear(L, mid, h).every(v => v >= -1e-4 && v <= 1.0001)) lo = mid; else hi = mid;
  }
  return lo;
}
const toRgb = (L, C, h) => oklchToLinear(L, C, h).map(v => Math.round(encode(v) * 255));
const toHex = rgb => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
const hexToRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

function rgbToOklch(rgb) {
  const [r, g, b] = rgb.map(v => decode(v / 255));
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s;
  const B = .0259040371 * l + .7827717662 * m - .808675766 * s;
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, Math.hypot(A, B), (Math.atan2(B, A) * 360 / TAU + 360) % 360];
}
function rgbToHsl(rgb) {
  const [r, g, b] = rgb.map(v => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60) % 360, Math.round((d ? d / (1 - Math.abs(2 * l - 1)) : 0) * 100), Math.round(l * 100)];
}
const luminance = rgb => { const [r, g, b] = rgb.map(v => decode(v / 255)); return .2126 * r + .7152 * g + .0722 * b; };
const contrasts = rgb => { const y = luminance(rgb); return { black: (y + .05) / .05, white: 1.05 / (y + .05) }; };
const inkFor = rgb => { const c = contrasts(rgb); return c.black >= c.white ? '#000' : '#fff'; };

/* ---------- State ---------- */

// s is chroma as a share of the maximum, so every point on the iris is a real sRGB color.
const state = { L: .76, s: .9, h: 356, exact: null, harmony: 'complement' };
const OFFSETS = { complement: [180], analogous: [-30, 30], triad: [120, 240] };
const FULL_CHROMA_AT = .9; // the outer 10% of the iris is the dark limbal ring
const CHROMA_CURVE = .65; // below 1, vivid color starts closer to the pupil

const rgbAt = (L, s, h) => toRgb(L, s * maxChroma(L, h), h);
const currentRgb = () => state.exact || rgbAt(state.L, state.s, state.h);
const companionHues = () => OFFSETS[state.harmony].map(o => (state.h + o + 360) % 360);
const pupilFor = L => lerp(.6, .17, L); // bright light, small pupil

let values = {};

function set(patch, exact = null) {
  Object.assign(state, patch, { exact });
  render();
}
function setHex(hex) {
  const rgb = hexToRgb(hex), [L, C, h] = rgbToOklch(rgb);
  const grey = C < .002, max = maxChroma(L, h);
  set({ L: clamp(L), h: grey ? state.h : h, s: grey || !max ? 0 : clamp(C / max) }, rgb);
}

/* ---------- DOM ---------- */

const root = document.documentElement;
const markers = $('markers'), swatches = $('swatches'), canvas = $('iris');
const gradient = f => `linear-gradient(90deg, ${Array.from({ length: 19 }, (_, i) => `rgb(${f(i / 18).join(' ')})`)})`;

function syncChildren(parent, count, make) {
  while (parent.children.length > count) parent.lastChild.remove();
  while (parent.children.length < count) parent.append(make());
  return [...parent.children];
}

function render() {
  const { L, s, h } = state, rgb = currentRgb(), hex = toHex(rgb), ink = inkFor(rgb);
  const hsl = rgbToHsl(rgb), C = s * maxChroma(L, h);
  values = {
    hex,
    rgb: `rgb(${rgb.join(' ')})`,
    hsl: `hsl(${hsl[0]} ${hsl[1]}% ${hsl[2]}%)`,
    oklch: `oklch(${L.toFixed(3)} ${C.toFixed(3)} ${h.toFixed(1)})`,
  };
  root.style.setProperty('--color', hex);
  root.style.setProperty('--ink', ink);
  root.style.setProperty('--paper', ink === '#000' ? '#fff' : '#000');
  document.querySelector('meta[name=theme-color]').content = hex;

  if (document.activeElement !== $('hex')) $('hex').value = hex;
  $('hex').removeAttribute('aria-invalid');
  for (const k of ['rgb', 'hsl', 'oklch']) $(k).textContent = values[k];

  const c = contrasts(rgb);
  const grade = v => v >= 7 ? 'passes AAA' : v >= 4.5 ? 'passes AA' : v >= 3 ? 'large text only' : 'too faint';
  const say = (name, v) => `${name} text ${(Math.floor(v * 10) / 10).toFixed(1)}:1, ${grade(v)}.`;
  $('contrast').textContent = `${say('Black', c.black)} ${say('White', c.white)}`;

  $('h').value = h; $('s').value = s * 100; $('l').value = L * 100;
  $('h').style.setProperty('--track', gradient(t => rgbAt(L, Math.max(s, .15), t * 360)));
  $('s').style.setProperty('--track', gradient(t => rgbAt(L, t, h)));
  $('l').style.setProperty('--track', gradient(t => rgbAt(t, s, h)));

  const hues = companionHues();
  syncChildren(swatches, hues.length, () => {
    const b = document.createElement('button');
    b.onclick = () => copy(b.dataset.hex, b);
    return b;
  }).forEach((b, i) => {
    const rgb2 = rgbAt(L, s, hues[i]), hex2 = toHex(rgb2);
    b.dataset.hex = hex2;
    b.textContent = hex2;
    b.setAttribute('aria-label', `Copy ${hex2}`);
    b.style.background = hex2;
    b.style.color = inkFor(rgb2);
  });
  syncChildren(markers, hues.length + 1, () => document.createElement('i')).forEach((m, i) => {
    m.className = i ? 'marker' : 'marker main';
    m.style.background = i ? toHex(rgbAt(L, s, hues[i - 1])) : hex;
  });
  if (!gl) { shown.L = L; placeMarkers(); }
}

const say = text => { $('status').textContent = ''; requestAnimationFrame(() => { $('status').textContent = text; }); };

async function copy(text, button) {
  let ok = true;
  try { await navigator.clipboard.writeText(text); } catch { ok = false; }
  const label = ok ? 'Copied' : 'Copy blocked';
  say(ok ? `Copied ${text}` : 'The browser blocked copying. Select the value and copy it by hand.');
  if (ok) blink();
  clearTimeout(button.timer);
  button.label ??= button.textContent;
  const original = button.dataset.hex ? null : button.label;
  button.textContent = label;
  button.timer = setTimeout(() => { button.textContent = original ?? button.dataset.hex; }, 1100);
}

document.querySelectorAll('[data-copy]').forEach(b => { b.onclick = () => copy(values[b.dataset.copy], b); });
$('css').onclick = e => copy(
  `:root {\n${[values.hex, ...[...swatches.children].map(b => b.dataset.hex)]
    .map((x, i) => `  --color-${i + 1}: ${x};`).join('\n')}\n}`, e.currentTarget);

$('h').oninput = e => set({ h: +e.target.value % 360 });
$('s').oninput = e => set({ s: e.target.value / 100 });
$('l').oninput = e => set({ L: e.target.value / 100 });
$('harmony').onchange = e => { state.harmony = e.target.value; render(); };

function parseHex(text) {
  let t = text.trim().replace(/^#/, '');
  if (/^[\da-f]{3}$/i.test(t)) t = [...t].map(c => c + c).join('');
  return /^[\da-f]{6}$/i.test(t) ? '#' + t : null;
}
$('hex').oninput = e => {
  const t = e.target.value.trim().replace(/^#/, '');
  if (t.length === 6 && parseHex(t)) setHex(parseHex(t));
  else e.target.toggleAttribute('aria-invalid', false);
};
$('hex').onfocus = e => e.target.select();
$('hex').onkeydown = e => {
  if (e.key !== 'Enter') return;
  const hex = parseHex(e.target.value);
  if (hex) { setHex(hex); e.target.blur(); }
  else { e.target.setAttribute('aria-invalid', 'true'); say('Enter 3 or 6 hex digits, like #FF85B8.'); }
};
$('hex').onblur = e => { const hex = parseHex(e.target.value); if (hex && hex.toUpperCase() !== values.hex) setHex(hex); render(); };

// Keep the color in the address so a link opens on it.
let hashTimer;
const saveHash = () => { clearTimeout(hashTimer); hashTimer = setTimeout(() => history.replaceState(null, '', values.hex), 400); };
['pointerup', 'change', 'keyup', 'wheel', 'click'].forEach(t => addEventListener(t, saveHash, { passive: true }));
addEventListener('hashchange', () => { const x = parseHex(location.hash); if (x) setHex(x); });

/* ---------- Blinking ---------- */

const lid = { open: reduced.matches ? 1 : 0, id: 0 };
const ease = t => t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
function moveLid(to, ms) {
  const id = ++lid.id, from = lid.open, start = performance.now();
  return new Promise(done => {
    const step = now => {
      if (id !== lid.id) return done(false);
      const t = clamp((now - start) / ms);
      lid.open = lerp(from, to, ease(t));
      t < 1 ? requestAnimationFrame(step) : done(true);
    };
    requestAnimationFrame(step);
  });
}
async function blink(whileShut) {
  if (reduced.matches || !gl) { whileShut?.(); return; }
  const shut = await moveLid(0, 130);
  whileShut?.();
  if (!shut) return;
  await new Promise(r => setTimeout(r, whileShut ? 140 : 30));
  moveLid(1, whileShut ? 420 : 240);
}
$('blink').onclick = () => blink(() => {
  // Move at least 50 degrees so the new color always feels new.
  set({ h: (state.h + 50 + Math.random() * 260) % 360, s: lerp(.55, 1, Math.random()), L: lerp(.32, .9, Math.random()) });
  saveHash();
});
if ('EyeDropper' in window) {
  $('dropper').hidden = false;
  $('dropper').onclick = async () => {
    try { setHex((await new EyeDropper().open()).sRGBHex); saveHash(); } catch { /* cancelled */ }
  };
}

/* ---------- Dragging on the eye ---------- */

const VIEW = 1.03; // canvas half-width in iris radii
function toEye(e) {
  const b = canvas.getBoundingClientRect();
  const x = ((e.clientX - b.left) / b.width * 2 - 1) * VIEW, y = (1 - (e.clientY - b.top) / b.height * 2) * VIEW;
  return { x, y, r: Math.hypot(x, y) };
}
let drag = null;
function pick(p) {
  const pupil = pupilFor(state.L);
  const s = clamp((p.r - pupil) / (1 - pupil) / FULL_CHROMA_AT) ** CHROMA_CURVE;
  set({ s, h: (Math.atan2(p.y, p.x) * 360 / TAU + 360) % 360 });
}
canvas.addEventListener('pointerdown', e => {
  const p = toEye(e), pupil = pupilFor(state.L);
  if (p.r > 1 || e.button) return;
  document.activeElement?.blur?.();
  canvas.setPointerCapture(e.pointerId);
  drag = p.r < pupil - .02 ? { grip: pupil - p.r } : {};
  canvas.classList.toggle('dragging-pupil', 'grip' in drag);
  if (!('grip' in drag)) pick(p);
});
canvas.addEventListener('pointermove', e => {
  const p = toEye(e);
  look.tx = p.x; look.ty = p.y;
  if (!drag) return canvas.classList.toggle('on-pupil', p.r < pupilFor(state.L) - .02);
  if ('grip' in drag) set({ L: clamp((.6 - p.r - drag.grip) / (.6 - .17)) });
  else pick(p);
});
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { drag = null; canvas.classList.remove('dragging-pupil'); });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  set({ L: clamp(state.L - e.deltaY * (e.deltaMode ? .02 : .0008)) });
}, { passive: false });

/* ---------- Drawing the iris ---------- */

const look = { x: 0, y: 0, tx: 0, ty: 0 };
const shown = { L: state.L, v: 0 };

const FRAG = `
precision highp float;
uniform vec2 uRes, uLook;
uniform float uPupil, uL, uTime, uOpen;
uniform sampler2D uMax;
const float TAU = 6.2831853;

float hash(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float ridge(vec3 p){ return 1.-abs(noise(p)*2.-1.); }

vec3 oklab(float L, float a, float b){
  float l=L+.3963377774*a+.2158037573*b, m=L-.1055613458*a-.0638541728*b, s=L-.0894841775*a-1.291485548*b;
  l=l*l*l; m=m*m*m; s=s*s*s;
  vec3 c = clamp(vec3(4.0767416621*l-3.3077115913*m+.2309699292*s,
    -1.2684380046*l+2.6097574011*m-.3413193965*s,
    -.0041960863*l-.7034186147*m+1.707614701*s),0.,1.);
  return mix(12.92*c, 1.055*pow(c,vec3(1./2.4))-.055, step(.0031308,c));
}
float box(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }

void main(){
  vec2 p = (gl_FragCoord.xy/uRes*2.-1.)*${VIEW.toFixed(3)};
  float px = 2.*${VIEW.toFixed(3)}/uRes.x, r = length(p);
  vec2 d = p/max(r,1e-4);
  float a = atan(p.y,p.x);

  // The pupil is never quite still.
  float pupil = uPupil*(1.+.012*sin(uTime*1.3)+.008*sin(uTime*2.9+1.)) + (noise(vec3(d*5.,2.))-.5)*.012;
  float t = clamp((r-pupil)/(1.-pupil),0.,1.);

  // Fibers: noise that changes fast around the ring and slowly along the radius.
  float bend = (noise(vec3(d*3.,t*2.5))-.5)*.35;
  float cs = cos(bend*t), sn = sin(bend*t);
  vec2 q = mat2(cs,-sn,sn,cs)*d;
  float fine = ridge(vec3(q*34.,t*1.8))*.55 + ridge(vec3(q*76.,t*2.6+9.))*.45;
  float strands = pow(ridge(vec3(q*13.,t*1.3+4.)),3.);
  float crypts = smoothstep(.62,.86,noise(vec3(q*6.5,t*3.6+20.)))*smoothstep(.12,.3,t)*smoothstep(.8,.5,t);
  float frill = .24+.07*(noise(vec3(d*9.,7.))-.5)*2.;
  float collar = exp(-pow((t-frill)/.035,2.));

  float light = (fine-.62)*.34 + strands*.13 + collar*.09 - crypts*.07;
  light -= .20*smoothstep(.10,.0,t);
  light -= .06*smoothstep(.2,1.,t)*(.5-.5*p.y);     // shade under the lower lid
  light += .05*max(0.,dot(p,normalize(vec2(.6,-1.))));
  float range = smoothstep(0.,.35,uL)*mix(1.,.55,smoothstep(.8,1.,uL));
  float L = uL + light*max(range,.25);

  float cMax = texture2D(uMax, vec2(fract(a/TAU+1.),.5)).r*.4;
  float C = cMax*pow(clamp(t/${FULL_CHROMA_AT},0.,1.),${CHROMA_CURVE});
  float rim = smoothstep(.88,1.,t+(fine-.6)*.05);
  L = mix(L, uL*.42, rim*.85); C *= 1.-.45*rim;
  vec3 col = oklab(clamp(L,0.,1.), C*cos(a), C*sin(a));

  // Pupil, with a soft shadow where the iris meets it.
  col *= mix(1., smoothstep(-.02,.09,t), .55);
  col = mix(vec3(.006), col, smoothstep(-px*1.5,px*2.5,r-pupil));

  // A window reflected in the cornea. It slides against the pointer.
  vec2 w = p-vec2(-.15,.19)*(.6+uPupil)+uLook*.022;
  w = mat2(.97,.24,-.24,.97)*w; w.x += w.y*w.y*.5;
  float pane = 1.-smoothstep(-.006,.008,box(w,vec2(.062,.082),.022));
  pane *= smoothstep(.003,.007,abs(w.x))*smoothstep(.003,.007,abs(w.y+.008));
  col = mix(col, vec3(1.), pane*.93);
  float glow = exp(-dot(p-vec2(.2,-.26)+uLook*.014,p-vec2(.2,-.26)+uLook*.014)*55.);
  col += glow*.13;

  // Lids. Where they cover the eye the page color shows through.
  float arc = 1.-(p.x*p.x)/1.69, mid = -.24*(1.-uOpen)*arc;
  float gap = uOpen*1.27*arc-abs(p.y-mid);
  float lids = smoothstep(-px,px,gap);
  float moving = 1.-smoothstep(.85,1.,uOpen);
  col *= mix(1., smoothstep(-.05,.3,gap), moving*.7);
  float line = moving*(1.-smoothstep(.006,.006+px*2.,abs(gap)))*arc;

  float disc = 1.-smoothstep(1.-.022,1.,r);
  float alpha = disc*max(lids,line);
  col = mix(col, vec3(0.), line);
  gl_FragColor = vec4(col*alpha, alpha);
}`;

const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false });
const lut = new Uint8Array(256);
let U;

function setupGl() {
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.bindAttribLocation(prog, 0, 'a');
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  U = Object.fromEntries(['uRes', 'uLook', 'uPupil', 'uL', 'uTime', 'uOpen'].map(n => [n, gl.getUniformLocation(prog, n)]));
  lutL = -1;
}
let lutL = -1;
function uploadLut(L) {
  if (Math.abs(L - lutL) < 1e-4) return;
  lutL = L;
  for (let i = 0; i < 256; i++) lut[i] = Math.round(maxChroma(L, (i + .5) / 256 * 360) / .4 * 255);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 256, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, lut);
}

function placeMarkers() {
  const pupil = pupilFor(shown.L), r = pupil + (1 - pupil) * state.s ** (1 / CHROMA_CURVE) * FULL_CHROMA_AT;
  [state.h, ...companionHues()].forEach((h, i) => {
    const m = markers.children[i], a = h * TAU / 360;
    m.style.left = `${50 + r * Math.cos(a) / VIEW * 50}%`;
    m.style.top = `${50 - r * Math.sin(a) / VIEW * 50}%`;
  });
  markers.classList.toggle('hidden', !!gl && lid.open < .8);
}

function resize() {
  const size = Math.round(Math.min(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2), 1800));
  if (size && canvas.width !== size) canvas.width = canvas.height = size;
}

let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (gl.isContextLost()) return;
  const dt = Math.min((now - last) / 1000, .033); last = now;
  if (reduced.matches) { shown.L = state.L; lid.open = 1; }
  else {
    // A slightly loose spring, so the pupil overshoots and settles.
    shown.v += ((state.L - shown.L) * 260 - shown.v * 22) * dt;
    shown.L += shown.v * dt;
    look.x += (look.tx - look.x) * .08; look.y += (look.ty - look.y) * .08;
  }
  resize();
  const L = clamp(shown.L);
  uploadLut(L);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.uniform2f(U.uRes, canvas.width, canvas.height);
  gl.uniform2f(U.uLook, look.x, look.y);
  gl.uniform1f(U.uPupil, pupilFor(shown.L));
  gl.uniform1f(U.uL, L);
  gl.uniform1f(U.uTime, reduced.matches ? 0 : now / 1000);
  gl.uniform1f(U.uOpen, lid.open);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  placeMarkers();
}

const fromLink = parseHex(location.hash);
fromLink ? setHex(fromLink) : render();
shown.L = state.L;
if (gl) {
  setupGl();
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', setupGl);
  requestAnimationFrame(frame);
  if (!reduced.matches) setTimeout(() => moveLid(1, 900), 350);
} else canvas.classList.add('no-webgl');
})();
