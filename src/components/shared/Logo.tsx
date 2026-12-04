"use client";

import { useSiteConfig } from "@/hooks/useSiteConfig";
import { cn } from "@/lib/utils";
import Image from "next/image";

interface LogoProps {
  className?: string;
  iconOnly?: boolean;
}

// Official brand logo component using dynamic site configuration + Next.js optimized Image
const Logo = ({ className, iconOnly = false }: LogoProps) => {
  const { siteConfig } = useSiteConfig();
  const src = iconOnly ? siteConfig.iconLogoUrl : siteConfig.logoUrl;

  return (
    <div className={cn("relative inline-flex items-center", className)}>
      <Image
        src={src}
        alt={`${siteConfig.siteName} Logo`}
        width={iconOnly ? 44 : 160}
        height={iconOnly ? 44 : 52}
        draggable={false}
        unoptimized={src.startsWith("http")}
        className="h-full w-auto object-contain"
        priority
      />
    </div>
  );
};

export default Logo;
