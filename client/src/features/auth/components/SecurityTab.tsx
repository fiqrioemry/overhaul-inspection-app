// src/features/auth/components/SecurityTab.tsx
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "react-router-dom";
import { LogOut } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import PasswordField from "@/components/fields/PasswordField";
import PasswordRequirements from "@/features/auth/components/PasswordRequirements";

import { useChangePassword } from "@/features/auth/auth.query";
import { changePasswordSchema } from "@/schemas/auth.schema";
import type { ChangePasswordFormValues } from "@/schemas/auth.schema";
import { ROUTES } from "@/constants/route.constant";

const EMPTY_VALUES: ChangePasswordFormValues = { currentPassword: "", newPassword: "", confirmPassword: "" };

export default function SecurityTab() {
  const navigate = useNavigate();
  const changePassword = useChangePassword();

  const {
    control,
    handleSubmit,
    reset,
    formState: { isDirty },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema()),
    defaultValues: EMPTY_VALUES,
  });
  const newPassword = useWatch({ control, name: "newPassword" });

  function onSubmit(values: ChangePasswordFormValues) {
    changePassword.mutate(values, {
      // The server has already ended every session, this one included.
      onSuccess: () => navigate(ROUTES.LOGIN, { replace: true }),
    });
  }

  return (
    <div className="max-w-xl space-y-6">
      <Card>
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <CardHeader>
            <CardTitle>Change Password</CardTitle>
            <CardDescription>Choose a strong password you don&apos;t use anywhere else.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 py-4">
            <Alert>
              <LogOut />
              <AlertTitle>You will be signed out everywhere</AlertTitle>
              <AlertDescription>After the password is changed, every device and browser signed in to your account, including this one, is signed out. Sign in again with the new password.</AlertDescription>
            </Alert>

            <PasswordField control={control} name="currentPassword" label="Current Password" placeholder="Enter your current password" autoComplete="current-password" />

            <div className="space-y-3">
              <PasswordField control={control} name="newPassword" label="New Password" placeholder="Enter a new password" autoComplete="new-password" />
              <PasswordRequirements password={newPassword ?? ""} />
            </div>

            <PasswordField control={control} name="confirmPassword" label="Confirm New Password" placeholder="Re-enter the new password" autoComplete="new-password" />
          </CardContent>
          <CardFooter className="justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => reset(EMPTY_VALUES)} disabled={!isDirty || changePassword.isPending}>
              Clear
            </Button>
            <Button type="submit" disabled={!isDirty || changePassword.isPending}>
              {changePassword.isPending ? "Updating…" : "Update Password"}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
