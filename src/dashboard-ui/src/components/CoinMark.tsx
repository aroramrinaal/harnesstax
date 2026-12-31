/** The coin of public/harnesstax-logo.svg without its black tile, on the logo's 16 by 16 grid. */
const RIM =
  "M5 1h6v2H5zM3 2h2v2H3zM2 3h2v2H2zM1 5h2v6H1zM2 11h2v2H2zM3 12h2v2H3zM5 13h6v2H5zM11 12h2v2h-2zM12 11h2v2h-2zM13 5h2v6h-2zM12 3h2v2h-2zM11 2h2v2h-2z";
const DOLLAR = "M7 4h2v1H7zM6 5h5v1H6zM5 6h2v1H5zM5 7h5v1H5zM6 8h5v1H6zM9 9h2v1H9zM5 10h5v1H5zM7 11h2v1H7z";

/** The logo beside the title: the coin `harnesstax all` shows on a terminal, a lavender-gray rim around a white $. */
export function CoinMark() {
  return (
    <svg className="coin-mark" viewBox="1 1 14 14" aria-hidden="true" focusable="false">
      <path className="coin-rim" d={RIM} />
      <path className="coin-dollar" d={DOLLAR} />
    </svg>
  );
}
