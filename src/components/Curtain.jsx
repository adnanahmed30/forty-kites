import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { gsap } from 'gsap'

// ---------- The shader: draws the image as if printed on two stage curtains ----------
const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`

const FRAG = `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;        // canvas size in pixels
uniform float uImgAspect; // image width / height
uniform float uTime;      // seconds, drives the slow sway
uniform float uOpen;      // 0 = closed, 1 = drawn back to the sides
uniform float uFolds;     // number of folds across the whole width
uniform float uGather;    // width of each curtain when fully open (0..0.5)

// Fit the image to cover the screen, like object-fit: cover
vec2 coverUV(vec2 p) {
  float sa = uRes.x / uRes.y;
  vec2 uv = p;
  if (sa > uImgAspect) uv.y = (p.y - 0.5) * (uImgAspect / sa) + 0.5;
  else uv.x = (p.x - 0.5) * (sa / uImgAspect) + 0.5;
  return vec2(uv.x, 1.0 - uv.y);
}

void main() {
  vec2 p = gl_FragCoord.xy / uRes;          // 0..1, y = 0 at the bottom
  float o = uOpen;

  // Each curtain's inner edge: closed at the middle, drawn back to uGather,
  // and pulled further out near the bottom, like curtains tied back on a stage
  float halfW = mix(0.5, uGather, o);
  float drape = o * 0.55 * pow(1.0 - p.y, 2.0);
  float edgeL = max(halfW * (1.0 - drape), 0.0001);
  float edgeR = 1.0 - edgeL;

  // Between the curtains: the stage, with a soft shadow next to each curtain
  if (p.x > edgeL && p.x < edgeR) {
    float d = min(p.x - edgeL, edgeR - p.x);
    float a = 0.5 * o * (1.0 - smoothstep(0.0, 0.07, d));
    gl_FragColor = vec4(0.0, 0.0, 0.0, a);
    return;
  }

  // Which part of the fabric this pixel shows (s = 0..1 across the closed curtain)
  bool left = p.x <= edgeL;
  float local = left ? p.x / edgeL : (1.0 - p.x) / edgeL;
  float s = left ? local * 0.5 : 1.0 - local * 0.5;

  // Folds: fixed to the fabric, so they bunch up as the curtain is drawn back.
  // The sway is slow and small, like air moving behind the curtain.
  float sway = 0.35 * sin(uTime * 0.35 + p.y * 2.0) + 0.2 * sin(uTime * 0.21 + s * 7.0);
  float phase = s * uFolds * 6.2831 + sway;
  float f = sin(phase);
  float amp = mix(0.07, 0.24, o);

  vec2 uv = coverUV(vec2(s + 0.0035 * cos(phase) * (1.0 + 2.0 * o),
                         p.y + 0.002 * sin(uTime * 0.5 + s * 20.0)));
  vec3 col = texture2D(uTex, uv).rgb;

  // Light on the ridges, shadow in the valleys
  float shade = 1.0 + amp * f * 0.55 - amp * 0.2;
  shade *= 1.0 - amp * 0.6 * pow(max(0.0, -f), 2.0);
  // A faint woven texture
  float weave = 0.985 + 0.015 * sin(gl_FragCoord.x * 1.7) * sin(gl_FragCoord.y * 1.7);
  col *= shade * weave;

  // Darker along the inner edge (and the seam in the middle when closed)
  float dEdge = left ? edgeL - p.x : p.x - edgeR;
  col *= mix(0.8, 1.0, smoothstep(0.0, 0.012, dEdge));

  gl_FragColor = vec4(col, 1.0);
}
`

function compile(gl, type, src) {
  const sh = gl.createShader(type)
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh))
  return sh
}

// Props: src (string, image address), alt (string), onReady (function, called once the image is drawn).
// Ref methods:
//   open(seconds)  -> Promise, resolves when the curtains are drawn back (they fade out near the end)
//   close(seconds) -> Promise, resolves when the curtains have closed again
//   peek(amount)   -> nothing; parts the curtains slightly (amount 0..1) or lets them fall closed (0)
const Curtain = forwardRef(function Curtain({ src, alt, onReady }, ref) {
  const canvas = useRef(null)
  const flat = useRef(null)
  const state = useRef({ open: 0, draw: null, running: false, paused: false })
  const [fallback, setFallback] = useState(false)

  // Animates the curtain to 0 (closed) or 1 (open). Without WebGL, the flat image fades instead.
  // Opening: the curtains fade away as they reach the sides, then drawing stops.
  // Closing: the canvas is redrawn in the open position first, so no old frame flashes, then fades in.
  const move = (target, seconds) => new Promise((resolve) => {
    const st = state.current
    if (flat.current) gsap.to(flat.current, { autoAlpha: 1 - target, duration: seconds * 0.6 })
    if (target === 1) {
      gsap.to(canvas.current, { autoAlpha: 0, duration: seconds * 0.4, delay: seconds * 0.6, ease: 'power1.inOut' })
    } else {
      st.paused = false
      st.draw?.()
      gsap.to(canvas.current, { autoAlpha: 1, duration: Math.min(0.5, seconds), ease: 'power1.out' })
    }
    gsap.to(st, {
      open: target, duration: seconds, ease: 'power2.inOut', overwrite: true,
      onUpdate: () => st.draw?.(),
      onComplete: () => { if (target === 1) st.paused = true; resolve() },
    })
  })

  useImperativeHandle(ref, () => ({
    open: (seconds) => move(1, seconds),
    close: (seconds) => move(0, seconds),
    peek: (amount) => {
      const st = state.current
      if (st.paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      gsap.to(st, { open: amount, duration: amount ? 0.7 : 0.9, ease: amount ? 'power3.out' : 'power2.inOut', overwrite: true, onUpdate: () => st.draw?.() })
    },
  }))

  useEffect(() => {
    const el = canvas.current
    const gl = el.getContext('webgl', { premultipliedAlpha: true, antialias: false })
    if (!gl) { setFallback(true); onReady?.(); return undefined }

    let program
    try {
      program = gl.createProgram()
      gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT))
      gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG))
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program))
    } catch {
      setFallback(true); onReady?.(); return undefined
    }
    gl.useProgram(program)

    // One rectangle covering the whole canvas
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const aPos = gl.getAttribLocation(program, 'aPos')
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

    const u = Object.fromEntries(['uTex', 'uRes', 'uImgAspect', 'uTime', 'uOpen', 'uFolds', 'uGather']
      .map((n) => [n, gl.getUniformLocation(program, n)]))
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

    const st = state.current
    const tex = gl.createTexture()
    let aspect = 16 / 9
    let ready = false
    const t0 = performance.now()

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      el.width = Math.round(el.clientWidth * dpr)
      el.height = Math.round(el.clientHeight * dpr)
      gl.viewport(0, 0, el.width, el.height)
    }

    const draw = () => {
      if (!ready || st.paused) return // faded out: nothing to draw
      const wide = el.clientWidth >= 900
      gl.uniform2f(u.uRes, el.width, el.height)
      gl.uniform1f(u.uImgAspect, aspect)
      gl.uniform1f(u.uTime, (performance.now() - t0) / 1000)
      gl.uniform1f(u.uOpen, st.open)
      gl.uniform1f(u.uFolds, wide ? 14 : 7)
      gl.uniform1f(u.uGather, wide ? 0.09 : 0.12)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    st.draw = draw

    const img = new Image()
    img.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img)
      ;[[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]
        .forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v))
      gl.uniform1i(u.uTex, 0)
      aspect = img.naturalWidth / img.naturalHeight
      ready = true
      resize(); draw()
      onReady?.()
    }
    img.onerror = () => { setFallback(true); onReady?.() }
    img.src = src

    // Sway continuously while the curtain is on screen (skipped when motion is reduced)
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const tick = () => draw()
    const start = () => { if (!still && !st.running) { gsap.ticker.add(tick); st.running = true } }
    const stop = () => { if (st.running) { gsap.ticker.remove(tick); st.running = false } }
    const seen = new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop()))
    seen.observe(el)
    const sized = new ResizeObserver(() => { resize(); draw() })
    sized.observe(el)

    return () => { stop(); seen.disconnect(); sized.disconnect(); st.draw = null }
  }, [src]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <canvas ref={canvas} className="curtain" role="img" aria-label={alt} hidden={fallback} />
      {fallback && <img ref={flat} className="curtain curtain-flat" src={src} alt={alt} />}
    </>
  )
})

export default Curtain
