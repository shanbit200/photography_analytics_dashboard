// Minimal stroke icons (24×24, currentColor) so the app needs no icon library.
const P = {
  home: "M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9",
  camera: "M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  aperture: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM14.3 3.3 9 12.5M20.6 9.5H10M18.4 18.3 13 9M9.7 20.7 15 11.5M3.4 14.5H14M5.6 5.7 11 15",
  sliders: "M4 7h10M18 7h2M4 17h4M12 17h8M14 5v4M8 15v4M4 12h14M20 12h0",
  trend: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  grid: "M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z",
  image: "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM3 16l5-5 4 4 3-3 6 6M15.5 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  upload: "M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19.5 10 4 4 0 0 1 18 18M12 12v8M9 15l3-3 3 3",
  sparkles: "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8zM5 15l.6 1.4L7 17l-1.4.6L5 19l-.6-1.4L3 17l1.4-.6z",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5",
  chevronDown: "M6 9l6 6 6-6",
  chevronRight: "M9 6l6 6-6 6",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "M6 6l12 12M18 6 6 18",
  logout: "M15 4h4v16h-4M10 16l-4-4 4-4M6 12h10",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  check: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12l3 3 5-6",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  bars: "M6 20v-6M12 20V8M18 20V4",
  lens: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  orientation: "M4 7h11v10H4zM17 4h3v16h-3",
  activity: "M3 12h4l3-8 4 16 3-8h4",
  arrowRight: "M5 12h14M13 6l6 6-6 6",
  arrowUp: "M12 19V5M6 11l6-6 6 6",
  arrowDown: "M12 5v14M6 13l6 6 6-6",
};

export function Icon({ name, size = 20, className, strokeWidth = 1.8 }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name]} />
    </svg>
  );
}

export function GooglePhotosLogo({ size = 22 }) {
  const petal = "M12 12V2.5a4.75 4.75 0 0 1 0 9.5z";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {["#EA4335", "#FBBC04", "#34A853", "#4285F4"].map((c, i) => (
        <path key={c} d={petal} fill={c} transform={`rotate(${i * 90 - 90} 12 12)`} />
      ))}
    </svg>
  );
}
