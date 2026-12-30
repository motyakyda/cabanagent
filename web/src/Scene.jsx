import { useEffect, useRef, useState } from 'react'
import Worker from './Worker'
import { loadPet, sampleText } from './pet3d'
import { getPrefs, tone, unit } from './prefs'

const vert = `
attribute vec3 aP,aN,aCK,aDK; attribute vec2 aC,aD; attribute vec4 aR; attribute float aT; attribute vec2 aV;
uniform float uT,uAsp,uPx,uH,uIntro,uA,uB,uKick,uCharge,uBlink,uScale,uCW,uDW,uHeat,uPet,uLight; uniform vec2 uLook,uMouse; uniform vec3 uPos,uText; uniform vec4 uRot;
varying vec3 vC; varying float vA; varying vec2 vV;
const float CAM=3.4;
void main(){
  vec3 p=aP,n=aN,dir=normalize(aR.xyz-.5);
  if(aT>1.5&&aT<2.5) p.y=mix(p.y,mix(.09,.15,uPet),uBlink);
  if(aT>2.5) p.y+=(.03*sin(uT*7.))*(-.24-p.y)*3.;
  p+=n*(.007*sin(uT*1.7)+uKick*.055*sin(length(p-vec3(0.,-.2,1.))*13.-uT*24.));
  p.y-=.2*(1.-uPet);
  float c=uRot.x,s=uRot.y,c2=uRot.z,s2=uRot.w;
  p=vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x); n=vec3(c*n.x+s*n.z,n.y,c*n.z-s*n.x);
  p=vec3(p.x,c2*p.y-s2*p.z,s2*p.y+c2*p.z); n=vec3(n.x,c2*n.y-s2*n.z,s2*n.y+c2*n.z);
  float ch=uCharge*uCharge;
  vec3 w=p*uScale*(1.+ch*.9)+mix(uPos,vec3(0.,.1,0.),smoothstep(0.,.6,uCharge));
  w.z+=ch*2.5;
  float face=dot(n,normalize(vec3(0.,0.,CAM)-w));
  vec3 key=normalize(vec3(uLook.x*1.3-.45,uLook.y*1.1+.55,.8));
  float L=max(0.,dot(n,key)), rim=pow(1.-clamp(face,0.,1.),2.6)*step(0.,n.x*.8+n.y*.5+.1);
  vec3 col=vec3(.96,.96,.97)*(.24+.86*L*L)+vec3(1.,.8,.35)*rim*.95;
  float size=.8+.6*L+rim*.4;
  float ax=abs(aP.x);
  if(uPet<.5){
    // Корги: рыжая шерсть, белая полоса и мордочка, улыбка, язык, весёлые глаза.
    if(aT<.5){
      float blaze=step(ax,mix(.17,.05,smoothstep(-.05,.5,aP.y)))*step(.1,aP.z)*step(aP.y,.56);
      float muz=max(step(.52,aP.z)*step(aP.y,.05),step(aP.y,-.27));
      vec3 coat=mix(vec3(1.,.66,.36),vec3(1.,.72,.62),step(.48,aP.y)*step(.0,aN.z)*step(abs(ax-.42),.13)*.8);
      float brow=1.-smoothstep(.035,.06,length(vec2((ax-.22)*.7,aP.y-.285)));
      coat=mix(coat,vec3(1.,.9,.74),brow*step(.2,aP.z));
      vec3 fur=mix(coat,vec3(.98,.97,.95),max(blaze,muz));
      float blush=(1.-smoothstep(.04,.13,length(vec2(ax-.38,aP.y+.09))))*step(.2,aP.z);
      fur=mix(fur,vec3(1.,.5,.46),blush*.6);
      col=fur*(.4+.75*L*L)+vec3(1.,.8,.35)*rim*.7;
      float smile=-.285+4.2*ax*ax;
      if(aP.z>.38&&ax<.27&&abs(aP.y-smile)<.02) {col=vec3(.16,.07,.05);size=1.25;}
      if(aP.z>.6&&ax<.13&&aP.y<smile&&aP.y>-.4) {col=vec3(.36,.1,.1);size=1.2;}
    }
    if(aT>.5&&aT<1.5){col=vec3(.1)+vec3(.95)*smoothstep(.88,1.,L);size=1.35;}
    if(aT>2.5){col=mix(vec3(1.,.47,.53),vec3(.8,.28,.36),step(ax,.012))*(.62+.5*L);size=1.35;}
  } else {
    if(aT>.5&&aT<1.5){col=vec3(1.,.97,.9)*(.45+.65*L);size=1.25;}
  }
  col*=mix(1.,mix(.8,.5,uPet),uLight);
  if(aT>1.5&&aT<2.5){
    float pu=dot(aN,normalize(vec3(uLook.x*.62,uLook.y*.55,1.)));
    float hi=dot(aN,normalize(vec3(uLook.x*.62-.24,uLook.y*.55+.3,1.)));
    if(uPet<.5){
      col=vec3(.5,.26,.1)*(.7+.4*L); size=1.6;
      if(pu>mix(.5,.4,uHeat)) col=vec3(.05,.035,.03);
      if(hi>.94||dot(aN,normalize(vec3(uLook.x*.62+.3,uLook.y*.55-.3,1.)))>.985) {col=vec3(1.);size=1.6;}
      // Нижнее веко приподнято дугой: глаза улыбаются.
      if(aP.y<.055-(ax-.23)*(ax-.23)*3.) {col=vec3(1.,.66,.36)*(.4+.7*L);size=1.1;}
    } else {
      col=vec3(1.,.86,.46)*(.9+.3*L); size=1.55;
      if(pu>mix(.87,.78,uHeat)) col=vec3(.045);
      if(hi>.982) {col=vec3(1.);size=1.5;}
      // Чуть опущенные веки: взгляд уверенный, но не злой.
      if(aP.y>.2+(ax-.227)*.22) {col=vec3(.96,.96,.97)*(.2+.6*L*L)*mix(1.,.5,uLight);size=.9+.4*L;}
    }
  }
  float a=smoothstep(-.02,.22,face);
  float e=clamp(uIntro*1.7-aR.w*.7,0.,1.); e=1.-pow(1.-e,4.);
  w=mix(dir*(2.2+aR.w*2.),w,e); a*=e;
  float ta=smoothstep(aR.w*.45,aR.w*.45+.55,uA), tb=smoothstep(aR.w*.45,aR.w*.45+.55,uB);
  float drift=.0014*uCW*sin(uT*2.+aR.x*40.);
  vec3 code=vec3(aC*uCW+uText.xy+drift,0.), done=vec3(aD*uDW+uText.xy+drift,.0);
  vec3 q=mix(mix(w,code,ta),done,tb);
  float fly=max(sin(3.14159*ta),sin(3.14159*tb));
  float an=fly*(2.2*aR.x+.6); vec3 o=dir*fly*(.35+aR.w*1.15);
  q+=vec3(o.x*cos(an)-o.y*sin(an),o.x*sin(an)+o.y*cos(an),o.z*1.4);
  col=mix(mix(col,aCK,ta),aDK,tb); size=mix(size,.72,max(ta,tb)); a=mix(a,.95,max(ta,tb));
  float wz=max(.02,CAM-q.z); vec2 sc=q.xy*CAM/wz;
  vec2 m=sc-uMouse; float r=length(m);
  sc+=m/max(r,.001)*.075*exp(-r*r*30.)*(1.-fly)*(1.-uCharge);
  if(CAM-q.z<.05) a=0.;
  if(a<.02){gl_Position=vec4(3.,3.,0.,1.);return;}
  sc+=aV*min(60.,uPx*size*(CAM/wz))/uH;
  gl_Position=vec4(sc.x/uAsp,sc.y,0.,1.); vC=col; vA=a; vV=aV;
}`
const frag = `precision mediump float; varying vec3 vC; varying float vA; varying vec2 vV;
void main(){float a=vA*smoothstep(1.,.7,length(vV)); gl_FragColor=vec4(min(vC,1.),a);}`

