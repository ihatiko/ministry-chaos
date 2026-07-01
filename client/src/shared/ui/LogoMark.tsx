interface LogoMarkProps {
  size?: number;
  className?: string;
}

/** Эмблема «Министерство хаоса» — красный штамп-печать «МХ», слегка накренён
 *  (бюрократическая печать + хаос). В стиле Досье, совпадает с фавиконом. */
export function LogoMark({ size = 28, className }: LogoMarkProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="Министерство хаоса"
      focusable="false"
    >
      <g transform="rotate(-5 32 32)">
        <rect
          x="9"
          y="13"
          width="46"
          height="38"
          rx="6"
          fill="none"
          stroke="var(--stamp, #b5392b)"
          strokeWidth="2.4"
          opacity="0.55"
        />
        <rect
          x="13"
          y="17"
          width="38"
          height="30"
          rx="4"
          fill="var(--stamp, #b5392b)"
        />
        <text
          x="32"
          y="39.5"
          fontFamily="var(--disp, Oswald), 'Arial Narrow', Arial, sans-serif"
          fontSize="21"
          fontWeight="700"
          fill="#f3ede0"
          textAnchor="middle"
          letterSpacing="0.5"
        >
          МХ
        </text>
      </g>
    </svg>
  );
}
