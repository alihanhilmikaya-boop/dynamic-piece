'use strict';
// Sıvı cam: arkasındakini kenarlarda mercek gibi büken, kenarından ışık yansıtan yüzey. Tek bir WebGL tuvali bütün yüzeyleri çizer; yalnızca bir şey değişince çalışır.
const Liquid = (() => {
  const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FS = `precision highp float;
uniform sampler2D sharpT,softT; uniform vec2 pos,size,wall,mouse,org,sun; uniform float ear,shade,H,dpr,rad,edge,bend,frost,cap,glow;
float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
// ear<0: yuvarlak köşeli kutu. Değilse çentik: üstü ekranın dışına uzar, yan üst köşeler ekran kenarına ters kıvrılır
float S(vec2 p){ if(ear<0.)return box(p-size*.5,size*.5,rad); float w=size.x*.5; vec2 q=vec2(abs(p.x-w),p.y); float d=box(vec2(q.x,q.y-(size.y-300.)*.5),vec2(w,(size.y+300.)*.5),rad);
  if(ear>.5&&q.y<ear&&q.x<w+ear)d=max(ear-length(q-vec2(w+ear,ear)),q.y-size.y); return d;}
vec3 look(vec2 p,float f){vec2 u=clamp(p/wall,.002,.998);return mix(texture2D(sharpT,u).rgb,texture2D(softT,u).rgb,f);}
void main(){
  vec2 p=vec2(gl_FragCoord.x,H-gl_FragCoord.y)/dpr-org; float d=S(p),sh=0.; if(shade>0.){float w=size.x*.5,v=1.-smoothstep(-14.,32.,box(vec2(abs(p.x-w),p.y-7.-(size.y-300.)*.5),vec2(w,(size.y+300.)*.5),rad)); sh=shade*.6*v*v;} if(d>1.){gl_FragColor=vec4(0.,0.,0.,sh);return;}
  vec2 e=vec2(.5,0.); vec2 n=vec2(S(p+e.xy)-S(p-e.xy),S(p+e.yx)-S(p-e.yx)); n/=max(length(n),.001);
  float t=clamp(1.+d/edge,0.,1.),k=(1.-sqrt(max(0.,1.-t*t)))*bend,f=frost*(1.-(frost>.5?.22:.7)*t*t); vec2 s=pos+p;
  vec3 col=vec3(look(s-n*k*.93,f).r,look(s-n*k,f).g,look(s-n*k*1.07,f).b);
  float g=dot(col,vec3(.3,.59,.11)); col=max(vec3(0.),mix(vec3(g),col,1.16));
  // Üstüne renk sürülmez: koyu yerler olduğu gibi geçer, yalnızca yazıyı boğacak kadar parlak yerler füme cam gibi kısılır
  float gs=dot(look(s,1.),vec3(.3,.59,.11)),dim=pow(1.+pow(gs/cap,4.),-.25); col*=mix(dim,min(1.,dim*1.12),t*t);
  float md=length(p-mouse),spot=glow*exp(-md*md/15000.),L=dot(n,normalize(sun)),dir=L>0.?pow(L,2.4):.6*pow(-L,3.);
  float rim=smoothstep(-1.5,-.5,d)*smoothstep(.5,-.3,d),in1=exp(d/7.);
  // Kenar beyaz çizgi değil: arkadaki renk orada biraz toplanır
  float soft=1.-.8*min(gs,1.); rim*=soft; col*=1.-.05*smoothstep(-edge,-edge*.3,d); col+=col*(rim*(.16+.5*dir)+in1*.2*dir*soft+spot*.16)+vec3(1.)*(rim*(.012+.05*dir+.13*spot)+spot*.018);
  float a=smoothstep(.5,-.5,d); gl_FragColor=vec4(min(col,1.)*a,a+sh*(1.-a));
}`;
  let gl, cv, U = {}, wallMsg = null, snapMsg = null, hazy = false, turn = 0, T = {}, list = [], raf = 0;
  function setup() {
    cv = document.createElement('canvas'); gl = cv.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false }); if (!gl) return false;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }, pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'a'), 2, gl.FLOAT, false, 0, 0);
    for (const k of ['sharpT', 'softT', 'pos', 'size', 'wall', 'mouse', 'org', 'sun', 'ear', 'shade', 'H', 'dpr', 'rad', 'edge', 'bend', 'frost', 'cap', 'glow']) U[k] = gl.getUniformLocation(pr, k); gl.uniform1i(U.sharpT, 0); gl.uniform1i(U.softT, 1);
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; document.documentElement.classList.remove('liquid'); }); cv.addEventListener('webglcontextrestored', () => { gl = null; T = {}; snapMsg = null; if (wallMsg) load(wallMsg); }); return true;
  }
  const tex = (key, src) => { const o = T[key] || (T[key] = gl.createTexture()); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, o); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };
  // İki sahne: masaüstünde duvar kâğıdı, bir uygulamanın üstünde o uygulamanın o anki görüntüsü
  async function put(w, key) {
    const i = new Image(); try { i.src = w.src; await i.decode(); } catch { return null; }
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = Math.round(w.w / 6); c.height = Math.round(w.h / 6); x.filter = 'blur(3.5px)'; x.drawImage(i, -6, -6, c.width + 12, c.height + 12);
    try { if (!gl && !setup()) return null; tex(key, i); tex(key + 'Soft', c); } catch (e) { gl = null; console.error(e.message); return null; } return x;
  }
  async function load(w) {
    const x = await put(w, 'wall'); if (!x) return; wallMsg = w; const H = x.canvas.height, from = Math.floor(H * .8), d = x.getImageData(0, from, x.canvas.width, H - from).data, m = [0, 0, 0]; let n = 0; for (let k = 0; k < d.length; k += 16) { m[0] += d[k]; m[1] += d[k + 1]; m[2] += d[k + 2]; n++; } for (let k = 0; k < 3; k++) m[k] /= n;
    document.documentElement.style.setProperty('--base', [30, 31, 35].map((b, k) => Math.round(b * .8 + Math.min(150, m[k]) * .16)).join()); document.documentElement.classList.add('liquid'); list.forEach(draw);
  }
  async function snap(w) { const mine = ++turn; if (!w) { snapMsg = null; hazy = w === false; list.forEach(draw); return; } if (await put(w, 'snap') && mine === turn) { snapMsg = w; list.forEach(draw); } }
  // rect: pencere içindeki yer (px), zoom: öğenin kendi ölçeği
  function draw(o) {
    if (!gl || !wallMsg || o.off) return; const r = o.rect(); if (!r || r.w < 4 || r.h < 4) return; const M = snapMsg || wallMsg, key = snapMsg ? 'snap' : 'wall', q = devicePixelRatio, px = r.px || 0, py = r.py || 0, W = Math.ceil((r.w + px * 2) * q), H = Math.ceil((r.h + py) * q), z = r.zoom || 1;
    if (cv.width < W) cv.width = W; if (cv.height < H) cv.height = H; gl.viewport(0, 0, W, H); gl.uniform2f(U.pos, screenX - M.x + r.x, screenY - M.y + r.y); gl.uniform2f(U.size, r.w, r.h); gl.uniform2f(U.wall, M.w, M.h); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T[key]); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T[key + 'Soft']); gl.uniform2f(U.mouse, o.mx - r.x, o.my - r.y); gl.uniform2f(U.org, px, 0); gl.uniform2f(U.sun, ...(o.sun || [-.72, -.69])); gl.uniform1f(U.ear, r.ear ?? -1); gl.uniform1f(U.shade, r.shade || 0); gl.uniform1f(U.H, H); gl.uniform1f(U.dpr, q); gl.uniform1f(U.rad, Math.min(o.rad * z, r.h / 2)); gl.uniform1f(U.glow, o.glow);
    for (const k of ['edge', 'bend', 'frost', 'cap']) gl.uniform1f(U[k], k === 'frost' && (snapMsg || hazy) ? o.busy ?? .85 : o[k]); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const c = o.canvas; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; c.style.width = W / q / z + 'px'; c.style.height = H / q / z + 'px'; } const x = c.getContext('2d'); x.globalCompositeOperation = 'copy'; x.drawImage(cv, 0, cv.height - H, W, H, 0, 0, W, H);
  }
  function add(host, opt) {
    const o = { mx: -1e4, my: -1e4, glow: 0, to: 0, canvas: document.createElement('canvas'), edge: 16, bend: 26, frost: .2, cap: .4, rad: 24, ...opt }; o.canvas.className = 'lq'; host.prepend(o.canvas); list.push(o); o.draw = () => draw(o); new ResizeObserver(o.draw).observe(host);
    // Işık imleci izler, ayrılınca yumuşakça söner
    o.light = (x, y, on) => { if (on) { o.mx = x; o.my = y; } o.to = on ? 1 : 0; if (!raf) raf = requestAnimationFrame(fade); }; return o;
  }
  function fade() { raf = 0; let busy = false; for (const o of list) { const d = o.to - o.glow; if (Math.abs(d) > .004) { o.glow += d * (REDUCED ? 1 : .16); busy = true; } else o.glow = o.to; if (o.to || Math.abs(d) > .0001) o.draw(); } if (busy) raf = requestAnimationFrame(fade); }
  dp.on('glass', load); dp.on('glass-snap', snap); return { add, clear: () => snap(false) };
})();