const code = ({ fg: W, add: G, del: R }) => [['def require_user(token):', W], ['-   if token is None:', R], ['+   if not (token or "").strip():', G], ['        raise Unauthorized()', W]]
const triple = (a, w) => { const o = new Float32Array(a.length * 3); for (let i = 0; i < a.length; i += w) for (let v = 0; v < 3; v++) for (let j = 0; j < w; j++) o[(i * 3) + v * w + j] = a[i + j]; return o }
const ramp = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)))
const ease = (x) => x * x * (3 - 2 * x)

const amount = () => innerWidth < 768 ? 20000 : 42000

function start(canvas, section, look, b) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false })
  if (!gl) return null
  const prog = gl.createProgram()
  for (const [t, s] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
    const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh)
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(sh)); return null }
    gl.attachShader(prog, sh)
  }
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(prog)); return null }
  gl.useProgram(prog)
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  const n = b.tag.length, tiers = [6000, 10000, 16000, 26000, n].filter((v, i, a) => i === a.length - 1 || v < n)
  // Начинаем со средней плотности и подстраиваемся под видеокарту.
  let tier = 2, top = tiers.length - 1, frames = 0, spent = 0, last = 0, res = 1
  const put = (name, src, size) => { const data = name === 'aV' ? src : triple(src, size); const l = gl.getAttribLocation(prog, name); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0) }
  const corner = [0, 2, -1.732, -1, 1.732, -1]
  put('aV', Float32Array.from({ length: n * 6 }, (_, i) => corner[i % 6]), 2)
  const c = sampleText(n, code(tone)), d = sampleText(n, [['Готово', tone.fg]], 300)
  put('aP', b.P, 3); put('aN', b.N, 3); put('aT', b.tag, 1); put('aC', c.P, 2); put('aCK', c.K, 3); put('aD', d.P, 2); put('aDK', d.K, 3)
  put('aR', Float32Array.from({ length: n * 4 }, Math.random), 4)
  const U = {}, u = (k, ...v) => { U[k] ??= gl.getUniformLocation(prog, k); gl[`uniform${v.length}f`](U[k], ...v) }

  u('uPet', getPrefs().pet === 'boar' ? 1 : 0); u('uLight', tone.light ? 1 : 0); gl.clearColor(...unit(tone.ink), 1)
  const still = look.still, panels = [...section.querySelectorAll('[data-stage]')]
  const s = { tx: -0.45, ty: 0.05, lx: 0.6, ly: 0.3, mx: 9, my: 9, kick: 0, heat: 0, charge: 0, launchAt: 0, done: null, pos: [0, 0] }
  let raf = 0, t0 = 0
  const frame = (now) => {
    t0 ||= now
    const gap = now - last; last = now
    if (gap < 1500 && !still && now - t0 > 700) {
      spent += gap
      if (++frames === 24 || spent > 700) {
        const avg = spent / frames; frames = spent = 0
        if (avg > 23 && tier > 0) top = tier = Math.max(0, tier - (avg > 45 ? 2 : 1))
        else if (avg > 30 && res > 0.6) res -= 0.2
        else if (avg < 17.6 && tier < top) tier++
      }
    }
    const count = still ? n : tiers[tier]
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2) * res, asp = w / h, wide = w >= 768
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); gl.viewport(0, 0, canvas.width, canvas.height) }
    const t = still ? 0 : (now - t0) / 1000, p = still ? 0 : ramp(-section.getBoundingClientRect().top, 0, section.offsetHeight - h)
    s.lx += (s.tx - s.lx) * 0.07; s.ly += (s.ty - s.ly) * 0.07; s.kick *= 0.93; s.heat *= 0.975
    if (s.launchAt) { s.charge = ramp(now, s.launchAt + 150, s.launchAt + 1050); s.heat = 1; if (now - s.launchAt > 1080 && s.done) { s.done(); s.done = null } }
    s.pos = wide ? [asp * 0.5, 0.2] : [0, 0.43]
    const yaw = s.lx * 0.62 + 0.09 * Math.sin(t * 0.6), pit = -s.ly * 0.42 + 0.03 * Math.sin(t * 0.9) + s.charge * 0.35
    u('uRot', Math.cos(yaw), Math.sin(yaw), Math.cos(pit), Math.sin(pit)); u('uH', canvas.height); u('uT', t); u('uAsp', asp); u('uPx', dpr * Math.max(2.1, h / 330) * (wide ? 1 : 0.82) * Math.min(1.9, (n / count) ** 0.42)); u('uIntro', still ? 1 : ramp(t, 0.1, 1.9))
    u('uA', ease(ramp(p, 0.1, 0.42))); u('uB', ease(ramp(p, 0.58, 0.86)))
    u('uKick', s.kick); u('uHeat', s.heat); u('uCharge', s.charge); u('uBlink', !still && t % 5.2 > 5.05 ? 0.92 : 0)
    u('uScale', wide ? Math.min(0.86, asp * 0.52) : Math.min(0.46, asp * 0.85)); u('uLook', s.lx, s.ly); u('uMouse', s.mx, s.my)
    u('uPos', s.pos[0], s.pos[1], 0); u('uText', w >= 1024 ? 220 / h : 0, 0.22, 0)
    const room = asp * 2 - (w >= 1024 ? 600 : 48) / h
    u('uCW', Math.min(room, 2.9)); u('uDW', Math.min(room, 2.5))
    gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, count * 3); canvas.style.opacity = 1
    const vis = [1 - ramp(p, 0.03, 0.13), Math.min(ramp(p, 0.34, 0.42), 1 - ramp(p, 0.56, 0.63)), ramp(p, 0.78, 0.86)]
    panels.forEach((el, i) => { const o = vis[i] * (1 - ramp(s.charge, 0, 0.35)); el.style.opacity = o; el.inert = o < 0.5; el.style.visibility = o ? 'visible' : 'hidden'; el.style.transform = `translateY(${(1 - vis[i]) * (p > [0, 0.5, 1][i] ? -28 : 28)}px)` })
    if (!still) raf = requestAnimationFrame(frame)
  }
  const aim = (X, Y) => {
    const r = canvas.getBoundingClientRect(), x = ((X - r.left) * 2 - r.width) / r.height, y = 1 - ((Y - r.top) * 2) / r.height
    const dx = x - s.pos[0], dy = y - s.pos[1], l = Math.max(1, Math.hypot(dx, dy))
    s.tx = dx / l; s.ty = dy / l; return [x, y]
  }
  const move = (e) => { [s.mx, s.my] = aim(e.clientX, e.clientY) }
  const type = (e) => { if (!section.contains(e.target)) return; const r = e.target.getBoundingClientRect(); aim(r.left + Math.min(r.width, 40 + e.target.value.length * 8), r.top + 20); s.mx = s.my = 9; s.kick = Math.min(1, s.kick + 0.4); s.heat = 1 }
  const io = new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); if (e.isIntersecting) raf = requestAnimationFrame(frame) })
  io.observe(section)
  const ro = new ResizeObserver(() => still && requestAnimationFrame(frame)); ro.observe(canvas)
  if (!still) { addEventListener('pointermove', move); addEventListener('input', type) }
  look.launch = () => still ? Promise.resolve() : new Promise((ok) => { s.done = ok; s.launchAt = performance.now(); s.tx = 0; s.ty = 0; setTimeout(ok, 1500) })
  look.stats = () => ({ tier: tiers[tier], res, top: tiers[top] })
  return () => { io.disconnect(); ro.disconnect(); cancelAnimationFrame(raf); removeEventListener('pointermove', move); removeEventListener('input', type); gl.getExtension('WEBGL_lose_context')?.loseContext() }
}

