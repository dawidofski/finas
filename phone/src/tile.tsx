/** The tile: a weekday and a weekend day have their own pattern. `left` is the part of today's goal still there, 0 to 1. */
export function Tile({ weekend, left, size, label = '' }: { weekend: boolean; left: number; size: number | string; label?: string }) {
  const main = weekend ? 'var(--leaf)' : 'var(--cobalt)', cut = 60 * (1 - Math.max(0, Math.min(1, left)))
  return (
    <svg viewBox="0 0 60 60" width={size} height={size} role={label ? 'img' : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true}>
      <Art weekend={weekend} ink="var(--clay2)" mid="var(--clay2)" ground="var(--clay)" soft />
      {left > 0 && <svg y={cut} width="60" height={60 - cut} viewBox={`0 ${cut} 60 ${60 - cut}`}><Art weekend={weekend} ink={main} mid="var(--yolk)" ground="var(--glaze)" /></svg>}
    </svg>
  )
}
export function Art({ weekend, ink, mid, ground, soft = false }: { weekend: boolean; ink: string; mid: string; ground: string; soft?: boolean }) {
  return (
    <>
      <rect width="60" height="60" fill={ground} />
      <g opacity={soft ? 0.55 : 1}>
        {[[0, 0], [60, 0], [0, 60], [60, 60]].map(([x, y]) => weekend
          ? <path key={`${x}${y}`} d={`M${x},${y ? 36 : 24} L${x ? 36 : 24},${y} L${x},${y}Z`} fill={ink} />
          : <g key={`${x}${y}`}><circle cx={x} cy={y} r="20" fill={ink} /><circle cx={x} cy={y} r="12.5" fill={ground} /><circle cx={x} cy={y} r="6" fill={mid} /></g>)}
        {weekend ? <><path d="M30 9 36 24 51 30 36 36 30 51 24 36 9 30 24 24Z" fill={mid} /><circle cx="30" cy="30" r="5" fill={ink} /></>
          : <>{[0, 90, 180, 270].map((a) => <ellipse key={a} cx="30" cy="19.5" rx="4.6" ry="9" transform={`rotate(${a} 30 30)`} fill={ink} />)}<circle cx="30" cy="30" r="4.6" fill={mid} /></>}
      </g>
    </>
  )
}
const ICONS: Record<string, string> = {
  food: 'M8 12h18l-2 13H10zM12 12a5 5 0 0 1 10 0', out: 'M11 7v8a3 3 0 0 0 6 0V7M14 7v20M23 27V7c-4 3-4 9 0 11', go: 'M9 8h16v14H9zM9 16h16M12 26l2-4M22 26l-2-4',
  shop: 'M9 9h9l8 8-9 9-8-8zM13.5 13.5h.1', fun: 'M7 11h20v4a2.5 2.5 0 0 0 0 5v4H7v-4a2.5 2.5 0 0 0 0-5z', health: 'M17 9v16M9 17h16', home: 'M8 16l9-8 9 8M11 14v11h12V14', other: 'M10 17h.1M17 17h.1M24 17h.1',
  in: 'M17 8v16M10 17l7 7 7-7', move: 'M8 13h17l-4-4M26 21H9l4 4', ask: 'M13 13a4 4 0 1 1 4 5v2M17 25h.1',
}
export function Icon({ of, color, size = 34 }: { of: string; color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="2" fill={`var(--${color})`} />
      <path d={ICONS[of] ?? 'M17 11a6 6 0 1 0 .1 0'} fill="none" stroke={color === 'yolk' ? '#14213d' : 'var(--glaze)'} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" /></svg>
  )
}
