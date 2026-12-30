import Image from "next/image";

interface LogoProps {
  /** Set the height here (e.g. "h-10"); the width follows. */
  className?: string;
}

/** DeepTrace logo for light surfaces. */
export function Logo({ className = "h-10" }: LogoProps) {
  return (
    <Image
      src="/deeptrace-logo-light.png"
      alt="DeepTrace"
      width={946}
      height={176}
      priority
      className={`w-auto max-w-none ${className}`}
    />
  );
}
