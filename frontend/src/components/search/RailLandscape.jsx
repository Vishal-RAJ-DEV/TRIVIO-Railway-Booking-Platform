// Decorative artwork. The viewBox scales with the search banner.
export default function RailLandscape() {
  return <svg className="rail-art" overflow="visible" viewBox="0 0 800 392" aria-hidden="true">
    <defs>
      <linearGradient id="dawn" x2="0" y2="1">
        <stop stopColor="#ffaf61" /><stop offset="1" stopColor="#ff6440" />
      </linearGradient>
      <pattern id="windows" width="158" height="47" patternUnits="userSpaceOnUse">
        <rect width="155" height="45" rx="6" fill="#f85932" />
        <path fill="#ffe9c7" d="M0 6H155V32H0z" />
        <path stroke="#21364a" strokeWidth="17" strokeDasharray="17 5" d="M11 19H142" />
        <path stroke="#faf4df" strokeWidth="2" d="M9 38H146" />
      </pattern>
      <pattern id="arches" width="112" height="140" patternUnits="userSpaceOnUse">
        <path d="M0 140V0H112V140H104V67A48 48 0 0 0 8 67V140Z" fill="#1a3946" />
        <path d="M4 140V67A52 52 0 0 1 108 67V140" fill="none" stroke="#36606a" strokeWidth="4" />
      </pattern>
      <path id="pine" d="M0 0L-7 20H-4L-10 34H-6L-14 52H-2V61H2V52H14L6 34H10L4 20H7Z" />
      <path id="bird" d="M0 0q10 -1 16 8q3 -11 14 -13" stroke="#263a4c" strokeWidth="3" strokeLinecap="round" fill="none" />
    </defs>
    <path d="M799 107L851 118L937 78L1060 146L1300 75H3000V392H799Z" fill="#e8ac77"/>
    <path d="M799 165L888 180L1055 114L1140 200L1370 128H3000V392H799Z" fill="#719e96"/>
    <path d="M799 154L872 194L990 156L1120 215L1410 120H3000V392H799Z" fill="#38777b"/>
    <circle cx="489" cy="156" r="124" fill="url(#dawn)" />
    <path d="M274 111h207q-9-14-33-13q-9-29-41-15q-22-55-78-4q-22-3-30 21Z M564 70h185q-7-12-34-11q-21-41-55-13q-28-10-41 12Z" fill="#fff9e9"/>
    <use href="#bird" x="270" y="64"/><use href="#bird" transform="translate(315 40) scale(.7)" />
    <use href="#bird" transform="translate(253 96) scale(.55)" />
    <path fill="#e8ac77" d="M90 257L295 146L378 187L443 160L544 201L729 94L800 107V392H90Z"/>
    <path fill="#719e96" d="M0 310L227 169L349 226L427 198L518 224L735 134L800 165V392H0Z"/>
    <path fill="#38777b" d="M0 344Q100 195 289 242T681 196L800 154V392H0Z"/>
    <path fill="#9dc6bc" d="M238 297Q619 264 800 261V392H165Z"/>
    <path d="M313 319h106m113-8h176m-311 35h185m45-17h80" stroke="#cee4ce" strokeWidth="4" />
    <g transform="translate(110 256)">
      <rect width="690" height="136" fill="url(#arches)" />
      <path d="M0 0H690" stroke="#132c3b" strokeWidth="10"/>
    </g>
    <g transform="translate(317 203)">
      <rect width="2700" height="46" fill="#112c3d"/>
      <rect width="2700" height="46" fill="url(#windows)" />
      <path fill="#ff6534" d="M-2 0H-88Q-115 0-171 31Q-188 43-165 45H-2Z"/>
      <path fill="#112c3d" d="M-167 30Q-118 3-90 3H-63L-89 23Z"/>
      <path fill="#ffefd0" d="M-166 35L-84 23L-63 6H-2V31H-69Z"/>
      <path d="M-60 11H-19V25H-73Z" fill="#162c3f"/>
      <path d="M-159 45H2700" stroke="#162b39" strokeWidth="6"/>
      <ellipse cx="-164" cy="37" rx="7" ry="2" fill="#fff4be"/>
    </g>
    <path fill="#193e4b" d="M-100 392Q69 245 244 315L386 392ZM579 392L800 282L920 243L1110 293L1400 220H3000V392Z"/>
    {[0, 1, 2, 3, 4, 5, 6].map(i => <use key={i} href="#pine" fill="#193e4b"
      transform={'translate(' + (25 + i * 35) + ' ' + (208 + (i * 37) % 72) + ') scale(' + (2 - i / 7) + ')'} />)}
    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(i => <use key={i} href="#pine" fill="#122e3c"
      transform={'translate(' + (670 + i * 31) + ' ' + (279 - (i * 37) % 99) + ') scale(2.6)'} />)}
  </svg>;
}
