import { useId, type ReactElement } from "react";

export function BacklogArt(): ReactElement {
  const id = useId().replace(/:/g, "");
  const fadeId = `${id}-fa`;
  const maskId = `${id}-ma`;

  return (
    <div className="art" aria-hidden="true">
      <svg focusable="false" aria-hidden="true" viewBox="0 0 640 152" preserveAspectRatio="xMaxYMax slice">
        <defs>
          <linearGradient id={fadeId} x1="0" x2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset=".35" stopColor="#fff" />
          </linearGradient>
          <mask id={maskId}>
            <rect width="640" height="152" fill={`url(#${fadeId})`} />
          </mask>
        </defs>

        <g mask={`url(#${maskId})`}>
          <g fill="none" stroke="#002f43" strokeOpacity=".16" strokeWidth="1.5">
            <rect x="250" y="74" width="26" height="34" rx="6" transform="rotate(-14 263 91)" />
            <rect x="318" y="30" width="30" height="40" rx="7" transform="rotate(-6 333 50)" />
            <rect x="388" y="86" width="26" height="34" rx="6" transform="rotate(9 401 103)" />
          </g>

          <rect
            x="438"
            y="26"
            width="24"
            height="32"
            rx="6"
            fill="#002f43"
            fillOpacity=".07"
            transform="rotate(11 450 42)"
          />

          <g fill="#002f43" fillOpacity=".18">
            <circle cx="212" cy="40" r="2.5" />
            <circle cx="300" cy="128" r="2.5" />
            <circle cx="372" cy="12" r="2.5" />
            <circle cx="470" cy="134" r="2.5" />
          </g>

          <g transform="translate(490 -14) scale(3)">
            <rect x="10" y="9" width="36" height="46" rx="8" fill="#002f43" fillOpacity=".07" transform="rotate(-12 28 32)" />
            <rect x="20" y="10" width="36" height="46" rx="8" fill="#002f43" fillOpacity=".12" transform="rotate(6 38 33)" />
            <path
              d="M30 27 L38 43 L46 27"
              fill="none"
              stroke="#e6eef1"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
              transform="rotate(6 38 33)"
            />
          </g>
        </g>
      </svg>
    </div>
  );
}
