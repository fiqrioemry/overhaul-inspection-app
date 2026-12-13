// src/features/auth/components/LoginForm.tsx
import { toast } from "sonner";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { login } from "@/features/auth/auth.api";
import { clearRememberedLogin, loadRememberedLogin, saveRememberedLogin } from "@/features/auth/remembered-login";
import { Link, useNavigate } from "react-router-dom";
import { zodResolver } from "@hookform/resolvers/zod";
import AlertCard from "@/components/common/AlertCard";
import type { ResponseError } from "@/types/response.type";
import PasswordField from "@/components/fields/PasswordField";
import ShortTextField from "@/components/fields/ShortTextField";
import { loginSchema, type LoginFormValues } from "@/schemas/auth.schema";
import { ROUTES } from "@/constants/route.constant";
import { ShieldCheck } from "lucide-react";

export default function LoginForm() {
  const navigate = useNavigate();
  const redirectTo = new URLSearchParams(window.location.search).get("redirectTo") || ROUTES.DASHBOARD;
  const [serverError, setServerError] = useState<ResponseError | null>(null);

  const [rememberPassword, setRememberPassword] = useState(false);

  const {
    control,
    handleSubmit,
    getValues,
    reset,
    formState: { isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema()),
    defaultValues: { email: "", password: "" },
  });

  useEffect(() => {
    let cancelled = false;
    void loadRememberedLogin().then((saved) => {
      const { email, password } = getValues();
      // Reading storage is async: never overwrite something the user has already typed.
      if (cancelled || !saved || email || password) return;
      reset(saved);
      setRememberPassword(true);
    });
    return () => {
      cancelled = true;
    };
  }, [getValues, reset]);

  function onRememberChange(checked: boolean) {
    setRememberPassword(checked);
    // Unticking forgets right away, without waiting for another successful login.
    if (!checked) void clearRememberedLogin();
  }

  async function onSubmit(values: LoginFormValues) {
    setServerError(null);
    try {
      await login(values);
      // Only credentials the server accepted are kept.
      await (rememberPassword ? saveRememberedLogin(values) : clearRememberedLogin());
      navigate(redirectTo, { replace: true });
      toast.success("Login berhasil");
    } catch (err) {
      const res = err as ResponseError;
      setServerError({ message: res?.message ?? "Email atau password tidak valid", errors: res?.errors });
    }
  }

  return (
    <div className="space-y-5">
      <div className="space-y-0.5 text-center">
        <div className="flex items-center justify-center gap-2 mb-2">
          <ShieldCheck className="h-5 w-5 opacity-80" />
          <span className="font-semibold text-sm tracking-wide uppercase">Pantau Inspeksi</span>
        </div>
        <p className="text-xs text-muted-foreground">Login dengan akun yang telah didaftarkan oleh administrator</p>
      </div>

      <AlertCard message={serverError?.message} errors={serverError?.errors} />

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <ShortTextField control={control} name="email" label="Email" type="email" placeholder="nama@pertamina.com" autoComplete="email" />
        <div className="space-y-1">
          <PasswordField control={control} name="password" label="Password" placeholder="••••••••" autoComplete="current-password" />
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              <Checkbox id="remember-password" checked={rememberPassword} onCheckedChange={(checked) => onRememberChange(checked === true)} />
              <Label htmlFor="remember-password" className="text-xs font-normal">
                Ingat password
              </Label>
            </div>
            <Link to={ROUTES.FORGOT_PASSWORD} className="text-xs text-slate-400 hover:text-slate-600 underline underline-offset-4">
              Lupa password?
            </Link>
          </div>
        </div>

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? "Memproses..." : "Masuk"}
        </Button>
      </form>
    </div>
  );
}
