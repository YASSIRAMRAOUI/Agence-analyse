import type { Metadata } from "next";
import { Users } from "lucide-react";
import { cache, Suspense } from "react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { TableSkeleton } from "@/components/table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { getRequestDb } from "@/db/request";
import { getFollowedAgencies } from "@/features/sales/queries";
import { AddUserButton } from "@/features/sellers/components/user-form-dialog";
import { UsersTable } from "@/features/sellers/components/users-table";
import { listUsers } from "@/features/sellers/service";

export const metadata: Metadata = { title: "Utilisateurs" };

export default function UsersPage() {
  return (
    <>
      <PageHeader
        title="Utilisateurs"
        description="Les CDC de mes agences."
        actions={
          <Suspense fallback={<Skeleton className="h-8 w-48 rounded-lg" />}>
            <AddUser />
          </Suspense>
        }
      />
      <Suspense fallback={<TableSkeleton tiles={0} />}>
        <UserList />
      </Suspense>
    </>
  );
}

/** The agencies a user can be associated to; read once for the header button and the list. */
const loadAgencies = cache(async () => getFollowedAgencies(await getRequestDb()));

async function AddUser() {
  return <AddUserButton agencies={await loadAgencies()} />;
}

async function UserList() {
  const users = await listUsers(await getRequestDb());
  if (users.length === 0) {
    return <EmptyState icon={Users} title="Aucun utilisateur" description="Ajoutez vos CDC pour les associer à vos agences." />;
  }
  return <UsersTable users={users} agencies={await loadAgencies()} />;
}
