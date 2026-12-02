import { requireActiveUser } from "@/lib/auth";
import { ProfileEditor } from "@/components/users/profile-editor";

export default async function ProfilePage() {
  const ctx = await requireActiveUser();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">My Profile</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Manage your account details, contact number, and login password.
        </p>
      </div>
      <ProfileEditor profile={ctx.profile} />
    </div>
  );
}
