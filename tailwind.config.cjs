/** Tailwind is compiled once by `npm run build:app` into assets/app.css. */
module.exports = {
  content: ['./src/**/*.{js,jsx}', './index.template.html'],
  theme: { extend: {
    colors: {
      bg:'var(--bg)', surface:'var(--surface)', surface2:'var(--surface2)', overlay:'var(--overlay)',
      ink:'var(--text)', mut:'var(--muted)', line:'var(--line)', line2:'var(--line2)',
      violet:'#0D8576', cyan:'#F4A62A', magenta:'#E85D75', mint:'#34C77B', amber:'#E9B949',
      coral:'#EF5350', sky:'#4C9EEB', lime:'#A3D139'
    },
    fontFamily: { display:['Lexend','sans-serif'], sans:['"Plus Jakarta Sans"','Inter','sans-serif'], mono:['"JetBrains Mono"','monospace'] },
    boxShadow: { soft:'var(--shadow)', glow:'0 0 24px -4px rgba(13,133,118,.55)', glowc:'0 0 22px -6px rgba(244,166,42,.5)' }
  } },
};
