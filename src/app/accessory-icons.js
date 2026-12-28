// Static shapes only. Color swatches feed the same palette as the 3D model.
const icons = {
  glasses: `<g fill="none" stroke="var(--c0)" stroke-width="4">
    <path d="M5 26L12 14M63 26L56 14M30 27Q34 23 38 27"/>
    <circle cx="18" cy="29" r="12.5"/><circle cx="50" cy="29" r="12.5"/></g>
    <g fill="var(--c1)" stroke-width="1"><circle cx="5" cy="26" r="2.6"/><circle cx="63" cy="26" r="2.6"/></g>`,
  bow: `<path fill="var(--c0)" d="M31 23C22 18 14 10 8 13C4 16 4 40 8 43C14 46 24 38 31 34H37C45 38 54 46 60 43C64 40 64 16 60 13C54 10 46 18 37 23Z"/>
    <path d="M18 26L27 28L19 32M50 26L41 28L49 32" fill="none" opacity=".45"/>
    <rect x="27" y="19" width="14" height="18" rx="6" fill="var(--c1)"/>`,
  bell: `<ellipse cx="34" cy="19" rx="28" ry="10" fill="var(--c0)"/>
    <ellipse cx="34" cy="16" rx="24" ry="5" fill="#fff9ea"/>
    <rect x="31" y="22" width="6" height="10" rx="3" fill="var(--c1)"/>
    <circle cx="34" cy="39" r="12" fill="var(--c1)"/><path d="M22 37H46M34 44V50"/>
    <circle cx="34" cy="43" r="1.7" fill="#493327"/><path d="M28 33L31 31" stroke="white"/>`,
  clover: `<path d="M33 31Q37 44 29 51" stroke="var(--c2)" stroke-width="4" fill="none"/>
    ${[0,90,180,270].map(a=>'<path transform="rotate('+a+' 34 26)" d="M34 26C4 29 9 8 21 13C20 -1 39 -1 34 26Z" fill="var(--c0)"/>').join('')}
    <circle cx="34" cy="26" r="5" fill="var(--c1)"/>`,
  crown: `<path fill="var(--c0)" d="M11 17L24 27L34 9L44 27L57 17L52 43H16Z"/>
    <path fill="var(--c1)" d="M15 38Q34 41 53 38V45Q34 48 15 45Z"/>
    <g fill="var(--c0)"><circle cx="11" cy="16" r="4"/><circle cx="34" cy="9" r="4"/><circle cx="57" cy="16" r="4"/></g>
    <path fill="var(--c2)" d="M34 25L40 33L34 41L28 33Z"/><path stroke="white" d="M34 30L32 33"/>`,
  cap: `<path d="M28 31Q6 28 4 38Q4 45 34 41Z" fill="var(--c2)"/>
    <path d="M16 32Q13 8 37 7Q59 6 61 31Q42 40 16 32Z" fill="var(--c0)"/>
    <path d="M37 7Q56 8 61 31L38 35Q31 15 37 7Z" fill="var(--c1)"/>
    <path d="M16 31Q40 34 58 30L61 35Q41 44 16 36Z" fill="var(--c2)"/>
    <path d="M42 32Q48 19 55 31Z" fill="var(--c2)"/><ellipse cx="36" cy="7" rx="4" ry="2.6" fill="var(--c2)"/>`,
  straw: `<g transform="rotate(-12 34 28)"><ellipse cx="34" cy="35" rx="31" ry="10" fill="var(--c0)"/>
    <path d="M13 32Q12 8 34 8Q56 8 55 32Q35 40 13 32Z" fill="var(--c0)"/>
    <path d="M13 32L13 25Q34 31 55 25L55 32Q34 40 13 32Z" fill="var(--c1)"/>
    <path d="M47 22C47 13 57 15 55 23C64 21 64 31 56 30C60 39 50 40 49 33C44 40 38 34 43 28C36 25 39 18 47 22Z" fill="var(--c2)" stroke-width="1.5"/>
    <circle cx="50" cy="26" r="3.6" fill="var(--c3)" stroke-width="1.5"/></g>`,
  headphones: `<path d="M10 33C5 -5 61 -5 58 33L52 34C54 4 14 4 16 34Z" fill="var(--c0)"/>
    <g fill="var(--c1)"><rect x="10" y="24" width="14" height="24" rx="7"/><rect x="42" y="24" width="14" height="24" rx="7"/></g>
    <g fill="var(--c0)"><ellipse cx="11" cy="35" rx="7" ry="11"/><ellipse cx="54" cy="35" rx="11" ry="13"/></g>
    <polygon points="54,27.8 55.8,32.5 60.8,32.8 56.9,36.0 58.2,40.8 54,38.1 49.8,40.8 51.1,36.0 47.2,32.8 52.2,32.5" stroke="none" fill="var(--c2)"/>`
};

export function icon(id) {
  return '<svg viewBox="0 0 68 56" aria-hidden="true">' + icons[id] + '</svg>';
}
