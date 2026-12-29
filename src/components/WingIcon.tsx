type WingIconProps = {
  size?: number;
  color?: string;
  lineColor?: string;
  className?: string;
};

/** A small paraglider canopy mark used for landings and the brand. */
export function WingIcon({ size = 24, color = '#ff5c2b', lineColor = '#122826', className }: WingIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M3.5 18.5C8.5 5.5 31.5 5.5 36.5 18.5L29.5 20.8C26.5 13.5 13.5 13.5 10.5 20.8L3.5 18.5Z"
        fill={color}
      />
      <path
        d="M10.5 20.8 20 29.2M29.5 20.8 20 29.2M15.5 19.4 20 29.2M24.5 19.4 20 29.2"
        stroke={lineColor}
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity=".55"
      />
      <circle cx="20" cy="31.4" r="2.7" fill={lineColor} />
    </svg>
  );
}
