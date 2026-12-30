import { useHacker, usePrefs } from './prefs'

const art = {
  corgi: <><path fill="#c98a55" d="M1 0h4v2h2v4h8V2h2V0h4v9h-1v5h-4v2H6v-2H2V9H1z" /><path fill="#fff" d="M10 6h2v5h3v7h-2v2H9v-2H7v-7h3z" /><path fill="#17120e" d="M5 9h2v2H5zM15 9h2v2h-2zM9 13h4v2H9z" /></>,
  boar: <><path fill="#8f8f98" d="M1 2h4v2h4V1h1v3h2V1h1v3h4V2h4v4h-2v9h-3v2H6v-2H3V6H1z" /><path fill="#d6d6dc" d="M6 11h10v6H6z" /><path fill="#17120e" d="M8 13h2v3H8zM12 13h2v3h-2zM5 7h3v3H5zM14 7h3v3h-3z" /><path fill="#ffe48c" d="M6 8h2v2H6zM14 8h2v2h-2z" /><path fill="#fff" d="M3 11h2v5H3zM17 11h2v5h-2z" /></>,
}
export const Face = ({ pet, size = 22, hacker }) => <svg width={size} height={(size * 20) / 22} viewBox="0 0 22 20" shapeRendering="crispEdges" aria-hidden="true">{art[pet]}{hacker && <><path fill="#7dffb2" d="M2 7h18v2h-1v3h-6V9H9v3H3V9H2z" /><path fill="#0a120e" d="M4 9h4v2H4zM14 9h4v2h-4z" /></>}</svg>
export default function Logo() {
  const { pet } = usePrefs(), hacker = useHacker()
  return <span className="flex items-center gap-2.5 font-mono text-[15px] font-medium"><Face pet={pet} hacker={hacker} />caban agent</span>
}
