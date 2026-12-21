import React from "react";

export function GridBackground() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none -z-20 bg-grid opacity-60"
      style={{
        maskImage: "radial-gradient(ellipse at top, black 25%, transparent 75%)",
        WebkitMaskImage:
          "radial-gradient(ellipse at top, black 25%, transparent 75%)",
      }}
    />
  );
}

export function AmbientIndigoGlow() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-x-0 top-0 h-[520px] pointer-events-none -z-10"
      style={{
        background:
          "radial-gradient(ellipse 65% 55% at 50% -10%, rgba(99, 102, 241, 0.14), transparent 70%)",
      }}
    />
  );
}

export function BackgroundEffects() {
  return (
    <>
      <AmbientIndigoGlow />
      <GridBackground />
    </>
  );
}

export default BackgroundEffects;
