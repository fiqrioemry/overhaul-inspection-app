// src/features/auth/components/ProfileTab.tsx
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { format, formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { BadgeCheck, Camera, Loader2, Mail } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import ShortTextField from "@/components/fields/ShortTextField";
import ImageCropDialog from "@/components/fields/ImageCropDialog";
import StatusBadge from "@/components/common/StatusBadge";

import { useAuthStore } from "@/stores/auth.store";
import { useUpdateAvatar, useUpdateProfile } from "@/features/auth/auth.query";
import { updateProfileSchema } from "@/schemas/auth.schema";
import type { UpdateProfileFormValues } from "@/schemas/auth.schema";
import { ROLE_LABELS } from "@/constants/users.constant";

// Mirrors the server's avatar limits (fileLimit.AVATAR_OPTIONS). The picked photo is cropped and
// scaled down to AVATAR_MAX_DIMENSION before upload, so the source itself may be larger than the
// limit; only the exported file has to fit.
const AVATAR_TYPES = ["image/jpeg", "image/png"];
const AVATAR_MAX_BYTES = 1024 * 1024;
const AVATAR_MAX_SOURCE_BYTES = 15 * 1024 * 1024;
const AVATAR_MAX_DIMENSION = 512;

function userInitials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();
}

function formatDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

export default function ProfileTab() {
  const user = useAuthStore((s) => s.user);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [cropSource, setCropSource] = useState<File | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const updateProfile = useUpdateProfile();
  const updateAvatar = useUpdateAvatar();

  const {
    control,
    handleSubmit,
    reset,
    formState: { isDirty },
  } = useForm<UpdateProfileFormValues>({
    resolver: zodResolver(updateProfileSchema()),
    defaultValues: { name: user?.name ?? "" },
  });

  if (!user) return null;

  const memberSince = formatDate(user.createdAt);
  const lastLogin = formatDate(user.lastLogin);
  const verifiedAt = formatDate(user.verifiedAt);

  function onSubmit(values: UpdateProfileFormValues) {
    updateProfile.mutate(values, {
      // Re-baseline the form on what was saved, so "Save" goes back to disabled instead of
      // staying enabled forever after the first edit.
      onSuccess: () => reset({ name: values.name }),
    });
  }

  function handleAvatarPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset so picking the same file again (e.g. after Cancel) still fires onChange.
    e.target.value = "";
    if (!file) return;

    if (!AVATAR_TYPES.includes(file.type)) {
      toast.error("Only JPEG or PNG photos are allowed.");
      return;
    }
    if (file.size > AVATAR_MAX_SOURCE_BYTES) {
      toast.error("That photo is too large. Please choose one under 15 MB.");
      return;
    }
    setCropSource(file);
    setCropOpen(true);
  }

  function handleCropConfirm(cropped: File) {
    if (cropped.size > AVATAR_MAX_BYTES) {
      toast.error("The cropped photo is still over 1 MB. Try a smaller selection or a simpler image.");
      return;
    }
    updateAvatar.mutate(cropped);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start">
      <Card>
        <CardContent className="flex flex-col items-center gap-4 text-center">
          <div className="relative">
            <Avatar className="size-28 text-3xl">
              <AvatarImage src={user.avatar ?? undefined} alt={user.name} />
              <AvatarFallback className="text-3xl">{user.name ? userInitials(user.name) : "?"}</AvatarFallback>
            </Avatar>
            {updateAvatar.isPending && (
              <div className="absolute inset-0 flex items-center justify-center rounded-full bg-background/70" role="status" aria-label="Uploading photo">
                <Loader2 className="size-6 animate-spin text-muted-foreground" />
              </div>
            )}
          </div>

          <div className="min-w-0 max-w-full space-y-1">
            <p className="truncate text-lg font-semibold">{user.name}</p>
            <p className="truncate text-sm text-muted-foreground">{user.email}</p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Badge variant="secondary">{ROLE_LABELS[user.role] ?? user.role}</Badge>
              <StatusBadge status={user.status} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Button type="button" variant="outline" size="sm" onClick={() => avatarInputRef.current?.click()} disabled={updateAvatar.isPending}>
              <Camera className="mr-2 size-4" />
              {updateAvatar.isPending ? "Uploading…" : "Change photo"}
            </Button>
            <p className="text-xs text-muted-foreground">JPEG or PNG. You can crop it before it is saved.</p>
            <input ref={avatarInputRef} type="file" accept="image/jpeg,image/png" className="hidden" onChange={handleAvatarPick} />
          </div>

          <Separator />

          <dl className="w-full divide-y">
            <DetailRow label="Email">
              {verifiedAt ? (
                <span className="inline-flex items-center gap-1 text-green-700 dark:text-green-400" title={`Verified on ${format(verifiedAt, "PP")}`}>
                  <BadgeCheck className="size-4" />
                  Verified
                </span>
              ) : (
                <span className="text-muted-foreground">Not verified</span>
              )}
            </DetailRow>
            <DetailRow label="Member since">{memberSince ? format(memberSince, "PP") : "—"}</DetailRow>
            <DetailRow label="Last sign-in">
              {lastLogin ? <span title={format(lastLogin, "PPp")}>{formatDistanceToNow(lastLogin, { addSuffix: true })}</span> : "—"}
            </DetailRow>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <CardHeader>
            <CardTitle>Personal Information</CardTitle>
            <CardDescription>This is the name other people see next to your activity in the app.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 py-4">
            <ShortTextField control={control} name="name" label="Full Name" placeholder="Your name" autoComplete="name" maxLength={100} />

            <div className="space-y-1.5">
              <p className="text-sm font-medium leading-none">Email</p>
              <div className="flex items-center gap-2 rounded-md border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                <Mail className="size-4 shrink-0" />
                <span className="truncate">{user.email}</span>
              </div>
              <p className="text-xs text-muted-foreground">Your email is your sign-in identity and cannot be changed here. Contact an administrator if it needs to be corrected.</p>
            </div>
          </CardContent>
          <CardFooter className="justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => reset({ name: user.name })} disabled={!isDirty || updateProfile.isPending}>
              Reset
            </Button>
            <Button type="submit" disabled={!isDirty || updateProfile.isPending}>
              {updateProfile.isPending ? "Saving…" : "Save Changes"}
            </Button>
          </CardFooter>
        </form>
      </Card>

      <ImageCropDialog open={cropOpen} onOpenChange={setCropOpen} file={cropSource} aspect={1} circularCrop maxDimension={AVATAR_MAX_DIMENSION} onConfirm={handleCropConfirm} />
    </div>
  );
}