export default function Scene({ look, children }) {
  const section = useRef(null), canvas = useRef(null)
  const [flat, setFlat] = useState(false)
  const [still] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    let stop, dead = false
    look.still = still
    const ready = Promise.all([loadPet(getPrefs().pet, amount()), document.fonts.load('500 60px "Geist Mono Variable"', 'def'), document.fonts.load('500 60px "Geist Mono Variable"', 'Готово')])
    ready.then(([boar]) => { if (dead || !canvas.current) return; stop = start(canvas.current, section.current, look, boar); if (!stop) setFlat(true) }).catch(() => !dead && setFlat(true))
    return () => { dead = true; stop?.() }
  }, [])
  const [hero, ...rest] = children
  const simple = flat || still
  return (
    <section ref={section} className={simple ? 'relative' : 'relative h-[420vh]'}>
      <div className="sticky top-0 h-dvh min-h-[540px] overflow-hidden">
        {flat ? <Worker act="idle" bare text="ждёт задачу" className="absolute top-[6%] right-[4%] aspect-[2/1] w-[min(60vw,640px)]" /> : <canvas ref={canvas} aria-hidden="true" style={{ opacity: 0 }} className="absolute inset-0 h-full w-full" />}
        <div data-stage className="absolute inset-0">{hero}</div>
        {!simple && rest.map((c, i) => <div data-stage key={i} style={{ opacity: 0, visibility: 'hidden' }} className="pointer-events-none absolute inset-0">{c}</div>)}
      </div>
    </section>
  )
}
