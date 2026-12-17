import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import Lenis from 'lenis'
import Curtain from './components/Curtain'

// ---------- Release details: edit these for a new film ----------
const film = {
  title: 'Forty kites',
  premiere: '14 January 2027',
  facts: [
    ['Runtime', '11 minutes'],
    ['Language', 'Hindi'],
    ['Subtitles', 'English'],
  ],
  story:
    'On Makar Sankranti in Jaipur, eight-year-old Bablu has never flown a kite of his own. So he chases every kite that is cut loose across the pink rooftops. By sunset he has forty broken ones, and stitches them into a single kite big enough for the whole mohalla.',
  trailerId: '', // YouTube video ID; empty until the trailer is out
  trailerSoon: 'The trailer arrives on 1 January 2027',
  links: [
    ['Premiere on YouTube', 'https://www.youtube.com/'],
    ['Follow on Instagram', 'https://www.instagram.com/'],
  ],
  credits: [
    ['Director', 'Meher Shah'],
    ['Writer', 'Ananya Iyer'],
    ['Voice of Bablu', 'Aarav Mehta'],
    ['Music', 'Dev Malhotra'],
    ['Animation', 'Nimbus Studio'],
    ['Edit', 'Sana Kapoor'],
  ],
}

// How far the curtains part when Learn more is hovered or focused (0 = closed, 1 = fully open)
const PEEK = 0.05

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Phones (and any screen taller than it is wide) get the tall versions of the pictures
const TALL = '(max-aspect-ratio: 1/1)'
function useTallScreen() {
  const [tall, setTall] = useState(() => window.matchMedia(TALL).matches)
  useEffect(() => {
    const mq = window.matchMedia(TALL)
    const onChange = () => setTall(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return tall
}

const Arrow = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 17L17 7M8 7h9v9" />
  </svg>
)

const Words = ({ text }) => text.split(' ').map((w, i) => (
  <span className="word" key={i} aria-hidden="true"><span>{w}</span></span>
))

export default function App() {
  const root = useRef(null)
  const page = useRef(null)
  const curtain = useRef(null)
  const learnBtn = useRef(null)
  const backBtn = useRef(null)
  const playBtn = useRef(null)
  const lenis = useRef(null)
  const intro = useRef(null)
  const busy = useRef(false)
  const returning = useRef(false)
  const quietFocus = useRef(false)
  const [open, setOpen] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [note, setNote] = useState('')
  // The stage photo stays hidden until the curtain is fully drawn over it,
  // otherwise it flashes for a moment while the curtain image is still loading.
  const [ready, setReady] = useState(false)
  const tall = useTallScreen()
  const pendingClose = useRef(false)

  // ---------- 1. Intro: curtain fades up once the image is drawn, title rises, then buttons ----------
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      if (reduced()) return
      intro.current = gsap.timeline({ paused: true, defaults: { ease: 'power3.out' } })
        .fromTo('.curtain', { opacity: 0 }, { opacity: 1, duration: 1.6, ease: 'power2.out' })
        .from('.cover-ui .word > span', { yPercent: 110, duration: 1, stagger: 0.08 }, 0.4)
        .from('.cover-meta, .cover-actions', { y: 16, opacity: 0, duration: 0.8, stagger: 0.12 }, 0.9)
        .call(() => setReady(true), null, 1.6)
      const fallback = setTimeout(() => intro.current?.play(), 3000)
      return () => clearTimeout(fallback)
    }, root)
    return () => ctx.revert()
  }, [])

  // ---------- 2. Smooth scrolling (only once the curtain is open) and sections fading up ----------
  useEffect(() => {
    const el = page.current
    if (!reduced()) lenis.current = new Lenis({ wrapper: el, content: el.firstElementChild, lerp: 0.09 })
    lenis.current?.stop()
    const raf = (t) => lenis.current?.raf(t * 1000)
    gsap.ticker.add(raf)

    const seen = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return
        seen.unobserve(e.target)
        if (!reduced()) gsap.fromTo(e.target, { y: 28, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, ease: 'power3.out' })
      })
    }, { root: el, threshold: 0.15 })
    el.querySelectorAll('[data-reveal]').forEach((n) => { if (!reduced()) gsap.set(n, { opacity: 0 }); seen.observe(n) })

    return () => { gsap.ticker.remove(raf); seen.disconnect(); lenis.current?.destroy(); lenis.current = null }
  }, [])

  // Esc closes the curtain again
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') goBack() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // The browser's and the phone's Back button close the curtain first; only the next Back leaves the site.
  // Opening the curtain adds one history entry, so Back pops that entry instead of leaving.
  const actions = useRef({})
  useEffect(() => {
    history.scrollRestoration = 'manual'
    // After a reload the page always starts closed, so drop a leftover "open" entry
    if (history.state?.curtain) history.replaceState(null, '')
    const onPop = (e) => {
      const a = actions.current
      if (a.open && !e.state?.curtain) {
        if (busy.current) pendingClose.current = true
        else a.closeCurtain()
      } else if (!a.open && e.state?.curtain) {
        a.openCurtain({ addHistory: false }) // Forward button
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Once the closed-curtain buttons are usable again, put focus back on Learn more
  useEffect(() => {
    if (!open && returning.current) {
      returning.current = false
      // Focus goes back to Learn more for keyboard users, but must not trigger the peek
      quietFocus.current = true
      learnBtn.current?.focus({ preventScroll: true })
      quietFocus.current = false
    }
  }, [open])

  // ---------- 3. Learn more: the words step aside, then the curtains part ----------
  const openCurtain = async ({ addHistory = true } = {}) => {
    if (busy.current) return
    busy.current = true
    if (addHistory) history.pushState({ curtain: true }, '')
    setReady(true)
    const q = reduced()
    gsap.to('.cover-ui', { opacity: 0, y: -12, duration: q ? 0 : 0.35, ease: 'power2.in' })
    setOpen(true)
    gsap.fromTo('.stage-img', { scale: 1.08 }, { scale: 1, duration: q ? 0 : 2.6, ease: 'power3.out' })
    gsap.fromTo('.stage-text, .back, .big-play', { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: q ? 0 : 0.7, stagger: 0.08, ease: 'power3.out', delay: q ? 0 : 1.3 })
    await curtain.current.open(q ? 0 : 2.2)
    lenis.current?.start()
    // Like a cinema: once the curtains are open, the trailer starts by itself (when there is one)
    if (film.trailerId) setPlaying(true)
    else playBtn.current?.focus({ preventScroll: true })
    busy.current = false
    // Back was pressed while the curtains were still opening
    if (pendingClose.current) { pendingClose.current = false; closeCurtain() }
  }

  // The on-page Back button and Esc go through the browser history, same as the browser's Back button
  function goBack() {
    if (history.state?.curtain) history.back()
    else closeCurtain()
  }

  // ---------- 4. Back: scroll to the top, then the curtains close ----------
  async function closeCurtain() {
    if (busy.current) return
    busy.current = true
    const q = reduced()
    const top = page.current.scrollTop
    if (top > 4 && lenis.current) await new Promise((r) => lenis.current.scrollTo(0, { duration: Math.min(1, 0.4 + top / 3000), onComplete: r }))
    else page.current.scrollTop = 0
    lenis.current?.stop()
    setPlaying(false)
    gsap.to('.stage-text, .back, .big-play', { opacity: 0, duration: q ? 0 : 0.3 })
    await curtain.current.close(q ? 0 : 1.8)
    returning.current = true
    setOpen(false)
    gsap.to('.cover-ui', { opacity: 1, y: 0, duration: q ? 0 : 0.6, ease: 'power2.out' })
    busy.current = false
  }

  // Curtain peek: only while the curtain is closed and nothing else is moving
  const peek = (amount) => { if (!open && !busy.current) curtain.current?.peek(amount) }

  const play = () => (film.trailerId ? setPlaying(true) : setNote(film.trailerSoon))

  // Keep the history listener pointed at the latest open/close functions
  useEffect(() => { actions.current = { openCurtain, closeCurtain, open } })

  return (
    <div ref={root} className="app" data-ready={ready ? '' : undefined}>
      <main ref={page} className="page" data-open={open ? '' : undefined}>
        <div>
          {/* ---------- The stage: trailer behind, curtain in front ---------- */}
          <section className={playing ? 'stage is-playing' : 'stage'} aria-label={film.title}>
            {playing ? (
              <div className="player">
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(film.trailerId)}?autoplay=1&rel=0`}
                  title={`Trailer: ${film.title}`}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                />
              </div>
            ) : (
              <>
                <picture>
                  <source media={TALL} srcSet="./poster-tall.jpg" />
                  <img className="stage-img" src="./poster.jpg" srcSet="./poster-960.jpg 960w, ./poster.jpg 1672w" sizes="100vw"
                    alt={open ? 'Bablu laughs as he flies a huge patchwork kite over the rooftops of Jaipur at sunset' : ''} />
                </picture>
                <div className="shade" />
              </>
            )}

            <Curtain
              ref={curtain}
              src={tall ? './hero-tall.jpg' : './hero.jpg'}
              alt="Boys run across the pink rooftops of Jaipur, reaching for kites cut loose in the sunset sky, printed on a stage curtain"
              onReady={() => { intro.current?.play(); if (reduced()) setReady(true) }}
            />

            {/* Shown while the curtain is closed: centred, like a theatre programme */}
            <div className="cover-ui" inert={open}>
              <div className="cover-shade" />
              <h1 aria-label={film.title}><Words text={film.title} /></h1>
              <p className="cover-meta">Premieres {film.premiere}</p>
              <div className="cover-actions">
                <button
                  ref={learnBtn} className="btn primary" type="button" onClick={() => openCurtain()}
                  onPointerEnter={(e) => { if (e.pointerType === 'mouse') peek(PEEK) }}
                  onPointerLeave={() => peek(0)}
                  onPointerDown={(e) => { if (e.pointerType !== 'mouse') peek(PEEK) }}
                  onPointerUp={(e) => { if (e.pointerType !== 'mouse') peek(0) }}
                  onPointerCancel={() => peek(0)}
                  onFocus={(e) => { if (!quietFocus.current && e.target.matches(':focus-visible')) peek(PEEK) }}
                  onBlur={() => peek(0)}
                >Learn more</button>
                <a className="text-link" href={film.links[0][1]} target="_blank" rel="noopener">{film.links[0][0]} <Arrow /></a>
              </div>
            </div>

            {/* Shown once the curtain is open */}
            <div className="open-ui" inert={!open}>
              <button ref={backBtn} className="btn light back" type="button" onClick={goBack} aria-label="Back to the curtain">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6" /></svg>
              </button>
              {!playing && (
                <>
                  {/* The stage is the screen: one big Play button in the middle */}
                  <div className="big-play">
                    <button ref={playBtn} type="button" onClick={play} aria-label="Play trailer">
                      <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor" /></svg>
                    </button>
                    <p className="note" aria-live="polite">{note}</p>
                  </div>
                  <div className="stage-text">
                    <h2>{film.title}</h2>
                  </div>
                </>
              )}
            </div>
          </section>

          <div className="content">
            <dl className="facts" data-reveal>
              {[...film.facts, ['Premiere', film.premiere]].map(([label, value]) => (
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
              ))}
            </dl>
            <p className="story" data-reveal>{film.story}</p>
            <nav className="links" aria-label="Where to watch" data-reveal>
              {film.links.map(([label, href]) => (
                <a key={label} className="btn" href={href} target="_blank" rel="noopener">{label} <Arrow /></a>
              ))}
            </nav>
          </div>

          <section className="credits">
            <div className="inner" data-reveal>
              <h3>Credits</h3>
              <dl>
                {film.credits.map(([role, name]) => (
                  <div key={role}><dt>{role}</dt><dd>{name}</dd></div>
                ))}
              </dl>
              <p className="small">© 2026 Nimbus Studio</p>
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}
