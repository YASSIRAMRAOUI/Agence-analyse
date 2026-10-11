"use client";

import type { ColumnDef, SortingFn } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { NativeSelect } from "@/components/crud/fields";
import { DataTable } from "@/components/data-table/data-table";
import type { UserRow } from "@/features/sellers/service";
import type { AgencyChoice } from "./user-form-dialog";
import { UserRowActions } from "./user-row-actions";

/** Values of the agency filter that are not an agency id. */
const ALL = "";
const NO_AGENCY = "none";

const collator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

const byText: SortingFn<UserRow> = (a, b, columnId) => collator.compare(a.getValue<string>(columnId), b.getValue<string>(columnId));

/** By agency name, the users without agency after the others. */
const byAgency: SortingFn<UserRow> = (a, b) => {
  const [x, y] = [a.original.agencyName, b.original.agencyName];
  if (x == null || y == null) return Number(x == null) - Number(y == null);
  return collator.compare(x, y);
};

export function UsersTable({ users, agencies }: { users: UserRow[]; agencies: AgencyChoice[] }) {
  const [choice, setChoice] = useState(ALL);
  // An agency removed since the choice was made no longer filters anything.
  const filter = choice === ALL || choice === NO_AGENCY || agencies.some((a) => String(a.id) === choice) ? choice : ALL;
  const rows = useMemo(() => {
    if (filter === ALL) return users;
    if (filter === NO_AGENCY) return users.filter((u) => u.agencyId == null);
    return users.filter((u) => String(u.agencyId) === filter);
  }, [users, filter]);

  const columns = useMemo<ColumnDef<UserRow>[]>(
    () => [
      {
        id: "name",
        accessorKey: "name",
        header: "Nom",
        enableHiding: false,
        sortingFn: byText,
        meta: { label: "Nom", search: (u) => [u.name, ...u.aliases].join(" "), cellClassName: "whitespace-normal" },
        cell: ({ row: { original: u } }) => (
          <>
            <span className="font-medium">{u.name}</span>
            {u.aliases.length > 0 && <p className="text-xs text-muted-foreground">Rapport : {u.aliases.join(", ")}</p>}
          </>
        ),
      },
      {
        id: "login",
        accessorFn: (u) => u.login ?? "",
        header: "Login",
        enableHiding: false,
        sortingFn: byText,
        meta: { label: "Login", headerClassName: "hidden md:table-cell", cellClassName: "hidden md:table-cell text-muted-foreground" },
        cell: ({ row: { original: u } }) =>
          u.login && (
            <span className="block max-w-44 truncate lg:max-w-72" title={u.login}>
              {u.login}
            </span>
          ),
      },
      {
        id: "agency",
        accessorFn: (u) => u.agencyName ?? "",
        header: "Agence",
        enableHiding: false,
        sortingFn: byAgency,
        meta: { label: "Agence", search: (u) => u.agencyName ?? "Sans agence", cellClassName: "whitespace-normal" },
        cell: ({ row: { original: u } }) => u.agencyName ?? <span className="text-muted-foreground">Sans agence</span>,
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        enableSorting: false,
        enableHiding: false,
        meta: { align: "right", cellClassName: "w-px" },
        cell: ({ row: { original: u } }) => <UserRowActions user={u} users={users} agencies={agencies} />,
      },
    ],
    [users, agencies],
  );

  return (
    <DataTable
      columns={columns}
      data={rows}
      getRowId={(u) => String(u.id)}
      resetKey={filter}
      initialSorting={[
        { id: "agency", desc: false },
        { id: "name", desc: false },
      ]}
      searchPlaceholder="Nom, login, agence…"
      exportName="utilisateurs"
      emptyMessage="Aucun utilisateur."
      pageSize={25}
      toolbar={
        <NativeSelect value={filter} onChange={(e) => setChoice(e.target.value)} aria-label="Filtrer par agence" className="sm:w-56">
          <option value={ALL}>Toutes les agences</option>
          {agencies.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
          <option value={NO_AGENCY}>Sans agence</option>
        </NativeSelect>
      }
    />
  );
}
