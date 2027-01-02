type Sketch = 'capacity' | 'reviews' | 'register';

export function PanelSketch({kind}: {kind: Sketch}) {
  return <svg aria-hidden="true" className="panel-sketch" viewBox="0 0 76 64"
    fill="#fff8dc" stroke="#17483e" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="38" cy="55" rx="32" ry="4" stroke="none" fill="#194536" opacity=".12"/>
    {kind === 'capacity' && <>
      <circle cx="34" cy="31" r="26" fill="#e4f2eb" stroke="none"/>
      <path fill="#ffc466" d="M10 52V36H23V52"/>
      <path fill="#89ceaf" d="M29 52V25H42V52"/>
      <path fill="#389482" d="M48 52V15H61V52"/>
      <path d="M6 53H66M14 40h5m14-10h5m14-10h5" />
      <g className="sketch-motion">
        <path d="M10 26L27 13l9 3L51 5m-9 1 9-1-3 9" fill="none"/>
      </g>
    </>}
    {kind === 'reviews' && <>
      <path fill="#e7974f" d="M10 51 5 19q0-4 4-4h17l6 6h28q4 0 4 4l-4 26Z"/>
      <g className="sketch-motion" transform="rotate(8 40 26)">
        <rect x="21" y="7" width="36" height="39" rx="3"/>
        <path d="m27 16 3 3 5-7m-8 14 3 3 5-7m4-6h12M39 26h9" fill="none"/>
      </g>
      <path fill="#ffcb73" d="M10 50 14 32q0-3 4-3h49q4 0 2 5l-5 17q-1 4-5 4H14q-5 0-4-5Z"/>
      <path d="M31 38h16l-1 6H30z"/>
    </>}
    {kind === 'register' && <>
      <g transform="rotate(-8 33 30)">
        <rect x="10" y="8" width="44" height="47" rx="4" fill="#75b7ae"/>
        <path d="M17 9v45M23 16h25v20H23Z"/>
        <path d="M28 22h15m-15 6h9M7 19h6M7 31h6M7 43h6"/>
      </g>
      <g className="sketch-motion">
        <path fill="#ffbe58" d="M40 44 62 11q2-4 7 0l2 2-22 36-12 7Z"/>
        <path d="m40 44 9 5-12 7ZM60 16l8 5m-24 21 13-20"/>
      </g>
    </>}
  </svg>;
}
