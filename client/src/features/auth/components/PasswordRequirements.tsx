// src/features/auth/components/PasswordRequirements.tsx
import { Check, Circle } from "lucide-react";
import { cn } from "@/lib/utils";

// Keep in sync with passwordValidation in schemas/auth.schema.ts (and the server's auth.schema.ts).
const REQUIREMENTS = [
  { key: "length", label: "At least 10 characters", test: (p: string) => p.length >= 10 },
  { key: "uppercase", label: "One uppercase letter", test: (p: string) => /[A-Z]/.test(p) },
  { key: "special", label: "One special character (e.g. ! @ # $ %)", test: (p: string) => /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(p) },
];

export default function PasswordRequirements({ password }: { password: string }) {
  return (
    <ul className="space-y-1.5 rounded-md border bg-muted/30 px-3 py-2.5" aria-label="Password requirements">
      {REQUIREMENTS.map(({ key, label, test }) => {
        const met = test(password);
        return (
          <li key={key} className={cn("flex items-center gap-2 text-xs", met ? "text-green-700 dark:text-green-400" : "text-muted-foreground")}>
            {met ? <Check className="size-3.5 shrink-0" aria-hidden /> : <Circle className="size-3.5 shrink-0" aria-hidden />}
            <span>{label}</span>
            <span className="sr-only">{met ? "(met)" : "(not met yet)"}</span>
          </li>
        );
      })}
    </ul>
  );
}
