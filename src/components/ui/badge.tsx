import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/format";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "border-slate-200/80 bg-slate-700/80 text-white",
        accent: "border-indigo-200/70 bg-indigo-50/90 text-indigo-700",
        success: "border-emerald-200/80 bg-emerald-50/90 text-emerald-700",
        warning: "border-amber-200/80 bg-amber-50/90 text-amber-700",
        destructive: "border-rose-200/80 bg-rose-50/90 text-rose-700",
        outline: "border-slate-200 bg-white/80 text-slate-600",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
