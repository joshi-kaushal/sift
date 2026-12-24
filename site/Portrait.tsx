import { Coffee, Palette } from 'lucide-react'
const portraits = [
  ['#9bcfcc', '#75432d', '#ffca98', '#4a4a66'],
  ['#ffce91', '#80422c', '#f4b182', '#37555b'],
  ['#e1ae98', '#1e1722', '#b16d48', '#537451'],
  ['#bcbcca', '#39232a', '#e4a77a', '#29252c'],
  ['#bbac9b', '#553831', '#f0bc94', '#b56343'],
  ['#98ada0', '#dba764', '#f7caaa', '#554453'],
  ['#a2b7db', '#989086', '#f4b282', '#344669'],
]
export function Portrait({ i, className = 'portrait' }: { i: number; className?: string }) {
  if (i >= 7) {
    const Icon = [Palette, Coffee][(i - 7) % 2]
    return (
      <span className={className + ' group group-icon'}>
        <Icon size={20} />
      </span>
    )
  }
  const [bg, hair, skin, shirt] = portraits[i % portraits.length]
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" fill={bg} />
      {[1, 3, 5].includes(i) && (
        <path d="M6 40Q11 28 10 22C8 1 37 0 38 19Q38 30 43 40Z" fill={hair} />
      )}
      {i === 0 && <circle cx="14" cy="10" r="7" fill={hair} />}
      <path d="M4 50Q7 36 20 36H28Q41 36 44 50" fill={shirt} />
      <path d="M20 30H28V38Q24 44 20 38Z" fill={skin} />
      <g transform={'rotate(' + (i % 3 === 0 ? -8 : 6) + ' 24 22)'}>
        <path
          d="M12 19C12 4 36 4 36 20Q41 18 36 26L34 27Q31 35 24 35Q17 35 14 27Q7 18 12 19"
          fill={skin}
        />
        <path
          fill={hair}
          d={
            i === 5 || i === 0
              ? 'M12 23Q7 6 24 6Q39 6 36 23L29 13Q24 19 12 21'
              : 'M12 21Q6 5 16 9Q20 2 28 6Q39 6 36 22L32 15Q24 18 16 15Z'
          }
        />
        {(i === 1 || i === 3) && (
          <path fill={hair} d="M13 23Q16 31 24 30Q32 31 35 23Q34 36 24 36Q14 36 13 23" />
        )}
        <path stroke="#301e20" strokeWidth="1.7" strokeLinecap="round" d="M19 22v1m10-1v1" />
        <path
          stroke="#682d22"
          strokeWidth="1.3"
          strokeLinecap="round"
          fill="none"
          d="M21 28q3 3 6-1"
        />
        {i === 3 && (
          <g fill="none" stroke="#37272a" strokeWidth="1.25">
            <circle cx="18.5" cy="23" r="4" />
            <circle cx="29.5" cy="23" r="4" />
            <path d="M22.5 22H25" />
          </g>
        )}
      </g>
    </svg>
  )
}
