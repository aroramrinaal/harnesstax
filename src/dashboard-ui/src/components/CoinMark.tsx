/** The rim of the terminal's coin (`COIN` in src/harnesstax/coin.py), each half block a square: 5 wide, 6 tall. */
const RIM = "M1 0h3v1h-3z M0 1h1v4h-1z M4 1h1v4h-1z M1 5h3v1h-3z";

/** The coin `harnesstax all` shows on a terminal, at rest: a lavender-gray rim around a bold $. */
export function CoinMark() {
  return (
    <svg className="coin-mark" viewBox="0 0 5 6" aria-hidden="true" focusable="false">
      <path className="coin-rim" d={RIM} />
      <text className="coin-dollar" x="2.5" y="3" dy="0.35em" textAnchor="middle">
        $
      </text>
    </svg>
  );
}
